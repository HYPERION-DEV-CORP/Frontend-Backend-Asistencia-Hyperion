import { NextRequest, NextResponse } from 'next/server';

// Almacén temporal en memoria (en producción puedes usar Redis o una tabla en BD con TTL de 5 min)
export interface PendingSignSession {
  tareoId: string;
  preparedPdfBase64: string;
  fieldName: string;
  signingTimeIso: string;
  signingCertBase64: string;
  chainCertsBase64: string[];
  createdAt: number;
}

const globalForSign = globalThis as unknown as {
  pendingSignSessions?: Map<string, PendingSignSession>;
};

export const pendingSignSessions =
  globalForSign.pendingSignSessions ?? new Map<string, PendingSignSession>();
globalForSign.pendingSignSessions = pendingSignSessions;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tareoId } = await params;
    const body = await req.json();

    const {
      signingCertBase64,
      chainCertsBase64,
      signerName,
      signerDni,
      pdfBase64, // Opcional si Next.js lo obtiene de BD/Storage por tareoId
    } = body;

    if (!signingCertBase64 || !signerName || !signerDni) {
      return NextResponse.json(
        { error: 'Faltan datos del certificado del DNIe (signingCertBase64, signerName, signerDni).' },
        { status: 400 }
      );
    }

    // TODO: En producción, valida el JWT del trabajador y obtén el PDF del tareo desde tu Storage/BD
    // Asegúrate de que el PDF base esté guardado con useObjectStreams: false
    const targetPdfBase64 = pdfBase64;
    if (!targetPdfBase64) {
      return NextResponse.json(
        { error: 'No se encontró el PDF base del tareo para firmar.' },
        { status: 404 }
      );
    }

    const padesApiUrl = process.env.HYPERION_PADES_API_URL || 'http://127.0.0.1:5055';

    const prepareRes = await fetch(`${padesApiUrl}/internal/pades/prepare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pdfBase64: targetPdfBase64,
        signingCertBase64,
        chainCertsBase64: chainCertsBase64 ?? [signingCertBase64],
        signerName,
        signerDni,
        page: 1,
        x: 28,
        y: 52,
      }),
    });

    if (!prepareRes.ok) {
      const errText = await prepareRes.text();
      return NextResponse.json(
        { error: `Error en HyperionPadesApi (prepare): ${errText}` },
        { status: 502 }
      );
    }

    const prepared = await prepareRes.json();
    const sessionId = crypto.randomUUID();

    pendingSignSessions.set(sessionId, {
      tareoId,
      preparedPdfBase64: prepared.preparedPdfBase64,
      fieldName: prepared.fieldName,
      signingTimeIso: prepared.signingTimeIso,
      signingCertBase64,
      chainCertsBase64: chainCertsBase64 ?? [signingCertBase64],
      createdAt: Date.now(),
    });

    // Devolvemos al móvil únicamente los 32 bytes del digest SHA-256 (y los SignedAttributes por si el applet firma directo)
    return NextResponse.json({
      sessionId,
      digestSha256Base64: prepared.digestSha256Base64,
      signedAttributesBase64: prepared.signedAttributesBase64,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error interno preparando firma.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}