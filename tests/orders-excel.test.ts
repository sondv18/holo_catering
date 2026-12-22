// SPDX-License-Identifier: GPL-3.0-or-later
// Excel đơn hàng hằng ngày: tùy chọn trong Cài đặt > Sao lưu, mặc định bật, giữ 5 bản gần nhất.
// Với nấu cỗ: tiệc diễn ra trong ngày (kèm thực đơn) + phiếu thu trong ngày.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { EventDto } from '@ca/shared';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/app/ordersExcel.ts';
import { Client, H, eventInput, key, makeApp, seedCatalog, setupOwner, type TestApp } from './helpers.ts';

// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');
const DAY = 86400_000;
const clock = { now: 0 };
let dir: string;
let t: TestApp;
let c: Client;
let cat: Awaited<ReturnType<typeof seedCatalog>>;

beforeEach(async () => {
  clock.now = Date.UTC(2026, 11, 14, 1, 30); // 08:30 ngày 14/12/2026 giờ Việt Nam
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-xl-'));
  t = await makeApp(() => clock.now);
  t.ctx.opts.dataDir = dir;
  c = await setupOwner(t.app);
  const shop = await c.ok('GET', '/shop');
  await c.ok('PUT', '/shop', { ...shop, timezone: 'Asia/Ho_Chi_Minh' });
  cat = await seedCatalog(c);
});
afterEach(async () => {
  await t.app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Tiệc 11:00 hôm nay, thu cọc 3.000.000 tiền mặt; thêm 1 tiệc 17:00 bị hủy có lý do. */
async function oneDay() {
  const start = clock.now + 2.5 * H; // 11:00 giờ VN
  const e = await c.ok<EventDto>('POST', '/events', eventInput(cat, start));
  const paid = await c.ok<EventDto>('POST', `/events/${e.id}/payments`, { clientKey: key(), kind: 'deposit', method: 'cash', amount: 3_000_000 });
  const x = await c.ok<EventDto>('POST', '/events', eventInput(cat, start + 6 * H, { title: 'Tiệc tân gia' }));
  await c.ok('POST', `/events/${x.id}/cancel`, { reason: 'Khách đổi ngày', cancelFee: 0 });
  return paid;
}

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file: tiệc, thực đơn, phiếu thu; chạy lại không trùng', async () => {
    expect((await c.ok('GET', '/admin/orders-excel')).enabled).toBe(true);
    const e = await oneDay();
    expect(await runDailyOrdersExcel(t.ctx)).toEqual([]); // ngày đang diễn ra chưa xuất
    clock.now += DAY;
    expect(await runDailyOrdersExcel(t.ctx)).toEqual(['DonHang_2026-12-14.xlsx']);
    expect(await runDailyOrdersExcel(t.ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(t.ctx), 'DonHang_2026-12-14.xlsx'));
    const ev = wb.getWorksheet('Tiệc')!;
    expect(ev.rowCount).toBe(3);
    expect(ev.getRow(1).getCell(16).value).toBe('Tổng tiền');
    expect(ev.getRow(2).getCell(1).value).toBe(e.code);
    expect(ev.getRow(2).getCell(16).value).toBe(e.money.total);
    expect(ev.getRow(2).getCell(17).value).toBe(3_000_000);
    expect(ev.getRow(2).getCell(18).value).toBe(e.money.total - 3_000_000);
    const start = ev.getRow(2).getCell(2).value as Date; // giờ cơ sở (11:00), không theo giờ máy chủ
    expect([start.getUTCHours(), start.getUTCMinutes(), start.getUTCDate()]).toEqual([11, 0, 14]);
    expect(ev.getColumn(16).numFmt).toBe('#,##0');
    expect(ev.getRow(3).getCell(5).value).toBe('Đã hủy');
    expect(String(ev.getRow(3).getCell(19).value)).toContain('Khách đổi ngày');
    expect(wb.getWorksheet('Thực đơn')!.rowCount).toBe(5); // 2 món × 2 tiệc
    const pays = wb.getWorksheet('Phiếu thu')!;
    expect(pays.rowCount).toBe(2);
    expect(pays.getRow(2).getCell(5).value).toBe('Đặt cọc');
    expect(pays.getRow(2).getCell(6).value).toBe('Tiền mặt');
    expect(pays.getRow(2).getCell(7).value).toBe(3_000_000);
  });

  it('máy tắt nhiều ngày: xuất bù các ngày có tiệc / phiếu thu, ghi nhớ ngày đã xuất', async () => {
    await oneDay();
    clock.now += 2 * DAY;
    await oneDay();
    clock.now += 3 * DAY;
    expect(await runDailyOrdersExcel(t.ctx)).toEqual(['DonHang_2026-12-14.xlsx', 'DonHang_2026-12-16.xlsx']);
    expect(t.ctx.getMeta('orders_excel_last_day')).toBe('2026-12-18');
  });

  it('API liệt kê và tải về; người không có quyền cài đặt bị chặn; tên file lạ bị chặn', async () => {
    await oneDay();
    clock.now += DAY;
    await runDailyOrdersExcel(t.ctx);
    const list = await c.ok('GET', '/admin/orders-excel');
    expect(list.keep).toBe(5);
    expect(list.items.map((f: { name: string }) => f.name)).toEqual(['DonHang_2026-12-14.xlsx']);
    const dl = await c.req('GET', '/admin/orders-excel/DonHang_2026-12-14.xlsx/download');
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect(dl.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect((await c.req('GET', '/admin/orders-excel/..%2Fcatering.db/download')).statusCode).toBe(422);
    expect((await c.req('GET', '/admin/orders-excel/DonHang_2020-01-01.xlsx/download')).statusCode).toBe(404);
    for (const role of ['manager', 'accountant']) {
      await c.ok('POST', '/users', { username: `u_${role}`, fullName: role, role, password: 'matkhau123' });
      const u = new Client(t.app);
      await u.login(`u_${role}`, 'matkhau123');
      expect((await u.req('GET', '/admin/orders-excel')).statusCode).toBe(403);
      expect((await u.req('GET', '/admin/orders-excel/DonHang_2026-12-14.xlsx/download')).statusCode).toBe(403);
      expect((await u.req('PUT', '/admin/orders-excel', { enabled: false })).statusCode).toBe(403);
    }
  });

  it('giữ 5 bản gần nhất, không xóa file khác', async () => {
    await oneDay();
    const xl = ordersExcelDir(t.ctx);
    for (let d = 1; d <= 6; d++) fs.writeFileSync(path.join(xl, `DonHang_2026-12-0${d}.xlsx`), 'x');
    fs.writeFileSync(path.join(xl, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(t.ctx, '2026-12-14')).toBe('DonHang_2026-12-14.xlsx');
    const kept = fs.readdirSync(xl).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', 'DonHang_2026-12-14.xlsx']);
    expect(fs.existsSync(path.join(xl, 'ghi-chu.txt'))).toBe(true);
  });

  it('ngày không có tiệc / phiếu thu không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(t.ctx, '2026-12-14')).toBeNull();
    expect((await c.ok('PUT', '/admin/orders-excel', { enabled: false })).enabled).toBe(false);
    expect((await c.ok('GET', '/admin/orders-excel')).enabled).toBe(false);
    await oneDay();
    clock.now += DAY;
    expect(await runDailyOrdersExcel(t.ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(t.ctx))).toEqual([]);
  });
});
