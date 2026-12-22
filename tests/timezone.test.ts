// SPDX-License-Identifier: GPL-3.0-or-later
// Ngày / nửa đêm / tháng tính theo múi giờ của cơ sở, không theo múi giờ máy chủ
// (VPS, Docker thường chạy UTC; cơ sở ở Việt Nam UTC+7). Giờ tiệc lưu mili-giây UTC.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CalendarDto, DashboardDto, ShopDto } from '@ca/shared';
import { dayStartMs, hourOf } from '@ca/shared';
import { D, H, eventInput, key, makeApp, seedCatalog, setupOwner } from './helpers.ts';

const oldTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'UTC'; // máy chủ chạy UTC
});
afterAll(() => {
  process.env.TZ = oldTz;
});

describe('múi giờ của cơ sở', () => {
  it('dayStartMs / hourOf theo múi giờ cho trước', () => {
    expect(new Date(dayStartMs('2026-12-20', 'Asia/Ho_Chi_Minh')).toISOString()).toBe('2026-12-19T17:00:00.000Z');
    expect(new Date(dayStartMs('2026-12-20', 'UTC')).toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(new Date(dayStartMs('2026-03-08', 'America/New_York')).toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(hourOf(Date.parse('2026-12-19T18:30:00Z'), 'Asia/Ho_Chi_Minh')).toBe(1);
  });

  it('BR-12 tiệc 06:00 sáng giờ VN tính vào đúng ngày trên lịch; tiền thu lúc 01:30 sáng vào đúng tháng', async () => {
    let now = Date.parse('2026-11-30T18:30:00Z'); // 01:30 ngày 01/12 giờ VN
    const t = await makeApp(() => now);
    try {
      const c = await setupOwner(t.app);
      const shop = await c.ok<ShopDto>('GET', '/shop');
      await c.ok('PUT', '/shop', { ...shop, timezone: 'Asia/Ho_Chi_Minh' });
      const cat = await seedCatalog(c);
      const start = Date.parse('2026-12-09T23:00:00Z'); // 06:00 ngày 10/12 giờ VN
      const e = await c.ok('POST', '/events', eventInput(cat, start));
      await c.ok('POST', `/events/${e.id}/payments`, { clientKey: key(), kind: 'deposit', method: 'cash', amount: 1_200_000 });
      await c.ok('POST', `/events/${e.id}/contract`, {});
      const cal = await c.ok<CalendarDto>('GET', `/calendar?from=${start - 2 * D}&to=${start + 2 * D}`);
      expect(cal.days.map((d) => d.day)).toEqual(['2026-12-10']);
      expect(cal.events[0]!.startAt).toBe(start);
      const r = await c.ok('GET', '/reports/close?day=2026-12-01');
      expect(r.expectedCash).toBe(1_200_000);

      now = Date.parse('2026-12-02T03:00:00Z');
      const d = await c.ok<DashboardDto>('GET', '/dashboard');
      expect(d.money?.receivedMonth).toBe(1_200_000);
      now = Date.parse('2026-12-31T17:30:00Z'); // 00:30 ngày 01/01 giờ VN: sang tháng mới
      expect((await c.ok<DashboardDto>('GET', '/dashboard')).money?.receivedMonth).toBe(0);
      expect(H).toBe(3_600_000);
    } finally {
      await t.app.close();
    }
  });
});
