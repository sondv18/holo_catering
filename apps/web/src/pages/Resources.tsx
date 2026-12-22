// SPDX-License-Identifier: GPL-3.0-or-later
// Bếp, đội phục vụ, xe: danh mục nguồn lực để phân công cho tiệc (xét trùng lịch) và chi phí mỗi tiệc.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { RESOURCE_KINDS, RESOURCE_KIND_LABELS, type ResourceDto, type ResourceKind } from '@ca/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Textarea } from '../components/ui.tsx';

type Form = Omit<ResourceDto, 'id'> & { id: string | null };
const CAPACITY_LABEL: Record<ResourceKind, string> = { kitchen: 'Số mâm nấu được', crew: 'Số người', vehicle: 'Số mâm chở được' };

export default function Resources() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['resources'], queryFn: () => api.get<ResourceDto[]>('/resources') });
  const [f, setF] = useState<Form | null>(null);
  const save = useMutation({
    mutationFn: (x: Form) => (x.id ? api.put(`/resources/${x.id}`, x) : api.post('/resources', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['resources'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <div>
      <PageHeader
        title={t('Bếp, đội, xe')}
        subtitle={t('Phân cho tiệc ở màn chi tiết tiệc; phần mềm chặn phân trùng giờ.')}
        actions={
          <Button onClick={() => setF({ id: null, kind: 'crew', name: '', capacity: 0, costPerEvent: 0, phone: '', note: '', active: true })} data-tour="resources-add">
            <Plus size={16} /> {t('Thêm')}
          </Button>
        }
      />
      {!q.data ? (
        <Loading />
      ) : q.data.length === 0 ? (
        <Empty title={t('Chưa có bếp, đội, xe')} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {RESOURCE_KINDS.map((k) => (
            <Card key={k} title={t(RESOURCE_KIND_LABELS[k])}>
              <div className="divide-y divide-slate-100">
                {q.data
                  .filter((r) => r.kind === k)
                  .map((r) => (
                    <button key={r.id} type="button" className="flex w-full items-center gap-2 py-2 text-left text-sm hover:text-brand-700" onClick={() => setF({ ...r })}>
                      <span className="flex-1">
                        <span className="font-medium">{r.name}</span> {!r.active && <Badge>{t('Ngừng dùng')}</Badge>}
                        <span className="block text-xs text-slate-500">
                          {t(CAPACITY_LABEL[r.kind])}: {r.capacity} {r.phone && `· ${r.phone}`}
                        </span>
                      </span>
                      <span className="tabular-nums text-slate-600">{fmtVnd(r.costPerEvent)}</span>
                    </button>
                  ))}
              </div>
            </Card>
          ))}
        </div>
      )}
      {f && (
        <Modal
          open
          onClose={() => setF(null)}
          title={f.id ? t('Sửa') : t('Thêm bếp, đội, xe')}
          footer={
            <>
              <Button variant="ghost" onClick={() => setF(null)}>
                {t('Hủy')}
              </Button>
              <Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>
                {t('Lưu')}
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Loại')}>
              <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ResourceKind })}>
                {RESOURCE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(RESOURCE_KIND_LABELS[k])}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Tên')}>
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t(CAPACITY_LABEL[f.kind])}>
              <Input type="number" min={0} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
            </Field>
            <Field label={t('Chi phí mỗi tiệc')} hint={t('Dùng khi ghi chi phí theo dự toán.')}>
              <Input type="number" min={0} value={f.costPerEvent} onChange={(e) => setF({ ...f, costPerEvent: Number(e.target.value) })} />
            </Field>
            <Field label={t('Điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}
            </label>
            <Field label={t('Ghi chú')} className="sm:col-span-2">
              <Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
