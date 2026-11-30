import { currencySymbol } from './currency';

export function money(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return currencySymbol() + ' ' + n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(',', '.');
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso + (iso.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}