// SPDX-License-Identifier: GPL-3.0-or-later
// Thực đơn: nhóm món, món (giá một phần trên một mâm) với định mức nguyên liệu, danh mục nguyên liệu (giá nhập, hao hụt).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import type { CategoryDto, DishDto, IngredientDto } from '@ca/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea } from '../components/ui.tsx';

export default function Menu() {
  const [tab, setTab] = useState<'items' | 'categories' | 'ingredients'>('items');
  return (
    <div>
      <PageHeader title={t('Thực đơn')} />
      <div data-tour="menu-tabs">
        <Tabs value={tab} onChange={setTab} items={[{ id: 'items', label: t('Món ăn') }, { id: 'categories', label: t('Nhóm món') }, { id: 'ingredients', label: t('Nguyên liệu') }]} />
      </div>
      {tab === 'items' ? <Items /> : tab === 'categories' ? <Categories /> : <Ingredients />}
    </div>
  );
}

type CatForm = { id: string | null; name: string; sort: number; active: boolean };

function Categories() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['menu-categories'], queryFn: () => api.get<CategoryDto[]>('/menu/categories') });
  const [f, setF] = useState<CatForm | null>(null);
  const save = useMutation({
    mutationFn: (x: CatForm) => (x.id ? api.put(`/menu/categories/${x.id}`, x) : api.post('/menu/categories', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['menu-categories'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Card title={t('Nhóm món')} actions={<Button size="sm" onClick={() => setF({ id: null, name: '', sort: 0, active: true })}><Plus size={16} /> {t('Thêm nhóm')}</Button>}>
      {!q.data ? <Loading /> : q.data.length === 0 ? <Empty title={t('Chưa có nhóm món')} /> : (
        <div className="divide-y divide-slate-100">
          {q.data.map((c) => (
            <div key={c.id} className="flex items-center gap-2 py-2">
              <span className="font-medium">{c.name}</span>
              {!c.active && <Badge color="slate">{t('Ẩn')}</Badge>}
              <Button className="ml-auto" size="xs" variant="outline" onClick={() => setF({ id: c.id, name: c.name, sort: c.sort, active: c.active })}>{t('Sửa')}</Button>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa nhóm') : t('Thêm nhóm')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>{t('Lưu')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('Tên nhóm')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('Khai vị, Món chính, Tráng miệng…')} /></Field>
            <Field label={t('Thứ tự hiển thị')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}

type ItemForm = {
  id: string | null;
  categoryId: string;
  name: string;
  unit: string;
  price: number;
  note: string;
  sort: number;
  active: boolean;
  norms: { ingredientId: string; qty: number }[];
};

function Items() {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ['menu-categories'], queryFn: () => api.get<CategoryDto[]>('/menu/categories') });
  const q = useQuery({ queryKey: ['menu-dishes'], queryFn: () => api.get<DishDto[]>('/menu/dishes') });
  const ings = useQuery({ queryKey: ['ingredients'], queryFn: () => api.get<IngredientDto[]>('/ingredients') });
  const [f, setF] = useState<ItemForm | null>(null);
  const groups: { id: string; name: string; items: DishDto[] }[] = [];
  if (q.data && cats.data) {
    for (const c of cats.data) {
      const items = q.data.filter((it) => it.categoryId === c.id);
      if (items.length) groups.push({ id: c.id, name: c.name, items });
    }
  }
  const save = useMutation({
    mutationFn: (x: ItemForm) => (x.id ? api.put(`/menu/dishes/${x.id}`, x) : api.post('/menu/dishes', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['menu-dishes'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const firstCat = cats.data?.[0]?.id ?? '';
  const ingList = (ings.data ?? []).filter((i) => i.active);
  const ingById = new Map((ings.data ?? []).map((i) => [i.id, i]));
  const normCost = f ? Math.round(f.norms.reduce((n, x) => n + x.qty * (ingById.get(x.ingredientId)?.unitCost ?? 0), 0)) : 0;
  const openNew = () => setF({ id: null, categoryId: firstCat, name: '', unit: '', price: 0, note: '', sort: 0, active: true, norms: [] });
  return (
    <Card title={t('Món ăn')} actions={<Button size="sm" disabled={!firstCat} onClick={openNew} data-tour="menu-add"><Plus size={16} /> {t('Thêm món')}</Button>}>
      {!q.data || !cats.data ? <Loading /> : !firstCat ? <Empty title={t('Hãy tạo nhóm món trước')} /> : q.data.length === 0 ? <Empty title={t('Chưa có món')} /> : (
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g.id}>
              <h3 className="mb-2 flex items-baseline gap-2 font-semibold text-slate-700">
                {g.name} <span className="text-xs font-normal text-slate-400">{g.items.length} {t('món')}</span>
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-slate-500"><tr><th className="px-3 py-2 font-medium">{t('Món')}</th><th className="px-3 py-2 text-right font-medium">{t('Giá một phần')}</th><th className="px-3 py-2 text-right font-medium">{t('Giá vốn nguyên liệu')}</th><th className="px-3 py-2 font-medium">{t('Định mức')}</th><th className="px-3 py-2" /></tr></thead>
                  <tbody>
                    {g.items.map((it) => (
                      <tr key={it.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-medium">{it.name} {it.unit && <span className="text-xs font-normal text-slate-500">({it.unit})</span>} {!it.active && <Badge color="slate">{t('Ẩn')}</Badge>}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtVnd(it.price)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">{fmtVnd(it.normCost)}</td>
                        <td className="px-3 py-2 text-xs text-slate-500">{it.norms.length ? it.norms.map((n) => `${n.ingredientName} ${n.qty} ${n.unit}`).join(', ') : <span className="text-amber-700">{t('Chưa có định mức')}</span>}</td>
                        <td className="px-3 py-2 text-right"><Button size="xs" variant="outline" onClick={() => setF({ ...it, norms: it.norms.map((n) => ({ ingredientId: n.ingredientId, qty: n.qty })) })}>{t('Sửa')}</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open wide onClose={() => setF(null)} title={f.id ? t('Sửa món') : t('Thêm món')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name || !f.categoryId || f.norms.some((n) => !n.ingredientId || n.qty <= 0)}>{t('Lưu')}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên món')} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={t('Nhóm')}><Select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label={t('Đơn vị')}><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder={t('đĩa, bát, nồi…')} /></Field>
            <Field label={t('Giá một phần trên mâm (đồng)')}><Input type="number" value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
            <Field label={t('Thứ tự')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <Field label={t('Ghi chú')} className="sm:col-span-2"><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang phục vụ')}</label>
            <div className="sm:col-span-2" data-tour="menu-norms">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">{t('Định mức nguyên liệu cho một phần')} · {t('giá vốn {n}', { n: fmtVnd(normCost) })}</span>
                <Button size="xs" variant="outline" disabled={!ingList.length} onClick={() => setF({ ...f, norms: [...f.norms, { ingredientId: ingList.find((i) => !f.norms.some((n) => n.ingredientId === i.id))?.id ?? '', qty: 0 }] })}><Plus size={14} /> {t('Thêm')}</Button>
              </div>
              {!ingList.length && <p className="text-xs text-slate-500">{t('Khai báo nguyên liệu ở thẻ Nguyên liệu trước.')}</p>}
              <div className="space-y-2">
                {f.norms.map((n, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Select className="flex-1" value={n.ingredientId} onChange={(e) => setF({ ...f, norms: f.norms.map((x, i) => (i === idx ? { ...x, ingredientId: e.target.value } : x)) })}>
                      <option value="">—</option>
                      {ingList.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                    </Select>
                    <Input className="w-28" type="number" step="0.01" min={0} value={n.qty} onChange={(e) => setF({ ...f, norms: f.norms.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)) })} aria-label={t('Số lượng')} />
                    <span className="w-10 text-xs text-slate-500">{ingById.get(n.ingredientId)?.unit}</span>
                    <Button size="sm" variant="ghost" onClick={() => setF({ ...f, norms: f.norms.filter((_, i) => i !== idx) })} aria-label={t('Xóa')}><Trash2 size={16} /></Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}

type IngForm = Omit<IngredientDto, 'id'> & { id: string | null };

function Ingredients() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ingredients'], queryFn: () => api.get<IngredientDto[]>('/ingredients') });
  const [f, setF] = useState<IngForm | null>(null);
  const save = useMutation({
    mutationFn: (x: IngForm) => (x.id ? api.put(`/ingredients/${x.id}`, x) : api.post('/ingredients', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ingredients'] });
      void qc.invalidateQueries({ queryKey: ['menu-dishes'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Card title={t('Nguyên liệu')} actions={<Button size="sm" onClick={() => setF({ id: null, name: '', unit: 'kg', unitCost: 0, wastePct: 0, supplier: '', note: '', active: true })}><Plus size={16} /> {t('Thêm nguyên liệu')}</Button>}>
      {!q.data ? <Loading /> : q.data.length === 0 ? <Empty title={t('Chưa có nguyên liệu')} /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-slate-500"><tr><th className="py-2 font-medium">{t('Nguyên liệu')}</th><th className="py-2 text-right font-medium">{t('Giá nhập')}</th><th className="py-2 text-right font-medium">{t('Hao hụt')}</th><th className="py-2 font-medium">{t('Nhà cung cấp')}</th><th /></tr></thead>
            <tbody>
              {q.data.map((i) => (
                <tr key={i.id} className="border-t border-slate-100">
                  <td className="py-2 font-medium">{i.name} {!i.active && <Badge>{t('Ẩn')}</Badge>}</td>
                  <td className="py-2 text-right tabular-nums">{fmtVnd(i.unitCost)} / {i.unit}</td>
                  <td className="py-2 text-right tabular-nums">{i.wastePct}%</td>
                  <td className="py-2 text-slate-600">{i.supplier}</td>
                  <td className="py-2 text-right"><Button size="xs" variant="outline" onClick={() => setF({ ...i })}>{t('Sửa')}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa nguyên liệu') : t('Thêm nguyên liệu')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name || !f.unit}>{t('Lưu')}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên nguyên liệu')} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={t('Đơn vị')}><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder={t('kg, lít, quả…')} /></Field>
            <Field label={t('Giá nhập một đơn vị')}><Input type="number" min={0} value={f.unitCost} onChange={(e) => setF({ ...f, unitCost: Number(e.target.value) })} /></Field>
            <Field label={t('Hao hụt khi sơ chế (%)')}><Input type="number" min={0} max={100} value={f.wastePct} onChange={(e) => setF({ ...f, wastePct: Number(e.target.value) })} /></Field>
            <Field label={t('Nhà cung cấp')}><Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} /></Field>
            <Field label={t('Ghi chú')} className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}
