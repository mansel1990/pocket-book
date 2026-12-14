/** Indian grouping: lakhs from ₹1L, thousands from ₹10K, paise already rounded away. */
export function formatInr(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  if (abs >= 100000) {
    const lakhs = (abs / 100000).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}₹${lakhs}L`;
  }
  if (abs >= 10000) return `${sign}₹${Math.round(abs / 1000)}K`;
  return `${sign}₹${abs.toLocaleString('en-IN')}`;
}

export function payeeNorm(value: string): string {
  const text = value.normalize('NFKC').toUpperCase();
  return text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthName(month: string): string {
  return MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
}

export function shortMonth(month: string): string {
  return SHORT[Number(month.slice(5, 7)) - 1] ?? month;
}

export function shortDate(day: string): string {
  return `${Number(day.slice(8, 10))} ${shortMonth(day.slice(0, 7))}`;
}

export function rangeLabel(from: string, to: string): string {
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return `${monthName(from.slice(0, 7))} ${Number(from.slice(8, 10))}–${Number(to.slice(8, 10))}`;
  }
  return `${shortDate(from)} – ${shortDate(to)}`;
}

export function spanLabel(months: string[]): string {
  if (months.length === 0) return '';
  if (months.length === 1) return shortMonth(months[0]);
  return `${shortMonth(months[0])}–${shortMonth(months[months.length - 1])}`;
}
