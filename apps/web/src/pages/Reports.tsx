// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo: lãi từng tiệc theo khoảng ngày, công nợ khách, đối soát tiền cuối ngày. Xuất Excel.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { PAY_METHOD_LABELS, type CloseDayDto, type DebtRowDto, type ProfitRowDto } from '@ca/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { dayStart, fmtDateTime, fmtShort, fmtVnd, todayIso } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { toast } from '../lib/store.ts';
import { Button, Card, cx, Empty, Field, Input, Loading, PageHeader, Tabs } from '../components/ui.tsx';
import { Stat, StatusBadge } from '../components/catering.tsx';

type Tab = 'profit' | 'debt' | 'close';

export default function Reports() {
  const [tab, setTab] = useState<Tab>('profit');
  return (
    <div>
      <PageHeader title={t('Báo cáo')} />
      <div data-tour="reports-tabs">
      <Tabs value={tab} onChange={setTab} items={[{ id: 'profit', label: t('Lãi từng tiệc') }, { id: 'debt', label: t('Công nợ') }, { id: 'close', label: t('Đối soát cuối ngày') }]} />
      </div>
      {tab === 'profit' && <Profit />}
      {tab === 'debt' && <Debt />}
      {tab === 'close' && <Close />}
    </div>
  );
}

const exp = async (url: string, name: string) => {
  try {
    await download(url, name);
  } catch (e) {
    toast(errMsg(e), 'error');
  }
};

function Profit() {
  const now = new Date();
  const [from, setFrom] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
  const [to, setTo] = useState(todayIso());
  const f = new Date(`${from}T00:00`).getTime();
  const tt = dayStart(new Date(`${to}T00:00`).getTime(), 1);
  const q = useQuery({ queryKey: ['reports', 'profit', f, tt], queryFn: () => api.get<ProfitRowDto[]>(`/reports/profit?from=${f}&to=${tt}`) });
  const rows = q.data ?? [];
  const sum = (k: keyof ProfitRowDto) => rows.reduce((n, r) => n + (r[k] as number), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('Tiệc từ ngày')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Button variant="outline" onClick={() => void exp(`/reports/profit?from=${f}&to=${tt}&format=xlsx`, 'lai-tung-tiec.xlsx')}>
          <Download size={16} /> {t('Xuất Excel')}
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t('Doanh thu')} value={fmtVnd(sum('revenue'))} />
        <Stat label={t('Chi phí')} value={fmtVnd(sum('ingredient') + sum('labor') + sum('transport') + sum('other') + sum('incidentCosts'))} />
        <Stat label={t('Lãi')} value={fmtVnd(sum('profit'))} tone={sum('profit') < 0 ? 'red' : 'emerald'} />
      </div>
      <Card>
        {!q.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty title={t('Chưa có tiệc đã nghiệm thu trong khoảng này')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="text-left text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-2 py-2 font-medium">{t('Tiệc')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Mâm')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Doanh thu')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Nguyên liệu')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Nhân công')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Vận chuyển')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Khác')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Hao hụt, hỏng thiếu')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Lãi')}</th>
                  <th className="px-2 py-2 text-right font-medium">%</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="px-2 py-2">
                      <Link to={`/events/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                        {r.title}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {r.code} · {fmtShort(r.startAt)} · {r.customerName}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.tables}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.revenue)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.ingredient)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.labor)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.transport)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.other)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.incidentCosts)}</td>
                    <td className={cx('px-2 py-2 text-right font-semibold tabular-nums', r.profit < 0 ? 'text-red-600' : 'text-emerald-700')}>{fmtVnd(r.profit)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.marginPct}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Debt() {
  const q = useQuery({ queryKey: ['reports', 'debts'], queryFn: () => api.get<DebtRowDto[]>('/reports/debts') });
  const rows = q.data ?? [];
  const owe = rows.filter((r) => r.balance > 0).reduce((n, r) => n + r.balance, 0);
  const refund = rows.filter((r) => r.balance < 0).reduce((n, r) => n - r.balance, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <Stat label={t('Khách còn nợ')} value={fmtVnd(owe)} tone={owe > 0 ? 'red' : undefined} />
          <Stat label={t('Phải hoàn khách')} value={fmtVnd(refund)} tone={refund > 0 ? 'amber' : undefined} />
        </div>
        <Button variant="outline" onClick={() => void exp('/reports/debts?format=xlsx', 'cong-no.xlsx')}>
          <Download size={16} /> {t('Xuất Excel')}
        </Button>
      </div>
      <Card>
        {!q.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty title={t('Không có công nợ')} />
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr className="border-b border-slate-200">
                <th className="px-2 py-2 font-medium">{t('Tiệc')}</th>
                <th className="px-2 py-2 font-medium">{t('Khách hàng')}</th>
                <th className="px-2 py-2 font-medium">{t('Trạng thái')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('Tổng tiền')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('Đã thu')}</th>
                <th className="px-2 py-2 text-right font-medium">{t('Còn lại')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="px-2 py-2">
                    <Link to={`/events/${r.id}`} className="font-medium hover:text-brand-700">
                      {r.title}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {r.code} · {fmtShort(r.startAt)}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    {r.customerName}
                    <div className="text-xs text-slate-500">{r.customerPhone}</div>
                  </td>
                  <td className="px-2 py-2">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.total)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(r.paid)}</td>
                  <td className={cx('px-2 py-2 text-right font-semibold tabular-nums', r.balance > 0 ? 'text-red-600' : 'text-amber-700')}>{fmtVnd(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function Close() {
  const qc = useQueryClient();
  const [day, setDay] = useState(todayIso());
  const q = useQuery({ queryKey: ['reports', 'close', day], queryFn: () => api.get<CloseDayDto>(`/reports/close?day=${day}`), enabled: !!day });
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post<CloseDayDto>('/reports/close', { day, countedCash: Number(counted), note, clientKey: key });
      qc.setQueryData(['reports', 'close', day], r);
      setCounted('');
      setNote('');
      setKey(newKey());
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <Field label={t('Ngày')} className="w-48">
        <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
      </Field>
      {!d ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title={t('Tiền thu trong ngày')}>
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1 font-medium">{t('Hình thức')}</th>
                  <th className="py-1 text-right font-medium">{t('Thu')}</th>
                  <th className="py-1 text-right font-medium">{t('Hoàn')}</th>
                </tr>
              </thead>
              <tbody>
                {d.byMethod.map((m) => (
                  <tr key={m.method} className="border-t border-slate-100">
                    <td className="py-1.5">{t(PAY_METHOD_LABELS[m.method])}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtVnd(m.in)}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtVnd(m.out)}</td>
                  </tr>
                ))}
                {d.byUser.map((u, i) => (
                  <tr key={i} className="border-t border-slate-100 text-slate-500">
                    <td className="py-1.5">{u.user}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtVnd(u.in)}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtVnd(u.out)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.byMethod.length === 0 && <p className="text-sm text-slate-500">{t('Không có phiếu thu trong ngày.')}</p>}
          </Card>
          <Card title={t('Đối soát tiền mặt')}>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span>{t('Tiền mặt theo sổ')}</span>
                <b className="tabular-nums">{fmtVnd(d.expectedCash)}</b>
              </div>
              <Field label={t('Tiền mặt đếm được')}>
                <Input type="number" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} />
              </Field>
              {counted !== '' && <p className={cx('text-sm', Number(counted) === d.expectedCash ? 'text-emerald-700' : 'text-red-600')}>{t('Chênh lệch {n}', { n: fmtVnd(Number(counted) - d.expectedCash) })}</p>}
              <Field label={t('Ghi chú')}>
                <Input value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <Button onClick={() => void save()} loading={busy} disabled={counted === ''}>
                {t('Lưu đối soát')}
              </Button>
              {d.closes.length > 0 && (
                <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2 text-sm">
                  {d.closes.map((c) => (
                    <div key={c.id} className="flex flex-wrap justify-between gap-2 py-1">
                      <span className="text-slate-500">
                        {fmtDateTime(c.createdAt)} · {c.user}
                      </span>
                      <span className={cx('tabular-nums', c.diff === 0 ? 'text-emerald-700' : 'text-red-600')}>
                        {fmtVnd(c.countedCash)} ({fmtVnd(c.diff)}) {c.note && `· ${c.note}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
