/** Site-wide theme override (auto follows the OS). Stored per browser. */
export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'plokmin:theme';

export function getTheme(): Theme {
  const t = localStorage.getItem(KEY);
  return t === 'light' || t === 'dark' ? t : 'auto';
}

export function setTheme(theme: Theme): void {
  if (theme === 'auto') {
    localStorage.removeItem(KEY);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(KEY, theme);
    document.documentElement.dataset.theme = theme;
  }
  window.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
}

export function applySavedTheme(): void {
  const t = getTheme();
  if (t !== 'auto') document.documentElement.dataset.theme = t;
}
