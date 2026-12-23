// src/app/api/v1/hr/permissions/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generatePermissionPdfBase64 } from '../../../../../lib/pdf-generator';
import { CamercloudService } from '@/lib/camercloud';
import { assertPeriodIsOpen } from '@/lib/payroll-period';
import { PERMISSION_RULES, PermitPayType } from '@/lib/permission-rules';
import { AttendanceStatus, AttendanceType, PermissionType } from '@prisma/client';

function getDatesInRange(start: Date, end: Date, workStartHour = 9, workStartMin = 0): Date[] {
  const dates: Date[] = [];
  const peruStart = new Date(start.getTime() - 5 * 60 * 60 * 1000);
  const peruEnd = new Date(end.getTime() - 5 * 60 * 60 * 1000);

  const current = new Date(
    Date.UTC(peruStart.getUTCFullYear(), peruStart.getUTCMonth(), peruStart.getUTCDate())
  );
  const last = new Date(
    Date.UTC(peruEnd.getUTCFullYear(), peruEnd.getUTCMonth(), peruEnd.getUTCDate())
  );

  const isSameDay = current.getTime() === last.getTime();

  while (current <= last) {
    const isLastDay = current.getTime() === last.getTime();
    const dayOfWeek = current.getUTCDay();

    if (!isSameDay && isLastDay) {
      const endMinutesOfDay = peruEnd.getUTCHours() * 60 + peruEnd.getUTCMinutes();
      const shiftStartMinutes = workStartHour * 60 + workStartMin;
      if (endMinutesOfDay <= shiftStartMinutes) {
        break;
      }
    }

    if (dayOfWeek !== 0) {
      dates.push(new Date(current));
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
}

// 1. OBTENER TODAS LAS SOLICITUDES PARA EL PANEL WEB DE RR.HH. (SIN EXIGIR userId)
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId')?.trim();

    const whereClause = userId
      ? {
          OR: [{ userId }, { user: { dni: userId } }],
        }
      : {};

    const permissions = await prisma.permissionRequest.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            lastName: true,
            dni: true,
            jobTitle: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, permissions });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// 2. CREAR SOLICITUD DE PAPELETA DESDE WEB (RR.HH.) O MÓVIL
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId,
      type,
      area,
      reason,
      permitReasonCategory,
      overtimeCompensation,
      metadata,
      startDate,
      endDate,
      signatureBase64,
    } = body;

    if (!userId || !startDate || !endDate || !reason) {
      return NextResponse.json(
        { error: 'Faltan campos obligatorios (userId, reason, startDate, endDate).' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id: userId }, { dni: userId }] },
    });
    if (!user) {
      return NextResponse.json({ error: 'Usuario no encontrado.' }, { status: 404 });
    }

    const requestedType = (type || 'PERSONAL_PERMIT_HOURS') as PermissionType;
    const rule = PERMISSION_RULES[requestedType];
    if (!rule) {
      return NextResponse.json(
        { error: `Tipo de papeleta no válido: ${requestedType}` },
        { status: 400 }
      );
    }

    const parsedStart = new Date(startDate);
    const parsedEnd = new Date(endDate);

    await assertPeriodIsOpen(parsedStart, user.companyId);
    await assertPeriodIsOpen(parsedEnd, user.companyId);

    const newPermission = await prisma.permissionRequest.create({
      data: {
        userId: user.id,
        type: requestedType,
        area: area?.trim() || user.jobTitle || null,
        reason: reason.trim(),
        permitReasonCategory: permitReasonCategory || null,
        overtimeCompensation: overtimeCompensation || null,
        permitPayType: rule.defaultPayType,
        metadata: metadata || undefined,
        startDate: parsedStart,
        endDate: parsedEnd,
        status: 'PENDING',
        employeeSignature: signatureBase64 || user.signatureBase64 || null,
      },
      include: {
        user: { select: { id: true, name: true, lastName: true, dni: true, jobTitle: true } },
      },
    });

    if (newPermission.employeeSignature) {
      const isBiometric = newPermission.employeeSignature === 'BIOMETRIC_FINGERPRINT_VERIFIED';

      await prisma.auditLog.create({
        data: {
          performedById: user.id,
          entity: 'PERMISSION_REQUEST',
          entityId: newPermission.id,
          action: isBiometric ? 'BIOMETRIC_FINGERPRINT_SIGNATURE' : 'EMPLOYEE_DIGITAL_SIGNATURE',
          newValue: 'SIGNED',
          reason: `Solicitud [${newPermission.type}] registrada con firma digital del trabajador`,
        },
      });
    }

    return NextResponse.json({ success: true, permission: newPermission });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message },
      { status: error.message?.includes('cerrado') ? 409 : 500 }
    );
  }
}

// 3. APROBAR O RECHAZAR PAPELETA + FIRMA DIGITAL CAMERCLOUD + IMPACTO EN ASISTENCIA
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      requestId,
      status,
      adminId,
      approvedBy,
      isPaidPermit = true,
      permitPayType,
      recoveryDates,
      rejectionReason,
      actualOvertimeStart,
      actualOvertimeEnd,
      actualOvertimeSummary,
    } = body;

    if (!requestId || !status) {
      return NextResponse.json(
        { error: 'requestId y status son requeridos.' },
        { status: 400 }
      );
    }

    if (status === 'REJECTED' && (!rejectionReason || !rejectionReason.trim())) {
      return NextResponse.json(
        { error: 'Debe indicar el motivo del rechazo para notificar al trabajador.' },
        { status: 400 }
      );
    }

    const permission = await prisma.permissionRequest.findUnique({
      where: { id: requestId },
      include: { user: { include: { company: true } } },
    });

    if (!permission) {
      return NextResponse.json({ error: 'Solicitud de papeleta no encontrada.' }, { status: 404 });
    }

    await assertPeriodIsOpen(permission.startDate, permission.user.companyId);
    await assertPeriodIsOpen(permission.endDate, permission.user.companyId);

    const rule = PERMISSION_RULES[permission.type];
    const resolvedPayType: PermitPayType | null =
      permission.type === 'OVERTIME_AUTH'
        ? null
        : rule?.defaultPayType ??
          (permitPayType as PermitPayType | undefined) ??
          (isPaidPermit ? 'WITH_PAY' : 'WITHOUT_PAY');

    if (
      status === 'APPROVED' &&
      permission.type !== 'OVERTIME_AUTH' &&
      rule?.requiresPayTypeSelection &&
      !resolvedPayType
    ) {
      return NextResponse.json(
        { error: 'Debes seleccionar si el permiso es Con Goce, Sin Goce o Sujeto a Recuperación.' },
        { status: 400 }
      );
    }

    let signedPdfBase64Result: string | null = null;
    let signatureCodeResult: string | null = null;

    if (status === 'APPROVED') {
      const adminUser = adminId
        ? await prisma.user.findUnique({ where: { id: adminId } })
        : null;

      // Respaldo: si la papeleta no tenía firma previa, usa la firma actual del perfil del usuario
      const resolvedEmployeeSignature =
        permission.employeeSignature || permission.user.signatureBase64 || null;

      const pdfBase64 = await generatePermissionPdfBase64({
        id: permission.id,
        userName: `${permission.user.name} ${permission.user.lastName}`,
        userDni: permission.user.dni,
        area: permission.area || permission.user.jobTitle || '',
        type: permission.type,
        reason: permission.reason,
        permitReasonCategory: permission.permitReasonCategory,
        overtimeCompensation: permission.overtimeCompensation,
        permitPayType: resolvedPayType,
        recoveryDates: recoveryDates || null,
        actualOvertimeStart: actualOvertimeStart || null,
        actualOvertimeEnd: actualOvertimeEnd || null,
        actualOvertimeSummary: actualOvertimeSummary || null,
        metadata: (permission.metadata as Record<string, any>) || null,
        startDate: permission.startDate.toISOString(),
        endDate: permission.endDate.toISOString(),
        createdAt: permission.createdAt.toISOString(),
        approvedBy: approvedBy || adminId || 'RRHH / Jefe Directo',
        employeeSignatureBase64: resolvedEmployeeSignature,
        directBossSignatureBase64:
          permission.user.company?.directBossSignature ||
          adminUser?.signatureBase64 ||
          null,
        hrManagerSignatureBase64:
          permission.user.company?.hrManagerSignature ||
          adminUser?.signatureBase64 ||
          null,
      });

      const { signedPdfBase64, signatureCode } = await CamercloudService.signPdfDocument(
        pdfBase64,
        `Papeleta_${permission.type}_${permission.user.dni}_${permission.id}.pdf`,
        permission.user.company?.camercloudCertCode
      );

      signedPdfBase64Result = `data:application/pdf;base64,${signedPdfBase64}`;
      signatureCodeResult = signatureCode;
    }

    const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0] || '127.0.0.1';
    const performerId = adminId || permission.userId;

    const updatedPermission = await prisma.$transaction(async (tx) => {
      const updated = await tx.permissionRequest.update({
        where: { id: requestId },
        data: {
          status,
          approvedBy: approvedBy || adminId || 'RRHH / Jefe Directo',
          permitPayType: resolvedPayType,
          recoveryDates:
            resolvedPayType === 'SUBJECT_TO_RECOVERY' ? recoveryDates || null : null,
          rejectionReason: status === 'REJECTED' ? rejectionReason.trim() : null,
          actualOvertimeStart: actualOvertimeStart || null,
          actualOvertimeEnd: actualOvertimeEnd || null,
          actualOvertimeSummary: actualOvertimeSummary || null,
          ...(!permission.employeeSignature &&
            permission.user.signatureBase64 && {
              employeeSignature: permission.user.signatureBase64,
            }),
          ...(signedPdfBase64Result && { signedPdfBase64: signedPdfBase64Result }),
          ...(signatureCodeResult && { signatureCode: signatureCodeResult }),
        },
        include: {
          user: { select: { id: true, name: true, lastName: true, dni: true, jobTitle: true } },
        },
      });

      if (status === 'APPROVED' && permission.type !== 'OVERTIME_AUTH') {
        const [wH, wM] = (permission.user.workStartTime || '09:00').split(':').map(Number);
        const affectedDates = getDatesInRange(
          permission.startDate,
          permission.endDate,
          isNaN(wH) ? 9 : wH,
          isNaN(wM) ? 0 : wM
        );
        const goceTag =
          resolvedPayType === 'WITHOUT_PAY'
            ? 'SIN GOCE'
            : resolvedPayType === 'SUBJECT_TO_RECOVERY'
            ? 'SUJETO A RECUPERACIÓN'
            : 'CON GOCE';
        const obsNote = `Papeleta Aprobada [${permission.type} - ${goceTag}]: ${permission.reason}`;

        for (const dayDate of affectedDates) {
          const existingRecord = await tx.attendanceRecord.findFirst({
            where: { userId: permission.userId, date: dayDate },
          });

          if (existingRecord) {
            await tx.attendanceRecord.update({
              where: { id: existingRecord.id },
              data: {
                status: AttendanceStatus.PRESENT,
                lateMinutes: 0,
                isModifiedByHR: true,
                hrModificationReason: obsNote,
                observations: existingRecord.observations
                  ? `${existingRecord.observations} | ${obsNote}`
                  : obsNote,
              },
            });
          } else {
            await tx.attendanceRecord.create({
              data: {
                userId: permission.userId,
                date: dayDate,
                type: AttendanceType.PRESENTIAL_QR,
                status: AttendanceStatus.PRESENT,
                lateMinutes: 0,
                isModifiedByHR: true,
                hrModificationReason: obsNote,
                latitude: permission.user.company?.officeLat || 0,
                longitude: permission.user.company?.officeLng || 0,
                observations: obsNote,
              },
            });
          }
        }
      }

      await tx.auditLog.create({
        data: {
          performedById: performerId,
          entity: 'PERMISSION_REQUEST',
          entityId: requestId,
          action: `PERMISSION_${status}`,
          newValue: signatureCodeResult || status,
          reason:
            status === 'APPROVED'
              ? `Papeleta [${permission.type}] APROBADA (${resolvedPayType ?? 'N/A'}) y firmada digitalmente.`
              : `Papeleta [${permission.type}] RECHAZADA. Motivo: ${rejectionReason}`,
          ipAddress,
        },
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      permission: updatedPermission,
      signatureCode: signatureCodeResult,
    });
  } catch (error: any) {
    console.error('Error al actualizar papeleta:', error);
    return NextResponse.json(
      { error: error.message },
      { status: error.message?.includes('cerrado') ? 409 : 500 }
    );
  }
}