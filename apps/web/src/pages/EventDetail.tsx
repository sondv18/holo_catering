// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết tiệc: thông tin + báo giá, thu tiền (cọc, thanh toán, hoàn), phân bếp/đội/xe, thực hiện (bước, mâm phát sinh,
// hao hụt, thiếu hỏng), chi phí + lãi, nguyên liệu cần mua, lịch sử thao tác. Nút theo trạng thái và quyền.
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Printer, Trash2 } from 'lucide-react';
import {
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
  INCIDENT_KINDS,
  INCIDENT_KIND_LABELS,
  PAYMENT_KINDS,
  PAYMENT_KIND_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  RESOURCE_KIND_LABELS,
  STEP_LABELS,
  type CostCategory,
  type EventDto,
  type IncidentKind,
  type PaymentKind,
  type PayMethod,
  type PurchasePlanDto,
  type ResourceDto,
} from '@ca/shared';
import { api, ApiError, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtNum, fmtVnd } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { printEvent } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, cx, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea } from '../components/ui.tsx';
import { StatusBadge } from '../components/catering.tsx';
import { EventForm } from '../components/EventForm.tsx';

type Tab = 'info' | 'pay' | 'assign' | 'run' | 'cost' | 'purchase' | 'history';
type Dialog = null | 'edit' | 'contract' | 'confirm' | 'cancel' | 'discount' | 'pay' | 'incident' | 'cost' | 'accept' | 'settle' | 'assign';

const ACTION_LABELS: Record<string, string> = {
  'event.create': 'Nhận tiệc',
  'event.update': 'Sửa tiệc',
  'event.discount': 'Giảm giá',
  'event.contract': 'Ký hợp đồng',
  'event.confirm': 'Chốt số lượng',
  'event.cancel': 'Hủy tiệc',
  'event.assign': 'Phân công',
  'event.unassign': 'Bỏ phân công',
  'event.step': 'Xong bước',
  'event.step_undo': 'Bỏ đánh dấu bước',
  'event.incident': 'Ghi phát sinh',
  'event.accept': 'Nghiệm thu',
  'event.cost': 'Ghi chi phí',
  'event.cost_estimate': 'Ghi chi phí dự toán',
  'event.settle': 'Quyết toán',
  'payment.deposit': 'Thu cọc',
  'payment.payment': 'Thu tiền',
  'payment.refund': 'Hoàn tiền',
};

const PIPELINE = ['quote', 'contract', 'confirmed', 'done', 'settled'] as const;
const PIPE_LABELS: Record<(typeof PIPELINE)[number], string> = { quote: 'Báo giá', contract: 'Hợp đồng', confirmed: 'Chốt số lượng', done: 'Nghiệm thu', settled: 'Quyết toán' };

export default function EventDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['event', id], queryFn: () => api.get<EventDto>(`/events/${id}`) });
  const [tab, setTab] = useState<Tab>('info');
  const [dlg, setDlg] = useState<Dialog>(null);
  const e = q.data;
  if (q.error) return <Empty title={errMsg(q.error)} />;
  if (!e) return <Loading />;

  const setEvent = (x: EventDto) => {
    qc.setQueryData(['event', id], x);
    void qc.invalidateQueries({ queryKey: ['events'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  /** Gọi API thao tác trên tiệc; thành công thì cập nhật màn hình và đóng hộp thoại. */
  const act = async (path: string, body: unknown, method: 'post' | 'del' = 'post') => {
    const r = method === 'del' ? await api.del<EventDto>(`/events/${id}${path}`) : await api.post<EventDto>(`/events/${id}${path}`, body);
    setEvent(r);
    setDlg(null);
    toast(t('Đã lưu'));
    return r;
  };

  const st = e.status;
  const open = !['settled', 'cancelled'].includes(st);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'info', label: t('Thông tin & báo giá') },
    { id: 'pay', label: t('Thu tiền') },
    { id: 'assign', label: t('Phân công') },
    { id: 'run', label: t('Thực hiện') },
    { id: 'cost', label: t('Chi phí & lãi') },
    { id: 'purchase', label: t('Nguyên liệu') },
    { id: 'history', label: t('Lịch sử') },
  ];

  return (
    <div>
      <PageHeader
        back={
          <Link to="/events" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
            <ArrowLeft size={14} /> {t('Danh sách tiệc')}
          </Link>
        }
        title={e.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span>{e.code}</span>
            <StatusBadge status={st} />
            <span>
              {fmtDateTime(e.startAt)} – {fmtDateTime(e.endAt)}
            </span>
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2" data-tour="event-actions">
            {st === 'quote' && can('event.manage') && <Button onClick={() => setDlg('contract')}>{t('Ký hợp đồng')}</Button>}
            {st === 'contract' && can('event.manage') && <Button onClick={() => setDlg('confirm')}>{t('Chốt số lượng')}</Button>}
            {st === 'confirmed' && can('cost.manage') && (
              <Button disabled={!e.steps.some((s) => s.step === 'serve' && s.doneAt)} title={e.steps.some((s) => s.step === 'serve' && s.doneAt) ? undefined : t('Chưa xong bước phục vụ, chưa nghiệm thu được')} onClick={() => setDlg('accept')}>
                {t('Nghiệm thu')}
              </Button>
            )}
            {st === 'done' && can('cost.manage') && <Button onClick={() => setDlg('settle')}>{t('Quyết toán')}</Button>}
            {(['quote', 'contract'].includes(st) || (st === 'confirmed' && can('event.override'))) && can('event.manage') && (
              <Button variant="outline" onClick={() => setDlg('edit')}>
                {t('Sửa')}
              </Button>
            )}
            <Button variant="outline" data-print-action={st === 'quote' ? 'quote' : ['done', 'settled'].includes(st) ? 'settle' : 'contract'} onClick={() => void printEvent(e.id, st === 'quote' ? 'quote' : ['done', 'settled'].includes(st) ? 'settle' : 'contract')}>
              <Printer size={16} /> {st === 'quote' ? t('In báo giá') : ['done', 'settled'].includes(st) ? t('In quyết toán') : t('In hợp đồng')}
            </Button>
            {['quote', 'contract', 'confirmed'].includes(st) && can('event.cancel') && (
              <Button variant="ghost" className="text-red-600" onClick={() => setDlg('cancel')}>
                {t('Hủy tiệc')}
              </Button>
            )}
          </div>
        }
      />

      {st !== 'cancelled' ? (
        <ol className="mb-4 flex flex-wrap gap-1 text-xs" data-tour="event-pipeline">
          {PIPELINE.map((p, i) => {
            const reached = PIPELINE.indexOf(st as (typeof PIPELINE)[number]) >= i;
            return (
              <li key={p} className={cx('flex items-center gap-1 rounded-full px-3 py-1 font-semibold', reached ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>
                {reached && <Check size={12} />} {t(PIPE_LABELS[p])}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {t('Đã hủy lúc {at}. Lý do: {reason}', { at: fmtDateTime(e.cancelledAt), reason: e.cancelReason })}
        </div>
      )}

      <Tabs value={tab} onChange={setTab} items={tabs} />
      {tab === 'info' && <InfoTab e={e} onDiscount={can('event.price') && !['done', 'settled', 'cancelled'].includes(st) ? () => setDlg('discount') : undefined} />}
      {tab === 'pay' && <PayTab e={e} onAdd={can('payment.process') ? () => setDlg('pay') : undefined} />}
      {tab === 'assign' && <AssignTab e={e} canEdit={can('assign.manage') && !['done', 'settled', 'cancelled'].includes(st)} onAdd={() => setDlg('assign')} onRemove={(aid) => act(`/assignments/${aid}`, {}, 'del').catch((x) => toast(errMsg(x), 'error'))} />}
      {tab === 'run' && <RunTab e={e} canEdit={can('progress.update')} act={act} onIncident={() => setDlg('incident')} />}
      {tab === 'cost' && <CostTab e={e} canEdit={can('cost.manage') && open} onAdd={() => setDlg('cost')} act={act} />}
      {tab === 'purchase' && <PurchaseTab id={e.id} />}
      {tab === 'history' && <HistoryTab e={e} />}

      {dlg === 'edit' && <EventForm event={e} onClose={() => setDlg(null)} onSaved={(x) => { setEvent(x); setDlg(null); }} />}
      {dlg === 'contract' && <ContractDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'confirm' && <ConfirmDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'cancel' && <CancelDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'discount' && <DiscountDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'pay' && <PaymentDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'incident' && <IncidentDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'cost' && <CostDialog onClose={() => setDlg(null)} act={act} />}
      {dlg === 'accept' && <NoteDialog title={t('Nghiệm thu tiệc')} label={t('Nhận xét của khách')} path="/accept" onClose={() => setDlg(null)} act={act} />}
      {dlg === 'settle' && <SettleDialog e={e} onClose={() => setDlg(null)} act={act} />}
      {dlg === 'assign' && <AssignDialog e={e} onClose={() => setDlg(null)} act={act} />}
    </div>
  );
}

type Act = (path: string, body: unknown, method?: 'post' | 'del') => Promise<EventDto>;

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-sm text-slate-900">{children || '—'}</div>
    </div>
  );
}

function MoneyRow({ label, value, strong, tone }: { label: ReactNode; value: number; strong?: boolean; tone?: string }) {
  return (
    <div className={cx('flex justify-between gap-3 py-1 text-sm', strong && 'font-semibold')}>
      <span className="text-slate-600">{label}</span>
      <span className={cx('tabular-nums', tone)}>{fmtVnd(value)}</span>
    </div>
  );
}

function InfoTab({ e, onDiscount }: { e: EventDto; onDiscount?: () => void }) {
  const m = e.money;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-4">
        <Card title={t('Thông tin tiệc')}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Info label={t('Khách hàng')}>
              {e.customerName} {e.customerPhone && <span className="text-slate-500">· {e.customerPhone}</span>}
            </Info>
            <Info label={t('Loại tiệc')}>{e.occasion ? t(e.occasion) : ''}</Info>
            <Info label={t('Địa điểm')}>{e.venue}</Info>
            <Info label={t('Số khách')}>{e.guests ? fmtNum(e.guests) : ''}</Info>
            <Info label={t('Số mâm hợp đồng')}>{e.tables}</Info>
            <Info label={t('Số mâm chốt')}>{e.finalTables ?? t('Chưa chốt')}</Info>
            <Info label={t('Mâm dự phòng')}>{e.reserveTables}</Info>
            <Info label={t('Hạn chốt số lượng')}>
              <span className={cx(e.status === 'contract' && Date.now() > e.lockDeadline && 'text-red-600')}>{fmtDateTime(e.lockDeadline)}</span>
            </Info>
            <Info label={t('Mâm phát sinh')}>{m.extraTables}</Info>
            <div className="sm:col-span-3">
              <Info label={t('Yêu cầu ăn kiêng')}>{e.dietaryNote}</Info>
            </div>
            <div className="sm:col-span-3">
              <Info label={t('Thiết bị, dụng cụ cần mang')}>{e.equipmentNote}</Info>
            </div>
            {e.note && (
              <div className="sm:col-span-3">
                <Info label={t('Ghi chú')}>{e.note}</Info>
              </div>
            )}
            {e.acceptedAt && (
              <div className="sm:col-span-3">
                <Info label={t('Nghiệm thu')}>
                  {fmtDateTime(e.acceptedAt)} {e.acceptNote && `· ${e.acceptNote}`}
                </Info>
              </div>
            )}
          </div>
        </Card>
        <Card title={t('Thực đơn mỗi mâm')}>
          {e.menu.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Chưa chọn món.')}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1 font-medium">{t('Món')}</th>
                  <th className="py-1 text-right font-medium">{t('Số phần')}</th>
                  <th className="py-1 text-right font-medium">{t('Đơn giá')}</th>
                  <th className="py-1 text-right font-medium">{t('Thành tiền')}</th>
                </tr>
              </thead>
              <tbody>
                {e.menu.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100">
                    <td className="py-1.5">
                      {l.name} {l.unit && <span className="text-xs text-slate-500">({l.unit})</span>}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{l.qty}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtVnd(l.unitPrice)}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtVnd(l.unitPrice * l.qty)}</td>
                  </tr>
                ))}
                <tr className="border-t border-slate-200 font-semibold">
                  <td className="py-1.5" colSpan={3}>
                    {t('Giá mỗi mâm')}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{fmtVnd(m.pricePerTable)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <Card title={t('Tiền tiệc')} actions={onDiscount && <Button size="xs" variant="outline" onClick={onDiscount}>{t('Giảm giá')}</Button>}>
        <div data-tour="event-money">
          {e.status === 'cancelled' ? (
            <MoneyRow label={t('Phí hủy khách chịu')} value={e.cancelFee} strong />
          ) : (
            <>
              <MoneyRow label={t('{n} mâm × {p}', { n: m.billedTables + m.extraTables, p: fmtVnd(m.pricePerTable) })} value={m.foodAmount} />
              {e.finalTables !== null && m.billedTables > e.finalTables && (
                <p className="mb-1 text-xs text-amber-700">{t('Khách chốt {a} mâm, giảm quá mức cho phép nên tính {b} mâm.', { a: e.finalTables, b: m.billedTables })}</p>
              )}
              <MoneyRow label={t('Phụ phí')} value={m.serviceFee} />
              {m.incidentCharges > 0 && <MoneyRow label={t('Thu thêm do hỏng, thiếu')} value={m.incidentCharges} />}
              {m.discount > 0 && <MoneyRow label={t('Giảm giá: {reason}', { reason: e.discountReason })} value={-m.discount} />}
            </>
          )}
          <div className="my-1 border-t border-slate-200" />
          <MoneyRow label={t('Tổng tiền')} value={m.total} strong />
          <MoneyRow label={t('Đã cọc')} value={m.deposit} />
          <MoneyRow label={t('Đã thu (trừ hoàn)')} value={m.paid} />
          <MoneyRow label={m.balance >= 0 ? t('Còn phải thu') : t('Phải hoàn khách')} value={Math.abs(m.balance)} strong tone={m.balance > 0 ? 'text-red-600' : m.balance < 0 ? 'text-amber-700' : 'text-emerald-700'} />
          {e.status === 'quote' && m.depositRequired > 0 && (
            <p className={cx('mt-2 text-xs', m.deposit >= m.depositRequired ? 'text-emerald-700' : 'text-slate-500')}>
              {t('Cọc tối thiểu để ký hợp đồng: {n}', { n: fmtVnd(m.depositRequired) })}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

function PayTab({ e, onAdd }: { e: EventDto; onAdd?: () => void }) {
  return (
    <Card title={t('Phiếu thu, hoàn tiền')} actions={onAdd && <Button size="sm" onClick={onAdd} data-tour="event-pay">{t('Thu tiền')}</Button>}>
      {e.payments.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa thu tiền.')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr>
              <th className="py-1 font-medium">{t('Thời gian')}</th>
              <th className="py-1 font-medium">{t('Loại')}</th>
              <th className="py-1 font-medium">{t('Hình thức')}</th>
              <th className="py-1 font-medium">{t('Người thu')}</th>
              <th className="py-1 text-right font-medium">{t('Số tiền')}</th>
            </tr>
          </thead>
          <tbody>
            {e.payments.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="py-1.5 tabular-nums">{fmtDateTime(p.createdAt)}</td>
                <td className="py-1.5">
                  {t(PAYMENT_KIND_LABELS[p.kind])} {p.note && <span className="text-xs text-slate-500">· {p.note}</span>}
                </td>
                <td className="py-1.5">{t(PAY_METHOD_LABELS[p.method])}</td>
                <td className="py-1.5">{p.createdBy}</td>
                <td className={cx('py-1.5 text-right tabular-nums', p.kind === 'refund' && 'text-amber-700')}>{fmtVnd(p.kind === 'refund' ? -p.amount : p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function AssignTab({ e, canEdit, onAdd, onRemove }: { e: EventDto; canEdit: boolean; onAdd: () => void; onRemove: (id: string) => void }) {
  return (
    <Card title={t('Bếp, đội phục vụ, xe')} actions={canEdit && <Button size="sm" onClick={onAdd} data-tour="event-assign">{t('Phân công')}</Button>}>
      {e.assignments.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa phân công.')}</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {e.assignments.map((a) => (
            <div key={a.id} className="flex items-center gap-3 py-2 text-sm">
              <Badge color={a.kind === 'kitchen' ? 'amber' : a.kind === 'crew' ? 'blue' : 'teal'}>{t(RESOURCE_KIND_LABELS[a.kind])}</Badge>
              <span className="font-medium">{a.name}</span>
              {a.phone && <span className="text-slate-500">{a.phone}</span>}
              {a.note && <span className="text-slate-500">· {a.note}</span>}
              {canEdit && (
                <button className="ml-auto rounded p-1 text-red-600 hover:bg-red-50" onClick={() => onRemove(a.id)} aria-label={t('Bỏ phân công')}>
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function RunTab({ e, canEdit, act, onIncident }: { e: EventDto; canEdit: boolean; act: Act; onIncident: () => void }) {
  const confirmed = e.status === 'confirmed';
  const toggle = (step: string, done: boolean) => act('/steps', { step, done }).catch((x) => toast(errMsg(x), 'error'));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card title={t('Các bước thực hiện')}>
        {!confirmed && e.steps.every((s) => !s.doneAt) && <p className="mb-2 text-sm text-slate-500">{t('Chốt số lượng xong mới cập nhật được các bước.')}</p>}
        <ol className="space-y-2" data-tour="event-steps">
          {e.steps.map((s, i) => (
            <li key={s.step} className="flex items-center gap-3">
              <button
                type="button"
                disabled={!canEdit || !confirmed}
                onClick={() => void toggle(s.step, !s.doneAt)}
                className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold disabled:cursor-not-allowed', s.doneAt ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 text-slate-500 hover:border-brand-500')}
                aria-label={t(STEP_LABELS[s.step])}
              >
                {s.doneAt ? <Check size={16} /> : i + 1}
              </button>
              <div>
                <div className="font-medium">{t(STEP_LABELS[s.step])}</div>
                {s.doneAt && (
                  <div className="text-xs text-slate-500">
                    {fmtDateTime(s.doneAt)} · {s.doneBy}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>
      <Card title={t('Mâm phát sinh, hao hụt, thiếu hỏng')} actions={canEdit && ['confirmed', 'done'].includes(e.status) && <Button size="sm" onClick={onIncident} data-tour="event-incident">{t('Ghi phát sinh')}</Button>}>
        {e.incidents.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa có phát sinh.')}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {e.incidents.map((x) => (
              <div key={x.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge color={x.kind === 'extra_tables' ? 'violet' : 'amber'}>{t(INCIDENT_KIND_LABELS[x.kind])}</Badge>
                  {x.qty > 0 && <span className="tabular-nums">× {x.qty}</span>}
                  {x.charge > 0 && <span className="text-emerald-700">{t('Thu thêm {n}', { n: fmtVnd(x.charge) })}</span>}
                  {x.cost > 0 && <span className="text-red-600">{t('Chi phí {n}', { n: fmtVnd(x.cost) })}</span>}
                </div>
                <div className="text-xs text-slate-500">
                  {fmtDateTime(x.createdAt)} · {x.createdBy} {x.note && `· ${x.note}`}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function CostTab({ e, canEdit, onAdd, act }: { e: EventDto; canEdit: boolean; onAdd: () => void; act: Act }) {
  const [key] = useState(newKey);
  const p = e.profit;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card
        title={t('Chi phí')}
        actions={
          canEdit && (
            <>
              {e.costs.length === 0 && (
                <Button size="sm" variant="outline" onClick={() => void act('/costs/estimate', { clientKey: key }).catch((x) => toast(errMsg(x), 'error'))}>
                  {t('Ghi theo dự toán')}
                </Button>
              )}
              <Button size="sm" onClick={onAdd} data-tour="event-cost">
                {t('Thêm chi phí')}
              </Button>
            </>
          )
        }
      >
        {e.costs.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa ghi chi phí. Ghi theo dự toán sẽ lấy tiền nguyên liệu theo định mức và chi phí bếp, đội, xe đã phân công.')}</p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {e.costs.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 first:border-0">
                  <td className="py-1.5">
                    <Badge>{t(COST_CATEGORY_LABELS[c.category])}</Badge>
                  </td>
                  <td className="py-1.5">
                    {t(c.description)}
                    <div className="text-xs text-slate-500">
                      {fmtDateTime(c.createdAt)} · {c.createdBy}
                    </div>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{fmtVnd(c.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title={t('Lãi tạm tính')}>
        <MoneyRow label={t('Doanh thu')} value={p.revenue} />
        <MoneyRow label={t('Chi phí đã ghi')} value={p.costs ? -p.costs : 0} />
        <MoneyRow label={t('Hao hụt, hỏng thiếu')} value={p.incidentCosts ? -p.incidentCosts : 0} />
        <div className="my-1 border-t border-slate-200" />
        <MoneyRow label={t('Lãi')} value={p.profit} strong tone={p.profit < 0 ? 'text-red-600' : 'text-emerald-700'} />
        {p.revenue === 0 && <p className="mt-2 text-xs text-slate-500">{t('Doanh thu tính khi tiệc đã chốt số lượng.')}</p>}
      </Card>
    </div>
  );
}

function PurchaseTab({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['purchase', 'event', id], queryFn: () => api.get<PurchasePlanDto>(`/events/${id}/purchase`) });
  const p = q.data;
  if (!p) return <Loading />;
  return (
    <Card title={t('Nguyên liệu cần cho {n} mâm (gồm dự phòng, phát sinh)', { n: p.events[0]?.plannedTables ?? 0 })}>
      {p.dishesWithoutNorms.length > 0 && <p className="mb-2 text-sm text-amber-700">{t('Món chưa có định mức: {list}', { list: p.dishesWithoutNorms.join(', ') })}</p>}
      <PurchaseTable lines={p.lines} total={p.total} />
    </Card>
  );
}

export function PurchaseTable({ lines, total }: { lines: PurchasePlanDto['lines']; total: number }) {
  if (!lines.length) return <p className="text-sm text-slate-500">{t('Không có nguyên liệu.')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-left text-slate-500">
          <tr>
            <th className="py-1 font-medium">{t('Nguyên liệu')}</th>
            <th className="py-1 text-right font-medium">{t('Số lượng')}</th>
            <th className="py-1 text-right font-medium">{t('Đơn giá')}</th>
            <th className="py-1 text-right font-medium">{t('Thành tiền')}</th>
            <th className="py-1 pl-4 font-medium">{t('Nhà cung cấp')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.ingredientId} className="border-t border-slate-100">
              <td className="py-1.5">
                {l.name}
                {l.events.length > 1 && <div className="text-xs text-slate-500">{l.events.join(', ')}</div>}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {fmtNum(l.qty)} {l.unit}
              </td>
              <td className="py-1.5 text-right tabular-nums">{fmtVnd(l.unitCost)}</td>
              <td className="py-1.5 text-right tabular-nums">{fmtVnd(l.amount)}</td>
              <td className="py-1.5 pl-4 text-slate-600">{l.supplier}</td>
            </tr>
          ))}
          <tr className="border-t border-slate-200 font-semibold">
            <td className="py-1.5" colSpan={3}>
              {t('Tổng')}
            </td>
            <td className="py-1.5 text-right tabular-nums">{fmtVnd(total)}</td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function HistoryTab({ e }: { e: EventDto }) {
  return (
    <Card title={t('Lịch sử thao tác')}>
      <div className="divide-y divide-slate-100">
        {e.history.map((h, i) => (
          <div key={i} className="flex flex-wrap gap-x-3 py-1.5 text-sm">
            <span className="w-36 shrink-0 tabular-nums text-slate-500">{fmtDateTime(h.at)}</span>
            <span className="font-medium">{t(ACTION_LABELS[h.action] ?? h.action)}</span>
            <span className="text-slate-600">{h.user}</span>
            {h.reason && <span className="text-slate-500">· {t('Lý do')}: {h.reason}</span>}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------- hộp thoại

function useRun(act: Act) {
  const [busy, setBusy] = useState(false);
  const run = async (path: string, body: unknown) => {
    setBusy(true);
    try {
      await act(path, body);
    } catch (x) {
      toast(errMsg(x), 'error');
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function Footer({ onClose, onOk, busy, disabled, label }: { onClose: () => void; onOk: () => void; busy: boolean; disabled?: boolean; label?: string }) {
  return (
    <>
      <Button variant="ghost" onClick={onClose}>
        {t('Hủy')}
      </Button>
      <Button onClick={onOk} loading={busy} disabled={disabled}>
        {label ?? t('Lưu')}
      </Button>
    </>
  );
}

function ContractDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [note, setNote] = useState('');
  const short = e.money.deposit < e.money.depositRequired;
  return (
    <Modal open onClose={onClose} title={t('Ký hợp đồng')} footer={<Footer onClose={onClose} busy={busy} disabled={short || e.menu.length === 0} label={t('Ký hợp đồng')} onOk={() => void run('/contract', { note })} />}>
      <div className="space-y-3 text-sm">
        <p>{t('Tổng tiền {total}, {n} mâm, giá mâm {p}.', { total: fmtVnd(e.money.total), n: e.tables, p: fmtVnd(e.money.pricePerTable) })}</p>
        <p className={short ? 'text-red-600' : 'text-emerald-700'}>{t('Đã cọc {a} / tối thiểu {b}', { a: fmtVnd(e.money.deposit), b: fmtVnd(e.money.depositRequired) })}</p>
        {short && <p className="text-slate-500">{t('Thu cọc ở thẻ Thu tiền trước khi ký.')}</p>}
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(x) => setNote(x.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function ConfirmDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [n, setN] = useState(e.tables);
  const [reason, setReason] = useState('');
  const late = Date.now() > e.lockDeadline;
  const min = Math.ceil((e.tables * (100 - e.reduceTolerancePct)) / 100);
  return (
    <Modal open onClose={onClose} title={t('Chốt số lượng')} footer={<Footer onClose={onClose} busy={busy} disabled={n < 1 || (late && !reason)} label={t('Chốt')} onOk={() => void run('/confirm', { finalTables: n, reason })} />}>
      <div className="space-y-3 text-sm">
        <p>{t('Hợp đồng {n} mâm, hạn chốt {at}.', { n: e.tables, at: fmtDateTime(e.lockDeadline) })}</p>
        <Field label={t('Số mâm chốt')} hint={n < min ? t('Giảm quá mức cho phép: vẫn tính tiền {m} mâm.', { m: min }) : undefined}>
          <Input type="number" min={1} value={n} onChange={(x) => setN(Number(x.target.value))} />
        </Field>
        {late && (
          <Field label={t('Đã quá hạn chốt: lý do')}>
            <Input value={reason} onChange={(x) => setReason(x.target.value)} />
          </Field>
        )}
        <p className="text-slate-500">{t('Sau khi chốt, thực đơn và số mâm bị khóa; mâm thêm ghi là mâm phát sinh.')}</p>
      </div>
    </Modal>
  );
}

function CancelDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [reason, setReason] = useState('');
  const [fee, setFee] = useState(e.money.deposit);
  return (
    <Modal open onClose={onClose} title={t('Hủy tiệc')} footer={<Footer onClose={onClose} busy={busy} disabled={!reason} label={t('Hủy tiệc')} onOk={() => void run('/cancel', { reason, cancelFee: fee })} />}>
      <div className="space-y-3 text-sm">
        <Field label={t('Lý do hủy')}>
          <Input value={reason} onChange={(x) => setReason(x.target.value)} autoFocus />
        </Field>
        <Field label={t('Phí hủy khách chịu (giữ cọc)')} hint={t('Khách đã trả {n}. Phần thừa hoàn lại ở thẻ Thu tiền.', { n: fmtVnd(e.money.paid) })}>
          <Input type="number" min={0} value={fee} onChange={(x) => setFee(Number(x.target.value))} />
        </Field>
      </div>
    </Modal>
  );
}

function DiscountDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [d, setD] = useState(e.discount);
  const [reason, setReason] = useState(e.discountReason);
  return (
    <Modal open onClose={onClose} title={t('Giảm giá')} footer={<Footer onClose={onClose} busy={busy} disabled={d > 0 && !reason} onOk={() => void run('/discount', { discount: d, reason })} />}>
      <div className="space-y-3">
        <Field label={t('Số tiền giảm')}>
          <Input type="number" min={0} value={d} onChange={(x) => setD(Number(x.target.value))} />
        </Field>
        <Field label={t('Lý do')}>
          <Input value={reason} onChange={(x) => setReason(x.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function PaymentDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const m = e.money;
  const defKind: PaymentKind = m.balance < 0 ? 'refund' : e.status === 'quote' || e.status === 'contract' ? 'deposit' : 'payment';
  const suggest = (k: PaymentKind) => (k === 'refund' ? Math.max(0, -m.balance) : k === 'deposit' ? Math.max(0, m.depositRequired - m.deposit) || Math.max(0, m.balance) : Math.max(0, m.balance));
  const [kind, setKind] = useState<PaymentKind>(defKind);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [amount, setAmount] = useState(suggest(defKind));
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  return (
    <Modal open onClose={onClose} title={t('Thu tiền')} footer={<Footer onClose={onClose} busy={busy} disabled={amount <= 0} onOk={() => void run('/payments', { clientKey: key, kind, method, amount, note })} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Loại')}>
          <Select
            value={kind}
            onChange={(x) => {
              const k = x.target.value as PaymentKind;
              setKind(k);
              setAmount(suggest(k));
            }}
          >
            {PAYMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(PAYMENT_KIND_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Hình thức')}>
          <Select value={method} onChange={(x) => setMethod(x.target.value as PayMethod)}>
            {PAY_METHODS.map((k) => (
              <option key={k} value={k}>
                {t(PAY_METHOD_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số tiền')} className="sm:col-span-2">
          <Input type="number" min={0} value={amount} onChange={(x) => setAmount(Number(x.target.value))} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={note} onChange={(x) => setNote(x.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function IncidentDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [kind, setKind] = useState<IncidentKind>('extra_tables');
  const [qty, setQty] = useState(1);
  const [charge, setCharge] = useState(0);
  const [cost, setCost] = useState(0);
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const extra = kind === 'extra_tables';
  return (
    <Modal open onClose={onClose} title={t('Ghi phát sinh')} footer={<Footer onClose={onClose} busy={busy} disabled={extra && qty < 1} onOk={() => void run('/incidents', { clientKey: key, kind, qty, charge: extra ? 0 : charge, cost, note })} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Loại')} className="sm:col-span-2">
          <Select value={kind} onChange={(x) => setKind(x.target.value as IncidentKind)}>
            {INCIDENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(INCIDENT_KIND_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={extra ? t('Số mâm phát sinh') : t('Số lượng')}>
          <Input type="number" min={0} value={qty} onChange={(x) => setQty(Number(x.target.value))} />
        </Field>
        {extra ? (
          <div className="self-end pb-2 text-sm text-slate-600">{t('Thu thêm {n}', { n: fmtVnd(qty * e.money.pricePerTable) })}</div>
        ) : (
          <Field label={t('Thu thêm của khách')}>
            <Input type="number" min={0} value={charge} onChange={(x) => setCharge(Number(x.target.value))} />
          </Field>
        )}
        <Field label={t('Chi phí của mình')}>
          <Input type="number" min={0} value={cost} onChange={(x) => setCost(Number(x.target.value))} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={note} onChange={(x) => setNote(x.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function CostDialog({ onClose, act }: { onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [category, setCategory] = useState<CostCategory>('ingredient');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(0);
  const [key] = useState(newKey);
  return (
    <Modal open onClose={onClose} title={t('Thêm chi phí')} footer={<Footer onClose={onClose} busy={busy} disabled={!description || amount <= 0} onOk={() => void run('/costs', { clientKey: key, category, description, amount })} />}>
      <div className="grid gap-3">
        <Field label={t('Khoản chi')}>
          <Select value={category} onChange={(x) => setCategory(x.target.value as CostCategory)}>
            {COST_CATEGORIES.map((k) => (
              <option key={k} value={k}>
                {t(COST_CATEGORY_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Nội dung')}>
          <Input value={description} onChange={(x) => setDescription(x.target.value)} />
        </Field>
        <Field label={t('Số tiền')}>
          <Input type="number" min={0} value={amount} onChange={(x) => setAmount(Number(x.target.value))} />
        </Field>
      </div>
    </Modal>
  );
}

function NoteDialog({ title, label, path, onClose, act }: { title: string; label: string; path: string; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [note, setNote] = useState('');
  return (
    <Modal open onClose={onClose} title={title} footer={<Footer onClose={onClose} busy={busy} label={title} onOk={() => void run(path, { note })} />}>
      <Field label={label}>
        <Textarea rows={3} value={note} onChange={(x) => setNote(x.target.value)} />
      </Field>
    </Modal>
  );
}

function SettleDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const { busy, run } = useRun(act);
  const [note, setNote] = useState('');
  const m = e.money;
  return (
    <Modal open onClose={onClose} title={t('Quyết toán')} footer={<Footer onClose={onClose} busy={busy} disabled={m.balance < 0} label={t('Quyết toán')} onOk={() => void run('/settle', { note })} />}>
      <div className="space-y-2">
        <MoneyRow label={t('Tổng tiền')} value={m.total} />
        <MoneyRow label={t('Đã thu (trừ hoàn)')} value={m.paid} />
        <MoneyRow label={t('Chi phí')} value={e.profit.costs + e.profit.incidentCosts} />
        <MoneyRow label={t('Lãi')} value={e.profit.profit} strong />
        {m.balance > 0 && <p className="text-sm text-amber-700">{t('Khách còn nợ {n}, sẽ ghi vào công nợ.', { n: fmtVnd(m.balance) })}</p>}
        {m.balance < 0 && <p className="text-sm text-red-600">{t('Khách trả thừa {n}, hoàn tiền trước khi quyết toán.', { n: fmtVnd(-m.balance) })}</p>}
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(x) => setNote(x.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function AssignDialog({ e, onClose, act }: { e: EventDto; onClose: () => void; act: Act }) {
  const can = useApp((s) => s.can);
  const res = useQuery({ queryKey: ['resources'], queryFn: () => api.get<ResourceDto[]>('/resources') });
  const taken = new Set(e.assignments.map((a) => a.resourceId));
  const list = (res.data ?? []).filter((r) => r.active && !taken.has(r.id));
  const [rid, setRid] = useState('');
  const [note, setNote] = useState('');
  const [busyMsg, setBusyMsg] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (force: boolean) => {
    setBusy(true);
    try {
      await act('/assignments', { resourceId: rid || list[0]?.id, note, force, reason });
    } catch (x) {
      if (x instanceof ApiError && x.code === 'RESOURCE_BUSY') setBusyMsg(errMsg(x));
      else toast(errMsg(x), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Phân công')}
      footer={
        busyMsg ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('Hủy')}
            </Button>
            {can('event.override') && (
              <Button variant="danger" loading={busy} disabled={!reason} onClick={() => void go(true)}>
                {t('Vẫn phân công')}
              </Button>
            )}
          </>
        ) : (
          <Footer onClose={onClose} busy={busy} disabled={!list.length} onOk={() => void go(false)} />
        )
      }
    >
      {busyMsg ? (
        <div className="space-y-3 text-sm">
          <p className="rounded-lg bg-red-50 p-3 text-red-800">{t('Trùng lịch')}: {busyMsg}</p>
          {can('event.override') ? (
            <Field label={t('Lý do vẫn phân công')}>
              <Input value={reason} onChange={(x) => setReason(x.target.value)} autoFocus />
            </Field>
          ) : (
            <p className="text-slate-500">{t('Chọn bếp, đội hoặc xe khác, hoặc nhờ quản lý phân công.')}</p>
          )}
        </div>
      ) : list.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Không còn bếp, đội, xe để phân. Thêm ở màn Bếp, đội, xe.')}</p>
      ) : (
        <div className="grid gap-3">
          <Field label={t('Bếp, đội hoặc xe')}>
            <Select value={rid || list[0]!.id} onChange={(x) => setRid(x.target.value)}>
              {list.map((r) => (
                <option key={r.id} value={r.id}>
                  {t(RESOURCE_KIND_LABELS[r.kind])}: {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Ghi chú')}>
            <Input value={note} onChange={(x) => setNote(x.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  );
}
