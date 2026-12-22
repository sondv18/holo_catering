// SPDX-License-Identifier: GPL-3.0-or-later
// Các file đi kèm bản phát hành không còn sót tên / phiên bản của khuôn dựng (HOLO Salon).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const version = JSON.parse(read('package.json')).version as string;

describe('file phát hành', () => {
  it.each(['THIRD_PARTY_LICENSES.txt', 'launcher/app.manifest', 'launcher/build.ps1', 'deploy/.env.example', 'deploy/install.sh', 'docs/04-cai-dat-vps.md'])(
    '%s không còn tên của khuôn (Salon)',
    (f) => {
      expect(read(f)).not.toMatch(/salon/i);
    },
  );
  it('manifest của launcher mang tên HOLO Catering và đúng phiên bản', () => {
    const m = read('launcher/app.manifest');
    expect(m).toContain('name="CateringHoloAI.Launcher"');
    expect(m).toContain(`version="${version}.0"`);
  });
  it('bản dịch tiếng Anh không còn nghiệp vụ của khuôn (thợ cắt tóc, xoay tua)', () => {
    expect(read('packages/shared/src/i18n/en.ts')).not.toMatch(/barber|salon|haircut|rotation board/i);
  });
  it.each(['installer/CateringHoloAI.nsi', 'deploy/.env.example', 'docs/04-cai-dat-vps.md'])('%s không còn ví dụ phiên bản của khuôn (1.x)', (f) => {
    expect(read(f)).not.toMatch(/(?<![\d.])1\.0(\.1)?\b/);
  });
  it('file giấy phép bên thứ ba ghi tên HOLO Catering', () => {
    expect(read('THIRD_PARTY_LICENSES.txt').split(/\r?\n/)[0]).toMatch(/^HOLO Catering /);
  });
  it('có ghi chú phát hành cho phiên bản hiện tại, không còn ghi chú của khuôn', () => {
    expect(fs.existsSync(path.join(root, `docs/release-notes/v${version}.md`))).toBe(true);
    for (const f of fs.readdirSync(path.join(root, 'docs/release-notes'))) expect(read(`docs/release-notes/${f}`), f).toMatch(/^# HOLO Catering /);
  });
});
