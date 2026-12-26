// SPDX-License-Identifier: GPL-3.0-or-later
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import {
  AcceptInput,
  AssignInput,
  CancelInput,
  CategoryInput,
  ChangePasswordInput,
  CloseDayInput,
  ConfirmInput,
  ContractInput,
  CostInput,
  DiscountInput,
  DishInput,
  EstimateCostsInput,
  EventCreateInput,
  EventListQuery,
  EventUpdateInput,
  IncidentInput,
  IngredientInput,
  LoginInput,
  PaymentInput,
  ResourceInput,
  SettleInput,
  SetupInput,
  ShopInput,
  StepInput,
  UserInput,
  EVENT_STATUS_LABELS,
  permissionsOf,
  type MeDto,
} from '@ca/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { forbidden, unauthorized } from '../core/errors.ts';
import * as auth from '../app/auth.ts';
import { resetTopPassword, topAccounts } from '../app/recovery.ts';
import * as users from '../app/users.ts';
import * as shop from '../app/shop.ts';
import * as menu from '../app/menu.ts';
import * as resources from '../app/resources.ts';
import * as events from '../app/events.ts';
import * as purchase from '../app/purchase.ts';
import * as reports from '../app/reports.ts';
import * as ordersExcel from '../app/ordersExcel.ts';
import { checkForUpdate } from '../app/updateCheck.ts';
import { EXIT_INSTALL_UPDATE, prepareInstall, startUpdate, updateState } from '../app/selfUpdate.ts';
import { sheetsToXlsx, type Sheet } from '../app/io.ts';
import { requirePerm } from '../app/perm.ts';
import { reqLang, SESSION_COOKIE } from './app.ts';
import { backupOptions, createBackup } from '../core/backup.ts';

const actorOf = (req: FastifyRequest): Actor => {
  if (!req.actor) throw unauthorized();
  return req.actor;
};
const Id = z.object({ id: z.string().min(1).max(64) });

export async function registerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Đóng máy chủ sau khi trả lời xong; launcher đọc mã thoát để biết việc tiếp theo. */
  const exitSoon = (code: number) => {
    if (ctx.opts.exit) return ctx.opts.exit(code);
    setTimeout(() => {
      app.close().finally(() => {
        ctx.db.close();
        process.exit(code);
      });
    }, 100);
  };
  /** Máy khác trong mạng LAN không được đóng phần mềm và mở bộ cài trên máy này. */
  const onThisPc = (req: FastifyRequest) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip);
  const ownerHere = (req: FastifyRequest) => {
    if (actorOf(req).role !== 'owner') throw forbidden();
    if (!onThisPc(req)) throw forbidden('Chỉ cập nhật được trên chính máy cài phần mềm');
  };
  const P = '/api/v1';

  // ---------- hệ thống / xác thực
  app.get(`${P}/health`, async () => ({ ok: true, version: ctx.opts.version }));

  // ---------- launcher bản Windows (xác thực bằng token trong file cục bộ, xem app.ts)
  app.post(`${P}/launcher/backup`, async () => {
    if (!auth.isSetupDone(ctx)) return { ok: false };
    return { ok: true, file: path.basename(createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thu-cong')) };
  });
  // Đặt lại mật khẩu khi chủ quên (biểu tượng cạnh đồng hồ). Danh sách dạng văn bản: mỗi dòng tên đăng nhập<TAB>họ tên.
  app.get(`${P}/launcher/accounts`, async (_req, reply) => {
    const list = auth.isSetupDone(ctx) ? topAccounts(ctx) : [];
    return reply.type('text/plain; charset=utf-8').send(list.map((a) => `${a.username}\t${a.fullName.replace(/\s+/g, ' ')}\n`).join(''));
  });
  app.post(`${P}/launcher/reset-password`, async (req) => {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown };
    resetTopPassword(ctx, String(b.username ?? ''), String(b.password ?? ''), 'launcher');
    return { ok: true };
  });
  app.post(`${P}/launcher/shutdown`, async (_req, reply) => {
    if (auth.isSetupDone(ctx)) {
      try {
        createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thoat');
      } catch (e) {
        app.log.error(e);
      }
    }
    reply.send({ ok: true });
    exitSoon(0);
    return reply;
  });
  // Có bản phát hành mới hơn không (chỉ báo, không tự tải).
  // Cập nhật ngay (bản cài Windows): tải, sao lưu, rồi thoát để launcher mở bộ cài
  app.post(`${P}/system/update/start`, async (req) => {
    ownerHere(req);
    return startUpdate(ctx);
  });
  app.get(`${P}/system/update/status`, async (req) => {
    ownerHere(req);
    return updateState(ctx);
  });
  app.post(`${P}/system/update/install`, async (req, reply) => {
    ownerHere(req);
    const r = await prepareInstall(ctx, actorOf(req));
    reply.send({ ok: true, ...r });
    exitSoon(EXIT_INSTALL_UPDATE);
    return reply;
  });
  app.get(`${P}/system/update-check`, async (req) => {
    actorOf(req);
    const u = await checkForUpdate(ctx);
    return onThisPc(req) ? u : { ...u, canInstall: false };
  });
  // Mở trang hiện tại trong trình duyệt mặc định (chỉ bản chạy trên máy, chỉ từ chính máy đó).
  app.post(`${P}/system/open-browser`, async (req) => {
    if (ctx.isServer) throw forbidden('Chức năng này chỉ dùng khi chạy trên một máy');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)) throw forbidden('Chỉ mở được trình duyệt trên chính máy chạy HOLO Catering');
    const b = z.object({ path: z.string().max(500).regex(/^\/[\w\-/?=&.%]*$/) }).parse(req.body);
    const url = `http://${req.headers.host ?? '127.0.0.1'}${b.path}`;
    if (process.env.CA_NO_OPEN !== '1') {
      if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return { ok: true, url };
  });

  app.get(`${P}/setup/status`, async () => ({
    setup: auth.isSetupDone(ctx),
    mode: ctx.isServer ? 'server' : 'desktop',
    needsToken: !!ctx.opts.server?.setupToken,
    version: ctx.opts.version,
  }));
  app.post(`${P}/setup`, async (req) => {
    auth.setup(ctx, SetupInput.parse(req.body));
    return { ok: true };
  });
  app.post(`${P}/auth/login`, async (req, reply) => {
    const r = auth.login(ctx, LoginInput.parse(req.body), req.ip, String(req.headers['user-agent'] ?? ''));
    reply.setCookie(SESSION_COOKIE, r.token, { path: '/', httpOnly: true, sameSite: 'lax', secure: !!ctx.opts.server?.secureCookie, maxAge: 30 * 24 * 3600 });
    return r.me;
  });
  app.post(`${P}/auth/logout`, async (req, reply) => {
    auth.logout(ctx, actorOf(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
  app.get(`${P}/auth/me`, async (req) => {
    const a = actorOf(req);
    const me: MeDto = { id: a.userId, username: a.username, fullName: a.fullName, role: a.role, permissions: permissionsOf(a.role), csrfToken: req.csrf ?? '' };
    return me;
  });
  app.post(`${P}/auth/password`, async (req) => {
    auth.changePassword(ctx, actorOf(req), ChangePasswordInput.parse(req.body));
    return { ok: true };
  });

  // ---------- thông tin cơ sở
  app.get(`${P}/shop`, async (req) => {
    actorOf(req);
    return shop.getShop(ctx);
  });
  app.put(`${P}/shop`, async (req) => shop.saveShop(ctx, actorOf(req), ShopInput.parse(req.body)));

  // ---------- tài khoản
  app.get(`${P}/users`, async (req) => users.listUsers(ctx, actorOf(req)));
  app.post(`${P}/users`, async (req) => users.saveUser(ctx, actorOf(req), null, UserInput.parse(req.body)));
  app.put(`${P}/users/:id`, async (req) => users.saveUser(ctx, actorOf(req), Id.parse(req.params).id, UserInput.parse(req.body)));

  // ---------- thực đơn, nguyên liệu, định mức (đọc: ai đăng nhập cũng xem được để lập báo giá / kế hoạch)
  app.get(`${P}/menu/categories`, async (req) => {
    actorOf(req);
    return menu.listCategories(ctx);
  });
  app.post(`${P}/menu/categories`, async (req) => menu.saveCategory(ctx, actorOf(req), null, CategoryInput.parse(req.body)));
  app.put(`${P}/menu/categories/:id`, async (req) => menu.saveCategory(ctx, actorOf(req), Id.parse(req.params).id, CategoryInput.parse(req.body)));
  app.get(`${P}/menu/dishes`, async (req) => {
    actorOf(req);
    return menu.listDishes(ctx);
  });
  app.post(`${P}/menu/dishes`, async (req) => menu.saveDish(ctx, actorOf(req), null, DishInput.parse(req.body)));
  app.put(`${P}/menu/dishes/:id`, async (req) => menu.saveDish(ctx, actorOf(req), Id.parse(req.params).id, DishInput.parse(req.body)));
  app.get(`${P}/ingredients`, async (req) => {
    actorOf(req);
    return menu.listIngredients(ctx);
  });
  app.post(`${P}/ingredients`, async (req) => menu.saveIngredient(ctx, actorOf(req), null, IngredientInput.parse(req.body)));
  app.put(`${P}/ingredients/:id`, async (req) => menu.saveIngredient(ctx, actorOf(req), Id.parse(req.params).id, IngredientInput.parse(req.body)));

  // ---------- bếp, đội phục vụ, xe
  app.get(`${P}/resources`, async (req) => {
    actorOf(req);
    return resources.listResources(ctx);
  });
  app.post(`${P}/resources`, async (req) => resources.saveResource(ctx, actorOf(req), null, ResourceInput.parse(req.body)));
  app.put(`${P}/resources/:id`, async (req) => resources.saveResource(ctx, actorOf(req), Id.parse(req.params).id, ResourceInput.parse(req.body)));

  // ---------- xuất Excel
  const tz = () => shop.getShop(ctx).timezone || undefined;
  const sendXlsx = async (req: FastifyRequest, reply: FastifyReply, sheets: Sheet[], name: string) => {
    const buf = await sheetsToXlsx(sheets, reqLang(req), tz());
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename="${name}.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}.xlsx`);
    return reply.send(buf);
  };

  // ---------- tiệc
  app.get(`${P}/events`, async (req, reply) => {
    requirePerm(actorOf(req), 'event.view');
    const q = EventListQuery.parse(req.query);
    const list = events.listEvents(ctx, q);
    if (!q.format) return list;
    return sendXlsx(req, reply, [
      {
        title: 'Danh sách tiệc',
        columns: [
          { key: 'code', header: 'Mã tiệc' },
          { key: 'title', header: 'Tên tiệc' },
          { key: 'customerName', header: 'Khách hàng' },
          { key: 'customerPhone', header: 'Điện thoại' },
          { key: 'venue', header: 'Địa điểm' },
          { key: 'startAt', header: 'Giờ bắt đầu', type: 'datetime' },
          { key: 'tables', header: 'Số mâm hợp đồng', type: 'int' },
          { key: 'finalTables', header: 'Số mâm chốt', type: 'int' },
          { key: 'statusLabel', header: 'Trạng thái' },
          { key: 'total', header: 'Tổng tiền', type: 'money' },
          { key: 'paid', header: 'Đã thu', type: 'money' },
          { key: 'balance', header: 'Còn lại', type: 'money' },
        ],
        rows: list.map((e) => ({ ...e, statusLabel: EVENT_STATUS_LABELS[e.status] })),
      },
    ], 'danh-sach-tiec');
  });
  app.post(`${P}/events`, async (req) => events.createEvent(ctx, actorOf(req), EventCreateInput.parse(req.body)));
  app.get(`${P}/events/:id`, async (req) => {
    requirePerm(actorOf(req), 'event.view');
    return events.getEvent(ctx, Id.parse(req.params).id);
  });
  app.put(`${P}/events/:id`, async (req) => events.updateEvent(ctx, actorOf(req), Id.parse(req.params).id, EventUpdateInput.parse(req.body)));
  app.post(`${P}/events/:id/discount`, async (req) => events.setDiscount(ctx, actorOf(req), Id.parse(req.params).id, DiscountInput.parse(req.body)));
  app.post(`${P}/events/:id/contract`, async (req) => events.signContract(ctx, actorOf(req), Id.parse(req.params).id, ContractInput.parse(req.body)));
  app.post(`${P}/events/:id/confirm`, async (req) => events.confirmTables(ctx, actorOf(req), Id.parse(req.params).id, ConfirmInput.parse(req.body)));
  app.post(`${P}/events/:id/cancel`, async (req) => events.cancelEvent(ctx, actorOf(req), Id.parse(req.params).id, CancelInput.parse(req.body)));
  app.post(`${P}/events/:id/payments`, async (req) => events.addPayment(ctx, actorOf(req), Id.parse(req.params).id, PaymentInput.parse(req.body)));
  app.post(`${P}/events/:id/assignments`, async (req) => events.assign(ctx, actorOf(req), Id.parse(req.params).id, AssignInput.parse(req.body)));
  app.delete(`${P}/events/:id/assignments/:aid`, async (req) => {
    const p = z.object({ id: z.string().min(1).max(64), aid: z.string().min(1).max(64) }).parse(req.params);
    return events.unassign(ctx, actorOf(req), p.id, p.aid);
  });
  app.post(`${P}/events/:id/steps`, async (req) => events.setStep(ctx, actorOf(req), Id.parse(req.params).id, StepInput.parse(req.body)));
  app.post(`${P}/events/:id/incidents`, async (req) => events.addIncident(ctx, actorOf(req), Id.parse(req.params).id, IncidentInput.parse(req.body)));
  app.post(`${P}/events/:id/accept`, async (req) => events.accept(ctx, actorOf(req), Id.parse(req.params).id, AcceptInput.parse(req.body)));
  app.post(`${P}/events/:id/costs`, async (req) => events.addCost(ctx, actorOf(req), Id.parse(req.params).id, CostInput.parse(req.body)));
  app.post(`${P}/events/:id/costs/estimate`, async (req) => events.estimateCosts(ctx, actorOf(req), Id.parse(req.params).id, EstimateCostsInput.parse(req.body).clientKey));
  app.post(`${P}/events/:id/settle`, async (req) => events.settle(ctx, actorOf(req), Id.parse(req.params).id, SettleInput.parse(req.body)));
  app.get(`${P}/events/:id/purchase`, async (req) => {
    requirePerm(actorOf(req), 'event.view');
    return purchase.purchasePlanRange(ctx, 0, 0, Id.parse(req.params).id);
  });

  // ---------- lịch tiệc, kế hoạch mua nguyên liệu
  const Range = z.object({ from: z.coerce.number().int().min(0), to: z.coerce.number().int().min(0), format: z.enum(['xlsx']).optional() });
  app.get(`${P}/calendar`, async (req) => {
    const q = Range.parse(req.query);
    return reports.calendar(ctx, actorOf(req), q.from, q.to);
  });
  app.get(`${P}/purchase`, async (req, reply) => {
    requirePerm(actorOf(req), 'purchase.view');
    const q = Range.parse(req.query);
    const plan = purchase.purchasePlanRange(ctx, q.from, q.to);
    if (!q.format) return plan;
    return sendXlsx(req, reply, [
      {
        title: 'Kế hoạch mua nguyên liệu',
        columns: [
          { key: 'name', header: 'Nguyên liệu' },
          { key: 'unit', header: 'Đơn vị' },
          { key: 'qty', header: 'Số lượng', type: 'num' },
          { key: 'unitCost', header: 'Đơn giá', type: 'money' },
          { key: 'amount', header: 'Thành tiền', type: 'money' },
          { key: 'supplier', header: 'Nhà cung cấp' },
          { key: 'events', header: 'Tiệc' },
        ],
        rows: plan.lines.map((l) => ({ ...l, events: l.events.join(', ') })),
      },
    ], 'ke-hoach-mua');
  });

  // ---------- báo cáo
  app.get(`${P}/dashboard`, async (req) => reports.dashboard(ctx, actorOf(req)));
  app.get(`${P}/reports/profit`, async (req, reply) => {
    requirePerm(actorOf(req), 'report.view');
    const q = Range.parse(req.query);
    const rows = reports.profitRows(ctx, q.from, q.to);
    if (!q.format) return rows;
    return sendXlsx(req, reply, [
      {
        title: 'Lãi từng tiệc',
        columns: [
          { key: 'code', header: 'Mã tiệc' },
          { key: 'title', header: 'Tên tiệc' },
          { key: 'customerName', header: 'Khách hàng' },
          { key: 'startAt', header: 'Giờ bắt đầu', type: 'datetime' },
          { key: 'tables', header: 'Số mâm', type: 'int' },
          { key: 'revenue', header: 'Doanh thu', type: 'money' },
          { key: 'ingredient', header: 'Nguyên liệu', type: 'money' },
          { key: 'labor', header: 'Nhân công', type: 'money' },
          { key: 'transport', header: 'Vận chuyển', type: 'money' },
          { key: 'other', header: 'Chi phí khác', type: 'money' },
          { key: 'incidentCosts', header: 'Hao hụt, hỏng thiếu', type: 'money' },
          { key: 'profit', header: 'Lãi', type: 'money' },
          { key: 'marginPct', header: 'Tỷ suất (%)', type: 'num' },
        ],
        rows,
      },
    ], 'lai-tung-tiec');
  });
  app.get(`${P}/reports/debts`, async (req, reply) => {
    requirePerm(actorOf(req), 'report.view');
    const rows = reports.debtRows(ctx);
    if (!(req.query as { format?: string }).format) return rows;
    return sendXlsx(req, reply, [
      {
        title: 'Công nợ',
        columns: [
          { key: 'code', header: 'Mã tiệc' },
          { key: 'title', header: 'Tên tiệc' },
          { key: 'customerName', header: 'Khách hàng' },
          { key: 'customerPhone', header: 'Điện thoại' },
          { key: 'startAt', header: 'Giờ bắt đầu', type: 'datetime' },
          { key: 'total', header: 'Tổng tiền', type: 'money' },
          { key: 'paid', header: 'Đã thu', type: 'money' },
          { key: 'balance', header: 'Còn lại', type: 'money' },
        ],
        rows,
      },
    ], 'cong-no');
  });
  app.get(`${P}/reports/close`, async (req) => {
    requirePerm(actorOf(req), 'report.view');
    const q = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.query);
    return reports.closeDay(ctx, q.day);
  });
  app.post(`${P}/reports/close`, async (req) => reports.saveClose(ctx, actorOf(req), CloseDayInput.parse(req.body)));

  // ---------- sao lưu: Excel đơn hàng hằng ngày (cùng quyền cài đặt)
  app.get(`${P}/admin/orders-excel`, async (req) => ordersExcel.listOrdersExcel(ctx, actorOf(req)));
  app.put(`${P}/admin/orders-excel`, async (req) => {
    const a = actorOf(req);
    ordersExcel.setOrdersExcelEnabled(ctx, a, z.object({ enabled: z.boolean() }).parse(req.body).enabled);
    return ordersExcel.listOrdersExcel(ctx, a);
  });
  app.get(`${P}/admin/orders-excel/:name/download`, async (req, reply) => {
    const name = z.object({ name: z.string().max(100) }).parse(req.params).name;
    const buf = ordersExcel.readOrdersExcel(ctx, actorOf(req), name);
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
      .header('Cache-Control', 'no-store');
    return buf;
  });

  // ---------- cập nhật tức thời cho các màn hình đang mở (danh sách tiệc, lịch, chi tiết tiệc)
  // ---------- cập nhật tức thời cho các màn hình đang mở (danh sách tiệc, lịch tiệc, chi tiết tiệc)
  const streams = new Set<() => void>();
  app.addHook('onClose', async () => {
    for (const end of [...streams]) end();
  });
  app.get(`${P}/stream`, async (req, reply) => {
    actorOf(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('event: hello\ndata: {}\n\n');
    const onChange = (kind: string) => res.write(`event: change\ndata: ${JSON.stringify({ kind })}\n\n`);
    ctx.events.on('change', onChange);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    const stop = () => {
      clearInterval(ping);
      ctx.events.off('change', onChange);
      streams.delete(end);
    };
    const end = () => {
      stop();
      res.end();
    };
    streams.add(end);
    req.raw.on('close', stop);
  });
}
