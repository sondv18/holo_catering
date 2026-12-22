// SPDX-License-Identifier: GPL-3.0-or-later
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';

export interface TestApp {
  app: FastifyInstance;
  ctx: AppContext;
}

export async function makeApp(now?: () => number): Promise<TestApp> {
  const db = new Db(':memory:');
  db.migrate();
  const ctx = new AppContext(db, { dataDir: '.', version: 'test', masterKey: randomBytes(32), now });
  const app = await buildApp(ctx);
  return { app, ctx };
}

/** Phiên đăng nhập: giữ cookie + CSRF, gọi API gọn. */
export class Client {
  cookie = '';
  csrf = '';
  constructor(private app: FastifyInstance) {}

  async login(username: string, password: string) {
    const r = await this.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { host: '127.0.0.1' }, payload: { username, password } });
    if (r.statusCode !== 200) throw new Error(`login ${r.statusCode} ${r.body}`);
    this.cookie = String(r.headers['set-cookie']).split(';')[0]!;
    this.csrf = r.json().csrfToken;
    return r.json();
  }

  async req(method: string, url: string, payload?: unknown) {
    const r = await this.app.inject({
      method: method as any,
      url: '/api/v1' + url,
      headers: { host: '127.0.0.1', cookie: this.cookie, 'x-csrf-token': this.csrf },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
    return r;
  }
  async ok<T = any>(method: string, url: string, payload?: unknown): Promise<T> {
    const r = await this.req(method, url, payload);
    if (r.statusCode >= 300) throw new Error(`${method} ${url} → ${r.statusCode} ${r.body}`);
    return r.json() as T;
  }
}

export async function setupOwner(app: FastifyInstance): Promise<Client> {
  const r = await app.inject({
    method: 'POST',
    url: '/api/v1/setup',
    headers: { host: '127.0.0.1' },
    payload: { fullName: 'Chủ', username: 'owner', password: 'owner12345' },
  });
  if (r.statusCode !== 200) throw new Error(r.body);
  const c = new Client(app);
  await c.login('owner', 'owner12345');
  return c;
}

let keySeq = 0;
/** Mã chống gửi trùng mới cho mỗi lần gọi. */
export const key = () => `test-key-${++keySeq}-${Date.now()}`;

/** Dữ liệu mẫu tối thiểu: 1 nhóm món, 2 món có định mức, 2 nguyên liệu, bếp + đội + xe. */
export async function seedCatalog(c: Client) {
  const cat = await c.ok<{ id: string }>('POST', '/menu/categories', { name: 'Món chính' });
  const ga = await c.ok<{ id: string }>('POST', '/ingredients', { name: 'Gà ta', unit: 'kg', unitCost: 150000, wastePct: 10 });
  const gao = await c.ok<{ id: string }>('POST', '/ingredients', { name: 'Gạo nếp', unit: 'kg', unitCost: 30000 });
  const dishGa = await c.ok<{ id: string; price: number }>('POST', '/menu/dishes', {
    categoryId: cat.id,
    name: 'Gà luộc lá chanh',
    unit: 'đĩa',
    price: 250000,
    norms: [{ ingredientId: ga.id, qty: 1 }],
  });
  const dishXoi = await c.ok<{ id: string }>('POST', '/menu/dishes', {
    categoryId: cat.id,
    name: 'Xôi gấc',
    unit: 'đĩa',
    price: 50000,
    norms: [{ ingredientId: gao.id, qty: 0.4 }],
  });
  const kitchen = await c.ok<{ id: string }>('POST', '/resources', { kind: 'kitchen', name: 'Bếp chính', capacity: 60, costPerEvent: 0 });
  const crew = await c.ok<{ id: string }>('POST', '/resources', { kind: 'crew', name: 'Đội A', capacity: 8, costPerEvent: 2000000 });
  const truck = await c.ok<{ id: string }>('POST', '/resources', { kind: 'vehicle', name: 'Xe tải 1', capacity: 40, costPerEvent: 800000 });
  return { cat, ga, gao, dishGa, dishXoi, kitchen, crew, truck };
}

export const H = 3_600_000;
export const D = 24 * H;

/** Tiệc mẫu: 10 mâm, giá mâm 350.000 (gà 1 + xôi 2). */
export function eventInput(cat: Awaited<ReturnType<typeof seedCatalog>>, startAt: number, extra: Record<string, unknown> = {}) {
  return {
    clientKey: key(),
    customerName: 'Anh Minh',
    customerPhone: '0900000001',
    title: 'Cỗ mừng thọ',
    occasion: 'Mừng thọ',
    venue: 'Số 1 đường Thử',
    startAt,
    endAt: startAt + 4 * H,
    guests: 100,
    tables: 10,
    reserveTables: 1,
    serviceFee: 500000,
    menu: [
      { dishId: cat.dishGa.id, qty: 1 },
      { dishId: cat.dishXoi.id, qty: 2 },
    ],
    ...extra,
  };
}
