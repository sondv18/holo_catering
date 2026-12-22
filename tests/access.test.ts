// SPDX-License-Identifier: GPL-3.0-or-later
// Menu / route web (PAGE_NEED) và máy chủ dùng cùng quyền: với mỗi vai trò, API chính của từng màn
// trả 403 đúng khi vai trò đó không được thấy màn ấy trên menu, và ngược lại.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAGE_NEED, pageNeed, roleCan, SYSTEM_ROLES, type SystemRole } from '@ca/shared';
import { Client, D, eventInput, makeApp, seedCatalog, setupOwner, type TestApp } from './helpers.ts';

let t: TestApp;
const clients = {} as Record<SystemRole, Client>;
let eventId = '';

beforeAll(async () => {
  t = await makeApp();
  const owner = await setupOwner(t.app);
  clients.owner = owner;
  const cat = await seedCatalog(owner);
  eventId = (await owner.ok<{ id: string }>('POST', '/events', eventInput(cat, Date.now() + 10 * D))).id;
  for (const role of SYSTEM_ROLES.filter((r) => r !== 'owner')) {
    await owner.ok('POST', '/users', { username: `u_${role}`, fullName: role, role, password: 'matkhau123' });
    const c = new Client(t.app);
    await c.login(`u_${role}`, 'matkhau123');
    clients[role] = c;
  }
});
afterAll(async () => {
  await t?.app.close();
});

const now = Date.now();
// API đầu tiên mỗi màn gọi (màn Thực đơn / Nguồn lực đọc danh mục chung nên kiểm bằng thao tác ghi)
const PAGE_API: Record<string, () => [string, string, unknown?]> = {
  '/dashboard': () => ['GET', '/dashboard'],
  '/events': () => ['GET', '/events'],
  '/events/': () => ['GET', `/events/${eventId}`],
  '/calendar': () => ['GET', `/calendar?from=${now - 30 * D}&to=${now + 30 * D}`],
  '/purchase': () => ['GET', `/purchase?from=${now - 30 * D}&to=${now + 30 * D}`],
  '/menu': () => ['POST', '/menu/categories', { name: 'Nhóm thử' }],
  '/resources': () => ['POST', '/resources', { kind: 'crew', name: 'Đội thử' }],
  '/reports': () => ['GET', `/reports/profit?from=${now - 30 * D}&to=${now + 30 * D}`],
  '/users': () => ['GET', '/users'],
};

describe('quyền theo màn hình', () => {
  it('mọi màn trong PAGE_NEED đều có API để đối chiếu', () => {
    expect(Object.keys(PAGE_API).sort()).toEqual(Object.keys(PAGE_NEED).sort());
  });
  it('pageNeed nhận ra màn chi tiết', () => {
    expect(pageNeed('/events/abc')).toBe('event.view');
    expect(pageNeed('/settings')).toBeUndefined();
  });
  for (const role of SYSTEM_ROLES)
    it(`${role}: API của màn bị chặn đúng khi menu ẩn màn đó`, async () => {
      const got: Record<string, boolean> = {};
      const want: Record<string, boolean> = {};
      for (const [page, need] of Object.entries(PAGE_NEED)) {
        const [m, url, body] = PAGE_API[page]!();
        const r = await clients[role].req(m, url, body);
        got[page] = r.statusCode !== 403;
        want[page] = roleCan(role, need);
        if (want[page]) expect(r.statusCode, `${role} ${m} ${url}: ${r.body}`).toBeLessThan(300);
      }
      expect(got).toEqual(want);
    });
  it('BR-22 tổng quan: vai trò không xem báo cáo thì không thấy số tiền', async () => {
    expect((await clients.kitchen.ok('GET', '/dashboard')).money).toBeNull();
    expect((await clients.owner.ok('GET', '/dashboard')).money).not.toBeNull();
  });
});
