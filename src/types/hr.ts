export type HRPosition =
  | 'Dirección General'
  | 'Gerente de Local'
  | 'Maestro Pizzero'
  | 'Hornero & Masa'
  | 'Cajero POS'
  | 'Atención Salón'
  | 'Motorizado Propio';

export type ContractType =
  | 'Planilla MYPE / General'
  | 'Part-Time (Medio Tiempo)'
  | 'Por Turno / Jornal'
  | 'Locación / Apoyo';

export type AttendanceEventType =
  | 'check_in'
  | 'break_start'
  | 'break_end'
  | 'check_out';

export type AttendanceMethod = 'biometric' | 'dni_pin' | 'totp_override' | 'photo_gps';

export interface AttendanceEvidence {
  photoDataUrl: string;
  gesturePrompt: string;
  lightingScore: number; // 0-255 average luminance
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracyMeters?: number;
  gpsDistanceMeters?: number;
  gpsStatus: 'in_range' | 'out_of_range' | 'unavailable';
  detectedBranchId?: string;
  detectedBranchName?: string;
}

export type AttendanceStatus =
  | 'puntual'
  | 'tardanza'
  | 'en_refrigerio'
  | 'salida_completada'
  | 'desbloqueo_totp';

export interface EmployeeHRProfile {
  userId: string;
  position: HRPosition;
  contractType: ContractType;
  baseSalarySoles: number;
  scheduledEntryTime: string; // HH:MM (24h)
  toleranceMinutes: number;
  healthCardNumber: string;
  healthCardExpiry: string; // YYYY-MM-DD
  isDriver: boolean;
  driverLicense?: string;
  soatExpiry?: string; // YYYY-MM-DD
  emergencyContact: string;
  requiresAttendanceToLogin: boolean;
  totpEnabled: boolean;
  personalTotpSecret: string;
  birthday?: string; // YYYY-MM-DD
  hireDate?: string; // YYYY-MM-DD
  bankAccountInfo?: string;
  portalAccessToken?: string; // unique slug/token for public portal
  duties?: string[]; // Responsabilidades y tareas operativas según cargo
}

export interface AttendanceRecord {
  id: string;
  userId: string;
  userName: string;
  credentialCode: string;
  branchId: string;
  branchName: string;
  date: string; // YYYY-MM-DD local
  scheduledEntryTime: string;
  checkInTime?: string; // HH:MM:SS
  breakStartTime?: string;
  breakEndTime?: string;
  checkOutTime?: string;
  method: AttendanceMethod;
  status: AttendanceStatus;
  lateMinutes: number;
  notes?: string;
  evidence?: AttendanceEvidence;
}

export type ShiftType = 'apertura' | 'tarde' | 'punta_noche' | 'descanso';

export interface WeeklyShiftAssignment {
  id: string;
  userId: string;
  branchId: string;
  dayIndex: number; // 0 (Lun) .. 6 (Dom)
  shiftType: ShiftType;
  hoursLabel: string;
  isSupportCover: boolean;
}

export type PayrollMovementType =
  | 'adelanto'
  | 'hora_extra'
  | 'bono_puntualidad'
  | 'consumo_personal';

export interface PayrollMovement {
  id: string;
  userId: string;
  branchId: string;
  date: string;
  type: PayrollMovementType;
  amountSoles: number;
  description: string;
  registeredBy: string;
}

export interface HRSecurityPolicy {
  enforceAttendanceToLogin: boolean;
  exemptSuperAdmin: boolean;
  allowPersonalTotpUnlock: boolean;
  allowMasterTotpUnlock: boolean;
  masterTotpSecret: string;
  masterTotpAccount: string;
  biometricDeviceName: string;
}

export type CustomFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'tel'
  | 'email'
  | 'date'
  | 'time'
  | 'select'
  | 'radio'
  | 'multicheckbox'
  | 'scale'
  | 'file'
  | 'checkbox'
  | 'url';

export interface JobFormField {
  id: string;
  label: string;
  type: CustomFieldType;
  placeholder?: string;
  required: boolean;
  options?: string[];
  helperText?: string;
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
}

export type PersonalFieldKey =
  | 'fullName'
  | 'document'
  | 'phone'
  | 'email'
  | 'branch'
  | 'district'
  | 'cvLink'
  | 'availability';

export interface PersonalFieldConfig {
  key: PersonalFieldKey;
  visible: boolean;
  required: boolean;
  label: string;
  placeholder?: string;
}

export const DEFAULT_PERSONAL_FIELDS: PersonalFieldConfig[] = [
  {
    key: 'fullName',
    visible: true,
    required: true,
    label: 'Nombres y Apellidos Completos',
    placeholder: 'Ej: Rodrigo Quispe Mendoza',
  },
  {
    key: 'document',
    visible: true,
    required: true,
    label: 'Documento de Identidad',
    placeholder: '72849102',
  },
  {
    key: 'phone',
    visible: true,
    required: true,
    label: 'Celular / WhatsApp',
    placeholder: '+51 987 654 321',
  },
  {
    key: 'email',
    visible: true,
    required: true,
    label: 'Correo Electrónico',
    placeholder: 'tucorreo@ejemplo.com',
  },
  {
    key: 'branch',
    visible: true,
    required: true,
    label: 'Sucursal de Preferencia',
  },
  {
    key: 'district',
    visible: true,
    required: false,
    label: 'Distrito de Residencia',
    placeholder: 'Ej: Surco, Chorrillos, Miraflores',
  },
  {
    key: 'cvLink',
    visible: true,
    required: false,
    label: 'Enlace a CV (Google Drive / LinkedIn)',
    placeholder: 'https://drive.google.com/...',
  },
  {
    key: 'availability',
    visible: true,
    required: false,
    label: 'Disponibilidad',
  },
];

export function resolvePersonalFields(
  custom?: PersonalFieldConfig[]
): PersonalFieldConfig[] {
  if (!Array.isArray(custom) || custom.length === 0) {
    return DEFAULT_PERSONAL_FIELDS.map(f => ({ ...f }));
  }
  const seen = new Set<PersonalFieldKey>();
  const resolved: PersonalFieldConfig[] = [];
  for (const item of custom) {
    if (!item || !item.key || seen.has(item.key)) continue;
    const base = DEFAULT_PERSONAL_FIELDS.find(d => d.key === item.key);
    if (!base) continue;
    seen.add(item.key);
    resolved.push({
      key: item.key,
      visible: typeof item.visible === 'boolean' ? item.visible : base.visible,
      required: typeof item.required === 'boolean' ? item.required : base.required,
      label: (item.label || '').trim() || base.label,
      placeholder: item.placeholder !== undefined ? item.placeholder : base.placeholder,
    });
  }
  for (const base of DEFAULT_PERSONAL_FIELDS) {
    if (!seen.has(base.key)) {
      resolved.push({ ...base });
    }
  }
  return resolved;
}

export interface JobPostingFormConfig {
  id: string;
  positionTitle: string;
  department: string;
  modality: ContractType;
  salaryRange?: string;
  description: string;
  isActive: boolean;
  branchIds: string[];
  personalSectionTitle?: string;
  personalFields?: PersonalFieldConfig[];
  fields: JobFormField[];
}

export type ApplicantStatus =
  | 'nuevo'
  | 'en_revision'
  | 'entrevista'
  | 'contratado'
  | 'descartado';

export interface JobApplication {
  id: string;
  applicationCode: string;
  createdAt: string;
  postingId: string;
  positionTitle: string;
  branchId: string;
  branchName: string;
  fullName: string;
  documentType: 'DNI' | 'CE' | 'Pasaporte';
  documentNumber: string;
  phone: string;
  email: string;
  districtOrAddress?: string;
  availability?: string;
  cvLinkOrSummary?: string;
  answers: Array<{
    fieldId: string;
    label: string;
    value: string;
  }>;
  status: ApplicantStatus;
  hrNotes?: string;
}

export type HRSubTabId =
  | 'legajos'
  | 'asistencia'
  | 'horarios'
  | 'preplanilla'
  | 'postulantes'
  | 'seguridad_totp'
  | 'portal_publico';
