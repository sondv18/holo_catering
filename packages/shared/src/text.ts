// SPDX-License-Identifier: GPL-3.0-or-later

/** Bỏ dấu tiếng Việt, đ->d, chữ thường, gộp khoảng trắng. Dùng cho cột search_text. */
export function normalizeSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Đếm số chữ (từ) của một đoạn văn bản. */
export function countWords(text: string): number {
  const m = text.trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Ngày làm việc dạng yyyy-mm-dd theo múi giờ cho trước (trống = múi giờ của máy).
 * Ném lỗi nếu múi giờ không hợp lệ.
 */
export function dayOf(ms: number, timezone?: string): string {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' });
  // en-CA cho ra yyyy-mm-dd
  return fmt.format(new Date(ms));
}

/** Giờ đồng hồ (0–23) và lệch so với UTC (ms) tại thời điểm ms theo múi giờ (trống = múi giờ của máy). */
function wallClock(ms: number, timezone?: string): { hour: number; offset: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || undefined,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return { hour: n('hour'), offset: wall - Math.floor(ms / 1000) * 1000 };
}

/** Giờ (0–23) của thời điểm ms theo múi giờ của cơ sở, không theo múi giờ máy chủ. */
export function hourOf(ms: number, timezone?: string): number {
  return wallClock(ms, timezone).hour;
}

/** Mốc nửa đêm (ms UTC) của ngày yyyy-mm-dd theo múi giờ của cơ sở (tính cả giờ mùa hè). */
export function dayStartMs(day: string, timezone?: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
  let start = guess - wallClock(guess, timezone).offset;
  start = guess - wallClock(start, timezone).offset;
  return start;
}
