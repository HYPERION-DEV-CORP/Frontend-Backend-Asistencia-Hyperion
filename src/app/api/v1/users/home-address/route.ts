// src/app/api/v1/users/home-address/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

const MAX_REMOTE_LOCATIONS = 2;
const DEFAULT_RADIUS_METERS = 100.0;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (!userId) {
      return NextResponse.json({ error: 'userId requerido' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id: userId }, { dni: userId }] },
      include: {
        homeAddresses: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    const locations = user.homeAddresses.map((addr) => ({
      id: addr.id,
      alias: addr.alias,
      address: addr.address,
      lat: addr.latitude,
      lng: addr.longitude,
      latitude: addr.latitude,
      longitude: addr.longitude,
      radiusM: addr.radiusM || DEFAULT_RADIUS_METERS,
      isPrimary: addr.isPrimary,
    }));

    return NextResponse.json({
      success: true,
      maxLocations: MAX_REMOTE_LOCATIONS,
      locations,
      homeAddress: locations[0] || null,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, alias, lat, lng, radiusM, addressReference, address } = body;

    const latitude = Number(lat);
    const longitude = Number(lng);
    const parsedRadius =
      radiusM !== undefined && !isNaN(Number(radiusM)) && Number(radiusM) >= 10
        ? Number(radiusM)
        : DEFAULT_RADIUS_METERS;

    if (!userId || isNaN(latitude) || isNaN(longitude)) {
      return NextResponse.json(
        { error: 'Parámetros incompletos o coordenadas GPS inválidas.' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ id: String(userId) }, { dni: String(userId) }],
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Usuario no encontrado en la base de datos' },
        { status: 404 }
      );
    }

    const existingAddresses = await prisma.homeAddress.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
    });

    if (existingAddresses.length >= MAX_REMOTE_LOCATIONS) {
      return NextResponse.json(
        {
          error: `Ya alcanzó el límite máximo de ${MAX_REMOTE_LOCATIONS} ubicaciones remotas autorizadas. Elimine una para registrar otra.`,
        },
        { status: 400 }
      );
    }

    const addressText = addressReference || address || null;
    const isFirst = existingAddresses.length === 0;
    const defaultAlias = isFirst ? 'Casa Principal' : 'Ubicación Remota 2';

    const homeAddress = await prisma.homeAddress.create({
      data: {
        userId: user.id,
        alias: alias?.trim() || defaultAlias,
        latitude,
        longitude,
        radiusM: parsedRadius,
        address: addressText,
        isPrimary: isFirst,
      },
    });

    return NextResponse.json({
      success: true,
      message: `¡Ubicación remota "${homeAddress.alias}" registrada correctamente (Radio permitido: ${parsedRadius}m)!`,
      homeAddress,
    });
  } catch (error: any) {
    console.error('❌ Error registrando domicilio Home Office:', error);
    return NextResponse.json(
      {
        error: 'Error al registrar el domicilio en la base de datos',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    let userId = searchParams.get('userId');
    let addressId = searchParams.get('id');

    try {
      const body = await req.json();
      if (!userId && body?.userId) userId = String(body.userId);
      if (!addressId && body?.id) addressId = String(body.id);
    } catch {
      // DELETE sin cuerpo JSON
    }

    if (!userId || !addressId) {
      return NextResponse.json(
        { error: 'Se requiere userId e id de la ubicación a eliminar.' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id: userId }, { dni: userId }] },
    });

    if (!user) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    const target = await prisma.homeAddress.findFirst({
      where: { id: addressId, userId: user.id },
    });

    if (!target) {
      return NextResponse.json(
        { error: 'La ubicación solicitada no existe o no pertenece al trabajador.' },
        { status: 404 }
      );
    }

    await prisma.homeAddress.delete({
      where: { id: target.id },
    });

    if (target.isPrimary) {
      const remaining = await prisma.homeAddress.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
      });
      if (remaining) {
        await prisma.homeAddress.update({
          where: { id: remaining.id },
          data: { isPrimary: true },
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Ubicación remota eliminada correctamente.',
    });
  } catch (error: any) {
    console.error('❌ Error eliminando domicilio Home Office:', error);
    return NextResponse.json(
      { error: error?.message || 'Error al eliminar la ubicación remota' },
      { status: 500 }
    );
  }
}