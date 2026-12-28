import React, { useMemo, useState } from 'react';
import {
  Gamepad2,
  Plus,
  Trash2,
  Edit3,
  X,
  Trophy,
  Sliders,
  ChevronDown,
  Palette,
  Check,
  Upload,
  Puzzle,
} from 'lucide-react';
import { StoreInteractiveGames } from '../store/StoreInteractiveGames';
import { useBenefits } from '../../context/BenefitsContext';
import { useSettings } from '../../context/SettingsContext';
import {
  GamePrizeItem,
  GameType,
  GameFrequency,
  GameWinAnimation,
  GameLoseAnimation,
  PuzzleGameConfig,
} from '../../types/benefits';

const DEFAULT_PUZZLE_CONFIG: PuzzleGameConfig = {
  title: 'Rompecabezas Pizza',
  subtitle: 'Ordena las piezas de la pizza y gana puntos al instante.',
  frequency: 'daily',
  difficultyLevel: 'medio',
  themeColor: '#f97316',
  winAnimation: 'confetti',
  loseAnimation: 'shake',
  showInStore: true,
  showInCarta: false,
  imageUrl: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=600&q=80',
  rewardPoints: 5,
  rewardLabel: '+5 Puntos Club',
};

export const GamesSettingsTab: React.FC = () => {
  const { gameSettings, updateGameSettings } = useBenefits();
  const { dispatchToast } = useSettings();

  // Acordeones MD3
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    dynamics: true,
    style: false,
    prizes: true,
  });
  const toggleSection = (id: string) =>
    setOpenSections(prev => ({ ...prev, [id]: !prev[id] }));

  // Modal para agregar o editar premio
  const [isPrizeModalOpen, setIsPrizeModalOpen] = useState(false);
  const [editingPrizeId, setEditingPrizeId] = useState<string | null>(null);
  const [przLabel, setPrzLabel] = useState('');
  const [przType, setPrzType] = useState<GamePrizeItem['rewardType']>('discount_percent');
  const [przDiscountValue, setPrzDiscountValue] = useState(10);
  const [przFreeProduct, setPrzFreeProduct] = useState('Gaseosa 1.5L');
  const [przPoints, setPrzPoints] = useState(2);
  const [przColor, setPrzColor] = useState('#f59e0b');
  const [przWeight, setPrzWeight] = useState(5);
  const [przIsWinning, setPrzIsWinning] = useState(true);

  const totalWeight = useMemo(
    () => Math.max(1, gameSettings.prizes.reduce((sum, p) => sum + Math.max(1, p.weight), 0)),
    [gameSettings.prizes]
  );

  const openAddPrizeModal = () => {
    setEditingPrizeId(null);
    setPrzLabel('');
    setPrzType('discount_percent');
    setPrzDiscountValue(10);
    setPrzFreeProduct('');
    setPrzPoints(2);
    const palette = ['#f59e0b', '#ef4444', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6'];
    setPrzColor(palette[gameSettings.prizes.length % palette.length]);
    setPrzWeight(5);
    setPrzIsWinning(true);
    setIsPrizeModalOpen(true);
  };

  const openEditPrizeModal = (prize: GamePrizeItem) => {
    setEditingPrizeId(prize.id);
    setPrzLabel(prize.label);
    setPrzType(prize.rewardType);
    setPrzDiscountValue(prize.discountValue || 10);
    setPrzFreeProduct(prize.freeProductName || '');
    setPrzPoints(prize.pointsValue || 2);
    setPrzColor(prize.color);
    setPrzWeight(prize.weight);
    setPrzIsWinning(prize.isWinning);
    setIsPrizeModalOpen(true);
  };

  const handleSavePrize = (e: React.FormEvent) => {
    e.preventDefault();
    if (!przLabel.trim()) {
      dispatchToast('Etiqueta Requerida', 'Ingresa el nombre del premio.', 'warning');
      return;
    }

    const payload: GamePrizeItem = {
      id: editingPrizeId || `prz-${Date.now()}`,
      label: przLabel.trim(),
      rewardType: przType,
      discountValue:
        przType === 'discount_fixed' || przType === 'discount_percent' ? Number(przDiscountValue) : undefined,
      freeProductName: przType === 'free_product' ? przFreeProduct.trim() : undefined,
      pointsValue: przType === 'points' ? Number(przPoints) : undefined,
      color: przColor,
      weight: Math.max(1, Number(przWeight)),
      isWinning: przType === 'no_prize' ? false : przIsWinning,
    };

    if (editingPrizeId) {
      updateGameSettings({
        prizes: gameSettings.prizes.map(p => (p.id === editingPrizeId ? payload : p)),
      });
      dispatchToast('Premio Actualizado', `Se guardó el premio "${payload.label}".`, 'success');
    } else {
      updateGameSettings({
        prizes: [...gameSettings.prizes, payload],
      });
      dispatchToast('Premio Creado', `Se añadió el nuevo premio "${payload.label}".`, 'success');
    }
    setIsPrizeModalOpen(false);
  };

  const handleDeletePrize = (prizeId: string) => {
    if (gameSettings.prizes.length <= 2) {
      dispatchToast('Mínimo 2 Premios', 'La ruleta debe tener al menos dos segmentos para girar.', 'warning');
      return;
    }
    updateGameSettings({
      prizes: gameSettings.prizes.filter(p => p.id !== prizeId),
    });
    dispatchToast('Premio Eliminado', 'Se quitó el premio de la ruleta.', 'info');
  };

  const isPuzzle = gameSettings.gameType === 'rompecabezas';
  const puzzleCfg: PuzzleGameConfig = {
    ...DEFAULT_PUZZLE_CONFIG,
    ...(gameSettings.puzzleConfig || {}),
  };
  const activeCfg = isPuzzle ? puzzleCfg : gameSettings;
  const patchActiveCfg = (
    patch: Partial<{
      title: string;
      subtitle: string;
      frequency: GameFrequency;
      difficultyLevel: 'facil' | 'medio' | 'dificil' | 'experto';
      themeColor: string;
      winAnimation: GameWinAnimation;
      loseAnimation: GameLoseAnimation;
      showInStore: boolean;
      showInCarta: boolean;
    }>
  ) => {
    if (isPuzzle) {
      updateGameSettings({ puzzleConfig: { ...puzzleCfg, ...patch } });
    } else {
      updateGameSettings(patch);
    }
  };
  const patchPuzzleCfg = (patch: Partial<PuzzleGameConfig>) =>
    updateGameSettings({ puzzleConfig: { ...puzzleCfg, ...patch } });

  const accentHex = activeCfg.themeColor || '#f59e0b';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Columna izquierda: cards colapsables modernos MD3 */}
      <div className="lg:col-span-7 space-y-3">
        {/* Barra compacta de estado */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl px-5 py-4 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 text-white shadow-sm"
              style={{ backgroundColor: accentHex }}
            >
              <Gamepad2 className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-zinc-950 dark:text-white truncate">
                Juegos en tienda virtual
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {gameSettings.enabled ? 'Activo para tus clientes' : 'Pausado'} ·{' '}
                {gameSettings.gameType === 'rompecabezas' ? 'Rompecabezas' : 'Ruleta'}
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={gameSettings.enabled}
              onChange={e => updateGameSettings({ enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500" />
          </label>
        </div>

        {/* Card colapsable 1: Dinámica y reglas (sin dropdowns) */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => toggleSection('dynamics')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Sliders className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                  Modalidad, frecuencia y dificultad
                </span>
                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {isPuzzle ? 'Rompecabezas' : 'Ruleta'} · {activeCfg.difficultyLevel}
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                openSections.dynamics ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.dynamics && (
            <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-4">
              {/* Activar / desactivar juegos individualmente */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Juegos activos
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 cursor-pointer hover:border-amber-400 transition-colors">
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                        Ruleta de la Fortuna
                      </span>
                      <span className="block text-[10px] text-zinc-500 dark:text-zinc-400">
                        {gameSettings.rouletteEnabled !== false ? 'Activado' : 'Desactivado'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={gameSettings.rouletteEnabled !== false}
                      onChange={e => updateGameSettings({ rouletteEnabled: e.target.checked })}
                      className="m3-checkbox shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 cursor-pointer hover:border-amber-400 transition-colors">
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                        Rompecabezas
                      </span>
                      <span className="block text-[10px] text-zinc-500 dark:text-zinc-400">
                        {gameSettings.puzzleEnabled ? 'Activado' : 'Desactivado'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(gameSettings.puzzleEnabled)}
                      onChange={e => updateGameSettings({ puzzleEnabled: e.target.checked })}
                      className="m3-checkbox shrink-0"
                    />
                  </label>
                </div>
              </div>

              {/* Modalidad que estás configurando ahora */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Configurando ahora
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-zinc-100 dark:bg-zinc-950">
                  {(
                    [
                      { id: 'ruleta', label: 'Ruleta de la Fortuna' },
                      { id: 'rompecabezas', label: 'Rompecabezas' },
                    ] as { id: GameType; label: string }[]
                  ).map(opt => {
                    const active = gameSettings.gameType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateGameSettings({ gameType: opt.id })}
                        className={`py-2 px-3 rounded-full text-xs font-bold transition-all whitespace-nowrap ${
                          active
                            ? 'bg-amber-500 text-zinc-950 shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Frecuencia */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Frecuencia por cliente
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'daily', label: '1 vez / día' },
                      { id: 'weekly', label: '1 vez / semana' },
                      { id: 'monthly', label: '1 vez / mes' },
                      { id: 'on_register_only', label: 'Solo al registrarse' },
                      { id: 'unlimited', label: 'Ilimitado' },
                    ] as { id: GameFrequency; label: string }[]
                  ).map(opt => {
                    const active = activeCfg.frequency === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchActiveCfg({ frequency: opt.id })}
                        className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all whitespace-nowrap ${
                          active
                            ? 'border-amber-500 bg-amber-500/15 text-zinc-950 dark:text-white'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dificultad */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Dificultad global
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'facil', label: 'Fácil', dot: 'bg-emerald-500' },
                      { id: 'medio', label: 'Media', dot: 'bg-amber-500' },
                      { id: 'dificil', label: 'Difícil', dot: 'bg-orange-500' },
                      { id: 'experto', label: 'Experto', dot: 'bg-rose-500' },
                    ] as const
                  ).map(opt => {
                    const active = activeCfg.difficultyLevel === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchActiveCfg({ difficultyLevel: opt.id })}
                        className={`py-2 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          active
                            ? 'border-amber-500 bg-amber-500/12 text-zinc-950 dark:text-white'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dónde mostrar el juego (Tienda / Carta) */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Dónde mostrar el juego
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 cursor-pointer hover:border-amber-400 transition-colors">
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                        Tienda Virtual
                      </span>
                      <span className="block text-[10px] text-zinc-500 dark:text-zinc-400">
                        Cajón de beneficios de la web
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={activeCfg.showInStore !== false}
                      onChange={e => patchActiveCfg({ showInStore: e.target.checked })}
                      className="m3-checkbox shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 cursor-pointer hover:border-amber-400 transition-colors">
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                        Carta Digital
                      </span>
                      <span className="block text-[10px] text-zinc-500 dark:text-zinc-400">
                        Visible en menú (/carta)
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(activeCfg.showInCarta)}
                      onChange={e => patchActiveCfg({ showInCarta: e.target.checked })}
                      className="m3-checkbox shrink-0"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Card colapsable 2: Textos, color y animaciones */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => toggleSection('style')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                  Textos, color y animaciones
                </span>
                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {activeCfg.title} · {accentHex.toUpperCase()}
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                openSections.style ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.style && (
            <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Título visible
                  </label>
                  <input
                    type="text"
                    value={activeCfg.title}
                    onChange={e => patchActiveCfg({ title: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Color temático
                  </label>
                  <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950">
                    <input
                      type="color"
                      value={accentHex}
                      onChange={e => patchActiveCfg({ themeColor: e.target.value })}
                      className="m3-color-swatch shrink-0"
                    />
                    <input
                      type="text"
                      value={accentHex}
                      onChange={e => patchActiveCfg({ themeColor: e.target.value })}
                      className="flex-1 bg-transparent text-sm font-mono uppercase text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Subtítulo / instrucción
                </label>
                <input
                  type="text"
                  value={activeCfg.subtitle}
                  onChange={e => patchActiveCfg({ subtitle: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Animación al ganar
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'confetti', label: 'Confeti' },
                      { id: 'fireworks', label: 'Fuegos' },
                      { id: 'pulse', label: 'Pulso dorado' },
                      { id: 'glow', label: 'Resplandor' },
                    ] as { id: GameWinAnimation; label: string }[]
                  ).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchActiveCfg({ winAnimation: opt.id })}
                      className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all ${
                        activeCfg.winAnimation === opt.id
                          ? 'border-amber-500 bg-amber-500/15 text-zinc-950 dark:text-white'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Animación al no ganar
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'shake', label: 'Sacudida' },
                      { id: 'fade', label: 'Desvanecer' },
                      { id: 'sad_emoji', label: 'Emoji triste' },
                    ] as { id: GameLoseAnimation; label: string }[]
                  ).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchActiveCfg({ loseAnimation: opt.id })}
                      className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all ${
                        activeCfg.loseAnimation === opt.id
                          ? 'border-amber-500 bg-amber-500/15 text-zinc-950 dark:text-white'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Card colapsable 3: Gajos de Ruleta O Imagen & Premio del Rompecabezas */}
        {isPuzzle ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
            <button
              type="button"
              onClick={() => toggleSection('prizes')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Puzzle className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                    Imagen y premio del Rompecabezas
                  </span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    +{puzzleCfg.rewardPoints} pts al completar
                  </span>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                  openSections.prizes ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openSections.prizes && (
              <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-4">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    Imagen del tablero 3×3
                  </label>
                  <div className="flex items-center gap-3">
                    {puzzleCfg.imageUrl ? (
                      <img
                        src={puzzleCfg.imageUrl}
                        alt="Rompecabezas"
                        className="w-16 h-16 rounded-2xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                    ) : null}
                    <div className="flex-1 flex items-center gap-2 min-w-0">
                      <input
                        type="url"
                        value={puzzleCfg.imageUrl || ''}
                        onChange={e => patchPuzzleCfg({ imageUrl: e.target.value })}
                        placeholder="https://... o sube una foto"
                        className="flex-1 min-w-0 px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                      />
                      <label className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        Subir
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = ev => {
                              if (ev.target?.result) {
                                patchPuzzleCfg({ imageUrl: String(ev.target.result) });
                                dispatchToast('Imagen Actualizada', 'Se cambió la foto del rompecabezas.', 'success');
                              }
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      Puntos al completar
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={puzzleCfg.rewardPoints}
                      onChange={e => patchPuzzleCfg({ rewardPoints: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      Etiqueta del premio
                    </label>
                    <input
                      type="text"
                      value={puzzleCfg.rewardLabel || ''}
                      onChange={e => patchPuzzleCfg({ rewardLabel: e.target.value })}
                      placeholder="Ej. +5 Puntos Club"
                      className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => toggleSection('prizes')}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                  Gajos y premios ({gameSettings.prizes.length})
                </span>
                <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {gameSettings.prizes.filter(p => p.isWinning).length} ganadores · peso total {totalWeight}
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                openSections.prizes ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openSections.prizes && (
            <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  A mayor peso, mayor probabilidad real de salir.
                </p>
                <button
                  type="button"
                  onClick={openAddPrizeModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold shadow-sm whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar premio
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {gameSettings.prizes.map((p, index) => {
                  const pct = Math.round((Math.max(1, p.weight) / totalWeight) * 100);
                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-7 h-7 rounded-full border-2 border-white dark:border-zinc-900 shadow-sm shrink-0"
                            style={{ backgroundColor: p.color }}
                          />
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                              #{index + 1} {p.label}
                            </h4>
                            <span className="text-[11px] text-zinc-500 block truncate">
                              {p.rewardType === 'discount_percent'
                                ? `${p.discountValue}% descuento`
                                : p.rewardType === 'discount_fixed'
                                ? `S/ ${p.discountValue?.toFixed(2)} bono`
                                : p.rewardType === 'free_product'
                                ? `Gratis: ${p.freeProductName || p.label}`
                                : p.rewardType === 'points'
                                ? `+${p.pointsValue} puntos`
                                : 'Sin premio'}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            p.isWinning
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                          }`}
                        >
                          {p.isWinning ? 'Premio' : 'Vacío'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                          <span>Probabilidad estimada</span>
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                            {pct}% (peso {p.weight})
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: p.color }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => openEditPrizeModal(p)}
                          className="p-2 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-amber-500"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePrize(p.id)}
                          className="p-2 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Columna derecha FIJA: Mismo componente real de la tienda (cambia entre Ruleta y Rompecabezas) */}
      <div className="lg:col-span-5 lg:sticky lg:top-4 self-start space-y-3">
        <div className="flex items-center justify-between gap-2 px-1 flex-wrap">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Vista previa real de la tienda
          </span>
          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
            {gameSettings.gameType === 'rompecabezas' ? 'Rompecabezas' : 'Ruleta'} · Tiempo real
          </span>
        </div>

        <div
          className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-sm overflow-hidden"
          style={{ ['--store-accent' as string]: accentHex } as React.CSSProperties}
        >
          <StoreInteractiveGames
            isLightTheme
            accentColor={accentHex}
            isPreview
            hideTabs
            gameOverride={gameSettings.gameType}
          />
        </div>
      </div>

      {/* Modal MD3 Agregar / Editar Premio (sin dropdowns) */}
      {isPrizeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSavePrize}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                {editingPrizeId ? 'Editar Premio de la Ruleta' : 'Nuevo Premio de la Ruleta'}
              </h3>
              <button
                type="button"
                onClick={() => setIsPrizeModalOpen(false)}
                className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Tipo de beneficio
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'discount_percent', label: 'Descuento %' },
                      { id: 'discount_fixed', label: 'Bono S/' },
                      { id: 'free_product', label: 'Producto Gratis' },
                      { id: 'points', label: 'Puntos Extra' },
                      { id: 'no_prize', label: 'Sin Premio' },
                    ] as { id: GamePrizeItem['rewardType']; label: string }[]
                  ).map(opt => {
                    const active = przType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPrzType(opt.id)}
                        className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-all ${
                          active
                            ? 'border-amber-500 bg-amber-500/15 text-zinc-950 dark:text-white'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Texto visible en el gajo *
                  </label>
                  <input
                    type="text"
                    required
                    value={przLabel}
                    onChange={e => setPrzLabel(e.target.value)}
                    placeholder="Ej. 15% Dscto. o Gaseosa Gratis"
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Color del gajo
                  </label>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950">
                    <input
                      type="color"
                      value={przColor}
                      onChange={e => setPrzColor(e.target.value)}
                      className="m3-color-swatch shrink-0"
                    />
                    <span className="text-[11px] font-mono uppercase text-zinc-600 dark:text-zinc-300 truncate">
                      {przColor}
                    </span>
                  </div>
                </div>
              </div>

              {przType === 'discount_percent' && (
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Porcentaje de descuento (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={przDiscountValue}
                    onChange={e => setPrzDiscountValue(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              {przType === 'discount_fixed' && (
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Bono de descuento (S/)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={przDiscountValue}
                    onChange={e => setPrzDiscountValue(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              {przType === 'free_product' && (
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Nombre del producto gratis
                  </label>
                  <input
                    type="text"
                    value={przFreeProduct}
                    onChange={e => setPrzFreeProduct(e.target.value)}
                    placeholder="Ej. Pizza Personal o Gaseosa 1.5L"
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              {przType === 'points' && (
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Cantidad de puntos extra
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={przPoints}
                    onChange={e => setPrzPoints(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">
                    Peso de probabilidad
                  </span>
                  <span className="font-mono font-black text-amber-600 dark:text-amber-400 tabular-nums">
                    {przWeight} / 20
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={20}
                  value={przWeight}
                  onChange={e => setPrzWeight(Number(e.target.value))}
                  className="m3-slider"
                />
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Raro / difícil</span>
                  <span>Muy frecuente</span>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsPrizeModalOpen(false)}
                className="whitespace-nowrap shrink-0 px-5 py-2.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold shadow-sm"
              >
                <Check className="w-4 h-4" />
                {editingPrizeId ? 'Guardar cambios' : 'Añadir a la ruleta'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
