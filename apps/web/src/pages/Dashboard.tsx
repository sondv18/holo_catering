// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan: tiệc 15 ngày tới, tiệc sắp hết hạn chốt số lượng, tiệc chưa phân công, cảnh báo trùng lịch, tiền tháng này.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { AlertTriangle, CalendarClock, Plus } from 'lucide-react';
import type { DashboardDto } from '@ca/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtShort, fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Button, Card, Empty, Loading, PageHeader } from '../components/ui.tsx';
import { EventRow, Stat } from '../components/catering.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

export default function Dashboard() {
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<DashboardDto>('/dashboard'), refetchInterval: 60_000 });
  const d = q.data;
  return (
    <div>
      <PageHeader
        title={t('Tổng quan')}
        actions={
          can('event.manage') && (
            <Link to="/events?new=1">
              <Button data-tour="dash-new">
                <Plus size={16} /> {t('Nhận tiệc mới')}
              </Button>
            </Link>
          )
        }
      />
      <OnboardingChecklist />
      {!d ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tour="dash-stats">
            <Stat label={t('Đang báo giá')} value={d.counts.quote} />
            <Stat label={t('Đã ký hợp đồng')} value={d.counts.contract} />
            <Stat label={t('Đã chốt số lượng')} value={d.counts.confirmed} />
            <Stat label={t('Chờ quyết toán')} value={d.counts.done} />
            {d.money && (
              <>
                <Stat label={t('Thực thu tháng này')} value={fmtVnd(d.money.receivedMonth)} tone="emerald" />
                <Stat label={t('Lãi các tiệc tháng này')} value={fmtVnd(d.money.profitMonth)} />
                <Stat label={t('Công nợ khách')} value={fmtVnd(d.money.debt)} tone={d.money.debt > 0 ? 'red' : undefined} />
              </>
            )}
          </div>

          {(d.conflicts.length > 0 || d.overCapacityDays.length > 0) && (
            <Card title={<span className="flex items-center gap-2 text-red-700"><AlertTriangle size={18} /> {t('Cảnh báo trùng lịch')}</span>}>
              <ul className="space-y-1 text-sm">
                {d.conflicts.map((c, i) => (
                  <li key={i}>
                    {t('{name} được phân cho cả hai tiệc', { name: c.resourceName })}{' '}
                    <Link className="text-brand-700 hover:underline" to={`/events/${c.a.id}`}>{c.a.code}</Link> ({fmtShort(c.a.startAt)}) {t('và')}{' '}
                    <Link className="text-brand-700 hover:underline" to={`/events/${c.b.id}`}>{c.b.code}</Link> ({fmtShort(c.b.startAt)})
                  </li>
                ))}
                {d.overCapacityDays.map((x) => (
                  <li key={x.day}>{t('Ngày {day} đã nhận {n} mâm, vượt số mâm tối đa', { day: fmtDate(x.day), n: x.tables })}</li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid items-start gap-4 xl:grid-cols-2">
            <Card title={<span className="flex items-center gap-2"><CalendarClock size={18} /> {t('Sắp hết hạn chốt số lượng')}</span>}>
              {d.needConfirm.length === 0 ? (
                <p className="text-sm text-slate-500">{t('Không có tiệc nào cần chốt gấp.')}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {d.needConfirm.map((e) => (
                    <EventRow key={e.id} e={e} right={<span className="text-xs text-red-600">{t('Hạn chốt {at}', { at: fmtShort(e.lockDeadline) })}</span>} />
                  ))}
                </div>
              )}
            </Card>
            <Card title={t('Sắp diễn ra, chưa phân bếp/đội/xe')}>
              {d.unassigned.length === 0 ? (
                <p className="text-sm text-slate-500">{t('Các tiệc 3 ngày tới đã được phân công.')}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {d.unassigned.map((e) => (
                    <EventRow key={e.id} e={e} />
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card title={t('Tiệc 15 ngày tới')} actions={<Link to="/calendar" className="text-sm text-brand-700 hover:underline">{t('Xem lịch tiệc')}</Link>}>
            <div data-tour="dash-upcoming">
              {d.upcoming.length === 0 ? (
                <Empty title={t('Chưa có tiệc nào trong 15 ngày tới')} />
              ) : (
                <div className="divide-y divide-slate-100">
                  {d.upcoming.map((e) => (
                    <EventRow key={e.id} e={e} />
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
