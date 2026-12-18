// marcador-asistencia/src/components/BoletaFirmarButton.tsx
'use client';

import { useState } from 'react';
import { requestExternalDnieSignature } from '@/lib/hyperionSignerClient';

interface Props {
  boletaId: string;
  pdfBase64: string; // El PDF de la boleta sin firmar en Base64
  onSignedSuccess?: (signedPdfBase64: string) => void;
}

export function BoletaFirmarButton({ boletaId, pdfBase64, onSignedSuccess }: Props) {
  const [loading, setLoading] = useState(false);

  const handleFirmarBoleta = async () => {
    setLoading(true);
    try {
      // 1. Abre el popup del Servicio de Firmas (dnie-web-test), firma con DNIe 3.0 y aplica TSA
      const result = await requestExternalDnieSignature({
        documentId: boletaId,
        fileName: `Boleta_${boletaId}.pdf`,
        pdfBase64,
        visualConfig: {
          page: 1,
          x: 60,
          y: 80,
          width: 220,
          height: 55,
          reason: 'Conformidad de Boleta de Asistencia',
          location: 'Ica, Perú',
        },
      });

      // 2. Guarda el PDF ya firmado y sellado en la API de tu Marcador de Asistencia
      const saveRes = await fetch(`/api/boletas/${boletaId}/guardar-firmada`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signedPdfBase64: result.signedPdfBase64,
          tsaRef: result.tsaRef,
        }),
      });

      if (!saveRes.ok) {
        throw new Error('La boleta se firmó, pero falló al guardarse en el marcador.');
      }

      onSignedSuccess?.(result.signedPdfBase64);
      alert('Boleta firmada digitalmente y guardada con éxito.');
    } catch (error) {
      console.error('Error en firma:', error);
      alert(error instanceof Error ? error.message : 'No se pudo completar la firma.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleFirmarBoleta}
      disabled={loading}
      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
    >
      {loading ? 'Firmando con DNIe...' : 'Firmar Boleta con DNIe'}
    </button>
  );
}