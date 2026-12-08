import React from 'react';
import {
  Search,
  MapPin,
  Phone,
  User,
  ShoppingBag,
  UtensilsCrossed,
  Tag,
  CalendarClock,
  Store,
  Award,
  Heart,
  Package,
  ChevronDown,
  SlidersHorizontal,
  Flame,
  Leaf,
  Waves,
  Hexagon,
  Droplets,
  Coffee,
} from 'lucide-react';
import {
  StoreHeaderConfig,
  StoreHeaderVariant,
  getOptimalContrastHex,
} from '../../types/storeBuilder';

export interface StorefrontThemeHeaderProps {
  variant: Exclude<StoreHeaderVariant, 'default'>;
  config?: StoreHeaderConfig;
  accentColor?: string;
  logoUrl?: string;
  brandName: string;
  phone?: string;
  branchName: string;
  deliveryAddress?: string;
  cartTotal: number;
  cartUnits: number;
  customerName?: string;
  showCartButton?: boolean;
  onGoHome: () => void;
  onSelectCategory: (cat: string) => void;
  onOpenSearch: () => void;
  onOpenLocation: () => void;
  onOpenAccount: () => void;
  onOpenCart: () => void;
  onOpenOrders: () => void;
  onOpenBenefits: () => void;
  onToggleBuilder?: () => void;
  canEditBuilder?: boolean;
}

export const StorefrontThemeHeader: React.FC<StorefrontThemeHeaderProps> = ({
  variant,
  config,
  accentColor,
  logoUrl,
  brandName,
  phone,
  branchName,
  deliveryAddress,
  cartTotal,
  cartUnits,
  customerName,
  showCartButton = true,
  onGoHome,
  onSelectCategory,
  onOpenSearch,
  onOpenLocation,
  onOpenAccount,
  onOpenCart,
  onOpenOrders,
  onOpenBenefits,
  onToggleBuilder,
  canEditBuilder,
}) => {
  const shortLocation = deliveryAddress?.trim() || branchName || 'Ingresa tu ubicación';
  const showSearch = config?.showSearch !== false;
  const showLocation = config?.showLocation !== false;
  const showPhone = config?.showPhone !== false;
  const showAccount = config?.showAccount !== false;
  const showSubBar = config?.showSubBar !== false;
  const showPromosLink = config?.showPromosLink !== false;
  const showReservationsLink = config?.showReservationsLink !== false;
  const showOrdersLink = config?.showOrdersLink !== false;
  const showBenefitsLink = config?.showBenefitsLink !== false;
  const searchPlaceholder = config?.searchPlaceholder?.trim() || 'Buscar pizzas, combos, entradas...';

  // =========================================================================
  // 0. BRASAS NOCTURNAS (DARK): Vidrio carbón traslúcido + acento ámbar fuego
  // =========================================================================
  if (variant === 'brasas_nocturnas') {
    const accentHex = config?.accentColor || accentColor || '#f59e0b';
    const accentTextHex = getOptimalContrastHex(accentHex);
    const headerBg = config?.bgColor || 'rgba(9, 9, 13, 0.92)';
    const headerText = config?.textColor || '#f4f4f5';
    const subBg = config?.subBarBgColor || 'rgba(15, 16, 22, 0.94)';
    const subText = config?.subBarTextColor || '#d4d4d8';
    const menuLabel = config?.menuLabel?.trim() || 'Carta';
    const promosLabel = config?.promosLabel?.trim() || 'Promociones';
    const ordersLabel = config?.ordersLabel?.trim() || 'Mis Pedidos';
    const benefitsLabel = config?.benefitsLabel?.trim() || 'Beneficios';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Reservas';
    const loginLabel = config?.loginLabel?.trim() || 'Ingresar';

    return (
      <header
        style={{ colorScheme: 'dark' }}
        className="sticky top-0 z-30 w-full max-w-full overflow-x-clip erp-mobile-safe-top"
      >
        {/* Main Glassmorphic Dark Bar */}
        <div
          style={{ backgroundColor: headerBg, color: headerText }}
          className="backdrop-blur-xl border-b border-white/[0.08] px-3 sm:px-6 lg:px-8 py-2.5 relative"
        >
          {/* Subtle ember glow hairline at bottom */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${accentHex}66 50%, transparent 100%)`,
            }}
          />

          <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2.5 sm:gap-4">
            {/* Left: Brand Logo + Location Pill */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <button
                type="button"
                onClick={onGoHome}
                className="flex items-center gap-2 shrink-0 focus:outline-none active:scale-95 transition-transform"
              >
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={brandName}
                    className="h-8 sm:h-9 w-auto max-w-[115px] sm:max-w-[160px] object-contain"
                  />
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <span
                      className="w-8 h-8 rounded-xl inline-flex items-center justify-center border border-white/10 shrink-0"
                      style={{ backgroundColor: `${accentHex}22`, color: accentHex }}
                    >
                      <Flame className="w-4 h-4" />
                    </span>
                    <span className="font-black text-sm sm:text-base tracking-tight uppercase text-white truncate max-w-[120px] sm:max-w-none">
                      {brandName}
                    </span>
                  </div>
                )}
              </button>

              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200 transition-colors max-w-[210px] min-w-0"
                  title={shortLocation}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: accentHex }} />
                  <span className="truncate font-medium">{shortLocation}</span>
                  <ChevronDown className="w-3 h-3 shrink-0 text-zinc-500" />
                </button>
              )}
            </div>

            {/* Center: Clean Desktop Nav */}
            <nav
              aria-label="Navegación principal"
              className="hidden lg:flex items-center gap-1 text-xs font-bold"
            >
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <UtensilsCrossed className="w-3.5 h-3.5" style={{ color: accentHex }} />
                <span>{menuLabel}</span>
              </button>
              {showPromosLink && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('combos')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <Tag className="w-3.5 h-3.5" style={{ color: accentHex }} />
                  <span>{promosLabel}</span>
                </button>
              )}
              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{reservationsLabel}</span>
                </a>
              )}
              {showBenefitsLink && (
                <button
                  type="button"
                  onClick={onOpenBenefits}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <Award className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{benefitsLabel}</span>
                </button>
              )}
              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <Package className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{ordersLabel}</span>
                </button>
              )}
            </nav>

            {/* Right: Search + Phone + Account + Builder + Cart */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label="Buscar en la carta"
                  className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
                >
                  <Search className="w-4 h-4 text-zinc-300" />
                  <span className="hidden xl:inline text-zinc-400 max-w-[140px] truncate">
                    {searchPlaceholder}
                  </span>
                </button>
              )}

              {showPhone && phone && (
                <a
                  href={`tel:${phone}`}
                  className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-[11px] font-bold text-zinc-200 transition-colors whitespace-nowrap"
                >
                  <Phone className="w-3.5 h-3.5" style={{ color: accentHex }} />
                  <span>{phone}</span>
                </a>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-bold text-zinc-100 transition-colors whitespace-nowrap"
                >
                  <User className="w-4 h-4 text-zinc-300 shrink-0" />
                  <span className="hidden md:inline max-w-[96px] truncate">
                    {customerName ? customerName.split(' ')[0] : loginLabel}
                  </span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  title="Personalizar Tienda"
                  className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.08] text-zinc-200 transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  style={{ backgroundColor: accentHex, color: accentTextHex }}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-black shadow-lg shadow-amber-500/15 hover:opacity-95 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">S/ {cartTotal.toFixed(2)}</span>
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-black/20 text-[11px] font-black">
                    {cartUnits}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Quick Navigation Strip */}
        {showSubBar && (
          <div
            style={{ backgroundColor: subBg, color: subText }}
            className="lg:hidden border-b border-white/[0.06] px-3 sm:px-6 py-2 overflow-x-auto no-scrollbar"
          >
            <div className="flex items-center gap-2 text-[11px] font-bold w-max">
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-zinc-200 whitespace-nowrap"
                >
                  <MapPin className="w-3 h-3 shrink-0" style={{ color: accentHex }} />
                  <span className="max-w-[120px] truncate">{shortLocation}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-100 whitespace-nowrap"
              >
                <UtensilsCrossed className="w-3 h-3" style={{ color: accentHex }} />
                <span>{menuLabel}</span>
              </button>
              {showPromosLink && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('combos')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-100 whitespace-nowrap"
                >
                  <Tag className="w-3 h-3" style={{ color: accentHex }} />
                  <span>{promosLabel}</span>
                </button>
              )}
              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 whitespace-nowrap"
                >
                  <CalendarClock className="w-3 h-3 text-zinc-400" />
                  <span>{reservationsLabel}</span>
                </a>
              )}
              {showBenefitsLink && (
                <button
                  type="button"
                  onClick={onOpenBenefits}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 whitespace-nowrap"
                >
                  <Award className="w-3 h-3 text-zinc-400" />
                  <span>{benefitsLabel}</span>
                </button>
              )}
              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 whitespace-nowrap"
                >
                  <Package className="w-3 h-3 text-zinc-400" />
                  <span>{ordersLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    );
  }

  // =========================================================================
  // 0B. ATELIER BOTÁNICO (CREMA & OLIVA): Barra superior oliva + Logo centrado editorial
  // =========================================================================
  if (variant === 'atelier_botanico') {
    const oliveHex = config?.accentColor || accentColor || '#234B36';
    const terracottaHex = '#C85A32';
    const topStripBg = config?.subBarBgColor || oliveHex;
    const topStripText = config?.subBarTextColor || '#F8F5EE';
    const mainBg = config?.bgColor || 'rgba(248, 245, 238, 0.95)';
    const mainText = config?.textColor || '#1F241F';
    const menuLabel = config?.menuLabel?.trim() || 'Carta';
    const promosLabel = config?.promosLabel?.trim() || 'Selección';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Reservas';
    const benefitsLabel = config?.benefitsLabel?.trim() || 'Club';
    const ordersLabel = config?.ordersLabel?.trim() || 'Pedidos';
    const loginLabel = config?.loginLabel?.trim() || 'Cuenta';

    return (
      <header className="sticky top-0 z-30 w-full max-w-full overflow-x-clip erp-mobile-safe-top">
        {/* Top Olive Utility Strip */}
        {showSubBar && (
          <div
            style={{ backgroundColor: topStripBg, color: topStripText }}
            className="hidden sm:block px-4 sm:px-6 lg:px-8 py-1.5 text-[11px] font-medium"
          >
            <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3">
              {showLocation ? (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity max-w-[240px] min-w-0"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-[#E6B89C]" />
                  <span className="truncate">{shortLocation}</span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                </button>
              ) : (
                <span />
              )}

              <span className="hidden md:inline tracking-wide opacity-90">
                Ingredientes frescos de estación · Reservas y Delivery directo
              </span>

              {showPhone && phone ? (
                <a
                  href={`tel:${phone}`}
                  className="inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity whitespace-nowrap"
                >
                  <Phone className="w-3 h-3 text-[#E6B89C]" />
                  <span>{phone}</span>
                </a>
              ) : (
                <span />
              )}
            </div>
          </div>
        )}

        {/* Main Warm-Ivory Editorial Bar with Centered Brand */}
        <div
          style={{ backgroundColor: mainBg, color: mainText }}
          className="backdrop-blur-md border-b border-[#DDD5C7] px-3 sm:px-6 lg:px-8 py-2.5"
        >
          <div className="max-w-[1600px] mx-auto w-full grid grid-cols-3 items-center gap-2">
            {/* Left Zone: Editorial Nav (Desktop) / Location & Search (Mobile) */}
            <div className="flex items-center gap-1 min-w-0">
              <nav
                aria-label="Navegación principal"
                className="hidden lg:flex items-center gap-1 text-xs font-bold"
              >
                <button
                  type="button"
                  onClick={onGoHome}
                  className="px-2.5 py-1.5 rounded-full text-[#1F241F] hover:bg-[#234B36]/10 transition-colors whitespace-nowrap"
                >
                  {menuLabel}
                </button>
                {showPromosLink && (
                  <button
                    type="button"
                    onClick={() => onSelectCategory('combos')}
                    className="px-2.5 py-1.5 rounded-full text-[#1F241F] hover:bg-[#234B36]/10 transition-colors whitespace-nowrap"
                  >
                    {promosLabel}
                  </button>
                )}
                {showReservationsLink && (
                  <a
                    href="/reservas"
                    className="px-2.5 py-1.5 rounded-full text-[#1F241F] hover:bg-[#234B36]/10 transition-colors whitespace-nowrap"
                  >
                    {reservationsLabel}
                  </a>
                )}
                {showBenefitsLink && (
                  <button
                    type="button"
                    onClick={onOpenBenefits}
                    className="px-2.5 py-1.5 rounded-full text-[#1F241F] hover:bg-[#234B36]/10 transition-colors whitespace-nowrap"
                  >
                    {benefitsLabel}
                  </button>
                )}
              </nav>

              <div className="flex lg:hidden items-center gap-1.5">
                {showLocation && (
                  <button
                    type="button"
                    onClick={onOpenLocation}
                    aria-label="Cambiar ubicación"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#EFE9DC] border border-[#DDD5C7] text-[#234B36]"
                  >
                    <MapPin className="w-4 h-4" />
                  </button>
                )}
                {showSearch && (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    aria-label="Buscar en la carta"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#EFE9DC] border border-[#DDD5C7] text-[#1F241F]"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Center Zone: Centered Brand Logo / Editorial Emblem */}
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-2 focus:outline-none active:scale-95 transition-transform"
              >
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={brandName}
                    className="h-8 sm:h-10 w-auto max-w-[130px] sm:max-w-[180px] object-contain"
                  />
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <span
                      style={{ backgroundColor: oliveHex }}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#F8F5EE] shrink-0"
                    >
                      <Leaf className="w-4 h-4" />
                    </span>
                    <div className="text-left leading-none">
                      <span
                        style={{ color: terracottaHex }}
                        className="block text-[9px] font-black uppercase tracking-[0.2em]"
                      >
                        ATELIER
                      </span>
                      <span className="block font-black text-sm sm:text-base tracking-tight text-[#1F241F] uppercase truncate max-w-[120px] sm:max-w-none">
                        {brandName}
                      </span>
                    </div>
                  </div>
                )}
              </button>
            </div>

            {/* Right Zone: Search, Orders, Account, Builder, Olive/Terracotta Cart */}
            <div className="flex items-center justify-end gap-1.5 sm:gap-2">
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label="Buscar en la carta"
                  className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#EFE9DC] hover:bg-[#E5DEC9] border border-[#DDD5C7] text-[#1F241F] transition-colors"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  title={ordersLabel}
                  className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#EFE9DC] hover:bg-[#E5DEC9] border border-[#DDD5C7] text-[#1F241F] transition-colors"
                >
                  <Package className="w-4 h-4" />
                </button>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-[#EFE9DC] hover:bg-[#E5DEC9] border border-[#DDD5C7] text-xs font-bold text-[#1F241F] transition-colors whitespace-nowrap"
                >
                  <User className="w-4 h-4 text-[#234B36] shrink-0" />
                  <span className="hidden xl:inline max-w-[90px] truncate">
                    {customerName ? customerName.split(' ')[0] : loginLabel}
                  </span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  title="Personalizar Tienda"
                  className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#EFE9DC] hover:bg-[#E5DEC9] border border-[#DDD5C7] text-[#234B36] transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  style={{ backgroundColor: oliveHex, color: '#F8F5EE' }}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-black shadow-sm hover:opacity-95 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">S/ {cartTotal.toFixed(2)}</span>
                  <span
                    style={{ backgroundColor: terracottaHex }}
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-white text-[11px] font-black"
                  >
                    {cartUnits}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Quick Navigation Strip */}
        <div className="lg:hidden bg-[#EFE9DC] border-b border-[#DDD5C7] px-3 sm:px-6 py-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 text-[11px] font-bold text-[#1F241F] w-max">
            <button
              type="button"
              onClick={onGoHome}
              className="px-3 py-1 rounded-full bg-white border border-[#DDD5C7] whitespace-nowrap"
            >
              {menuLabel}
            </button>
            {showPromosLink && (
              <button
                type="button"
                onClick={() => onSelectCategory('combos')}
                className="px-3 py-1 rounded-full bg-white border border-[#DDD5C7] whitespace-nowrap"
              >
                {promosLabel}
              </button>
            )}
            {showReservationsLink && (
              <a
                href="/reservas"
                className="px-3 py-1 rounded-full bg-white border border-[#DDD5C7] whitespace-nowrap"
              >
                {reservationsLabel}
              </a>
            )}
            {showBenefitsLink && (
              <button
                type="button"
                onClick={onOpenBenefits}
                className="px-3 py-1 rounded-full bg-white border border-[#DDD5C7] whitespace-nowrap"
              >
                {benefitsLabel}
              </button>
            )}
            {showOrdersLink && (
              <button
                type="button"
                onClick={onOpenOrders}
                className="px-3 py-1 rounded-full bg-white border border-[#DDD5C7] whitespace-nowrap"
              >
                {ordersLabel}
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // 0C. COSTA AZUL (COBALTO & CORAL): Línea oceánica superior + App bar blanca + Carrito coral
  // =========================================================================
  if (variant === 'costa_azul') {
    const cobaltHex = config?.accentColor || accentColor || '#0F4C81';
    const coralHex = '#FF6B57';
    const mainBg = config?.bgColor || 'rgba(255, 255, 255, 0.96)';
    const mainText = config?.textColor || '#0A2540';
    const menuLabel = config?.menuLabel?.trim() || 'Carta';
    const promosLabel = config?.promosLabel?.trim() || 'Flash';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Reservas';
    const benefitsLabel = config?.benefitsLabel?.trim() || 'Beneficios';
    const ordersLabel = config?.ordersLabel?.trim() || 'Pedidos';
    const loginLabel = config?.loginLabel?.trim() || 'Ingresar';

    return (
      <header className="sticky top-0 z-30 w-full max-w-full overflow-x-clip erp-mobile-safe-top">
        {/* Vibrant Cobalt-to-Ocean Top Accent Line */}
        <div
          aria-hidden="true"
          className="h-1 w-full"
          style={{
            background: `linear-gradient(90deg, ${cobaltHex} 0%, #0284C7 65%, ${coralHex} 100%)`,
          }}
        />

        {/* Crisp White Coastal App Bar */}
        <div
          style={{ backgroundColor: mainBg, color: mainText }}
          className="backdrop-blur-md border-b border-sky-100 px-3 sm:px-6 lg:px-8 py-2.5 shadow-[0_2px_16px_-8px_rgba(15,76,129,0.16)]"
        >
          <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2.5 sm:gap-4">
            {/* Left: Brand + Coastal Location Pill */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={onGoHome}
                className="flex items-center gap-2 shrink-0 focus:outline-none active:scale-95 transition-transform"
              >
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={brandName}
                    className="h-8 sm:h-9 w-auto max-w-[120px] sm:max-w-[165px] object-contain"
                  />
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <span
                      style={{ backgroundColor: cobaltHex }}
                      className="w-8 h-8 rounded-xl inline-flex items-center justify-center text-white shrink-0 shadow-xs"
                    >
                      <Waves className="w-4 h-4" />
                    </span>
                    <div className="text-left leading-none">
                      <span
                        style={{ color: coralHex }}
                        className="block text-[9px] font-black uppercase tracking-[0.18em]"
                      >
                        EXPRESS
                      </span>
                      <span className="block font-black text-sm sm:text-base tracking-tight text-[#0A2540] uppercase truncate max-w-[115px] sm:max-w-none">
                        {brandName}
                      </span>
                    </div>
                  </div>
                )}
              </button>

              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#EAF3FA] hover:bg-[#DCEBFA] border border-sky-200/80 text-xs text-[#0A2540] transition-colors max-w-[210px] min-w-0"
                  title={shortLocation}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: cobaltHex }} />
                  <span className="truncate font-bold">{shortLocation}</span>
                  <ChevronDown className="w-3 h-3 shrink-0 text-sky-600" />
                </button>
              )}
            </div>

            {/* Center: App-Style Pill Navigation */}
            <nav
              aria-label="Navegación principal"
              className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-[#F4F8FB] border border-sky-100 text-xs font-bold"
            >
              <button
                type="button"
                onClick={onGoHome}
                className="px-3 py-1.5 rounded-full text-[#0A2540] hover:bg-white hover:shadow-2xs transition-all whitespace-nowrap"
              >
                {menuLabel}
              </button>
              {showPromosLink && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('combos')}
                  style={{ color: coralHex }}
                  className="px-3 py-1.5 rounded-full hover:bg-white hover:shadow-2xs transition-all whitespace-nowrap font-black"
                >
                  {promosLabel}
                </button>
              )}
              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="px-3 py-1.5 rounded-full text-[#0A2540] hover:bg-white hover:shadow-2xs transition-all whitespace-nowrap"
                >
                  {reservationsLabel}
                </a>
              )}
              {showBenefitsLink && (
                <button
                  type="button"
                  onClick={onOpenBenefits}
                  className="px-3 py-1.5 rounded-full text-[#0A2540] hover:bg-white hover:shadow-2xs transition-all whitespace-nowrap"
                >
                  {benefitsLabel}
                </button>
              )}
              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="px-3 py-1.5 rounded-full text-[#0A2540] hover:bg-white hover:shadow-2xs transition-all whitespace-nowrap"
                >
                  {ordersLabel}
                </button>
              )}
            </nav>

            {/* Right: Search, Account, Builder, Vibrant Coral Cart */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label="Buscar en la carta"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-[#F4F8FB] hover:bg-[#EAF3FA] border border-sky-100 text-[#0A2540] text-xs font-bold transition-colors"
                >
                  <Search className="w-4 h-4" style={{ color: cobaltHex }} />
                  <span className="hidden xl:inline text-slate-500 max-w-[120px] truncate font-medium">
                    {searchPlaceholder}
                  </span>
                </button>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-[#F4F8FB] hover:bg-[#EAF3FA] border border-sky-100 text-xs font-bold text-[#0A2540] transition-colors whitespace-nowrap"
                >
                  <User className="w-4 h-4 shrink-0" style={{ color: cobaltHex }} />
                  <span className="hidden md:inline max-w-[90px] truncate">
                    {customerName ? customerName.split(' ')[0] : loginLabel}
                  </span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  title="Personalizar Tienda"
                  className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F4F8FB] hover:bg-[#EAF3FA] border border-sky-100 text-[#0F4C81] transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  style={{ backgroundColor: coralHex }}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-white text-xs font-black shadow-md shadow-[#FF6B57]/25 hover:opacity-95 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">S/ {cartTotal.toFixed(2)}</span>
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#0A2540] text-white text-[11px] font-black">
                    {cartUnits}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Coastal Sub-Bar */}
        {showSubBar && (
          <div className="lg:hidden bg-[#EAF3FA] border-b border-sky-200/70 px-3 sm:px-6 py-2 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#0A2540] w-max">
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-sky-200 text-[#0F4C81] whitespace-nowrap"
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="max-w-[115px] truncate">{shortLocation}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoHome}
                className="px-3 py-1 rounded-full bg-white border border-sky-200/80 whitespace-nowrap"
              >
                {menuLabel}
              </button>
              {showPromosLink && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('combos')}
                  style={{ color: coralHex }}
                  className="px-3 py-1 rounded-full bg-white border border-sky-200/80 font-black whitespace-nowrap"
                >
                  {promosLabel}
                </button>
              )}
              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="px-3 py-1 rounded-full bg-white border border-sky-200/80 whitespace-nowrap"
                >
                  {reservationsLabel}
                </a>
              )}
              {showBenefitsLink && (
                <button
                  type="button"
                  onClick={onOpenBenefits}
                  className="px-3 py-1 rounded-full bg-white border border-sky-200/80 whitespace-nowrap"
                >
                  {benefitsLabel}
                </button>
              )}
              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="px-3 py-1 rounded-full bg-white border border-sky-200/80 whitespace-nowrap"
                >
                  {ordersLabel}
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    );
  }

  // =========================================================================
  // 0D. COLMENA DORADA (MIEL & CERA): Cinta café cera + Emblema hexagonal + Carrito cera/oro
  // =========================================================================
  if (variant === 'colmena_dorada') {
    const honeyHex = config?.accentColor || accentColor || '#C97A16';
    const pollenGold = '#E7A834';
    const waxBrown = config?.subBarBgColor || '#2C1D0E';
    const waxText = config?.subBarTextColor || '#FBF7EE';
    const mainBg = config?.bgColor || 'rgba(251, 247, 238, 0.96)';
    const mainText = config?.textColor || '#2C1D0E';
    const menuLabel = config?.menuLabel?.trim() || 'Cosecha';
    const promosLabel = config?.promosLabel?.trim() || 'Packs';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Visitas';
    const benefitsLabel = config?.benefitsLabel?.trim() || 'Club';
    const ordersLabel = config?.ordersLabel?.trim() || 'Pedidos';
    const loginLabel = config?.loginLabel?.trim() || 'Cuenta';

    return (
      <header className="sticky top-0 z-30 w-full max-w-full overflow-x-clip erp-mobile-safe-top">
        {/* Top Beeswax Purity Ribbon */}
        {showSubBar && (
          <div
            style={{ backgroundColor: waxBrown, color: waxText }}
            className="hidden sm:block px-4 sm:px-6 lg:px-8 py-1.5 text-[11px] font-medium"
          >
            <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3">
              {showLocation ? (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity max-w-[240px] min-w-0"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: pollenGold }} />
                  <span className="truncate">{shortLocation}</span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                </button>
              ) : (
                <span />
              )}

              <span className="hidden md:inline-flex items-center gap-1.5 tracking-wide opacity-95">
                <Droplets className="w-3.5 h-3.5" style={{ color: pollenGold }} />
                <span>Miel 100% pura de apiario · Sin azúcar añadida · Envíos seguros</span>
              </span>

              {showPhone && phone ? (
                <a
                  href={`tel:${phone}`}
                  className="inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity whitespace-nowrap"
                >
                  <Phone className="w-3 h-3" style={{ color: pollenGold }} />
                  <span>{phone}</span>
                </a>
              ) : (
                <span />
              )}
            </div>
          </div>
        )}

        {/* Main Honey-Parchment Apothecary Bar */}
        <div
          style={{ backgroundColor: mainBg, color: mainText }}
          className="backdrop-blur-md border-b border-[#E8D8BA] px-3 sm:px-6 lg:px-8 py-2.5"
        >
          <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2.5 sm:gap-4">
            {/* Left: Hexagonal Apiary Brand */}
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2.5 shrink-0 focus:outline-none active:scale-95 transition-transform"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-8 sm:h-9 w-auto max-w-[125px] sm:max-w-[170px] object-contain"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: honeyHex }}
                    className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#FBF7EE] shrink-0 shadow-xs"
                  >
                    <Hexagon className="w-5 h-5" />
                  </span>
                  <div className="text-left leading-none">
                    <span
                      style={{ color: honeyHex }}
                      className="block text-[9px] font-black uppercase tracking-[0.2em]"
                    >
                      APIARIO ARTESANAL
                    </span>
                    <span className="block font-black text-sm sm:text-base tracking-tight text-[#2C1D0E] uppercase truncate max-w-[120px] sm:max-w-none mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}
            </button>

            {/* Center: Honey Search Trigger + Inline Nav */}
            <div className="hidden lg:flex items-center gap-3 flex-1 justify-center max-w-2xl">
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  className="flex-1 max-w-xs flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#F5EBDA] hover:bg-[#EFE0C5] border border-[#E8D8BA] text-xs text-[#6B5439] transition-colors text-left"
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: honeyHex }} />
                  <span className="truncate">
                    {config?.searchPlaceholder?.trim() || 'Buscar miel, polen, propóleo...'}
                  </span>
                </button>
              )}

              <nav aria-label="Navegación principal" className="flex items-center gap-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={onGoHome}
                  className="px-2.5 py-1.5 rounded-full text-[#2C1D0E] hover:bg-[#F5EBDA] transition-colors whitespace-nowrap"
                >
                  {menuLabel}
                </button>
                {showPromosLink && (
                  <button
                    type="button"
                    onClick={() => onSelectCategory('combos')}
                    style={{ color: honeyHex }}
                    className="px-2.5 py-1.5 rounded-full hover:bg-[#F5EBDA] transition-colors whitespace-nowrap font-black"
                  >
                    {promosLabel}
                  </button>
                )}
                {showReservationsLink && (
                  <a
                    href="/reservas"
                    className="px-2.5 py-1.5 rounded-full text-[#2C1D0E] hover:bg-[#F5EBDA] transition-colors whitespace-nowrap"
                  >
                    {reservationsLabel}
                  </a>
                )}
                {showBenefitsLink && (
                  <button
                    type="button"
                    onClick={onOpenBenefits}
                    className="px-2.5 py-1.5 rounded-full text-[#2C1D0E] hover:bg-[#F5EBDA] transition-colors whitespace-nowrap"
                  >
                    {benefitsLabel}
                  </button>
                )}
              </nav>
            </div>

            {/* Right: Mobile Search, Orders, Account, Builder, Wax-Brown/Gold Cart */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label="Buscar productos de miel"
                  className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F5EBDA] border border-[#E8D8BA] text-[#2C1D0E]"
                >
                  <Search className="w-4 h-4" style={{ color: honeyHex }} />
                </button>
              )}

              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  title={ordersLabel}
                  className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F5EBDA] hover:bg-[#EFE0C5] border border-[#E8D8BA] text-[#2C1D0E] transition-colors"
                >
                  <Package className="w-4 h-4" />
                </button>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-[#F5EBDA] hover:bg-[#EFE0C5] border border-[#E8D8BA] text-xs font-bold text-[#2C1D0E] transition-colors whitespace-nowrap"
                >
                  <User className="w-4 h-4 shrink-0" style={{ color: honeyHex }} />
                  <span className="hidden xl:inline max-w-[90px] truncate">
                    {customerName ? customerName.split(' ')[0] : loginLabel}
                  </span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  title="Personalizar Tienda"
                  className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F5EBDA] hover:bg-[#EFE0C5] border border-[#E8D8BA] text-[#2C1D0E] transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  style={{ backgroundColor: waxBrown, color: '#FBF7EE' }}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-black shadow-sm hover:opacity-95 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" style={{ color: pollenGold }} />
                  <span className="hidden sm:inline">S/ {cartTotal.toFixed(2)}</span>
                  <span
                    style={{ backgroundColor: pollenGold, color: '#2C1D0E' }}
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-black"
                  >
                    {cartUnits}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Honey-Cream Sub-Bar */}
        <div className="lg:hidden bg-[#F5EBDA] border-b border-[#E8D8BA] px-3 sm:px-6 py-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 text-[11px] font-bold text-[#2C1D0E] w-max">
            {showLocation && (
              <button
                type="button"
                onClick={onOpenLocation}
                className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#E8D8BA] whitespace-nowrap"
              >
                <MapPin className="w-3 h-3 shrink-0" style={{ color: honeyHex }} />
                <span className="max-w-[115px] truncate">{shortLocation}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoHome}
              className="px-3 py-1 rounded-full bg-white border border-[#E8D8BA] whitespace-nowrap"
            >
              {menuLabel}
            </button>
            {showPromosLink && (
              <button
                type="button"
                onClick={() => onSelectCategory('combos')}
                style={{ color: honeyHex }}
                className="px-3 py-1 rounded-full bg-white border border-[#E8D8BA] font-black whitespace-nowrap"
              >
                {promosLabel}
              </button>
            )}
            {showReservationsLink && (
              <a
                href="/reservas"
                className="px-3 py-1 rounded-full bg-white border border-[#E8D8BA] whitespace-nowrap"
              >
                {reservationsLabel}
              </a>
            )}
            {showBenefitsLink && (
              <button
                type="button"
                onClick={onOpenBenefits}
                className="px-3 py-1 rounded-full bg-white border border-[#E8D8BA] whitespace-nowrap"
              >
                {benefitsLabel}
              </button>
            )}
            {showOrdersLink && (
              <button
                type="button"
                onClick={onOpenOrders}
                className="px-3 py-1 rounded-full bg-white border border-[#E8D8BA] whitespace-nowrap"
              >
                {ordersLabel}
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // 0E. TOSTADURÍA NOIR (ESPRESSO & COBRE): Industrial-editorial + Carrito crema latte
  // =========================================================================
  if (variant === 'tostaduria_noir') {
    const copperHex = config?.accentColor || accentColor || '#C47A44';
    const latteHex = '#E6D5C3';
    const espressoBg = config?.bgColor || 'rgba(18, 14, 12, 0.96)';
    const espressoText = config?.textColor || '#E6D5C3';
    const subBg = config?.subBarBgColor || '#1B1512';
    const menuLabel = config?.menuLabel?.trim() || 'Orígenes';
    const promosLabel = config?.promosLabel?.trim() || 'Micro-lotes';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Catas';
    const benefitsLabel = config?.benefitsLabel?.trim() || 'Club';
    const ordersLabel = config?.ordersLabel?.trim() || 'Pedidos';
    const loginLabel = config?.loginLabel?.trim() || 'Cuenta';

    return (
      <header
        style={{ colorScheme: 'dark' }}
        className="sticky top-0 z-30 w-full max-w-full overflow-x-clip erp-mobile-safe-top"
      >
        {/* Main Espresso Roastery Bar */}
        <div
          style={{ backgroundColor: espressoBg, color: espressoText }}
          className="backdrop-blur-xl border-b border-[#C47A44]/25 px-3 sm:px-6 lg:px-8 py-2.5"
        >
          <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2.5 sm:gap-4">
            {/* Left: Roastery Emblem + Brand */}
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2.5 shrink-0 focus:outline-none active:scale-95 transition-transform"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-8 sm:h-9 w-auto max-w-[125px] sm:max-w-[170px] object-contain"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    style={{ borderColor: `${copperHex}80`, color: copperHex }}
                    className="w-9 h-9 rounded-full bg-[#1B1512] border inline-flex items-center justify-center shrink-0"
                  >
                    <Coffee className="w-4 h-4" />
                  </span>
                  <div className="text-left leading-none">
                    <span
                      style={{ color: copperHex }}
                      className="block font-mono text-[9px] font-bold uppercase tracking-[0.22em]"
                    >
                      ROASTERY · TUESTE
                    </span>
                    <span className="block font-black text-sm sm:text-base tracking-tight text-[#F5EDE4] uppercase truncate max-w-[120px] sm:max-w-none mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}
            </button>

            {/* Center: Editorial Uppercase Nav with Slashes */}
            <nav
              aria-label="Navegación principal"
              className="hidden lg:flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.14em]"
            >
              <button
                type="button"
                onClick={onGoHome}
                className="px-2.5 py-1.5 rounded-lg text-[#E6D5C3] hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap"
              >
                {menuLabel}
              </button>
              {showPromosLink && (
                <>
                  <span className="text-[#C47A44]/40">/</span>
                  <button
                    type="button"
                    onClick={() => onSelectCategory('combos')}
                    style={{ color: copperHex }}
                    className="px-2.5 py-1.5 rounded-lg hover:bg-white/[0.05] transition-colors whitespace-nowrap"
                  >
                    {promosLabel}
                  </button>
                </>
              )}
              {showReservationsLink && (
                <>
                  <span className="text-[#C47A44]/40">/</span>
                  <a
                    href="/reservas"
                    className="px-2.5 py-1.5 rounded-lg text-[#E6D5C3] hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap"
                  >
                    {reservationsLabel}
                  </a>
                </>
              )}
              {showBenefitsLink && (
                <>
                  <span className="text-[#C47A44]/40">/</span>
                  <button
                    type="button"
                    onClick={onOpenBenefits}
                    className="px-2.5 py-1.5 rounded-lg text-[#E6D5C3] hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap"
                  >
                    {benefitsLabel}
                  </button>
                </>
              )}
              {showOrdersLink && (
                <>
                  <span className="text-[#C47A44]/40">/</span>
                  <button
                    type="button"
                    onClick={onOpenOrders}
                    className="px-2.5 py-1.5 rounded-lg text-[#E6D5C3] hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap"
                  >
                    {ordersLabel}
                  </button>
                </>
              )}
            </nav>

            {/* Right: Location, Search, Account, Builder, Crema-Latte Cart */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  title={shortLocation}
                  className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-[#1B1512] hover:bg-[#261D19] border border-[#2E241E] text-[11px] font-bold text-[#E6D5C3] transition-colors max-w-[165px]"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: copperHex }} />
                  <span className="truncate">{shortLocation}</span>
                </button>
              )}

              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label="Buscar café"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#1B1512] hover:bg-[#261D19] border border-[#2E241E] text-[#E6D5C3] transition-colors"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-[#1B1512] hover:bg-[#261D19] border border-[#2E241E] text-xs font-bold text-[#E6D5C3] transition-colors whitespace-nowrap"
                >
                  <User className="w-4 h-4 shrink-0" style={{ color: copperHex }} />
                  <span className="hidden md:inline max-w-[88px] truncate">
                    {customerName ? customerName.split(' ')[0] : loginLabel}
                  </span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  title="Personalizar Tienda"
                  className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#1B1512] hover:bg-[#261D19] border border-[#2E241E] text-[#E6D5C3] transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  style={{ backgroundColor: latteHex, color: '#120E0C' }}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-full text-xs font-black shadow-md hover:opacity-95 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline font-mono">S/ {cartTotal.toFixed(2)}</span>
                  <span
                    style={{ backgroundColor: copperHex }}
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-white text-[11px] font-black"
                  >
                    {cartUnits}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Roast Sub-Bar */}
        {showSubBar && (
          <div
            style={{ backgroundColor: subBg }}
            className="lg:hidden border-b border-[#2E241E] px-3 sm:px-6 py-2 overflow-x-auto no-scrollbar"
          >
            <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#E6D5C3] w-max">
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#120E0C] border border-[#2E241E] whitespace-nowrap"
                >
                  <MapPin className="w-3 h-3 shrink-0" style={{ color: copperHex }} />
                  <span className="max-w-[110px] truncate">{shortLocation}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onGoHome}
                className="px-3 py-1 rounded-full bg-[#120E0C] border border-[#2E241E] whitespace-nowrap"
              >
                {menuLabel}
              </button>
              {showPromosLink && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('combos')}
                  style={{ color: copperHex }}
                  className="px-3 py-1 rounded-full bg-[#120E0C] border border-[#2E241E] whitespace-nowrap"
                >
                  {promosLabel}
                </button>
              )}
              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="px-3 py-1 rounded-full bg-[#120E0C] border border-[#2E241E] whitespace-nowrap"
                >
                  {reservationsLabel}
                </a>
              )}
              {showBenefitsLink && (
                <button
                  type="button"
                  onClick={onOpenBenefits}
                  className="px-3 py-1 rounded-full bg-[#120E0C] border border-[#2E241E] whitespace-nowrap"
                >
                  {benefitsLabel}
                </button>
              )}
              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="px-3 py-1 rounded-full bg-[#120E0C] border border-[#2E241E] whitespace-nowrap"
                >
                  {ordersLabel}
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    );
  }

  // =========================================================================
  // 1. HUT CRIMSON & FLAME GRILL: Buscador central blanco + barra superior sólida
  // =========================================================================
  if (variant === 'hut_crimson' || variant === 'flame_grill') {
    const isCrimson = variant === 'hut_crimson';
    const topBg = config?.bgColor || (isCrimson ? '#C8102E' : '#D62300');
    const topText = config?.textColor || '#ffffff';
    const subBg = config?.subBarBgColor || (isCrimson ? '#ffffff' : '#F5EBDC');
    const subText = config?.subBarTextColor || (isCrimson ? '#27272a' : '#502314');
    const subBorder = isCrimson ? '#e4e4e7' : '#e6d7c3';
    const menuLabel = config?.menuLabel?.trim() || 'Carta';
    const promosLabel = config?.promosLabel?.trim() || 'Promociones';
    const ordersLabel = config?.ordersLabel?.trim() || 'Mis Pedidos';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Reservas y Ventas Corporativas';
    const loginLabel = config?.loginLabel?.trim() || 'Identifícate';

    return (
      <header className="sticky top-0 z-30 shadow-sm w-full max-w-full overflow-x-clip">
        {/* Main Brand Bar */}
        <div style={{ backgroundColor: topBg, color: topText }} className="px-3 sm:px-6 lg:px-8 py-2.5">
          <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2 sm:gap-3">
            {/* Logo */}
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2 shrink-0 focus:outline-none"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-7 sm:h-9 w-auto max-w-[92px] sm:max-w-[140px] object-contain"
                />
              ) : (
                <span className="font-black text-sm sm:text-lg tracking-tight uppercase truncate max-w-[110px] sm:max-w-none">
                  {brandName}
                </span>
              )}
            </button>

            {/* Wide White Pill Search Bar */}
            {showSearch ? (
              <button
                type="button"
                onClick={onOpenSearch}
                className="flex-1 min-w-0 max-w-xl h-9 sm:h-10 px-3 sm:px-4 rounded-full bg-white text-zinc-500 hover:text-zinc-800 flex items-center gap-2 text-xs sm:text-sm font-medium shadow-xs transition-colors"
              >
                <Search className="w-4 h-4 shrink-0 text-zinc-400" />
                <span className="truncate">{searchPlaceholder}</span>
              </button>
            ) : (
              <div className="flex-1" />
            )}

            {/* Right Utility Controls */}
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/15 hover:bg-black/25 text-xs font-bold transition-colors max-w-[200px]"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{shortLocation}</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
                </button>
              )}

              {showPhone && phone && (
                <a
                  href={`tel:${phone.replace(/\s+/g, '')}`}
                  className="hidden xl:flex items-center gap-1.5 text-xs font-bold hover:opacity-90"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span className="leading-tight">
                    <span className="block text-[10px] font-normal opacity-80">Llámanos</span>
                    {phone}
                  </span>
                </a>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-black/15 text-xs font-bold transition-colors"
                >
                  <User className="w-4 h-4" />
                  <span className="max-w-[100px] truncate">{customerName || loginLabel}</span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  className="p-2 rounded-full bg-black/15 hover:bg-black/25 transition-colors"
                  title="Abrir Constructor Visual"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/20 hover:bg-black/30 text-xs font-black transition-colors whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>S/ {cartTotal.toFixed(2)}</span>
                  {cartUnits > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white text-zinc-950 text-[10px] font-black">
                      {cartUnits}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Secondary Navigation Strip */}
        {showSubBar && (
          <div
            style={{ backgroundColor: subBg, color: subText, borderColor: subBorder }}
            className="border-b px-3.5 sm:px-6 lg:px-8 py-2 text-xs font-bold"
          >
            <div className="max-w-[1600px] mx-auto w-full min-w-0 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
              <nav className="flex items-center gap-5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSelectCategory('todos')}
                  className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                >
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                  <span>{menuLabel}</span>
                </button>
                {showPromosLink && (
                  <button
                    type="button"
                    onClick={() => onSelectCategory('combos')}
                    className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>{promosLabel}</span>
                  </button>
                )}
                {showOrdersLink && (
                  <button
                    type="button"
                    onClick={onOpenOrders}
                    className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>{ordersLabel}</span>
                  </button>
                )}
              </nav>

              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="flex items-center gap-1.5 whitespace-nowrap hover:underline"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>{reservationsLabel}</span>
                </a>
              )}
            </div>
          </div>
        )}
      </header>
    );
  }

  // =========================================================================
  // 2. PAPA FRESH: Cabecera blanca con menú centrado + carrito lima + barra dual
  // =========================================================================
  if (variant === 'papa_fresh') {
    const freshPrimary = config?.accentColor || '#00643C';
    const freshTopBg = config?.bgColor || '#ffffff';
    const freshTopText = config?.textColor || '#18181b';
    const freshSubBg = config?.subBarBgColor || '#fafafa';
    const freshSubText = config?.subBarTextColor || '#3f3f46';
    const menuLabel = config?.menuLabel?.trim() || 'Menú';
    const promosLabel = config?.promosLabel?.trim() || 'Promos Exclusivas';
    const reservationsLabel = config?.reservationsLabel?.trim() || 'Reservas';
    const ordersLabel = config?.ordersLabel?.trim() || 'Sigue tu pedido';
    const benefitsLabel = config?.benefitsLabel?.trim() || 'Beneficios';
    const loginLabel = config?.loginLabel?.trim() || 'Iniciar sesión';

    return (
      <header className="sticky top-0 z-30 shadow-xs w-full max-w-full overflow-x-clip" style={{ backgroundColor: freshTopBg, color: freshTopText }}>
        {/* Top White Nav */}
        <div className="border-b border-zinc-200 px-3 sm:px-6 lg:px-8 py-2.5">
          <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2 shrink-0 focus:outline-none"
            >
              {logoUrl ? (
                <img src={logoUrl} alt={brandName} className="h-7 sm:h-9 w-auto max-w-[115px] sm:max-w-[150px] object-contain" />
              ) : (
                <span style={{ color: freshPrimary }} className="font-black text-sm sm:text-lg tracking-tight uppercase truncate max-w-[140px] sm:max-w-none">
                  {brandName}
                </span>
              )}
            </button>

            <nav className="hidden lg:flex items-center gap-6 text-xs font-extrabold uppercase tracking-wide">
              <button
                type="button"
                onClick={() => onSelectCategory('todos')}
                className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
              >
                <UtensilsCrossed className="w-3.5 h-3.5" style={{ color: freshPrimary }} />
                <span>{menuLabel}</span>
              </button>
              {showPromosLink && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('combos')}
                  className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                >
                  <Tag className="w-3.5 h-3.5" style={{ color: freshPrimary }} />
                  <span>{promosLabel}</span>
                </button>
              )}
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                >
                  <Store className="w-3.5 h-3.5" style={{ color: freshPrimary }} />
                  <span>Locales</span>
                </button>
              )}
              {showReservationsLink && (
                <a
                  href="/reservas"
                  className="flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                >
                  <CalendarClock className="w-3.5 h-3.5" style={{ color: freshPrimary }} />
                  <span>{reservationsLabel}</span>
                </a>
              )}
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  className="p-1.5 rounded-full hover:bg-black/5"
                  aria-label="Buscar"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}
            </nav>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {showSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  className="lg:hidden p-2 rounded-full bg-zinc-100 text-zinc-700"
                  aria-label="Buscar"
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              {showPhone && phone && (
                <a
                  href={`tel:${phone.replace(/\s+/g, '')}`}
                  className="hidden xl:flex items-center gap-1.5 text-xs font-bold"
                >
                  <span style={{ backgroundColor: `${freshPrimary}1a`, color: freshPrimary }} className="w-7 h-7 rounded-full flex items-center justify-center">
                    <Phone className="w-3.5 h-3.5" />
                  </span>
                  <span className="leading-tight">
                    <span className="block text-[10px] opacity-60">Llámanos</span>
                    {phone}
                  </span>
                </a>
              )}

              {showAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-black/5 text-xs font-bold"
                >
                  <User className="w-4 h-4" style={{ color: freshPrimary }} />
                  <span className="max-w-[90px] truncate">{customerName || loginLabel}</span>
                </button>
              )}

              {canEditBuilder && onToggleBuilder && (
                <button
                  type="button"
                  onClick={onToggleBuilder}
                  className="p-2 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-700"
                  title="Abrir Constructor Visual"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {showCartButton && (
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#B7E300] hover:bg-[#a6cf00] text-zinc-950 text-xs font-black shadow-xs transition-colors whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>S/ {cartTotal.toFixed(2)}</span>
                  {cartUnits > 0 && (
                    <span style={{ backgroundColor: freshPrimary }} className="px-1.5 py-0.5 rounded-full text-white text-[10px] font-black">
                      {cartUnits}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Utility Location & Store Bar */}
        {showSubBar && (
          <div style={{ backgroundColor: freshSubBg, color: freshSubText }} className="border-b border-zinc-200 px-3.5 sm:px-6 lg:px-8 py-1.5 text-[11px] font-bold">
            <div className="max-w-[1600px] mx-auto w-full min-w-0 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
              {showLocation ? (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  className="flex items-center gap-1.5 whitespace-nowrap hover:opacity-80"
                >
                  <MapPin className="w-3.5 h-3.5" style={{ color: freshPrimary }} />
                  <span>¿Dónde estás?</span>
                  <span className="underline">{shortLocation}</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-4 whitespace-nowrap">
                {showBenefitsLink && (
                  <button
                    type="button"
                    onClick={onOpenBenefits}
                    className="hidden sm:flex items-center gap-1 hover:opacity-80"
                  >
                    <Heart className="w-3.5 h-3.5 opacity-60" />
                    <span>{benefitsLabel}</span>
                  </button>
                )}
                {showOrdersLink && (
                  <button
                    type="button"
                    onClick={onOpenOrders}
                    className="flex items-center gap-1 hover:opacity-80"
                  >
                    <Package className="w-3.5 h-3.5 opacity-60" />
                    <span>{ordersLabel}</span>
                  </button>
                )}
                {showLocation && (
                  <button
                    type="button"
                    onClick={onOpenLocation}
                    style={{ backgroundColor: freshPrimary }}
                    className="px-2.5 py-1 rounded-full text-white text-[10px] font-extrabold flex items-center gap-1"
                  >
                    <Store className="w-3 h-3" />
                    <span>Elige tu local</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>
    );
  }

  // =========================================================================
  // 3. ELECTRIC BLUE: Navbar azul profundo + carrito amarillo + píldora amarilla de dirección
  // =========================================================================
  const electricBg = config?.bgColor || '#1C1B9E';
  const electricText = config?.textColor || '#ffffff';
  const electricAccent = config?.accentColor || '#FFC700';
  const electricSubBg = config?.subBarBgColor || '#ffffff';
  const electricSubText = config?.subBarTextColor || '#3f3f46';
  const menuLabel = config?.menuLabel?.trim() || 'Menú';
  const promosLabel = config?.promosLabel?.trim() || 'Promos Exclusivas';
  const benefitsLabel = config?.benefitsLabel?.trim() || 'Programa Lealtad';
  const reservationsLabel = config?.reservationsLabel?.trim() || 'Reservas';
  const ordersLabel = config?.ordersLabel?.trim() || 'Sigue tu pedido';
  const loginLabel = config?.loginLabel?.trim() || 'Iniciar sesión';

  return (
    <header className="sticky top-0 z-30 shadow-sm w-full max-w-full overflow-x-clip">
      <div style={{ backgroundColor: electricBg, color: electricText }} className="px-3 sm:px-6 lg:px-8 py-2.5">
        <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2 shrink-0 focus:outline-none"
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={brandName}
                className="h-7 sm:h-9 w-auto max-w-[110px] sm:max-w-[140px] object-contain"
              />
            ) : (
              <span style={{ color: electricAccent }} className="font-black text-sm sm:text-lg tracking-tight uppercase truncate max-w-[140px] sm:max-w-none">
                {brandName}
              </span>
            )}
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-black uppercase tracking-wide">
            <button
              type="button"
              onClick={() => onSelectCategory('todos')}
              className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" style={{ color: electricAccent }} />
              <span>{menuLabel}</span>
            </button>
            {showPromosLink && (
              <button
                type="button"
                onClick={() => onSelectCategory('combos')}
                className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
              >
                <Tag className="w-3.5 h-3.5" style={{ color: electricAccent }} />
                <span>{promosLabel}</span>
              </button>
            )}
            {showBenefitsLink && (
              <button
                type="button"
                onClick={onOpenBenefits}
                className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
              >
                <Award className="w-3.5 h-3.5" style={{ color: electricAccent }} />
                <span>{benefitsLabel}</span>
              </button>
            )}
            {showReservationsLink && (
              <a
                href="/reservas"
                className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
              >
                <CalendarClock className="w-3.5 h-3.5" style={{ color: electricAccent }} />
                <span>{reservationsLabel}</span>
              </a>
            )}
            {showSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="p-1.5 rounded-full hover:bg-white/10"
                aria-label="Buscar"
              >
                <Search className="w-4 h-4" />
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {showSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="lg:hidden p-2 rounded-full bg-white/10 text-white"
                aria-label="Buscar"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            {showAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-white/10 text-xs font-bold"
              >
                <User className="w-4 h-4" style={{ color: electricAccent }} />
                <span className="max-w-[90px] truncate">{customerName || loginLabel}</span>
              </button>
            )}

            {canEditBuilder && onToggleBuilder && (
              <button
                type="button"
                onClick={onToggleBuilder}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20"
                title="Abrir Constructor Visual"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}

            {showCartButton && (
              <button
                type="button"
                onClick={onOpenCart}
                style={{ backgroundColor: electricAccent, color: electricBg }}
                className="flex items-center gap-2 px-4 py-2 rounded-full hover:opacity-90 text-xs font-black shadow-xs transition-opacity whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>S/ {cartTotal.toFixed(2)}</span>
                {cartUnits > 0 && (
                  <span style={{ backgroundColor: electricBg, color: '#ffffff' }} className="px-1.5 py-0.5 rounded-full text-[10px] font-black">
                    {cartUnits}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* White Utility Bar with Yellow Location Pill */}
      {showSubBar && (
        <div style={{ backgroundColor: electricSubBg, color: electricSubText }} className="border-b border-zinc-200 px-3.5 sm:px-6 lg:px-8 py-1.5 text-[11px] font-bold">
          <div className="max-w-[1600px] mx-auto w-full min-w-0 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
            {showLocation ? (
              <button
                type="button"
                onClick={onOpenLocation}
                style={{ backgroundColor: electricAccent, color: electricBg }}
                className="px-3 py-1 rounded-full font-black flex items-center gap-1.5 whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>¿Dónde estás? {shortLocation}</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-4 whitespace-nowrap">
              {showOrdersLink && (
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="flex items-center gap-1 hover:opacity-80"
                >
                  <Package className="w-3.5 h-3.5" style={{ color: electricBg }} />
                  <span>{ordersLabel}</span>
                </button>
              )}
              {showLocation && (
                <button
                  type="button"
                  onClick={onOpenLocation}
                  style={{ borderColor: electricBg, color: electricBg }}
                  className="px-3 py-1 rounded-full border hover:opacity-80 transition-opacity flex items-center gap-1 text-[10px] font-black"
                >
                  <Store className="w-3 h-3" />
                  <span>Elige tu local</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
