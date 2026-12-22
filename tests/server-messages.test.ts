// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi thông báo lỗi máy chủ (badRequest / notFound / conflict / forbidden) phải dịch được sang tiếng Anh,
// kể cả câu có số (mẫu {x} trong en.ts).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { translateMessage } from '../packages/shared/src/i18n/index.ts';
import { D, eventInput, makeApp, seedCatalog, setupOwner } from './helpers.ts';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.ts$/.test(d.name) && !d.name.endsWith('.test.ts') ? [p] : [];
  });
}

describe('thông báo lỗi máy chủ', () => {
  it('đều có bản tiếng Anh', () => {
    const untranslated = new Set<string>();
    for (const f of files(path.resolve(__dirname, '../apps/server/src'))) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\b(badRequest|notFound|forbidden|unauthorized)\(\s*(['`])((?:(?!\2)[^\\]|\\.)*)\2/g)) {
        const msg = m[3]!.replace(/\$\{[^}]*\}/g, '3');
        check(m[1] === 'notFound' ? `${msg} không tồn tại` : msg); // xem core/errors.ts
      }
      for (const m of src.matchAll(/\bconflict\(\s*'[A-Z_]+',\s*(['`])((?:(?!\1)[^\\]|\\.)*)\1/g)) check(m[2]!.replace(/\$\{[^}]*\}/g, '3'));
    }
    function check(msg: string) {
      if (/[À-ỹđĐ]/.test(msg) && /[À-ỹđĐ]/.test(translateMessage('en', msg))) untranslated.add(msg);
    }
    expect([...untranslated]).toEqual([]);
  });

  it('chưa đủ cọc: báo số tiền đã định dạng, dịch được', async () => {
    const { app } = await makeApp();
    try {
      const c = await setupOwner(app);
      const cat = await seedCatalog(c);
      const e = await c.ok('POST', '/events', eventInput(cat, Date.now() + 10 * D));
      const r = await c.req('POST', `/events/${e.id}/contract`, {});
      expect(r.statusCode).toBe(422);
      const msg = r.json().message;
      expect(msg).toBe('Chưa đủ tiền cọc: cần tối thiểu 1.200.000 ₫');
      expect(translateMessage('en', msg)).toBe('Deposit not enough: at least 1.200.000 ₫ is required');
    } finally {
      await app.close();
    }
  });
});
