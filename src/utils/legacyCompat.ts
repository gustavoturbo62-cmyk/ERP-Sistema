/**
 * Polyfills mínimos para navegadores y sistemas operativos antiguos
 * (Chrome 75–89 en Windows 7 / Android 7–9, Safari 13–14 en iOS antiguo, o contextos HTTP LAN).
 * Se ejecuta al inicio de main.tsx antes de montar React.
 */
export function installLegacyCompat(): void {
  if (typeof globalThis === 'undefined') return;

  // 1. crypto.randomUUID (falta en HTTP LAN y en Chrome < 92 / Safari < 15.4)
  try {
    const g = globalThis as unknown as {
      crypto?: {
        randomUUID?: () => string;
        getRandomValues?: (arr: Uint8Array) => Uint8Array;
      };
    };
    if (g.crypto && typeof g.crypto.randomUUID !== 'function') {
      g.crypto.randomUUID = function randomUUIDFallback(): string {
        const bytes = new Uint8Array(16);
        if (typeof g.crypto?.getRandomValues === 'function') {
          g.crypto.getRandomValues(bytes);
        } else {
          for (let i = 0; i < 16; i += 1) {
            bytes[i] = Math.floor(Math.random() * 256);
          }
        }
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
        return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex
          .slice(6, 8)
          .join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
      };
    }
  } catch {
    // ignore
  }

  // 2. Object.hasOwn (Chrome < 93 / Safari < 15.4)
  try {
    const objCtor = Object as unknown as {
      hasOwn?: (target: object, key: PropertyKey) => boolean;
    };
    if (typeof objCtor.hasOwn !== 'function') {
      objCtor.hasOwn = function hasOwnFallback(target: object, key: PropertyKey): boolean {
        if (target === null || target === undefined) return false;
        return Object.prototype.hasOwnProperty.call(Object(target), key);
      };
    }
  } catch {
    // ignore
  }

  // 3. Array.prototype.at (Chrome < 92 / Safari < 15.4)
  try {
    if (typeof Array.prototype.at !== 'function') {
      Object.defineProperty(Array.prototype, 'at', {
        value: function arrayAtFallback<T>(this: T[], index: number): T | undefined {
          const len = this.length;
          const rel = Math.trunc(index) || 0;
          const k = rel >= 0 ? rel : len + rel;
          if (k < 0 || k >= len) return undefined;
          return this[k];
        },
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }
  } catch {
    // ignore
  }

  // 4. structuredClone (Chrome < 98 / Safari < 15.4)
  try {
    const g = globalThis as unknown as {
      structuredClone?: <T>(value: T) => T;
    };
    if (typeof g.structuredClone !== 'function') {
      g.structuredClone = function structuredCloneFallback<T>(value: T): T {
        if (value === null || typeof value !== 'object') return value;
        if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
        return JSON.parse(JSON.stringify(value)) as T;
      };
    }
  } catch {
    // ignore
  }
}
