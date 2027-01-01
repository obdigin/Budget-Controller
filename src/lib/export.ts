import * as XLSX from 'xlsx';
import { TRANSACTION_TYPES } from './constants.ts';
import { formatDateTR } from './format.ts';
import type { BankAccountDTO, CategoryDTO, DebtDTO, TransactionDTO } from './types.ts';

function buildTransactionRows(
  transactions: TransactionDTO[],
  accountsById: Map<number, BankAccountDTO>,
  categoriesById: Map<number, CategoryDTO>,
  debtsById: Map<number, DebtDTO>
) {
  return transactions.map((tx) => {
    const typeMeta = TRANSACTION_TYPES[tx.type];
    const acc = accountsById.get(tx.accountId);
    const toAcc = tx.toAccountId ? accountsById.get(tx.toAccountId) : null;
    const cat = tx.categoryId ? categoriesById.get(tx.categoryId) : null;
    const sub = tx.subcategoryId ? categoriesById.get(tx.subcategoryId) : null;
    const debt = tx.debtId ? debtsById.get(tx.debtId) : null;
    return {
      'Tarih': formatDateTR(tx.transactionDate),
      'İşlem Türü': typeMeta?.label ?? tx.type,
      'Tutar (TRY)': Number(tx.amount.toFixed(2)),
      'Kategori': cat?.name ?? '',
      'Alt Kategori': sub?.name ?? '',
      'Hesap': acc?.name ?? '',
      'Hedef Hesap': toAcc?.name ?? '',
      'Borç Kalemi': debt?.name ?? '',
      'Açıklama': tx.description ?? '',
      'Notlar': tx.notes ?? '',
      'Giriş Modu': tx.entryMode === 'detailed' ? 'Detaylı' : 'Hızlı',
    };
  });
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTransactionsCSV(
  transactions: TransactionDTO[],
  accountsById: Map<number, BankAccountDTO>,
  categoriesById: Map<number, CategoryDTO>,
  debtsById: Map<number, DebtDTO>,
  filename = 'velo-islemler.csv'
) {
  const rows = buildTransactionRows(transactions, accountsById, categoriesById, debtsById);
  const headers = [
    'Tarih',
    'İşlem Türü',
    'Tutar (TRY)',
    'Kategori',
    'Alt Kategori',
    'Hesap',
    'Hedef Hesap',
    'Borç Kalemi',
    'Açıklama',
    'Notlar',
    'Giriş Modu',
  ];
  const lines = [
    headers.map(escapeCsvCell).join(';'),
    ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h as keyof typeof r])).join(';')),
  ];
  // UTF-8 BOM ensures Excel opens Turkish characters (ş, ğ, ı, İ, ö, ü, ç) cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function exportTransactionsXLSX(
  transactions: TransactionDTO[],
  accountsById: Map<number, BankAccountDTO>,
  categoriesById: Map<number, CategoryDTO>,
  debtsById: Map<number, DebtDTO>,
  summaryRows: Array<Record<string, string | number>>,
  filename = 'velo-rapor.xlsx'
) {
  const wb = XLSX.utils.book_new();
  const txRows = buildTransactionRows(transactions, accountsById, categoriesById, debtsById);
  const txSheet = XLSX.utils.json_to_sheet(txRows);
  XLSX.utils.book_append_sheet(wb, txSheet, 'İşlemler');

  if (summaryRows.length > 0) {
    const sumSheet = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, sumSheet, 'Özet');
  }

  XLSX.writeFile(wb, filename);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
