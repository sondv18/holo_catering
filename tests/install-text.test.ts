// SPDX-License-Identifier: GPL-3.0-or-later
// Hộp thoại gỡ cài đặt và Caddyfile không mang chữ của khuôn Salon (phiếu, thợ, xoay tua).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const nsi = fs.readdirSync(path.join(root, 'installer')).filter((f) => f.endsWith('.nsi'));

describe('chữ trong bộ cài', () => {
  it.each(nsi)('installer/%s: hộp thoại xóa dữ liệu nêu đúng dữ liệu của cơ sở nấu tiệc', (f) => {
    const src = fs.readFileSync(path.join(root, 'installer', f), 'utf8');
    expect(src).toContain('DỮ LIỆU (tiệc, thực đơn, thu chi)');
    expect(src).not.toMatch(/phiếu|thợ|xoay tua/i);
  });
  it('deploy/Caddyfile không nhắc bảng xoay tua', () => {
    expect(fs.readFileSync(path.join(root, 'deploy/Caddyfile'), 'utf8')).not.toMatch(/xoay tua|thợ/i);
  });
});
