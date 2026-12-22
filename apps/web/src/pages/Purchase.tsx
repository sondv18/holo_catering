// SPDX-License-Identifier: GPL-3.0-or-later
// Kế hoạch mua nguyên liệu: gộp định mức của các tiệc đã ký hợp đồng / đã chốt trong khoảng ngày; xuất Excel.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import type { PurchasePlanDto } from '@ca/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { dayStart, fmtShort, fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Button, Card, Empty, Field, Input, Loading, PageHeader } from '../components/ui.tsx';
import { PurchaseTable } from './EventDetail.tsx';

const iso = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Purchase() {
  const [from, setFrom] = useState(() => iso(dayStart(Date.now(), 1)));
  const [to, setTo] = useState(() => iso(dayStart(Date.now(), 3)));
  const f = new Date(`${from}T00:00`).getTime();
  const tt = dayStart(new Date(`${to}T00:00`).getTime(), 1);
  const q = useQuery({ queryKey: ['purchase', f, tt], queryFn: () => api.get<PurchasePlanDto>(`/purchase?from=${f}&to=${tt}`), enabled: !!from && !!to });
  const p = q.data;
  const exportXlsx = async () => {
    try {
      await download(`/purchase?from=${f}&to=${tt}&format=xlsx`, 'ke-hoach-mua.xlsx');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <div>
      <PageHeader
        title={t('Kế hoạch mua nguyên liệu')}
        subtitle={t('Tính từ định mức món × số mâm chốt (hoặc hợp đồng) + dự phòng + phát sinh, cộng hao hụt.')}
        actions={
          <Button variant="outline" onClick={() => void exportXlsx()}>
            <Download size={16} /> {t('Xuất Excel')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3" data-tour="purchase-range">
        <Field label={t('Tiệc từ ngày')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      {!p ? (
        <Loading />
      ) : p.events.length === 0 ? (
        <Empty title={t('Không có tiệc đã ký hợp đồng trong khoảng này')} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
          <Card title={t('Tiệc ({n})', { n: p.events.length })}>
            <div className="divide-y divide-slate-100 text-sm">
              {p.events.map((e) => (
                <Link key={e.id} to={`/events/${e.id}`} className="block py-1.5 hover:text-brand-700">
                  <div className="font-medium">{e.title}</div>
                  <div className="text-xs text-slate-500">
                    {e.code} · {fmtShort(e.startAt)} · {t('{n} mâm', { n: e.plannedTables })}
                  </div>
                </Link>
              ))}
            </div>
          </Card>
          <Card title={t('Nguyên liệu cần mua · {n}', { n: fmtVnd(p.total) })}>
            {p.dishesWithoutNorms.length > 0 && <p className="mb-2 text-sm text-amber-700">{t('Món chưa có định mức: {list}', { list: p.dishesWithoutNorms.join(', ') })}</p>}
            <PurchaseTable lines={p.lines} total={p.total} />
          </Card>
        </div>
      )}
    </div>
  );
}
