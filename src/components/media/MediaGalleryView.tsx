import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Upload,
  Clipboard,
  Trash2,
  CheckSquare,
  Square,
  Search,
  Check,
  Maximize2,
  Loader2,
  FileImage,
  X,
  HardDrive,
  Folder,
  FolderPlus,
  FolderOpen,
  LayoutGrid,
  List,
  ArrowRight,
} from 'lucide-react';
import { useMediaGallery, MediaItem } from '../../context/MediaGalleryContext';
import { useSettings } from '../../context/SettingsContext';
import { formatBytes } from '../../utils/imageCompressor';
import { BulkActionItem, BulkActionPill, SegmentedViewSwitch } from '../common/DesignPrimitives';

export const MediaGalleryView: React.FC = () => {
  const {
    mediaItems,
    folders,
    isProcessing,
    uploadFiles,
    deleteMediaItems,
    createFolder,
    deleteFolder,
    moveMediaItemsToFolder,
  } = useMediaGallery();
  const { openNoticeModal, dispatchToast } = useSettings();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFolderId, setActiveFolderId] = useState<string>('all'); // 'all' | 'unassigned' | folder.id
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [lastMovedFeedback, setLastMovedFeedback] = useState<{
    count: number;
    folderId: string;
    folderName: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const targetUploadFolderId =
    activeFolderId !== 'all' && activeFolderId !== 'unassigned' ? activeFolderId : undefined;

  // Escuchar pegar imagen con Ctrl+V mientras se visualiza la galería
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            dispatchToast('Optimizando Imagen', 'Comprimiendo imagen pegada desde el portapapeles...', 'info');
            const created = await uploadFiles([file], targetUploadFolderId);
            if (created.length > 0) {
              dispatchToast('Imagen Agregada', 'La imagen comprimida se guardó en la galería.', 'success');
            }
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [uploadFiles, dispatchToast, targetUploadFolderId]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggingOver(false);

      const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) {
        dispatchToast('Formato Inválido', 'Arrastra únicamente imágenes (JPG, PNG, WebP).', 'warning');
        return;
      }

      dispatchToast('Comprimiendo Imágenes', `Optimizando ${files.length} imagen(es)...`, 'info');
      const created = await uploadFiles(files, targetUploadFolderId);
      dispatchToast('Galería Actualizada', `Se agregaron ${created.length} foto(s) comprimida(s).`, 'success');
    },
    [uploadFiles, dispatchToast, targetUploadFolderId]
  );

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    dispatchToast('Comprimiendo', `Optimizando ${files.length} imagen(es)...`, 'info');
    const created = await uploadFiles(files, targetUploadFolderId);
    dispatchToast('Carga Completa', `Se agregaron ${created.length} foto(s) a la galería.`, 'success');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleManualPasteButton = async () => {
    try {
      if (!navigator.clipboard?.read) {
        dispatchToast('Portapapeles', 'Presiona Ctrl+V para pegar directamente tu imagen.', 'info');
        return;
      }
      const clipItems = await navigator.clipboard.read();
      for (const item of clipItems) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const file = new File([blob], `captura-${Date.now()}.png`, { type: imageType });
          dispatchToast('Comprimiendo', 'Optimizando foto desde el portapapeles...', 'info');
          const created = await uploadFiles([file], targetUploadFolderId);
          if (created.length > 0) {
            dispatchToast('Imagen Guardada', 'Se optimizó y guardó en la galería.', 'success');
          }
          return;
        }
      }
      dispatchToast('Portapapeles Vacío', 'Copia una imagen y presiona Ctrl+V o pulsa este botón.', 'warning');
    } catch {
      dispatchToast('Atajo Ctrl+V', 'Presiona Ctrl+V en tu teclado para pegar la imagen.', 'info');
    }
  };

  const folderCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of mediaItems) {
      const key = item.folderId || 'unassigned';
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [mediaItems]);

  const filteredMedia = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return mediaItems.filter((item) => {
      if (activeFolderId === 'unassigned' && item.folderId) return false;
      if (activeFolderId !== 'all' && activeFolderId !== 'unassigned' && item.folderId !== activeFolderId) {
        return false;
      }
      if (!q) return true;
      return item.name.toLowerCase().includes(q);
    });
  }, [mediaItems, activeFolderId, searchQuery]);

  const totalBytes = mediaItems.reduce((acc, m) => acc + (m.sizeBytes || 0), 0);

  const handleToggleSelectAll = () => {
    if (selectedIds.length === filteredMedia.length && filteredMedia.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredMedia.map((m) => m.id));
    }
  };

  const handleToggleSelectItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    openNoticeModal({
      title: '¿Eliminar imágenes seleccionadas?',
      message: `Se eliminarán ${selectedIds.length} imagen(es) de la galería definitivamente.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Lote',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        deleteMediaItems(selectedIds);
        setSelectedIds([]);
        dispatchToast('Imágenes Eliminadas', 'El lote de fotos fue retirado.', 'info');
      },
    });
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const created = createFolder(newFolderName.trim());
    setNewFolderName('');
    setIsCreatingFolder(false);
    setActiveFolderId(created.id);
    dispatchToast('Carpeta creada', `"${created.name}" lista para organizar tus archivos.`, 'success');
  };

  const handleMoveSelectedToFolder = (folderId: string | undefined, folderName: string) => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    moveMediaItemsToFolder(selectedIds, folderId);
    setSelectedIds([]);
    if (folderId) {
      setLastMovedFeedback({ count, folderId, folderName });
    }
    dispatchToast('Archivos movidos', `${count} archivo(s) movidos a "${folderName}".`, 'success');
  };

  const bulkActions: BulkActionItem[] = useMemo(
    () => [
      ...folders.map((folder) => ({
        id: `move-${folder.id}`,
        label: `Mover a ${folder.name}`,
        icon: <Folder className="w-3.5 h-3.5" />,
        onClick: () => handleMoveSelectedToFolder(folder.id, folder.name),
      })),
      {
        id: 'move-unassigned',
        label: 'Quitar de carpeta',
        icon: <FolderOpen className="w-3.5 h-3.5" />,
        onClick: () => handleMoveSelectedToFolder(undefined, 'Sin carpeta'),
      },
      {
        id: 'delete-selected',
        label: 'Eliminar selección',
        icon: <Trash2 className="w-3.5 h-3.5" />,
        danger: true,
        onClick: handleDeleteSelected,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [folders, selectedIds]
  );

  const getFolderName = (folderId?: string) => {
    if (!folderId) return 'Sin carpeta';
    return folders.find((f) => f.id === folderId)?.name || 'Sin carpeta';
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="w-full space-y-4 text-erp-text"
    >
      {/* Header Bar (Slashpro Digital Assets style) */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-erp-text">
            Galería de Medios
          </h1>
          <p className="text-xs sm:text-sm text-erp-muted tabular-nums mt-0.5">
            {mediaItems.length} archivos · {formatBytes(totalBytes)} en uso · {folders.length} carpetas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileInputChange}
            multiple
            accept="image/*"
            className="hidden"
          />
          <button
            type="button"
            onClick={handleManualPasteButton}
            disabled={isProcessing}
            className="saas-btn-secondary px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Clipboard className="w-3.5 h-3.5" />
            <span>Pegar (Ctrl+V)</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="saas-btn-primary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>Subir archivos</span>
          </button>
        </div>
      </header>

      {/* Drop Zone Indicator when actively dragging files */}
      {isDraggingOver && (
        <div className="p-6 rounded-2xl border-2 border-dashed border-brand-500 bg-brand-500/10 text-center">
          <p className="text-sm font-semibold text-erp-text">
            Suelta tus imágenes aquí para subirlas
            {targetUploadFolderId ? ` a "${getFolderName(targetUploadFolderId)}"` : ''}
          </p>
        </div>
      )}

      {/* Folder Strip (Slashpro style horizontal folder cards) */}
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0 scrollbar-none">
        <button
          type="button"
          onClick={() => {
            setActiveFolderId('all');
            setSelectedIds([]);
            setLastMovedFeedback(null);
          }}
          className={`min-w-[148px] p-3 rounded-2xl border text-left transition-all shrink-0 flex items-center gap-3 active:scale-[0.99] ${
            activeFolderId === 'all'
              ? 'bg-erp-card border-brand-500 ring-1 ring-brand-500/25 shadow-xs'
              : 'bg-erp-card border-erp-border hover:border-erp-border-strong'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-erp-subcard border border-erp-border flex items-center justify-center text-erp-muted shrink-0">
            <HardDrive className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-erp-text block truncate">Todos</span>
            <span className="text-[11px] text-erp-muted tabular-nums block">
              {mediaItems.length} ítems
            </span>
          </div>
        </button>

        {folders.map((folder) => {
          const isActive = activeFolderId === folder.id;
          const count = folderCounts[folder.id] || 0;
          const cover = mediaItems.find((m) => m.folderId === folder.id)?.dataUrl;
          return (
            <div
              key={folder.id}
              onClick={() => {
                setActiveFolderId(folder.id);
                setSelectedIds([]);
                setLastMovedFeedback(null);
              }}
              className={`group min-w-[168px] p-3 rounded-2xl border text-left transition-all shrink-0 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] ${
                isActive
                  ? 'bg-erp-card border-brand-500 ring-1 ring-brand-500/25 shadow-xs'
                  : 'bg-erp-card border-erp-border hover:border-erp-border-strong'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-erp-subcard border border-erp-border flex items-center justify-center overflow-hidden shrink-0">
                  {cover ? (
                    <img src={cover} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Folder className="w-4 h-4 text-erp-muted" />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-erp-text block truncate">
                    {folder.name}
                  </span>
                  <span className="text-[11px] text-erp-muted tabular-nums block">
                    {count} {count === 1 ? 'ítem' : 'ítems'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                aria-label={`Eliminar carpeta ${folder.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  openNoticeModal({
                    title: `¿Eliminar carpeta "${folder.name}"?`,
                    message: 'Las imágenes dentro de esta carpeta no se borrarán; quedarán en "Todos".',
                    tone: 'warning',
                    confirmLabel: 'Eliminar carpeta',
                    cancelLabel: 'Cancelar',
                    onConfirm: () => {
                      deleteFolder(folder.id);
                      if (activeFolderId === folder.id) setActiveFolderId('all');
                    },
                  });
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-erp-muted hover:text-rose-500 transition-opacity shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}

        {isCreatingFolder ? (
          <form
            onSubmit={handleCreateFolderSubmit}
            className="min-w-[220px] p-2 rounded-2xl border border-erp-border-strong bg-erp-card flex items-center gap-1.5 shrink-0"
          >
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nombre de carpeta..."
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-erp-subcard text-xs text-erp-text focus:outline-none"
            />
            <button
              type="submit"
              className="saas-btn-primary px-2.5 py-1.5 text-[11px] whitespace-nowrap shrink-0"
            >
              Crear
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreatingFolder(false);
                setNewFolderName('');
              }}
              className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreatingFolder(true)}
            className="min-w-[140px] p-3 rounded-2xl border border-dashed border-erp-border-strong hover:border-brand-500 text-erp-muted hover:text-erp-text transition-colors shrink-0 flex items-center gap-2 text-xs font-semibold"
          >
            <FolderPlus className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Nueva carpeta</span>
          </button>
        )}
      </div>

      {/* Toolbar: Search, Select All, BulkActionPill (Slashpro), Grid/List Switch */}
      <div className="saas-card p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-erp-muted" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre de archivo..."
            className="w-full pl-9 pr-3 py-1.5 saas-input text-xs sm:text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filteredMedia.length > 0 && (
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="saas-btn-secondary px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {selectedIds.length === filteredMedia.length ? (
                <CheckSquare className="w-3.5 h-3.5 text-brand-500" />
              ) : (
                <Square className="w-3.5 h-3.5 text-erp-muted" />
              )}
              <span>
                {selectedIds.length === filteredMedia.length ? 'Deseleccionar' : 'Seleccionar todo'}
              </span>
            </button>
          )}

          <BulkActionPill
            selectedCount={selectedIds.length}
            onClearSelection={() => setSelectedIds([])}
            actions={bulkActions}
          />

          <SegmentedViewSwitch
            value={viewMode}
            onChange={setViewMode}
            ariaLabel="Vista de galería"
            options={[
              { value: 'grid', label: 'Cuadrícula', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
              { value: 'list', label: 'Lista', icon: <List className="w-3.5 h-3.5" /> },
            ]}
          />
        </div>
      </div>

      {/* Assets Grid OR List */}
      {filteredMedia.length === 0 ? (
        <div className="saas-card p-12 text-center space-y-2.5">
          <FileImage className="w-10 h-10 text-erp-muted mx-auto opacity-60" strokeWidth={1.5} />
          <h3 className="font-semibold text-sm sm:text-base text-erp-text">
            {lastMovedFeedback
              ? 'Nada más por aquí'
              : searchQuery
              ? 'No hay resultados coincidentes'
              : 'Esta vista está vacía'}
          </h3>
          <p className="text-xs text-erp-muted max-w-sm mx-auto">
            {lastMovedFeedback
              ? `${lastMovedFeedback.count} archivo(s) movidos a "${lastMovedFeedback.folderName}".`
              : 'Arrastra fotos aquí, pega con Ctrl+V o sube imágenes para tu carta y promociones.'}
          </p>
          {lastMovedFeedback && (
            <button
              type="button"
              onClick={() => {
                setActiveFolderId(lastMovedFeedback.folderId);
                setLastMovedFeedback(null);
              }}
              className="mt-1 saas-btn-secondary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>Abrir carpeta "{lastMovedFeedback.folderName}"</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        /* LIST VIEW (Slashpro table rows) */
        <div className="saas-card overflow-hidden divide-y divide-erp-border">
          {filteredMedia.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                onClick={() => setPreviewItem(item)}
                className={`px-3.5 py-2.5 erp-row-hover flex items-center justify-between gap-3 cursor-pointer ${
                  isSelected ? 'bg-brand-500/5' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    aria-label={`Seleccionar ${item.name}`}
                    onClick={(e) => handleToggleSelectItem(item.id, e)}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-brand-500 border-brand-500 text-brand-foreground'
                        : 'border-erp-border-strong bg-erp-card'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                  </button>
                  <img
                    src={item.dataUrl}
                    alt={item.name}
                    className="w-10 h-10 rounded-lg object-cover border border-erp-border shrink-0"
                    loading="lazy"
                  />
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-semibold text-erp-text block truncate">
                      {item.name}
                    </span>
                    <span className="text-[11px] text-erp-muted block truncate">
                      {getFolderName(item.folderId)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs text-erp-muted tabular-nums">
                  {item.width && item.height && (
                    <span className="hidden sm:inline font-mono text-[11px]">
                      {item.width}×{item.height}
                    </span>
                  )}
                  <span className="font-mono text-[11px]">{formatBytes(item.sizeBytes)}</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* GRID VIEW */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {filteredMedia.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                onClick={() => setPreviewItem(item)}
                className={`group relative rounded-2xl border overflow-hidden bg-erp-subcard cursor-pointer transition-all aspect-square flex flex-col justify-between ${
                  isSelected
                    ? 'border-brand-500 ring-2 ring-brand-500/30'
                    : 'border-erp-border hover:border-erp-border-strong'
                }`}
              >
                <img
                  src={item.dataUrl}
                  alt={item.name}
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                  loading="lazy"
                />

                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />

                <button
                  type="button"
                  aria-label={`Seleccionar ${item.name}`}
                  onClick={(e) => handleToggleSelectItem(item.id, e)}
                  className={`absolute top-2.5 left-2.5 z-10 w-6 h-6 rounded-lg border flex items-center justify-center transition-all ${
                    isSelected
                      ? 'border-brand-500 bg-brand-500 text-brand-foreground'
                      : 'border-white/70 bg-black/40 text-white hover:bg-black/60'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewItem(item);
                  }}
                  title="Ver visor ampliado"
                  className="absolute top-2.5 right-2.5 z-10 p-1.5 rounded-lg bg-black/50 hover:bg-black/80 text-white transition-opacity opacity-0 group-hover:opacity-100"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>

                <div className="absolute bottom-0 inset-x-0 p-2.5 text-white z-10 pointer-events-none">
                  <span className="text-xs font-semibold block truncate leading-tight">
                    {item.name}
                  </span>
                  <span className="text-[10px] text-zinc-300 font-mono tabular-nums block mt-0.5">
                    {formatBytes(item.sizeBytes)}
                    {item.folderId ? ` · ${getFolderName(item.folderId)}` : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VISOR LIGHTBOX */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-sm"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-erp-card border border-erp-border rounded-2xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-erp-border flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-4">
                <h4 className="text-sm font-semibold text-erp-text truncate">{previewItem.name}</h4>
                <p className="text-xs text-erp-muted tabular-nums">
                  {formatBytes(previewItem.sizeBytes)}
                  {previewItem.width && previewItem.height ? ` · ${previewItem.width}×${previewItem.height} px` : ''}
                  {previewItem.folderId ? ` · ${getFolderName(previewItem.folderId)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Cerrar visor"
                className="p-2 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 flex items-center justify-center p-3 sm:p-6 bg-black/40 overflow-hidden">
              <img
                src={previewItem.dataUrl}
                alt={previewItem.name}
                className="max-w-full max-h-[75vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
