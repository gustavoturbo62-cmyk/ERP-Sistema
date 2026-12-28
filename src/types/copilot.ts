export type CopilotRole = 'user' | 'assistant';

export type CopilotKpiTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

export interface CopilotKpiItem {
  label: string;
  value: string;
  delta?: string;
  tone: CopilotKpiTone;
}

export interface CopilotForecastPoint {
  dayIndex: number;
  dayLabel: string;
  projectedOrders: number;
  projectedRevenue: number;
  historicalSamples: number;
}

export interface CopilotBottleneckItem {
  key: string;
  label: string;
  slaMinutes: number;
  avgMinutes: number;
  p90Minutes: number;
  breachCount: number;
  sampleCount: number;
  severity: 'ok' | 'warning' | 'critical';
}

export type CopilotRichBlock =
  | {
      type: 'kpi_grid';
      items: CopilotKpiItem[];
    }
  | {
      type: 'table';
      title?: string;
      columns: string[];
      rows: string[][];
    }
  | {
      type: 'forecast_chart';
      title: string;
      subtitle?: string;
      currency: string;
      points: CopilotForecastPoint[];
    }
  | {
      type: 'bottleneck_list';
      title: string;
      items: CopilotBottleneckItem[];
    }
  | {
      type: 'proposal_card';
      id: string;
      title: string;
      description: string;
      actionType: 'create_purchase_draft' | 'review_agent_flows' | 'apply_promo';
      impactLabel: string;
      payload?: Record<string, unknown>;
      applied?: boolean;
    };

export interface CopilotCanvasDocument {
  id: string;
  title: string;
  type: 'report' | 'forecast' | 'flow_proposal' | 'campaign';
  content: string;
  tableData?: {
    columns: string[];
    rows: string[][];
  };
}

export interface CopilotAttachment {
  id: string;
  name: string;
  mimeType: string;
  previewUrl: string;
  base64?: string;
}

export interface CopilotMessage {
  id: string;
  role: CopilotRole;
  content: string;
  createdAt: string;
  branchScope?: string;
  blocks?: CopilotRichBlock[];
  canvas?: CopilotCanvasDocument;
  attachments?: CopilotAttachment[];
  statusLabel?: string;
  isStreaming?: boolean;
  error?: string;
}

export interface CopilotThread {
  id: string;
  title: string;
  userId?: string;
  branchScope: string;
  createdAt: string;
  updatedAt: string;
  messages: CopilotMessage[];
}

export interface CopilotSlashCommand {
  command: string;
  label: string;
  description: string;
  template: string;
}

export interface CopilotSnapshotOrder {
  id: string;
  branchId?: string;
  channel?: string;
  status?: string;
  total: number;
  createdAt?: string;
  items?: Array<{ name: string; quantity: number; price: number }>;
  statusHistory?: Record<string, string>;
}

export interface CopilotSnapshotInventoryItem {
  id: string;
  branchId?: string;
  name: string;
  unit: string;
  stock: number;
  minStock: number;
  dailyUsage?: number;
  cost?: number;
}

export interface CopilotSnapshot {
  branchId: string;
  branchName: string;
  currency: string;
  orders: CopilotSnapshotOrder[];
  inventory: CopilotSnapshotInventoryItem[];
  conversationsSummary: {
    total: number;
    unresolved: number;
    abandonedCarts: number;
    handoffCount: number;
    topTopics: string[];
  };
}

export const COPILOT_SLASH_COMMANDS: CopilotSlashCommand[] = [
  {
    command: '/reporte',
    label: 'Reporte ejecutivo',
    description: 'Ventas, ticket promedio, canales y productos top',
    template: '/reporte Dame el resumen ejecutivo de los últimos 7 días',
  },
  {
    command: '/pronostico',
    label: 'Pronóstico de demanda',
    description: 'Proyección de pedidos y ventas para los próximos 7 días',
    template: '/pronostico Proyecta la demanda de los próximos 7 días y qué turnos reforzar',
  },
  {
    command: '/stock',
    label: 'Alertas de stock',
    description: 'Insumos críticos, días de cobertura y sugerencia de OC',
    template: '/stock ¿Qué insumos están por agotarse y cuánto debería pedir?',
  },
  {
    command: '/flujo',
    label: 'Auditoría de flujos',
    description: 'Cuellos de botella en cocina/delivery y abandonos WA',
    template: '/flujo Analiza los cuellos de botella en cocina, delivery y WhatsApp',
  },
  {
    command: '/promo',
    label: 'Idea de campaña',
    description: 'Combos y promociones según demanda y productos top',
    template: '/promo Sugiere una campaña o combo rentable para impulsar las horas bajas',
  },
];
