// SPDX-License-Identifier: GPL-3.0-or-later
// Lõi nghiệp vụ tiệc: nhận lịch + báo giá → hợp đồng (cọc) → chốt số lượng → thực hiện (bước, phân công,
// phát sinh) → nghiệm thu → quyết toán; hủy có lý do. Mã quy tắc BR-xx ở docs/02-dac-ta.md.
import type { z } from 'zod';
import {
  STEPS,
  billedTables,
  depositRequired,
  eventTotal,
  overlaps,
  pricePerTable,
  roleCan,
  type AcceptInput,
  type AssignInput,
  type CancelInput,
  type ConfirmInput,
  type ContractInput,
  type CostInput,
  type DiscountInput,
  type EventCreateInput,
  type EventDto,
  type EventListQuery,
  type EventMoney,
  type EventStatus,
  type EventSummaryDto,
  type EventUpdateInput,
  type IncidentInput,
  type PaymentInput,
  type SettleInput,
  type ShopDto,
  type StepInput,
  normalizeSearch,
} from '@ca/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { genCode, nextDailySeq, seenKey, userNames } from './common.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { purchasePlan } from './purchase.ts';

const fmtMoney = (n: number) => `${new Intl.NumberFormat('vi-VN').format(n)} ₫`;

/** Cột tổng hợp tiền / phát sinh / chi phí của mỗi tiệc (dùng chung cho danh sách, chi tiết, báo cáo). */
export const EVENT_SELECT = `SELECT e.*,
  (SELECT COALESCE(SUM(CASE p.kind WHEN 'refund' THEN -p.amount ELSE p.amount END), 0) FROM event_payments p WHERE p.event_id = e.id) AS paid,
  (SELECT COALESCE(SUM(p.amount), 0) FROM event_payments p WHERE p.event_id = e.id AND p.kind = 'deposit') AS deposit,
  (SELECT COALESCE(SUM(i.qty), 0) FROM event_incidents i WHERE i.event_id = e.id AND i.kind = 'extra_tables') AS extra_tables,
  (SELECT COALESCE(SUM(i.charge), 0) FROM event_incidents i WHERE i.event_id = e.id AND i.kind <> 'extra_tables') AS incident_charges,
  (SELECT COALESCE(SUM(i.cost), 0) FROM event_incidents i WHERE i.event_id = e.id) AS incident_costs,
  (SELECT COALESCE(SUM(c.amount), 0) FROM event_costs c WHERE c.event_id = e.id) AS costs
  FROM events e`;

/** BR-13: tính tiền của một tiệc từ dòng EVENT_SELECT. Tiệc đã hủy chỉ còn phí hủy (BR-10). */
export function moneyOf(r: Row, shop: ShopDto): EventMoney {
  const billed = billedTables(r.tables, r.final_tables ?? null, r.reduce_tolerance_pct);
  const extra = r.extra_tables as number;
  const base = { pricePerTable: r.price_per_table as number, billedTables: billed, extraTables: extra, serviceFee: r.service_fee as number, incidentCharges: r.incident_charges as number, discount: r.discount as number };
  const total = r.status === 'cancelled' ? (r.cancel_fee as number) : eventTotal(base);
  const paid = r.paid as number;
  return {
    ...base,
    foodAmount: base.pricePerTable * (billed + extra),
    total,
    deposit: r.deposit as number,
    paid,
    balance: total - paid,
    depositRequired: r.status === 'cancelled' ? 0 : depositRequired(eventTotal(base), shop.depositPct),
  };
}

export function summaryOf(r: Row, m: EventMoney): EventSummaryDto {
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    occasion: r.occasion,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    venue: r.venue,
    startAt: r.start_at,
    endAt: r.end_at,
    guests: r.guests,
    tables: r.tables,
    finalTables: r.final_tables ?? null,
    reserveTables: r.reserve_tables,
    status: r.status,
    lockDeadline: r.lock_deadline,
    total: m.total,
    paid: m.paid,
    balance: m.balance,
  };
}

/** Số mâm phải nấu: mâm chốt (hoặc hợp đồng) + dự phòng + phát sinh (BR-08). */
export const plannedTables = (r: Row) => (r.final_tables ?? r.tables) + r.reserve_tables + (r.extra_tables ?? 0);

function row(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>(`${EVENT_SELECT} WHERE e.id = ?`, id);
  if (!r) throw notFound('Tiệc');
  return r;
}

export function getEvent(ctx: AppContext, id: string): EventDto {
  const r = row(ctx, id);
  const shop = getShop(ctx);
  const m = moneyOf(r, shop);
  const names = userNames(ctx);
  const who = (u: string | null) => (u ? (names.get(u) ?? '') : '');
  const menu = ctx.db.all<Row>('SELECT * FROM event_menu WHERE event_id = ? ORDER BY sort', id).map((x) => ({ id: x.id, dishId: x.dish_id, name: x.name, unit: x.unit, unitPrice: x.unit_price, qty: x.qty }));
  const payments = ctx.db
    .all<Row>('SELECT * FROM event_payments WHERE event_id = ? ORDER BY created_at', id)
    .map((x) => ({ id: x.id, kind: x.kind, method: x.method, amount: x.amount, note: x.note, createdBy: who(x.created_by), createdAt: x.created_at }));
  const incidents = ctx.db
    .all<Row>('SELECT * FROM event_incidents WHERE event_id = ? ORDER BY created_at', id)
    .map((x) => ({ id: x.id, kind: x.kind, qty: x.qty, charge: x.charge, cost: x.cost, note: x.note, createdBy: who(x.created_by), createdAt: x.created_at }));
  const costs = ctx.db
    .all<Row>('SELECT * FROM event_costs WHERE event_id = ? ORDER BY created_at', id)
    .map((x) => ({ id: x.id, category: x.category, description: x.description, amount: x.amount, createdBy: who(x.created_by), createdAt: x.created_at }));
  const assignments = ctx.db
    .all<Row>('SELECT a.id, a.resource_id, a.note, r.kind, r.name, r.phone, r.cost_per_event FROM event_assignments a JOIN resources r ON r.id = a.resource_id WHERE a.event_id = ? ORDER BY r.kind, r.name', id)
    .map((x) => ({ id: x.id, resourceId: x.resource_id, kind: x.kind, name: x.name, phone: x.phone, costPerEvent: x.cost_per_event, note: x.note }));
  const stepRows = new Map(ctx.db.all<Row>('SELECT * FROM event_steps WHERE event_id = ?', id).map((x) => [x.step as string, x]));
  const steps = STEPS.map((s) => {
    const x = stepRows.get(s);
    return { step: s, doneAt: x?.done_at ?? null, doneBy: who(x?.done_by ?? null), note: x?.note ?? '' };
  });
  const history = ctx.db.all<Row>("SELECT * FROM audit_log WHERE entity_type = 'event' AND entity_id = ? ORDER BY created_at DESC LIMIT 200", id).map((x) => {
    let reason = '';
    try {
      reason = String((JSON.parse(x.meta_json ?? 'null') as { reason?: string } | null)?.reason ?? '');
    } catch {
      /* bỏ qua */
    }
    return { action: x.action, user: who(x.user_id), reason, at: x.created_at };
  });
  const revenue = ['done', 'settled', 'cancelled', 'confirmed'].includes(r.status) ? m.total : 0;
  return {
    ...summaryOf(r, m),
    customerId: r.customer_id,
    serviceFee: r.service_fee,
    discount: r.discount,
    discountReason: r.discount_reason,
    dietaryNote: r.dietary_note,
    equipmentNote: r.equipment_note,
    note: r.note,
    reduceTolerancePct: r.reduce_tolerance_pct,
    money: m,
    menu,
    payments,
    incidents,
    costs,
    assignments,
    steps,
    history,
    contractAt: r.contract_at,
    confirmedAt: r.confirmed_at,
    acceptedAt: r.accepted_at,
    acceptNote: r.accept_note,
    settledAt: r.settled_at,
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
    cancelFee: r.cancel_fee,
    profit: { revenue, costs: r.costs, incidentCosts: r.incident_costs, profit: revenue - r.costs - r.incident_costs },
  };
}

export function listEvents(ctx: AppContext, q: z.infer<typeof EventListQuery>): EventSummaryDto[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  const st = q.status ?? 'active';
  if (st === 'active') where.push("e.status IN ('quote','contract','confirmed','done')");
  else if (st !== 'all') {
    where.push('e.status = ?');
    params.push(st);
  }
  if (q.from !== undefined) {
    where.push('e.start_at >= ?');
    params.push(q.from);
  }
  if (q.to !== undefined) {
    where.push('e.start_at < ?');
    params.push(q.to);
  }
  const shop = getShop(ctx);
  let rows = ctx.db.all<Row>(`${EVENT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.start_at`, ...params);
  if (q.q) {
    const k = normalizeSearch(q.q);
    rows = rows.filter((r) => normalizeSearch(`${r.code} ${r.title} ${r.customer_name} ${r.customer_phone} ${r.venue} ${r.occasion}`).includes(k));
  }
  return rows.slice(0, 2000).map((r) => summaryOf(r, moneyOf(r, shop)));
}

// ---------- tạo / sửa

function menuLines(ctx: AppContext, menu: z.infer<typeof EventCreateInput>['menu']) {
  const seen = new Set<string>();
  return menu.map((l, idx) => {
    if (seen.has(l.dishId)) throw badRequest('Món bị trùng trong thực đơn tiệc');
    seen.add(l.dishId);
    const d = ctx.db.get<Row>('SELECT * FROM menu_items WHERE id = ?', l.dishId);
    if (!d) throw badRequest('Món không tồn tại');
    if (!d.active) throw badRequest(`Món ${d.name} đang ngừng phục vụ`);
    return { dishId: d.id as string, name: d.name as string, unit: d.unit as string, unitPrice: d.price as number, qty: l.qty, sort: idx };
  });
}

function writeMenu(ctx: AppContext, eventId: string, lines: ReturnType<typeof menuLines>): number {
  ctx.db.run('DELETE FROM event_menu WHERE event_id = ?', eventId);
  for (const l of lines) ctx.db.run('INSERT INTO event_menu(id, event_id, dish_id, name, unit, unit_price, qty, sort) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), eventId, l.dishId, l.name, l.unit, l.unitPrice, l.qty, l.sort);
  return pricePerTable(lines);
}

function customerId(ctx: AppContext, name: string, phone: string): string | null {
  if (!phone) return null;
  const now = ctx.now();
  const c = ctx.db.get<Row>('SELECT id FROM customers WHERE phone = ?', phone);
  if (c) {
    ctx.db.run('UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', name, now, c.id);
    return c.id;
  }
  const id = uuidv7();
  ctx.db.run('INSERT INTO customers(id, name, phone, created_at, updated_at) VALUES (?,?,?,?,?)', id, name, phone, now, now);
  return id;
}

function checkTimes(i: { startAt: number; endAt: number }) {
  if (i.endAt <= i.startAt) throw badRequest('Giờ kết thúc phải sau giờ bắt đầu');
  if (i.endAt - i.startAt > 3 * 86_400_000) throw badRequest('Một tiệc không kéo dài quá 3 ngày');
}

/** BR-01: nhận lịch tiệc, mã TC + ngày + số thứ tự. Trùng client_key thì trả tiệc đã tạo (BR-18). */
export function createEvent(ctx: AppContext, actor: Actor, i: z.infer<typeof EventCreateInput>): EventDto {
  requirePerm(actor, 'event.manage');
  const dup = seenKey(ctx, 'events', i.clientKey);
  if (dup) return getEvent(ctx, dup.id);
  checkTimes(i);
  const shop = getShop(ctx);
  const lines = menuLines(ctx, i.menu);
  const now = ctx.now();
  const id = uuidv7();
  ctx.db.tx(() => {
    const day = shopDay(ctx, now);
    const code = genCode('TC', day, nextDailySeq(ctx, 'event', day));
    ctx.db.run(
      `INSERT INTO events(id, code, client_key, customer_id, customer_name, customer_phone, title, occasion, venue, start_at, end_at, guests, tables, reserve_tables,
        service_fee, reduce_tolerance_pct, dietary_note, equipment_note, note, status, lock_deadline, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'quote',?,?,?,?)`,
      id,
      code,
      i.clientKey,
      customerId(ctx, i.customerName, i.customerPhone),
      i.customerName,
      i.customerPhone,
      i.title,
      i.occasion,
      i.venue,
      i.startAt,
      i.endAt,
      i.guests,
      i.tables,
      i.reserveTables,
      i.serviceFee,
      shop.reduceTolerancePct,
      i.dietaryNote,
      i.equipmentNote,
      i.note,
      i.startAt - shop.lockDays * 86_400_000,
      actor.userId,
      now,
      now,
    );
    const ppt = writeMenu(ctx, id, lines);
    ctx.db.run('UPDATE events SET price_per_table = ? WHERE id = ?', ppt, id);
    ctx.audit(actor, 'event.create', 'event', id, { code, tables: i.tables, startAt: i.startAt });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-17: sửa tiệc. Từ hợp đồng trở đi phải ghi lý do; đã chốt chỉ quản lý sửa được; đã nghiệm thu / quyết toán / hủy thì khóa. */
export function updateEvent(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof EventUpdateInput>): EventDto {
  requirePerm(actor, 'event.manage');
  const cur = row(ctx, id);
  if (['done', 'settled', 'cancelled'].includes(cur.status)) throw conflict('EVENT_LOCKED', 'Tiệc đã nghiệm thu, quyết toán hoặc hủy, không sửa được');
  if (cur.status === 'confirmed' && !roleCan(actor.role, 'event.override')) throw forbidden('Tiệc đã chốt số lượng, chỉ quản lý được sửa');
  if (cur.status !== 'quote' && !i.reason) throw badRequest('Tiệc đã ký hợp đồng: nhập lý do sửa');
  checkTimes(i);
  const lines = menuLines(ctx, i.menu);
  if (cur.status !== 'quote' && lines.length === 0) throw badRequest('Thực đơn tiệc phải có ít nhất một món');
  if (i.startAt !== cur.start_at || i.endAt !== cur.end_at) assertNoBusy(ctx, id, i.startAt, i.endAt);
  const shop = getShop(ctx);
  const now = ctx.now();
  ctx.db.tx(() => {
    ctx.db.run(
      `UPDATE events SET customer_id=?, customer_name=?, customer_phone=?, title=?, occasion=?, venue=?, start_at=?, end_at=?, guests=?, tables=?, reserve_tables=?,
        service_fee=?, dietary_note=?, equipment_note=?, note=?, lock_deadline=?, updated_at=? WHERE id=?`,
      customerId(ctx, i.customerName, i.customerPhone),
      i.customerName,
      i.customerPhone,
      i.title,
      i.occasion,
      i.venue,
      i.startAt,
      i.endAt,
      i.guests,
      i.tables,
      i.reserveTables,
      i.serviceFee,
      i.dietaryNote,
      i.equipmentNote,
      i.note,
      i.startAt - shop.lockDays * 86_400_000,
      now,
      id,
    );
    const ppt = writeMenu(ctx, id, lines);
    ctx.db.run('UPDATE events SET price_per_table = ? WHERE id = ?', ppt, id);
    ctx.audit(actor, 'event.update', 'event', id, {
      reason: i.reason,
      before: { tables: cur.tables, startAt: cur.start_at, pricePerTable: cur.price_per_table, serviceFee: cur.service_fee },
      after: { tables: i.tables, startAt: i.startAt, pricePerTable: ppt, serviceFee: i.serviceFee },
    });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

function assertOpen(r: Row) {
  if (['settled', 'cancelled'].includes(r.status)) throw conflict('EVENT_LOCKED', 'Tiệc đã quyết toán hoặc hủy, không sửa được');
}

/** BR-09: giảm giá cần quyền và lý do, không quá tiền món + phụ phí. */
export function setDiscount(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof DiscountInput>): EventDto {
  requirePerm(actor, 'event.price');
  const r = row(ctx, id);
  assertOpen(r);
  if (r.status === 'done') throw conflict('EVENT_LOCKED', 'Tiệc đã nghiệm thu, không đổi giảm giá được');
  if (i.discount > 0 && !i.reason) throw badRequest('Nhập lý do giảm giá');
  const m = moneyOf(r, getShop(ctx));
  const gross = m.foodAmount + m.serviceFee + m.incidentCharges;
  if (i.discount > gross) throw badRequest('Giảm giá không được lớn hơn tổng tiền');
  ctx.db.tx(() => {
    ctx.db.run('UPDATE events SET discount = ?, discount_reason = ?, updated_at = ? WHERE id = ?', i.discount, i.reason, ctx.now(), id);
    ctx.audit(actor, 'event.discount', 'event', id, { reason: i.reason, before: r.discount, after: i.discount });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-04, BR-05: ký hợp đồng khi có thực đơn và đã thu đủ cọc tối thiểu. */
export function signContract(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ContractInput>): EventDto {
  requirePerm(actor, 'event.manage');
  const r = row(ctx, id);
  if (r.status !== 'quote') throw conflict('BAD_STATUS', 'Chỉ ký hợp đồng cho tiệc đang báo giá');
  if (!ctx.db.get('SELECT 1 FROM event_menu WHERE event_id = ?', id)) throw badRequest('Thực đơn tiệc phải có ít nhất một món');
  const m = moneyOf(r, getShop(ctx));
  if (m.deposit < m.depositRequired) throw badRequest(`Chưa đủ tiền cọc: cần tối thiểu ${fmtMoney(m.depositRequired)}`);
  ctx.db.tx(() => {
    ctx.db.run("UPDATE events SET status = 'contract', contract_at = ?, contract_by = ?, updated_at = ? WHERE id = ?", ctx.now(), actor.userId, ctx.now(), id);
    ctx.audit(actor, 'event.contract', 'event', id, { note: i.note, deposit: m.deposit, total: m.total });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-06, BR-07: chốt số lượng trước hạn; quá hạn cần quyền + lý do. */
export function confirmTables(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ConfirmInput>): EventDto {
  requirePerm(actor, 'event.manage');
  const r = row(ctx, id);
  if (r.status !== 'contract') throw conflict('BAD_STATUS', 'Chỉ chốt số lượng cho tiệc đã ký hợp đồng');
  const late = ctx.now() > r.lock_deadline;
  if (late) {
    if (!roleCan(actor.role, 'event.override')) throw forbidden('Đã quá hạn chốt số lượng, cần quản lý chốt');
    if (!i.reason) throw badRequest('Đã quá hạn chốt số lượng: nhập lý do');
  }
  ctx.db.tx(() => {
    ctx.db.run("UPDATE events SET status = 'confirmed', final_tables = ?, confirmed_at = ?, confirmed_by = ?, updated_at = ? WHERE id = ?", i.finalTables, ctx.now(), actor.userId, ctx.now(), id);
    ctx.audit(actor, 'event.confirm', 'event', id, { reason: i.reason, contractTables: r.tables, finalTables: i.finalTables, late });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-10: hủy tiệc có lý do; phí hủy (giữ cọc) là số tiền khách chịu, phần cọc thừa phải hoàn. */
export function cancelEvent(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CancelInput>): EventDto {
  requirePerm(actor, 'event.cancel');
  const r = row(ctx, id);
  if (['done', 'settled', 'cancelled'].includes(r.status)) throw conflict('BAD_STATUS', 'Tiệc đã nghiệm thu, quyết toán hoặc hủy, không hủy được');
  ctx.db.tx(() => {
    ctx.db.run("UPDATE events SET status = 'cancelled', cancelled_at = ?, cancelled_by = ?, cancel_reason = ?, cancel_fee = ?, updated_at = ? WHERE id = ?", ctx.now(), actor.userId, i.reason, i.cancelFee, ctx.now(), id);
    ctx.audit(actor, 'event.cancel', 'event', id, { reason: i.reason, cancelFee: i.cancelFee, fromStatus: r.status, paid: r.paid });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

// ---------- thu tiền

/** BR-05, BR-20: cọc / thanh toán / hoàn tiền; hoàn không quá số đã thu; tiệc hủy chỉ còn hoàn tiền hoặc thu phí hủy. */
export function addPayment(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PaymentInput>): EventDto {
  requirePerm(actor, 'payment.process');
  const dup = seenKey(ctx, 'event_payments', i.clientKey);
  if (dup) return getEvent(ctx, dup.event_id);
  const r = row(ctx, id);
  if (i.kind === 'refund' && i.amount > r.paid) throw badRequest(`Hoàn tiền không được vượt số đã thu ${fmtMoney(r.paid)}`);
  if (i.kind === 'deposit' && !['quote', 'contract', 'confirmed'].includes(r.status)) throw badRequest('Chỉ nhận cọc trước khi tiệc diễn ra');
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO event_payments(id, event_id, client_key, kind, method, amount, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      i.clientKey,
      i.kind,
      i.method,
      i.amount,
      i.note,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, `payment.${i.kind}`, 'event', id, { amount: i.amount, method: i.method, note: i.note });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

// ---------- phân công, trùng lịch

/** Các tiệc khác (chưa hủy) đã phân nguồn lực này và trùng giờ (đã cộng khoảng đệm), BR-11. */
export function busyWith(ctx: AppContext, resourceId: string, eventId: string, startAt: number, endAt: number): Row[] {
  const buffer = getShop(ctx).bufferMinutes * 60_000;
  return ctx.db
    .all<Row>(
      `SELECT e.id, e.code, e.title, e.start_at, e.end_at FROM event_assignments a JOIN events e ON e.id = a.event_id
       WHERE a.resource_id = ? AND e.id <> ? AND e.status NOT IN ('cancelled','settled')`,
      resourceId,
      eventId,
    )
    .filter((e) => overlaps(startAt, endAt, e.start_at, e.end_at, buffer));
}

function assertNoBusy(ctx: AppContext, eventId: string, startAt: number, endAt: number) {
  for (const a of ctx.db.all<Row>('SELECT a.resource_id, r.name FROM event_assignments a JOIN resources r ON r.id = a.resource_id WHERE a.event_id = ?', eventId)) {
    const b = busyWith(ctx, a.resource_id, eventId, startAt, endAt)[0];
    if (b) throw conflict('RESOURCE_BUSY', `${a.name} đã được phân cho tiệc ${b.code} trùng giờ`);
  }
}

export function assign(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AssignInput>): EventDto {
  requirePerm(actor, 'assign.manage');
  const r = row(ctx, id);
  if (['done', 'settled', 'cancelled'].includes(r.status)) throw conflict('EVENT_LOCKED', 'Tiệc đã nghiệm thu, quyết toán hoặc hủy, không phân công được');
  const res = ctx.db.get<Row>('SELECT * FROM resources WHERE id = ?', i.resourceId);
  if (!res || !res.active) throw badRequest('Bếp, đội hoặc xe không tồn tại hoặc đã ngừng dùng');
  if (ctx.db.get('SELECT 1 FROM event_assignments WHERE event_id = ? AND resource_id = ?', id, i.resourceId)) return getEvent(ctx, id);
  const busy = busyWith(ctx, i.resourceId, id, r.start_at, r.end_at)[0];
  if (busy) {
    if (!i.force) throw conflict('RESOURCE_BUSY', `${res.name} đã được phân cho tiệc ${busy.code} trùng giờ`, { eventId: busy.id, code: busy.code });
    if (!roleCan(actor.role, 'event.override')) throw forbidden('Phân công trùng lịch cần quyền quản lý');
    if (!i.reason) throw badRequest('Phân công trùng lịch: nhập lý do');
  }
  ctx.db.tx(() => {
    ctx.db.run('INSERT INTO event_assignments(id, event_id, resource_id, note, created_by, created_at) VALUES (?,?,?,?,?,?)', uuidv7(), id, i.resourceId, i.note, actor.userId, ctx.now());
    ctx.audit(actor, 'event.assign', 'event', id, { resource: res.name, reason: i.reason, overlapWith: busy?.code });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

export function unassign(ctx: AppContext, actor: Actor, id: string, assignmentId: string): EventDto {
  requirePerm(actor, 'assign.manage');
  const r = row(ctx, id);
  if (['done', 'settled', 'cancelled'].includes(r.status)) throw conflict('EVENT_LOCKED', 'Tiệc đã nghiệm thu, quyết toán hoặc hủy, không phân công được');
  const a = ctx.db.get<Row>('SELECT a.*, r.name FROM event_assignments a JOIN resources r ON r.id = a.resource_id WHERE a.id = ? AND a.event_id = ?', assignmentId, id);
  if (!a) throw notFound('Phân công');
  ctx.db.tx(() => {
    ctx.db.run('DELETE FROM event_assignments WHERE id = ?', assignmentId);
    ctx.audit(actor, 'event.unassign', 'event', id, { resource: a.name });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

// ---------- thực hiện tiệc

/** BR-14: bước làm theo thứ tự; chỉ khi đã chốt số lượng; bỏ đánh dấu được khi bước sau chưa xong. */
export function setStep(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof StepInput>): EventDto {
  requirePerm(actor, 'progress.update');
  const r = row(ctx, id);
  if (r.status !== 'confirmed') throw conflict('BAD_STATUS', 'Chỉ cập nhật bước thực hiện khi tiệc đã chốt số lượng');
  const done = new Set(ctx.db.all<Row>('SELECT step FROM event_steps WHERE event_id = ?', id).map((x) => x.step as string));
  const idx = STEPS.indexOf(i.step);
  if (i.done) {
    if (done.has(i.step)) return getEvent(ctx, id);
    const prev = STEPS[idx - 1];
    if (prev && !done.has(prev)) throw badRequest('Phải xong bước trước mới làm bước này');
  } else {
    const next = STEPS[idx + 1];
    if (next && done.has(next)) throw badRequest('Bước sau đã xong, không bỏ đánh dấu được');
  }
  ctx.db.tx(() => {
    if (i.done) ctx.db.run('INSERT INTO event_steps(event_id, step, done_by, done_at, note) VALUES (?,?,?,?,?)', id, i.step, actor.userId, ctx.now(), i.note);
    else ctx.db.run('DELETE FROM event_steps WHERE event_id = ? AND step = ?', id, i.step);
    ctx.audit(actor, i.done ? 'event.step' : 'event.step_undo', 'event', id, { step: i.step, note: i.note });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-15: mâm phát sinh (tính theo giá mâm), hao hụt, dụng cụ hỏng/thiếu. Chỉ sau khi chốt, trước quyết toán. */
export function addIncident(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof IncidentInput>): EventDto {
  requirePerm(actor, 'progress.update');
  const dup = seenKey(ctx, 'event_incidents', i.clientKey);
  if (dup) return getEvent(ctx, dup.event_id);
  const r = row(ctx, id);
  if (!['confirmed', 'done'].includes(r.status)) throw conflict('BAD_STATUS', 'Chỉ ghi phát sinh khi tiệc đã chốt số lượng và chưa quyết toán');
  let charge = i.charge;
  if (i.kind === 'extra_tables') {
    if (i.qty < 1) throw badRequest('Nhập số mâm phát sinh');
    charge = i.qty * r.price_per_table;
  }
  if (i.kind !== 'extra_tables' && charge === 0 && i.cost === 0 && !i.note) throw badRequest('Nhập ghi chú, số tiền thu thêm hoặc chi phí');
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO event_incidents(id, event_id, client_key, kind, qty, charge, cost, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      i.clientKey,
      i.kind,
      i.qty,
      charge,
      i.cost,
      i.note,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'event.incident', 'event', id, { kind: i.kind, qty: i.qty, charge, cost: i.cost, note: i.note });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-16: nghiệm thu khi đã phục vụ xong. */
export function accept(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AcceptInput>): EventDto {
  requirePerm(actor, 'cost.manage');
  const r = row(ctx, id);
  if (r.status !== 'confirmed') throw conflict('BAD_STATUS', 'Chỉ nghiệm thu tiệc đã chốt số lượng');
  if (!ctx.db.get("SELECT 1 FROM event_steps WHERE event_id = ? AND step = 'serve'", id)) throw badRequest('Chưa xong bước phục vụ, chưa nghiệm thu được');
  ctx.db.tx(() => {
    ctx.db.run("UPDATE events SET status = 'done', accepted_at = ?, accepted_by = ?, accept_note = ?, updated_at = ? WHERE id = ?", ctx.now(), actor.userId, i.note, ctx.now(), id);
    ctx.audit(actor, 'event.accept', 'event', id, { note: i.note });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

// ---------- chi phí, quyết toán

export function addCost(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CostInput>): EventDto {
  requirePerm(actor, 'cost.manage');
  const dup = seenKey(ctx, 'event_costs', i.clientKey);
  if (dup) return getEvent(ctx, dup.event_id);
  const r = row(ctx, id);
  if (r.status === 'settled') throw conflict('EVENT_LOCKED', 'Tiệc đã quyết toán, không thêm chi phí được');
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO event_costs(id, event_id, client_key, category, description, amount, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      i.clientKey,
      i.category,
      i.description,
      i.amount,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'event.cost', 'event', id, { category: i.category, amount: i.amount, description: i.description });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** Ghi nhanh chi phí dự toán: nguyên liệu theo định mức + chi phí bếp/đội/xe đã phân công. */
export function estimateCosts(ctx: AppContext, actor: Actor, id: string, clientKey: string): EventDto {
  requirePerm(actor, 'cost.manage');
  if (seenKey(ctx, 'event_costs', `${clientKey}:0`)) return getEvent(ctx, id);
  const r = row(ctx, id);
  if (r.status === 'settled' || r.status === 'cancelled') throw conflict('EVENT_LOCKED', 'Tiệc đã quyết toán hoặc hủy, không thêm chi phí được');
  const plan = purchasePlan(ctx, [r]);
  const lines: { category: string; description: string; amount: number }[] = [];
  if (plan.total > 0) lines.push({ category: 'ingredient', description: 'Nguyên liệu theo định mức', amount: plan.total });
  for (const a of ctx.db.all<Row>('SELECT r.kind, r.name, r.cost_per_event FROM event_assignments a JOIN resources r ON r.id = a.resource_id WHERE a.event_id = ? AND r.cost_per_event > 0', id))
    lines.push({ category: a.kind === 'vehicle' ? 'transport' : 'labor', description: a.name, amount: a.cost_per_event });
  if (!lines.length) throw badRequest('Chưa có định mức nguyên liệu hoặc chi phí bếp, đội, xe để ghi');
  ctx.db.tx(() => {
    lines.forEach((l, n) =>
      ctx.db.run(
        'INSERT INTO event_costs(id, event_id, client_key, category, description, amount, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
        uuidv7(),
        id,
        `${clientKey}:${n}`,
        l.category,
        l.description,
        l.amount,
        actor.userId,
        ctx.now(),
      ),
    );
    ctx.audit(actor, 'event.cost_estimate', 'event', id, { lines: lines.length, amount: lines.reduce((s, l) => s + l.amount, 0) });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

/** BR-20: quyết toán sau nghiệm thu. Còn nợ thì ghi công nợ; khách trả thừa phải hoàn trước. Sau quyết toán chỉ còn thu nợ. */
export function settle(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof SettleInput>): EventDto {
  requirePerm(actor, 'cost.manage');
  const r = row(ctx, id);
  if (r.status !== 'done') throw conflict('BAD_STATUS', 'Chỉ quyết toán tiệc đã nghiệm thu');
  const m = moneyOf(r, getShop(ctx));
  if (m.balance < 0) throw badRequest(`Khách đã trả thừa ${fmtMoney(-m.balance)}, hoàn tiền trước khi quyết toán`);
  ctx.db.tx(() => {
    ctx.db.run("UPDATE events SET status = 'settled', settled_at = ?, settled_by = ?, updated_at = ? WHERE id = ?", ctx.now(), actor.userId, ctx.now(), id);
    ctx.audit(actor, 'event.settle', 'event', id, { note: i.note, total: m.total, paid: m.paid, debt: m.balance, costs: r.costs + r.incident_costs });
  });
  ctx.notify('events');
  return getEvent(ctx, id);
}

export const ACTIVE_STATUSES: EventStatus[] = ['quote', 'contract', 'confirmed', 'done'];
