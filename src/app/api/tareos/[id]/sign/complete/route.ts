import { NextRequest, NextResponse } from 'next/server';
import { pendingSignSessions } from '../prepare/route';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tareoId } = await params;
    const { sessionId, rawSignatureBase64 } = await req.json();

    if (!sessionId || !rawSignatureBase64) {
      return NextResponse.json(
        { error: 'Faltan sessionId o rawSignatureBase64.' },
        { status: 400 }
      );
    }

    const session = pendingSignSessions.get(sessionId);
    if (!session || session.tareoId !== tareoId) {
      return NextResponse.json(
        { error: 'La sesión de firma no existe o ha expirado.' },
        { status: 404 }
      );
    }

    const padesApiUrl = process.env.HYPERION_PADES_API_URL || 'http://127.0.0.1:5055';

    const assembleRes = await fetch(`${padesApiUrl}/internal/pades/assemble`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preparedPdfBase64: session.preparedPdfBase64,
        fieldName: session.fieldName,
        signingTimeIso: session.signingTimeIso,
        signingCertBase64: session.signingCertBase64,
        chainCertsBase64: session.chainCertsBase64,
        rawSignatureBase64,
      }),
    });

    if (!assembleRes.ok) {
      const errText = await assembleRes.text();
      return NextResponse.json(
        { error: `Error en HyperionPadesApi (assemble): ${errText}` },
        { status: 502 }
      );
    }

    const { signedPdfBase64 } = await assembleRes.json();

    // Limpiar sesión temporal
    pendingSignSessions.delete(sessionId);

    // TODO: Guardar signedPdfBase64 en tu S3 / Storage y actualizar el estado del tareo a FIRMADO en BD

    return NextResponse.json({
      success: true,
      tareoId,
      signedPdfBase64,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error interno ensamblando PDF firmado.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}