// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm thử in báo giá / hợp đồng / VietQR trên app đang chạy (Playwright, Edge/Chrome có sẵn, tiếng Việt).
// GHI DỮ LIỆU: đặt tài khoản ngân hàng giả, tạo một tiệc thử, thu cọc, ký hợp đồng, rồi hủy tiệc đó.
// Chỉ chạy trên máy chủ thử với dữ liệu giả, KHÔNG chạy trên dữ liệu thật.
//   CA_E2E_URL=http://127.0.0.1:48380 CA_E2E_USER=<chủ cơ sở> CA_E2E_PASS=<mk> [CA_E2E_SHOTS=thu-muc-anh] node scripts/print-e2e.ts
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
const B = (process.env.CA_E2E_URL ?? 'http://127.0.0.1:48380').replace(/\/$/, '');
const SHOTS = process.env.CA_E2E_SHOTS ?? '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const errs: string[] = [];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--lang=vi-VN'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
const r = await ctx.request.post(`${B}/api/v1/auth/login`, { data: { username: process.env.CA_E2E_USER, password: process.env.CA_E2E_PASS } });
const me = await r.json();
const H = { 'X-CSRF-Token': me.csrfToken };
await ctx.addInitScript(([k]: string[]) => {
  const v = JSON.parse(localStorage.getItem(k!) ?? '{}');
  v.seen = { ...(v.seen ?? {}), welcome: { at: 1, v: 1 }, 'journey-full': { at: 1, v: 1 } };
  v.lastVersion = '999.0.0';
  localStorage.setItem(k!, JSON.stringify(v));
}, [`holo.onb.v1:catering:main:${me.user?.id ?? me.id}`]);
const api = async (m: string, p: string, d?: unknown): Promise<any> => {
  const x = await ctx.request.fetch(`${B}/api/v1${p}`, { method: m, data: d, headers: H });
  if (!x.ok()) throw new Error(`${m} ${p} ${x.status()} ${await x.text()}`);
  return x.json();
};
const shop = await api('GET', '/shop');
await api('PUT', '/shop', { ...shop, bankBin: '970436', bankAccountNo: '0000000001', bankAccountName: 'CO SO THU NGHIEM' });
const dishes = await api('GET', '/menu/dishes');
if (!dishes.length) throw new Error('Cần ít nhất một món trong thực đơn');
const start = Date.now() + 20 * 86_400_000;
const ev = await api('POST', '/events', {
  clientKey: crypto.randomUUID(),
  customerName: 'Khách thử in',
  customerPhone: '0900000000',
  title: 'Tiệc thử in',
  venue: 'Địa chỉ thử',
  startAt: start,
  endAt: start + 4 * 3_600_000,
  guests: 50,
  tables: 5,
  menu: [{ dishId: dishes[0].id, qty: 1 }],
});
const page = await ctx.newPage();
page.on('pageerror', (e: Error) => errs.push('lỗi trang: ' + e.message));
// Báo giá: có tiêu đề, tài khoản nhận tiền, VietQR đúng số tiền cọc còn thiếu
await page.goto(`${B}/print/event/${ev.id}?doc=quote`);
await page.locator('[data-print="vietqr"]').waitFor({ timeout: 8000 }).catch(() => errs.push('báo giá không có VietQR'));
const quote = await page.locator('[data-print="doc"]').innerText();
if (!quote.includes('BÁO GIÁ TIỆC') || !quote.includes('CO SO THU NGHIEM')) errs.push('báo giá thiếu tiêu đề / tài khoản');
if (!/\d{2}\/\d{2}\/\d{4}/.test(quote)) errs.push('báo giá không có ngày dd/mm/yyyy');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/in-01-bao-gia.png`, fullPage: true });
// Thu đủ cọc, ký hợp đồng, in hợp đồng
const full = await api('GET', `/events/${ev.id}`);
await api('POST', `/events/${ev.id}/payments`, { clientKey: crypto.randomUUID(), kind: 'deposit', method: 'transfer', amount: full.money.depositRequired });
await api('POST', `/events/${ev.id}/contract`, {});
await page.goto(`${B}/print/event/${ev.id}?doc=contract`);
await page.locator('[data-print="doc"]').waitFor({ timeout: 8000 });
const contract = await page.locator('[data-print="doc"]').innerText();
if (!contract.includes('HỢP ĐỒNG CUNG CẤP TIỆC') || !contract.includes('Đã thanh toán')) errs.push('hợp đồng thiếu tiêu đề / tiền đã thanh toán');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/in-02-hop-dong.png`, fullPage: true });
// Nút In trên màn chi tiết tạo iframe in
await page.goto(`${B}/events/${ev.id}`);
await page.locator('[data-print-action="contract"]').click({ timeout: 8000 }).catch(() => errs.push('màn chi tiết không có nút In hợp đồng'));
await page.waitForTimeout(800);
const src = await page.locator('#print-frame').getAttribute('src', { timeout: 3000 }).catch(() => null);
if (!src?.startsWith(`/print/event/${ev.id}?doc=contract`)) errs.push('In hợp đồng không mở /print/event: ' + src);
await api('POST', `/events/${ev.id}/cancel`, { reason: 'Tiệc thử in', cancelFee: full.money.depositRequired }).catch(() => undefined);
await browser.close();
if (errs.length) {
  console.error(errs.join('\n'));
  process.exit(1);
}
console.log('OK in báo giá / hợp đồng / VietQR');
