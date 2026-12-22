// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm thử module Hướng dẫn trên ứng dụng đang chạy (Playwright, dùng Edge/Chrome có sẵn trên máy, không tải trình duyệt).
//  1) Kiểm tra selector: mở từng màn của từng tour, BÁO LỖI nếu phần tử data-tour của bước không có trên màn hình.
//  2) Chạy thật từng tour qua giao diện (trang Hướng dẫn > Xem, bấm Tiếp tới hết) và chụp ảnh từng bước.
//  3) Hành trình liền mạch: chạy trọn từ đầu (trang Hướng dẫn > Xem toàn bộ), kiểm tra thứ tự màn, nút "Tiếp: <màn> →",
//     "Trước" quay về màn trước; dừng giữa chừng rồi "Tiếp tục từ chỗ dừng"; bấm ❓ > "Từ màn này đến hết" ở màn giữa.
//  4) Mở bản ghi thật: tour Chi tiết tiệc, bấm vào một tiệc trong danh sách, kiểm tra hướng dẫn tự đi tiếp
//     vào màn chi tiết tiệc (không bấm thao tác nào).
// Chạy trên máy tính (1366x800) và điện thoại (390x844). Không ghi gì vào dữ liệu; cần ít nhất một tiệc đang làm
// (màn Chi tiết tiệc chỉ mở được từ một tiệc).
//
// Cách chạy (Node 26 chạy thẳng file .ts):
//   CA_E2E_URL=http://127.0.0.1:48380 CA_E2E_USER=chu CA_E2E_PASS=... \
//   [CA_E2E_USER2=kinhdoanh CA_E2E_PASS2=...] [CA_E2E_SHOTS=thu-muc-anh] [CA_E2E_BROWSER=msedge|chrome|<đường dẫn exe>] \
//   node scripts/tour-e2e.ts
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page, type Route } from 'playwright-core';
import { FULL_JOURNEY, TOURS } from '../apps/web/src/onboarding/tours/index.ts';
import { journeySegments, stepsForDevice, visibleTours } from '../apps/web/src/onboarding/registry.ts';

const BASE = (process.env.CA_E2E_URL ?? 'http://127.0.0.1:48380').replace(/\/$/, '');
const SHOTS = process.env.CA_E2E_SHOTS ?? '';
const accounts = [
  { user: process.env.CA_E2E_USER, pass: process.env.CA_E2E_PASS },
  { user: process.env.CA_E2E_USER2, pass: process.env.CA_E2E_PASS2 },
].filter((a): a is { user: string; pass: string } => !!a.user && !!a.pass);
if (!accounts.length) {
  console.error('Cần CA_E2E_USER và CA_E2E_PASS (tài khoản thử).');
  process.exit(2);
}

const VIEWPORTS = [
  { name: 'desktop', desktop: true, opts: { viewport: { width: 1366, height: 800 } } },
  { name: 'mobile', desktop: false, opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
];

const errors: string[] = [];
const warn: string[] = [];
const sel = (n: string) => `[data-tour="${n}"]`;

async function launch(): Promise<Browser> {
  const b = process.env.CA_E2E_BROWSER ?? 'msedge';
  if (b === 'msedge' || b === 'chrome') return chromium.launch({ channel: b, headless: true, args: ['--lang=vi-VN'] });
  return chromium.launch({ executablePath: b, headless: true, args: ['--lang=vi-VN'] });
}

async function visible(page: Page, names: string[], timeout: number): Promise<boolean> {
  const end = Date.now() + timeout;
  do {
    for (const n of names) {
      const loc = page.locator(sel(n));
      const c = await loc.count();
      for (let i = 0; i < c; i++) if (await loc.nth(i).isVisible()) return true;
    }
    await page.waitForTimeout(150);
  } while (Date.now() < end);
  return false;
}

async function login(ctx: BrowserContext, user: string, pass: string) {
  const r = await ctx.request.post(`${BASE}/api/v1/auth/login`, { data: { username: user, password: pass } });
  if (!r.ok()) throw new Error(`Đăng nhập ${user} lỗi ${r.status()}`);
  // HOLO Catering: một cơ sở, tài khoản phẳng { id, username, role, permissions }
  return (await (await ctx.request.get(`${BASE}/api/v1/auth/me`)).json()) as { id: string; role: string; username: string; permissions: string[] };
}

/** Đánh dấu đã xem tour Chào mừng + đang ở phiên bản hiện tại để không tự bật tour khi kiểm tra. */
async function quietOnboarding(ctx: BrowserContext, userId: string) {
  const key = `holo.onb.v1:catering:main:${userId}`;
  await ctx.addInitScript(
    ([k]) => {
      if (sessionStorage.getItem('e2e-init')) return;
      sessionStorage.setItem('e2e-init', '1');
      const v = JSON.parse(localStorage.getItem(k!) ?? '{}');
      v.seen = { ...(v.seen ?? {}), welcome: { at: 1, v: 1 }, 'journey-full': { at: 1, v: 1 } };
      v.lastVersion = '999.0.0';
      localStorage.setItem(k!, JSON.stringify(v));
    },
    [key],
  );
}

/** Màn chi tiết ('/events/') cần một tiệc: lấy tiệc đầu tiên trong danh sách tiệc đang làm. */
let openEvent: string | null | undefined;
async function realRoute(page: Page, route: string): Promise<string> {
  if (!route.endsWith('/')) return route;
  if (openEvent === undefined) {
    const r = await page.request.get(`${BASE}/api/v1/events`);
    const list = r.ok() ? ((await r.json()) as { id: string }[]) : [];
    openEvent = list[0]?.id ?? null;
    if (!openEvent) warn.push('không có tiệc đang làm: bỏ qua kiểm tra màn chi tiết tiệc');
  }
  return openEvent ? route + openEvent : '/events';
}

async function checkSelectors(page: Page, label: string, viewer: { role: string; permissions: string[] }, desktop: boolean) {
  for (const tour of visibleTours(TOURS, viewer)) {
    let route = tour.routes?.[0] ?? '/';
    await page.goto(BASE + (await realRoute(page, route)));
    for (const [i, s] of stepsForDevice(tour, desktop).entries()) {
      if (s.route && s.route !== route) {
        route = s.route;
        await page.goto(BASE + (await realRoute(page, route)));
      }
      if (!s.target) continue;
      const names = Array.isArray(s.target) ? s.target : [s.target];
      const ok = await visible(page, names, s.optional ? 1500 : 6000);
      const msg = `[${label}] tour "${tour.id}" bước ${i + 1}: không thấy ${names.map(sel).join(' | ')} trên ${route}`;
      if (!ok && !s.optional) errors.push(msg);
      else if (!ok) warn.push(msg + ' (bước có điều kiện, bỏ qua)');
    }
  }
}

async function runTours(page: Page, label: string, viewer: { role: string; permissions: string[] }) {
  for (const tour of visibleTours(TOURS, viewer).filter((t) => !t.hidden)) {
    await page.goto(BASE + '/guide');
    const btn = page.locator(`[data-guide-tour="${tour.id}"] button`);
    await btn.waitFor({ state: 'visible', timeout: 8000 });
    await btn.click();
    let n = 0;
    for (; n < 20; n++) {
      const pop = page.locator('.driver-popover');
      try {
        await pop.waitFor({ state: 'visible', timeout: 8000 });
      } catch {
        if (n === 0) errors.push(`[${label}] tour "${tour.id}" không hiện popover`);
        break;
      }
      await page.waitForTimeout(450); // chờ hiệu ứng
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-${tour.id}-${String(n + 1).padStart(2, '0')}.png`) });
      const next = page.locator('.driver-popover-next-btn');
      const step = await pop.getAttribute('data-tour-step');
      const isLast = /^(Xong|Done)$/.test(((await next.textContent()) ?? '').trim());
      await next.click();
      if (isLast) {
        n++;
        break;
      }
      // chờ sang bước khác (hoặc tour kết thúc)
      await page.waitForFunction((prev) => document.querySelector('.driver-popover')?.getAttribute('data-tour-step') !== prev, step, { timeout: 10000 }).catch(() => {});
    }
    await page.waitForTimeout(300);
    if (await page.locator('.driver-popover').isVisible()) errors.push(`[${label}] tour "${tour.id}" chưa đóng sau bước cuối`);
    if (await page.locator('.driver-overlay').isVisible().catch(() => false)) errors.push(`[${label}] tour "${tour.id}" còn lớp phủ sau khi xong`);
    console.log(`  ${label} ${tour.id}: ${n} bước`);
  }
  // Đã xem => trang Hướng dẫn hiện "Xem lại"
  await page.goto(BASE + '/guide');
  const seen = await page
    .locator('[data-guide-tour] button', { hasText: /Xem lại|Replay/ })
    .first()
    .waitFor({ state: 'visible', timeout: 8000 })
    .then(() => true, () => false);
  if (!seen) errors.push(`[${label}] trang Hướng dẫn không có tour nào ở trạng thái đã xem`);
}

type Pop = { step: string; tour: string; screen: string; next: string; progress: string; prev: boolean };

async function readPop(page: Page, timeout = 10000): Promise<Pop | null> {
  const pop = page.locator('.driver-popover');
  try {
    await pop.waitFor({ state: 'visible', timeout });
  } catch {
    return null;
  }
  await page.waitForTimeout(450);
  return pop.evaluate((el) => {
    const step = el.getAttribute('data-tour-step') ?? '';
    const prev = el.querySelector<HTMLElement>('.driver-popover-prev-btn');
    return {
      step,
      tour: step.split(':')[0]!,
      screen: el.getAttribute('data-tour-screen') ?? '',
      next: (el.querySelector('.driver-popover-next-btn')?.textContent ?? '').trim(),
      progress: (el.querySelector('.driver-popover-progress-text')?.textContent ?? '').trim(),
      prev: !!prev && prev.style.display !== 'none' && prev.offsetParent !== null,
    };
  });
}

async function clickAndWaitChange(page: Page, btn: string, prev: string) {
  await page.locator(btn).click();
  await page.waitForFunction((p) => document.querySelector('.driver-popover')?.getAttribute('data-tour-step') !== p, prev, { timeout: 15000 }).catch(() => {});
}

const isDone = (t: string) => /^(Xong|Done)$/.test(t);
const isNextScreen = (t: string) => /^(Tiếp|Next): .+ →$/.test(t);

/** Bấm Tiếp tới hết hành trình, kiểm tra thứ tự màn + nút chuyển màn; trả về danh sách màn đã đi qua. */
async function driveJourney(page: Page, label: string, tag: string, expected: string[], total = expected.length): Promise<string[]> {
  const visited: string[] = [];
  let shot = 0;
  const totals = new Map<string, string>();
  for (let n = 0; n < 80; n++) {
    const p = await readPop(page);
    if (!p) {
      errors.push(`[${label}] ${tag}: popover biến mất giữa chừng (sau ${visited.join(' → ')})`);
      return visited;
    }
    if (visited.at(-1) !== p.tour) {
      visited.push(p.tour);
      // số màn đánh theo cả hành trình (chạy từ màn giữa vẫn là "Màn 4/6")
      const want = `${total - expected.length + visited.length}/${total}`;
      if (p.screen !== want) errors.push(`[${label}] ${tag}: data-tour-screen="${p.screen}", mong "${want}"`);
      if (!/(Màn|Screen) \d+\/\d+ · (Bước|Step) 1\//.test(p.progress)) errors.push(`[${label}] ${tag}: bước đầu màn ${p.tour} có bộ đếm "${p.progress}"`);
      if (SHOTS && shot < 40) await page.screenshot({ path: path.join(SHOTS, `${label}-${tag}-${String(++shot).padStart(2, '0')}-${p.tour}-dau.png`) });
    }
    const m = /(?:Bước|Step) (\d+)\/(\d+)/.exec(p.progress);
    if (m && Number(m[1]) > Number(m[2])) errors.push(`[${label}] ${tag}: bộ đếm sai "${p.progress}"`);
    // tổng số bước của một màn không được đổi giữa chừng (vd. khi mở tiệc / bản ghi)
    if (m) {
      const first = totals.get(p.tour);
      if (first === undefined) totals.set(p.tour, m[2]!);
      else if (first !== m[2]) errors.push(`[${label}] ${tag}: tổng bước màn ${p.tour} đổi ${first} → ${m[2]} ("${p.progress}")`);
    }
    if (isDone(p.next)) {
      await page.locator('.driver-popover-next-btn').click();
      break;
    }
    if (isNextScreen(p.next) && SHOTS && shot < 40) await page.screenshot({ path: path.join(SHOTS, `${label}-${tag}-${String(++shot).padStart(2, '0')}-${p.tour}-chuyen-man.png`) });
    await clickAndWaitChange(page, '.driver-popover-next-btn', p.step);
  }
  await page.waitForTimeout(400);
  if (await page.locator('.driver-popover').isVisible()) errors.push(`[${label}] ${tag}: hành trình chưa đóng sau bước cuối`);
  if (visited.join(',') !== expected.join(',')) errors.push(`[${label}] ${tag}: thứ tự màn ${visited.join(' → ')} ≠ ${expected.join(' → ')}`);
  console.log(`  ${label} ${tag}: ${visited.join(' → ')}`);
  return visited;
}

async function runJourney(page: Page, label: string, viewer: { role: string; permissions: string[] }, desktop: boolean) {
  const segs = journeySegments(FULL_JOURNEY, TOURS, viewer).filter((t) => stepsForDevice(t, desktop).length);
  const ids = segs.map((t) => t.id);

  // 1) Từ đầu
  await page.goto(BASE + '/guide');
  await page.locator('[data-onb-journey="begin"]').click();
  await driveJourney(page, label, 'hanh-trinh', ids);

  // 2) "Trước" ở bước đầu màn 2 quay về bước cuối màn 1; dừng ở màn 2 rồi tiếp tục từ chỗ dừng
  if (ids.length >= 2) {
    await page.goto(BASE + '/guide');
    await page.locator('[data-onb-journey="begin"]').click();
    let p = await readPop(page);
    for (let n = 0; p && p.tour === ids[0] && n < 30; n++) {
      await clickAndWaitChange(page, '.driver-popover-next-btn', p.step);
      p = await readPop(page);
    }
    if (!p || p.tour !== ids[1]) errors.push(`[${label}] không sang được màn 2 (${ids[1]})`);
    else {
      if (!p.prev) errors.push(`[${label}] bước đầu màn 2 không có nút Trước`);
      else {
        await clickAndWaitChange(page, '.driver-popover-prev-btn', p.step);
        const back = await readPop(page);
        if (back?.tour !== ids[0] || !isNextScreen(back.next)) errors.push(`[${label}] "Trước" ở màn 2 không về bước cuối màn 1 (được ${back?.step}, nút "${back?.next}")`);
        else await clickAndWaitChange(page, '.driver-popover-next-btn', back.step);
        p = await readPop(page);
      }
      const at = p?.step;
      await page.locator('.holo-tour-skip').click();
      await page.waitForTimeout(400);
      if (await page.locator('.driver-popover').isVisible()) errors.push(`[${label}] "Bỏ qua" không dừng hành trình`);
      await page.goto(BASE + '/guide');
      const resume = page.locator('[data-onb-journey="resume"]');
      if (!(await resume.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false))) errors.push(`[${label}] không có nút "Tiếp tục từ chỗ dừng"`);
      else {
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-tiep-tuc-trang-huong-dan.png`) });
        await resume.click();
        const r = await readPop(page);
        if (r?.step !== at) errors.push(`[${label}] tiếp tục từ chỗ dừng mở "${r?.step}", mong "${at}"`);
        else console.log(`  ${label} tiếp tục từ chỗ dừng: ${at}`);
        await page.locator('.driver-popover-close-btn').click();
      }
    }
  }

  // 3) ❓ ở màn giữa > "Từ màn này đến hết"
  const mid = segs[Math.min(ids.length - 1, Math.max(1, Math.floor(ids.length / 2)))]!;
  const midRoute = await realRoute(page, mid.routes?.[0] ?? '/');
  // Dữ liệu màn tải chậm (máy yếu, mạng LAN): bước tùy chọn chưa vẽ lúc bấm ❓ không được làm lệch bộ đếm / nút "Xong"
  const slow = async (route: Route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => undefined);
  };
  await page.route(/\/api\/v1\/(events|users)(\?|$)/, slow);
  await page.goto(BASE + midRoute);
  const help = page.locator('[data-tour="onb-help"]:visible').first();
  await help.waitFor({ state: 'visible', timeout: 8000 }).catch(() => errors.push(`[${label}] không thấy nút ❓ trên ${mid.routes?.[0]}`));
  await help.click();
  const fromHere = page.locator('[data-onb-help="from-here"]');
  if (!(await fromHere.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false))) errors.push(`[${label}] nút ❓ không mở menu "Từ màn này đến hết"`);
  else {
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-nut-hoi-menu.png`) });
    await fromHere.click();
    await driveJourney(page, label, `tu-man-${mid.id}`, ids.slice(ids.indexOf(mid.id)), ids.length);
  }
  await page.unroute(/\/api\/v1\/(events|users)(\?|$)/, slow);
}

/** Tour Chi tiết tiệc: bấm vào một tiệc trong danh sách thì hướng dẫn tự đi tiếp vào màn của tiệc đó. */
async function openRecord(page: Page, label: string, viewer: { role: string; permissions: string[] }) {
  const tourId = 'event-detail';
  if (!visibleTours(TOURS, viewer).some((t) => t.id === tourId)) return;
  if (!(await realRoute(page, '/events/')).startsWith('/events/')) return;
  await page.goto(BASE + '/guide');
  await page.locator(`[data-guide-tour="${tourId}"] button`).click();
  const p = await readPop(page);
  if (p?.step !== `${tourId}:0`) {
    errors.push(`[${label}] tour ${tourId}: bước đầu là "${p?.step}", mong "${tourId}:0"`);
    return;
  }
  // bấm một tiệc qua lớp phủ: driver.js cho bấm vào phần tử đang khoanh (bảng trên máy tính, thẻ trên điện thoại)
  await page.locator('[data-tour="events-list"] tbody tr:visible, [data-tour="events-list"] a:visible').first().click();
  await page.waitForFunction((x) => document.querySelector('.driver-popover')?.getAttribute('data-tour-step') !== x, p.step, { timeout: 15000 }).catch(() => {});
  const got = await readPop(page);
  if (got?.step !== `${tourId}:1`) errors.push(`[${label}] tour ${tourId}: sau khi mở tiệc được "${got?.step}", mong "${tourId}:1"`);
  else {
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${label}-mo-tiec.png`) });
    console.log(`  ${label} mở tiệc thật: tour ${tourId} đi tiếp vào ${page.url().replace(BASE, '')}`);
  }
  await page.locator('.driver-popover-close-btn').click().catch(() => {});
}

const browser = await launch();
try {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const acc of accounts) {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ ...vp.opts, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const me = await login(ctx, acc.user, acc.pass);
      await quietOnboarding(ctx, me.id);
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`[${acc.user}-${vp.name}] lỗi trang: ${e.message}`));
      const label = `${me.role}-${vp.name}`;
      console.log(`Kiểm tra ${label}`);
      await checkSelectors(page, label, me, vp.desktop);
      await runTours(page, label, me);
      await runJourney(page, label, me, vp.desktop);
      await openRecord(page, label, me);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
for (const w of warn) console.log('  lưu ý:', w);
if (errors.length) {
  console.error(`\n${errors.length} lỗi:\n` + errors.map((e) => '  ✗ ' + e).join('\n'));
  process.exit(1);
}
console.log('\nTất cả selector data-tour có trên màn hình; mọi tour và hành trình chạy hết.');
