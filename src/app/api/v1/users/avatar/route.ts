// src/app/api/v1/users/avatar/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import jwt from 'jsonwebtoken';

const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function getUserIdFromToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
      id?: string;
      userId?: string;
    };
    return decoded.id || decoded.userId || null;
  } catch {
    return null;
  }
}

async function resolveTargetUser(identifier: string | null) {
  if (!identifier) return null;
  return prisma.user.findFirst({
    where: { OR: [{ id: identifier }, { dni: identifier }] },
    select: { id: true, avatarUrl: true },
  });
}

export async function POST(req: NextRequest) {
  try {
    const tokenUserId = getUserIdFromToken(req);
    const contentType = req.headers.get('content-type') || '';

    let mimeType = 'image/jpeg';
    let base64Body = '';
    let fallbackIdentifier: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      fallbackIdentifier = formData.get('userId')?.toString() || null;

      const file = formData.get('avatar') as File | null;
      if (!file) {
        return NextResponse.json(
          { error: 'No se envió el archivo "avatar"' },
          { status: 400 }
        );
      }

      const fileNameLower = (file.name || '').toLowerCase();
      const isValidExtension =
        fileNameLower.endsWith('.jpg') ||
        fileNameLower.endsWith('.jpeg') ||
        fileNameLower.endsWith('.png') ||
        fileNameLower.endsWith('.webp');

      if (!ALLOWED_MIME_TYPES.includes(file.type) && !isValidExtension) {
        return NextResponse.json(
          { error: 'Formato no permitido (solo JPG, PNG o WEBP)' },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: 'La imagen supera el límite de 2 MB' },
          { status: 400 }
        );
      }

      if (file.type === 'image/png' || fileNameLower.endsWith('.png')) {
        mimeType = 'image/png';
      } else if (file.type === 'image/webp' || fileNameLower.endsWith('.webp')) {
        mimeType = 'image/webp';
      } else {
        mimeType = 'image/jpeg';
      }

      const arrayBuffer = await file.arrayBuffer();
      base64Body = Buffer.from(arrayBuffer).toString('base64');
    } else {
      // JSON Base64: { "userId": "...", "imageBase64": "data:image/jpeg;base64,..." }
      const body = await req.json();
      fallbackIdentifier = body.userId ? String(body.userId) : null;

      const rawBase64 = body.imageBase64 as string | undefined;
      if (!rawBase64) {
        return NextResponse.json(
          { error: 'Formato de petición inválido' },
          { status: 400 }
        );
      }

      const matches = rawBase64.match(
        /^data:(image\/(jpeg|png|webp));base64,(.+)$/
      );
      if (matches) {
        mimeType = matches[1];
        base64Body = matches[3];
      } else {
        // Si llega Base64 puro sin prefijo data:image/...
        mimeType = 'image/jpeg';
        base64Body = rawBase64;
      }

      const byteLength = Buffer.from(base64Body, 'base64').length;
      if (byteLength > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: 'La imagen supera el límite de 2 MB' },
          { status: 400 }
        );
      }
    }

    const existingUser = await resolveTargetUser(
      tokenUserId || fallbackIdentifier
    );

    if (!existingUser) {
      return NextResponse.json(
        { error: 'No autorizado o usuario no encontrado' },
        { status: 401 }
      );
    }

    // Persistir como Data URI en PostgreSQL (compatible con Render sin pérdida tras reinicios)
    const avatarUrl = `data:${mimeType};base64,${base64Body}`;

    const updatedUser = await prisma.user.update({
      where: { id: existingUser.id },
      data: { avatarUrl },
      select: { id: true, name: true, email: true, avatarUrl: true },
    });

    return NextResponse.json({
      success: true,
      message: 'Avatar actualizado correctamente',
      avatarUrl: updatedUser.avatarUrl,
      user: updatedUser,
    });
  } catch (error) {
    console.error('❌ Error subiendo avatar:', error);
    return NextResponse.json(
      { error: 'Error interno al procesar la imagen' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const tokenUserId = getUserIdFromToken(req);
    const { searchParams } = new URL(req.url);
    let fallbackIdentifier = searchParams.get('userId');

    if (!tokenUserId && !fallbackIdentifier) {
      try {
        const body = await req.json();
        if (body?.userId) fallbackIdentifier = String(body.userId);
      } catch {
        // DELETE sin cuerpo JSON
      }
    }

    const existingUser = await resolveTargetUser(
      tokenUserId || fallbackIdentifier
    );

    if (!existingUser) {
      return NextResponse.json(
        { error: 'No autorizado o usuario no encontrado' },
        { status: 401 }
      );
    }

    await prisma.user.update({
      where: { id: existingUser.id },
      data: { avatarUrl: null },
    });

    return NextResponse.json({
      success: true,
      message: 'Avatar eliminado correctamente',
    });
  } catch (error) {
    console.error('❌ Error eliminando avatar:', error);
    return NextResponse.json(
      { error: 'Error interno al eliminar avatar' },
      { status: 500 }
    );
  }
}