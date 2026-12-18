// marcador-asistencia/src/lib/hyperionSignerClient.ts

const RAW_SIGNER_URL = process.env.NEXT_PUBLIC_SIGNER_SERVICE_URL || 'http://localhost:3000';
const SIGNER_ORIGIN = new URL(RAW_SIGNER_URL).origin;

export interface SignDocumentParams {
  documentId: string;
  fileName: string;
  pdfBase64: string;
  visualConfig?: {
    page?: number;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    reason?: string;
    location?: string;
  };
}

export interface SignDocumentResult {
  documentId: string;
  fileName: string;
  signedPdfBase64: string;
  tsaRef?: string;
}

export function requestExternalDnieSignature(params: SignDocumentParams): Promise<SignDocumentResult> {
  return new Promise((resolve, reject) => {
    const popup = window.open(
      `${SIGNER_ORIGIN}/embed/sign`,
      'HyperionDnieSigner',
      'width=520,height=640,menubar=no,toolbar=no,location=no,status=no'
    );

    if (!popup) {
      reject(new Error('El navegador bloqueó la ventana emergente del servicio de firmas.'));
      return;
    }

    let isSettled = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      clearInterval(closedCheck);
    };

    const closedCheck = setInterval(() => {
      if (popup.closed && !isSettled) {
        // Esperar 400ms por si el mensaje HYPERION_SIGN_COMPLETE llegó justo antes de cerrar el popup
        setTimeout(() => {
          if (!isSettled) {
            isSettled = true;
            cleanup();
            reject(new Error('El usuario cerró la ventana de firma antes de completar el proceso.'));
          }
        }, 400);
      }
    }, 500);

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== SIGNER_ORIGIN) return;

      if (event.data?.type === 'HYPERION_SIGNER_READY') {
        popup.postMessage(
          {
            type: 'HYPERION_SIGN_REQUEST',
            ...params,
          },
          SIGNER_ORIGIN
        );
      }

      if (event.data?.type === 'HYPERION_SIGN_COMPLETE' && !isSettled) {
        isSettled = true;
        cleanup();
        resolve({
          documentId: event.data.documentId,
          fileName: event.data.fileName,
          signedPdfBase64: event.data.signedPdfBase64,
          tsaRef: event.data.tsaRef,
        });
      }
    };

    window.addEventListener('message', onMessage);
  });
}