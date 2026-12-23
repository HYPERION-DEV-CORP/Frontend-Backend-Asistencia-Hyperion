// src/app/api/v1/hr/permissions/[id]/download/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { CamercloudService } from '@/lib/camercloud';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const resolvedParams = await params;
    const identifier = resolvedParams.id?.trim();

    if (!identifier) {
      return NextResponse.json({ error: 'Identificador no válido' }, { status: 400 });
    }

    const permission = await prisma.permissionRequest.findFirst({
      where: {
        OR: [{ id: identifier }, { signatureCode: identifier }],
      },
    });

    const codeToDownload = permission?.signatureCode || identifier;

    // 1. Intentar descargar desde Camercloud
    try {
      const pdfBuffer = await CamercloudService.downloadSignedDocument(codeToDownload);
      if (pdfBuffer && pdfBuffer.length >= 50 && pdfBuffer.toString('utf-8', 0, 10).includes('%PDF')) {
        return new NextResponse(new Uint8Array(pdfBuffer), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="Papeleta_Firmada_${identifier}.pdf"`,
          },
        });
      }
    } catch (cloudErr) {
      console.warn('No se pudo recuperar desde Camercloud, usando copia local:', cloudErr);
    }

    // 2. Respaldo desde signedPdfBase64 guardado en BD
    if (permission?.signedPdfBase64) {
      const cleanBase64 = permission.signedPdfBase64.replace(
        /^data:application\/pdf;base64,/,
        ''
      );
      const localBuffer = Buffer.from(cleanBase64, 'base64');
      if (localBuffer.length >= 50 && localBuffer.toString('utf-8', 0, 10).includes('%PDF')) {
        return new NextResponse(new Uint8Array(localBuffer), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="Papeleta_Firmada_${identifier}.pdf"`,
          },
        });
      }
    }

    return NextResponse.json(
      { error: 'El archivo recuperado no es un PDF válido o venció en el servidor.' },
      { status: 404 }
    );
  } catch (error: any) {
    console.error('Error al descargar documento:', error);
    return NextResponse.json(
      { error: error.message || 'Error al obtener el PDF' },
      { status: 500 }
    );
  }
}