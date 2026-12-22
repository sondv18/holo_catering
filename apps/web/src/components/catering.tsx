// SPDX-License-Identifier: GPL-3.0-or-later
// Thành phần dùng chung cho các màn tiệc: nhãn trạng thái, thẻ số liệu, dòng tiệc.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { EVENT_STATUS_COLORS, EVENT_STATUS_LABELS, type EventStatus, type EventSummaryDto } from '@ca/shared';
import { t } from '../lib/i18n.ts';
import { fmtShort, fmtVnd } from '../lib/format.ts';
import { Badge, cx } from './ui.tsx';

export function StatusBadge({ status, className }: { status: EventStatus; className?: string }) {
  return <Badge color={EVENT_STATUS_COLORS[status]} className={className}>{t(EVENT_STATUS_LABELS[status])}</Badge>;
}

export function Stat({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: 'red' | 'emerald' | 'amber' }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className={cx('mt-1 text-lg font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl', tone === 'red' ? 'text-red-600' : tone === 'emerald' ? 'text-emerald-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900')}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

/** Một dòng tiệc gọn: giờ, tên, khách, số mâm, trạng thái. */
export function EventRow({ e, right }: { e: EventSummaryDto; right?: ReactNode }) {
  return (
    <Link to={`/events/${e.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2 hover:bg-slate-50">
      <span className="w-24 shrink-0 text-sm tabular-nums text-slate-500">{fmtShort(e.startAt)}</span>
      <span className="min-w-0 flex-1 basis-48">
        <span className="font-medium text-slate-900">{e.title}</span>
        <span className="ml-2 text-sm text-slate-500">
          {e.customerName} · {e.code}
        </span>
      </span>
      <span className="text-sm tabular-nums text-slate-600">{t('{n} mâm', { n: e.finalTables ?? e.tables })}</span>
      <StatusBadge status={e.status} />
      {right}
    </Link>
  );
}

export const money = (n: number) => fmtVnd(n);
