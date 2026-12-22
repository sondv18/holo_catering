// SPDX-License-Identifier: GPL-3.0-or-later
// Lịch tiệc theo tháng (giờ máy): mỗi ngày số tiệc, số mâm đã giữ chỗ, cảnh báo vượt số mâm tối đa và trùng bếp/đội/xe.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import type { CalendarDto } from '@ca/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { dayKey, fmtHour, fmtShort, loc } from '../lib/format.ts';
import { Button, Card, cx, Loading, PageHeader } from '../components/ui.tsx';
import { StatusBadge } from '../components/catering.tsx';

export default function Calendar() {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  // Lưới bắt đầu từ thứ Hai của tuần chứa ngày 1
  const first = new Date(month);
  const lead = (first.getDay() + 6) % 7;
  const gridStart = new Date(month.getFullYear(), month.getMonth(), 1 - lead);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  const from = cells[0]!.getTime();
  const to = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + 42).getTime();
  const q = useQuery({ queryKey: ['calendar', from, to], queryFn: () => api.get<CalendarDto>(`/calendar?from=${from}&to=${to}`) });
  const byDay = new Map<string, CalendarDto['events']>();
  for (const e of q.data?.events ?? []) {
    const k = dayKey(e.startAt);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const over = new Set((q.data?.days ?? []).filter((d) => d.overCapacity).map((d) => d.day));
  const conflictIds = new Set((q.data?.conflicts ?? []).flatMap((c) => [c.a.id, c.b.id]));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc(), { weekday: 'short' }).format(new Date(2026, 0, 5 + i)));
  const today = dayKey(Date.now());

  return (
    <div>
      <PageHeader
        title={t('Lịch tiệc')}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label={t('Tháng trước')}>
              <ChevronLeft size={16} />
            </Button>
            <span className="min-w-36 text-center font-semibold capitalize">{new Intl.DateTimeFormat(loc(), { month: 'long', year: 'numeric' }).format(month)}</span>
            <Button variant="outline" size="sm" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label={t('Tháng sau')}>
              <ChevronRight size={16} />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
              {t('Hôm nay')}
            </Button>
          </div>
        }
      />
      {q.data && q.data.conflicts.length > 0 && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <div className="mb-1 flex items-center gap-2 font-semibold">
            <AlertTriangle size={16} /> {t('Trùng bếp, đội, xe')}
          </div>
          {q.data.conflicts.map((c, i) => (
            <div key={i}>
              {c.resourceName}: <Link className="underline" to={`/events/${c.a.id}`}>{c.a.code}</Link> ({fmtShort(c.a.startAt)}) {t('và')} <Link className="underline" to={`/events/${c.b.id}`}>{c.b.code}</Link> ({fmtShort(c.b.startAt)})
            </div>
          ))}
        </div>
      )}
      {!q.data ? (
        <Loading />
      ) : (
        <Card>
          <div className="overflow-x-auto" data-tour="calendar-grid">
            <div className="grid min-w-[840px] grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200">
              {weekdays.map((w) => (
                <div key={w} className="bg-slate-50 px-2 py-1 text-center text-xs font-semibold capitalize text-slate-500">
                  {w}
                </div>
              ))}
              {cells.map((d) => {
                const k = dayKey(d.getTime());
                const evs = byDay.get(k) ?? [];
                const info = q.data.days.find((x) => x.day === k);
                const inMonth = d.getMonth() === month.getMonth();
                return (
                  <div key={k} className={cx('min-h-28 bg-white p-1.5', !inMonth && 'bg-slate-50 text-slate-400', over.has(k) && 'bg-red-50')}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className={cx('font-semibold', k === today && 'rounded-full bg-brand-600 px-1.5 text-white')}>{d.getDate()}</span>
                      {info && info.tables > 0 && <span className={cx('tabular-nums', over.has(k) ? 'font-semibold text-red-600' : 'text-slate-500')}>{t('{n} mâm', { n: info.tables })}</span>}
                    </div>
                    <div className="space-y-1">
                      {evs.map((e) => (
                        <Link key={e.id} to={`/events/${e.id}`} className={cx('block rounded border px-1.5 py-1 text-xs hover:border-brand-400', conflictIds.has(e.id) ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white', e.status === 'cancelled' && 'opacity-50 line-through')}>
                          <div className="flex items-center gap-1">
                            <span className="tabular-nums text-slate-500">{fmtHour(e.startAt)}</span>
                            <span className="truncate font-medium text-slate-800">{e.title}</span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1">
                            <span className="whitespace-nowrap text-slate-500">{t('{n} mâm', { n: e.finalTables ?? e.tables })}</span>
                            <StatusBadge status={e.status} className="whitespace-nowrap" />
                          </div>
                          {e.resources.length > 0 && <div className="truncate text-[11px] text-slate-500">{e.resources.join(', ')}</div>}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
