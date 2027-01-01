export type TransactionType =
  | 'expense'
  | 'income'
  | 'transfer'
  | 'debt_principal'
  | 'interest'
  | 'refund'
  | 'debt_draw';

export type AccountType = 'checking' | 'savings' | 'credit_card' | 'cash' | 'overdraft';

export type DebtType = 'kmh' | 'credit_card' | 'loan' | 'other';

export interface TransactionTypeMeta {
  value: TransactionType;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  bgTint: string;
  sign: '+' | '-' | '⇄' | '↘' | '↗';
}

export const TRANSACTION_TYPES: Record<TransactionType, TransactionTypeMeta> = {
  expense: {
    value: 'expense',
    label: 'Gider',
    shortLabel: 'Gider',
    description: 'Hesap bakiyesini ve bütçeyi azaltır.',
    color: 'text-red-400',
    bgTint: 'bg-red-500/10 text-red-400',
    sign: '-',
  },
  income: {
    value: 'income',
    label: 'Gelir',
    shortLabel: 'Gelir',
    description: 'Alıcı hesap bakiyesini ve aylık geliri artırır.',
    color: 'text-emerald-400',
    bgTint: 'bg-emerald-500/10 text-emerald-400',
    sign: '+',
  },
  transfer: {
    value: 'transfer',
    label: 'Hesaplar arası transfer',
    shortLabel: 'Transfer',
    description: 'Kaynak hesabı azaltır, hedef hesabı artırır. Gelir/gider sayılmaz.',
    color: 'text-sky-400',
    bgTint: 'bg-sky-500/10 text-sky-400',
    sign: '⇄',
  },
  debt_principal: {
    value: 'debt_principal',
    label: 'Borç anapara ödemesi',
    shortLabel: 'Anapara Ödemesi',
    description: 'Hesap bakiyesini ve borç anaparasını aynı anda azaltır.',
    color: 'text-blue-400',
    bgTint: 'bg-blue-500/10 text-blue-400',
    sign: '↘',
  },
  interest: {
    value: 'interest',
    label: 'Faiz gideri',
    shortLabel: 'Faiz Gideri',
    description: 'Finansal gider olarak sayılır, anaparayı düşürmez.',
    color: 'text-amber-400',
    bgTint: 'bg-amber-500/10 text-amber-400',
    sign: '-',
  },
  refund: {
    value: 'refund',
    label: 'İade',
    shortLabel: 'İade',
    description: 'Hesap bakiyesini artırır, ilgili gideri geri alır.',
    color: 'text-teal-400',
    bgTint: 'bg-teal-500/10 text-teal-400',
    sign: '+',
  },
  debt_draw: {
    value: 'debt_draw',
    label: 'Borç kullanımı',
    shortLabel: 'Borç Kullanımı',
    description: 'Hesap bakiyesini ve toplam borç anaparasını birlikte artırır.',
    color: 'text-orange-400',
    bgTint: 'bg-orange-500/10 text-orange-400',
    sign: '↗',
  },
};

export const TRANSACTION_TYPE_LIST: TransactionTypeMeta[] = [
  TRANSACTION_TYPES.expense,
  TRANSACTION_TYPES.income,
  TRANSACTION_TYPES.transfer,
  TRANSACTION_TYPES.debt_principal,
  TRANSACTION_TYPES.interest,
  TRANSACTION_TYPES.refund,
  TRANSACTION_TYPES.debt_draw,
];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Vadesiz Hesap',
  savings: 'Vadeli / Birikim',
  credit_card: 'Kredi Kartı',
  cash: 'Nakit',
  overdraft: 'KMH / Ek Hesap',
};

export const DEBT_TYPE_LABELS: Record<DebtType, string> = {
  kmh: 'KMH (Ek Hesap)',
  credit_card: 'Kredi Kartı Borcu',
  loan: 'Kredi',
  other: 'Diğer Borç',
};

export const DEFAULT_EXPENSE_CATEGORIES: Array<{ name: string; color: string }> = [
  { name: 'Konut ve Aidat', color: '#38BDF8' },
  { name: 'Elektrik ve Faturalar', color: '#60A5FA' },
  { name: 'Gıda ve Mutfak', color: '#22C55E' },
  { name: 'Sağlık', color: '#14B8A6' },
  { name: 'Giyim', color: '#A78BFA' },
  { name: 'Eğitim', color: '#818CF8' },
  { name: 'Sigara', color: '#F97316' },
  { name: 'Alkol', color: '#FB923C' },
  { name: 'Kahve ve Dışarıda Tüketim', color: '#FBBF24' },
  { name: 'Sosyal Yaşam ve Eğlence', color: '#E879F9' },
  { name: 'Kumar', color: '#EF4444' },
  { name: 'Ulaşım', color: '#0EA5E9' },
  { name: 'Kredi ve Borç Ödemeleri', color: '#F43F5E' },
  { name: 'Banka Faizleri', color: '#D97706' },
  { name: 'Diğer', color: '#64748B' },
];

export const DEFAULT_INCOME_CATEGORIES: Array<{ name: string; color: string }> = [
  { name: 'Maaş', color: '#22C55E' },
  { name: 'Ek Gelir', color: '#10B981' },
  { name: 'Prim', color: '#34D399' },
  { name: 'Yatırım Geliri', color: '#38BDF8' },
  { name: 'Diğer Gelirler', color: '#94A3B8' },
];

export const MAX_BANK_ACCOUNTS = 8;

export const POPULAR_TURKISH_BANKS = [
  'Garanti BBVA',
  'Akbank',
  'Ziraat Bankası',
  'QNB',
  'Enpara',
  'VakıfBank',
  'Halkbank',
  'TEB',
  'DenizBank',
];

export const DEFAULT_INITIAL_ACCOUNTS = [
  {
    name: 'Yapı Kredi – Maaş Hesabı',
    bank: 'Yapı Kredi',
    accountType: 'checking' as AccountType,
  },
  {
    name: 'Yapı Kredi – Kredi Kartı',
    bank: 'Yapı Kredi',
    accountType: 'credit_card' as AccountType,
  },
  {
    name: 'İş Bankası – Maaş Hesabı',
    bank: 'İş Bankası',
    accountType: 'checking' as AccountType,
  },
  {
    name: 'İş Bankası – Kredi Kartı',
    bank: 'İş Bankası',
    accountType: 'credit_card' as AccountType,
  },
];

export const TURKISH_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export const TURKISH_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];
