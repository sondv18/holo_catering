// SPDX-License-Identifier: GPL-3.0-or-later
// Thực đơn: nhóm món, món (giá cho một phần trên một mâm), nguyên liệu và định mức nguyên liệu cho một phần (BR-08).
import type { z } from 'zod';
import type { CategoryDto, CategoryInput, DishDto, DishInput, IngredientDto, IngredientInput, NormDto } from '@ca/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';

const categoryDto = (r: Row): CategoryDto => ({ id: r.id, name: r.name, sort: r.sort, active: !!r.active });
const ingredientDto = (r: Row): IngredientDto => ({
  id: r.id,
  name: r.name,
  unit: r.unit,
  unitCost: r.unit_cost,
  wastePct: r.waste_pct,
  supplier: r.supplier,
  note: r.note,
  active: !!r.active,
});

function normsByDish(ctx: AppContext, dishId?: string): Map<string, NormDto[]> {
  const rows = ctx.db.all<Row>(
    `SELECT n.dish_id, n.ingredient_id, n.qty, i.name, i.unit, i.unit_cost FROM dish_norms n JOIN ingredients i ON i.id = n.ingredient_id
     ${dishId ? 'WHERE n.dish_id = ?' : ''} ORDER BY i.name COLLATE NOCASE`,
    ...(dishId ? [dishId] : []),
  );
  const m = new Map<string, NormDto[]>();
  for (const r of rows) {
    const a = m.get(r.dish_id) ?? [];
    a.push({ ingredientId: r.ingredient_id, ingredientName: r.name, unit: r.unit, qty: r.qty, unitCost: r.unit_cost });
    m.set(r.dish_id, a);
  }
  return m;
}

function dishDto(r: Row, norms: NormDto[]): DishDto {
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    unit: r.unit,
    price: r.price,
    note: r.note,
    sort: r.sort,
    active: !!r.active,
    norms,
    normCost: Math.round(norms.reduce((n, x) => n + x.qty * x.unitCost, 0)),
  };
}

export function listCategories(ctx: AppContext): CategoryDto[] {
  return ctx.db.all<Row>('SELECT * FROM menu_categories ORDER BY active DESC, sort, name COLLATE NOCASE').map(categoryDto);
}

export function listDishes(ctx: AppContext): DishDto[] {
  const norms = normsByDish(ctx);
  return ctx.db.all<Row>('SELECT * FROM menu_items ORDER BY active DESC, sort, name COLLATE NOCASE').map((r) => dishDto(r, norms.get(r.id) ?? []));
}

export function getDish(ctx: AppContext, id: string): DishDto {
  const r = ctx.db.get<Row>('SELECT * FROM menu_items WHERE id = ?', id);
  if (!r) throw notFound('Món');
  return dishDto(r, normsByDish(ctx, id).get(id) ?? []);
}

export function saveCategory(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof CategoryInput>): CategoryDto {
  requirePerm(actor, 'menu.manage');
  const now = ctx.now();
  const cid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run('UPDATE menu_categories SET name=?, sort=?, active=?, updated_at=? WHERE id=?', i.name, i.sort, i.active, now, id);
      if (!r.changes) throw notFound('Nhóm món');
    } else {
      ctx.db.run('INSERT INTO menu_categories(id, name, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?)', cid, i.name, i.sort, i.active, now, now);
    }
    ctx.audit(actor, id ? 'category.update' : 'category.create', 'category', cid, i);
  });
  ctx.notify('menu');
  return categoryDto(ctx.db.get<Row>('SELECT * FROM menu_categories WHERE id = ?', cid)!);
}

export function saveDish(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof DishInput>): DishDto {
  requirePerm(actor, 'menu.manage');
  if (!ctx.db.get('SELECT 1 FROM menu_categories WHERE id = ?', i.categoryId)) throw badRequest('Nhóm món không tồn tại');
  const ids = new Set<string>();
  for (const n of i.norms) {
    if (ids.has(n.ingredientId)) throw badRequest('Một nguyên liệu chỉ khai báo một lần trong định mức');
    ids.add(n.ingredientId);
    if (!ctx.db.get('SELECT 1 FROM ingredients WHERE id = ?', n.ingredientId)) throw badRequest('Nguyên liệu không tồn tại');
  }
  const now = ctx.now();
  const did = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE menu_items SET category_id=?, name=?, unit=?, price=?, note=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.categoryId,
        i.name,
        i.unit,
        i.price,
        i.note,
        i.sort,
        i.active,
        now,
        id,
      );
      if (!r.changes) throw notFound('Món');
    } else {
      ctx.db.run(
        'INSERT INTO menu_items(id, category_id, name, unit, price, note, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        did,
        i.categoryId,
        i.name,
        i.unit,
        i.price,
        i.note,
        i.sort,
        i.active,
        now,
        now,
      );
    }
    ctx.db.run('DELETE FROM dish_norms WHERE dish_id = ?', did);
    for (const n of i.norms) ctx.db.run('INSERT INTO dish_norms(dish_id, ingredient_id, qty) VALUES (?,?,?)', did, n.ingredientId, n.qty);
    ctx.audit(actor, id ? 'dish.update' : 'dish.create', 'dish', did, { name: i.name, price: i.price, norms: i.norms.length });
  });
  ctx.notify('menu');
  return getDish(ctx, did);
}

export function listIngredients(ctx: AppContext): IngredientDto[] {
  return ctx.db.all<Row>('SELECT * FROM ingredients ORDER BY active DESC, name COLLATE NOCASE').map(ingredientDto);
}

export function saveIngredient(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof IngredientInput>): IngredientDto {
  requirePerm(actor, 'menu.manage');
  const now = ctx.now();
  const iid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE ingredients SET name=?, unit=?, unit_cost=?, waste_pct=?, supplier=?, note=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.unit,
        i.unitCost,
        i.wastePct,
        i.supplier,
        i.note,
        i.active,
        now,
        id,
      );
      if (!r.changes) throw notFound('Nguyên liệu');
    } else {
      ctx.db.run(
        'INSERT INTO ingredients(id, name, unit, unit_cost, waste_pct, supplier, note, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        iid,
        i.name,
        i.unit,
        i.unitCost,
        i.wastePct,
        i.supplier,
        i.note,
        i.active,
        now,
        now,
      );
    }
    ctx.audit(actor, id ? 'ingredient.update' : 'ingredient.create', 'ingredient', iid, { name: i.name, unitCost: i.unitCost });
  });
  ctx.notify('menu');
  return ingredientDto(ctx.db.get<Row>('SELECT * FROM ingredients WHERE id = ?', iid)!);
}
