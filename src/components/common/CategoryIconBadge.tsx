import React from 'react';
import { Tag } from 'lucide-react';

export interface CategoryIconData {
  icon?: string;
  iconType?: 'svg' | 'image' | 'emoji';
  iconSvg?: string;
  iconImageUrl?: string;
  iconColor?: string;
  iconBgColor?: string;
}

const ALLOWED_SVG_TAGS = new Set([
  'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon',
  'ellipse', 'g', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox', 'xmlns', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y',
  'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'fill', 'stroke',
  'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-miterlimit', 'opacity', 'fill-opacity',
  'stroke-opacity', 'transform', 'id', 'offset', 'stop-color',
  'stop-opacity', 'clip-path', 'fill-rule', 'clip-rule', 'preserveaspectratio',
]);

/**
 * Sanitizes uploaded SVG markup using a DOMParser allowlist and normalizes
 * hardcoded fills/strokes to `currentColor` so the user's chosen `iconColor`
 * tints the icon cleanly and safely (prevents SVG-based XSS).
 */
export function sanitizeCategorySvg(rawSvg: string, tintWithCurrentColor = true): string | null {
  const trimmed = (rawSvg || '').trim();
  if (!trimmed || typeof DOMParser === 'undefined') return null;

  const doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  const root = doc.documentElement;
  if (parserError || !root || root.tagName.toLowerCase() !== 'svg') {
    return null;
  }

  const sanitizeNode = (node: Element): void => {
    const children = Array.from(node.children);
    for (const child of children) {
      const tag = child.tagName.toLowerCase();
      if (!ALLOWED_SVG_TAGS.has(tag)) {
        child.remove();
        continue;
      }
      sanitizeNode(child);
    }

    const attrs = Array.from(node.attributes);
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();

      if (name.startsWith('on') || !ALLOWED_SVG_ATTRS.has(name)) {
        node.removeAttribute(attr.name);
        continue;
      }
      if (/javascript\s*:|data\s*:|expression\s*\(/i.test(val)) {
        node.removeAttribute(attr.name);
        continue;
      }
      if (name === 'clip-path' && !/^url\(\s*#[A-Za-z0-9_-]+\s*\)$/.test(val)) {
        node.removeAttribute(attr.name);
        continue;
      }

      if (
        tintWithCurrentColor &&
        (name === 'fill' || name === 'stroke') &&
        !/^(none|transparent|currentcolor|url\(#)/i.test(val)
      ) {
        node.setAttribute(attr.name, 'currentColor');
      }
    }
  };

  sanitizeNode(root);
  root.setAttribute('width', '100%');
  root.setAttribute('height', '100%');
  root.setAttribute('aria-hidden', 'true');

  return new XMLSerializer().serializeToString(root);
}

interface CategoryIconBadgeProps {
  category?: CategoryIconData | null;
  alt?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CategoryIconBadgeProps['size']>, { box: string; inner: string; text: string }> = {
  xs: { box: 'w-5 h-5 rounded-md', inner: 'w-3.5 h-3.5', text: 'text-xs' },
  sm: { box: 'w-6 h-6 rounded-lg', inner: 'w-4 h-4', text: 'text-sm' },
  md: { box: 'w-9 h-9 rounded-xl', inner: 'w-5 h-5', text: 'text-base' },
  lg: { box: 'w-11 h-11 rounded-2xl', inner: 'w-6 h-6', text: 'text-xl' },
};

export const CategoryIconBadge: React.FC<CategoryIconBadgeProps> = ({
  category,
  alt = '',
  size = 'sm',
  className = '',
}) => {
  const s = SIZE_CLASSES[size];
  const bg = category?.iconBgColor && category.iconBgColor !== 'transparent' ? category.iconBgColor : undefined;
  const fg = category?.iconColor || 'currentColor';

  // 1. Custom SVG icon with chosen color & background
  if (category?.iconType === 'svg' && category.iconSvg) {
    const safeSvg = sanitizeCategorySvg(category.iconSvg, true);
    if (safeSvg) {
      return (
        <span
          style={{ backgroundColor: bg, color: fg }}
          className={`inline-flex items-center justify-center shrink-0 overflow-hidden ${s.box} ${className}`}
        >
          <span
            className={`${s.inner} flex items-center justify-center [&>svg]:w-full [&>svg]:h-full`}
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
        </span>
      );
    }
  }

  // 2. Custom PNG / Image icon with optional background
  if (category?.iconType === 'image' && category.iconImageUrl) {
    return (
      <span
        style={{ backgroundColor: bg }}
        className={`inline-flex items-center justify-center shrink-0 overflow-hidden ${s.box} ${className}`}
      >
        <img
          src={category.iconImageUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          className={`${bg ? `${s.inner} object-contain` : 'w-full h-full object-contain'}`}
        />
      </span>
    );
  }

  // 3. Legacy emoji fallback (if an older category still has an emoji)
  if (category?.icon && category.icon.trim()) {
    return (
      <span
        aria-hidden="true"
        style={bg ? { backgroundColor: bg } : undefined}
        className={`inline-flex items-center justify-center shrink-0 leading-none ${bg ? s.box : ''} ${s.text} ${className}`}
      >
        {category.icon}
      </span>
    );
  }

  // 4. Clean neutral vector fallback (no emoji)
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: bg, color: fg }}
      className={`inline-flex items-center justify-center shrink-0 ${s.box} ${className}`}
    >
      <Tag className={s.inner} />
    </span>
  );
};
