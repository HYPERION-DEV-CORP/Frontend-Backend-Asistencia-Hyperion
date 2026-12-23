// src/lib/permission-rules.ts
import { PermissionType, Role } from '@prisma/client';

export type PermitPayType = 'WITH_PAY' | 'WITHOUT_PAY' | 'SUBJECT_TO_RECOVERY';

export interface PermissionRule {
  label: string;
  description: string;
  allowedCreators: Role[];        // Qué roles pueden emitir esta papeleta
  defaultPayType: PermitPayType | null; // null = RRHH debe elegirlo al aprobar
  requiresPayTypeSelection: boolean;    // true = obligatorio en el modal de aprobación
  requiresAttachment: boolean;          // true = exige sustento (PDF/imagen)
}

export const PERMISSION_RULES: Record<PermissionType, PermissionRule> = {
  // --- SOLICITABLES POR EL EMPLEADO ---
  PERSONAL_PERMIT_HOURS: {
    label: 'Permiso Personal (por horas)',
    description: 'Cita médica, trámite o asunto personal en horario laboral.',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: null,
    requiresPayTypeSelection: true,
    requiresAttachment: false,
  },
  PERSONAL_PERMIT_DAYS: {
    label: 'Permiso Personal (por días)',
    description: 'Ausencia de uno o más días completos por motivos personales.',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: null,
    requiresPayTypeSelection: true,
    requiresAttachment: false,
  },
  VACATION_LEAVE: {
    label: 'Solicitud de Vacaciones',
    description: 'Uso de días de vacaciones según saldo disponible.',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: 'WITH_PAY',
    requiresPayTypeSelection: false,
    requiresAttachment: false,
  },
  MEDICAL_LEAVE: {
    label: 'Descanso Médico (EsSalud / Particular)',
    description: 'Requiere CITT o certificado médico como sustento.',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: 'WITH_PAY',
    requiresPayTypeSelection: false,
    requiresAttachment: true,
  },
  MATERNITY_PATERNITY: {
    label: 'Licencia Maternidad / Paternidad',
    description: 'Licencia legal con goce de haber; requiere sustento.',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: 'WITH_PAY',
    requiresPayTypeSelection: false,
    requiresAttachment: true,
  },
  COMMISSION: {
    label: 'Comisión de Servicio Externo',
    description: 'Salida por encargo de trabajo (recojo, entrega, drop off).',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: 'WITH_PAY',
    requiresPayTypeSelection: false,
    requiresAttachment: false,
  },
  OVERTIME_AUTH: {
    label: 'Autorización de Horas Extras',
    description: 'Solicitud de sobretiempo sujeto a validación del jefe/RRHH.',
    allowedCreators: ['EMPLOYEE', 'HR', 'ADMIN'],
    defaultPayType: 'WITH_PAY',
    requiresPayTypeSelection: false,
    requiresAttachment: false,
  },
  PERSONAL_PERMIT: {
    label: 'Papeleta de Salida (Legado)',
    description: 'Formato anterior mantenido por compatibilidad.',
    allowedCreators: ['HR', 'ADMIN'], // Ya no se ofrece a empleados nuevos
    defaultPayType: null,
    requiresPayTypeSelection: true,
    requiresAttachment: false,
  },
  BIRTHDAY_LEAVE: {
    label: 'Día Libre por Cumpleaños',
    description: 'Beneficio interno con goce de haber otorgado por RRHH (fecha elegida por la empresa).',
    allowedCreators: ['HR', 'ADMIN'],
    defaultPayType: 'WITH_PAY',
    requiresPayTypeSelection: false,
    requiresAttachment: false,
  }
};

// Helper para filtrar opciones en el frontend según el rol del usuario logueado
export function getAvailablePermissionTypes(role: Role): Array<{ type: PermissionType; rule: PermissionRule }> {
  return (Object.entries(PERMISSION_RULES) as Array<[PermissionType, PermissionRule]>)
    .filter(([, rule]) => rule.allowedCreators.includes(role))
    .map(([type, rule]) => ({ type, rule }));
}