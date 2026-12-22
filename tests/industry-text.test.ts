// SPDX-License-Identifier: GPL-3.0-or-later
// Không sót chữ ngành của khuôn dựng (quán ăn: bàn, gọi món, bếp KDS, thu ngân; salon: thợ, xoay tua) trong
// tài liệu, điều khoản, bộ cài, launcher, giao diện, bản dịch, tour hướng dẫn và dữ liệu mẫu của HOLO Catering.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

function walk(dir: string, re: RegExp): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return ['node_modules', 'dist'].includes(d.name) ? [] : walk(p, re);
    return re.test(d.name) ? [p.replace(/\\/g, '/')] : [];
  });
}

/** Chữ tiếng Việt của ngành khác. ("bàn ghế" là dụng cụ mang theo tiệc nên được phép.) */
const OLD_VI = /quán ăn|nhà hàng|quán nhậu|chủ quán|gọi món|sơ đồ bàn|dọn bàn|mở bàn|bàn trống|thu ngân|ra đồ|màn hình bếp|bếp KDS|\bKDS\b|xoay tua|\bthợ\b|cắt tóc/i;
/** Tên của khuôn trong mã, bộ cài, launcher (tài liệu được nhắc HOLO Eat là khuôn dựng). */
const OLD_BRAND = /HOLO Eat|EatHoloAI|holo_eat|@eat\/|eatsid|'eat\./;
/** Chữ tiếng Anh của ngành khác trong bản dịch. */
const OLD_EN = /restaurant|waiter|cashier|busser|table map|kitchen display|barber|salon|haircut/i;

const DOCS = ['README.md', 'CLAUDE.md', 'MIEN-TRU-TRACH-NHIEM.md', 'DIEU-KHOAN-BO-SUNG.md', 'SECURITY.md', 'THIRD_PARTY_LICENSES.txt', ...walk('docs', /\.(md|txt)$/)];
const BUILD = [...walk('installer', /\.nsi$/), ...walk('launcher', /\.(cs|manifest|ps1)$/), ...walk('deploy', /./), ...walk('scripts', /\.(ts|mjs)$/), '.github/workflows/ci.yml', 'package.json'];
const CODE = [...walk('apps/web/src', /\.tsx?$/), ...walk('apps/server/src', /\.ts$/), ...walk('packages/shared/src', /\.ts$/)].filter((f) => !f.endsWith('.test.ts'));
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const hits = (files: string[], re: RegExp) =>
  files.flatMap((f) =>
    read(f)
      .split(/\r?\n/)
      .map((l, i) => [l, i] as const)
      .filter(([l]) => re.test(l))
      .map(([l, i]) => `${f}:${i + 1}: ${l.trim().slice(0, 120)}`),
  );

describe('chữ ngành: nấu cỗ, tiệc (không còn chữ của khuôn)', () => {
  it('tài liệu, điều khoản, hướng dẫn nhanh', () => {
    expect(hits(DOCS, OLD_VI)).toEqual([]);
  });
  it('bộ cài, launcher, deploy, script, CI', () => {
    expect(hits(BUILD, OLD_VI)).toEqual([]);
    expect(hits(BUILD, OLD_BRAND)).toEqual([]);
  });
  it('giao diện, máy chủ, tour hướng dẫn, dữ liệu mẫu', () => {
    expect(hits(CODE, OLD_VI)).toEqual([]);
    expect(hits(CODE, OLD_BRAND)).toEqual([]);
  });
  it('bản dịch tiếng Anh (giao diện và tour)', () => {
    expect(hits(['packages/shared/src/i18n/en.ts', 'apps/web/src/onboarding/i18n.en.ts'], OLD_EN)).toEqual([]);
  });
});
