import React, { useState } from 'react';
import {
  Phone,
  BookOpen,
  CalendarClock,
  Copy,
  Check,
  CreditCard,
  Share2,
  Mail,
  Send,
  ShieldCheck,
  Store,
  Flame,
  MapPin,
  ChevronRight,
  Leaf,
  Waves,
  Hexagon,
  Coffee,
} from 'lucide-react';
import {
  StoreFooterConfig,
  StoreFooterVariant,
  getOptimalContrastHex,
} from '../../types/storeBuilder';

export interface StorefrontThemeFooterProps {
  variant: Exclude<StoreFooterVariant, 'default'>;
  config?: StoreFooterConfig;
  accentColor?: string;
  brandName: string;
  logoUrl?: string;
  phone?: string;
  email?: string;
  address?: string;
  ruc?: string;
  reservationsUrl: string;
  footerPages?: Array<{ id: string; slug: string; title: string; navLabel?: string }>;
  onOpenTerms: () => void;
  onOpenReturns: () => void;
  onOpenOrders: () => void;
  onOpenJobs: () => void;
  onOpenClaim: () => void;
  onSubscribeNewsletter: (name: string, email: string) => void;
  onCopyReserveUrl: () => void;
}

export const StorefrontThemeFooter: React.FC<StorefrontThemeFooterProps> = ({
  variant,
  config,
  accentColor,
  brandName,
  logoUrl,
  phone,
  email,
  address,
  ruc,
  reservationsUrl,
  footerPages = [],
  onOpenTerms,
  onOpenReturns,
  onOpenOrders,
  onOpenJobs,
  onOpenClaim,
  onSubscribeNewsletter,
  onCopyReserveUrl,
}) => {
  const [subName, setSubName] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [copied, setCopied] = useState(false);

  const showRibbon = config?.showRibbon !== false;
  const showReservationsCta = config?.showReservationsCta !== false;
  const showNewsletter = config?.showNewsletter !== false;
  const showComplaintsBook = config?.showComplaintsBook !== false;
  const showPaymentBadges = config?.showPaymentBadges !== false;
  const showShareReservations = config?.showShareReservations !== false;

  const ribbonText = config?.ribbonText?.trim() || 'Síguenos en nuestras redes sociales';
  const brandDescription =
    config?.brandDescription?.trim() ||
    'Calidad artesanal en cada pedido. Delivery rápido, recojo en local y reservas online.';
  const newsletterTitle = config?.newsletterTitle?.trim() || 'Recibe nuestras ofertas y novedades';
  const newsletterDescription =
    config?.newsletterDescription?.trim() ||
    'Suscríbete para recibir promociones exclusivas y lanzamientos.';
  const newsletterButtonLabel = config?.newsletterButtonLabel?.trim() || 'Suscribirme';
  const customCopyright = config?.copyrightText?.trim();

  const handleCopy = () => {
    onCopyReserveUrl();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNewsletter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subEmail.trim()) return;
    onSubscribeNewsletter(subName.trim(), subEmail.trim());
    setSubName('');
    setSubEmail('');
  };

  // =========================================================================
  // 0. BRASAS NOCTURNAS (DARK): Estética gourmet carbón oscuro + acento ámbar fuego
  // =========================================================================
  if (variant === 'brasas_nocturnas') {
    const accentHex = config?.accentColor || accentColor || '#f59e0b';
    const accentTextHex = getOptimalContrastHex(accentHex);
    const ribbonBg = config?.ribbonBgColor || '#121319';
    const ribbonTextHex = config?.ribbonTextColor || '#f4f4f5';
    const bodyBg = config?.bgColor || '#09090d';
    const bodyTextHex = config?.textColor || '#e4e4e7';
    const emberRibbonText =
      config?.ribbonText?.trim() || 'Horno de leña artesanal · Masa madre fermentada 48h';
    const emberBrandDesc =
      config?.brandDescription?.trim() ||
      'Pizzas artesanales de masa madre, borde relleno e ingredientes selectos recién salidos del horno a tu mesa.';

    return (
      <footer
        style={{ colorScheme: 'dark', backgroundColor: bodyBg, color: bodyTextHex }}
        className="mt-14 w-full border-t border-white/[0.08] relative overflow-hidden"
      >
        {/* Subtle ember ambient glow along top edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${accentHex}88 50%, transparent 100%)`,
          }}
        />

        {/* Top Ember Ribbon */}
        {showRibbon && (
          <div
            style={{ backgroundColor: ribbonBg, color: ribbonTextHex }}
            className="border-b border-white/[0.07] py-3.5 px-4 sm:px-6 lg:px-8"
          >
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
                  style={{ backgroundColor: `${accentHex}1f`, color: accentHex }}
                >
                  <Flame className="w-4 h-4" />
                </span>
                <span className="font-bold tracking-tight text-zinc-100">{emberRibbonText}</span>
              </div>

              {showReservationsCta && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/reservas"
                    style={{ backgroundColor: accentHex, color: accentTextHex }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-black hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Reservar Mesa / Pedido</span>
                  </a>
                  {showShareReservations && (
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" style={{ color: accentHex }} /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Enlace copiado' : 'Compartir /reservas'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Main 4-Column Dark Gourmet Body */}
        <div className="px-4 sm:px-6 lg:px-8 pt-10 pb-8">
          <div className="max-w-[1600px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            {/* Col 1: Marca & Contacto */}
            <div className="space-y-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-9 w-auto max-w-[175px] object-contain"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-white/10"
                    style={{ backgroundColor: `${accentHex}22`, color: accentHex }}
                  >
                    <Flame className="w-5 h-5" />
                  </span>
                  <div className="leading-none">
                    <span
                      className="block text-[9px] font-black uppercase tracking-[0.2em]"
                      style={{ color: accentHex }}
                    >
                      HORNO ARTESANAL
                    </span>
                    <span className="block text-base font-black tracking-tight text-white uppercase mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}

              <p className="text-[12px] text-zinc-400 leading-relaxed">{emberBrandDesc}</p>

              <ul className="space-y-2 text-[12px] text-zinc-300">
                {address && (
                  <li className="flex items-start gap-2.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: accentHex }} />
                    <span className="text-zinc-400 leading-snug">{address}</span>
                  </li>
                )}
                {phone && (
                  <li className="flex items-center gap-2.5">
                    <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: accentHex }} />
                    <a href={`tel:${phone}`} className="font-semibold text-zinc-200 hover:text-white transition-colors">
                      {phone}
                    </a>
                  </li>
                )}
                {email && (
                  <li className="flex items-center gap-2.5">
                    <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: accentHex }} />
                    <a
                      href={`mailto:${email}`}
                      className="truncate text-zinc-300 hover:text-white transition-colors"
                    >
                      {email}
                    </a>
                  </li>
                )}
                {ruc && (
                  <li className="pt-1">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] font-mono text-[11px] text-zinc-300">
                      <span className="text-zinc-500">RUC</span>
                      <span className="font-bold text-zinc-100">{ruc}</span>
                    </span>
                  </li>
                )}
              </ul>
            </div>

            {/* Col 2: Carta & Experiencias */}
            <div className="space-y-3.5">
              <h4 className="text-[11px] font-black uppercase tracking-[0.14em] text-zinc-100 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accentHex }} />
                <span>Explorar</span>
              </h4>
              <ul className="space-y-1.5 text-[12.5px]">
                <li>
                  <a
                    href="/"
                    className="group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                  >
                    <span>Carta Artesanal</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                  </a>
                </li>
                {showReservationsCta && (
                  <li>
                    <a
                      href="/reservas"
                      className="group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                    >
                      <span>Reservas y Eventos</span>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                    </a>
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    onClick={onOpenOrders}
                    className="w-full group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-left text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                  >
                    <span>Mis Pedidos y Comprobantes</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenJobs}
                    className="w-full group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-left text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                  >
                    <span>Trabaja con Nosotros</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
                {footerPages.map((page) => (
                  <li key={page.id}>
                    <a
                      href={`/p/${page.slug}`}
                      className="group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                    >
                      <span className="truncate">{page.navLabel || page.title}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 3: Políticas & Confianza */}
            <div className="space-y-3.5">
              <h4 className="text-[11px] font-black uppercase tracking-[0.14em] text-zinc-100 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accentHex }} />
                <span>Atención & Políticas</span>
              </h4>
              <ul className="space-y-1.5 text-[12.5px]">
                <li>
                  <button
                    type="button"
                    onClick={onOpenTerms}
                    className="w-full group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-left text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                  >
                    <span>Términos y Condiciones</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenReturns}
                    className="w-full group flex items-center justify-between py-1.5 px-2.5 -mx-2.5 rounded-xl text-left text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors"
                  >
                    <span>Cambios y Devoluciones</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
              </ul>

              {showComplaintsBook && (
                <button
                  type="button"
                  onClick={onOpenClaim}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#12131a] hover:bg-[#171923] border border-white/[0.08] hover:border-white/[0.16] text-left transition-colors group"
                >
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${accentHex}1c`, color: accentHex }}
                  >
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-zinc-100 group-hover:text-white">
                      Libro de Reclamaciones
                    </span>
                    <span className="block text-[10px] text-zinc-400 truncate">
                      Atención formal al consumidor
                    </span>
                  </div>
                </button>
              )}

              {showShareReservations && (
                <div className="pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block mb-1.5">
                    Enlace de Reservas
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#12131a] border border-white/[0.08] text-[10px] font-mono truncate text-zinc-300">
                      {reservationsUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      style={{ backgroundColor: accentHex, color: accentTextHex }}
                      className="px-2.5 py-1.5 rounded-lg text-[10px] font-black flex items-center gap-1 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Col 4: Newsletter + Medios de Pago */}
            <div className="space-y-4">
              {showNewsletter && (
                <div className="p-4 rounded-2xl bg-[#111218] border border-white/[0.08] space-y-3">
                  <div>
                    <h4 className="font-black text-xs text-white tracking-tight">
                      {newsletterTitle}
                    </h4>
                    <p className="text-[11px] text-zinc-400 leading-relaxed mt-1">
                      {newsletterDescription}
                    </p>
                  </div>
                  <form onSubmit={handleNewsletter} className="space-y-2">
                    <input
                      type="text"
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="Tu nombre"
                      className="w-full px-3 py-2 rounded-xl bg-[#09090d] border border-white/[0.09] focus:border-amber-500/60 focus:outline-none text-xs text-zinc-100 placeholder:text-zinc-500 transition-colors"
                    />
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full px-3 py-2 rounded-xl bg-[#09090d] border border-white/[0.09] focus:border-amber-500/60 focus:outline-none text-xs text-zinc-100 placeholder:text-zinc-500 transition-colors"
                    />
                    <button
                      type="submit"
                      style={{ backgroundColor: accentHex, color: accentTextHex }}
                      className="w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{newsletterButtonLabel}</span>
                    </button>
                  </form>
                </div>
              )}

              {showPaymentBadges && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block mb-2">
                    Medios de Pago Aceptados
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['VISA', 'Mastercard', 'Yape / Plin', 'Efectivo'].map((m) => (
                      <span
                        key={m}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/[0.08] bg-white/[0.04] text-[10px] font-bold text-zinc-300"
                      >
                        <CreditCard className="w-3 h-3" style={{ color: accentHex }} />
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Legal Bar */}
          <div className="max-w-[1600px] mx-auto mt-9 pt-5 border-t border-white/[0.07] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: accentHex }} />
              <span>
                {customCopyright ||
                  `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
              </span>
            </span>
            <span>Todos los derechos reservados</span>
          </div>
        </div>
      </footer>
    );
  }

  // =========================================================================
  // 0B. ATELIER BOTÁNICO (CREMA & OLIVA): Tarjeta crema superior + Cuerpo oliva profundo
  // =========================================================================
  if (variant === 'atelier_botanico') {
    const oliveBodyBg = config?.bgColor || '#1B3527';
    const oliveTextHex = config?.textColor || '#F8F5EE';
    const creamBandBg = config?.ribbonBgColor || '#EFE9DC';
    const creamBandText = config?.ribbonTextColor || '#1F241F';
    const terracottaHex = config?.accentColor || '#C85A32';
    const botanicalDesc =
      config?.brandDescription?.trim() ||
      'Cocina artesanal de estación con ingredientes frescos seleccionados, masa viva y atención cálida en sala o delivery.';

    return (
      <footer className="mt-16 w-full">
        {/* Top Warm-Cream Editorial Card Band (Reservations + Newsletter side-by-side) */}
        {(showRibbon || showNewsletter) && (
          <div className="px-4 sm:px-6 lg:px-8 -mb-8 relative z-10">
            <div
              style={{ backgroundColor: creamBandBg, color: creamBandText }}
              className="max-w-[1440px] mx-auto rounded-3xl border border-[#DDD5C7] p-6 sm:p-8 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
              <div className="lg:col-span-7 space-y-3">
                <span
                  style={{ color: terracottaHex }}
                  className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em]"
                >
                  <Leaf className="w-3.5 h-3.5" />
                  <span>MESA ABIERTA & EVENTOS</span>
                </span>
                <h3 className="text-lg sm:text-xl font-black tracking-tight text-[#1F241F]">
                  {config?.ribbonText?.trim() || 'Reserva tu mesa o cotiza un pedido especial'}
                </h3>
                {showReservationsCta && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href="/reservas"
                      style={{ backgroundColor: oliveBodyBg, color: '#F8F5EE' }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Reservar Mesa / Pedido</span>
                    </a>
                    {showShareReservations && (
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#DDD5C7] hover:border-[#234B36]/40 text-[#1F241F] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-[#234B36]" />
                        ) : (
                          <Share2 className="w-3.5 h-3.5 text-[#234B36]" />
                        )}
                        <span>{copied ? 'Enlace copiado' : 'Compartir /reservas'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {showNewsletter && (
                <div className="lg:col-span-5">
                  <p className="text-xs font-black text-[#1F241F] mb-1">{newsletterTitle}</p>
                  <p className="text-[11px] text-[#525951] mb-3">{newsletterDescription}</p>
                  <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full bg-white border border-[#DDD5C7] focus:border-[#234B36] focus:outline-none text-xs text-[#1F241F] placeholder:text-[#8A8F86]"
                    />
                    <button
                      type="submit"
                      style={{ backgroundColor: terracottaHex }}
                      className="px-4 py-2.5 rounded-full text-white text-xs font-black inline-flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{newsletterButtonLabel}</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Deep Forest Olive Main Body */}
        <div
          style={{ backgroundColor: oliveBodyBg, color: oliveTextHex }}
          className={`px-4 sm:px-6 lg:px-8 ${showRibbon || showNewsletter ? 'pt-16' : 'pt-10'} pb-10`}
        >
          <div className="max-w-[1440px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-10 text-xs">
            {/* Col 1: Brand Story & Contact */}
            <div className="space-y-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-9 w-auto max-w-[170px] object-contain brightness-0 invert"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: terracottaHex }}
                    className="w-9 h-9 rounded-full inline-flex items-center justify-center text-white shrink-0"
                  >
                    <Leaf className="w-4 h-4" />
                  </span>
                  <div className="leading-none">
                    <span className="block text-[9px] font-black uppercase tracking-[0.2em] text-[#E6B89C]">
                      ATELIER BOTÁNICO
                    </span>
                    <span className="block text-base font-black tracking-tight text-[#F8F5EE] uppercase mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}

              <p className="text-[12px] text-[#D7E2DA] leading-relaxed">{botanicalDesc}</p>

              <ul className="space-y-2 text-[12px] text-[#E6EEE8]">
                {address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#E6B89C]" />
                    <span>{address}</span>
                  </li>
                )}
                {phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 shrink-0 text-[#E6B89C]" />
                    <a href={`tel:${phone}`} className="font-semibold hover:underline">
                      {phone}
                    </a>
                  </li>
                )}
                {email && (
                  <li className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 shrink-0 text-[#E6B89C]" />
                    <a href={`mailto:${email}`} className="truncate hover:underline">
                      {email}
                    </a>
                  </li>
                )}
              </ul>
            </div>

            {/* Col 2: Explorar */}
            <div className="space-y-3.5">
              <h4 className="text-[11px] font-black uppercase tracking-[0.16em] text-[#E6B89C]">
                Explorar
              </h4>
              <ul className="space-y-2 text-[12.5px] text-[#E6EEE8]">
                <li>
                  <a href="/" className="hover:text-white hover:underline">
                    Carta de Estación
                  </a>
                </li>
                {showReservationsCta && (
                  <li>
                    <a href="/reservas" className="hover:text-white hover:underline">
                      Reservas y Eventos Privados
                    </a>
                  </li>
                )}
                <li>
                  <button type="button" onClick={onOpenOrders} className="hover:text-white hover:underline">
                    Mis Pedidos y Comprobantes
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenJobs} className="hover:text-white hover:underline">
                    Trabaja con Nosotros
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenTerms} className="hover:text-white hover:underline">
                    Términos y Condiciones
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenReturns} className="hover:text-white hover:underline">
                    Cambios y Devoluciones
                  </button>
                </li>
                {footerPages.map((page) => (
                  <li key={page.id}>
                    <a href={`/p/${page.slug}`} className="hover:text-white hover:underline">
                      {page.navLabel || page.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 3: Libro de Reclamaciones & Pagos */}
            <div className="space-y-4">
              <h4 className="text-[11px] font-black uppercase tracking-[0.16em] text-[#E6B89C]">
                Confianza y Pagos
              </h4>

              {showComplaintsBook && (
                <button
                  type="button"
                  onClick={onOpenClaim}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/15 text-left transition-colors"
                >
                  <span
                    style={{ backgroundColor: terracottaHex }}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                  >
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-[#F8F5EE]">
                      Libro de Reclamaciones
                    </span>
                    <span className="block text-[10px] text-[#C5D5C9] truncate">
                      Atención formal al consumidor
                    </span>
                  </div>
                </button>
              )}

              {showPaymentBadges && (
                <div className="flex flex-wrap gap-1.5">
                  {['VISA', 'Mastercard', 'Yape / Plin', 'Efectivo'].map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/15 text-[10px] font-bold text-[#F8F5EE]"
                    >
                      <CreditCard className="w-3 h-3 text-[#E6B89C]" />
                      {m}
                    </span>
                  ))}
                </div>
              )}

              {showShareReservations && (
                <div className="pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#B6C8BC] block mb-1.5">
                    Enlace de Reservas
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 px-2.5 py-1.5 rounded-full bg-black/20 border border-white/15 text-[10px] font-mono truncate text-[#E6EEE8]">
                      {reservationsUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      style={{ backgroundColor: terracottaHex }}
                      className="px-3 py-1.5 rounded-full text-white text-[10px] font-black flex items-center gap-1 whitespace-nowrap shrink-0 hover:opacity-90"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="bg-[#14291E] text-[#B8CBBF] px-4 sm:px-6 lg:px-8 py-4 border-t border-white/10">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: terracottaHex }} />
              <span>
                {customCopyright ||
                  `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
              </span>
            </span>
            <span>Todos los derechos reservados</span>
          </div>
        </div>
      </footer>
    );
  }

  // =========================================================================
  // 0C. COSTA AZUL (COBALTO & CORAL): Superficie azul hielo + Tarjetas blancas + Dock cobalto
  // =========================================================================
  if (variant === 'costa_azul') {
    const cobaltHex = config?.ribbonBgColor || accentColor || '#0F4C81';
    const coralHex = config?.accentColor || '#FF6B57';
    const iceBodyBg = config?.bgColor || '#EEF5FA';
    const marineTextHex = config?.textColor || '#0A2540';
    const coastalDesc =
      config?.brandDescription?.trim() ||
      'Frescura diaria, entrega flash y sabores preparados al instante para disfrutar en casa o en nuestra barra.';

    return (
      <footer
        style={{ backgroundColor: iceBodyBg, color: marineTextHex }}
        className="mt-14 w-full border-t border-sky-200/80"
      >
        {/* Main Light Ice-Blue Body with Crisp White Bento Cards */}
        <div className="px-4 sm:px-6 lg:px-8 py-10">
          <div className="max-w-[1520px] mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 text-xs">
            {/* Card 1: Brand + Contact (4 cols) */}
            <div className="lg:col-span-4 p-5 rounded-3xl bg-white border border-sky-200/70 shadow-2xs space-y-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-9 w-auto max-w-[170px] object-contain"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: cobaltHex }}
                    className="w-9 h-9 rounded-2xl inline-flex items-center justify-center text-white shrink-0"
                  >
                    <Waves className="w-5 h-5" />
                  </span>
                  <div className="leading-none">
                    <span
                      style={{ color: coralHex }}
                      className="block text-[9px] font-black uppercase tracking-[0.18em]"
                    >
                      COSTA AZUL
                    </span>
                    <span className="block text-base font-black tracking-tight text-[#0A2540] uppercase mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}

              <p className="text-[12px] text-slate-600 leading-relaxed">{coastalDesc}</p>

              <ul className="space-y-2 text-[12px] text-[#0A2540]">
                {address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: cobaltHex }} />
                    <span className="text-slate-600">{address}</span>
                  </li>
                )}
                {phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: cobaltHex }} />
                    <a href={`tel:${phone}`} className="font-bold hover:underline">
                      {phone}
                    </a>
                  </li>
                )}
                {email && (
                  <li className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: cobaltHex }} />
                    <a href={`mailto:${email}`} className="truncate hover:underline">
                      {email}
                    </a>
                  </li>
                )}
              </ul>
            </div>

            {/* Card 2: Quick Links & Policies + Complaints Book (4 cols) */}
            <div className="lg:col-span-4 p-5 rounded-3xl bg-white border border-sky-200/70 shadow-2xs flex flex-col justify-between gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  <h4
                    style={{ color: cobaltHex }}
                    className="text-[11px] font-black uppercase tracking-[0.14em]"
                  >
                    Tienda
                  </h4>
                  <ul className="space-y-2 text-[12px] text-slate-600 font-medium">
                    <li>
                      <a href="/" className="hover:text-[#0F4C81] hover:underline">
                        Carta Flash
                      </a>
                    </li>
                    {showReservationsCta && (
                      <li>
                        <a href="/reservas" className="hover:text-[#0F4C81] hover:underline">
                          Reservas Online
                        </a>
                      </li>
                    )}
                    <li>
                      <button type="button" onClick={onOpenOrders} className="hover:text-[#0F4C81] hover:underline">
                        Mis Pedidos
                      </button>
                    </li>
                    <li>
                      <button type="button" onClick={onOpenJobs} className="hover:text-[#0F4C81] hover:underline">
                        Trabaja aquí
                      </button>
                    </li>
                  </ul>
                </div>

                <div className="space-y-2.5">
                  <h4
                    style={{ color: cobaltHex }}
                    className="text-[11px] font-black uppercase tracking-[0.14em]"
                  >
                    Legal
                  </h4>
                  <ul className="space-y-2 text-[12px] text-slate-600 font-medium">
                    <li>
                      <button type="button" onClick={onOpenTerms} className="hover:text-[#0F4C81] hover:underline">
                        Términos y TyC
                      </button>
                    </li>
                    <li>
                      <button type="button" onClick={onOpenReturns} className="hover:text-[#0F4C81] hover:underline">
                        Devoluciones
                      </button>
                    </li>
                    {footerPages.map((page) => (
                      <li key={page.id}>
                        <a href={`/p/${page.slug}`} className="hover:text-[#0F4C81] hover:underline">
                          {page.navLabel || page.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {showComplaintsBook && (
                <button
                  type="button"
                  onClick={onOpenClaim}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#F4F8FB] hover:bg-[#EAF3FA] border border-sky-200/80 text-left transition-colors"
                >
                  <span
                    style={{ backgroundColor: cobaltHex }}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                  >
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-black text-[#0A2540]">
                      Libro de Reclamaciones
                    </span>
                    <span className="block text-[10px] text-slate-500 truncate">
                      Atención formal al consumidor
                    </span>
                  </div>
                </button>
              )}
            </div>

            {/* Card 3: Flash Newsletter + Payment Badges (4 cols) */}
            <div className="lg:col-span-4 p-5 rounded-3xl bg-white border border-sky-200/70 shadow-2xs flex flex-col justify-between gap-4">
              {showNewsletter && (
                <div className="space-y-2.5">
                  <h4 className="font-black text-sm text-[#0A2540]">{newsletterTitle}</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{newsletterDescription}</p>
                  <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full bg-[#F4F8FB] border border-sky-200 focus:border-[#0F4C81] focus:outline-none text-xs text-[#0A2540] placeholder:text-slate-400"
                    />
                    <button
                      type="submit"
                      style={{ backgroundColor: coralHex }}
                      className="px-4 py-2.5 rounded-full text-white text-xs font-black inline-flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{newsletterButtonLabel}</span>
                    </button>
                  </form>
                </div>
              )}

              {showPaymentBadges && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                    Medios de Pago
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['VISA', 'Mastercard', 'Yape / Plin', 'Efectivo'].map((m) => (
                      <span
                        key={m}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F8FB] border border-sky-200/80 text-[10px] font-bold text-[#0A2540]"
                      >
                        <CreditCard className="w-3 h-3" style={{ color: cobaltHex }} />
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Solid Cobalt Bottom Dock with Coral Reservations CTA */}
        <div style={{ backgroundColor: cobaltHex }} className="text-white px-4 sm:px-6 lg:px-8 py-4">
          <div className="max-w-[1520px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px]">
            <span className="flex items-center gap-1.5 text-sky-100">
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: coralHex }} />
              <span>
                {customCopyright ||
                  `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {showReservationsCta && (
                <a
                  href="/reservas"
                  style={{ backgroundColor: coralHex }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-[11px] font-black hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Reservar Mesa / Pedido</span>
                </a>
              )}
              {showShareReservations && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copiado' : 'Copiar /reservas'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </footer>
    );
  }

  // =========================================================================
  // 0D. COLMENA DORADA (MIEL & CERA): Cera profunda + Acento oro polen
  // =========================================================================
  if (variant === 'colmena_dorada') {
    const waxBodyBg = config?.bgColor || '#23170B';
    const waxTextHex = config?.textColor || '#FBF7EE';
    const pollenGold = config?.accentColor || '#E7A834';
    const honeyDesc =
      config?.brandDescription?.trim() ||
      'Miel 100% cruda sin filtrar, polen multifloral, propóleo y derivados directos de nuestros apiarios en frasco de vidrio.';

    return (
      <footer
        style={{ backgroundColor: waxBodyBg, color: waxTextHex }}
        className="mt-14 w-full border-t-2 border-[#C97A16]/60 relative"
      >
        <div className="px-4 sm:px-6 lg:px-8 pt-12 pb-10">
          <div className="max-w-[1520px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            {/* Col 1: Apiario & Origen */}
            <div className="space-y-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-9 w-auto max-w-[170px] object-contain brightness-0 invert"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: pollenGold, color: '#23170B' }}
                    className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                  >
                    <Hexagon className="w-5 h-5" />
                  </span>
                  <div className="leading-none">
                    <span
                      style={{ color: pollenGold }}
                      className="block text-[9px] font-black uppercase tracking-[0.2em]"
                    >
                      COLMENA DORADA
                    </span>
                    <span className="block text-base font-black tracking-tight text-[#FBF7EE] uppercase mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}

              <p className="text-[12px] text-[#DECBB3] leading-relaxed">{honeyDesc}</p>

              <ul className="space-y-2 text-[12px] text-[#F2E5D5]">
                {address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: pollenGold }} />
                    <span>{address}</span>
                  </li>
                )}
                {phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: pollenGold }} />
                    <a href={`tel:${phone}`} className="font-semibold hover:underline">
                      {phone}
                    </a>
                  </li>
                )}
                {email && (
                  <li className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: pollenGold }} />
                    <a href={`mailto:${email}`} className="truncate hover:underline">
                      {email}
                    </a>
                  </li>
                )}
                {ruc && (
                  <li className="pt-1">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] border border-[#C97A16]/30 font-mono text-[11px] text-[#F2E5D5]">
                      <span className="text-[#C9A87C]">RUC</span>
                      <span className="font-bold">{ruc}</span>
                    </span>
                  </li>
                )}
              </ul>
            </div>

            {/* Col 2: Nuestra Cosecha */}
            <div className="space-y-3.5">
              <h4
                style={{ color: pollenGold }}
                className="text-[11px] font-black uppercase tracking-[0.16em]"
              >
                Nuestra Cosecha
              </h4>
              <ul className="space-y-2 text-[12.5px] text-[#EFE3D2]">
                <li>
                  <a href="/" className="hover:text-white hover:underline">
                    Tienda de Miel & Derivados
                  </a>
                </li>
                {showReservationsCta && (
                  <li>
                    <a href="/reservas" className="hover:text-white hover:underline">
                      Catas, Visitas y Pedidos Especiales
                    </a>
                  </li>
                )}
                <li>
                  <button type="button" onClick={onOpenOrders} className="hover:text-white hover:underline">
                    Mis Pedidos y Comprobantes
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenJobs} className="hover:text-white hover:underline">
                    Trabaja con Nosotros
                  </button>
                </li>
                {footerPages.map((page) => (
                  <li key={page.id}>
                    <a href={`/p/${page.slug}`} className="hover:text-white hover:underline">
                      {page.navLabel || page.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 3: Garantía de Pureza */}
            <div className="space-y-3.5">
              <h4
                style={{ color: pollenGold }}
                className="text-[11px] font-black uppercase tracking-[0.16em]"
              >
                Garantía y Políticas
              </h4>
              <ul className="space-y-2 text-[12.5px] text-[#EFE3D2]">
                <li>
                  <button type="button" onClick={onOpenTerms} className="hover:text-white hover:underline">
                    Términos y Condiciones
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenReturns} className="hover:text-white hover:underline">
                    Envíos en Vidrio y Devoluciones
                  </button>
                </li>
              </ul>

              {showComplaintsBook && (
                <button
                  type="button"
                  onClick={onOpenClaim}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#2E1F10] hover:bg-[#382614] border border-[#C97A16]/35 text-left transition-colors"
                >
                  <span
                    style={{ backgroundColor: pollenGold, color: '#23170B' }}
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  >
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-[#FBF7EE]">
                      Libro de Reclamaciones
                    </span>
                    <span className="block text-[10px] text-[#C9B396] truncate">
                      Atención formal al consumidor
                    </span>
                  </div>
                </button>
              )}

              {showShareReservations && (
                <div className="pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#B89F80] block mb-1.5">
                    Enlace de Reservas / Pedidos
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#1A1108] border border-[#C97A16]/30 text-[10px] font-mono truncate text-[#EFE3D2]">
                      {reservationsUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      style={{ backgroundColor: pollenGold, color: '#23170B' }}
                      className="px-2.5 py-1.5 rounded-lg text-[10px] font-black flex items-center gap-1 whitespace-nowrap shrink-0 hover:opacity-90"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Col 4: Club de la Colmena + Medios de Pago */}
            <div className="space-y-4">
              {showNewsletter && (
                <div className="p-4 rounded-2xl bg-[#2C1D0E] border border-[#C97A16]/35 space-y-3">
                  <div>
                    <h4 className="font-black text-xs text-[#FBF7EE]">
                      {newsletterTitle || 'Club de la Colmena'}
                    </h4>
                    <p className="text-[11px] text-[#DECBB3] leading-relaxed mt-1">
                      {newsletterDescription}
                    </p>
                  </div>
                  <form onSubmit={handleNewsletter} className="space-y-2">
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full px-3 py-2 rounded-xl bg-[#1A1108] border border-[#C97A16]/35 focus:border-[#E7A834] focus:outline-none text-xs text-[#FBF7EE] placeholder:text-[#9A8468]"
                    />
                    <button
                      type="submit"
                      style={{ backgroundColor: pollenGold, color: '#23170B' }}
                      className="w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{newsletterButtonLabel}</span>
                    </button>
                  </form>
                </div>
              )}

              {showPaymentBadges && (
                <div className="flex flex-wrap gap-1.5">
                  {['VISA', 'Mastercard', 'Yape / Plin', 'Efectivo'].map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-[#C97A16]/25 text-[10px] font-bold text-[#F2E5D5]"
                    >
                      <CreditCard className="w-3 h-3" style={{ color: pollenGold }} />
                      {m}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="bg-[#191007] text-[#B89F80] px-4 sm:px-6 lg:px-8 py-4 border-t border-[#C97A16]/20">
          <div className="max-w-[1520px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: pollenGold }} />
              <span>
                {customCopyright ||
                  `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
              </span>
            </span>
            <span>Miel pura de apiario · Todos los derechos reservados</span>
          </div>
        </div>
      </footer>
    );
  }

  // =========================================================================
  // 0E. TOSTADURÍA NOIR (ESPRESSO & COBRE): Cinta crema latte + Cuerpo espresso 4 cols
  // =========================================================================
  if (variant === 'tostaduria_noir') {
    const espressoBodyBg = config?.bgColor || '#120E0C';
    const latteTextHex = config?.textColor || '#E6D5C3';
    const copperHex = config?.accentColor || '#C47A44';
    const ribbonLatteBg = config?.ribbonBgColor || '#E6D5C3';
    const ribbonEspressoText = config?.ribbonTextColor || '#120E0C';
    const roastDesc =
      config?.brandDescription?.trim() ||
      'Tostaduría de café de especialidad en pequeños lotes. Granos de altura, molienda al instante y envíos con válvula desgasificadora.';

    return (
      <footer
        style={{ colorScheme: 'dark', backgroundColor: espressoBodyBg, color: latteTextHex }}
        className="mt-14 w-full border-t border-[#C47A44]/25"
      >
        {/* Top Latte-Cream Weekly Roast Ribbon */}
        {showRibbon && (
          <div
            style={{ backgroundColor: ribbonLatteBg, color: ribbonEspressoText }}
            className="px-4 sm:px-6 lg:px-8 py-3.5"
          >
            <div className="max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 font-mono font-bold tracking-tight">
                <Coffee className="w-4 h-4 shrink-0" style={{ color: copperHex }} />
                <span>
                  {config?.ribbonText?.trim() ||
                    'Tueste fresco cada martes y viernes · Molienda personalizada sin costo'}
                </span>
              </div>

              {showReservationsCta && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/reservas"
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#120E0C] text-[#E6D5C3] text-[11px] font-black hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <CalendarClock className="w-3.5 h-3.5" style={{ color: copperHex }} />
                    <span>Reservar Cata / Barra</span>
                  </a>
                  {showShareReservations && (
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#120E0C]/10 hover:bg-[#120E0C]/20 text-[#120E0C] text-[11px] font-bold transition-colors whitespace-nowrap shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copiado' : 'Compartir /reservas'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Main 4-Column Espresso Body */}
        <div className="px-4 sm:px-6 lg:px-8 pt-12 pb-10">
          <div className="max-w-[1520px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            {/* Col 1: Tostaduría & Origen */}
            <div className="space-y-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName}
                  className="h-9 w-auto max-w-[170px] object-contain"
                />
              ) : (
                <div className="inline-flex items-center gap-2.5">
                  <span
                    style={{ borderColor: `${copperHex}80`, color: copperHex }}
                    className="w-9 h-9 rounded-full bg-[#1B1512] border inline-flex items-center justify-center shrink-0"
                  >
                    <Coffee className="w-4 h-4" />
                  </span>
                  <div className="leading-none">
                    <span
                      style={{ color: copperHex }}
                      className="block font-mono text-[9px] font-bold uppercase tracking-[0.22em]"
                    >
                      TOSTADURÍA NOIR
                    </span>
                    <span className="block text-base font-black tracking-tight text-[#F5EDE4] uppercase mt-0.5">
                      {brandName}
                    </span>
                  </div>
                </div>
              )}

              <p className="text-[12px] text-[#B8A594] leading-relaxed">{roastDesc}</p>

              <ul className="space-y-2 text-[12px] text-[#D8C7B6]">
                {address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: copperHex }} />
                    <span>{address}</span>
                  </li>
                )}
                {phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: copperHex }} />
                    <a href={`tel:${phone}`} className="font-semibold hover:text-white transition-colors">
                      {phone}
                    </a>
                  </li>
                )}
                {email && (
                  <li className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: copperHex }} />
                    <a href={`mailto:${email}`} className="truncate hover:text-white transition-colors">
                      {email}
                    </a>
                  </li>
                )}
                {ruc && (
                  <li className="pt-1">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1B1512] border border-[#2E241E] font-mono text-[11px] text-[#E6D5C3]">
                      <span className="text-[#9E8875]">RUC</span>
                      <span className="font-bold">{ruc}</span>
                    </span>
                  </li>
                )}
              </ul>
            </div>

            {/* Col 2: Carta de Café */}
            <div className="space-y-3.5">
              <h4
                style={{ color: copperHex }}
                className="font-mono text-[11px] font-bold uppercase tracking-[0.18em]"
              >
                Carta de Café
              </h4>
              <ul className="space-y-2 text-[12.5px] text-[#D8C7B6]">
                <li>
                  <a href="/" className="hover:text-white hover:underline">
                    Granos & Orígenes
                  </a>
                </li>
                {showReservationsCta && (
                  <li>
                    <a href="/reservas" className="hover:text-white hover:underline">
                      Catas, Barra y Talleres
                    </a>
                  </li>
                )}
                <li>
                  <button type="button" onClick={onOpenOrders} className="hover:text-white hover:underline">
                    Mis Pedidos y Comprobantes
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenJobs} className="hover:text-white hover:underline">
                    Trabaja en Barra
                  </button>
                </li>
                {footerPages.map((page) => (
                  <li key={page.id}>
                    <a href={`/p/${page.slug}`} className="hover:text-white hover:underline">
                      {page.navLabel || page.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 3: Soporte & Políticas */}
            <div className="space-y-3.5">
              <h4
                style={{ color: copperHex }}
                className="font-mono text-[11px] font-bold uppercase tracking-[0.18em]"
              >
                Soporte & Políticas
              </h4>
              <ul className="space-y-2 text-[12.5px] text-[#D8C7B6]">
                <li>
                  <button type="button" onClick={onOpenTerms} className="hover:text-white hover:underline">
                    Términos y Condiciones
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenReturns} className="hover:text-white hover:underline">
                    Envíos y Devoluciones
                  </button>
                </li>
              </ul>

              {showComplaintsBook && (
                <button
                  type="button"
                  onClick={onOpenClaim}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#1B1512] hover:bg-[#241C18] border border-[#C47A44]/30 text-left transition-colors"
                >
                  <span
                    style={{ backgroundColor: `${copperHex}26`, color: copperHex }}
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  >
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-[#F5EDE4]">
                      Libro de Reclamaciones
                    </span>
                    <span className="block text-[10px] text-[#A89482] truncate">
                      Atención formal al consumidor
                    </span>
                  </div>
                </button>
              )}

              {showShareReservations && (
                <div className="pt-1">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#8C7866] block mb-1.5">
                    Enlace de Catas / Reservas
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#1B1512] border border-[#2E241E] text-[10px] font-mono truncate text-[#E6D5C3]">
                      {reservationsUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      style={{ backgroundColor: copperHex }}
                      className="px-2.5 py-1.5 rounded-lg text-white text-[10px] font-black flex items-center gap-1 whitespace-nowrap shrink-0 hover:opacity-90"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Col 4: Club del Barista + Medios de Pago */}
            <div className="space-y-4">
              {showNewsletter && (
                <div className="p-4 rounded-2xl bg-[#1B1512] border border-[#2E241E] space-y-3">
                  <div>
                    <h4 className="font-black text-xs text-[#F5EDE4]">
                      {newsletterTitle || 'Club del Barista'}
                    </h4>
                    <p className="text-[11px] text-[#A89482] leading-relaxed mt-1">
                      {newsletterDescription}
                    </p>
                  </div>
                  <form onSubmit={handleNewsletter} className="space-y-2">
                    <input
                      type="email"
                      required
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full px-3 py-2 rounded-xl bg-[#120E0C] border border-[#2E241E] focus:border-[#C47A44] focus:outline-none text-xs text-[#F5EDE4] placeholder:text-[#7A6858]"
                    />
                    <button
                      type="submit"
                      style={{ backgroundColor: latteTextHex, color: '#120E0C' }}
                      className="w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{newsletterButtonLabel}</span>
                    </button>
                  </form>
                </div>
              )}

              {showPaymentBadges && (
                <div className="flex flex-wrap gap-1.5">
                  {['VISA', 'Mastercard', 'Yape / Plin', 'Efectivo'].map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1B1512] border border-[#2E241E] text-[10px] font-bold text-[#D8C7B6]"
                    >
                      <CreditCard className="w-3 h-3" style={{ color: copperHex }} />
                      {m}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="bg-[#090706] text-[#8C7866] px-4 sm:px-6 lg:px-8 py-4 border-t border-[#241C18]">
          <div className="max-w-[1520px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: copperHex }} />
              <span>
                {customCopyright ||
                  `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
              </span>
            </span>
            <span>Café de especialidad · Todos los derechos reservados</span>
          </div>
        </div>
      </footer>
    );
  }

  // =========================================================================
  // 1. HUT CRIMSON & FLAME GRILL: Cinta social superior + 4 columnas oscuras + Formulario
  // =========================================================================
  if (variant === 'hut_crimson' || variant === 'flame_grill') {
    const isCrimson = variant === 'hut_crimson';
    const ribbonBg = config?.ribbonBgColor || config?.accentColor || (isCrimson ? '#C8102E' : '#D62300');
    const ribbonTextHex = config?.ribbonTextColor || '#ffffff';
    const bodyBg = config?.bgColor || (isCrimson ? '#161618' : '#502314');
    const bodyTextHex = config?.textColor || '#e4e4e7';
    const inputBg = isCrimson ? '#222226' : '#3d1a0f';
    const borderCol = isCrimson ? '#2f2f35' : '#6e3420';

    return (
      <footer className="mt-14 w-full">
        {/* Top Brand Social Ribbon */}
        {showRibbon && (
          <div style={{ backgroundColor: ribbonBg, color: ribbonTextHex }} className="py-3.5 px-4">
            <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-center gap-4 text-xs font-bold">
              <span>{ribbonText}</span>
              {showReservationsCta && (
                <div className="flex items-center gap-2">
                  <a
                    href="/reservas"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-zinc-950 text-[11px] font-black hover:opacity-90 transition-opacity"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Reservar Mesa / Pedido</span>
                  </a>
                  {showShareReservations && (
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/20 hover:bg-black/30 text-white text-[11px] font-bold transition-colors"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Enlace copiado' : 'Compartir /reservas'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4-Column Dark / Grill Body */}
        <div style={{ backgroundColor: bodyBg, color: bodyTextHex }} className="px-4 sm:px-6 lg:px-8 py-10">
          <div className="max-w-[1400px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            {/* Col 1: Contacto */}
            <div className="space-y-3">
              <h4 className="font-black text-sm" style={{ color: bodyTextHex }}>Contacto y Atención al Cliente</h4>
              <ul className="space-y-2 opacity-85">
                {phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 opacity-80" />
                    <span>Teléfono: {phone}</span>
                  </li>
                )}
                {email && (
                  <li className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 opacity-80" />
                    <span className="truncate">{email}</span>
                  </li>
                )}
                {showComplaintsBook && (
                  <li>
                    <button
                      type="button"
                      onClick={onOpenClaim}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold transition-colors mt-1"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Libro de Reclamaciones</span>
                    </button>
                  </li>
                )}
              </ul>
            </div>

            {/* Col 2: Sobre Nosotros */}
            <div className="space-y-3">
              <h4 className="font-black text-sm" style={{ color: bodyTextHex }}>Sobre Nosotros</h4>
              <ul className="space-y-2 opacity-85">
                <li>
                  <button type="button" onClick={onOpenJobs} className="hover:underline">
                    Trabaja con nosotros
                  </button>
                </li>
                {showReservationsCta && (
                  <li>
                    <a href="/reservas" className="hover:underline">
                      Reservas y Eventos Corporativos
                    </a>
                  </li>
                )}
                <li>
                  <button type="button" onClick={onOpenOrders} className="hover:underline">
                    Mis Pedidos y Comprobantes
                  </button>
                </li>
              </ul>
            </div>

            {/* Col 3: Políticas */}
            <div className="space-y-3">
              <h4 className="font-black text-sm" style={{ color: bodyTextHex }}>Políticas y Términos</h4>
              <ul className="space-y-2 opacity-85">
                <li>
                  <button type="button" onClick={onOpenTerms} className="hover:underline">
                    Términos y condiciones de la web
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenReturns} className="hover:underline">
                    Cambios y devoluciones
                  </button>
                </li>
              </ul>
              {showShareReservations && (
                <div className="pt-2">
                  <span className="text-[10px] uppercase tracking-wider opacity-65 block mb-1">
                    URL de Reservas
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code
                      style={{ backgroundColor: inputBg, borderColor: borderCol }}
                      className="flex-1 px-2 py-1 rounded border text-[10px] font-mono truncate text-zinc-200"
                    >
                      {reservationsUrl}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      style={{ backgroundColor: ribbonBg }}
                      className="px-2 py-1 rounded text-white text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Col 4: Newsletter Form */}
            {showNewsletter && (
              <div className="space-y-3">
                <h4 className="font-black text-sm" style={{ color: bodyTextHex }}>{newsletterTitle}</h4>
                <p className="text-[11px] opacity-80 leading-relaxed">
                  {newsletterDescription}
                </p>
                <form onSubmit={handleNewsletter} className="space-y-2">
                  <input
                    type="text"
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    placeholder="Tu nombre"
                    style={{ backgroundColor: inputBg, borderColor: borderCol }}
                    className="w-full px-3 py-2 rounded-lg border text-xs text-white placeholder:text-zinc-400"
                  />
                  <input
                    type="email"
                    required
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    placeholder="Tu correo electrónico"
                    style={{ backgroundColor: inputBg, borderColor: borderCol }}
                    className="w-full px-3 py-2 rounded-lg border text-xs text-white placeholder:text-zinc-400"
                  />
                  <button
                    type="submit"
                    style={{ backgroundColor: ribbonBg }}
                    className="w-full py-2 px-3 rounded-lg text-white text-xs font-black flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{newsletterButtonLabel}</span>
                  </button>
                </form>
              </div>
            )}
          </div>

          <div
            style={{ borderColor: borderCol }}
            className="max-w-[1400px] mx-auto mt-8 pt-5 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] opacity-70"
          >
            <span>
              {customCopyright || `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
            </span>
            <span>Todos los derechos reservados</span>
          </div>
        </div>
      </footer>
    );
  }

  // =========================================================================
  // 2. PAPA FRESH & ELECTRIC BLUE: Editorial blanco limpio 4 columnas + CTA local + pagos
  // =========================================================================
  const isFresh = variant === 'papa_fresh';
  const primaryHex = config?.accentColor || (isFresh ? '#00643C' : '#1C1B9E');
  const lightBodyBg = config?.bgColor || '#ffffff';
  const lightBodyText = config?.textColor || '#3f3f46';

  return (
    <footer style={{ backgroundColor: lightBodyBg, color: lightBodyText }} className="mt-14 border-t border-zinc-200 w-full">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          {/* Col 1: Brand + Contact */}
          <div className="space-y-3">
            {logoUrl ? (
              <img src={logoUrl} alt={brandName} className="h-8 w-auto max-w-[160px] object-contain" />
            ) : (
              <span
                style={{ color: primaryHex }}
                className="font-black text-lg tracking-tight uppercase block"
              >
                {brandName}
              </span>
            )}
            <p className="text-[11px] opacity-75 leading-relaxed">
              {brandDescription}
            </p>
            {phone && (
              <p className="flex items-center gap-1.5 font-bold">
                <Phone className="w-3.5 h-3.5" style={{ color: primaryHex }} />
                <span>{phone}</span>
              </p>
            )}
          </div>

          {/* Col 2: Nuestros Productos */}
          <div className="space-y-2.5">
            <h4 className="font-black text-xs uppercase tracking-wider">
              Nuestros Productos
            </h4>
            <ul className="space-y-2 opacity-80">
              <li>
                <a href="/" className="hover:underline">Promociones</a>
              </li>
              <li>
                <a href="/" className="hover:underline">Pizzas Artesanales</a>
              </li>
              <li>
                <a href="/" className="hover:underline">Combos Familiares</a>
              </li>
              {showReservationsCta && (
                <li>
                  <a href="/reservas" className="hover:underline">Pedidos Programados y Eventos</a>
                </li>
              )}
            </ul>
          </div>

          {/* Col 3: Ayuda + CTA */}
          <div className="space-y-2.5">
            <h4 className="font-black text-xs uppercase tracking-wider">Ayuda</h4>
            <ul className="space-y-2 opacity-80">
              <li>
                <button type="button" onClick={onOpenOrders} className="hover:underline">
                  Comprobantes y Mis Pedidos
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenTerms} className="hover:underline">
                  Términos y Condiciones
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenReturns} className="hover:underline">
                  Cambios y Devoluciones
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenJobs} className="hover:underline">
                  Trabaja con Nosotros
                </button>
              </li>
            </ul>
            {showReservationsCta && (
              <a
                href="/reservas"
                style={{ backgroundColor: primaryHex }}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-white text-[11px] font-black hover:opacity-90 transition-opacity"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Reservar Mesa / Pedido</span>
              </a>
            )}
          </div>

          {/* Col 4: Métodos de Pago + Reclamaciones + URL */}
          <div className="space-y-3">
            {showPaymentBadges && (
              <div>
                <h4 className="font-black text-xs uppercase tracking-wider mb-2">
                  Métodos de Pago
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {['VISA', 'Mastercard', 'Yape / Plin', 'Efectivo'].map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 bg-zinc-50 text-[10px] font-bold text-zinc-700"
                    >
                      <CreditCard className="w-3 h-3 text-zinc-400" />
                      {m}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {showComplaintsBook && (
              <button
                type="button"
                onClick={onOpenClaim}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-zinc-200 hover:border-zinc-400 font-bold transition-colors"
              >
                <BookOpen className="w-4 h-4" style={{ color: primaryHex }} />
                <span>Libro de Reclamaciones</span>
              </button>
            )}

            {showShareReservations && (
              <div className="pt-1">
                <span className="text-[10px] uppercase tracking-wider opacity-60 block mb-1">
                  Compartir página de reservas
                </span>
                <div className="flex items-center gap-1.5">
                  <code className="flex-1 px-2 py-1 rounded border border-zinc-200 bg-zinc-50 text-[10px] font-mono truncate text-zinc-700">
                    {reservationsUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    style={{ backgroundColor: primaryHex }}
                    className="px-2.5 py-1 rounded text-white text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 pt-5 border-t border-zinc-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] opacity-70">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: primaryHex }} />
            {customCopyright || `© ${new Date().getFullYear()} ${brandName}${ruc ? ` · RUC ${ruc}` : ''}`}
          </span>
          <span>Todos los derechos reservados</span>
        </div>
      </div>
    </footer>
  );
};
