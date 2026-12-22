// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod), DTO trả về và hàm tính thuần cho nghiệp vụ nấu cỗ, tiệc:
// thực đơn + định mức nguyên liệu, tiệc (báo giá → hợp đồng → chốt số lượng → thực hiện → nghiệm thu → quyết toán),
// thanh toán cọc, phân bếp/đội/xe, mâm phát sinh, chi phí, báo cáo. Tiền là số nguyên đồng, thời gian mili-giây UTC.
// Mã quy tắc BR-xx: docs/02-dac-ta.md.
import { z } from 'zod';

const str = (max: number) => z.string().trim().max(max);
const money = z.coerce.number().int().min(0).max(10_000_000_000);
const ms = z.coerce.number().int().min(0).max(8_640_000_000_000);
const clientKey = str(80).min(8, 'Thiếu mã chống gửi trùng');

// ---------- cài đặt dịch vụ tiệc (gộp vào ShopInput, xem contracts.ts)
export const CateringSettingsInput = z.object({
  /** Số khách mỗi mâm, dùng gợi ý số mâm (BR-02). */
  guestsPerTable: z.coerce.number().int().min(1).max(50).default(10),
  /** Tỷ lệ cọc tối thiểu (%) để ký hợp đồng (BR-05); 0 = không bắt buộc. */
  depositPct: z.coerce.number().int().min(0).max(100).default(30),
  /** Hạn chốt số lượng: số ngày trước giờ tiệc (BR-06). */
  lockDays: z.coerce.number().int().min(0).max(60).default(2),
  /** Khách giảm mâm khi chốt quá tỷ lệ này (%) vẫn tính tiền theo mức tối thiểu (BR-07). */
  reduceTolerancePct: z.coerce.number().int().min(0).max(100).default(10),
  /** Khoảng đệm trước/sau tiệc (phút) để chuẩn bị, di chuyển, thu hồi khi xét trùng lịch (BR-11). */
  bufferMinutes: z.coerce.number().int().min(0).max(1440).default(120),
  /** Số mâm tối đa nhận trong một ngày; 0 = không giới hạn (BR-12). */
  maxTablesPerDay: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type CateringSettings = z.infer<typeof CateringSettingsInput>;

// ---------- thực đơn: nhóm món, món (giá cho một phần trên một mâm), định mức nguyên liệu
export const CategoryInput = z.object({ name: str(80).min(1, 'Nhập tên nhóm'), sort: z.coerce.number().int().default(0), active: z.boolean().default(true) });
export interface CategoryDto {
  id: string;
  name: string;
  sort: number;
  active: boolean;
}

/** Định mức nguyên liệu cho MỘT phần món trên MỘT mâm (BR-08). */
export const NormInput = z.object({ ingredientId: str(64).min(1), qty: z.coerce.number().min(0.0001).max(100_000) });
export const DishInput = z.object({
  categoryId: str(64).min(1, 'Chọn nhóm món'),
  name: str(120).min(1, 'Nhập tên món'),
  unit: str(20).default(''),
  price: money,
  note: str(300).default(''),
  sort: z.coerce.number().int().default(0),
  active: z.boolean().default(true),
  norms: z.array(NormInput).max(60).default([]),
});
export interface NormDto {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  qty: number;
  unitCost: number;
}
export interface DishDto {
  id: string;
  categoryId: string;
  name: string;
  unit: string;
  price: number;
  note: string;
  sort: number;
  active: boolean;
  norms: NormDto[];
  /** Giá vốn nguyên liệu dự tính cho một phần (theo định mức và giá nhập hiện tại). */
  normCost: number;
}

export const IngredientInput = z.object({
  name: str(120).min(1, 'Nhập tên nguyên liệu'),
  unit: str(20).min(1, 'Nhập đơn vị'),
  unitCost: money,
  wastePct: z.coerce.number().int().min(0).max(100).default(0),
  supplier: str(120).default(''),
  note: str(300).default(''),
  active: z.boolean().default(true),
});
export interface IngredientDto {
  id: string;
  name: string;
  unit: string;
  unitCost: number;
  wastePct: number;
  supplier: string;
  note: string;
  active: boolean;
}

// ---------- bếp, đội phục vụ, xe
export const RESOURCE_KINDS = ['kitchen', 'crew', 'vehicle'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
export const RESOURCE_KIND_LABELS: Record<ResourceKind, string> = { kitchen: 'Bếp', crew: 'Đội phục vụ', vehicle: 'Xe' };
export const ResourceInput = z.object({
  kind: z.enum(RESOURCE_KINDS),
  name: str(120).min(1, 'Nhập tên'),
  /** Bếp: số mâm nấu được; đội: số người; xe: số mâm chở được. */
  capacity: z.coerce.number().int().min(0).max(100_000).default(0),
  costPerEvent: money.default(0),
  phone: str(30).default(''),
  note: str(300).default(''),
  active: z.boolean().default(true),
});
export interface ResourceDto {
  id: string;
  kind: ResourceKind;
  name: string;
  capacity: number;
  costPerEvent: number;
  phone: string;
  note: string;
  active: boolean;
}

// ---------- tiệc
/** Gợi ý loại tiệc khi nhận tiệc (nhập tự do được, đây chỉ là danh sách chọn nhanh). */
export const EVENT_OCCASIONS = ['Đám cưới', 'Ăn hỏi', 'Mừng thọ', 'Đám giỗ', 'Thôi nôi, đầy tháng', 'Tân gia', 'Liên hoan công ty', 'Khác'] as const;

export const EVENT_STATUSES = ['quote', 'contract', 'confirmed', 'done', 'settled', 'cancelled'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  quote: 'Báo giá',
  contract: 'Hợp đồng',
  confirmed: 'Đã chốt số lượng',
  done: 'Đã nghiệm thu',
  settled: 'Đã quyết toán',
  cancelled: 'Đã hủy',
};
export const EVENT_STATUS_COLORS: Record<EventStatus, string> = {
  quote: 'slate',
  contract: 'blue',
  confirmed: 'violet',
  done: 'amber',
  settled: 'emerald',
  cancelled: 'red',
};

/** Các bước thực hiện tiệc theo thứ tự (BR-14). */
export const STEPS = ['prep', 'cook', 'check', 'deliver', 'serve', 'collect'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABELS: Record<Step, string> = {
  prep: 'Sơ chế',
  cook: 'Nấu',
  check: 'Kiểm tra món',
  deliver: 'Giao và bày mâm',
  serve: 'Phục vụ',
  collect: 'Thu hồi dụng cụ',
};

export const EventMenuLineInput = z.object({
  dishId: str(64).min(1),
  /** Số phần món này trên một mâm. */
  qty: z.coerce.number().int().min(1).max(50).default(1),
});

const eventBase = {
  customerName: str(120).min(1, 'Nhập tên khách'),
  customerPhone: str(30).default(''),
  title: str(160).min(1, 'Nhập tên tiệc'),
  occasion: str(60).default(''),
  venue: str(300).default(''),
  startAt: ms,
  endAt: ms,
  guests: z.coerce.number().int().min(0).max(100_000).default(0),
  tables: z.coerce.number().int().min(1, 'Số mâm tối thiểu là 1').max(10_000),
  reserveTables: z.coerce.number().int().min(0).max(1000).default(0),
  serviceFee: money.default(0),
  dietaryNote: str(500).default(''),
  equipmentNote: str(500).default(''),
  note: str(1000).default(''),
  menu: z.array(EventMenuLineInput).max(80).default([]),
};
export const EventCreateInput = z.object({ ...eventBase, clientKey });
/** Sửa tiệc: sau khi ký hợp đồng phải ghi lý do (BR-17). */
export const EventUpdateInput = z.object({ ...eventBase, reason: str(300).default('') });
export const DiscountInput = z.object({ discount: money, reason: str(300).default('') });
export const ContractInput = z.object({ note: str(300).default('') });
export const ConfirmInput = z.object({ finalTables: z.coerce.number().int().min(1, 'Số mâm tối thiểu là 1').max(10_000), reason: str(300).default('') });
/** Hủy tiệc: cancelFee = số tiền khách chịu (giữ cọc, phí hủy), BR-10. */
export const CancelInput = z.object({ reason: str(300).min(1, 'Nhập lý do hủy'), cancelFee: money.default(0) });
export const AcceptInput = z.object({ note: str(500).default('') });
export const StepInput = z.object({ step: z.enum(STEPS), done: z.boolean(), note: str(300).default('') });

export const PAYMENT_KINDS = ['deposit', 'payment', 'refund'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = { deposit: 'Đặt cọc', payment: 'Thanh toán', refund: 'Hoàn tiền' };
export const PAY_METHODS = ['cash', 'transfer', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };
export const PaymentInput = z.object({
  clientKey,
  kind: z.enum(PAYMENT_KINDS),
  method: z.enum(PAY_METHODS),
  amount: z.coerce.number().int().min(1, 'Số tiền phải lớn hơn 0').max(10_000_000_000),
  note: str(300).default(''),
});

export const INCIDENT_KINDS = ['extra_tables', 'loss', 'broken', 'missing'] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];
export const INCIDENT_KIND_LABELS: Record<IncidentKind, string> = {
  extra_tables: 'Mâm phát sinh',
  loss: 'Hao hụt',
  broken: 'Dụng cụ hỏng',
  missing: 'Dụng cụ thiếu',
};
export const IncidentInput = z.object({
  clientKey,
  kind: z.enum(INCIDENT_KINDS),
  qty: z.coerce.number().int().min(0).max(10_000).default(0),
  /** Thu thêm của khách (mâm phát sinh tự tính theo giá mâm, BR-15). */
  charge: money.default(0),
  /** Chi phí của mình (hao hụt, đền bù dụng cụ thuê). */
  cost: money.default(0),
  note: str(300).default(''),
});

export const COST_CATEGORIES = ['ingredient', 'labor', 'transport', 'equipment', 'other'] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  ingredient: 'Nguyên liệu',
  labor: 'Nhân công',
  transport: 'Vận chuyển',
  equipment: 'Thiết bị, dụng cụ',
  other: 'Khác',
};
export const CostInput = z.object({
  clientKey,
  category: z.enum(COST_CATEGORIES),
  description: str(200).min(1, 'Nhập nội dung chi'),
  amount: z.coerce.number().int().min(1, 'Số tiền phải lớn hơn 0').max(10_000_000_000),
});
export const EstimateCostsInput = z.object({ clientKey });
/** Phân công. Trùng lịch thì bị chặn; force + lý do (quyền event.override) để vẫn phân (BR-11). */
export const AssignInput = z.object({ resourceId: str(64).min(1), note: str(200).default(''), force: z.boolean().default(false), reason: str(300).default('') });
export const SettleInput = z.object({ note: str(300).default('') });

export const EventListQuery = z.object({
  q: str(100).optional(),
  status: z.enum([...EVENT_STATUSES, 'active', 'all']).optional(),
  from: ms.optional(),
  to: ms.optional(),
  format: z.enum(['xlsx']).optional(),
});

export interface EventMenuLineDto {
  id: string;
  dishId: string;
  name: string;
  unit: string;
  unitPrice: number;
  qty: number;
}
export interface EventPaymentDto {
  id: string;
  kind: PaymentKind;
  method: PayMethod;
  amount: number;
  note: string;
  createdBy: string;
  createdAt: number;
}
export interface EventIncidentDto {
  id: string;
  kind: IncidentKind;
  qty: number;
  charge: number;
  cost: number;
  note: string;
  createdBy: string;
  createdAt: number;
}
export interface EventCostDto {
  id: string;
  category: CostCategory;
  description: string;
  amount: number;
  createdBy: string;
  createdAt: number;
}
export interface EventAssignmentDto {
  id: string;
  resourceId: string;
  kind: ResourceKind;
  name: string;
  phone: string;
  costPerEvent: number;
  note: string;
}
export interface EventStepDto {
  step: Step;
  doneAt: number | null;
  doneBy: string;
  note: string;
}
export interface EventHistoryDto {
  action: string;
  user: string;
  reason: string;
  at: number;
}
export interface EventMoney {
  pricePerTable: number;
  /** Số mâm tính tiền (đã áp mức tối thiểu khi giảm quá tỷ lệ, BR-07). */
  billedTables: number;
  extraTables: number;
  foodAmount: number;
  serviceFee: number;
  incidentCharges: number;
  discount: number;
  total: number;
  deposit: number;
  paid: number;
  balance: number;
  /** Cọc tối thiểu theo cài đặt. */
  depositRequired: number;
}
export interface EventSummaryDto {
  id: string;
  code: string;
  title: string;
  occasion: string;
  customerName: string;
  customerPhone: string;
  venue: string;
  startAt: number;
  endAt: number;
  guests: number;
  tables: number;
  finalTables: number | null;
  reserveTables: number;
  status: EventStatus;
  lockDeadline: number;
  total: number;
  paid: number;
  balance: number;
}
export interface EventDto extends EventSummaryDto {
  customerId: string | null;
  serviceFee: number;
  discount: number;
  discountReason: string;
  dietaryNote: string;
  equipmentNote: string;
  note: string;
  reduceTolerancePct: number;
  money: EventMoney;
  menu: EventMenuLineDto[];
  payments: EventPaymentDto[];
  incidents: EventIncidentDto[];
  costs: EventCostDto[];
  assignments: EventAssignmentDto[];
  steps: EventStepDto[];
  history: EventHistoryDto[];
  contractAt: number | null;
  confirmedAt: number | null;
  acceptedAt: number | null;
  acceptNote: string;
  settledAt: number | null;
  cancelledAt: number | null;
  cancelReason: string;
  cancelFee: number;
  /** Lãi tạm tính = doanh thu − chi phí đã ghi − chi phí phát sinh (BR-19). */
  profit: { revenue: number; costs: number; incidentCosts: number; profit: number };
}

export interface PurchaseLineDto {
  ingredientId: string;
  name: string;
  unit: string;
  supplier: string;
  qty: number;
  unitCost: number;
  amount: number;
  /** Mã các tiệc cần nguyên liệu này. */
  events: string[];
}
export interface PurchasePlanDto {
  events: { id: string; code: string; title: string; startAt: number; plannedTables: number }[];
  lines: PurchaseLineDto[];
  total: number;
  /** Món chưa khai báo định mức (kế hoạch mua thiếu phần này). */
  dishesWithoutNorms: string[];
}

export interface CalendarDayDto {
  day: string;
  tables: number;
  events: number;
  overCapacity: boolean;
}
export interface ConflictDto {
  resourceId: string;
  resourceName: string;
  a: { id: string; code: string; title: string; startAt: number };
  b: { id: string; code: string; title: string; startAt: number };
}
export interface CalendarDto {
  events: (EventSummaryDto & { resources: string[] })[];
  days: CalendarDayDto[];
  conflicts: ConflictDto[];
}

export interface DashboardDto {
  upcoming: EventSummaryDto[];
  needConfirm: EventSummaryDto[];
  unassigned: EventSummaryDto[];
  overCapacityDays: CalendarDayDto[];
  conflicts: ConflictDto[];
  counts: { quote: number; contract: number; confirmed: number; done: number };
  /** null khi vai trò không xem báo cáo tiền. */
  money: { receivedMonth: number; debt: number; profitMonth: number } | null;
}

export interface ProfitRowDto {
  id: string;
  code: string;
  title: string;
  customerName: string;
  startAt: number;
  status: EventStatus;
  tables: number;
  revenue: number;
  ingredient: number;
  labor: number;
  transport: number;
  other: number;
  incidentCosts: number;
  profit: number;
  marginPct: number;
}
export interface DebtRowDto {
  id: string;
  code: string;
  title: string;
  customerName: string;
  customerPhone: string;
  startAt: number;
  status: EventStatus;
  total: number;
  paid: number;
  balance: number;
}
export interface CloseDayDto {
  day: string;
  byMethod: { method: PayMethod; in: number; out: number }[];
  byUser: { user: string; in: number; out: number }[];
  expectedCash: number;
  closes: { id: string; user: string; countedCash: number; expectedCash: number; diff: number; note: string; createdAt: number }[];
}
export const CloseDayInput = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), countedCash: money, note: str(300).default(''), clientKey });

// ---------- hàm tính thuần (dùng chung máy chủ + giao diện + test)

/** BR-02: số mâm gợi ý theo số khách. */
export function suggestTables(guests: number, guestsPerTable: number): number {
  if (guests <= 0 || guestsPerTable <= 0) return 0;
  return Math.ceil(guests / guestsPerTable);
}

/** Giá một mâm = tổng (giá món × số phần trên mâm). */
export function pricePerTable(menu: { unitPrice: number; qty: number }[]): number {
  return menu.reduce((n, l) => n + l.unitPrice * l.qty, 0);
}

/** BR-07: số mâm tính tiền khi đã chốt. Giảm quá tỷ lệ cho phép thì tính theo mức tối thiểu. */
export function billedTables(contractTables: number, finalTables: number | null, tolerancePct: number): number {
  if (finalTables === null) return contractTables;
  const min = Math.ceil((contractTables * (100 - tolerancePct)) / 100);
  return Math.max(finalTables, min);
}

/** BR-05: cọc tối thiểu, làm tròn lên nghìn đồng. */
export function depositRequired(total: number, pct: number): number {
  if (pct <= 0 || total <= 0) return 0;
  return Math.ceil((total * pct) / 100 / 1000) * 1000;
}

/** BR-13: tổng tiền tiệc. Không âm. */
export function eventTotal(p: { pricePerTable: number; billedTables: number; extraTables: number; serviceFee: number; incidentCharges: number; discount: number }): number {
  return Math.max(0, p.pricePerTable * (p.billedTables + p.extraTables) + p.serviceFee + p.incidentCharges - p.discount);
}

/** BR-11: hai khoảng thời gian (đã cộng khoảng đệm) có chồng nhau không. */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number, bufferMs = 0): boolean {
  return aStart - bufferMs < bEnd + bufferMs && bStart - bufferMs < aEnd + bufferMs;
}

/** BR-08: số lượng nguyên liệu = định mức × số phần × số mâm kế hoạch × (1 + hao hụt %), làm tròn 3 chữ số. */
export function ingredientQty(normPerPortion: number, portionsPerTable: number, tables: number, wastePct: number): number {
  return Math.round(normPerPortion * portionsPerTable * tables * (1 + wastePct / 100) * 1000) / 1000;
}
