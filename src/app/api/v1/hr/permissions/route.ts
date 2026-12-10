// src/app/api/v1/hr/permissions/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generatePermissionPdfBase64 } from '../../../../../lib/pdf-generator';
import { CamercloudService } from '@/lib/camercloud';
import { assertPeriodIsOpen } from '@/lib/payroll-period';
import { AttendanceStatus, AttendanceType } from '@prisma/client';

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

// 1. OBTENER SOLICITUDES DE PAPELETAS DEL TRABAJADOR (APP MÓVIL)
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId')?.trim();

    if (!userId) {
      return NextResponse.json(
        { error: 'El parámetro userId es obligatorio para consultar solicitudes.' },
        { status: 400 }
      );
    }

    const permissions = await prisma.permissionRequest.findMany({
      where: {
        OR: [{ userId }, { user: { dni: userId } }],
      },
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
    console.error('Error al obtener papeletas del trabajador:', error);
    return NextResponse.json(
      { error: error.message || 'Error interno al consultar papeletas.' },
      { status: 500 }
    );
  }
}

// 2. CREAR SOLICITUD DE PAPELETA (HORAS EXTRAS / PERMISO DÍAS / PERMISO HORAS)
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

    const parsedStart = new Date(startDate);
    const parsedEnd = new Date(endDate);

    if (isNaN(parsedStart.getTime()) || isNaN(parsedEnd.getTime())) {
      return NextResponse.json(
        { error: 'Las fechas proporcionadas no tienen un formato válido.' },
        { status: 400 }
      );
    }

    await assertPeriodIsOpen(parsedStart, user.companyId);
    await assertPeriodIsOpen(parsedEnd, user.companyId);

    const newPermission = await prisma.permissionRequest.create({
      data: {
        userId: user.id,
        type: type || 'PERSONAL_PERMIT_HOURS',
        area: area?.trim() || user.jobTitle || null,
        reason: reason.trim(),
        permitReasonCategory: permitReasonCategory || null,
        overtimeCompensation: overtimeCompensation || null,
        metadata: metadata || undefined,
        startDate: parsedStart,
        endDate: parsedEnd,
        status: 'PENDING',
        employeeSignature: signatureBase64 || user.signatureBase64 || null,
      },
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
    });

    if (newPermission.employeeSignature) {
      const isBiometric =
        newPermission.employeeSignature === 'BIOMETRIC_FINGERPRINT_VERIFIED';

      await prisma.auditLog.create({
        data: {
          performedById: user.id,
          entity: 'PERMISSION_REQUEST',
          entityId: newPermission.id,
          action: isBiometric
            ? 'BIOMETRIC_FINGERPRINT_SIGNATURE'
            : 'EMPLOYEE_DIGITAL_SIGNATURE',
          newValue: 'SIGNED',
          reason: `Solicitud [${newPermission.type}] registrada desde la app móvil con firma digital`,
        },
      });
    }

    return NextResponse.json({ success: true, permission: newPermission }, { status: 201 });
  } catch (error: any) {
    console.error('Error al crear papeleta desde móvil:', error);
    return NextResponse.json(
      { error: error.message || 'Error interno al registrar la solicitud.' },
      { status: error.message?.includes('cerrado') ? 409 : 500 }
    );
  }
}

// 3. APROBAR O RECHAZAR PAPELETA + FIRMA DIGITAL + IMPACTO EN ASISTENCIA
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

    const resolvedPayType =
      permitPayType || (isPaidPermit ? 'WITH_PAY' : 'WITHOUT_PAY');
    const isEffectivelyPaid =
      resolvedPayType === 'WITH_PAY' || resolvedPayType === 'SUBJECT_TO_RECOVERY';

    let signedPdfBase64Result: string | null = null;
    let signatureCodeResult: string | null = null;

    if (status === 'APPROVED') {
      const payLabel =
        permission.type === 'OVERTIME_AUTH'
          ? permission.overtimeCompensation === 'COMPENSATED_REST'
            ? 'COMPENSADAS CON DESCANSO'
            : 'PAGADAS EN DINERO'
          : resolvedPayType === 'WITH_PAY'
          ? 'CON GOCE DE HABER'
          : resolvedPayType === 'SUBJECT_TO_RECOVERY'
          ? `SUJETO A RECUPERACIÓN (${recoveryDates || 'Por definir'})`
          : 'SIN GOCE DE HABER';

      const pdfBase64 = await generatePermissionPdfBase64({
        id: permission.id,
        userName: `${permission.user.name} ${permission.user.lastName}`,
        userDni: permission.user.dni,
        type: permission.type,
        reason: `${permission.reason} (${payLabel})`,
        startDate: permission.startDate.toISOString(),
        endDate: permission.endDate.toISOString(),
        employeeSignatureBase64: permission.employeeSignature,
      });

      const { signedPdfBase64, signatureCode } = await CamercloudService.signPdfDocument(
        pdfBase64,
        `Papeleta_${permission.type}_${permission.user.dni}_${permission.id}.pdf`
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
          permitPayType:
            permission.type !== 'OVERTIME_AUTH' ? resolvedPayType : null,
          recoveryDates: recoveryDates || null,
          rejectionReason: status === 'REJECTED' ? rejectionReason.trim() : null,
          actualOvertimeStart: actualOvertimeStart || null,
          actualOvertimeEnd: actualOvertimeEnd || null,
          actualOvertimeSummary: actualOvertimeSummary || null,
          ...(signedPdfBase64Result && { signedPdfBase64: signedPdfBase64Result }),
          ...(signatureCodeResult && { signatureCode: signatureCodeResult }),
        },
        include: {
          user: { select: { id: true, name: true, lastName: true, dni: true, jobTitle: true } },
        },
      });

      // Si fue APROBADO y es permiso por días/horas (no autorización de horas extras), impactar asistencia
      if (status === 'APPROVED' && permission.type !== 'OVERTIME_AUTH') {
        const [wH, wM] = (permission.user.workStartTime || '09:00').split(':').map(Number);
        const affectedDates = getDatesInRange(
          permission.startDate,
          permission.endDate,
          isNaN(wH) ? 9 : wH,
          isNaN(wM) ? 0 : wM
        );
        const goceTag = isEffectivelyPaid ? 'CON GOCE / RECUP.' : 'SIN GOCE';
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
              ? `Papeleta [${permission.type}] APROBADA y firmada digitalmente.`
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