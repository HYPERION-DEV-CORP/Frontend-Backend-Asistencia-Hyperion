// src/app/dashboard/settings/signatures/page.tsx
'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Signature,
  ShieldCheck,
  Save,
  Trash2,
  Upload,
  CheckCircle2,
  UserCheck,
  Building2,
  Cpu,
  Download,
} from 'lucide-react';
import { requestExternalDnieSignature } from '@/lib/hyperionSignerClient';
import { PDFDocument, StandardFonts } from 'pdf-lib';
interface SignaturePadBoxProps {
  title: string;
  subtitle: string;
  currentSignature: string | null;
  onChange: (base64: string | null) => void;
}

function SignaturePadBox({
  title,
  subtitle,
  currentSignature,
  onChange,
}: SignaturePadBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const isValidImage =
    typeof currentSignature === 'string' &&
    currentSignature.trim().startsWith('data:image/');

  const getCoords = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    if ('touches' in e) {
      const touch = e.touches[0];
      return {
        x: (touch.clientX - rect.left) * scaleX,
        y: (touch.clientY - rect.top) * scaleY,
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2.5">
      <div>
        <p className="text-xs font-bold text-white">{title}</p>
        <p className="text-[11px] text-slate-400">{subtitle}</p>
      </div>

      {isValidImage ? (
        <div className="bg-white rounded-xl border border-slate-700 p-3 flex flex-col items-center justify-center gap-2">
          <img
            src={currentSignature!}
            alt={title}
            className="max-h-24 object-contain"
          />
          <button
            type="button"
            onClick={clearCanvas}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Borrar y volver a firmar
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="bg-white rounded-xl border-2 border-dashed border-[#00BFA5]/60 overflow-hidden">
            <canvas
              ref={canvasRef}
              width={420}
              height={130}
              onMouseDown={startDraw}
              onMouseMove={draw}
              onMouseUp={endDraw}
              onMouseLeave={endDraw}
              onTouchStart={startDraw}
              onTouchMove={draw}
              onTouchEnd={endDraw}
              className="w-full h-28 cursor-crosshair touch-none block"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Dibuje la rúbrica en el recuadro blanco</span>
            <label className="inline-flex items-center gap-1 text-[#00BFA5] hover:underline cursor-pointer font-semibold">
              <Upload className="w-3.5 h-3.5" />
              Subir PNG
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

// Genera un PDF mínimo válido en Base64 para probar el flujo de firma sin depender de archivos externos
async function createSamplePdfBase64(): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawText('Documento de Prueba - Marcador de Asistencia Hyperion', {
    x: 50,
    y: 750,
    size: 14,
    font,
  });

const pdfBytes = await pdfDoc.save({ useObjectStreams: false });
  let binary = '';
  for (let i = 0; i < pdfBytes.byteLength; i++) {
    binary += String.fromCharCode(pdfBytes[i]);
  }
  return btoa(binary);
}

export default function SignaturesConfigPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [companyId, setCompanyId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [camercloudConfigured, setCamercloudConfigured] = useState(false);
  const [camercloudCertCode, setCamercloudCertCode] = useState('');
  const [autoSignOnApproval, setAutoSignOnApproval] = useState(true);

  // Firma Jefe Directo
  const [directBossName, setDirectBossName] = useState('');
  const [directBossTitle, setDirectBossTitle] = useState('Jefe Directo / Operaciones');
  const [directBossSignature, setDirectBossSignature] = useState<string | null>(null);

  // Firma RR.HH.
  const [hrManagerName, setHrManagerName] = useState('');
  const [hrManagerTitle, setHrManagerTitle] = useState('Jefe de Recursos Humanos');
  const [hrManagerSignature, setHrManagerSignature] = useState<string | null>(null);

  // Firma Personal del Usuario Logueado
  const [personalUserId, setPersonalUserId] = useState('');
  const [personalFullName, setPersonalFullName] = useState('');
  const [personalSignerRoleLabel, setPersonalSignerRoleLabel] = useState('');
  const [personalSignature, setPersonalSignature] = useState<string | null>(null);

  // Estado para prueba de firma externa con DNIe 3.0 + TSA
  const [testingDnie, setTestingDnie] = useState(false);
  const [signedTestPdfB64, setSignedTestPdfB64] = useState<string | null>(null);
  const [signedTestRef, setSignedTestRef] = useState<string | null>(null);

  useEffect(() => {
    const loadConfig = async () => {
      try {
        const res = await fetch('/api/v1/hr/signatures');
        if (res.ok) {
          const data = await res.json();
          const c = data.config;
          setCompanyId(c.companyId);
          setCompanyName(c.companyName);
          setCamercloudConfigured(c.camercloudConfigured);
          setCamercloudCertCode(c.camercloudCertCode || '');
          setAutoSignOnApproval(c.autoSignOnApproval ?? true);

          setDirectBossName(c.directBossName || '');
          setDirectBossTitle(c.directBossTitle || 'Jefe Directo / Operaciones');
          setDirectBossSignature(c.directBossSignature || null);

          setHrManagerName(c.hrManagerName || '');
          setHrManagerTitle(c.hrManagerTitle || 'Jefe de Recursos Humanos');
          setHrManagerSignature(c.hrManagerSignature || null);

          if (data.currentUser) {
            setPersonalUserId(data.currentUser.id);
            setPersonalFullName(
              `${data.currentUser.name} ${data.currentUser.lastName}`
            );
            setPersonalSignerRoleLabel(
              data.currentUser.signerRoleLabel || data.currentUser.jobTitle || ''
            );
            const rawUserSig = data.currentUser.signatureBase64 || null;
            setPersonalSignature(
              typeof rawUserSig === 'string' && rawUserSig.startsWith('data:image/')
                ? rawUserSig
                : null
            );
          }
        }
      } catch (e) {
        console.error('Error cargando configuración de firmas:', e);
      } finally {
        setLoading(false);
      }
    };
    loadConfig();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/v1/hr/signatures', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId,
          camercloudCertCode,
          directBossName,
          directBossTitle,
          directBossSignature,
          hrManagerName,
          hrManagerTitle,
          hrManagerSignature,
          autoSignOnApproval,
          personalUserId,
          personalSignatureBase64: personalSignature,
          personalSignerRoleLabel,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        alert('Configuración de firmas digitales y Camercloud guardada correctamente.');
      } else {
        alert(data.error || 'Error al guardar la configuración.');
      }
    } catch {
      alert('Error de conexión con el servidor.');
    } finally {
      setSaving(false);
    }
  };

  // Prueba de comunicación con el Servicio de Firmas (DNIe 3.0 local + extensión TSA)
  const handleTestDnieSignature = async () => {
    setTestingDnie(true);
    setSignedTestPdfB64(null);
    setSignedTestRef(null);

    try {
      const testDocId = `TEST-${Date.now()}`;
      const samplePdfBase64 = await createSamplePdfBase64(); // <-- Agregar await aquí

      const result = await requestExternalDnieSignature({
        documentId: testDocId,
        fileName: `Prueba_Asistencia_${testDocId}.pdf`,
        pdfBase64: samplePdfBase64,
        visualConfig: {
          page: 1,
          x: 50,
          y: 620,
          width: 240,
          height: 60,
          reason: 'Prueba de Firma DNIe 3.0 + TSA desde Marcador',
          location: 'Ica, Perú',
        },
      });

      setSignedTestPdfB64(result.signedPdfBase64);
      setSignedTestRef(result.tsaRef || 'OK');
      alert('¡Firma con DNIe 3.0 y sello TSA completados con éxito!');
    } catch (error) {
      console.error('Error en prueba de firma DNIe:', error);
      alert(
        error instanceof Error
          ? error.message
          : 'No se pudo completar la firma con el servicio externo.'
      );
    } finally {
      setTestingDnie(false);
    }
  };

  const handleDownloadSignedTest = () => {
    if (!signedTestPdfB64) return;
    const byteCharacters = atob(signedTestPdfB64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const blob = new Blob([new Uint8Array(byteNumbers)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Documento_Firmado_DNIe_TSA_${Date.now()}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputClass =
    'w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#00BFA5] focus:outline-none';

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-slate-400">
        Cargando configuración de firmas digitales...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-5xl">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Signature className="w-6 h-6 text-[#00BFA5]" />
            Configuración de Firmas Digitales (Camercloud PAdES-B)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Registre las rúbricas oficiales de Jefe Directo, RR.HH. y su certificado Camercloud para firma automática desatendida.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 bg-[#005F87] hover:bg-[#005F87]/80 text-white text-xs font-bold px-5 py-2.5 rounded-lg shadow-md border border-[#00BFA5]/30 transition cursor-pointer disabled:opacity-50"
        >
          <Save className="w-4 h-4 text-[#00BFA5]" />
          {saving ? 'Guardando...' : 'Guardar Configuración'}
        </button>
      </div>

      {/* Estado de Integración Camercloud */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#00BFA5]" />
            <h2 className="text-sm font-bold text-white">
              Certificado Digital Desatendido — {companyName}
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full border ${
              camercloudConfigured || Boolean(camercloudCertCode)
                ? 'bg-emerald-950/60 text-emerald-400 border-emerald-700/50'
                : 'bg-amber-950/60 text-amber-400 border-amber-700/50'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {camercloudConfigured || Boolean(camercloudCertCode)
              ? 'Camercloud Fortress Listo para Firma Desatendida'
              : 'Revisar variables CAMERCLOUD en entorno'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <label className="text-[11px] font-bold text-slate-300 block mb-1">
              Código de Certificado Camercloud (Certificate Code)
            </label>
            <input
              type="text"
              placeholder="Ej: 682ef07a0fff4a6a897d7537b5452ee7"
              className={inputClass}
              value={camercloudCertCode}
              onChange={(e) => setCamercloudCertCode(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-200 bg-slate-900/70 p-3.5 rounded-lg border border-slate-800 cursor-pointer mt-4 md:mt-0">
            <input
              type="checkbox"
              checked={autoSignOnApproval}
              onChange={(e) => setAutoSignOnApproval(e.target.checked)}
              className="accent-[#00BFA5]"
            />
            <span>
              <strong>Firma automática desatendida:</strong> Estampar rúbricas y sello criptográfico Camercloud al aprobar papeletas sin solicitar PIN por cada documento.
            </span>
          </label>
        </div>
      </div>

      {/* Tarjetas de Firma: Jefe Directo y RR.HH. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Firma del Jefe Directo */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Building2 className="w-4 h-4 text-[#00BFA5]" />
            <h3 className="text-sm font-bold text-white">
              1. Firma del Jefe Directo
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                Nombre del Jefe Directo
              </label>
              <input
                type="text"
                placeholder="Ej: Carlos Mendoza"
                className={inputClass}
                value={directBossName}
                onChange={(e) => setDirectBossName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                Cargo que aparece en sello
              </label>
              <input
                type="text"
                placeholder="Jefe Directo"
                className={inputClass}
                value={directBossTitle}
                onChange={(e) => setDirectBossTitle(e.target.value)}
              />
            </div>
          </div>

          <SignaturePadBox
            title="Rúbrica Visual — Jefe Directo"
            subtitle="Se estampará automáticamente sobre la línea 'Firma del Jefe Directo'."
            currentSignature={directBossSignature}
            onChange={setDirectBossSignature}
          />
        </div>

        {/* 2. Firma de RR.HH. */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <UserCheck className="w-4 h-4 text-[#00BFA5]" />
            <h3 className="text-sm font-bold text-white">
              2. Firma de Recursos Humanos (RR.HH.)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                Nombre del Responsable RR.HH.
              </label>
              <input
                type="text"
                placeholder="Ej: Ana Torres"
                className={inputClass}
                value={hrManagerName}
                onChange={(e) => setHrManagerName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                Cargo que aparece en sello
              </label>
              <input
                type="text"
                placeholder="Jefe de Recursos Humanos"
                className={inputClass}
                value={hrManagerTitle}
                onChange={(e) => setHrManagerTitle(e.target.value)}
              />
            </div>
          </div>

          <SignaturePadBox
            title="Rúbrica Visual — RR.HH."
            subtitle="Respaldo visual; en el PDF oficial se estampa el sello QR criptográfico de Camercloud."
            currentSignature={hrManagerSignature}
            onChange={setHrManagerSignature}
          />
        </div>
      </div>

      {/* 3. Firma Personal del Administrador / Usuario Actual */}
      {personalUserId && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white">
              3. Mi Firma Personal ({personalFullName})
            </h3>
            <span className="text-[11px] text-slate-400">
              Se usará cuando apruebes documentos desde tu cuenta
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                Rol / Cargo de Firmante
              </label>
              <input
                type="text"
                placeholder="Ej: Gerente de Operaciones / Jefe de RR.HH."
                className={inputClass}
                value={personalSignerRoleLabel}
                onChange={(e) => setPersonalSignerRoleLabel(e.target.value)}
              />
            </div>

            <SignaturePadBox
              title="Mi Rúbrica Táctil / Digital"
              subtitle="Opcional: sobrescribe la firma genérica cuando tú apruebes la solicitud."
              currentSignature={personalSignature}
              onChange={setPersonalSignature}
            />
          </div>
        </div>
      )}

      {/* 4. Prueba de Conexión con Servicio de Firma DNIe 3.0 + TSA */}
      <div className="bg-slate-950 border border-[#00BFA5]/30 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-[#00BFA5]" />
            <div>
              <h3 className="text-sm font-bold text-white">
                4. Prueba de Firma Hardware con DNIe 3.0 + Sello TSA
              </h3>
              <p className="text-[11px] text-slate-400">
                Conecta con el servicio de firmas externo para firmar con lector Hyperion local y extender a PAdES-LTA.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestDnieSignature}
              disabled={testingDnie}
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              {testingDnie ? 'Procesando en Servicio de Firmas...' : 'Probar Firma DNIe + TSA'}
            </button>

            {signedTestPdfB64 && (
              <button
                type="button"
                onClick={handleDownloadSignedTest}
                className="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-[#00BFA5] border border-[#00BFA5]/40 text-xs font-bold px-4 py-2.5 rounded-lg transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Descargar PDF Firmado
              </button>
            )}
          </div>
        </div>

        {signedTestPdfB64 && (
          <div className="rounded-lg bg-emerald-950/40 border border-emerald-700/50 p-3 text-xs text-emerald-300 flex items-center justify-between">
            <span>
              Documento firmado correctamente con chip DNIe 3.0 y sellado con TSA (Ref: <strong>{signedTestRef}</strong>).
            </span>
          </div>
        )}
      </div>
    </form>
  );
}