// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: thông tin cơ sở + quy định dịch vụ tiệc, giao diện & ngôn ngữ, tài khoản & điều khoản.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ShopDto } from '@ca/shared';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api, errMsg, download } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { LegalSummary } from '../components/Terms.tsx';
import { Button, Card, Field, Input, Loading, PageHeader, Switch, Tabs, Textarea } from '../components/ui.tsx';
import { OnboardingSettingsCard } from '../onboarding/index.ts';

type Tab = 'shop' | 'backup' | 'appearance' | 'account';

export default function Settings() {
  const can = useApp((s) => s.can);
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(can('settings.manage') ? [{ id: 'shop' as Tab, label: t('Cơ sở') }, { id: 'backup' as Tab, label: t('Sao lưu') }] : []),
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản & điều khoản') },
  ];
  const want = sp.get('tab') ?? '';
  const tab: Tab = items.find((i) => i.id === want)?.id ?? items[0]!.id;
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <Tabs value={tab} onChange={setTab} items={items} />
      {tab === 'shop' && <Shop />}
      {tab === 'backup' && (
        <div className="max-w-3xl">
          <OrdersExcelCard />
        </div>
      )}
      {tab === 'appearance' && (
        <div className="space-y-4">
          <div data-tour="settings-appearance">
            <Appearance />
          </div>
          <OnboardingSettingsCard />
        </div>
      )}
      {tab === 'account' && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Account />
          <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
            <LegalSummary />
          </Card>
        </div>
      )}
    </div>
  );
}

function Shop() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const [f, setF] = useState<ShopDto | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  if (!f) return <Loading />;
  const dirty = JSON.stringify(f) !== JSON.stringify(q.data);
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/shop', f);
      await qc.invalidateQueries({ queryKey: ['shop'] });
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Hiện trên giao diện, báo giá và hợp đồng in.')}</p>
        <Button onClick={save} loading={busy} disabled={!dirty} data-tour="settings-save">
          {dirty ? t('Lưu thay đổi') : t('Đã lưu')}
        </Button>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="settings-shop">
        <Card title={t('Thông tin cơ sở')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên cơ sở')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label={t('Múi giờ')} hint={t('Dùng để tính ngày của tiệc và báo cáo. Để trống: theo giờ của máy chạy phần mềm.')} className="sm:col-span-2">
              <Input value={f.timezone} placeholder="Asia/Ho_Chi_Minh" onChange={(e) => setF({ ...f, timezone: e.target.value })} />
            </Field>
          </div>
        </Card>
        </div>
        <div data-tour="settings-bank">
        <Card title={t('Tài khoản nhận chuyển khoản')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Mã BIN ngân hàng')} hint={t('6 chữ số theo chuẩn VietQR.')}>
              <Input value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
            </Field>
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.trim() })} />
            </Field>
            <Field label={t('Tên chủ tài khoản')} className="sm:col-span-2">
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
          </div>
        </Card>
        </div>
        <div data-tour="settings-rules">
        <Card title={t('Quy định nhận tiệc')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Số khách mỗi mâm')} hint={t('Gợi ý số mâm khi nhập số khách.')}>
              <Input type="number" value={f.guestsPerTable} onChange={(e) => setF({ ...f, guestsPerTable: Number(e.target.value) })} />
            </Field>
            <Field label={t('Cọc tối thiểu (%)')} hint={t('Phải thu đủ mới ký hợp đồng. 0 = không bắt buộc.')}>
              <Input type="number" value={f.depositPct} onChange={(e) => setF({ ...f, depositPct: Number(e.target.value) })} />
            </Field>
            <Field label={t('Hạn chốt số lượng (ngày trước tiệc)')} hint={t('Quá hạn chỉ quản lý chốt được, phải ghi lý do.')}>
              <Input type="number" value={f.lockDays} onChange={(e) => setF({ ...f, lockDays: Number(e.target.value) })} />
            </Field>
            <Field label={t('Cho giảm mâm khi chốt (%)')} hint={t('Giảm nhiều hơn vẫn tính tiền theo mức tối thiểu.')}>
              <Input type="number" value={f.reduceTolerancePct} onChange={(e) => setF({ ...f, reduceTolerancePct: Number(e.target.value) })} />
            </Field>
            <Field label={t('Khoảng đệm trùng lịch (phút)')} hint={t('Thời gian chuẩn bị, di chuyển, thu hồi trước và sau tiệc.')}>
              <Input type="number" value={f.bufferMinutes} onChange={(e) => setF({ ...f, bufferMinutes: Number(e.target.value) })} />
            </Field>
            <Field label={t('Số mâm tối đa một ngày')} hint={t('Vượt thì cảnh báo trên lịch. 0 = không giới hạn.')}>
              <Input type="number" value={f.maxTablesPerDay} onChange={(e) => setF({ ...f, maxTablesPerDay: Number(e.target.value) })} />
            </Field>
          </div>
        </Card>
        </div>
        <Card title={t('In báo giá, hợp đồng')}>
          <div className="grid gap-3">
            <Field label={t('Điều khoản in cuối báo giá, hợp đồng')}>
              <Textarea rows={5} value={f.quoteTerms} onChange={(e) => setF({ ...f, quoteTerms: e.target.value })} />
            </Field>
            <Field label={t('Lời cảm ơn cuối phiếu')}>
              <Input value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Đổi mật khẩu · {name}', { name: `${me.fullName} (@${me.username})` })}>
      <div className="space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}

const fileSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

interface OrdersExcelDto {
  enabled: boolean;
  keep: number;
  items: { name: string; size: number; createdAt: number }[];
}

/** Excel đơn hàng hằng ngày: bật/tắt và tải các file đã lưu cạnh bản sao lưu. */
function OrdersExcelCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders-excel'], queryFn: () => api.get<OrdersExcelDto>('/admin/orders-excel') });
  const [busy, setBusy] = useState(false);
  const d = q.data;
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      qc.setQueryData(['orders-excel'], await api.put<OrdersExcelDto>('/admin/orders-excel', { enabled: on }));
      toast(on ? t('Đã bật xuất Excel đơn hàng hằng ngày') : t('Đã tắt xuất Excel đơn hàng hằng ngày'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-tour="settings-orders-excel">
      <Card title={t('Excel đơn hàng hằng ngày')}>
        {!d ? (
          <Loading />
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <Switch checked={d.enabled} disabled={busy} onChange={(v) => void toggle(v)} label={t('Xuất Excel danh sách đơn hàng mỗi ngày')} />
              <div>
                <div className="font-medium">{t('Xuất Excel danh sách đơn hàng mỗi ngày')}</div>
                <p className="text-slate-500">{t('Sau mỗi ngày, tự lưu file Excel các tiệc diễn ra trong ngày (kèm thực đơn) và các phiếu thu trong ngày cạnh bản sao lưu. Giữ {n} bản gần nhất. Mở được bằng Excel hoặc Google Sheets mà không cần phần mềm.', { n: d.keep })}</p>
              </div>
            </div>
            {d.items.length > 0 ? (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {d.items.map((f) => (
                  <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="flex items-center gap-2 font-mono text-xs">
                      <FileSpreadsheet size={14} className="text-emerald-600" /> {f.name}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-xs text-slate-500">{fileSize(f.size)}</span>
                      <Button size="sm" variant="outline" onClick={() => void download(`/admin/orders-excel/${encodeURIComponent(f.name)}/download`, f.name).catch((e) => toast(errMsg(e), 'error'))}>
                        <Download size={14} /> {t('Tải về')}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-slate-500">{t('Chưa có file nào. File của một ngày được tạo sau khi ngày đó kết thúc (ngày không có đơn thì không tạo file).')}</div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
