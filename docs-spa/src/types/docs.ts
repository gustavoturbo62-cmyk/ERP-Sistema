export type DocSectionId =
  | 'primeros-pasos'
  | 'configuracion'
  | 'catalogo-tienda'
  | 'operacion-diaria'
  | 'crecimiento-canales'
  | 'administracion';

export type DocIconName =
  | 'compass'
  | 'server'
  | 'network'
  | 'palette'
  | 'shield'
  | 'building'
  | 'pizza'
  | 'boxes'
  | 'store'
  | 'calculator'
  | 'flame'
  | 'smartphone'
  | 'bike'
  | 'gift'
  | 'message'
  | 'megaphone'
  | 'users'
  | 'receipt';

export interface DocFieldRow {
  field: string;
  description: string;
  example: string;
  required: boolean;
}

export interface DocCallout {
  tone: 'note' | 'important' | 'tip';
  title: string;
  body: string;
}

export interface DocStep {
  id: string;
  title: string;
  menuPath: string;
  summary: string;
  details: string[];
  fields?: DocFieldRow[];
  callout?: DocCallout;
}

export interface DocFaq {
  question: string;
  answer: string;
}

export interface DocPrerequisite {
  moduleId: string;
  label: string;
}

export interface DocModule {
  id: string;
  sectionId: DocSectionId;
  title: string;
  shortTitle: string;
  icon: DocIconName;
  summary: string;
  route: string;
  permissions: string[];
  audience: string;
  estimatedMinutes: number;
  prerequisites?: DocPrerequisite[];
  steps: DocStep[];
  verificationChecklist: string[];
  faqs: DocFaq[];
}

export interface DocSection {
  id: DocSectionId;
  title: string;
  description: string;
}

export interface OnboardingPhase {
  phase: string;
  title: string;
  description: string;
  moduleIds: string[];
}
