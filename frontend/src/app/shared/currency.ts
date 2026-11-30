import { computed, signal } from '@angular/core';

export type CurrencyCode = 'ZAR' | 'USD';

const KEY = 'db-currency';
const read = (): CurrencyCode => {
  try {
    return localStorage.getItem(KEY) === 'USD' ? 'USD' : 'ZAR';
  } catch {
    return 'ZAR';
  }
};

/** The company's currency. Set it after login (from /me) and after saving Settings. */
export const currencyCode = signal<CurrencyCode>(read());
export const currencySymbol = computed(() => (currencyCode() === 'USD' ? '$' : 'R'));

export function setCurrency(code: string | null | undefined) {
  const c: CurrencyCode = code === 'USD' ? 'USD' : 'ZAR';
  currencyCode.set(c);
  try {
    localStorage.setItem(KEY, c);
  } catch {
    /* private mode: keep in memory only */
  }
}
