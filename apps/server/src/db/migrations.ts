// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC, tiền số nguyên đồng.
// Mô hình: thực đơn + nguyên liệu + định mức (menu_*, ingredients, dish_norms) — tiệc (events, event_menu)
// — thu tiền (event_payments) — phân công (resources, event_assignments) — thực hiện (event_steps, event_incidents)
// — chi phí, quyết toán (event_costs) — đối soát cuối ngày (cash_closes). Xem docs/02-dac-ta.md.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','sales','kitchen','crew','accountant')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Nhật ký thao tác: người, thời điểm, lý do (sửa, hủy, giảm giá) nằm trong meta_json.reason.
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id, created_at);
`,
  },
  {
    // Thực đơn: nhóm món, món (giá cho một phần trên một mâm), nguyên liệu và định mức cho một phần.
    name: '0002_menu',
    sql: `
CREATE TABLE menu_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE menu_items (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES menu_categories(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_menu_items_cat ON menu_items(category_id, sort);

CREATE TABLE ingredients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  unit_cost INTEGER NOT NULL DEFAULT 0,
  waste_pct INTEGER NOT NULL DEFAULT 0,
  supplier TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Định mức: lượng nguyên liệu cho MỘT phần món trên MỘT mâm (số thực, đơn vị của nguyên liệu).
CREATE TABLE dish_norms (
  dish_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
  qty REAL NOT NULL,
  PRIMARY KEY (dish_id, ingredient_id)
);
`,
  },
  {
    // Bếp, đội phục vụ, xe (nguồn lực phân công) và khách hàng.
    name: '0003_resources_customers',
    sql: `
CREATE TABLE resources (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('kitchen','crew','vehicle')),
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 0,
  cost_per_event INTEGER NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_customers_phone ON customers(phone);
`,
  },
  {
    // Tiệc và mọi chứng từ gắn với tiệc. client_key chống gửi trùng khi mất mạng rồi gửi lại (BR-18).
    name: '0004_events',
    sql: `
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  client_key TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  occasion TEXT NOT NULL DEFAULT '',
  venue TEXT NOT NULL DEFAULT '',
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  guests INTEGER NOT NULL DEFAULT 0,
  tables INTEGER NOT NULL,
  reserve_tables INTEGER NOT NULL DEFAULT 0,
  final_tables INTEGER,
  price_per_table INTEGER NOT NULL DEFAULT 0,
  service_fee INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  discount_reason TEXT NOT NULL DEFAULT '',
  reduce_tolerance_pct INTEGER NOT NULL DEFAULT 0,
  dietary_note TEXT NOT NULL DEFAULT '',
  equipment_note TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'quote' CHECK (status IN ('quote','contract','confirmed','done','settled','cancelled')),
  lock_deadline INTEGER NOT NULL,
  contract_at INTEGER, contract_by TEXT,
  confirmed_at INTEGER, confirmed_by TEXT,
  accepted_at INTEGER, accepted_by TEXT, accept_note TEXT NOT NULL DEFAULT '',
  settled_at INTEGER, settled_by TEXT,
  cancelled_at INTEGER, cancelled_by TEXT, cancel_reason TEXT NOT NULL DEFAULT '',
  cancel_fee INTEGER NOT NULL DEFAULT 0,          -- hủy tiệc: số tiền khách chịu (giữ cọc), BR-10
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_events_start ON events(start_at);
CREATE INDEX idx_events_status ON events(status, start_at);

-- Thực đơn tiệc: chụp tên + giá món lúc báo giá (đổi giá món sau này không đổi báo giá cũ).
CREATE TABLE event_menu (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  unit_price INTEGER NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_event_menu ON event_menu(event_id, sort);

CREATE TABLE event_payments (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  client_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('deposit','payment','refund')),
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_event_payments ON event_payments(event_id);
CREATE INDEX idx_event_payments_time ON event_payments(created_at);

CREATE TABLE event_assignments (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES resources(id),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (event_id, resource_id)
);
CREATE INDEX idx_assign_resource ON event_assignments(resource_id);

CREATE TABLE event_steps (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  step TEXT NOT NULL,
  done_by TEXT,
  done_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (event_id, step)
);

CREATE TABLE event_incidents (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  client_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('extra_tables','loss','broken','missing')),
  qty INTEGER NOT NULL DEFAULT 0,
  charge INTEGER NOT NULL DEFAULT 0,
  cost INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_event_incidents ON event_incidents(event_id);

CREATE TABLE event_costs (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  client_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('ingredient','labor','transport','equipment','other')),
  description TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_event_costs ON event_costs(event_id);

-- Đối soát cuối ngày: tiền mặt đếm được so với sổ (BR-21).
CREATE TABLE cash_closes (
  id TEXT PRIMARY KEY,
  client_key TEXT NOT NULL UNIQUE,
  day TEXT NOT NULL,
  expected_cash INTEGER NOT NULL,
  counted_cash INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cash_closes_day ON cash_closes(day);
`,
  },
];
