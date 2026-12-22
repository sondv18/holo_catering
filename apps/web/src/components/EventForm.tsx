// SPDX-License-Identifier: GPL-3.0-or-later
// Hộp thoại nhận tiệc / sửa tiệc: khách, giờ, địa điểm, số khách → gợi ý số mâm, thực đơn tiệc, phụ phí, ghi chú ăn kiêng, thiết bị.
// Giờ nhập theo giờ máy, gửi lên máy chủ dạng mili-giây UTC.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { EVENT_OCCASIONS as OCCASIONS, eventTotal, pricePerTable, suggestTables, type CategoryDto, type DishDto, type EventDto, type ShopDto } from '@ca/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd, fromLocalInput, toLocalInput } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { toast } from '../lib/store.ts';
import { Button, Field, Input, Modal, Select, Textarea } from './ui.tsx';

type Line = { dishId: string; qty: number };
interface Form {
  customerName: string;
  customerPhone: string;
  title: string;
  occasion: string;
  venue: string;
  start: string;
  end: string;
  guests: number;
  tables: number;
  reserveTables: number;
  serviceFee: number;
  dietaryNote: string;
  equipmentNote: string;
  note: string;
  menu: Line[];
  reason: string;
}


function fromEvent(e: EventDto): Form {
  return {
    customerName: e.customerName,
    customerPhone: e.customerPhone,
    title: e.title,
    occasion: e.occasion,
    venue: e.venue,
    start: toLocalInput(e.startAt),
    end: toLocalInput(e.endAt),
    guests: e.guests,
    tables: e.tables,
    reserveTables: e.reserveTables,
    serviceFee: e.serviceFee,
    dietaryNote: e.dietaryNote,
    equipmentNote: e.equipmentNote,
    note: e.note,
    menu: e.menu.map((m) => ({ dishId: m.dishId, qty: m.qty })),
    reason: '',
  };
}

function blank(): Form {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(11, 0, 0, 0);
  const s = d.getTime();
  return { customerName: '', customerPhone: '', title: '', occasion: '', venue: '', start: toLocalInput(s), end: toLocalInput(s + 3 * 3_600_000), guests: 0, tables: 1, reserveTables: 0, serviceFee: 0, dietaryNote: '', equipmentNote: '', note: '', menu: [], reason: '' };
}

export function EventForm({ event, onClose, onSaved }: { event?: EventDto; onClose: () => void; onSaved: (e: EventDto) => void }) {
  const [f, setF] = useState<Form>(() => (event ? fromEvent(event) : blank()));
  const [busy, setBusy] = useState(false);
  const [clientKey] = useState(newKey);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const cats = useQuery({ queryKey: ['menu-categories'], queryFn: () => api.get<CategoryDto[]>('/menu/categories') });
  const dishes = useQuery({ queryKey: ['menu-dishes'], queryFn: () => api.get<DishDto[]>('/menu/dishes') });
  const byId = useMemo(() => new Map((dishes.data ?? []).map((d) => [d.id, d])), [dishes.data]);
  const locked = !!event && event.status !== 'quote';
  // Giá món theo báo giá đã chụp (tiệc cũ) hoặc giá hiện tại (món mới thêm)
  const snap = new Map((event?.menu ?? []).map((m) => [m.dishId, m.unitPrice]));
  const unitPrice = (id: string) => snap.get(id) ?? byId.get(id)?.price ?? 0;
  const ppt = pricePerTable(f.menu.map((l) => ({ unitPrice: unitPrice(l.dishId), qty: l.qty })));
  const total = eventTotal({ pricePerTable: ppt, billedTables: f.tables, extraTables: 0, serviceFee: f.serviceFee, incidentCharges: 0, discount: event?.discount ?? 0 });
  const suggest = suggestTables(f.guests, shop.data?.guestsPerTable ?? 10);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true);
    try {
      const body = { ...f, startAt: fromLocalInput(f.start), endAt: fromLocalInput(f.end) };
      const r = event ? await api.put<EventDto>(`/events/${event.id}`, body) : await api.post<EventDto>('/events', { ...body, clientKey });
      toast(t('Đã lưu'));
      onSaved(r);
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const groups = (cats.data ?? []).map((c) => ({ c, items: (dishes.data ?? []).filter((d) => d.categoryId === c.id && d.active) })).filter((g) => g.items.length);
  const chosen = new Set(f.menu.map((l) => l.dishId));

  return (
    <Modal
      open
      wide="xl"
      onClose={onClose}
      title={event ? t('Sửa tiệc {code}', { code: event.code }) : t('Nhận tiệc mới')}
      footer={
        <>
          <div className="mr-auto text-sm text-slate-600">
            {t('Giá mâm')} <b className="tabular-nums">{fmtVnd(ppt)}</b> · {t('Tạm tính')} <b className="tabular-nums">{fmtVnd(total)}</b>
          </div>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={() => void save()} loading={busy} disabled={!f.customerName || !f.title || (locked && !f.reason)} data-tour="event-save">
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="grid content-start gap-3 sm:grid-cols-2" data-tour="event-info">
          <Field label={t('Tên khách')}>
            <Input value={f.customerName} onChange={(e) => set('customerName', e.target.value)} autoFocus />
          </Field>
          <Field label={t('Điện thoại')}>
            <Input value={f.customerPhone} onChange={(e) => set('customerPhone', e.target.value)} />
          </Field>
          <Field label={t('Tên tiệc')}>
            <Input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={t('Cỗ cưới nhà anh Minh')} />
          </Field>
          <Field label={t('Loại tiệc')}>
            <Select value={f.occasion} onChange={(e) => set('occasion', e.target.value)}>
              <option value="">—</option>
              {OCCASIONS.map((o) => (
                <option key={o} value={o}>
                  {t(o)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Địa điểm')} className="sm:col-span-2">
            <Input value={f.venue} onChange={(e) => set('venue', e.target.value)} />
          </Field>
          <Field label={t('Bắt đầu')}>
            <Input type="datetime-local" value={f.start} onChange={(e) => set('start', e.target.value)} />
          </Field>
          <Field label={t('Kết thúc')}>
            <Input type="datetime-local" value={f.end} onChange={(e) => set('end', e.target.value)} />
          </Field>
          <Field label={t('Số khách')} hint={suggest > 0 && suggest !== f.tables ? <button type="button" className="text-brand-700 hover:underline" onClick={() => set('tables', suggest)}>{t('Gợi ý {n} mâm', { n: suggest })}</button> : undefined}>
            <Input type="number" min={0} value={f.guests} onChange={(e) => set('guests', Number(e.target.value))} />
          </Field>
          <Field label={t('Số mâm')}>
            <Input type="number" min={1} value={f.tables} onChange={(e) => set('tables', Number(e.target.value))} />
          </Field>
          <Field label={t('Mâm dự phòng')} hint={t('Nấu sẵn, không tính tiền nếu không dùng.')}>
            <Input type="number" min={0} value={f.reserveTables} onChange={(e) => set('reserveTables', Number(e.target.value))} />
          </Field>
          <Field label={t('Phụ phí (vận chuyển, thiết bị, phục vụ)')}>
            <Input type="number" min={0} value={f.serviceFee} onChange={(e) => set('serviceFee', Number(e.target.value))} />
          </Field>
          <Field label={t('Yêu cầu ăn kiêng')} className="sm:col-span-2">
            <Input value={f.dietaryNote} onChange={(e) => set('dietaryNote', e.target.value)} placeholder={t('2 mâm chay, không hành…')} />
          </Field>
          <Field label={t('Thiết bị, dụng cụ cần mang')} className="sm:col-span-2">
            <Input value={f.equipmentNote} onChange={(e) => set('equipmentNote', e.target.value)} placeholder={t('Bàn ghế, phông bạt, bát đĩa…')} />
          </Field>
          <Field label={t('Ghi chú')} className="sm:col-span-2">
            <Textarea rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
          {locked && (
            <Field label={t('Lý do sửa (bắt buộc sau khi ký hợp đồng)')} className="sm:col-span-2">
              <Input value={f.reason} onChange={(e) => set('reason', e.target.value)} />
            </Field>
          )}
        </div>
        <div data-tour="event-menu">
          <div className="mb-2 text-sm font-medium text-slate-700">{t('Thực đơn mỗi mâm')}</div>
          {f.menu.length === 0 ? (
            <p className="mb-3 rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">{t('Chọn món ở danh sách dưới để thêm vào mâm.')}</p>
          ) : (
            <div className="mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {f.menu.map((l, idx) => {
                const d = byId.get(l.dishId);
                const name = d?.name ?? event?.menu.find((m) => m.dishId === l.dishId)?.name ?? '';
                return (
                  <div key={l.dishId} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    <span className="tabular-nums text-slate-500">{fmtVnd(unitPrice(l.dishId))}</span>
                    <button type="button" className="rounded p-1 hover:bg-slate-100" aria-label={t('Bớt')} onClick={() => set('menu', f.menu.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}>
                      <Minus size={14} />
                    </button>
                    <span className="w-6 text-center tabular-nums">{l.qty}</span>
                    <button type="button" className="rounded p-1 hover:bg-slate-100" aria-label={t('Thêm')} onClick={() => set('menu', f.menu.map((x, i) => (i === idx ? { ...x, qty: x.qty + 1 } : x)))}>
                      <Plus size={14} />
                    </button>
                    <button type="button" className="rounded p-1 text-red-600 hover:bg-red-50" aria-label={t('Bỏ món')} onClick={() => set('menu', f.menu.filter((_, i) => i !== idx))}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {groups.map((g) => (
              <div key={g.c.id}>
                <div className="mb-1 text-xs font-semibold uppercase text-slate-500">{g.c.name}</div>
                <div className="flex flex-wrap gap-1.5">
                  {g.items.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={chosen.has(d.id)}
                      onClick={() => set('menu', [...f.menu, { dishId: d.id, qty: 1 }])}
                      className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm hover:border-brand-500 disabled:border-brand-300 disabled:bg-brand-50 disabled:text-brand-700"
                    >
                      {d.name} <span className="text-xs text-slate-500">{fmtVnd(d.price)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {dishes.data && groups.length === 0 && <p className="text-sm text-slate-500">{t('Chưa có món. Vào Thực đơn để thêm món trước.')}</p>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
