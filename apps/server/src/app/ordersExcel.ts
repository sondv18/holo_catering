// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Cài đặt > Sao lưu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO: phần riêng của từng ngành chỉ là hàm dailyOrderSheets() bên dưới
// (đơn là gì, cột nào). Phần còn lại (lịch xuất, tên file, giữ 5 bản, tải về) giữ nguyên.
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { EVENT_STATUS_LABELS, dayOf, dayStartMs, type EventStatus } from '@ca/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { backupOptions } from '../core/backup.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { EVENT_SELECT, moneyOf } from './events.ts';
import { getShop } from './shop.ts';

/** Số file Excel giữ lại. */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const SETTING = 'backupOrdersExcel';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;

type ColType = 'text' | 'money' | 'int' | 'datetime';
export interface Sheet {
  title: string;
  columns: { key: string; header: string; type?: ColType }[];
  rows: Record<string, unknown>[];
}

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>(SETTING, true);
}

export function setOrdersExcelEnabled(ctx: AppContext, actor: Actor, enabled: boolean): void {
  requirePerm(actor, 'settings.manage');
  ctx.db.tx(() => {
    ctx.setSetting(SETTING, enabled);
    ctx.audit(actor, 'settings.orders_excel', 'settings', SETTING, { enabled });
  });
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupOptions(ctx.opts.dataDir).dir, 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const tzOf = (ctx: AppContext) => getShop(ctx).timezone || undefined;

/** Ngày (yyyy-mm-dd) cách hôm nay `back` ngày, theo múi giờ của cơ sở (an toàn với giờ mùa hè). */
function dayBefore(ctx: AppContext, back: number): string {
  const tz = tzOf(ctx);
  const today = dayStartMs(dayOf(ctx.now(), tz), tz);
  return dayOf(today - back * 86400_000 + 12 * 3600_000, tz);
}

/** Khoảng [00:00, 24:00) của một ngày theo giờ cơ sở. */
function dayRange(ctx: AppContext, day: string): [number, number] {
  const tz = tzOf(ctx);
  const start = dayStartMs(day, tz);
  return [start, dayStartMs(dayOf(start + 36 * 3600_000, tz), tz)];
}

const METHOD: Record<string, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };

/**
 * PHẦN RIÊNG TỪNG APP: các trang tính cho đơn của một ngày.
 * HOLO Catering: Tiệc diễn ra trong ngày (mỗi tiệc một dòng, cả tiệc đã hủy kèm lý do; tiền tính như màn chi tiết tiệc)
 * + Thực đơn của các tiệc đó + Phiếu thu trong ngày (cọc, thu tiền, hoàn tiền của mọi tiệc).
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const [from, to] = dayRange(ctx, day);
  const shop = getShop(ctx);
  const events = ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.start_at >= ? AND e.start_at < ? ORDER BY e.start_at, e.code`, from, to);
  const menu = ctx.db.all<Row>(
    `SELECT e.code, m.name, m.unit, m.unit_price, m.qty FROM event_menu m JOIN events e ON e.id = m.event_id
     WHERE e.start_at >= ? AND e.start_at < ? ORDER BY e.start_at, e.code, m.sort`,
    from,
    to,
  );
  const payments = ctx.db.all<Row>(
    `SELECT p.*, e.code, e.title, e.customer_name, u.full_name AS staff FROM event_payments p JOIN events e ON e.id = p.event_id LEFT JOIN users u ON u.id = p.created_by
     WHERE p.created_at >= ? AND p.created_at < ? ORDER BY p.created_at`,
    from,
    to,
  );
  const kind: Record<string, string> = { deposit: 'Đặt cọc', payment: 'Thu tiền', refund: 'Hoàn tiền' };
  return [
    {
      title: 'Tiệc',
      columns: [
        { key: 'code', header: 'Mã tiệc' },
        { key: 'start', header: 'Bắt đầu', type: 'datetime' },
        { key: 'end', header: 'Kết thúc', type: 'datetime' },
        { key: 'title', header: 'Tên tiệc' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'phone', header: 'Điện thoại' },
        { key: 'venue', header: 'Địa điểm' },
        { key: 'guests', header: 'Số khách', type: 'int' },
        { key: 'tables', header: 'Số mâm tính tiền', type: 'int' },
        { key: 'price', header: 'Giá mâm', type: 'money' },
        { key: 'food', header: 'Tiền mâm', type: 'money' },
        { key: 'service', header: 'Phí dịch vụ', type: 'money' },
        { key: 'incident', header: 'Phát sinh', type: 'money' },
        { key: 'discount', header: 'Giảm giá', type: 'money' },
        { key: 'total', header: 'Tổng tiền', type: 'money' },
        { key: 'paid', header: 'Đã thu', type: 'money' },
        { key: 'balance', header: 'Còn lại', type: 'money' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: events.map((r) => {
        const m = moneyOf(r, shop);
        return {
          code: r.code,
          start: r.start_at,
          end: r.end_at,
          title: r.title,
          status: EVENT_STATUS_LABELS[r.status as EventStatus] ?? r.status,
          customer: r.customer_name,
          phone: r.customer_phone,
          venue: r.venue,
          guests: r.guests,
          tables: m.billedTables + m.extraTables,
          price: m.pricePerTable,
          food: m.foodAmount,
          service: m.serviceFee,
          incident: m.incidentCharges,
          discount: m.discount,
          total: m.total,
          paid: m.paid,
          balance: m.balance,
          note: [r.status === 'cancelled' && r.cancel_reason ? `Lý do hủy: ${r.cancel_reason}` : '', r.discount_reason ? `Giảm giá: ${r.discount_reason}` : '', r.note].filter(Boolean).join(' · '),
        };
      }),
    },
    {
      title: 'Thực đơn',
      columns: [
        { key: 'code', header: 'Mã tiệc' },
        { key: 'name', header: 'Tên món' },
        { key: 'unit', header: 'Đơn vị' },
        { key: 'qty', header: 'Số lượng / mâm', type: 'int' },
        { key: 'price', header: 'Đơn giá', type: 'money' },
      ],
      rows: menu.map((r) => ({ code: r.code, name: r.name, unit: r.unit, qty: r.qty, price: r.unit_price })),
    },
    {
      title: 'Phiếu thu',
      columns: [
        { key: 'code', header: 'Mã tiệc' },
        { key: 'at', header: 'Giờ', type: 'datetime' },
        { key: 'title', header: 'Tên tiệc' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'kind', header: 'Loại' },
        { key: 'method', header: 'Hình thức' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'staff', header: 'Người thu' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: payments.map((r) => ({
        code: r.code,
        at: r.created_at,
        title: r.title,
        customer: r.customer_name,
        kind: kind[r.kind] ?? r.kind,
        method: METHOD[r.method] ?? r.method,
        amount: r.kind === 'refund' ? -r.amount : r.amount,
        staff: r.staff ?? '',
        note: r.note,
      })),
    },
  ];
}

/** Ngày giờ theo múi giờ cơ sở, dạng Date có các thành phần UTC = giờ đồng hồ của cơ sở (Excel không có múi giờ). */
function wallDate(ms: number, tz?: string): Date {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return new Date(Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')));
}

async function sheetsToXlsx(sheets: Sheet[], tz?: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HOLO Catering';
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.slice(0, 31));
    ws.addRow(s.columns.map((c) => c.header));
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows)
      ws.addRow(
        s.columns.map((c) => {
          const v = r[c.key];
          if (v === null || v === undefined) return '';
          if (c.type === 'datetime') return typeof v === 'number' ? wallDate(v, tz) : '';
          return v;
        }),
      );
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.type === 'money' ? 14 : c.type === 'datetime' ? 18 : Math.max(10, c.header.length + 2);
      if (c.type === 'money' || c.type === 'int') col.numFmt = '#,##0';
      if (c.type === 'datetime') col.numFmt = 'hh:mm dd/mm/yyyy';
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày yyyy-mm-dd (ghi đè nếu đã có). Ngày không có đơn thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = `DonHang_${day}.xlsx`;
  const buf = await sheetsToXlsx(sheets, tzOf(ctx));
  const dir = ordersExcelDir(ctx);
  const tmp = path.join(dir, `${name}.tmp`);
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, path.join(dir, name));
  prune(dir);
  return name;
}

/**
 * Gọi định kỳ (cùng nhịp sao lưu hằng ngày). Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Ngày hôm nay chưa xuất vì còn đang diễn ra.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const yesterday = dayBefore(ctx, 1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = dayBefore(ctx, back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

/** Kiểm tra mỗi giờ (lần đầu sau 1 phút). */
export function scheduleDailyOrdersExcel(ctx: AppContext, log: (msg: string, err?: unknown) => void): NodeJS.Timeout {
  const tick = () => {
    runDailyOrdersExcel(ctx).then(
      (files) => files.length && log(`orders excel ok: ${files.join(', ')}`),
      (e) => log('daily orders excel failed', e),
    );
  };
  setTimeout(tick, 60_000).unref();
  const t = setInterval(tick, 3600_000);
  t.unref();
  return t;
}

export function listOrdersExcel(ctx: AppContext, actor: Actor) {
  requirePerm(actor, 'settings.manage');
  const dir = ordersExcelDir(ctx);
  const items = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
  return { enabled: ordersExcelEnabled(ctx), keep: ORDERS_EXCEL_KEEP, items };
}

export function readOrdersExcel(ctx: AppContext, actor: Actor, name: string): Buffer {
  requirePerm(actor, 'settings.manage');
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
