// src/app/api/v1/hr/permissions/sign/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generatePermissionPdfBase64 } from '@/lib/pdf-generator';
import { CamercloudService } from '@/lib/camercloud';
import { PERMISSION_RULES } from '@/lib/permission-rules';

export async function POST(req: NextRequest) {
  try {
    const { permissionId } = await req.json();

    if (!permissionId || typeof permissionId !== 'string') {
      return NextResponse.json(
        { error: 'El parámetro permissionId es requerido.' },
        { status: 400 }
      );
    }

    const permission = await prisma.permissionRequest.findUnique({
      where: { id: permissionId.trim() },
      include: { user: { include: { company: true } } },
    });

    if (!permission) {
      return NextResponse.json(
        { error: 'Solicitud de permiso no encontrada.' },
        { status: 404 }
      );
    }

    const rule = PERMISSION_RULES[permission.type];
    const resolvedPayType =
      permission.type === 'OVERTIME_AUTH'
        ? null
        : rule?.defaultPayType ?? permission.permitPayType ?? null;

    if (
      permission.type !== 'OVERTIME_AUTH' &&
      rule?.requiresPayTypeSelection &&
      !resolvedPayType
    ) {
      return NextResponse.json(
        {
          error:
            'Debes definir si el permiso es Con Goce, Sin Goce o Sujeto a Recuperación antes de firmarlo.',
        },
        { status: 400 }
      );
    }

    const rawPdfBase64 = await generatePermissionPdfBase64({
      id: permission.id,
      userName: `${permission.user.name} ${permission.user.lastName}`,
      userDni: permission.user.dni,
      area: permission.area || permission.user.jobTitle || '',
      type: permission.type,
      reason: permission.reason,
      permitReasonCategory: permission.permitReasonCategory,
      overtimeCompensation: permission.overtimeCompensation,
      permitPayType: resolvedPayType,
      recoveryDates: permission.recoveryDates,
      actualOvertimeStart: permission.actualOvertimeStart,
      actualOvertimeEnd: permission.actualOvertimeEnd,
      actualOvertimeSummary: permission.actualOvertimeSummary,
      metadata: (permission.metadata as Record<string, any>) || null,
      startDate: permission.startDate.toISOString(),
      endDate: permission.endDate.toISOString(),
      createdAt: permission.createdAt.toISOString(),
      approvedBy: permission.approvedBy || 'RRHH / Jefe Directo',
      employeeSignatureBase64: permission.employeeSignature,
      directBossSignatureBase64: permission.user.company?.directBossSignature || null,
      hrManagerSignatureBase64: permission.user.company?.hrManagerSignature || null,
    });

    const cleanPdfBase64 = rawPdfBase64
      .replace(/^data:application\/pdf;base64,/, '')
      .replace(/[\r\n\t ]/g, '');

    const documentName = `Papeleta_${permission.type}_${permission.user.dni.trim()}_${permission.id.trim()}.pdf`;

    const { signedPdfBase64, signatureCode } = await CamercloudService.signPdfDocument(
      cleanPdfBase64,
      documentName,
      permission.user.company?.camercloudCertCode
    );

    const dataUri = `data:application/pdf;base64,${signedPdfBase64}`;

    await prisma.permissionRequest.update({
      where: { id: permission.id },
      data: {
        status: 'APPROVED',
        permitPayType: resolvedPayType,
        signedPdfBase64: dataUri,
        signatureCode,
      },
    });

    return NextResponse.json({
      success: true,
      signatureCode,
      signedPdfBase64: dataUri,
    });
  } catch (error: any) {
    console.error('==== ERROR EN PROCESO DE FIRMA CAMERCLOUD ====');
    console.error(error.message || error);
    console.error('==============================================');

    return NextResponse.json(
      { error: error.message || 'Error durante el proceso de firma' },
      { status: 500 }
    );
  }
}