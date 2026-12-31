import React, { useState, useEffect, useRef, useId, useMemo } from 'react';
import { useHR } from '../../context/HRContext';
import { useSettings } from '../../context/SettingsContext';
import { M3Select } from '../common/M3Select';
import { resolvePersonalFields, PersonalFieldConfig } from '../../types/hr';
import { getJobPublicUrl } from '../../utils/jobLinks';
import {
  Briefcase,
  CheckCircle2,
  QrCode,
  Send,
  User,
  Phone,
  Mail,
  MapPin,
  FileText,
  X,
  Sparkles,
  CreditCard,
} from 'lucide-react';

interface UnifiedJobApplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialShowQr?: boolean;
  initialPostingId?: string;
  mode?: 'modal' | 'inline';
  hidePositionSelector?: boolean;
}

const AVAILABILITY_OPTIONS = [
  'Inmediata',
  'En 1 semana',
  'Fines de semana',
  'Turno Mañana / Apertura',
  'Turno Tarde / Noche',
];

export const UnifiedJobApplicationModal: React.FC<UnifiedJobApplicationModalProps> = ({
  isOpen,
  onClose,
  initialShowQr = false,
  initialPostingId,
  mode = 'modal',
  hidePositionSelector = false,
}) => {
  const { jobPostings, submitJobApplication } = useHR();
  const { tenants, activeTenant, companyInfo, customization, dispatchToast } = useSettings();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const activePostings = useMemo(
    () => jobPostings.filter(p => p.isActive),
    [jobPostings]
  );

  const [selectedPostingId, setSelectedPostingId] = useState<string>('');
  const [branchId, setBranchId] = useState<string>(activeTenant.id);
  const [fullName, setFullName] = useState('');
  const [documentType, setDocumentType] = useState<'DNI' | 'CE' | 'Pasaporte'>('DNI');
  const [documentNumber, setDocumentNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [districtOrAddress, setDistrictOrAddress] = useState('');
  const [availability, setAvailability] = useState('Inmediata');
  const [cvLinkOrSummary, setCvLinkOrSummary] = useState('');
  const [dynamicValues, setDynamicValues] = useState<Record<string, string>>({});
  const [showQrPanel, setShowQrPanel] = useState(initialShowQr);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  useEffect(() => {
    setShowQrPanel(initialShowQr);
  }, [initialShowQr, isOpen]);

  useEffect(() => {
    if (isOpen && initialPostingId && activePostings.some(p => p.id === initialPostingId)) {
      setSelectedPostingId(initialPostingId);
    }
  }, [isOpen, initialPostingId, activePostings]);

  useEffect(() => {
    if (activePostings.length > 0 && !activePostings.some(p => p.id === selectedPostingId)) {
      setSelectedPostingId(activePostings[0].id);
    }
  }, [activePostings, selectedPostingId]);

  useEffect(() => {
    if (mode !== 'modal') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, mode]);

  const selectedPosting = useMemo(
    () => activePostings.find(p => p.id === selectedPostingId) || activePostings[0],
    [activePostings, selectedPostingId]
  );

  const personalFields = useMemo(
    () => resolvePersonalFields(selectedPosting?.personalFields),
    [selectedPosting?.personalFields]
  );

  const visiblePersonalFields = useMemo(
    () => personalFields.filter(pf => pf.visible),
    [personalFields]
  );

  // Initialize default select options when position changes
  useEffect(() => {
    if (!selectedPosting) return;
    setDynamicValues(prev => {
      const next = { ...prev };
      selectedPosting.fields.forEach(f => {
        if (next[f.id] === undefined) {
          if (f.type === 'select' && f.options && f.options.length > 0) {
            next[f.id] = f.options[0];
          } else if (f.type === 'checkbox') {
            next[f.id] = 'No';
          } else {
            next[f.id] = '';
          }
        }
      });
      return next;
    });
  }, [selectedPosting]);

  const portalApplyUrl = getJobPublicUrl();

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
    portalApplyUrl
  )}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPosting) {
      dispatchToast('Sin Vacantes Activas', 'Actualmente no hay puestos habilitados para postulación.', 'warning');
      return;
    }

    // Validate only visible & required personal fields
    for (const pf of visiblePersonalFields) {
      if (!pf.required) continue;
      if (pf.key === 'fullName' && !fullName.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
      if (pf.key === 'document' && !documentNumber.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
      if (pf.key === 'phone' && !phone.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
      if (pf.key === 'email' && !email.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
      if (pf.key === 'district' && !districtOrAddress.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
      if (pf.key === 'cvLink' && !cvLinkOrSummary.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
      if (pf.key === 'availability' && !availability.trim()) {
        dispatchToast('Campo Requerido', `Por favor completa: "${pf.label}"`, 'warning');
        return;
      }
    }

    // Validate required custom fields of the selected job position
    for (const field of selectedPosting.fields) {
      const val = (dynamicValues[field.id] || '').trim();
      if (field.required && field.type !== 'checkbox' && !val) {
        dispatchToast('Campo Requerido', `Por favor responde: "${field.label}"`, 'warning');
        return;
      }
    }

    const chosenBranch = tenants.find(t => t.id === branchId) || activeTenant;
    const answers = selectedPosting.fields.map(field => ({
      fieldId: field.id,
      label: field.label,
      value:
        field.type === 'checkbox'
          ? dynamicValues[field.id] === 'Sí'
            ? 'Sí'
            : 'No'
          : (dynamicValues[field.id] || '').trim() || 'No especificado',
    }));

    const created = submitJobApplication({
      postingId: selectedPosting.id,
      positionTitle: selectedPosting.positionTitle,
      branchId: chosenBranch.id,
      branchName: chosenBranch.name.replace('Gastro - ', ''),
      fullName: fullName.trim() || 'Postulante Web',
      documentType,
      documentNumber: documentNumber.trim() || '—',
      phone: phone.trim() || '—',
      email: email.trim() || '—',
      districtOrAddress: districtOrAddress.trim(),
      availability: availability.trim(),
      cvLinkOrSummary: cvLinkOrSummary.trim(),
      answers,
    });

    setSubmittedCode(created.applicationCode);
    dispatchToast(
      '¡Postulación Recibida!',
      `Tu expediente ${created.applicationCode} para ${selectedPosting.positionTitle} fue enviado a RR.HH.`,
      'success'
    );
  };

  const resetAndClose = () => {
    setSubmittedCode(null);
    setFullName('');
    setDocumentNumber('');
    setPhone('');
    setEmail('');
    setDistrictOrAddress('');
    setCvLinkOrSummary('');
    setDynamicValues({});
    onClose();
  };

  const isInline = mode === 'inline';

  const m3InputClass =
    'w-full h-11 px-4 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all';

  const renderPersonalField = (pf: PersonalFieldConfig) => {
    const reqMark = pf.required ? <span className="text-rose-500 ml-0.5">*</span> : null;

    switch (pf.key) {
      case 'fullName':
        return (
          <div key={pf.key} className="sm:col-span-2">
            <label htmlFor="job-fullname" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <div className="relative">
              <User className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                id="job-fullname"
                name="fullName"
                type="text"
                required={pf.required}
                autoComplete="name"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder={pf.placeholder || 'Ej: Rodrigo Quispe Mendoza'}
                className={`${m3InputClass} pl-10`}
              />
            </div>
          </div>
        );

      case 'document':
        return (
          <div key={pf.key}>
            <label htmlFor="job-doc-num" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <div className="flex gap-2">
              <M3Select
                ariaLabel="Tipo de documento"
                value={documentType}
                onChange={v => setDocumentType(v as 'DNI' | 'CE' | 'Pasaporte')}
                options={[
                  { value: 'DNI', label: 'DNI' },
                  { value: 'CE', label: 'CE' },
                  { value: 'Pasaporte', label: 'Pasap.' },
                ]}
                triggerClassName="h-11 px-3.5 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-xs font-bold text-zinc-800 dark:text-zinc-100 shrink-0"
              />
              <div className="relative flex-1 min-w-0">
                <CreditCard className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                <input
                  id="job-doc-num"
                  name="documentNumber"
                  type="text"
                  inputMode="numeric"
                  autoCorrect="off"
                  required={pf.required}
                  value={documentNumber}
                  onChange={e => setDocumentNumber(e.target.value)}
                  placeholder={pf.placeholder || '72849102'}
                  className={`${m3InputClass} pl-10 font-mono`}
                />
              </div>
            </div>
          </div>
        );

      case 'phone':
        return (
          <div key={pf.key}>
            <label htmlFor="job-phone" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <div className="relative">
              <Phone className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                id="job-phone"
                name="phone"
                type="tel"
                required={pf.required}
                autoComplete="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder={pf.placeholder || '+51 987 654 321'}
                className={`${m3InputClass} pl-10`}
              />
            </div>
          </div>
        );

      case 'email':
        return (
          <div key={pf.key}>
            <label htmlFor="job-email" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                id="job-email"
                name="email"
                type="email"
                required={pf.required}
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={pf.placeholder || 'tucorreo@ejemplo.com'}
                className={`${m3InputClass} pl-10`}
              />
            </div>
          </div>
        );

      case 'branch':
        return (
          <div key={pf.key}>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <M3Select
              ariaLabel={pf.label}
              title={pf.label}
              value={branchId}
              onChange={v => setBranchId(v)}
              variant="field"
              fullWidth
              options={tenants.map(t => ({
                value: t.id,
                label: t.name.replace('Gastro - ', ''),
              }))}
              triggerClassName="w-full h-11 px-4 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-sm font-medium text-zinc-900 dark:text-white"
            />
          </div>
        );

      case 'district':
        return (
          <div key={pf.key}>
            <label htmlFor="job-district" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <div className="relative">
              <MapPin className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                id="job-district"
                name="district"
                type="text"
                required={pf.required}
                value={districtOrAddress}
                onChange={e => setDistrictOrAddress(e.target.value)}
                placeholder={pf.placeholder || 'Ej: Surco, Chorrillos, Miraflores'}
                className={`${m3InputClass} pl-10`}
              />
            </div>
          </div>
        );

      case 'cvLink':
        return (
          <div key={pf.key}>
            <label htmlFor="job-cv" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <div className="relative">
              <FileText className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                id="job-cv"
                name="cvLink"
                type="text"
                required={pf.required}
                autoCorrect="off"
                value={cvLinkOrSummary}
                onChange={e => setCvLinkOrSummary(e.target.value)}
                placeholder={pf.placeholder || 'https://drive.google.com/...'}
                className={`${m3InputClass} pl-10`}
              />
            </div>
          </div>
        );

      case 'availability':
        return (
          <div key={pf.key}>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              {pf.label}
              {reqMark}
            </label>
            <M3Select
              ariaLabel={pf.label}
              title={pf.label}
              value={availability}
              onChange={v => setAvailability(v)}
              variant="field"
              fullWidth
              options={AVAILABILITY_OPTIONS.map(opt => ({ value: opt, label: opt }))}
              triggerClassName="w-full h-11 px-4 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-sm font-medium text-zinc-900 dark:text-white"
            />
          </div>
        );

      default:
        return null;
    }
  };

  let sectionStep = 1;
  const positionStepNum = !hidePositionSelector ? sectionStep++ : 0;
  const personalStepNum = visiblePersonalFields.length > 0 ? sectionStep++ : 0;
  const customStepNum =
    selectedPosting && selectedPosting.fields.length > 0 ? sectionStep++ : 0;

  const cardContent = (
    <div
      className={`w-full rounded-[32px] bg-white dark:bg-[#161922] text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-800/80 overflow-hidden flex flex-col ${
        isInline ? 'shadow-xs' : 'shadow-2xl max-h-[92vh]'
      }`}
    >
      {/* Material Design 3 Tonal Header */}
      <div className="px-6 py-5 bg-emerald-500/[0.08] dark:bg-emerald-500/[0.12] border-b border-emerald-500/15 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-emerald-600 text-white shadow-sm flex items-center justify-center shrink-0">
            <Briefcase className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block truncate">
              Bolsa de Trabajo Oficial · {companyInfo.commercialName}
            </span>
            <h2 id={titleId} className="text-base sm:text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white truncate">
              {hidePositionSelector && selectedPosting
                ? `Postular a: ${selectedPosting.positionTitle}`
                : '¡Trabaja con Nosotros! — Postulación en Línea'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isInline && (
            <button
              type="button"
              onClick={() => setShowQrPanel(prev => !prev)}
              className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                showQrPanel
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white/80 dark:bg-zinc-900/70 text-zinc-800 dark:text-zinc-100 border-zinc-200 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{showQrPanel ? 'Ver Formulario' : 'Código QR'}</span>
              <span className="sm:hidden">{showQrPanel ? 'Form' : 'QR'}</span>
            </button>
          )}
          {!isInline && (
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="Cerrar ventana de postulación"
              className="h-9 w-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className={`p-5 sm:p-7 space-y-6 flex-1 ${isInline ? '' : 'overflow-y-auto'}`}>
        {submittedCode ? (
          <div className="py-8 text-center space-y-4">
            <div className="h-16 w-16 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 mx-auto flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div className="space-y-1.5">
              <span className="inline-flex h-7 items-center px-3 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                ¡Postulación Registrada en Recursos Humanos!
              </span>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-zinc-950 dark:text-white">
                Código {submittedCode}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
                Gracias por postular al puesto de <strong>{selectedPosting?.positionTitle}</strong>. Nuestro equipo de Selección revisará tu ficha y se comunicará contigo vía WhatsApp o llamada.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="h-11 px-6 rounded-full text-xs sm:text-sm font-bold text-white shadow-sm whitespace-nowrap shrink-0 hover:opacity-95 transition-opacity"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Finalizar y Volver
              </button>
            </div>
          </div>
        ) : showQrPanel ? (
          <div className="py-4 text-center space-y-4">
            <div className="inline-flex p-4 bg-white rounded-[28px] border border-emerald-500/25 shadow-lg">
              <img
                src={qrImageUrl}
                alt="QR Bolsa de Trabajo"
                className="w-48 h-48 object-contain"
              />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                Escanea el QR desde tu celular para postular
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Comparte este código en mostrador o redes sociales. Dirige directamente al portal con todas las vacantes activas de {companyInfo.commercialName}.
              </p>
              <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 pt-1 break-all">
                {portalApplyUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQrPanel(false)}
              className="h-11 px-6 rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0 shadow-sm"
            >
              Completar Formulario Aquí Mismo
            </button>
          </div>
        ) : activePostings.length === 0 ? (
          <div className="py-10 text-center text-zinc-500 space-y-2">
            <Briefcase className="h-10 w-10 mx-auto opacity-40" />
            <p className="text-sm font-bold">No hay convocatorias abiertas en este momento</p>
            <p className="text-xs">Vuelve pronto para conocer nuevas vacantes en nuestras sedes.</p>
          </div>
        ) : (
          <form id="unified-job-form" onSubmit={handleSubmit} className="space-y-5">
            {/* 1. Position Selector */}
            {!hidePositionSelector && (
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                  {positionStepNum}. Elige el Puesto al que deseas postular ({activePostings.length} disponibles)
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activePostings.map(post => {
                    const isSelected = selectedPosting?.id === post.id;
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => setSelectedPostingId(post.id)}
                        className={`p-4 rounded-[22px] border text-left transition-all ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-500/[0.08] ring-2 ring-emerald-500/25'
                            : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#12141b] hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-zinc-950 dark:text-white">
                            {post.positionTitle}
                          </span>
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                            {post.department}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                          {post.description}
                        </p>
                        {post.salaryRange && (
                          <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-2 block">
                            {post.salaryRange} · {post.modality}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {/* 2. Customizable Personal Info Section */}
            {visiblePersonalFields.length > 0 && (
              <div className="p-5 sm:p-6 rounded-[24px] bg-zinc-50/90 dark:bg-[#11131a] border border-zinc-200/75 dark:border-zinc-800/80 space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="h-6 w-6 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-extrabold flex items-center justify-center shrink-0">
                    {personalStepNum}
                  </span>
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                    {selectedPosting?.personalSectionTitle?.trim() ||
                      'Tus Datos Personales y Sede Preferida'}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {visiblePersonalFields.map(pf => renderPersonalField(pf))}
                </div>
              </div>
            )}

            {/* 3. Dynamic Position-Specific Questions from HR Form Builder */}
            {selectedPosting && selectedPosting.fields.length > 0 && (
              <div className="p-5 sm:p-6 rounded-[24px] bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06] border border-emerald-500/20 space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="h-6 w-6 rounded-full bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                    {customStepNum}
                  </span>
                  <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    Preguntas Específicas — {selectedPosting.positionTitle}
                  </h3>
                </div>

                <div className="space-y-4">
                  {selectedPosting.fields.map(field => {
                    const inputId = `dyn-${field.id}`;
                    const val = dynamicValues[field.id] ?? '';

                    if (field.type === 'checkbox') {
                      return (
                        <label
                          key={field.id}
                          htmlFor={inputId}
                          className="block p-4 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-200/80 dark:border-zinc-800 hover:border-emerald-500/40 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              id={inputId}
                              name={field.id}
                              type="checkbox"
                              checked={val === 'Sí'}
                              onChange={e =>
                                setDynamicValues(prev => ({
                                  ...prev,
                                  [field.id]: e.target.checked ? 'Sí' : 'No',
                                }))
                              }
                              className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                            />
                            <span className="text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                              {field.label}
                            </span>
                          </div>
                          {field.helperText && (
                            <p className="text-[11px] text-zinc-500 mt-1 pl-7">{field.helperText}</p>
                          )}
                        </label>
                      );
                    }

                    return (
                      <div key={field.id}>
                        <label
                          htmlFor={inputId}
                          className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5"
                        >
                          {field.label}{' '}
                          {field.required && <span className="text-rose-500">*</span>}
                        </label>

                        {field.type === 'textarea' ? (
                          <textarea
                            id={inputId}
                            name={field.id}
                            rows={3}
                            required={field.required}
                            value={val}
                            onChange={e =>
                              setDynamicValues(prev => ({ ...prev, [field.id]: e.target.value }))
                            }
                            placeholder={field.placeholder || 'Escribe tu respuesta aquí...'}
                            className="w-full px-4 py-3 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                          />
                        ) : field.type === 'select' ? (
                          <M3Select
                            ariaLabel={field.label}
                            title={field.label}
                            value={val}
                            onChange={next =>
                              setDynamicValues(prev => ({ ...prev, [field.id]: next }))
                            }
                            options={(field.options || []).map(opt => ({
                              value: opt,
                              label: opt,
                            }))}
                            triggerClassName="w-full h-11 px-4 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-sm font-medium text-zinc-900 dark:text-white"
                          />
                        ) : field.type === 'radio' ? (
                          <div className="space-y-2 pt-0.5">
                            {(field.options || []).map(opt => {
                              const checked = val === opt;
                              return (
                                <label
                                  key={opt}
                                  className={`flex items-center gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                                    checked
                                      ? 'border-emerald-500 bg-emerald-500/10'
                                      : 'border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#1a1d26] hover:border-emerald-500/40'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={field.id}
                                    value={opt}
                                    required={field.required}
                                    checked={checked}
                                    onChange={() =>
                                      setDynamicValues(prev => ({ ...prev, [field.id]: opt }))
                                    }
                                    className="h-4 w-4 accent-emerald-600"
                                  />
                                  <span className="text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200">
                                    {opt}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        ) : field.type === 'multicheckbox' ? (
                          <div className="space-y-2 pt-0.5">
                            {(field.options || []).map(opt => {
                              const selectedArr = val
                                ? val.split(',').map(s => s.trim()).filter(Boolean)
                                : [];
                              const isChecked = selectedArr.includes(opt);
                              return (
                                <label
                                  key={opt}
                                  className={`flex items-center gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                                    isChecked
                                      ? 'border-emerald-500 bg-emerald-500/10'
                                      : 'border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#1a1d26] hover:border-emerald-500/40'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={e => {
                                      const next = e.target.checked
                                        ? [...selectedArr, opt]
                                        : selectedArr.filter(x => x !== opt);
                                      setDynamicValues(prev => ({
                                        ...prev,
                                        [field.id]: next.join(', '),
                                      }));
                                    }}
                                    className="h-4 w-4 rounded accent-emerald-600"
                                  />
                                  <span className="text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200">
                                    {opt}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        ) : field.type === 'scale' ? (
                          (() => {
                            const min = field.scaleMin ?? 1;
                            const max = field.scaleMax ?? 5;
                            const steps = Array.from(
                              { length: Math.max(2, max - min + 1) },
                              (_, i) => min + i
                            );
                            return (
                              <div className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#1a1d26] space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {steps.map(num => {
                                    const active = val === String(num);
                                    return (
                                      <button
                                        key={num}
                                        type="button"
                                        onClick={() =>
                                          setDynamicValues(prev => ({
                                            ...prev,
                                            [field.id]: String(num),
                                          }))
                                        }
                                        className={`w-10 h-10 rounded-full text-xs font-extrabold border transition-all ${
                                          active
                                            ? 'bg-emerald-600 text-white border-emerald-600 scale-105 shadow-sm'
                                            : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-emerald-500'
                                        }`}
                                      >
                                        {num}
                                      </button>
                                    );
                                  })}
                                </div>
                                {(field.scaleMinLabel || field.scaleMaxLabel) && (
                                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                                    <span>{field.scaleMinLabel || ''}</span>
                                    <span>{field.scaleMaxLabel || ''}</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()
                        ) : field.type === 'file' ? (
                          <div className="space-y-1.5">
                            <input
                              id={inputId}
                              name={field.id}
                              type="file"
                              accept=".pdf,image/*"
                              required={field.required && !val}
                              onChange={e => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                if (file.size > 2 * 1024 * 1024) {
                                  dispatchToast(
                                    'Archivo muy grande',
                                    'Adjunta un archivo de máximo 2 MB.',
                                    'warning'
                                  );
                                  return;
                                }
                                setDynamicValues(prev => ({
                                  ...prev,
                                  [field.id]: `Archivo adjunto: ${file.name} (${Math.round(file.size / 1024)} KB)`,
                                }));
                              }}
                              className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1a1d26] border border-zinc-300/80 dark:border-zinc-700/80 text-xs file:mr-3 file:py-1.5 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold file:bg-emerald-500/15 file:text-emerald-700 dark:file:text-emerald-300"
                            />
                            {val && (
                              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 block">
                                ✓ {val}
                              </span>
                            )}
                          </div>
                        ) : (
                          <input
                            id={inputId}
                            name={field.id}
                            type={field.type}
                            required={field.required}
                            value={val}
                            onChange={e =>
                              setDynamicValues(prev => ({ ...prev, [field.id]: e.target.value }))
                            }
                            placeholder={field.placeholder || ''}
                            className={m3InputClass}
                          />
                        )}
                        {field.helperText && (
                          <span className="text-[11px] text-zinc-500 mt-1 block">{field.helperText}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Material Design 3 Footer Actions (SINGLE_LINE_MODAL_ACTIONS compliant) */}
      {!submittedCode && !showQrPanel && activePostings.length > 0 && (
        <div className="px-6 py-4 bg-zinc-50/90 dark:bg-[#12141b] border-t border-zinc-200/80 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-zinc-500 dark:text-zinc-400 hidden md:inline truncate max-w-xs">
            Tus datos son tratados confidencialmente por RR.HH.
          </span>
          <div className="flex items-center gap-2.5 ml-auto w-full sm:w-auto justify-end">
            {!isInline && (
              <button
                type="button"
                onClick={resetAndClose}
                className="h-11 px-5 rounded-full text-xs font-bold border border-zinc-300/80 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              form="unified-job-form"
              className="h-11 inline-flex items-center gap-2 px-6 rounded-full text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
            >
              <Send className="h-4 w-4" />
              <span>Enviar Postulación</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (isInline) {
    return cardContent;
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="max-w-3xl w-[95vw] p-0 bg-transparent backdrop:bg-black/60 backdrop:backdrop-blur-xs"
    >
      {isOpen && cardContent}
    </dialog>
  );
};
