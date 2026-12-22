// SPDX-License-Identifier: GPL-3.0-or-later
// Trang in A4 cho một tiệc: /print/event/:id?doc=quote|contract|settle
//  - quote: báo giá (kèm mã VietQR số tiền cọc tối thiểu nếu cơ sở có tài khoản);
//  - contract: hợp đồng cung cấp tiệc (thông tin, thực đơn, tiền, cọc, điều khoản, chữ ký hai bên);
//  - settle: phiếu quyết toán (mâm chốt, phát sinh, đã thu, còn lại).
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { INCIDENT_KIND_LABELS, PAYMENT_KIND_LABELS, PAY_METHOD_LABELS, type EventDto, type ShopDto } from '@ca/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { autoPrint } from '../lib/print.ts';
import { useVietQr } from '../lib/vietqr.ts';

const TITLES = { quote: 'BÁO GIÁ TIỆC', contract: 'HỢP ĐỒNG CUNG CẤP TIỆC', settle: 'PHIẾU QUYẾT TOÁN TIỆC' } as const;

export default function PrintQuote() {
  const { id = '' } = useParams();
  const [sp] = useSearchParams();
  const doc = (['quote', 'contract', 'settle'].includes(sp.get('doc') ?? '') ? sp.get('doc') : 'quote') as keyof typeof TITLES;
  const ev = useQuery({ queryKey: ['event', id], queryFn: () => api.get<EventDto>(`/events/${id}`) });
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const e = ev.data;
  const s = shop.data;
  const m = e?.money;
  const qrAmount = !m ? 0 : doc === 'quote' ? Math.max(0, m.depositRequired - m.deposit) : Math.max(0, m.balance);
  const qr = useVietQr(s?.bankBin, s?.bankAccountNo, qrAmount, e?.code ?? '');
  const ready = !!e && !!s;
  useEffect(() => {
    if (ready) autoPrint();
  }, [ready]);
  if (!e || !s || !m) return null;

  return (
    <div data-print="doc" className="mx-auto max-w-[800px] bg-white p-8 text-[13px] leading-relaxed text-black">
      <style>{'@page { size: A4; margin: 14mm } body { background: #fff }'}</style>
      <header className="flex justify-between gap-4 border-b border-black pb-3">
        <div>
          <div className="text-lg font-bold">{s.name}</div>
          {s.address && <div>{s.address}</div>}
          {s.phone && <div>{t('Điện thoại')}: {s.phone}</div>}
        </div>
        <div className="text-right">
          <div>{e.code}</div>
          <div>{fmtDateTime(Date.now())}</div>
        </div>
      </header>
      <h1 className="my-4 text-center text-xl font-bold">{t(TITLES[doc])}</h1>

      <table className="mb-4 w-full">
        <tbody>
          <Row k={t('Khách hàng')} v={`${e.customerName}${e.customerPhone ? ' · ' + e.customerPhone : ''}`} />
          <Row k={t('Tiệc')} v={`${e.title}${e.occasion ? ' (' + t(e.occasion) + ')' : ''}`} />
          <Row k={t('Thời gian')} v={`${fmtDateTime(e.startAt)} – ${fmtDateTime(e.endAt)}`} />
          <Row k={t('Địa điểm')} v={e.venue} />
          <Row k={t('Số khách')} v={e.guests ? String(e.guests) : ''} />
          <Row k={t('Số mâm')} v={doc === 'settle' ? t('{a} mâm chốt, {b} mâm phát sinh, tính tiền {c} mâm', { a: e.finalTables ?? e.tables, b: m.extraTables, c: m.billedTables + m.extraTables }) : t('{n} mâm (dự phòng {r})', { n: e.finalTables ?? e.tables, r: e.reserveTables })} />
          {e.dietaryNote && <Row k={t('Yêu cầu ăn kiêng')} v={e.dietaryNote} />}
          {e.equipmentNote && <Row k={t('Thiết bị, dụng cụ')} v={e.equipmentNote} />}
          {doc !== 'settle' && <Row k={t('Hạn chốt số lượng')} v={fmtDateTime(e.lockDeadline)} />}
        </tbody>
      </table>

      <h2 className="mb-1 font-bold">{t('Thực đơn mỗi mâm')}</h2>
      <table className="mb-4 w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1">{t('Món')}</th>
            <th className="py-1 text-right">{t('Số phần')}</th>
            <th className="py-1 text-right">{t('Đơn giá')}</th>
            <th className="py-1 text-right">{t('Thành tiền')}</th>
          </tr>
        </thead>
        <tbody>
          {e.menu.map((l) => (
            <tr key={l.id} className="border-b border-slate-300">
              <td className="py-1">{l.name}</td>
              <td className="py-1 text-right">{l.qty}</td>
              <td className="py-1 text-right">{fmtVnd(l.unitPrice)}</td>
              <td className="py-1 text-right">{fmtVnd(l.unitPrice * l.qty)}</td>
            </tr>
          ))}
          <tr className="font-bold">
            <td className="py-1" colSpan={3}>
              {t('Giá mỗi mâm')}
            </td>
            <td className="py-1 text-right">{fmtVnd(m.pricePerTable)}</td>
          </tr>
        </tbody>
      </table>

      <div className="flex gap-6">
        <table className="mb-4 flex-1">
          <tbody>
            <Money k={t('{n} mâm × {p}', { n: m.billedTables + m.extraTables, p: fmtVnd(m.pricePerTable) })} v={m.foodAmount} />
            {m.serviceFee > 0 && <Money k={t('Phụ phí')} v={m.serviceFee} />}
            {doc === 'settle' && e.incidents.filter((x) => x.kind !== 'extra_tables' && x.charge > 0).map((x) => <Money key={x.id} k={`${t(INCIDENT_KIND_LABELS[x.kind])} ${x.note}`} v={x.charge} />)}
            {m.discount > 0 && <Money k={t('Giảm giá')} v={-m.discount} />}
            <Money k={t('Tổng tiền')} v={m.total} bold />
            {doc === 'quote' && m.depositRequired > 0 && <Money k={t('Đặt cọc tối thiểu')} v={m.depositRequired} />}
            {doc !== 'quote' && <Money k={t('Đã thanh toán')} v={m.paid} />}
            {doc !== 'quote' && <Money k={t('Còn lại')} v={m.balance} bold />}
          </tbody>
        </table>
        {qr && (
          <div className="text-center text-xs">
            <img data-print="vietqr" src={qr} alt="VietQR" className="mx-auto h-32 w-32" />
            <div>{t('Quét để chuyển khoản {n}', { n: fmtVnd(qrAmount) })}</div>
            <div>{s.bankAccountName}</div>
          </div>
        )}
      </div>

      {doc === 'settle' && e.payments.length > 0 && (
        <>
          <h2 className="mb-1 font-bold">{t('Các lần thanh toán')}</h2>
          <table className="mb-4 w-full">
            <tbody>
              {e.payments.map((p) => (
                <tr key={p.id} className="border-b border-slate-300">
                  <td className="py-1">{fmtDateTime(p.createdAt)}</td>
                  <td className="py-1">{t(PAYMENT_KIND_LABELS[p.kind])}</td>
                  <td className="py-1">{t(PAY_METHOD_LABELS[p.method])}</td>
                  <td className="py-1 text-right">{fmtVnd(p.kind === 'refund' ? -p.amount : p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {doc !== 'settle' && s.quoteTerms && (
        <>
          <h2 className="mb-1 font-bold">{t('Điều khoản')}</h2>
          <p className="mb-4 whitespace-pre-line">{s.quoteTerms}</p>
        </>
      )}

      {doc !== 'quote' && (
        <div className="mt-8 grid grid-cols-2 text-center">
          <div>
            <div className="font-bold">{t('Đại diện khách hàng')}</div>
            <div className="text-xs">{t('(Ký, ghi rõ họ tên)')}</div>
          </div>
          <div>
            <div className="font-bold">{t('Đại diện bên cung cấp')}</div>
            <div className="text-xs">{t('(Ký, ghi rõ họ tên)')}</div>
          </div>
        </div>
      )}
      {s.receiptFooter && <p className="mt-16 text-center italic">{s.receiptFooter}</p>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  if (!v) return null;
  return (
    <tr>
      <td className="w-44 py-0.5 align-top text-slate-700">{k}</td>
      <td className="py-0.5">{v}</td>
    </tr>
  );
}
function Money({ k, v, bold }: { k: string; v: number; bold?: boolean }) {
  return (
    <tr className={bold ? 'font-bold' : ''}>
      <td className="py-0.5">{k}</td>
      <td className="py-0.5 text-right">{fmtVnd(v)}</td>
    </tr>
  );
}
