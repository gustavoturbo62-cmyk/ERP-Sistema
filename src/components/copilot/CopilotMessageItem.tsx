import React from 'react';
import {
  Sparkles,
  Copy,
  PanelRightOpen,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import {
  CopilotCanvasDocument,
  CopilotMessage,
  CopilotRichBlock,
} from '../../types/copilot';

interface CopilotMessageItemProps {
  message: CopilotMessage;
  onCopy: (text: string) => void;
  onOpenCanvas?: (canvas: CopilotCanvasDocument) => void;
  onRegenerate?: () => void;
  onApplyProposal?: (proposal: Extract<CopilotRichBlock, { type: 'proposal_card' }>) => void;
}

const KPI_TONE_CLASSES: Record<string, string> = {
  brand: 'text-brand-500',
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  danger: 'text-rose-600 dark:text-rose-400',
  info: 'text-sky-600 dark:text-sky-400',
  neutral: 'text-erp-text',
};

/** Renderizador ligero y seguro de Markdown (sin dangerouslySetInnerHTML). */
function renderInlineBold(text: string, keyPrefix: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-erp-text">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-erp-muted">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

function SimpleMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-erp-text">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={i} className="text-sm font-semibold text-erp-text pt-1">
              {renderInlineBold(trimmed.slice(4), `h3-${i}`)}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={i} className="text-base font-semibold text-erp-text pt-1.5">
              {renderInlineBold(trimmed.slice(3), `h2-${i}`)}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={i} className="text-lg font-bold tracking-tight text-erp-text pt-1">
              {renderInlineBold(trimmed.slice(2), `h1-${i}`)}
            </h2>
          );
        }
        if (trimmed.startsWith('> ')) {
          return (
            <div
              key={i}
              className="border-l-2 border-brand-500/60 bg-erp-subcard px-3 py-2 rounded-r-lg text-xs text-erp-muted"
            >
              {renderInlineBold(trimmed.slice(2), `q-${i}`)}
            </div>
          );
        }
        if (/^[-•*]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-brand-500 shrink-0" />
              <div className="flex-1 min-w-0">
                {renderInlineBold(trimmed.replace(/^[-•*]\s+/, ''), `li-${i}`)}
              </div>
            </div>
          );
        }
        return <p key={i}>{renderInlineBold(trimmed, `p-${i}`)}</p>;
      })}
    </div>
  );
}

function RichBlockRenderer({
  block,
  onApplyProposal,
}: {
  block: CopilotRichBlock;
  onApplyProposal?: CopilotMessageItemProps['onApplyProposal'];
}) {
  if (block.type === 'kpi_grid') {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {block.items.map((item, idx) => (
          <div key={idx} className="saas-subcard p-3 space-y-1">
            <div className="text-[11px] font-medium text-erp-muted truncate">{item.label}</div>
            <div
              className={`text-base sm:text-lg font-bold tracking-tight tabular-nums truncate ${
                KPI_TONE_CLASSES[item.tone] || 'text-erp-text'
              }`}
            >
              {item.value}
            </div>
            {item.delta && (
              <div className="text-[11px] text-erp-muted tabular-nums truncate">{item.delta}</div>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (block.type === 'table') {
    return (
      <div className="saas-card overflow-hidden">
        {block.title && (
          <div className="px-3.5 py-2.5 border-b border-erp-border text-xs font-semibold text-erp-text">
            {block.title}
          </div>
        )}
        <div className="erp-table-wrapper">
          <table className="erp-stack-table w-full text-xs">
            <thead>
              <tr className="border-b border-erp-border bg-erp-subcard/60">
                {block.columns.map((col, idx) => (
                  <th
                    key={idx}
                    className="px-3.5 py-2 text-left font-semibold text-erp-muted whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-erp-border/60">
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-erp-subcard/40">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      data-label={block.columns[cIdx] || ''}
                      className={`px-3.5 py-2 text-erp-text ${cIdx > 0 ? 'tabular-nums' : 'font-medium'}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (block.type === 'forecast_chart') {
    const maxOrders = Math.max(1, ...block.points.map((p) => p.projectedOrders));
    return (
      <div className="saas-card p-4 space-y-3">
        <div>
          <div className="text-xs font-semibold text-erp-text">{block.title}</div>
          {block.subtitle && <div className="text-[11px] text-erp-muted">{block.subtitle}</div>}
        </div>
        <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
          {block.points.map((pt, idx) => {
            const pct = Math.max(10, Math.round((pt.projectedOrders / maxOrders) * 100));
            return (
              <div key={idx} className="flex flex-col items-center justify-end h-full gap-1.5 group">
                <span className="text-[11px] font-semibold tabular-nums text-erp-text">
                  {pt.projectedOrders}
                </span>
                <div className="w-full max-w-[36px] flex-1 flex items-end">
                  <div
                    className="w-full rounded-t-lg bg-brand-500/85 group-hover:bg-brand-500 transition-all"
                    style={{ height: `${pct}%` }}
                    title={`${pt.dayLabel}: ${pt.projectedOrders} pedidos · ${block.currency} ${pt.projectedRevenue.toFixed(2)}`}
                  />
                </div>
                <span className="text-[11px] text-erp-muted font-medium">{pt.dayLabel}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (block.type === 'bottleneck_list') {
    return (
      <div className="saas-card p-3.5 space-y-2.5">
        <div className="text-xs font-semibold text-erp-text">{block.title}</div>
        <div className="space-y-2">
          {block.items.map((item) => {
            const pct = Math.min(100, Math.round((item.avgMinutes / (item.slaMinutes * 1.5)) * 100));
            const barColor =
              item.severity === 'critical'
                ? 'bg-rose-500'
                : item.severity === 'warning'
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-erp-text truncate">{item.label}</span>
                  <span className="tabular-nums text-erp-muted shrink-0">
                    <strong className="text-erp-text">{item.avgMinutes}m</strong> / SLA {item.slaMinutes}m
                  </span>
                </div>
                <div className="h-2 rounded-full bg-erp-subcard overflow-hidden">
                  <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (block.type === 'proposal_card') {
    return (
      <div className="rounded-xl border border-brand-500/30 bg-brand-500/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {block.applied ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-brand-500 shrink-0" />
            )}
            <span className="text-xs font-semibold text-erp-text">{block.title}</span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-500">
              {block.impactLabel}
            </span>
          </div>
          <p className="text-xs text-erp-muted leading-relaxed">{block.description}</p>
        </div>
        <button
          type="button"
          disabled={block.applied}
          onClick={() => onApplyProposal?.(block)}
          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
            block.applied
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 cursor-default'
              : 'saas-btn-primary'
          }`}
        >
          <span>{block.applied ? 'Aplicado' : 'Revisar y aplicar'}</span>
          {!block.applied && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </div>
    );
  }

  return null;
}

export const CopilotMessageItem: React.FC<CopilotMessageItemProps> = ({
  message,
  onCopy,
  onOpenCanvas,
  onRegenerate,
  onApplyProposal,
}) => {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-3xl rounded-tr-md bg-erp-subcard border border-erp-border px-4 py-2.5 space-y-2">
          {message.attachments && message.attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {message.attachments.map((att) => (
                <img
                  key={att.id}
                  src={att.previewUrl}
                  alt={att.name}
                  className="max-h-40 rounded-xl border border-erp-border object-cover"
                />
              ))}
            </div>
          )}
          <p className="text-sm text-erp-text whitespace-pre-wrap leading-relaxed">
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-full bg-brand-500/15 text-brand-500 flex items-center justify-center shrink-0 mt-0.5">
        <Sparkles className={`w-3.5 h-3.5 ${message.isStreaming ? 'animate-pulse' : ''}`} />
      </div>

      <div className="flex-1 min-w-0 space-y-3">
        {message.isStreaming && message.statusLabel && (
          <div className="inline-flex items-center gap-2 text-xs text-erp-muted bg-erp-subcard border border-erp-border px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-ping" />
            <span>{message.statusLabel}</span>
          </div>
        )}

        {message.blocks && message.blocks.length > 0 && (
          <div className="space-y-3">
            {message.blocks.map((block, idx) => (
              <RichBlockRenderer
                key={idx}
                block={block}
                onApplyProposal={onApplyProposal}
              />
            ))}
          </div>
        )}

        {message.content && <SimpleMarkdown text={message.content} />}

        {message.error && (
          <div className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
            {message.error}
          </div>
        )}

        {/* Action row */}
        {!message.isStreaming && (message.content || message.canvas) && (
          <div className="flex items-center gap-1 pt-0.5 flex-wrap">
            {message.content && (
              <button
                type="button"
                onClick={() => onCopy(message.content)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </button>
            )}
            {message.canvas && onOpenCanvas && (
              <button
                type="button"
                onClick={() => onOpenCanvas(message.canvas!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-brand-500 hover:bg-brand-500/10 transition-colors"
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span>Abrir en Canvas</span>
              </button>
            )}
            {onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Regenerar</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
