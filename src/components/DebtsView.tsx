import { useState } from 'react';
import { AlertTriangle, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { DEBT_TYPE_LABELS, type DebtType, type TransactionType } from '../lib/constants.ts';
import {
  formatDateTR,
  formatPercent,
  formatTRY,
  parseTurkishAmountInput,
  todayIstanbulISO,
} from '../lib/format.ts';
import type { DebtDTO, FinanceStateDTO } from '../lib/types.ts';

interface DebtsViewProps {
  state: FinanceStateDTO;
  onCreateDebt: (payload: {
    name: string;
    institution: string;
    debtType: DebtType;
    initialPrincipal: number;
    principalConfirmed: boolean;
    monthlyInterestRate: number;
    plannedMonthlyPayment: number;
    paymentDueDay?: number | null;
    linkedAccountId?: number | null;
    startDate?: string;
    notes?: string | null;
  }) => Promise<void>;
  onUpdateDebt: (
    id: number,
    payload: {
      name: string;
      institution: string;
      debtType: DebtType;
      initialPrincipal: number;
      principalConfirmed: boolean;
      monthlyInterestRate: number;
      plannedMonthlyPayment: number;
      paymentDueDay?: number | null;
      linkedAccountId?: number | null;
      startDate?: string;
      notes?: string | null;
      isActive?: boolean;
    }
  ) => Promise<void>;
  onDeleteDebt: (id: number) => Promise<void>;
  onQuickDebtTransaction: (debtId: number, type: TransactionType, accountId?: number | null) => void;
}

export function DebtsView({
  state,
  onCreateDebt,
  onUpdateDebt,
  onDeleteDebt,
  onQuickDebtTransaction,
}: DebtsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DebtDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DebtDTO | null>(null);
  const [expandedDebtId, setExpandedDebtId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [debtType, setDebtType] = useState<DebtType>('kmh');
  const [principalInput, setPrincipalInput] = useState('0,00');
  const [interestInput, setInterestInput] = useState('0,00');
  const [plannedInput, setPlannedInput] = useState('0,00');
  const [dueDayInput, setDueDayInput] = useState('');
  const [linkedAccountId, setLinkedAccountId] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setInstitution('');
    setDebtType('kmh');
    setPrincipalInput('');
    setInterestInput('0,00');
    setPlannedInput('0,00');
    setDueDayInput('');
    setLinkedAccountId(state.accounts[0]?.id ?? 0);
    setNotes('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (d: DebtDTO) => {
    setEditing(d);
    setName(d.name);
    setInstitution(d.institution);
    setDebtType(d.debtType);
    setPrincipalInput(d.initialPrincipal.toFixed(2).replace('.', ','));
    setInterestInput(d.monthlyInterestRate.toFixed(2).replace('.', ','));
    setPlannedInput(d.plannedMonthlyPayment.toFixed(2).replace('.', ','));
    setDueDayInput(d.paymentDueDay ? String(d.paymentDueDay) : '');
    setLinkedAccountId(d.linkedAccountId ?? 0);
    setNotes(d.notes ?? '');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const initialPrincipal = parseTurkishAmountInput(principalInput || '0');
    const monthlyInterestRate = parseTurkishAmountInput(interestInput || '0');
    const plannedMonthlyPayment = parseTurkishAmountInput(plannedInput || '0');
    const paymentDueDay = dueDayInput.trim() ? Number(dueDayInput) : null;

    if (!Number.isFinite(initialPrincipal) || initialPrincipal < 0) {
      setError('Geçerli bir başlangıç anaparası girin.');
      return;
    }
    if (!Number.isFinite(monthlyInterestRate) || monthlyInterestRate < 0 || monthlyInterestRate > 100) {
      setError('Aylık faiz oranı %0 ile %100 arasında olmalıdır.');
      return;
    }
    if (!Number.isFinite(plannedMonthlyPayment) || plannedMonthlyPayment < 0) {
      setError('Planlanan aylık ödeme geçersiz.');
      return;
    }
    if (paymentDueDay !== null && (!Number.isInteger(paymentDueDay) || paymentDueDay < 1 || paymentDueDay > 31)) {
      setError('Ödeme günü 1 ile 31 arasında olmalıdır.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        institution: institution.trim(),
        debtType,
        initialPrincipal,
        principalConfirmed: true,
        monthlyInterestRate,
        plannedMonthlyPayment,
        paymentDueDay,
        linkedAccountId: linkedAccountId || null,
        startDate: editing?.startDate ?? todayIstanbulISO(),
        notes: notes.trim() || null,
        isActive: editing?.isActive ?? true,
      };
      if (editing) {
        await onUpdateDebt(editing.id, payload);
      } else {
        await onCreateDebt(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Borç kalemi kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const activeDebts = state.debts.filter((d) => d.isActive);
  const totalActualDebt = activeDebts.reduce((s, d) => s + d.remainingPrincipal, 0);
  const totalPrincipalPaid = activeDebts.reduce((s, d) => s + d.totalPrincipalPaid, 0);
  const totalInterestPaid = activeDebts.reduce((s, d) => s + d.totalInterestPaid, 0);
  const totalEstimatedNextMonthInterest = activeDebts.reduce(
    (s, d) => s + d.estimatedNextMonthInterest,
    0
  );

  return (
    <div className="space-y-6">
      {/* Debt KPI Strip: Clearly separates actual vs projected */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Gerçek Kalan Borç</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-rose-400">
            {formatTRY(totalActualDebt)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">Güncel anapara bakiyesi</p>
        </div>

        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Ödenen Anapara</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-emerald-400">
            {formatTRY(totalPrincipalPaid)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">Faiz hariç gerçek düşüş</p>
        </div>

        <div className="fx-panel rounded-3xl p-5">
          <p className="text-xs text-[#94A3B8]">Ödenen Faiz (Gerçek)</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-amber-400">
            {formatTRY(totalInterestPaid)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">Ayrı takip edilen finansman</p>
        </div>

        <div className="fx-bank-card-yk rounded-3xl p-5">
          <p className="text-xs text-[#38BDF8]">Tahmini Aylık Faiz</p>
          <p className="mt-2 text-lg sm:text-2xl font-mono font-semibold tabular-nums text-amber-300">
            {formatTRY(totalEstimatedNextMonthInterest)}
          </p>
          <p className="mt-1 text-[11px] text-[#94A3B8]">Projeksiyon (gerçek borca dahil değil)</p>
        </div>
      </section>

      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-semibold text-white">Borç Kalemleri</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            KMH, kredi kartı ve kredilerinizde anapara ve faiz ayrı kaydedilir.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Borç Ekle
        </button>
      </div>

      {state.debts.length === 0 ? (
        <div className="fx-panel rounded-3xl p-12 text-center">
          <p className="text-sm text-[#94A3B8]">Henüz kayıtlı bir borç kalemi bulunmuyor.</p>
          <p className="text-xs text-[#64748B] mt-1">
            KMH, kredi kartı veya kredi ekleyerek faiz ve tahmini kapanış tarihini takip edebilirsiniz.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 min-h-[44px] px-5 rounded-xl fx-btn-ghost text-xs font-medium text-[#38BDF8] inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            İlk Borç Kalemini Ekle
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {state.debts.map((debt) => {
            const isExpanded = expandedDebtId === debt.id;
            return (
              <div key={debt.id} className="fx-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-display font-semibold text-white">{debt.name}</h3>
                      <span className="text-xs text-[#475569]">·</span>
                      <span className="text-xs text-[#94A3B8]">
                        {debt.institution} · {DEBT_TYPE_LABELS[debt.debtType]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Aylık faiz: <span className="font-mono text-[#CBD5E1]">{formatPercent(debt.monthlyInterestRate)}</span>
                      {debt.paymentDueDay ? ` · Ödeme günü: Ayın ${debt.paymentDueDay}. günü` : ''}
                      {` · Planlanan ödeme: ${formatTRY(debt.plannedMonthlyPayment)}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 self-end sm:self-start">
                    <button
                      type="button"
                      onClick={() => openEdit(debt)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.08]"
                      title="Düzenle"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(debt)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-rose-400 hover:bg-rose-500/10"
                      title="Sil"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-white/[0.07]">
                  <div>
                    <p className="text-[11px] text-[#64748B]">Kalan Anapara</p>
                    <p className="mt-1 text-lg font-mono font-semibold tabular-nums text-rose-400">
                      {formatTRY(debt.remainingPrincipal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">Ödenen Anapara</p>
                    <p className="mt-1 text-base font-mono font-medium tabular-nums text-emerald-400">
                      {formatTRY(debt.totalPrincipalPaid)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64748B]">Ödenen Faiz</p>
                    <p className="mt-1 text-base font-mono font-medium tabular-nums text-amber-400">
                      {formatTRY(debt.totalInterestPaid)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#38BDF8]">Tahmini Bitiş</p>
                    <p className="mt-1 text-base font-mono font-medium tabular-nums text-white">
                      {debt.payoff.status === 'paid_off'
                        ? 'Kapandı'
                        : debt.payoff.status === 'payable' && debt.payoff.estimatedPayoffDate
                          ? `${formatDateTR(debt.payoff.estimatedPayoffDate)} (${debt.payoff.monthsToPayoff} ay)`
                          : debt.payoff.status === 'insufficient_payment'
                            ? 'Yetersiz Ödeme'
                            : 'Plan Girilmedi'}
                    </p>
                  </div>
                </div>

                {debt.payoff.status === 'insufficient_payment' && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 flex items-center gap-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Planlanan aylık ödeme ({formatTRY(debt.plannedMonthlyPayment)}), güncel tahmini aylık faizi (
                      {formatTRY(debt.payoff.monthlyInterestNow)}) karşılamadığı için kapanış tarihi hesaplanamıyor.
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onQuickDebtTransaction(debt.id, 'debt_principal', debt.linkedAccountId)}
                      className="min-h-[38px] px-3.5 rounded-xl fx-btn-ghost text-xs font-medium text-sky-300 whitespace-nowrap"
                    >
                      Anapara Öde
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickDebtTransaction(debt.id, 'interest', debt.linkedAccountId)}
                      className="min-h-[38px] px-3.5 rounded-xl fx-btn-ghost text-xs font-medium text-amber-300 whitespace-nowrap"
                    >
                      Faiz İşle
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickDebtTransaction(debt.id, 'debt_draw', debt.linkedAccountId)}
                      className="min-h-[38px] px-3.5 rounded-xl fx-btn-ghost text-xs font-medium text-orange-300 whitespace-nowrap"
                    >
                      Borç Kullan
                    </button>
                  </div>

                  {debt.payoff.schedule.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedDebtId(isExpanded ? null : debt.id)}
                      className="text-xs font-medium text-[#38BDF8] hover:text-[#7DD3FC] whitespace-nowrap"
                    >
                      {isExpanded ? 'Projeksiyonu Gizle' : 'Projeksiyon Grafiğini Göster'}
                    </button>
                  )}
                </div>

                {isExpanded && debt.payoff.schedule.length > 0 && (
                  <div className="pt-4 border-t border-white/[0.07] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#38BDF8]">
                        Tahmini Ödeme Planı (Projeksiyon)
                      </span>
                      <span className="font-mono text-[#94A3B8]">
                        Toplam tahmini faiz: {formatTRY(debt.payoff.totalProjectedInterest)}
                      </span>
                    </div>
                    <div className="h-[200px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={debt.payoff.schedule} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" vertical={false} />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: '#64748B', fontSize: 10 }}
                            axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                            tickLine={false}
                          />
                          <YAxis
                            tick={{ fill: '#64748B', fontSize: 10 }}
                            axisLine={false}
                            tickLine={false}
                            width={56}
                            tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}b` : String(v))}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'rgba(10, 14, 22, 0.94)',
                              border: '1px solid rgba(255,255,255,0.12)',
                              borderRadius: '12px',
                              fontSize: '12px',
                            }}
                            formatter={(value: unknown) => [formatTRY(Number(value ?? 0)), 'Tahmini Kalan']}
                          />
                          <Area
                            type="monotone"
                            dataKey="projectedBalance"
                            stroke="#38BDF8"
                            fill="#38BDF8"
                            fillOpacity={0.14}
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Debt Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center fx-modal-backdrop sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl fx-modal-surface p-6 pb-safe fx-enter">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/[0.08]">
              <h3 className="text-lg font-display font-semibold text-white">
                {editing ? 'Borç Kalemini Düzenle' : 'Yeni Borç Kalemi'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">Borç Adı</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn. İş Bankası KMH"
                  className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Banka / Kurum</label>
                  <input
                    type="text"
                    required
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Örn. İş Bankası"
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Borç Türü</label>
                  <select
                    value={debtType}
                    onChange={(e) => setDebtType(e.target.value as DebtType)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                  >
                    {(Object.keys(DEBT_TYPE_LABELS) as DebtType[]).map((t) => (
                      <option key={t} value={t} className="bg-[#0B1018]">
                        {DEBT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Başlangıç Anaparası (TRY)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={principalInput}
                    onChange={(e) => setPrincipalInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Aylık Faiz Oranı (%)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={interestInput}
                    onChange={(e) => setInterestInput(e.target.value)}
                    placeholder="Örn. 4,25"
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Planlanan Aylık Ödeme (TRY)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={plannedInput}
                    onChange={(e) => setPlannedInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#94A3B8]">Ödeme Günü (1-31)</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={dueDayInput}
                    onChange={(e) => setDueDayInput(e.target.value)}
                    placeholder="Örn. 15"
                    className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">Bağlı Banka Hesabı (Opsiyonel)</label>
                <select
                  value={linkedAccountId}
                  onChange={(e) => setLinkedAccountId(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 rounded-xl fx-input text-sm"
                >
                  <option value={0} className="bg-[#0B1018]">Seçilmedi</option>
                  {state.accounts.map((a) => (
                    <option key={a.id} value={a.id} className="bg-[#0B1018]">
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#94A3B8]">Notlar (Opsiyonel)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl fx-input text-sm resize-none"
                />
              </div>

              {error && (
                <p className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl fx-btn-ghost text-xs font-medium"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl fx-btn-primary text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'Kaydediliyor...' : 'Kaydet'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Borç Kalemini Sil"
        description={
          pendingDelete
            ? `"${pendingDelete.name}" borç kalemi silinecektir. Geçmiş banka işlemleri silinmez, yalnızca borç bağlantısı kaldırılır.`
            : ''
        }
        confirmLabel="Evet, Sil"
        onConfirm={async () => {
          if (!pendingDelete) return;
          await onDeleteDebt(pendingDelete.id);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
