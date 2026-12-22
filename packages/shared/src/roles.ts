// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền trong dịch vụ nấu cỗ, tiệc (docs/02-dac-ta.md mục Phân quyền).

export type SystemRole = 'owner' | 'manager' | 'sales' | 'kitchen' | 'crew' | 'accountant';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'sales', 'kitchen', 'crew', 'accountant'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ cơ sở',
  manager: 'Quản lý',
  sales: 'Kinh doanh',
  kitchen: 'Bếp',
  crew: 'Đội phục vụ',
  accountant: 'Kế toán',
};

/** Quyền. Giao diện ẩn/hiện theo quyền; máy chủ luôn kiểm lại. */
export type Permission =
  | 'event.view' // xem tiệc, lịch tiệc
  | 'event.manage' // nhận tiệc, báo giá, sửa thực đơn tiệc, ký hợp đồng, chốt số lượng
  | 'event.price' // giảm giá
  | 'event.cancel' // hủy tiệc
  | 'event.override' // chốt số lượng sau hạn, sửa tiệc đã chốt
  | 'payment.process' // thu cọc, thu tiền, hoàn tiền
  | 'assign.manage' // phân bếp, đội phục vụ, xe
  | 'progress.update' // cập nhật bước thực hiện, ghi mâm phát sinh, hao hụt, thiếu hỏng
  | 'cost.manage' // ghi chi phí, nghiệm thu, quyết toán
  | 'purchase.view' // định mức, kế hoạch mua nguyên liệu
  | 'report.view' // báo cáo lãi, công nợ, đối soát
  | 'menu.manage' // thực đơn, nguyên liệu, định mức
  | 'resource.manage' // danh mục bếp, đội, xe
  | 'settings.manage' // cài đặt
  | 'users.manage'; // tài khoản đăng nhập

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: [
    'event.view',
    'event.manage',
    'event.price',
    'event.cancel',
    'event.override',
    'payment.process',
    'assign.manage',
    'progress.update',
    'cost.manage',
    'purchase.view',
    'report.view',
    'menu.manage',
    'resource.manage',
    'settings.manage',
    'users.manage',
  ],
  manager: [
    'event.view',
    'event.manage',
    'event.price',
    'event.cancel',
    'event.override',
    'payment.process',
    'assign.manage',
    'progress.update',
    'cost.manage',
    'purchase.view',
    'report.view',
    'menu.manage',
    'resource.manage',
  ],
  sales: ['event.view', 'event.manage', 'payment.process'],
  kitchen: ['event.view', 'progress.update', 'purchase.view'],
  crew: ['event.view', 'progress.update'],
  accountant: ['event.view', 'payment.process', 'cost.manage', 'purchase.view', 'report.view'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
