// SPDX-License-Identifier: GPL-3.0-or-later
// Quy tắc nghiệp vụ tiệc (docs/02-dac-ta.md): mỗi test mang mã BR.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CalendarDto, DashboardDto, EventDto, PurchasePlanDto, ShopDto } from '@ca/shared';
import { Client, D, H, eventInput, key, makeApp, seedCatalog, setupOwner, type TestApp } from './helpers.ts';

let t: TestApp;
let c: Client;
let cat: Awaited<ReturnType<typeof seedCatalog>>;
let now = Date.parse('2026-12-01T03:00:00Z');
const START = Date.parse('2026-12-20T04:00:00Z'); // 11:00 giờ VN

beforeEach(async () => {
  now = Date.parse('2026-12-01T03:00:00Z');
  t = await makeApp(() => now);
  c = await setupOwner(t.app);
  cat = await seedCatalog(c);
});
afterEach(async () => {
  await t.app.close();
});

const create = (extra: Record<string, unknown> = {}, start = START) => c.ok<EventDto>('POST', '/events', eventInput(cat, start, extra));
const pay = (id: string, kind: string, amount: number, method = 'cash') => c.ok<EventDto>('POST', `/events/${id}/payments`, { clientKey: key(), kind, method, amount });

/** Đi hết tới hợp đồng: cọc đủ rồi ký. */
async function contracted(extra: Record<string, unknown> = {}, start = START) {
  const e = await create(extra, start);
  await pay(e.id, 'deposit', e.money.depositRequired);
  return c.ok<EventDto>('POST', `/events/${e.id}/contract`, {});
}

describe('tiệc', () => {
  it('BR-01 nhận lịch tiệc: mã TC theo ngày, giờ kết thúc sau giờ bắt đầu, lưu mili-giây UTC', async () => {
    const e = await create();
    expect(e.code).toMatch(/^TC\d{6}0001$/);
    expect(e.status).toBe('quote');
    expect(e.startAt).toBe(START);
    expect((await create()).code).toMatch(/0002$/);
    const bad = await c.req('POST', '/events', eventInput(cat, START, { endAt: START - H }));
    expect(bad.statusCode).toBe(422);
  });

  it('BR-03 báo giá: giá mâm chụp từ thực đơn, đổi giá món sau không đổi báo giá', async () => {
    const e = await create();
    expect(e.money.pricePerTable).toBe(350_000);
    // 10 mâm × 350.000 + phụ phí 500.000
    expect(e.money.total).toBe(4_000_000);
    await c.ok('PUT', `/menu/dishes/${cat.dishGa.id}`, { categoryId: cat.cat.id, name: 'Gà luộc lá chanh', price: 300000 });
    expect((await c.ok<EventDto>('GET', `/events/${e.id}`)).money.pricePerTable).toBe(350_000);
  });

  it('BR-18 chống gửi trùng: cùng clientKey trả lại tiệc / phiếu đã tạo', async () => {
    const input = eventInput(cat, START);
    const a = await c.ok<EventDto>('POST', '/events', input);
    const b = await c.ok<EventDto>('POST', '/events', input);
    expect(b.id).toBe(a.id);
    const k = key();
    await c.ok('POST', `/events/${a.id}/payments`, { clientKey: k, kind: 'deposit', method: 'cash', amount: 1_000_000 });
    const again = await c.ok<EventDto>('POST', `/events/${a.id}/payments`, { clientKey: k, kind: 'deposit', method: 'cash', amount: 1_000_000 });
    expect(again.payments).toHaveLength(1);
  });

  it('BR-04 BR-05 ký hợp đồng cần thực đơn và cọc tối thiểu', async () => {
    const empty = await create({ menu: [] });
    expect((await c.req('POST', `/events/${empty.id}/contract`, {})).statusCode).toBe(422);
    const e = await create();
    expect(e.money.depositRequired).toBe(1_200_000); // 30% của 4.000.000
    await pay(e.id, 'deposit', 1_000_000);
    const r = await c.req('POST', `/events/${e.id}/contract`, {});
    expect(r.statusCode).toBe(422);
    expect(r.json().message).toContain('1.200.000');
    await pay(e.id, 'deposit', 200_000);
    expect((await c.ok<EventDto>('POST', `/events/${e.id}/contract`, {})).status).toBe('contract');
  });

  it('BR-17 sửa tiệc sau hợp đồng phải ghi lý do, lưu vào lịch sử', async () => {
    const e = await contracted();
    const body = { ...eventInput(cat, START), tables: 12 };
    expect((await c.req('PUT', `/events/${e.id}`, body)).statusCode).toBe(422);
    const ok = await c.ok<EventDto>('PUT', `/events/${e.id}`, { ...body, reason: 'Khách báo thêm khách' });
    expect(ok.tables).toBe(12);
    expect(ok.history.find((h) => h.action === 'event.update')?.reason).toBe('Khách báo thêm khách');
  });

  it('BR-06 chốt số lượng: quá hạn thì nhân viên kinh doanh không chốt được, quản lý chốt phải có lý do', async () => {
    const e = await contracted();
    await c.ok('POST', '/users', { username: 'sale1', fullName: 'Sale', role: 'sales', password: 'matkhau123' });
    const sale = new Client(t.app);
    await sale.login('sale1', 'matkhau123');
    now = START - D; // hạn chốt là 2 ngày trước tiệc
    expect((await sale.req('POST', `/events/${e.id}/confirm`, { finalTables: 10 })).statusCode).toBe(403);
    expect((await c.req('POST', `/events/${e.id}/confirm`, { finalTables: 10 })).statusCode).toBe(422);
    const ok = await c.ok<EventDto>('POST', `/events/${e.id}/confirm`, { finalTables: 10, reason: 'Khách báo muộn' });
    expect(ok.status).toBe('confirmed');
  });

  it('BR-07 chốt giảm quá tỷ lệ cho phép vẫn tính tiền mức tối thiểu', async () => {
    const e = await contracted();
    const ok = await c.ok<EventDto>('POST', `/events/${e.id}/confirm`, { finalTables: 7 });
    expect(ok.finalTables).toBe(7);
    expect(ok.money.billedTables).toBe(9); // 10 mâm, cho giảm 10%
    expect(ok.money.total).toBe(9 * 350_000 + 500_000);
  });

  it('BR-08 kế hoạch mua nguyên liệu: định mức × số phần × mâm chốt + dự phòng × hao hụt', async () => {
    const e = await contracted();
    await c.ok('POST', `/events/${e.id}/confirm`, { finalTables: 10 });
    const plan = await c.ok<PurchasePlanDto>('GET', `/purchase?from=${START - D}&to=${START + D}`);
    // 11 mâm (10 + 1 dự phòng): gà 1 kg × 11 × 1,1 = 12,1 kg; gạo 0,4 × 2 phần × 11 = 8,8 kg
    const ga = plan.lines.find((l) => l.name === 'Gà ta')!;
    const gao = plan.lines.find((l) => l.name === 'Gạo nếp')!;
    expect(ga.qty).toBe(12.1);
    expect(gao.qty).toBe(8.8);
    expect(plan.total).toBe(Math.round(12.1 * 150000) + Math.round(8.8 * 30000));
    // báo giá chưa ký không vào kế hoạch mua
    await create({}, START + 2 * H);
    expect((await c.ok<PurchasePlanDto>('GET', `/purchase?from=${START - D}&to=${START + D}`)).events).toHaveLength(1);
  });

  it('BR-09 giảm giá cần quyền và lý do', async () => {
    const e = await create();
    expect((await c.req('POST', `/events/${e.id}/discount`, { discount: 200_000 })).statusCode).toBe(422);
    const ok = await c.ok<EventDto>('POST', `/events/${e.id}/discount`, { discount: 200_000, reason: 'Khách quen' });
    expect(ok.money.total).toBe(3_800_000);
    await c.ok('POST', '/users', { username: 'sale2', fullName: 'Sale', role: 'sales', password: 'matkhau123' });
    const sale = new Client(t.app);
    await sale.login('sale2', 'matkhau123');
    expect((await sale.req('POST', `/events/${e.id}/discount`, { discount: 0, reason: '' })).statusCode).toBe(403);
  });

  it('BR-10 hủy tiệc có lý do, giữ phí hủy, hoàn phần cọc thừa', async () => {
    const e = await contracted();
    expect((await c.req('POST', `/events/${e.id}/cancel`, { reason: '' })).statusCode).toBe(422);
    const x = await c.ok<EventDto>('POST', `/events/${e.id}/cancel`, { reason: 'Gia đình đổi kế hoạch', cancelFee: 500_000 });
    expect(x.status).toBe('cancelled');
    expect(x.money.total).toBe(500_000);
    expect(x.money.balance).toBe(500_000 - 1_200_000);
    expect((await c.req('POST', `/events/${e.id}/payments`, { clientKey: key(), kind: 'refund', method: 'cash', amount: 2_000_000 })).statusCode).toBe(422);
    const r = await pay(e.id, 'refund', 700_000);
    expect(r.money.balance).toBe(0);
  });

  it('BR-11 phân bếp/đội/xe trùng giờ bị chặn; quản lý phân vượt có lý do thì hiện cảnh báo', async () => {
    const a = await contracted();
    const b = await contracted({}, START + 3 * H); // cách 3 giờ, đệm 2 giờ → trùng
    await c.ok('POST', `/events/${a.id}/assignments`, { resourceId: cat.crew.id });
    const r = await c.req('POST', `/events/${b.id}/assignments`, { resourceId: cat.crew.id });
    expect(r.statusCode).toBe(409);
    expect(r.json().message).toContain(a.code);
    expect((await c.req('POST', `/events/${b.id}/assignments`, { resourceId: cat.crew.id, force: true })).statusCode).toBe(422);
    await c.ok('POST', `/events/${b.id}/assignments`, { resourceId: cat.crew.id, force: true, reason: 'Đội A tách hai nhóm' });
    const cal = await c.ok<CalendarDto>('GET', `/calendar?from=${START - D}&to=${START + D}`);
    expect(cal.conflicts).toHaveLength(1);
    // tiệc cách xa thì không trùng
    const far = await contracted({}, START + 2 * D);
    await c.ok('POST', `/events/${far.id}/assignments`, { resourceId: cat.crew.id });
    // đổi giờ tiệc làm trùng với tiệc đã phân → chặn
    const moved = await c.req('PUT', `/events/${far.id}`, { ...eventInput(cat, START + H), reason: 'Đổi giờ' });
    expect(moved.statusCode).toBe(409);
  });

  it('BR-12 cảnh báo ngày nhận quá số mâm tối đa', async () => {
    const shop = await c.ok<ShopDto>('GET', '/shop');
    await c.ok('PUT', '/shop', { ...shop, maxTablesPerDay: 15 });
    await contracted();
    await create({}, START + 5 * H); // báo giá chưa giữ chỗ
    let cal = await c.ok<CalendarDto>('GET', `/calendar?from=${START - D}&to=${START + D}`);
    expect(cal.days[0]!.overCapacity).toBe(false);
    await contracted({}, START + 6 * H);
    cal = await c.ok<CalendarDto>('GET', `/calendar?from=${START - D}&to=${START + D}`);
    expect(cal.days[0]).toMatchObject({ tables: 22, overCapacity: true });
    now = START - 3 * D;
    const d = await c.ok<DashboardDto>('GET', '/dashboard');
    expect(d.overCapacityDays).toHaveLength(1);
  });

  it('BR-14 bước thực hiện theo thứ tự, chỉ khi đã chốt', async () => {
    const e = await contracted();
    expect((await c.req('POST', `/events/${e.id}/steps`, { step: 'prep', done: true })).statusCode).toBe(409);
    await c.ok('POST', `/events/${e.id}/confirm`, { finalTables: 10 });
    expect((await c.req('POST', `/events/${e.id}/steps`, { step: 'cook', done: true })).statusCode).toBe(422);
    await c.ok('POST', `/events/${e.id}/steps`, { step: 'prep', done: true });
    const x = await c.ok<EventDto>('POST', `/events/${e.id}/steps`, { step: 'cook', done: true });
    expect(x.steps.filter((s) => s.doneAt).map((s) => s.step)).toEqual(['prep', 'cook']);
    expect((await c.req('POST', `/events/${e.id}/steps`, { step: 'prep', done: false })).statusCode).toBe(422);
  });

  it('BR-15 mâm phát sinh tính theo giá mâm; hao hụt ghi chi phí', async () => {
    const e = await contracted();
    await c.ok('POST', `/events/${e.id}/confirm`, { finalTables: 10 });
    let x = await c.ok<EventDto>('POST', `/events/${e.id}/incidents`, { clientKey: key(), kind: 'extra_tables', qty: 2, charge: 1 });
    expect(x.money.extraTables).toBe(2);
    expect(x.money.total).toBe(12 * 350_000 + 500_000);
    x = await c.ok<EventDto>('POST', `/events/${e.id}/incidents`, { clientKey: key(), kind: 'broken', qty: 3, cost: 150_000, charge: 90_000, note: 'Vỡ 3 bát' });
    expect(x.money.total).toBe(12 * 350_000 + 500_000 + 90_000);
    expect(x.profit.incidentCosts).toBe(150_000);
    // mâm phát sinh vào kế hoạch nguyên liệu
    const plan = await c.ok<PurchasePlanDto>('GET', `/events/${e.id}/purchase`);
    expect(plan.events[0]!.plannedTables).toBe(13);
  });

  it('BR-16 BR-20 nghiệm thu sau khi phục vụ; quyết toán ghi công nợ, sau đó chỉ còn thu nợ', async () => {
    const e = await contracted();
    await c.ok('POST', `/events/${e.id}/confirm`, { finalTables: 10 });
    expect((await c.req('POST', `/events/${e.id}/accept`, {})).statusCode).toBe(422);
    for (const step of ['prep', 'cook', 'check', 'deliver', 'serve']) await c.ok('POST', `/events/${e.id}/steps`, { step, done: true });
    expect((await c.ok<EventDto>('POST', `/events/${e.id}/accept`, { note: 'Khách hài lòng' })).status).toBe('done');
    expect((await c.req('POST', `/events/${e.id}/settle`, {})).statusCode).toBe(200);
    const s = await c.ok<EventDto>('GET', `/events/${e.id}`);
    expect(s.status).toBe('settled');
    expect(s.money.balance).toBe(4_000_000 - 1_200_000);
    expect((await c.req('POST', `/events/${e.id}/costs`, { clientKey: key(), category: 'other', description: 'Thêm', amount: 1000 })).statusCode).toBe(409);
    const debts = await c.ok<{ code: string; balance: number }[]>('GET', '/reports/debts');
    expect(debts).toEqual([expect.objectContaining({ code: e.code, balance: 2_800_000 })]);
    await pay(e.id, 'payment', 2_800_000);
    expect(await c.ok('GET', '/reports/debts')).toEqual([]);
  });

  it('BR-20 khách trả thừa phải hoàn trước khi quyết toán', async () => {
    const e = await contracted();
    await c.ok('POST', `/events/${e.id}/confirm`, { finalTables: 10 });
    for (const step of ['prep', 'cook', 'check', 'deliver', 'serve']) await c.ok('POST', `/events/${e.id}/steps`, { step, done: true });
    await c.ok('POST', `/events/${e.id}/accept`, {});
    await pay(e.id, 'payment', 3_000_000);
    const r = await c.req('POST', `/events/${e.id}/settle`, {});
    expect(r.statusCode).toBe(422);
    expect(r.json().message).toContain('200.000');
  });

  it('BR-19 lãi từng tiệc = doanh thu − chi phí − phát sinh; ghi nhanh chi phí dự toán', async () => {
    const e = await contracted();
    await c.ok('POST', `/events/${e.id}/assignments`, { resourceId: cat.crew.id });
    await c.ok('POST', `/events/${e.id}/assignments`, { resourceId: cat.truck.id });
    await c.ok('POST', `/events/${e.id}/confirm`, { finalTables: 10 });
    const k = key();
    let x = await c.ok<EventDto>('POST', `/events/${e.id}/costs/estimate`, { clientKey: k });
    x = await c.ok<EventDto>('POST', `/events/${e.id}/costs/estimate`, { clientKey: k }); // gửi lại không ghi đôi
    const ingredient = Math.round(12.1 * 150000) + Math.round(8.8 * 30000);
    expect(x.costs.map((r) => r.amount)).toEqual([ingredient, 2_000_000, 800_000]);
    for (const step of ['prep', 'cook', 'check', 'deliver', 'serve']) await c.ok('POST', `/events/${e.id}/steps`, { step, done: true });
    await c.ok('POST', `/events/${e.id}/accept`, {});
    const rows = await c.ok<{ code: string; revenue: number; profit: number; labor: number; transport: number }[]>('GET', `/reports/profit?from=${START - D}&to=${START + D}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ revenue: 4_000_000, labor: 2_000_000, transport: 800_000, profit: 4_000_000 - ingredient - 2_800_000 });
  });

  it('BR-21 đối soát cuối ngày theo hình thức thu, lệch tiền mặt', async () => {
    const e = await create();
    now = Date.parse('2026-12-05T02:00:00Z');
    await pay(e.id, 'deposit', 1_000_000, 'cash');
    await pay(e.id, 'deposit', 500_000, 'transfer');
    const shop = await c.ok<ShopDto>('GET', '/shop');
    await c.ok('PUT', '/shop', { ...shop, timezone: 'Asia/Ho_Chi_Minh' });
    const d = await c.ok('GET', '/reports/close?day=2026-12-05');
    expect(d.expectedCash).toBe(1_000_000);
    const saved = await c.ok('POST', '/reports/close', { day: '2026-12-05', countedCash: 950_000, note: 'Thiếu 50.000', clientKey: key() });
    expect(saved.closes[0]).toMatchObject({ diff: -50_000 });
  });

  it('BR-06 tổng quan nhắc tiệc sắp hết hạn chốt số lượng và tiệc chưa phân công', async () => {
    const e = await contracted();
    now = START - 3 * D;
    const d = await c.ok<DashboardDto>('GET', '/dashboard');
    expect(d.needConfirm.map((x) => x.id)).toEqual([e.id]);
    expect(d.unassigned.map((x) => x.id)).toEqual([e.id]);
  });

  it('BR-17 tiệc đã quyết toán hoặc hủy thì khóa sửa', async () => {
    const e = await create();
    await c.ok('POST', `/events/${e.id}/cancel`, { reason: 'Khách không đặt nữa' });
    expect((await c.req('PUT', `/events/${e.id}`, { ...eventInput(cat, START), reason: 'x' })).statusCode).toBe(409);
    expect((await c.req('POST', `/events/${e.id}/discount`, { discount: 0 })).statusCode).toBe(409);
  });

  it('BR-19 xuất Excel danh sách tiệc, kế hoạch mua, lãi, công nợ', async () => {
    await contracted();
    for (const url of ['/events?format=xlsx&status=all', `/purchase?from=${START - D}&to=${START + D}&format=xlsx`, `/reports/profit?from=0&to=${START + D}&format=xlsx`, '/reports/debts?format=xlsx']) {
      const r = await c.req('GET', url);
      expect(r.statusCode, url).toBe(200);
      expect(r.headers['content-type']).toContain('spreadsheetml');
      expect(r.rawPayload.subarray(0, 2).toString()).toBe('PK');
    }
  });
});
