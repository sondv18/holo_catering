// SPDX-License-Identifier: GPL-3.0-or-later
// Nạp DỮ LIỆU MẪU (giả) vào một HOLO Catering đang chạy, để chạy thử và quay video giới thiệu.
// GHI DỮ LIỆU: chỉ chạy trên máy thử, KHÔNG chạy trên dữ liệu thật. Tên người, địa chỉ, số điện thoại đều là giả.
//
//   CA_DEMO_PASS=<mật khẩu tối thiểu 8 ký tự> [CA_DEMO_URL=http://127.0.0.1:48380] [CA_DEMO_USER=chu] node scripts/seed-demo.mjs
//
// - Chưa có tài khoản chủ: tạo tài khoản chủ CA_DEMO_USER với mật khẩu CA_DEMO_PASS. Đã có: đăng nhập bằng hai biến đó.
// - Tạo tài khoản nhân viên mẫu (quanly, kinhdoanh, bep, doiphucvu, ketoan) cùng mật khẩu CA_DEMO_PASS
//   (hoặc CA_DEMO_STAFF_PASS nếu đặt). Mật khẩu không bao giờ được in ra.
// - Tạo thực đơn, nguyên liệu, định mức, bếp / đội / xe và 9 tiệc ở đủ các trạng thái (có một cặp trùng lịch).
import crypto from 'node:crypto';

const B = (process.env.CA_DEMO_URL ?? 'http://127.0.0.1:48380').replace(/\/$/, '') + '/api/v1';
const USER = process.env.CA_DEMO_USER ?? 'chu';
const PASS = process.env.CA_DEMO_PASS ?? '';
const STAFF_PASS = process.env.CA_DEMO_STAFF_PASS || PASS;
if (PASS.length < 8) {
  console.error('Cần biến môi trường CA_DEMO_PASS (mật khẩu tài khoản chủ, tối thiểu 8 ký tự).');
  process.exit(2);
}

let cookie = '';
let csrf = '';
async function call(method, path, body) {
  const r = await fetch(B + path, {
    method,
    headers: { 'content-type': 'application/json', cookie, ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const key = () => crypto.randomUUID();

// ---- đăng nhập / tạo chủ
const st = await call('GET', '/setup/status');
if (!st.setup) {
  if (st.needsToken && !process.env.CA_SETUP_TOKEN) throw new Error('Máy chủ cần CA_SETUP_TOKEN để tạo tài khoản chủ');
  await call('POST', '/setup', { fullName: 'Chủ cơ sở (mẫu)', username: USER, password: PASS, setupToken: process.env.CA_SETUP_TOKEN });
  console.log(`Đã tạo tài khoản chủ ${USER}`);
}
const me = await call('POST', '/auth/login', { username: USER, password: PASS });
csrf = me.csrfToken;

const existing = await call('GET', '/events?status=all');
if (existing.length && !process.argv.includes('--force')) {
  console.log(`Đã có ${existing.length} tiệc: bỏ qua (thêm --force để nạp thêm).`);
  process.exit(0);
}

// ---- cài đặt
const shop = await call('GET', '/shop');
const rules = { guestsPerTable: 10, depositPct: 30, lockDays: 2, reduceTolerancePct: 10, bufferMinutes: 120, maxTablesPerDay: 80 };
await call('PUT', '/shop', {
  ...shop,
  name: 'Bếp Tiệc Mẫu',
  address: 'Số 1 đường Mẫu, phường Mẫu',
  phone: '0900 000 000',
  bankBin: '970436',
  bankAccountNo: '0000000001',
  bankAccountName: 'BEP TIEC MAU',
  quoteTerms: 'Báo giá có hiệu lực 15 ngày. Đặt cọc tối thiểu 30% khi ký hợp đồng. Chốt số lượng mâm trước 2 ngày; giảm quá 10% vẫn tính theo mức tối thiểu. Mâm phát sinh tính theo giá mâm.',
  ...rules,
  depositPct: 0, // nạp tiệc đã qua (không nhận cọc sau giờ tiệc); đặt lại 30% ở cuối
});

// ---- nhân viên
const users = await call('GET', '/users');
for (const [username, fullName, role] of [
  ['quanly', 'Quản lý Mẫu', 'manager'],
  ['kinhdoanh', 'Kinh doanh Mẫu', 'sales'],
  ['bep', 'Bếp trưởng Mẫu', 'kitchen'],
  ['doiphucvu', 'Đội trưởng Mẫu', 'crew'],
  ['ketoan', 'Kế toán Mẫu', 'accountant'],
]) {
  if (!users.some((u) => u.username === username)) await call('POST', '/users', { username, fullName, role, password: STAFF_PASS, active: true });
}

// ---- nguyên liệu
const ING = {};
for (const [name, unit, unitCost, wastePct, supplier] of [
  ['Gà ta', 'kg', 150000, 10, 'Chợ đầu mối'],
  ['Thịt lợn ba chỉ', 'kg', 140000, 5, 'Chợ đầu mối'],
  ['Thịt bò', 'kg', 280000, 8, 'Chợ đầu mối'],
  ['Tôm sú', 'kg', 320000, 12, 'Đại lý hải sản'],
  ['Mực ống', 'kg', 250000, 15, 'Đại lý hải sản'],
  ['Gạo nếp', 'kg', 30000, 0, 'Đại lý gạo'],
  ['Gấc', 'quả', 25000, 0, 'Chợ đầu mối'],
  ['Rau củ các loại', 'kg', 25000, 15, 'Chợ đầu mối'],
  ['Nấm hương', 'kg', 300000, 0, 'Đại lý khô'],
  ['Bánh phở', 'kg', 20000, 0, 'Chợ đầu mối'],
  ['Trái cây tráng miệng', 'kg', 45000, 10, 'Chợ đầu mối'],
]) {
  const r = await call('POST', '/ingredients', { name, unit, unitCost, wastePct, supplier });
  ING[name] = r.id;
}

// ---- nhóm món, món, định mức (giá một phần trên mâm)
const CAT = {};
for (const [i, name] of ['Khai vị', 'Món chính', 'Món canh, xôi', 'Tráng miệng'].entries()) CAT[name] = (await call('POST', '/menu/categories', { name, sort: i })).id;
const DISH = {};
for (const [cat, name, unit, price, norms] of [
  ['Khai vị', 'Nộm tôm thịt', 'đĩa', 120000, [['Tôm sú', 0.15], ['Thịt lợn ba chỉ', 0.1], ['Rau củ các loại', 0.3]]],
  ['Khai vị', 'Mực chiên giòn', 'đĩa', 150000, [['Mực ống', 0.35]]],
  ['Món chính', 'Gà luộc lá chanh', 'đĩa', 250000, [['Gà ta', 1]]],
  ['Món chính', 'Bò xào nấm', 'đĩa', 220000, [['Thịt bò', 0.4], ['Nấm hương', 0.03], ['Rau củ các loại', 0.2]]],
  ['Món chính', 'Tôm hấp nước dừa', 'đĩa', 260000, [['Tôm sú', 0.5]]],
  ['Món chính', 'Thịt lợn quay', 'đĩa', 180000, [['Thịt lợn ba chỉ', 0.7]]],
  ['Món canh, xôi', 'Xôi gấc', 'đĩa', 60000, [['Gạo nếp', 0.5], ['Gấc', 0.5]]],
  ['Món canh, xôi', 'Canh măng', 'bát', 80000, [['Thịt lợn ba chỉ', 0.2], ['Rau củ các loại', 0.4]]],
  ['Món canh, xôi', 'Phở xào thập cẩm', 'đĩa', 90000, [['Bánh phở', 0.6], ['Thịt bò', 0.1], ['Rau củ các loại', 0.2]]],
  ['Tráng miệng', 'Trái cây theo mùa', 'đĩa', 70000, [['Trái cây tráng miệng', 0.8]]],
]) {
  DISH[name] = (await call('POST', '/menu/dishes', { categoryId: CAT[cat], name, unit, price, norms: norms.map(([n, qty]) => ({ ingredientId: ING[n], qty })) })).id;
}

// ---- bếp, đội, xe
const RES = {};
for (const [kind, name, capacity, costPerEvent] of [
  ['kitchen', 'Bếp chính', 60, 1500000],
  ['kitchen', 'Bếp lưu động 2', 30, 1000000],
  ['crew', 'Đội phục vụ A', 12, 3000000],
  ['crew', 'Đội phục vụ B', 8, 2000000],
  ['vehicle', 'Xe tải 1,5 tấn', 40, 800000],
  ['vehicle', 'Xe bán tải', 15, 500000],
]) RES[name] = (await call('POST', '/resources', { kind, name, capacity, costPerEvent, phone: '', note: '' })).id;

// ---- tiệc
const DAY = 86_400_000;
const at = (days, h, m = 0) => {
  const d = new Date(Date.now() + days * DAY);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
const MENU_CUOI = ['Nộm tôm thịt', 'Mực chiên giòn', 'Gà luộc lá chanh', 'Bò xào nấm', 'Tôm hấp nước dừa', 'Xôi gấc', 'Canh măng', 'Trái cây theo mùa'];
const MENU_GIO = ['Nộm tôm thịt', 'Gà luộc lá chanh', 'Thịt lợn quay', 'Xôi gấc', 'Canh măng', 'Trái cây theo mùa'];
const MENU_CTY = ['Mực chiên giòn', 'Bò xào nấm', 'Tôm hấp nước dừa', 'Phở xào thập cẩm', 'Trái cây theo mùa'];
async function newEvent(o) {
  return call('POST', '/events', {
    clientKey: key(),
    customerPhone: '0900000' + String(Math.floor(Math.random() * 900) + 100),
    reserveTables: 1,
    serviceFee: 0,
    ...o,
    endAt: o.startAt + (o.hours ?? 4) * 3_600_000,
    guests: o.tables * 10,
    menu: o.menu.map((n) => ({ dishId: DISH[n], qty: 1 })),
  });
}
const pay = (id, kind, method, amount) => call('POST', `/events/${id}/payments`, { clientKey: key(), kind, method, amount });
const assign = (id, name, extra = {}) => call('POST', `/events/${id}/assignments`, { resourceId: RES[name], ...extra });
const steps = async (id, list) => {
  for (const step of list) await call('POST', `/events/${id}/steps`, { step, done: true });
};
const ALL_STEPS = ['prep', 'cook', 'check', 'deliver', 'serve', 'collect'];

// 1) Đã quyết toán: cỗ cưới 10 ngày trước, có mâm phát sinh, thu đủ
{
  const e = await newEvent({ customerName: 'Gia đình anh Minh (mẫu)', title: 'Cỗ cưới nhà anh Minh', occasion: 'Đám cưới', venue: 'Thôn Mẫu, xã Mẫu', startAt: at(-10, 10, 30), tables: 40, serviceFee: 2000000, menu: MENU_CUOI, equipmentNote: 'Bàn ghế, phông bạt, bát đĩa cho 40 mâm' });
  await call('POST', `/events/${e.id}/contract`, {});
  for (const r of ['Bếp chính', 'Đội phục vụ A', 'Xe tải 1,5 tấn']) await assign(e.id, r);
  await call('POST', `/events/${e.id}/confirm`, { finalTables: 42, reason: 'Nhập lại tiệc đã làm' });
  await steps(e.id, ALL_STEPS);
  await call('POST', `/events/${e.id}/incidents`, { clientKey: key(), kind: 'extra_tables', qty: 2, note: 'Khách thêm 2 mâm lúc tiệc' });
  await call('POST', `/events/${e.id}/incidents`, { clientKey: key(), kind: 'broken', qty: 6, charge: 120000, cost: 120000, note: 'Vỡ 6 bát' });
  await call('POST', `/events/${e.id}/accept`, { note: 'Khách hài lòng, món vừa miệng' });
  await call('POST', `/events/${e.id}/costs/estimate`, { clientKey: key() });
  const full = await call('GET', `/events/${e.id}`);
  await pay(e.id, 'payment', 'transfer', full.money.balance);
  await call('POST', `/events/${e.id}/settle`, { note: '' });
}
// 2) Đã nghiệm thu, còn nợ: giỗ 3 ngày trước
{
  const e = await newEvent({ customerName: 'Bà Lan (mẫu)', title: 'Giỗ cụ nhà bà Lan', occasion: 'Đám giỗ', venue: 'Xóm Mẫu, xã Mẫu', startAt: at(-3, 11), tables: 15, menu: MENU_GIO });
  await call('POST', `/events/${e.id}/contract`, {});
  for (const r of ['Bếp lưu động 2', 'Đội phục vụ B', 'Xe bán tải']) await assign(e.id, r);
  await call('POST', `/events/${e.id}/confirm`, { finalTables: 15, reason: 'Nhập lại tiệc đã làm' });
  await steps(e.id, ALL_STEPS);
  await call('POST', `/events/${e.id}/incidents`, { clientKey: key(), kind: 'loss', cost: 300000, note: 'Hỏng một mẻ xôi' });
  await call('POST', `/events/${e.id}/accept`, { note: '' });
  await call('POST', `/events/${e.id}/costs/estimate`, { clientKey: key() });
  const full = await call('GET', `/events/${e.id}`);
  await pay(e.id, 'payment', 'cash', Math.round(full.money.balance * 0.6 / 1000) * 1000);
}
// các tiệc sắp tới: cọc theo quy định 30%
await call('PUT', '/shop', { ...(await call('GET', '/shop')), depositPct: 30 });
const contract = async (e, method = 'transfer') => {
  await pay(e.id, 'deposit', method, e.money.depositRequired);
  return call('POST', `/events/${e.id}/contract`, {});
};
// 3) Đã chốt, mai làm tiệc, đã sơ chế
{
  const e = await newEvent({ customerName: 'Công ty Mẫu', title: 'Tiệc tất niên công ty Mẫu', occasion: 'Liên hoan công ty', venue: 'Hội trường Mẫu', startAt: at(1, 18), tables: 25, serviceFee: 1500000, menu: MENU_CTY, dietaryNote: '2 mâm chay' });
  await contract(e);
  for (const r of ['Bếp chính', 'Đội phục vụ A', 'Xe tải 1,5 tấn']) await assign(e.id, r);
  await call('POST', `/events/${e.id}/confirm`, { finalTables: 24, reason: 'Khách bớt 1 mâm' });
  await steps(e.id, ['prep']);
}
// 4) Hợp đồng, 2 ngày nữa (sắp hết hạn chốt), chưa phân công
{
  const e = await newEvent({ customerName: 'Anh Tuấn (mẫu)', title: 'Tân gia nhà anh Tuấn', occasion: 'Tân gia', venue: 'Khu đô thị Mẫu', startAt: at(2, 11), tables: 8, menu: MENU_GIO });
  await contract(e, 'cash');
}
// 5) + 6) Hai tiệc cùng ngày dùng chung Đội phục vụ B: một tiệc phân vượt có lý do (cảnh báo trùng lịch)
{
  const a = await newEvent({ customerName: 'Chị Hoa (mẫu)', title: 'Ăn hỏi nhà chị Hoa', occasion: 'Ăn hỏi', venue: 'Thôn Mẫu, xã Mẫu', startAt: at(6, 9), tables: 12, menu: MENU_CUOI });
  await contract(a);
  for (const r of ['Bếp lưu động 2', 'Đội phục vụ B', 'Xe bán tải']) await assign(a.id, r);
  const b = await newEvent({ customerName: 'Ông Bình (mẫu)', title: 'Mừng thọ ông Bình', occasion: 'Mừng thọ', venue: 'Xóm Mẫu, xã Mẫu', startAt: at(6, 11), tables: 20, menu: MENU_GIO });
  await contract(b);
  await assign(b.id, 'Bếp chính');
  await assign(b.id, 'Đội phục vụ B', { force: true, reason: 'Gọi thêm người, hai nơi gần nhau' });
}
// 7) Cỗ cưới lớn 9 ngày nữa, đã ký, đủ phân công
{
  const e = await newEvent({ customerName: 'Anh Dũng (mẫu)', title: 'Cỗ cưới nhà anh Dũng', occasion: 'Đám cưới', venue: 'Nhà văn hóa thôn Mẫu', startAt: at(9, 10, 30), tables: 50, serviceFee: 2500000, menu: MENU_CUOI, equipmentNote: 'Bàn ghế, phông bạt cho 50 mâm' });
  await contract(e);
  for (const r of ['Bếp chính', 'Đội phục vụ A', 'Xe tải 1,5 tấn']) await assign(e.id, r);
}
// 8) Báo giá, 14 ngày nữa (có giảm giá)
{
  const e = await newEvent({ customerName: 'Chị Mai (mẫu)', title: 'Thôi nôi bé nhà chị Mai', occasion: 'Thôi nôi, đầy tháng', venue: 'Phường Mẫu', startAt: at(14, 11), tables: 10, menu: MENU_GIO });
  await call('POST', `/events/${e.id}/discount`, { discount: 300000, reason: 'Khách quen' });
}
// 9) Đã hủy, giữ cọc
{
  const e = await newEvent({ customerName: 'Anh Hùng (mẫu)', title: 'Liên hoan họ Mẫu', occasion: 'Khác', venue: 'Nhà thờ họ Mẫu', startAt: at(5, 17), tables: 18, menu: MENU_GIO });
  await contract(e, 'cash');
  await call('POST', `/events/${e.id}/cancel`, { reason: 'Khách đổi kế hoạch', cancelFee: e.money.depositRequired });
}
console.log('Đã nạp dữ liệu mẫu: 10 món, 11 nguyên liệu, 6 bếp/đội/xe, 5 tài khoản nhân viên, 9 tiệc.');
