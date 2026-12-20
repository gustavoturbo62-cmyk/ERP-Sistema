import { installLegacyCompat } from './utils/legacyCompat'
import { initDevicePerformanceMode } from './utils/devicePerformance'

// 0a. Polyfills mínimos para navegadores antiguos (Chrome 75–89, Safari 13–14, HTTP LAN)
installLegacyCompat()
// 0b. Detectar hardware limitado / pantalla compacta y aplicar data-perf y data-density
initDevicePerformanceMode()

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App, { preloadInitialRouteChunk } from './App.tsx'
import { installStorageInterceptor, initDiskPersistence } from './utils/diskPersistence'
import { registerServiceWorker } from './utils/pwaManager'
import { installServerApiBridge, isInboxAppMode, isNativeCapacitor } from './utils/serverUrl'
import { installChunkErrorRecovery } from './utils/lazyWithRetry'

const setBootStage = (stage: string) => {
  try {
    (window as unknown as { __khBootStage?: string }).__khBootStage = stage
  } catch {
    // ignore
  }
}

setBootStage('main-loaded')

// Firma en consola de DevTools
if (typeof console !== 'undefined' && typeof console.log === 'function') {
  console.log(
    '%c Quipu ERP %c Hecho por Quipu ERP · Autor: Cesar Mendoza ',
    'background:#18181b;color:#ffffff;font-weight:700;font-size:12px;padding:4px 8px;border-radius:6px 0 0 6px;',
    'background:#2563eb;color:#ffffff;font-weight:500;font-size:12px;padding:4px 10px;border-radius:0 6px 6px 0;'
  )
}

// 0. Recuperación automática ante chunks JS obsoletos tras nuevos despliegues
installChunkErrorRecovery()

// 0. Protección disuasoria de imágenes: bloquear clic derecho, arrastre y copiado directo
if (typeof document !== 'undefined') {
  const isProtectedImageTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false
    if (target.closest('img, picture, canvas[data-protect="true"]')) return true
    const styleBg = target.getAttribute('style') || ''
    return /background-image\s*:\s*url\(/i.test(styleBg)
  }

  document.addEventListener(
    'contextmenu',
    (e) => {
      if (isProtectedImageTarget(e.target)) {
        e.preventDefault()
      }
    },
    { capture: true }
  )

  document.addEventListener(
    'dragstart',
    (e) => {
      if (isProtectedImageTarget(e.target)) {
        e.preventDefault()
      }
    },
    { capture: true }
  )

  document.addEventListener(
    'copy',
    (e) => {
      if (isProtectedImageTarget(e.target)) {
        e.preventDefault()
      }
    },
    { capture: true }
  )
}

// 0. Enrutar /api y /realtime al servidor remoto cuando corre como APK / modo Bandeja
installServerApiBridge()

// 1. Conectar sincrónicamente el interceptor de almacenamiento ANTES de montar React
installStorageInterceptor()

// 2. Registrar Service Worker para PWA instalable y notificaciones (solo web, no dentro de APK)
if (!isNativeCapacitor()) {
  void registerServiceWorker()
}

// 2. Iniciar en paralelo la precarga del chunk de la vista activa para cero cascada de red
preloadInitialRouteChunk()
setBootStage('preloaded')

const rootEl = document.getElementById('root')!

function resolveHeroPreloadUrl(): string {
  try {
    const path = window.location.pathname || '/'
    const hash = window.location.hash || ''
    if (isInboxAppMode() || path.startsWith('/admin') || path.startsWith('/kiosco') || path.startsWith('/p/') || hash.startsWith('#admin') || hash.startsWith('#kiosco')) {
      return ''
    }
    const raw = localStorage.getItem('kh_store_builder_v2')
    if (!raw) return ''
    const parsed = JSON.parse(raw)
    const templates = Array.isArray(parsed?.templates) ? parsed.templates : []
    const active = templates.find((t: any) => t?.id === parsed?.activeTemplateId) || templates[0]
    const blocks = Array.isArray(active?.blocks) ? active.blocks : []
    const w = window.innerWidth
    const heroSlider = blocks.find((b: any) => b?.type === 'slider' && b?.visible !== false && Array.isArray(b?.slides) && b.slides.length > 0)
    const firstSlide = heroSlider?.slides?.[0]
    if (!firstSlide) return ''
    const url =
      w < 640
        ? firstSlide.imageMobile || firstSlide.imageTablet || firstSlide.imageDesktop
        : w < 1024
        ? firstSlide.imageTablet || firstSlide.imageDesktop
        : firstSlide.imageDesktop || firstSlide.imageTablet || firstSlide.imageMobile
    return typeof url === 'string' && url.trim() ? url.trim() : ''
  } catch {
    return ''
  }
}

function preloadHeroLcpImage(url: string, maxWaitMs: number): Promise<void> {
  if (!url || typeof document === 'undefined') return Promise.resolve()
  if (!url.startsWith('data:')) {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = url
    link.setAttribute('fetchpriority', 'high')
    document.head.appendChild(link)
  }
  return new Promise<void>(resolve => {
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      resolve()
    }
    const timer = window.setTimeout(done, maxWaitMs)
    const img = new Image()
    img.onload = () => {
      window.clearTimeout(timer)
      done()
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      done()
    }
    img.src = url
    if (img.complete && img.naturalWidth > 0) {
      window.clearTimeout(timer)
      done()
    }
  })
}

async function bootstrap() {
  setBootStage('bootstrap-start')
  try {
    const hasCachedState = Boolean(localStorage.getItem('gastro_erp_settings_v3'))
    let forceServerHydration = false
    try {
      if (sessionStorage.getItem('kh_force_server_hydration') === '1') {
        forceServerHydration = true
        sessionStorage.removeItem('kh_force_server_hydration')
      }
    } catch {
      // ignore sessionStorage restrictions
    }

    if (!hasCachedState || forceServerHydration) {
      setBootStage('hydrating-server')
      // Primera visita o recarga tras actualización del sistema: hidratar desde MySQL ANTES de montar React
      await Promise.race([
        initDiskPersistence().catch(() => undefined),
        new Promise<void>(resolve => setTimeout(resolve, forceServerHydration ? 3500 : 2500)),
      ])
      // Precargar la imagen Hero LCP antes de quitar el splash para evitar recuadros grises vacíos
      const heroUrl = resolveHeroPreloadUrl()
      if (heroUrl) {
        await preloadHeroLcpImage(heroUrl, 1200)
      }
    } else {
      // Recarga habitual (F5): renderizar en 0ms y sincronizar cambios del servidor en vivo vía eventos
      void initDiskPersistence().catch(() => undefined)
    }
  } catch (err) {
    console.warn('[GastroERP] Error durante bootstrap inicial, continuando montaje:', err)
  }

  setBootStage('react-render')
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

void bootstrap()
