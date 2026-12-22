// src/app/api/v1/users/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const identifier = resolvedParams?.id;

    if (!identifier) {
      return NextResponse.json(
        { error: 'ID de usuario no recibido' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ id: identifier }, { dni: identifier }],
      },
      select: {
        id: true,
        dni: true,
        name: true,
        lastName: true,
        email: true,
        jobTitle: true,
        role: true,
        isRemoteAllowed: true,
        homeOfficeQuota: true,
        avatarUrl: true,
        signatureBase64: true,
        boundDeviceId: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Usuario no encontrado' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      user,
    });
  } catch (error: any) {
    console.error('❌ Error obteniendo perfil de usuario:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const userId = resolvedParams?.id;

    if (!userId) {
      return NextResponse.json(
        { error: 'ID de usuario no recibido' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      jobTitle,
      role,
      biometricCode,
      isSubjectToSupervision,
      isRemoteAllowed,
      workStartTime,
      toleranceMinutes,
      homeOfficeQuota,
      baseSalary,
      payrollPolicyId,
      avatarUrl,
      boundDeviceId,
      pensionSystem,
      pensionRate,
    } = body;

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(jobTitle !== undefined ? { jobTitle } : {}),
        ...(role && ['ADMIN', 'HR', 'EMPLOYEE'].includes(role) ? { role } : {}),
        ...(biometricCode !== undefined
          ? {
              biometricCode:
                biometricCode && String(biometricCode).trim() !== ''
                  ? String(biometricCode).trim().padStart(8, '0')
                  : null,
            }
          : {}),
        ...(typeof isSubjectToSupervision === 'boolean'
          ? { isSubjectToSupervision }
          : {}),
        ...(typeof isRemoteAllowed === 'boolean' ? { isRemoteAllowed } : {}),
        ...(workStartTime !== undefined ? { workStartTime } : {}),
        ...(toleranceMinutes !== undefined
          ? { toleranceMinutes: Number(toleranceMinutes) }
          : {}),
        ...(homeOfficeQuota !== undefined
          ? { homeOfficeQuota: Number(homeOfficeQuota) }
          : {}),
        ...(baseSalary !== undefined
          ? { baseSalary: Number(baseSalary) }
          : {}),
        ...(payrollPolicyId !== undefined
          ? {
              payrollPolicyId:
                payrollPolicyId && String(payrollPolicyId).trim() !== ''
                  ? payrollPolicyId
                  : null,
            }
          : {}),
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl || null } : {}),
        ...(boundDeviceId !== undefined
          ? { boundDeviceId: boundDeviceId || null }
          : {}),
        ...(pensionSystem !== undefined ? { pensionSystem } : {}),
        ...(pensionRate !== undefined ? { pensionRate: Number(pensionRate) } : {}),
      },
      include: {
        payrollPolicy: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Trabajador actualizado correctamente',
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('❌ Error actualizando usuario:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const userId = resolvedParams?.id;

    if (!userId) {
      return NextResponse.json(
        { error: 'ID de usuario no recibido' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const { avatarUrl, boundDeviceId } = body;

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl || null } : {}),
        ...(boundDeviceId !== undefined
          ? { boundDeviceId: boundDeviceId || null }
          : {}),
      },
      select: {
        id: true,
        dni: true,
        name: true,
        lastName: true,
        avatarUrl: true,
        boundDeviceId: true,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        boundDeviceId === null
          ? 'Dispositivo móvil desvinculado correctamente'
          : 'Perfil actualizado correctamente',
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('❌ Error en PATCH de usuario:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}