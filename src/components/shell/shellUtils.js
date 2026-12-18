import { useCallback } from 'react';
import { useUi } from '../../contexts/UiContext';

// t() returns the key itself when a locale has no entry. The shell adds new
// labels that only exist in en.json so far, so fall back to English text.
export function useTr() {
  const { t } = useUi();
  return useCallback((key, fallback, params) => {
    const v = t(key, params);
    if (v !== key || fallback == null) return v;
    return params ? fallback.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : fallback;
  }, [t]);
}

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat();

// 1234 → "1,234"; 12_345_678 → "12.3M". Keeps currency chips short.
export function formatAmount(n) {
  if (n == null || Number.isNaN(Number(n))) return '-';
  const v = Number(n);
  return Math.abs(v) >= 100_000 ? compact.format(v) : full.format(v);
}

// Tinted single-colour icon from a PNG in data/assets/ui (mask technique, so
// the icon follows the active theme colour).
export function maskStyle(url, color) {
  return {
    backgroundColor: color,
    maskImage: `url(${url})`,
    WebkitMaskImage: `url(${url})`,
    maskSize: 'contain',
    WebkitMaskSize: 'contain',
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
    maskPosition: 'center',
    WebkitMaskPosition: 'center',
  };
}
