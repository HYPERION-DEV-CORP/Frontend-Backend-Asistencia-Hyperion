// src/app/dashboard/permissions/page.tsx
'use client';

import { useState, useEffect } from 'react';
import {
  FileCheck2,
  PlusCircle,
  Clock,
  Check,
  X,
  Eye,
  Signature,
  FileText,
  CalendarCheck,
  AlertCircle,
  Printer,
  FileSpreadsheet,
} from 'lucide-react';

interface Permission {
  id: string;
  type: string;
  area?: string | null;
  reason: string;
  permitReasonCategory?: string | null;
  overtimeCompensation?: string | null;
  permitPayType?: string | null;
  recoveryDates?: string | null;
  actualOvertimeStart?: string | null;
  actualOvertimeEnd?: string | null;
  actualOvertimeSummary?: string | null;
  rejectionReason?: string | null;
  metadata?: Record<string, any> | null;
  startDate: string;
  endDate: string;
  createdAt?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedBy?: string | null;
  employeeSignature?: string | null;
  signedPdfBase64?: string | null;
  signatureCode?: string | null;
  user: {
    id: string;
    name: string;
    lastName: string;
    dni: string;
    jobTitle?: string;
  };
}

interface UserOption {
  id: string;
  name: string;
  lastName: string;
  dni: string;
}

export default function PermissionsPage() {
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [selectedSignature, setSelectedSignature] = useState<string | null>(null);

  // Modal de Vista Previa del Formato Oficial Llenado
  const [previewPermission, setPreviewPermission] = useState<Permission | null>(null);

  // Modal de Aprobación con opciones según formato
  const [approveTarget, setApproveTarget] = useState<Permission | null>(null);
  const [permitPayType, setPermitPayType] = useState<'WITH_PAY' | 'WITHOUT_PAY' | 'SUBJECT_TO_RECOVERY'>('WITH_PAY');
  const [recoveryDates, setRecoveryDates] = useState('');
  const [actualOvertimeStart, setActualOvertimeStart] = useState('');
  const [actualOvertimeEnd, setActualOvertimeEnd] = useState('');
  const [actualOvertimeSummary, setActualOvertimeSummary] = useState('');

  // Modal de Rechazo con motivo obligatorio
  const [rejectTarget, setRejectTarget] = useState<Permission | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [formData, setFormData] = useState({
    userId: '',
    type: 'PERSONAL_PERMIT_HOURS',
    area: '',
    reason: '',
    startDate: '',
    endDate: '',
  });

  const loadData = async () => {
    try {
      const [resPerms, resUsers] = await Promise.all([
        fetch('/api/v1/hr/permissions'),
        fetch('/api/v1/users'),
      ]);

      if (resPerms.ok) {
        const dataPerms = await resPerms.json();
        setPermissions(dataPerms.permissions || []);
      }

      if (resUsers.ok) {
        const dataUsers = await resUsers.json();
        setUsers(dataUsers.users || []);
      }
    } catch (e) {
      console.error('Error cargando datos de permisos:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openApproveModal = (perm: Permission) => {
    setApproveTarget(perm);
    setPermitPayType('WITH_PAY');
    setRecoveryDates('');
    setActualOvertimeStart(perm.metadata?.startTimeStr || '');
    setActualOvertimeEnd(perm.metadata?.endTimeStr || '');
    setActualOvertimeSummary(perm.metadata?.durationText || '');
  };

  const openRejectModal = (perm: Permission) => {
    setRejectTarget(perm);
    setRejectionReason('');
  };

  const confirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;

    if (permitPayType === 'SUBJECT_TO_RECOVERY' && !recoveryDates.trim()) {
      alert('Indique el/los días u horas en que se recuperará el permiso.');
      return;
    }

    const storedUser = localStorage.getItem('user');
    const admin = storedUser ? JSON.parse(storedUser) : null;

    if (!admin?.id) {
      alert('No se detectó la sesión del administrador.');
      return;
    }

    setProcessingId(approveTarget.id);
    try {
      const res = await fetch('/api/v1/hr/permissions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: approveTarget.id,
          status: 'APPROVED',
          adminId: admin.id,
          approvedBy: admin.name || 'RRHH / Jefe Directo',
          isPaidPermit: permitPayType !== 'WITHOUT_PAY',
          permitPayType,
          recoveryDates: permitPayType === 'SUBJECT_TO_RECOVERY' ? recoveryDates.trim() : null,
          actualOvertimeStart:
            approveTarget.type === 'OVERTIME_AUTH' ? actualOvertimeStart.trim() : null,
          actualOvertimeEnd:
            approveTarget.type === 'OVERTIME_AUTH' ? actualOvertimeEnd.trim() : null,
          actualOvertimeSummary:
            approveTarget.type === 'OVERTIME_AUTH' ? actualOvertimeSummary.trim() : null,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setApproveTarget(null);
        alert('Papeleta aprobada, firmada digitalmente y actualizada correctamente.');
        loadData();
      } else {
        alert(data.error || 'Error al aprobar la papeleta.');
      }
    } catch {
      alert('Error de comunicación con el servidor.');
    } finally {
      setProcessingId(null);
    }
  };

  const confirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;

    if (!rejectionReason.trim()) {
      alert('Debe indicar el motivo del rechazo para notificar al trabajador.');
      return;
    }

    const storedUser = localStorage.getItem('user');
    const admin = storedUser ? JSON.parse(storedUser) : null;

    if (!admin?.id) {
      alert('No se detectó la sesión del administrador.');
      return;
    }

    setProcessingId(rejectTarget.id);
    try {
      const res = await fetch('/api/v1/hr/permissions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: rejectTarget.id,
          status: 'REJECTED',
          adminId: admin.id,
          approvedBy: admin.name || 'RRHH / Jefe Directo',
          rejectionReason: rejectionReason.trim(),
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setRejectTarget(null);
        setRejectionReason('');
        alert('Solicitud rechazada y notificada al trabajador.');
        loadData();
      } else {
        alert(data.error || 'Error al rechazar la solicitud.');
      }
    } catch {
      alert('Error de comunicación con el servidor.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.userId) {
      alert('Seleccione un colaborador');
      return;
    }

    try {
      const res = await fetch('/api/v1/hr/permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (res.ok) {
        alert('Solicitud de papeleta registrada correctamente.');
        setShowModal(false);
        setFormData({
          userId: '',
          type: 'PERSONAL_PERMIT_HOURS',
          area: '',
          reason: '',
          startDate: '',
          endDate: '',
        });
        loadData();
      } else {
        alert(data.error || 'Error registrando la papeleta');
      }
    } catch {
      alert('Error de conexión con el servidor');
    }
  };

  const mapTypeLabel = (type: string) => {
    switch (type) {
      case 'OVERTIME_AUTH':
        return 'Papeleta de Autorización de Horas Extras';
      case 'PERSONAL_PERMIT_DAYS':
        return 'Papeleta de Permiso Personal (Por Días)';
      case 'PERSONAL_PERMIT_HOURS':
        return 'Papeleta de Permiso Personal (Por Horas)';
      case 'MEDICAL_LEAVE':
        return 'Descanso Médico (ESSALUD)';
      case 'PERSONAL_PERMIT':
        return 'Papeleta de Salida Particular';
      case 'MATERNITY_PATERNITY':
        return 'Licencia Maternidad / Paternidad';
      case 'VACATION_LEAVE':
        return 'Saldo de Vacaciones';
      case 'COMMISSION':
        return 'Comisión de Servicio Externo';
      default:
        return type;
    }
  };

  const resolveSignatureImageSrc = (rawSig?: string | null) => {
    if (!rawSig) return null;
    const trimmed = rawSig.trim();
    if (trimmed.startsWith('data:image')) return trimmed;
    if (trimmed === 'BIOMETRIC_FINGERPRINT_VERIFIED') return null;
    if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed) && trimmed.length > 60) {
      return `data:image/png;base64,${trimmed.replace(/\s+/g, '')}`;
    }
    return null;
  };

  const filteredPermissions = permissions.filter(
    (p) => statusFilter === 'ALL' || p.status === statusFilter
  );

  const pendingCount = permissions.filter((p) => p.status === 'PENDING').length;

  const inputClass =
    'w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#00BFA5] focus:outline-none';

  // Renderizador del Documento Oficial Llenado según las 3 plantillas Word
  const renderOfficialPapeletaDocument = (p: Permission) => {
    const startDt = new Date(p.startDate);
    const endDt = new Date(p.endDate);
    const createdDt = p.createdAt ? new Date(p.createdAt) : startDt;
    const empSigSrc = resolveSignatureImageSrc(p.employeeSignature);

    const fmtDate = (d: Date) =>
      d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const fmtTime = (d: Date) =>
      d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

    const checkBox = (checked: boolean) => (
      <span className="inline-block font-mono font-bold mr-1.5">
        [{checked ? ' X ' : '   '}]
      </span>
    );

    const diffMs = Math.max(0, endDt.getTime() - startDt.getTime());
    const diffDays = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)));
    const diffTotalMin = Math.round(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffTotalMin / 60);
    const diffMins = diffTotalMin % 60;

    return (
      <div
        id="printable-papeleta"
        className="bg-white text-slate-900 p-6 sm:p-8 rounded-lg border border-slate-300 shadow-inner text-xs space-y-4 font-sans"
      >
        {/* Encabezado Empresa + Título del Formato */}
        <div className="border-b-2 border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-slate-600 uppercase">
              HYPERION DIGITAL SECURITY S.A.C.
            </p>
            <h2 className="text-base font-extrabold text-slate-900 uppercase mt-0.5">
              {p.type === 'OVERTIME_AUTH'
                ? 'Papeleta de Autorización de Horas Extras'
                : p.type === 'PERSONAL_PERMIT_DAYS'
                ? 'Papeleta de Permiso Personal (Por Días)'
                : 'Papeleta de Permiso Personal (Por Horas)'}
            </h2>
          </div>
          <div className="text-right font-mono text-[11px]">
            <p>
              <strong>Fecha:</strong> {fmtDate(createdDt)}
            </p>
            <p className="mt-0.5">
              <strong>Estado:</strong>{' '}
              <span
                className={`px-2 py-0.5 rounded font-bold ${
                  p.status === 'APPROVED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : p.status === 'REJECTED'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {p.status === 'APPROVED'
                  ? 'APROBADA'
                  : p.status === 'REJECTED'
                  ? 'RECHAZADA'
                  : 'PENDIENTE'}
              </span>
            </p>
          </div>
        </div>

        {/* DATOS DEL TRABAJADOR / COLABORADOR */}
        <div className="border border-slate-400 rounded p-3 space-y-2 bg-slate-50">
          <p className="font-bold uppercase text-[11px] text-slate-700 border-b border-slate-300 pb-1">
            {p.type === 'OVERTIME_AUTH' ? 'Datos del Trabajador' : 'Datos del Colaborador'}
          </p>
          <p>
            <strong>Nombre:</strong> {p.user.name} {p.user.lastName}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <p>
              <strong>DNI:</strong> {p.user.dni}
            </p>
            <p>
              <strong>Área:</strong> {p.area || p.user.jobTitle || 'No especificada'}
            </p>
          </div>
        </div>

        {/* CUERPO ESPECÍFICO SEGÚN FORMATO */}
        {p.type === 'OVERTIME_AUTH' ? (
          <>
            <div className="border border-slate-400 rounded p-3 space-y-2">
              <p className="font-bold uppercase text-[11px] text-slate-700 border-b border-slate-300 pb-1">
                Programación del Sobretiempo
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <p>
                  <strong>Fecha del sobretiempo:</strong> {fmtDate(startDt)}
                </p>
                <p>
                  <strong>Hora de Inicio:</strong>{' '}
                  {p.metadata?.startTimeStr || fmtTime(startDt)}
                </p>
                <p>
                  <strong>Hora de Término:</strong>{' '}
                  {p.metadata?.endTimeStr || fmtTime(endDt)}
                </p>
              </div>
            </div>

            <div className="border border-slate-400 rounded p-3 space-y-1.5">
              <p className="font-bold uppercase text-[11px] text-slate-700">
                Justificación del Trabajo
              </p>
              <p className="text-slate-800 whitespace-pre-wrap">
                <strong>Motivo / Tarea a realizar:</strong> {p.reason}
              </p>
            </div>

            <div className="border border-slate-400 rounded p-3 space-y-1.5">
              <p className="font-bold uppercase text-[11px] text-slate-700">
                Destino del Sobretiempo
              </p>
              <p>
                {checkBox(p.overtimeCompensation !== 'COMPENSATED_REST')}
                Serán pagadas en dinero
              </p>
              <p>
                {checkBox(p.overtimeCompensation === 'COMPENSATED_REST')}
                Serán compensadas con descanso
              </p>
            </div>

            <div className="border border-slate-400 rounded p-3 space-y-2 bg-slate-50">
              <p className="font-bold uppercase text-[11px] text-slate-700 border-b border-slate-300 pb-1">
                Control de Ejecución (Llenar al finalizar la jornada)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <p>
                  <strong>Hora real de ingreso al sobretiempo:</strong>{' '}
                  {p.actualOvertimeStart || '_________________'}
                </p>
                <p>
                  <strong>Hora real de salida del sobretiempo:</strong>{' '}
                  {p.actualOvertimeEnd || '_________________'}
                </p>
              </div>
              <p>
                <strong>TOTAL HORAS REALIZADAS:</strong>{' '}
                {p.actualOvertimeSummary || '________ horas con ________ minutos.'}
              </p>
            </div>
          </>
        ) : (
          <>
            {/* DETALLE DEL PERMISO (POR DÍAS O POR HORAS) */}
            <div className="border border-slate-400 rounded p-3 space-y-2">
              <p className="font-bold uppercase text-[11px] text-slate-700 border-b border-slate-300 pb-1">
                Detalle del Permiso
              </p>
              {p.type === 'PERSONAL_PERMIT_DAYS' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <p>
                      <strong>Fecha que inicia permiso:</strong> {fmtDate(startDt)}
                    </p>
                    <p>
                      <strong>Fecha que finaliza permiso:</strong> {fmtDate(endDt)}
                    </p>
                  </div>
                  <p>
                    <strong>Total de días:</strong>{' '}
                    {p.metadata?.totalDays ?? diffDays} día(s)
                  </p>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <p>
                      <strong>Fecha del permiso:</strong> {fmtDate(startDt)}
                    </p>
                    <p>
                      <strong>Hora de salida:</strong>{' '}
                      {p.metadata?.exitTimeStr || fmtTime(startDt)}
                    </p>
                    <p>
                      <strong>Hora de retorno:</strong>{' '}
                      {p.metadata?.returnTimeStr || fmtTime(endDt)}
                    </p>
                  </div>
                  <p>
                    <strong>Total horas/minutos:</strong>{' '}
                    {p.metadata?.durationText || `${diffHours} hora(s) con ${diffMins} minuto(s)`}
                  </p>
                </>
              )}
            </div>

            {/* MOTIVO DEL PERMISO */}
            <div className="border border-slate-400 rounded p-3 space-y-1.5">
              <p className="font-bold uppercase text-[11px] text-slate-700 border-b border-slate-300 pb-1">
                Motivo del Permiso
              </p>
              <p>
                {checkBox(p.permitReasonCategory === 'HEALTH')}
                Salud (Cita médica / Emergencia)
              </p>
              <p>
                {checkBox(p.permitReasonCategory === 'PERSONAL_JUDICIAL')}
                Trámites Personales / Judiciales
              </p>
              <p>
                {checkBox(p.permitReasonCategory === 'FAMILY')}
                Temas Familiares
              </p>
              <p>
                {checkBox(
                  p.permitReasonCategory === 'OTHER' || !p.permitReasonCategory
                )}
                Otros / Sustento: <span className="underline">{p.reason}</span>
              </p>
            </div>

            {/* TIPO DE PERMISO (A MARCAR POR RR.HH. / JEFE) */}
            <div className="border border-slate-400 rounded p-3 space-y-1.5 bg-slate-50">
              <p className="font-bold uppercase text-[11px] text-slate-700 border-b border-slate-300 pb-1">
                Tipo de Permiso (A marcar por RR.HH. / Jefe)
              </p>
              <p>
                {checkBox(p.permitPayType === 'WITH_PAY')}
                <strong>Con goce de haber</strong> (Pagado / Licencia legal)
              </p>
              <p>
                {checkBox(p.permitPayType === 'WITHOUT_PAY')}
                <strong>Sin goce de haber</strong> (Sujeto a descuento)
              </p>
              <p>
                {checkBox(p.permitPayType === 'SUBJECT_TO_RECOVERY')}
                <strong>Sujeto a recuperación</strong> (Se recuperan las horas el/los días:{' '}
                <span className="underline">
                  {p.recoveryDates || '_______________________'}
                </span>
                )
              </p>
            </div>
          </>
        )}

        {/* Si fue RECHAZADA, mostrar motivo */}
        {p.status === 'REJECTED' && (
          <div className="border border-rose-400 bg-rose-50 text-rose-900 rounded p-3">
            <p className="font-bold uppercase text-[11px]">Solicitud Rechazada</p>
            <p className="mt-0.5">
              <strong>Motivo:</strong> {p.rejectionReason || 'No especificado'}
            </p>
          </div>
        )}

        {/* PIE DE FIRMAS (EMPLEADO / JEFE DIRECTO / RRHH) */}
        <div className="grid grid-cols-3 gap-4 pt-6 text-center text-[11px]">
          <div className="flex flex-col items-center justify-end">
            <div className="h-16 flex items-center justify-center mb-1">
              {empSigSrc ? (
                <img
                  src={empSigSrc}
                  alt="Firma Empleado"
                  className="max-h-14 object-contain"
                />
              ) : (
                <span className="text-[10px] text-slate-400 italic">
                  {p.employeeSignature ? 'Firmado digitalmente' : 'Sin firma'}
                </span>
              )}
            </div>
            <div className="w-full border-t border-slate-800 pt-1 font-bold">
              Firma del Empleado
            </div>
          </div>

          <div className="flex flex-col items-center justify-end">
            <div className="h-16 flex items-center justify-center mb-1">
              {p.status === 'APPROVED' && (
                <span className="text-[10px] font-bold text-emerald-700 border border-emerald-600 px-2 py-0.5 rounded">
                  APROBADO ({p.approvedBy || 'Jefatura'})
                </span>
              )}
            </div>
            <div className="w-full border-t border-slate-800 pt-1 font-bold">
              Firma del Jefe Directo
            </div>
          </div>

          <div className="flex flex-col items-center justify-end">
            <div className="h-16 flex items-center justify-center mb-1">
              {p.status === 'APPROVED' && (
                <span className="text-[10px] font-mono text-blue-800">
                  {p.signatureCode ? `Cód: ${p.signatureCode.slice(0, 12)}` : 'Validado RR.HH.'}
                </span>
              )}
            </div>
            <div className="w-full border-t border-slate-800 pt-1 font-bold">
              Firma de RRHH
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <FileCheck2 className="w-6 h-6 text-[#00BFA5]" />
            Permisos, Horas Extras y Papeletas Digitales
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Gestión de papeletas de horas extras, permisos por días y por horas con firma digital e impacto en asistencia.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 bg-[#005F87] hover:bg-[#005F87]/80 text-white text-xs font-bold px-4 py-2.5 rounded-lg shadow-md border border-[#00BFA5]/30 transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4 text-[#00BFA5]" />
          Nueva Solicitud de Papeleta
        </button>
      </div>

      {/* Pestañas de Filtro por Estado */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-[#005F87] text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Todas ({permissions.length})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('PENDING')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
            statusFilter === 'PENDING'
              ? 'bg-amber-600 text-white'
              : 'text-amber-400 hover:bg-slate-900'
          }`}
        >
          ⏳ Pendientes ({pendingCount})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('APPROVED')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
            statusFilter === 'APPROVED'
              ? 'bg-emerald-700 text-white'
              : 'text-emerald-400 hover:bg-slate-900'
          }`}
        >
          ✓ Aprobadas ({permissions.filter((p) => p.status === 'APPROVED').length})
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('REJECTED')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
            statusFilter === 'REJECTED'
              ? 'bg-rose-700 text-white'
              : 'text-rose-400 hover:bg-slate-900'
          }`}
        >
          ✕ Rechazadas ({permissions.filter((p) => p.status === 'REJECTED').length})
        </button>
      </div>

      {/* Lista de Solicitudes */}
      {loading ? (
        <p className="text-xs text-slate-500 text-center py-8">
          Cargando registros de papeletas y permisos...
        </p>
      ) : filteredPermissions.length === 0 ? (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
          No existen solicitudes en esta categoría.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredPermissions.map((p) => {
            const isBusy = processingId === p.id;
            const isUnpaid =
              p.permitPayType === 'WITHOUT_PAY' ||
              p.reason?.toUpperCase().includes('SIN GOCE');

            return (
              <div
                key={p.id}
                className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 hover:border-slate-700 transition"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">
                      {p.user ? `${p.user.name} ${p.user.lastName}` : 'Colaborador'}
                    </span>
                    <span className="text-[10px] font-mono bg-slate-800 text-slate-400 px-2 py-0.5 rounded">
                      DNI: {p.user?.dni}
                    </span>
                    {(p.area || p.user?.jobTitle) && (
                      <span className="text-[10px] bg-slate-900 text-slate-300 border border-slate-700 px-2 py-0.5 rounded">
                        Área: {p.area || p.user?.jobTitle}
                      </span>
                    )}
                    {p.status === 'APPROVED' && p.type !== 'OVERTIME_AUTH' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-teal-950/70 text-[#00BFA5] border border-[#00BFA5]/30 px-2 py-0.5 rounded">
                        <CalendarCheck className="w-3 h-3" />
                        Sincronizado en Asistencia
                      </span>
                    )}
                  </div>

                  <p className="text-xs font-semibold text-[#00BFA5]">
                    {mapTypeLabel(p.type)}
                  </p>
                  <p className="text-xs text-slate-300">{p.reason}</p>

                  {p.type === 'OVERTIME_AUTH' && p.overtimeCompensation && (
                    <p className="text-[11px] text-indigo-400 font-medium">
                      Destino solicitado:{' '}
                      {p.overtimeCompensation === 'COMPENSATED_REST'
                        ? 'Serán compensadas con descanso'
                        : 'Serán pagadas en dinero'}
                    </p>
                  )}

                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 pt-0.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    Desde: {new Date(p.startDate).toLocaleString('es-PE')} — Hasta:{' '}
                    {new Date(p.endDate).toLocaleString('es-PE')}
                  </div>

                  {p.status === 'REJECTED' && p.rejectionReason && (
                    <div className="mt-2 flex items-start gap-1.5 text-[11px] text-rose-400 bg-rose-950/30 border border-rose-900/50 rounded-lg px-3 py-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <strong>Motivo de rechazo:</strong> {p.rejectionReason}
                      </span>
                    </div>
                  )}
                </div>

                {/* Acciones de RRHH / Jefatura */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Botón Ver Papeleta Llenada (Formato Oficial) */}
                  <button
                    onClick={() => setPreviewPermission(p)}
                    className="flex items-center gap-1.5 bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-700/60 text-indigo-300 text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-300" />
                    Ver Papeleta
                  </button>

                  {p.employeeSignature ? (
                    <button
                      onClick={() => setSelectedSignature(p.employeeSignature!)}
                      className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#00BFA5]" />
                      Ver Firma
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 italic">Sin firma previa</span>
                  )}

                  {p.status === 'APPROVED' && (
                    <button
                      onClick={() => {
                        const identifier = p.signatureCode || p.id;
                        window.open(`/api/v1/hr/permissions/${identifier}/download`, '_blank');
                      }}
                      className="flex items-center gap-1.5 bg-blue-950/60 hover:bg-blue-900 border border-blue-800 text-blue-400 text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-400" />
                      PDF Firmado
                    </button>
                  )}

                  {p.status === 'PENDING' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={isBusy}
                        onClick={() => openApproveModal(p)}
                        className="flex items-center gap-1 bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-800 text-emerald-400 text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isBusy ? 'Procesando...' : 'Aprobar y Firmar'}
                      </button>

                      <button
                        disabled={isBusy}
                        onClick={() => openRejectModal(p)}
                        className="flex items-center gap-1 bg-rose-950/60 hover:bg-rose-900 border border-rose-800 text-rose-400 text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" /> Rechazar
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {p.status === 'APPROVED' && p.type !== 'OVERTIME_AUTH' && (
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            isUnpaid
                              ? 'bg-amber-950/60 text-amber-400 border-amber-700/50'
                              : p.permitPayType === 'SUBJECT_TO_RECOVERY'
                              ? 'bg-indigo-950/60 text-indigo-400 border-indigo-700/50'
                              : 'bg-sky-950/60 text-sky-400 border-sky-700/50'
                          }`}
                        >
                          {isUnpaid
                            ? 'SIN GOCE DE HABER'
                            : p.permitPayType === 'SUBJECT_TO_RECOVERY'
                            ? 'SUJETO A RECUPERACIÓN'
                            : 'CON GOCE DE HABER'}
                        </span>
                      )}
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold border ${
                          p.status === 'APPROVED'
                            ? 'bg-emerald-950/50 text-emerald-400 border-emerald-800/50'
                            : 'bg-rose-950/50 text-rose-400 border-rose-800/50'
                        }`}
                      >
                        {p.status === 'APPROVED' ? 'Aprobado' : 'Rechazado'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Vista Previa del Formato Oficial Llenado */}
      {previewPermission && (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4 z-50 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 p-5 shadow-2xl border border-slate-700 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#00BFA5]" />
                Vista Previa de Papeleta Oficial
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 bg-[#005F87] hover:bg-[#005F87]/80 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPermission(null)}
                  className="text-slate-400 hover:text-white cursor-pointer p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {renderOfficialPapeletaDocument(previewPermission)}

            {previewPermission.status === 'PENDING' && (
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewPermission;
                    setPreviewPermission(null);
                    openRejectModal(target);
                  }}
                  className="rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-700 px-4 py-2 text-xs font-bold text-rose-300 cursor-pointer"
                >
                  Rechazar Papeleta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = previewPermission;
                    setPreviewPermission(null);
                    openApproveModal(target);
                  }}
                  className="rounded-lg bg-emerald-700 hover:bg-emerald-600 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Aprobar y Firmar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Visor de Firma Táctil */}
      {selectedSignature && (() => {
        const imgSrc = resolveSignatureImageSrc(selectedSignature);
        return (
          <div className="fixed inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 z-50">
            <div className="w-full max-w-md rounded-2xl bg-slate-900 p-6 shadow-2xl border border-slate-800 text-slate-200 space-y-4 text-center">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Signature className="w-4 h-4 text-[#00BFA5]" />
                  Evidencia de Firma Digital Táctil
                </h3>
                <button
                  onClick={() => setSelectedSignature(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-700 flex items-center justify-center min-h-[160px] overflow-hidden">
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt="Firma Digital Colaborador"
                    className="max-h-40 max-w-full object-contain"
                  />
                ) : (
                  <p className="text-xs text-slate-700 font-mono break-all">
                    Confirmación Biométrica: {selectedSignature}
                  </p>
                )}
              </div>

              <p className="text-[11px] text-slate-400 italic">
                Conforme a la normativa SUNAFIL e ISO 27001 para la no-repudiación de papeletas digitales.
              </p>

              <button
                onClick={() => setSelectedSignature(null)}
                className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 py-2 text-xs font-bold text-white transition cursor-pointer"
              >
                Cerrar Visor
              </button>
            </div>
          </div>
        );
      })()}

      {/* Modal de Aprobación (Permisos vs Horas Extras) */}
      {approveTarget && (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 z-50">
          <div className="w-full max-w-lg rounded-2xl bg-slate-950 p-6 shadow-2xl border border-slate-800 text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Aprobar {mapTypeLabel(approveTarget.type)}
                </h3>
                <p className="text-xs text-slate-400">
                  Colaborador: {approveTarget.user.name} {approveTarget.user.lastName} (DNI: {approveTarget.user.dni})
                </p>
              </div>
              <button
                onClick={() => setApproveTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confirmApprove} className="space-y-4">
              {approveTarget.type === 'OVERTIME_AUTH' ? (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-[#00BFA5]">
                    CONTROL DE EJECUCIÓN DE SOBRETIEMPO (Opcional al aprobar)
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-300 block mb-1">
                        Hora real ingreso sobretiempo
                      </label>
                      <input
                        type="time"
                        className={inputClass}
                        value={actualOvertimeStart}
                        onChange={(e) => setActualOvertimeStart(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-300 block mb-1">
                        Hora real salida sobretiempo
                      </label>
                      <input
                        type="time"
                        className={inputClass}
                        value={actualOvertimeEnd}
                        onChange={(e) => setActualOvertimeEnd(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">
                      Total horas realizadas
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: 2 horas con 0 minutos"
                      className={inputClass}
                      value={actualOvertimeSummary}
                      onChange={(e) => setActualOvertimeSummary(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-[#00BFA5]">
                    TIPO DE PERMISO (A marcar por RR.HH. / Jefe Directo)
                  </p>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="permitPayType"
                        checked={permitPayType === 'WITH_PAY'}
                        onChange={() => setPermitPayType('WITH_PAY')}
                      />
                      <span>Con goce de haber (Pagado / Licencia legal)</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="permitPayType"
                        checked={permitPayType === 'WITHOUT_PAY'}
                        onChange={() => setPermitPayType('WITHOUT_PAY')}
                      />
                      <span>Sin goce de haber (Sujeto a descuento)</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="permitPayType"
                        checked={permitPayType === 'SUBJECT_TO_RECOVERY'}
                        onChange={() => setPermitPayType('SUBJECT_TO_RECOVERY')}
                      />
                      <span>Sujeto a recuperación de horas</span>
                    </label>
                  </div>

                  {permitPayType === 'SUBJECT_TO_RECOVERY' && (
                    <div>
                      <label className="text-[11px] text-slate-300 block mb-1">
                        Días / Horario en que se recuperarán las horas *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Sábado 12/12 de 13:00 a 15:00"
                        className={inputClass}
                        value={recoveryDates}
                        onChange={(e) => setRecoveryDates(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setApproveTarget(null)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={processingId === approveTarget.id}
                  className="rounded-lg bg-emerald-700 hover:bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md"
                >
                  {processingId === approveTarget.id
                    ? 'Firmando PDF...'
                    : 'Confirmar Aprobación y Firmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Rechazo con Motivo Obligatorio */}
      {rejectTarget && (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 z-50">
          <div className="w-full max-w-md rounded-2xl bg-slate-950 p-6 shadow-2xl border border-rose-900/60 text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-rose-400 flex items-center gap-2">
                <X className="w-5 h-5" />
                Rechazar Solicitud de Papeleta
              </h3>
              <button
                onClick={() => setRejectTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Indique el motivo por el cual rechaza la solicitud de{' '}
              <strong className="text-white">
                {rejectTarget.user.name} {rejectTarget.user.lastName}
              </strong>
              . Este mensaje se mostrará directamente en su aplicación móvil.
            </p>

            <form onSubmit={confirmReject} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Motivo del Rechazo *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Ej: No se cuenta con cobertura operativa en esa franja horaria..."
                  className={inputClass}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={processingId === rejectTarget.id}
                  className="rounded-lg bg-rose-700 hover:bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md"
                >
                  {processingId === rejectTarget.id ? 'Rechazando...' : 'Confirmar Rechazo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nueva Solicitud desde Web */}
      {showModal && (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 z-50">
          <div className="w-full max-w-lg rounded-2xl bg-slate-950 p-6 shadow-2xl border border-slate-800 text-slate-200 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-[#00BFA5]" />
                Registrar Solicitud de Papeleta
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Seleccione el formato oficial (Horas Extras, Permiso por Días o Permiso por Horas).
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Colaborador
                </label>
                <select
                  required
                  className={inputClass}
                  value={formData.userId}
                  onChange={(e) => setFormData({ ...formData, userId: e.target.value })}
                >
                  <option value="">-- Seleccione Colaborador --</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.lastName} (DNI: {u.dni})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Formato de Papeleta
                  </label>
                  <select
                    className={inputClass}
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  >
                    <option value="PERSONAL_PERMIT_HOURS">Permiso Personal (Por Horas)</option>
                    <option value="PERSONAL_PERMIT_DAYS">Permiso Personal (Por Días)</option>
                    <option value="OVERTIME_AUTH">Autorización de Horas Extras</option>
                    <option value="MEDICAL_LEAVE">Descanso Médico (ESSALUD)</option>
                    <option value="VACATION_LEAVE">Saldo de Vacaciones</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Área
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Operaciones"
                    className={inputClass}
                    value={formData.area}
                    onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Fecha / Hora Inicio
                  </label>
                  <input
                    type="datetime-local"
                    required
                    className={inputClass}
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Fecha / Hora Fin
                  </label>
                  <input
                    type="datetime-local"
                    required
                    className={inputClass}
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Motivo / Tarea Justificada
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="Detalle de la solicitud..."
                  className={inputClass}
                  value={formData.reason}
                  onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                />
              </div>

              <div className="flex justify-end space-x-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#005F87] hover:bg-[#005F87]/80 px-4 py-2 text-xs font-bold text-white shadow-md border border-[#00BFA5]/30"
                >
                  Guardar Papeleta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}