// src/app/api/v1/auth/login/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';

const secretKey = new TextEncoder().encode(
  process.env.JWT_SECRET || 'hyperion_super_secret_jwt_key_2026_sunafil'
);

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const loginInput = (body.identifier || body.dni || '').trim();
    const { password, portal, deviceId, isStaging } = body;

    if (!loginInput || !password) {
      return NextResponse.json(
        { error: 'Debe ingresar DNI/Correo y contraseña' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { dni: loginInput },
          { email: loginInput.toLowerCase() },
        ],
      },
      include: { company: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'El DNI o correo ingresado no está registrado en el sistema' },
        { status: 401 }
      );
    }

    if (portal === 'ADMIN' && user.role !== 'ADMIN' && user.role !== 'HR') {
      return NextResponse.json(
        { error: 'Acceso denegado. Este portal es exclusivo para Gerencia y Recursos Humanos.' },
        { status: 403 }
      );
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return NextResponse.json(
        { error: 'Contraseña incorrecta' },
        { status: 401 }
      );
    }

    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      '127.0.0.1';

    let currentBoundDeviceId = user.boundDeviceId;

    // Bloqueo por dispositivo único (solo en Producción: isStaging === false)
    if (portal !== 'ADMIN' && isStaging === false) {
      if (!deviceId || typeof deviceId !== 'string' || deviceId.trim().length === 0) {
        return NextResponse.json(
          { error: 'No se pudo verificar la identidad del dispositivo móvil.' },
          { status: 400 }
        );
      }

      const cleanDeviceId = deviceId.trim();

      const otherUserWithDevice = await prisma.user.findFirst({
        where: {
          boundDeviceId: cleanDeviceId,
          id: { not: user.id },
        },
      });

      if (otherUserWithDevice) {
        return NextResponse.json(
          {
            error:
              'Este dispositivo móvil ya está vinculado a otro trabajador. No se permite iniciar sesión con otra cuenta en el mismo equipo.',
          },
          { status: 403 }
        );
      }

      if (!user.boundDeviceId) {
        currentBoundDeviceId = cleanDeviceId;
      } else if (user.boundDeviceId !== cleanDeviceId) {
        return NextResponse.json(
          {
            error:
              'Su cuenta está vinculada a otro dispositivo móvil. Solicite a Recursos Humanos la desvinculación si cambió de equipo.',
          },
          { status: 403 }
        );
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastDeviceIp: clientIp,
        ...(currentBoundDeviceId !== user.boundDeviceId && {
          boundDeviceId: currentBoundDeviceId,
        }),
      },
    });

    const token = await new SignJWT({
      userId: user.id,
      role: user.role,
      companyId: user.companyId,
      dni: user.dni,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('12h')
      .sign(secretKey);

    if (portal === 'ADMIN') {
      await prisma.auditLog.create({
        data: {
          performedById: user.id,
          entity: 'AUTH',
          entityId: user.id,
          action: 'ADMIN_LOGIN',
          reason: `Inicio de sesión en panel de RRHH (${user.role})`,
          ipAddress: clientIp,
        },
      });
    }

    const response = NextResponse.json({
      success: true,
      token,
      user: {
        id: user.id,
        dni: user.dni,
        email: user.email,
        name: `${user.name} ${user.lastName}`,
        jobTitle: user.jobTitle,
        companyName: user.company.name,
        companyId: user.companyId,
        role: user.role,
        isRemoteAllowed: user.isRemoteAllowed,
        hasSignature: Boolean(user.signatureBase64),
        avatarUrl: user.avatarUrl || null,
        boundDeviceId: currentBoundDeviceId || null,
      },
      companyConfig: {
        lunchWindowStart: user.company.lunchWindowStart ?? '13:00',
        lunchWindowEnd: user.company.lunchWindowEnd ?? '13:30',
        lunchDurationMinutes: user.company.lunchDurationMinutes ?? 60,
        lunchDays: user.company.lunchDays ?? [1, 2, 3, 4, 5],
        saturdayWorkHours: user.company.saturdayWorkHours ?? 4.5,
      },
    });

    if (portal === 'ADMIN' || user.role === 'ADMIN' || user.role === 'HR') {
      response.cookies.set('hyperion_session', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 12,
        path: '/',
      });
    }

    return response;
  } catch (error: any) {
    console.error('Error en autenticación:', error);
    return NextResponse.json(
      { error: 'Error en el servidor al autenticar' },
      { status: 500 }
    );
  }
}