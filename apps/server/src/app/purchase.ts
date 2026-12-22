// SPDX-License-Identifier: GPL-3.0-or-later
// BR-08: định mức và kế hoạch mua nguyên liệu = Σ định mức × số phần trên mâm × số mâm kế hoạch × (1 + hao hụt %),
// gộp theo nguyên liệu cho một hoặc nhiều tiệc.
import { ingredientQty, type PurchasePlanDto } from '@ca/shared';
import type { AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { EVENT_SELECT, plannedTables } from './events.ts';

/** rows: các dòng EVENT_SELECT. */
export function purchasePlan(ctx: AppContext, rows: Row[]): PurchasePlanDto {
  const lines = new Map<string, PurchasePlanDto['lines'][number]>();
  const noNorm = new Set<string>();
  for (const e of rows) {
    const tables = plannedTables(e);
    for (const m of ctx.db.all<Row>('SELECT dish_id, name, qty FROM event_menu WHERE event_id = ?', e.id)) {
      const norms = ctx.db.all<Row>(
        'SELECT n.qty, i.id, i.name, i.unit, i.unit_cost, i.waste_pct, i.supplier FROM dish_norms n JOIN ingredients i ON i.id = n.ingredient_id WHERE n.dish_id = ?',
        m.dish_id,
      );
      if (!norms.length) noNorm.add(m.name);
      for (const n of norms) {
        const l: PurchasePlanDto['lines'][number] = lines.get(n.id) ?? { ingredientId: n.id, name: n.name, unit: n.unit, supplier: n.supplier, qty: 0, unitCost: n.unit_cost, amount: 0, events: [] };
        l.qty = Math.round((l.qty + ingredientQty(n.qty, m.qty, tables, n.waste_pct)) * 1000) / 1000;
        if (!l.events.includes(e.code)) l.events.push(e.code);
        lines.set(n.id, l);
      }
    }
  }
  const out = [...lines.values()].map((l) => ({ ...l, amount: Math.round(l.qty * l.unitCost) })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return {
    events: rows.map((e) => ({ id: e.id, code: e.code, title: e.title, startAt: e.start_at, plannedTables: plannedTables(e) })),
    lines: out,
    total: out.reduce((n, l) => n + l.amount, 0),
    dishesWithoutNorms: [...noNorm].sort(),
  };
}

/** Kế hoạch mua cho các tiệc đã ký hợp đồng / đã chốt bắt đầu trong khoảng [from, to). */
export function purchasePlanRange(ctx: AppContext, from: number, to: number, eventId?: string): PurchasePlanDto {
  const rows = eventId
    ? ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.id = ?`, eventId)
    : ctx.db.all<Row>(`${EVENT_SELECT} WHERE e.status IN ('contract','confirmed') AND e.start_at >= ? AND e.start_at < ? ORDER BY e.start_at`, from, to);
  return purchasePlan(ctx, rows);
}
