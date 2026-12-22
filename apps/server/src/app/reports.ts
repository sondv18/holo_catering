// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo: tổng quan, lịch tiệc + cảnh báo trùng lịch (BR-11, BR-12), lãi từng tiệc (BR-19), công nợ, đối soát cuối ngày (BR-21).
import type { z } from 'zod';
import {
  dayOf,
  dayStartMs,
  overlaps,
  roleCan,
  type CalendarDayDto,
  type CalendarDto,
  type CloseDayDto,
  type CloseDayInput,
  type ConflictDto,
  type DashboardDto,
  type DebtRowDto,
  type PayMethod,
  type ProfitRowDto,
  type ShopDto,
} from '@ca/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { uuidv7 } from '../core/ids.ts';
import { seenKey, userNames } from './common.ts';
import { EVENT_SELECT, moneyOf, summaryOf } from './events.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';

const DAY = 86_400_000;
const tzOf = (shop: ShopDto) => shop.timezone || undefined;

/** Ngày cách day n ngày, dạng yyyy-mm-dd. */
export function nextDay(day: string, n = 1): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + n)).toISOString().slice(0, 10);
}

/** [đầu tháng, đầu tháng sau) (ms) của tháng chứa ngày day, theo múi giờ cơ sở. */
function monthRange(day: string, tz?: string): [number, number] {
  const [y, m] = day.split('-').map(Number);
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const next = new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10);
  return [dayStartMs(first, tz), dayStartMs(next, tz)];
}

/** Tiệc tính vào sức chứa ngày: đã ký hợp đồng trở lên (báo giá chưa giữ chỗ). */
const COUNTED = new Set(['contract', 'confirmed', 'done', 'settled']);

function daysOf(rows: Row[], shop: ShopDto): CalendarDayDto[] {
  const m = new Map<string, CalendarDayDto>();
  for (const r of rows) {
    if (r.status === 'cancelled') continue;
    const day = dayOf(r.start_at, tzOf(shop));
    const d = m.get(day) ?? { day, tables: 0, events: 0, overCapacity: false };
    d.events++;
    if (COUNTED.has(r.status)) d.tables += (r.final_tables ?? r.tables) + r.reserve_tables;
    m.set(day, d);
  }
  for (const d of m.values()) d.overCapacity = shop.maxTablesPerDay > 0 && d.tables > shop.maxTablesPerDay;
  return [...m.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** BR-11: các cặp tiệc dùng chung bếp/đội/xe mà trùng giờ (đã phân vượt bằng quyền quản lý). */
function conflictsIn(ctx: AppContext, from: number, to: number, shop: ShopDto): ConflictDto[] {
  const buf = shop.bufferMinutes * 60_000;
  const rows = ctx.db.all<Row>(
    `SELECT a.resource_id, r.name AS rname, e.id, e.code, e.title, e.start_at, e.end_at FROM event_assignments a
     JOIN events e ON e.id = a.event_id JOIN resources r ON r.id = a.resource_id
     WHERE e.status NOT IN ('cancelled','settled') AND e.end_at >= ? AND e.start_at < ? ORDER BY a.resource_id, e.start_at`,
    from - DAY,
    to + DAY,
  );
  const out: ConflictDto[] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length && rows[j]!.resource_id === rows[i]!.resource_id; j++) {
      const a = rows[i]!;
      const b = rows[j]!;
      if (overlaps(a.start_at, a.end_at, b.start_at, b.end_at, buf))
        out.push({
          resourceId: a.resource_id,
          resourceName: a.rname,
          a: { id: a.id, code: a.code, title: a.title, startAt: a.start_at },
          b: { id: b.id, code: b.code, title: b.title, startAt: b.start_at },
        });
    }
  return out;
}

export function calendar(ctx: AppContext, actor: Actor, from: number, to: number): CalendarDto {
  requirePerm(actor, 'event.view');
  const shop = getShop(ctx);
  const rows = ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.start_at >= ? AND e.start_at < ? ORDER BY e.start_at`, from, to);
  const res = new Map<string, string[]>();
  for (const a of ctx.db.all<Row>(
    'SELECT a.event_id, r.name FROM event_assignments a JOIN resources r ON r.id = a.resource_id JOIN events e ON e.id = a.event_id WHERE e.start_at >= ? AND e.start_at < ? ORDER BY r.kind, r.name',
    from,
    to,
  )) {
    const l = res.get(a.event_id) ?? [];
    l.push(a.name);
    res.set(a.event_id, l);
  }
  return {
    events: rows.map((r) => ({ ...summaryOf(r, moneyOf(r, shop)), resources: res.get(r.id) ?? [] })),
    days: daysOf(rows, shop),
    conflicts: conflictsIn(ctx, from, to, shop),
  };
}

export function dashboard(ctx: AppContext, actor: Actor): DashboardDto {
  requirePerm(actor, 'event.view');
  const shop = getShop(ctx);
  const tz = tzOf(shop);
  const now = ctx.now();
  const today = shopDay(ctx, now);
  const start = dayStartMs(today, tz);
  const horizon = dayStartMs(nextDay(today, 15), tz);
  const rows = ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.start_at >= ? AND e.start_at < ? AND e.status <> 'cancelled' ORDER BY e.start_at`, start, horizon);
  const sum = (r: Row) => summaryOf(r, moneyOf(r, shop));
  const upcoming = rows.filter((r) => ['quote', 'contract', 'confirmed'].includes(r.status)).map(sum);
  // BR-06: hợp đồng chưa chốt mà hạn chốt còn dưới 2 ngày (hoặc đã quá)
  const needConfirm = ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.status = 'contract' AND e.lock_deadline < ? ORDER BY e.lock_deadline`, now + 2 * DAY).map(sum);
  const soon = dayStartMs(nextDay(today, 4), tz);
  const unassigned = rows
    .filter((r) => ['contract', 'confirmed'].includes(r.status) && r.start_at < soon && !ctx.db.get('SELECT 1 FROM event_assignments WHERE event_id = ?', r.id))
    .map(sum);
  const counts = { quote: 0, contract: 0, confirmed: 0, done: 0 };
  for (const c of ctx.db.all<Row>("SELECT status, COUNT(*) AS n FROM events WHERE status IN ('quote','contract','confirmed','done') GROUP BY status"))
    counts[c.status as keyof typeof counts] = c.n;

  let money: DashboardDto['money'] = null;
  if (roleCan(actor.role, 'report.view')) {
    const [ms, me] = monthRange(today, tz);
    const received = ctx.db.get<Row>("SELECT COALESCE(SUM(CASE kind WHEN 'refund' THEN -amount ELSE amount END), 0) AS n FROM event_payments WHERE created_at >= ? AND created_at < ?", ms, me)!
      .n as number;
    const debt = debtRows(ctx).reduce((n, d) => n + Math.max(0, d.balance), 0);
    const profitMonth = profitRows(ctx, ms, me).reduce((n, p) => n + p.profit, 0);
    money = { receivedMonth: received, debt, profitMonth };
  }
  return {
    upcoming,
    needConfirm,
    unassigned,
    overCapacityDays: daysOf(rows, shop).filter((d) => d.overCapacity),
    conflicts: conflictsIn(ctx, start, horizon, shop),
    counts,
    money,
  };
}

/** BR-19: lãi từng tiệc đã nghiệm thu / quyết toán / hủy có phí, bắt đầu trong [from, to). */
export function profitRows(ctx: AppContext, from: number, to: number): ProfitRowDto[] {
  const shop = getShop(ctx);
  const rows = ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.status IN ('done','settled','cancelled') AND e.start_at >= ? AND e.start_at < ? ORDER BY e.start_at`, from, to);
  return rows
    .filter((r) => r.status !== 'cancelled' || r.cancel_fee > 0 || r.costs > 0)
    .map((r) => {
      const m = moneyOf(r, shop);
      const by = new Map(ctx.db.all<Row>('SELECT category, SUM(amount) AS n FROM event_costs WHERE event_id = ? GROUP BY category', r.id).map((x) => [x.category as string, x.n as number]));
      const ingredient = by.get('ingredient') ?? 0;
      const labor = by.get('labor') ?? 0;
      const transport = by.get('transport') ?? 0;
      const other = (by.get('equipment') ?? 0) + (by.get('other') ?? 0);
      const profit = m.total - ingredient - labor - transport - other - r.incident_costs;
      return {
        id: r.id,
        code: r.code,
        title: r.title,
        customerName: r.customer_name,
        startAt: r.start_at,
        status: r.status,
        tables: r.status === 'cancelled' ? 0 : m.billedTables + m.extraTables,
        revenue: m.total,
        ingredient,
        labor,
        transport,
        other,
        incidentCosts: r.incident_costs,
        profit,
        marginPct: m.total > 0 ? Math.round((profit / m.total) * 1000) / 10 : 0,
      };
    });
}

/** Công nợ: tiệc đã nghiệm thu / quyết toán / hủy còn lệch tiền (dương = khách nợ, âm = phải hoàn khách). */
export function debtRows(ctx: AppContext): DebtRowDto[] {
  const shop = getShop(ctx);
  return ctx.db
    .all<Row>(`${EVENT_SELECT} WHERE e.status IN ('done','settled','cancelled') ORDER BY e.start_at`)
    .map((r) => ({ r, m: moneyOf(r, shop) }))
    .filter(({ m }) => m.balance !== 0)
    .map(({ r, m }) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      startAt: r.start_at,
      status: r.status,
      total: m.total,
      paid: m.paid,
      balance: m.balance,
    }));
}

/** BR-21: đối soát cuối ngày theo hình thức và người thu; tiền mặt sổ sách so với tiền đếm. */
export function closeDay(ctx: AppContext, day: string): CloseDayDto {
  const tz = tzOf(getShop(ctx));
  const from = dayStartMs(day, tz);
  const to = dayStartMs(nextDay(day), tz);
  const names = userNames(ctx);
  const pays = ctx.db.all<Row>('SELECT kind, method, amount, created_by FROM event_payments WHERE created_at >= ? AND created_at < ?', from, to);
  const byMethod = new Map<PayMethod, { in: number; out: number }>();
  const byUser = new Map<string, { in: number; out: number }>();
  for (const p of pays) {
    const m = byMethod.get(p.method) ?? { in: 0, out: 0 };
    const u = byUser.get(p.created_by ?? '') ?? { in: 0, out: 0 };
    if (p.kind === 'refund') {
      m.out += p.amount;
      u.out += p.amount;
    } else {
      m.in += p.amount;
      u.in += p.amount;
    }
    byMethod.set(p.method, m);
    byUser.set(p.created_by ?? '', u);
  }
  const cash = byMethod.get('cash') ?? { in: 0, out: 0 };
  return {
    day,
    byMethod: [...byMethod.entries()].map(([method, v]) => ({ method, ...v })),
    byUser: [...byUser.entries()].map(([u, v]) => ({ user: names.get(u) ?? '', ...v })),
    expectedCash: cash.in - cash.out,
    closes: ctx.db
      .all<Row>('SELECT * FROM cash_closes WHERE day = ? ORDER BY created_at', day)
      .map((c) => ({ id: c.id, user: names.get(c.created_by) ?? '', countedCash: c.counted_cash, expectedCash: c.expected_cash, diff: c.counted_cash - c.expected_cash, note: c.note, createdAt: c.created_at })),
  };
}

export function saveClose(ctx: AppContext, actor: Actor, i: z.infer<typeof CloseDayInput>): CloseDayDto {
  requirePerm(actor, 'report.view');
  if (seenKey(ctx, 'cash_closes', i.clientKey)) return closeDay(ctx, i.day);
  const expected = closeDay(ctx, i.day).expectedCash;
  ctx.db.tx(() => {
    const id = uuidv7();
    ctx.db.run(
      'INSERT INTO cash_closes(id, client_key, day, expected_cash, counted_cash, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      id,
      i.clientKey,
      i.day,
      expected,
      i.countedCash,
      i.note,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'cash.close', 'cash_close', id, { day: i.day, expected, counted: i.countedCash, reason: i.note });
  });
  return closeDay(ctx, i.day);
}
