import React from 'react';
import { X, Copy, Download, Printer, FileText } from 'lucide-react';
import { CopilotCanvasDocument } from '../../types/copilot';

interface CopilotCanvasPanelProps {
  document: CopilotCanvasDocument;
  onClose: () => void;
  onCopy: (text: string) => void;
  onExportCsv?: (doc: CopilotCanvasDocument) => void;
}

export const CopilotCanvasPanel: React.FC<CopilotCanvasPanelProps> = ({
  document,
  onClose,
  onCopy,
  onExportCsv,
}) => {
  return (
    <aside className="flex flex-col h-full w-full bg-erp-card border-l border-erp-border">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-erp-border">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-brand-500 shrink-0" />
          <h3 className="text-sm font-semibold text-erp-text truncate">{document.title}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors shrink-0"
          aria-label="Cerrar Canvas"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-erp-border bg-erp-subcard/40 flex-wrap">
        <button
          type="button"
          onClick={() => onCopy(document.content)}
          className="saas-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Copiar</span>
        </button>
        {document.tableData && onExportCsv && (
          <button
            type="button"
            onClick={() => onExportCsv(document)}
            className="saas-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          className="saas-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Imprimir</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-erp-text bg-erp-subcard/40 border border-erp-border rounded-xl p-4">
          {document.content}
        </pre>

        {document.tableData && (
          <div className="saas-card overflow-hidden">
            <div className="erp-table-wrapper">
              <table className="erp-stack-table w-full text-xs">
                <thead>
                  <tr className="border-b border-erp-border bg-erp-subcard/60">
                    {document.tableData.columns.map((col, idx) => (
                      <th key={idx} className="px-3 py-2 text-left font-semibold text-erp-muted">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-erp-border/60">
                  {document.tableData.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          data-label={document.tableData?.columns[cIdx] || ''}
                          className={`px-3 py-2 text-erp-text ${cIdx > 0 ? 'tabular-nums' : 'font-medium'}`}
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
        )}
      </div>
    </aside>
  );
};
