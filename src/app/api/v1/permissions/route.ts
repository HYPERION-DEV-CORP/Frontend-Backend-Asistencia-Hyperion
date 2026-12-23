// src/app/api/v1/permissions/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { PermissionType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { assertPeriodIsOpen } from '@/lib/payroll-period';
import { PERMISSION_RULES } from '@/lib/permission-rules';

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

    const requestedType = (type || 'PERSONAL_PERMIT_HOURS') as PermissionType;
    const rule = PERMISSION_RULES[requestedType];

    if (!rule || !rule.allowedCreators.includes(user.role)) {
      return NextResponse.json(
        { error: 'No tienes permisos para solicitar este tipo de papeleta.' },
        { status: 403 }
      );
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