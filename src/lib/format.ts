import { TURKISH_MONTHS, TURKISH_MONTHS_SHORT } from './constants.ts';

const ISTANBUL_TZ = 'Europe/Istanbul';

const tryFormatter = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const tryCompactFormatter = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const percentFormatter = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatTRY(value: number | string | null | undefined, compact = false): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return tryFormatter.format(0);
  return compact ? tryCompactFormatter.format(num) : tryFormatter.format(num);
}

export function formatSignedTRY(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num === 0) return formatTRY(0);
  return `${num > 0 ? '+' : '-'}${formatTRY(Math.abs(num))}`;
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '%0,0';
  return `%${percentFormatter.format(value)}`;
}

/**
 * Formats YYYY-MM-DD as DD.MM.YYYY
 */
export function formatDateTR(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${d}.${m}.${y}`;
}

/**
 * Formats ISO timestamp string in Europe/Istanbul as DD.MM.YYYY HH:mm
 */
export function formatDateTimeTR(iso: string | Date | null | undefined): string {
  if (!iso) return '-';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('tr-TR', {
    timeZone: ISTANBUL_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Returns today's date in Europe/Istanbul timezone as YYYY-MM-DD
 */
export function todayIstanbulISO(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2027';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function currentIstanbulPeriod(): { year: number; month: number } {
  const iso = todayIstanbulISO();
  const [y, m] = iso.split('-').map(Number);
  return { year: y, month: m };
}

export function formatMonthLabel(year: number, month: number, short = false): string {
  const list = short ? TURKISH_MONTHS_SHORT : TURKISH_MONTHS;
  const name = list[month - 1] ?? '';
  return short ? `${name} ${String(year).slice(-2)}` : `${name} ${year}`;
}

export function shiftPeriod(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12 + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function periodBounds(year: number, month: number): { start: string; end: string } {
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function parseTurkishAmountInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s/g, '');
  if (!cleaned) return NaN;
  // Support both "1.250,50" (Turkish) and "1250.50" (standard)
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      return Number(cleaned.replace(/\./g, '').replace(',', '.'));
    }
    return Number(cleaned.replace(/,/g, ''));
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.'));
  }
  return Number(cleaned);
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}
