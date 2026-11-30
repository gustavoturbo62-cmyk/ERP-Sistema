import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { searchDocs } from '../data';

interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (moduleId: string, stepId?: string) => void;
}

export const SearchDialog: React.FC<SearchDialogProps> = ({ open, onClose, onNavigate }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const results = useMemo(() => searchDocs(query), [query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      setQuery('');
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Mandatory fallback for browsers without native closedby="any" support (Safari)
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    if (!supportsClosedBy) {
      dialog.addEventListener('click', handleBackdropClick);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('click', handleBackdropClick);
      }
    };
  }, [onClose]);

  const selectHit = (index: number) => {
    const hit = results[index];
    if (!hit) return;
    dialogRef.current?.close();
    onNavigate(hit.moduleId, hit.stepId);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter' && results.length > 0) {
      e.preventDefault();
      selectHit(selectedIndex);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="SearchDialog"
      aria-label="Buscar en el manual de Khalessi Pizza ERP"
      onKeyDown={handleKeyDown}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="SearchDialog-header">
        <Search size={18} strokeWidth={1.5} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="SearchDialog-input"
          placeholder="Buscar módulos, pasos, rutas o permisos"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar en la documentación"
        />
        <button
          type="button"
          className="IconBtn pressable"
          aria-label="Cerrar buscador"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {results.length === 0 ? (
        <div className="SearchDialog-empty">
          No se encontraron coincidencias para "{query}".
        </div>
      ) : (
        <ul className="SearchDialog-list" role="listbox" aria-label="Resultados de búsqueda">
          {results.map((hit, idx) => (
            <li key={`${hit.moduleId}-${hit.stepId ?? hit.title}-${idx}`} role="option" aria-selected={idx === selectedIndex}>
              <button
                type="button"
                className="SearchHitBtn"
                data-selected={idx === selectedIndex}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => selectHit(idx)}
              >
                <div className="SearchHit-top">
                  <span className="SearchHit-title">{hit.title}</span>
                  <span className="SearchHit-meta">
                    {hit.kind} · {hit.sectionTitle}
                  </span>
                </div>
                <span className="SearchHit-snippet">{hit.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="SearchDialog-footer">
        <span>Navega con ↑ ↓ y confirma con Enter</span>
        <span className="Keycap">Esc</span>
      </div>
    </dialog>
  );
};
