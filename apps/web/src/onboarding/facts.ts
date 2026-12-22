// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn của HOLO Catering (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [shop, dishes, resources, users, events] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    has('menu.manage') ? safe(() => apiGet<unknown[]>('/menu/dishes')) : undefined,
    has('resource.manage') ? safe(() => apiGet<unknown[]>('/resources')) : undefined,
    has('users.manage') ? safe(() => apiGet<unknown[]>('/users')) : undefined,
    has('event.view') ? safe(() => apiGet<{ status: string }[]>('/events?status=all')) : undefined,
  ]);
  return {
    shopInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasMenuItem: Array.isArray(dishes) ? dishes.length > 0 : undefined,
    hasResource: Array.isArray(resources) ? resources.length > 0 : undefined,
    hasStaff: Array.isArray(users) ? users.length > 1 : undefined,
    hasEvent: Array.isArray(events) ? events.length > 0 : undefined,
    hasContract: Array.isArray(events) ? events.some((e) => !['quote', 'cancelled'].includes(e.status)) : undefined,
  };
}
