// SPDX-License-Identifier: GPL-3.0-or-later
// Hàm dùng chung: sinh mã theo ngày, tên người dùng, lấy cài đặt dịch vụ tiệc.
import type { AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';

/** Số thứ tự tăng dần theo ngày cho một loại mã. Nằm trong transaction gọi ngoài. */
export function nextDailySeq(ctx: AppContext, scope: string, day: string): number {
  const key = `seq:${scope}:${day}`;
  const cur = Number(ctx.getMeta(key) ?? '0') + 1;
  ctx.setMeta(key, String(cur));
  return cur;
}

/** Mã hiển thị: tiền tố + yyMMdd + 4 số, vd TC2612160007. */
export function genCode(prefix: string, day: string, seq: number): string {
  return `${prefix}${day.slice(2).replace(/-/g, '')}${String(seq).padStart(4, '0')}`;
}

/** Bảng id → họ tên người dùng (hiện người thao tác). */
export function userNames(ctx: AppContext): Map<string, string> {
  return new Map(ctx.db.all<Row>('SELECT id, full_name FROM users').map((r) => [r.id as string, r.full_name as string]));
}

/** Trùng client_key (gửi lại sau khi mất mạng): trả bản ghi đã có thay vì tạo mới (BR-18). */
export function seenKey(ctx: AppContext, table: string, key: string): Row | undefined {
  return ctx.db.get<Row>(`SELECT * FROM ${table} WHERE client_key = ?`, key);
}
