// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách tiệc: lọc trạng thái, khoảng ngày, tìm kiếm; xuất Excel; nhận tiệc mới.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download, Plus, Search } from 'lucide-react';
import { EVENT_STATUSES, EVENT_STATUS_LABELS, type EventSummaryDto } from '@ca/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { dayStart, fmtShort, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Card, Empty, Input, Loading, PageHeader, Select } from '../components/ui.tsx';
import { StatusBadge } from '../components/catering.tsx';
import { EventForm } from '../components/EventForm.tsx';

const toDateInput = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fromDateInput = (v: string) => (v ? new Date(`${v}T00:00`).getTime() : undefined);

export default function Events() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const params = new URLSearchParams({ status });
  if (q.trim()) params.set('q', q.trim());
  const f = fromDateInput(from);
  const tt = fromDateInput(to);
  if (f !== undefined) params.set('from', String(f));
  if (tt !== undefined) params.set('to', String(dayStart(tt, 1)));
  const list = useQuery({ queryKey: ['events', params.toString()], queryFn: () => api.get<EventSummaryDto[]>(`/events?${params}`) });
  const creating = sp.get('new') === '1';

  const exportXlsx = async () => {
    try {
      await download(`/events?${params}&format=xlsx`, 'danh-sach-tiec.xlsx');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={t('Tiệc')}
        actions={
          <>
            <Button variant="outline" onClick={() => void exportXlsx()}>
              <Download size={16} /> {t('Xuất Excel')}
            </Button>
            {can('event.manage') && (
              <Button onClick={() => setSp({ new: '1' })} data-tour="events-new">
                <Plus size={16} /> {t('Nhận tiệc mới')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="events-list">
      <Card>
        <div className="mb-3 flex flex-wrap items-end gap-2" data-tour="events-filter">
          <div className="relative min-w-48 flex-1">
            <Search size={16} className="absolute left-3 top-3 text-slate-400" />
            <Input className="pl-9" placeholder={t('Tìm mã, tên tiệc, khách, điện thoại, địa điểm')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-48" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t('Trạng thái')}>
            <option value="active">{t('Đang xử lý')}</option>
            <option value="all">{t('Tất cả')}</option>
            {EVENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(EVENT_STATUS_LABELS[s])}
              </option>
            ))}
          </Select>
          <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t('Từ ngày')} />
          <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('Đến ngày')} />
          {(from || to) && (
            <Button variant="ghost" onClick={() => { setFrom(''); setTo(''); }}>
              {t('Bỏ lọc ngày')}
            </Button>
          )}
          <Button variant="ghost" onClick={() => { setFrom(toDateInput(Date.now())); setTo(toDateInput(dayStart(Date.now(), 7))); }}>
            {t('7 ngày tới')}
          </Button>
        </div>
        {!list.data ? (
          <Loading />
        ) : list.data.length === 0 ? (
          <Empty title={t('Không có tiệc nào')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="text-left text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-2 py-2 font-medium">{t('Giờ')}</th>
                  <th className="px-2 py-2 font-medium">{t('Tiệc')}</th>
                  <th className="px-2 py-2 font-medium">{t('Khách hàng')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Mâm')}</th>
                  <th className="px-2 py-2 font-medium">{t('Trạng thái')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Tổng tiền')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('Còn lại')}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((e) => (
                  <tr key={e.id} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => nav(`/events/${e.id}`)}>
                    <td className="px-2 py-2 tabular-nums text-slate-600">{fmtShort(e.startAt)}</td>
                    <td className="px-2 py-2">
                      <div className="font-medium text-slate-900">{e.title}</div>
                      <div className="text-xs text-slate-500">
                        {e.code}
                        {e.venue ? ` · ${e.venue}` : ''}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      {e.customerName}
                      <div className="text-xs text-slate-500">{e.customerPhone}</div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{e.finalTables ?? e.tables}</td>
                    <td className="px-2 py-2">
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtVnd(e.total)}</td>
                    <td className={`px-2 py-2 text-right tabular-nums ${e.balance > 0 ? 'text-red-600' : 'text-slate-500'}`}>{fmtVnd(e.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </div>
      {creating && <EventForm onClose={() => setSp({})} onSaved={(e) => nav(`/events/${e.id}`, { replace: true })} />}
    </div>
  );
}
