// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi câu t('...') trong giao diện phải có bản tiếng Anh.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en.ts';
import * as C from '../packages/shared/src/catering.ts';
import { ROLE_LABELS } from '../packages/shared/src/roles.ts';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.tsx?$/.test(d.name) ? [p] : [];
  });
}

const unescape = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));

describe('i18n', () => {
  it('has an English translation for every t() string in the web app', () => {
    const missing = new Set<string>();
    for (const f of files(path.resolve(__dirname, '../apps/web/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) {
        const key = unescape(m[1]!);
        if (!(key in EN)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('có bản tiếng Anh cho nhãn động (trạng thái, bước, vai trò, loại tiệc...)', () => {
    const labels = [C.RESOURCE_KIND_LABELS, C.EVENT_STATUS_LABELS, C.STEP_LABELS, C.PAYMENT_KIND_LABELS, C.PAY_METHOD_LABELS, C.INCIDENT_KIND_LABELS, C.COST_CATEGORY_LABELS, ROLE_LABELS].flatMap((o) => Object.values(o) as string[]);
    expect([...labels, ...C.EVENT_OCCASIONS].filter((x) => EN[x] === undefined)).toEqual([]);
  });
});
