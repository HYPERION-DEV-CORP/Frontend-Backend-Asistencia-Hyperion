// src/app/dashboard/users/page.tsx
'use client';

import { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Search,
  Edit,
  ShieldCheck,
  Sliders,
  Fingerprint,
  Smartphone,
  Unlink,
  Home,
} from 'lucide-react';

interface PayrollPolicyOption {
  id: string;
  name: string;
  daysInMonth: number;
  hoursPerDay: number;
  overtimeFirst2HoursRate: number;
}

interface HomeAddressInfo {
  id: string;
  alias: string;
  latitude: number;
  longitude: number;
  radiusM?: number;
  address?: string | null;
}

interface User {
  id: string;
  dni: string;
  biometricCode?: string | null;
  role?: 'EMPLOYEE' | 'HR' | 'ADMIN';
  isSubjectToSupervision?: boolean;
  isRemoteAllowed?: boolean;
  avatarUrl?: string | null;
  boundDeviceId?: string | null;
  lastDeviceIp?: string | null;
  homeAddresses?: HomeAddressInfo[];
  name: string;
  lastName: string;
  email: string;
  jobTitle: string;
  workStartTime: string;
  toleranceMinutes: number;
  homeOfficeQuota: number;
  baseSalary: number;
  payrollPolicyId?: string | null;
  payrollPolicy?: PayrollPolicyOption | null;
  active?: boolean;
  pensionSystem?: string;
  pensionRate?: number;
}

export default function UsersAdminPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [policies, setPolicies] = useState<PayrollPolicyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    dni: '',
    biometricCode: '',
    role: 'EMPLOYEE' as 'EMPLOYEE' | 'HR' | 'ADMIN',
    isSubjectToSupervision: true,
    isRemoteAllowed: false,
    name: '',
    lastName: '',
    email: '',
    jobTitle: '',
    workStartTime: '09:00',
    toleranceMinutes: 10,
    homeOfficeQuota: 4,
    baseSalary: 1500,
    payrollPolicyId: '',
    pensionSystem: 'AFP',
    pensionRate: 11.37,
  });

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/v1/users');
      const data = await res.json();
      if (data.success) setUsers(data.users || []);
    } catch (err) {
      console.error('Error cargando usuarios:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchPolicies = async () => {
    try {
      const res = await fetch('/api/v1/hr/policies');
      const data = await res.json();
      if (data.success) setPolicies(data.policies || []);
    } catch (err) {
      console.error('Error cargando políticas:', err);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchPolicies();
  }, []);

  const handleOpenCreate = () => {
    setEditingUser(null);
    setFormData({
      dni: '',
      biometricCode: '',
      role: 'EMPLOYEE',
      isSubjectToSupervision: true,
      isRemoteAllowed: false,
      name: '',
      lastName: '',
      email: '',
      jobTitle: '',
      workStartTime: '09:00',
      toleranceMinutes: 10,
      homeOfficeQuota: 4,
      baseSalary: 1500,
      payrollPolicyId: '',
      pensionSystem: 'AFP',
      pensionRate: 13,
    });
    setShowModal(true);
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setFormData({
      dni: user.dni,
      biometricCode: user.biometricCode || '',
      role: user.role || 'EMPLOYEE',
      isSubjectToSupervision: user.isSubjectToSupervision ?? true,
      isRemoteAllowed: user.isRemoteAllowed ?? false,
      name: user.name,
      lastName: user.lastName,
      email: user.email,
      jobTitle: user.jobTitle,
      workStartTime: user.workStartTime,
      toleranceMinutes: user.toleranceMinutes,
      homeOfficeQuota: user.homeOfficeQuota || 4,
      baseSalary: user.baseSalary || 0,
      payrollPolicyId: user.payrollPolicyId || '',
      pensionSystem: user.pensionSystem || 'AFP',
      pensionRate: user.pensionRate ?? 13,
    });
    setShowModal(true);
  };

  const handleUnlinkDevice = async (user: User) => {
    const confirmed = window.confirm(
      `¿Desea desvincular el teléfono móvil de ${user.name} ${user.lastName}?\n\nEl trabajador podrá iniciar sesión y vincular un nuevo dispositivo en su próximo ingreso.`
    );
    if (!confirmed) return;

    setUnlinkingId(user.id);
    try {
      const res = await fetch(`/api/v1/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ boundDeviceId: null }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        alert('Dispositivo móvil desvinculado correctamente.');
        if (editingUser?.id === user.id) {
          setEditingUser({ ...editingUser, boundDeviceId: null });
        }
        fetchUsers();
      } else {
        alert(data.error || 'No se pudo desvincular el dispositivo.');
      }
    } catch {
      alert('Error de conexión al desvincular el dispositivo.');
    } finally {
      setUnlinkingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (editingUser && !editingUser.id) {
      alert('Error: No se encontró el ID del usuario seleccionado');
      return;
    }

    const endpoint = editingUser ? `/api/v1/users/${editingUser.id}` : '/api/v1/users';
    const method = editingUser ? 'PUT' : 'POST';

    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (res.ok) {
        alert(editingUser ? 'Configuración actualizada' : 'Trabajador registrado');
        setShowModal(false);
        fetchUsers();
      } else {
        alert(data.details || data.error || 'Error procesando la solicitud');
      }
    } catch {
      alert('Error de conexión con el servidor');
    }
  };

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.lastName.toLowerCase().includes(search.toLowerCase()) ||
      u.dni.includes(search)
  );

  const inputClass =
    'w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#00BFA5] focus:outline-none focus:ring-1 focus:ring-[#00BFA5] font-semibold';

  const getRoleBadge = (role?: string) => {
    if (role === 'ADMIN') {
      return (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-950/80 text-indigo-300 border border-indigo-800/60">
          Gerencia / Admin
        </span>
      );
    }
    if (role === 'HR') {
      return (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800/60">
          RRHH
        </span>
      );
    }
    return (
      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
        Trabajador
      </span>
    );
  };

  const getInitials = (name: string, lastName: string) =>
    `${name?.charAt(0) || ''}${lastName?.charAt(0) || ''}`.toUpperCase();

  return (
    <div className="space-y-6">
      {/* ENCABEZADO */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-[#00BFA5]" />
            Administración de Personal y Parámetros Laborales
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Gestión de fichas de colaboradores, dispositivos vinculados, trabajo remoto y fiscalización SUNAFIL.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-2 bg-[#005F87] hover:bg-[#005F87]/80 text-white text-xs font-bold px-4 py-2.5 rounded-lg shadow-md border border-[#00BFA5]/30 transition"
        >
          <UserPlus className="w-4 h-4 text-[#00BFA5]" />
          Registrar Nuevo Trabajador
        </button>
      </div>

      {/* BUSCADOR */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
        <input
          type="text"
          placeholder="Buscar trabajador por Nombre, Apellido o DNI..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-xl pl-9 pr-4 py-2.5 focus:outline-none focus:border-[#00BFA5]"
        />
      </div>

      {/* TABLA PRINCIPAL DE USUARIOS */}
      <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs text-slate-300">
          <thead className="bg-slate-900/80 text-slate-400 uppercase tracking-wider text-[10px] border-b border-slate-800">
            <tr>
              <th className="px-5 py-3.5">Trabajador / Documento</th>
              <th className="px-5 py-3.5">Cargo / Rol y Fiscalización</th>
              <th className="px-5 py-3.5">Dispositivo Móvil</th>
              <th className="px-5 py-3.5">Ingreso / Tolerancia</th>
              <th className="px-5 py-3.5">Home Office</th>
              <th className="px-5 py-3.5">Sueldo Base</th>
              <th className="px-5 py-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-8 text-slate-500">
                  Cargando directorio de personal...
                </td>
              </tr>
            ) : filteredUsers.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-8 text-slate-500">
                  No hay trabajadores registrados.
                </td>
              </tr>
            ) : (
              filteredUsers.map((u) => {
                const isSupervised = u.isSubjectToSupervision ?? true;
                const homePoint = u.homeAddresses?.[0];
                return (
                  <tr key={u.id} className="hover:bg-slate-900/50 transition">
                    <td className="px-5 py-3.5 font-semibold text-white">
                      <div className="flex items-center gap-3">
                        {u.avatarUrl ? (
                          <img
                            src={u.avatarUrl}
                            alt={`${u.name} ${u.lastName}`}
                            className="w-9 h-9 rounded-full object-cover border border-[#00BFA5]/50 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[11px] font-bold text-[#00BFA5] shrink-0">
                            {getInitials(u.name, u.lastName)}
                          </div>
                        )}
                        <div>
                          <div>
                            {u.name} {u.lastName}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-[10px] font-mono text-slate-500">
                            <span>DNI: {u.dni}</span>
                            {u.biometricCode && (
                              <span className="inline-flex items-center gap-0.5 text-[#00BFA5]">
                                <Fingerprint className="w-3 h-3" /> #{u.biometricCode}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-slate-200 font-medium">{u.jobTitle || 'Especialista'}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {getRoleBadge(u.role)}
                        {isSupervised ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/70 text-emerald-400 border border-emerald-800/50">
                            Fiscalizado
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-800/50">
                            Exonerado (Art. 5)
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500 flex items-center gap-1">
                        <Sliders className="w-3 h-3 text-[#00BFA5]" />
                        {u.payrollPolicy?.name || 'Estándar General'}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {u.boundDeviceId ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800/50">
                            <Smartphone className="w-3 h-3" /> Vinculado
                          </span>
                          {u.lastDeviceIp && (
                            <div className="text-[10px] font-mono text-slate-500">
                              IP: {u.lastDeviceIp}
                            </div>
                          )}
                          <div>
                            <button
                              type="button"
                              disabled={unlinkingId === u.id}
                              onClick={() => handleUnlinkDevice(u)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-300 hover:text-rose-200 bg-rose-950/60 hover:bg-rose-950 px-2 py-0.5 rounded border border-rose-800/60 transition"
                            >
                              <Unlink className="w-3 h-3" />
                              {unlinkingId === u.id ? 'Desvinculando...' : 'Desvincular Celular'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                          Sin equipo vinculado
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono">
                      <span className="text-slate-200 font-bold">{u.workStartTime}</span>
                      <span className="ml-2 rounded bg-amber-950/60 text-amber-400 border border-amber-800/50 px-2 py-0.5 text-[10px] font-bold">
                        +{u.toleranceMinutes}m tol
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {u.isRemoteAllowed ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 bg-amber-950/60 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-800/50">
                            <Home className="w-3 h-3" /> Autorizado ({u.homeOfficeQuota ?? 4}d)
                          </span>
                          {homePoint ? (
                            <div className="text-[10px] text-slate-400 font-mono">
                              Punto: {homePoint.latitude.toFixed(4)}, {homePoint.longitude.toFixed(4)} ({homePoint.radiusM || 50}m)
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500">Sin punto GPS registrado</div>
                          )}
                        </div>
                      ) : (
                        <span className="bg-slate-900 text-slate-500 text-[10px] font-semibold px-2 py-1 rounded border border-slate-800">
                          Solo Presencial
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono font-bold text-white">
                      S/ {u.baseSalary?.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleOpenEdit(u)}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-[#00BFA5] bg-slate-900 hover:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700 transition"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL DE REGISTRO Y EDICIÓN */}
      {showModal && (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 z-50">
          <div className="w-full max-w-lg rounded-2xl bg-slate-950 p-6 shadow-2xl border border-slate-800 text-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              {editingUser?.avatarUrl && (
                <img
                  src={editingUser.avatarUrl}
                  alt={editingUser.name}
                  className="w-12 h-12 rounded-full object-cover border-2 border-[#00BFA5]"
                />
              )}
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#00BFA5]" />
                  {editingUser ? `Editar Parámetros: ${editingUser.name}` : 'Registrar Nuevo Trabajador'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure el rol, dispositivo móvil, trabajo remoto y régimen laboral.
                </p>
              </div>
            </div>

            {editingUser && (
              <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/70 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-slate-300 block">
                    Seguridad de Dispositivo Móvil
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 block">
                    {editingUser.boundDeviceId
                      ? `ID: ${editingUser.boundDeviceId} | IP: ${editingUser.lastDeviceIp || 'N/A'}`
                      : 'Ningún dispositivo vinculado actualmente'}
                  </span>
                </div>
                {editingUser.boundDeviceId && (
                  <button
                    type="button"
                    disabled={unlinkingId === editingUser.id}
                    onClick={() => handleUnlinkDevice(editingUser)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-300 hover:text-white bg-rose-950/80 hover:bg-rose-800 px-3 py-1.5 rounded-lg border border-rose-700/60 transition shrink-0"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    Desvincular
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {!editingUser && (
                <>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">DNI</label>
                    <input
                      type="text"
                      placeholder="Ingrese DNI (8 dígitos)"
                      required
                      className={inputClass}
                      value={formData.dni}
                      onChange={(e) => setFormData({ ...formData, dni: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Nombres</label>
                      <input
                        type="text"
                        placeholder="Nombres"
                        required
                        className={inputClass}
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 block mb-1">Apellidos</label>
                      <input
                        type="text"
                        placeholder="Apellidos"
                        required
                        className={inputClass}
                        value={formData.lastName}
                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">Correo Electrónico</label>
                    <input
                      type="email"
                      placeholder="correo@hyperion.com"
                      required
                      className={inputClass}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                </>
              )}

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">Cargo / Puesto</label>
                <input
                  type="text"
                  placeholder="Ej: Especialista de Ciberseguridad / Gerente"
                  required
                  className={inputClass}
                  value={formData.jobTitle}
                  onChange={(e) => setFormData({ ...formData, jobTitle: e.target.value })}
                />
              </div>

              {/* ROL EN EL SISTEMA Y CÓDIGO BIOMÉTRICO */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Rol en el Sistema
                  </label>
                  <select
                    className={inputClass}
                    value={formData.role}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        role: e.target.value as 'EMPLOYEE' | 'HR' | 'ADMIN',
                      })
                    }
                  >
                    <option value="EMPLOYEE">Trabajador (Estándar)</option>
                    <option value="HR">Recursos Humanos (RRHH)</option>
                    <option value="ADMIN">Gerencia / Administrador</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    ID Reloj Biométrico (EnNo)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 00000001"
                    className={`${inputClass} font-mono`}
                    value={formData.biometricCode}
                    onChange={(e) => setFormData({ ...formData, biometricCode: e.target.value })}
                  />
                </div>
              </div>

              {/* CONTROL DE FISCALIZACIÓN D.S. N° 004-2006-TR */}
              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-800 bg-slate-900/70 cursor-pointer hover:border-[#00BFA5]/50 transition">
                <input
                  type="checkbox"
                  checked={formData.isSubjectToSupervision}
                  onChange={(e) =>
                    setFormData({ ...formData, isSubjectToSupervision: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-[#00BFA5] cursor-pointer shrink-0"
                />
                <div>
                  <span className="text-xs font-bold text-white block">
                    Sujeto a Fiscalización de Asistencia (D.S. N° 004-2006-TR)
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5">
                    {formData.isSubjectToSupervision
                      ? 'Activo: Marca ingreso/salida y genera tardanzas o faltas injustificadas si no asiste.'
                      : 'Exonerado (Art. 5): Personal de dirección / no fiscalizado. No genera faltas automáticas.'}
                  </span>
                </div>
              </label>

              {/* HABILITAR TRABAJO REMOTO (HOME OFFICE) */}
              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-800 bg-slate-900/70 cursor-pointer hover:border-amber-500/50 transition">
                <input
                  type="checkbox"
                  checked={formData.isRemoteAllowed}
                  onChange={(e) =>
                    setFormData({ ...formData, isRemoteAllowed: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-amber-500 cursor-pointer shrink-0"
                />
                <div>
                  <span className="text-xs font-bold text-white block">
                    Autorizar Marcación Remota (Home Office con Geocerca)
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5">
                    {formData.isRemoteAllowed
                      ? 'Habilitado: El trabajador puede registrar su punto único de hogar y marcar dentro del radio autorizado.'
                      : 'Deshabilitado: Solo puede marcar asistencia presencial dentro de sedes de la empresa.'}
                  </span>
                </div>
              </label>

              {/* ASIGNACIÓN CENTRALIZADA DE RÉGIMEN */}
              <div className="pt-2 border-t border-slate-800">
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Política / Régimen de Planilla
                </label>
                <select
                  className={inputClass}
                  value={formData.payrollPolicyId || ''}
                  onChange={(e) => setFormData({ ...formData, payrollPolicyId: e.target.value })}
                >
                  <option value="">-- Asignar Estándar (0 días / 0h / HE: 0%-0%) --</option>
                  {policies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.name} ({pol.daysInMonth}d / {pol.hoursPerDay}h - HE: x{pol.overtimeFirst2HoursRate})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Hora Ingreso</label>
                  <input
                    type="time"
                    required
                    className={inputClass}
                    value={formData.workStartTime}
                    onChange={(e) => setFormData({ ...formData, workStartTime: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Tolerancia (Minutos)</label>
                  <input
                    type="number"
                    required
                    className={inputClass}
                    value={formData.toleranceMinutes}
                    onChange={(e) => setFormData({ ...formData, toleranceMinutes: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Cuota Home Office</label>
                  <input
                    type="number"
                    required
                    className={inputClass}
                    value={formData.homeOfficeQuota}
                    onChange={(e) => setFormData({ ...formData, homeOfficeQuota: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">Sueldo Base (S/)</label>
                  <input
                    type="number"
                    required
                    className={inputClass}
                    value={formData.baseSalary}
                    onChange={(e) => setFormData({ ...formData, baseSalary: Number(e.target.value) })}
                  />
                </div>
              </div>

              {/* SISTEMA PENSIONARIO (AFP / ONP) */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Sistema Pensionario
                  </label>
                  <select
                    className={inputClass}
                    value={formData.pensionSystem}
                    onChange={(e) => {
                      const sys = e.target.value;
                      let defaultRate = formData.pensionRate;
                      if (sys === 'ONP') defaultRate = 13.0;
                      else if (sys === 'NONE') defaultRate = 0.0;
                      else if (sys === 'AFP' && defaultRate === 13.0) defaultRate = 11.37;
                      setFormData({
                        ...formData,
                        pensionSystem: sys,
                        pensionRate: defaultRate,
                      });
                    }}
                  >
                    <option value="AFP">AFP (SPP)</option>
                    <option value="ONP">ONP (SNP - 13%)</option>
                    <option value="NONE">Ninguno (0%)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Tasa Retención (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="25"
                    required
                    disabled={formData.pensionSystem === 'NONE'}
                    placeholder="Ej: 11.37"
                    className={`${inputClass} font-mono disabled:opacity-50`}
                    value={formData.pensionRate}
                    onChange={(e) =>
                      setFormData({ ...formData, pensionRate: Number(e.target.value) })
                    }
                  />
                </div>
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
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}