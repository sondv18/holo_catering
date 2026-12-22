// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod) và kiểu dữ liệu trả về (DTO) dùng chung cho server và giao diện.
import { z } from 'zod';
import type { Permission, SystemRole } from './roles.ts';
import { CateringSettingsInput } from './catering.ts';

const str = (max: number) => z.string().trim().max(max);

export interface ApiErrorDto {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

// ---------- xác thực
export const SetupInput = z.object({
  fullName: str(100).min(1),
  username: str(60).min(3).regex(/^[a-zA-Z0-9._@-]+$/, 'Tên đăng nhập chỉ gồm chữ không dấu, số và . _ @ -'),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200),
  setupToken: z.string().max(200).optional(),
});
export const LoginInput = z.object({ username: str(60).min(1), password: z.string().min(1).max(200) });
export const ChangePasswordInput = z.object({ current: z.string().min(1), next: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200) });

export interface MeDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  /** Quyền của vai trò, để giao diện ẩn/hiện chức năng (máy chủ vẫn kiểm lại). */
  permissions: Permission[];
  csrfToken: string;
}

// ---------- người dùng
export const UserInput = z.object({
  username: SetupInput.shape.username,
  fullName: str(100).min(1),
  role: z.enum(['manager', 'sales', 'kitchen', 'crew', 'accountant']),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200).optional(),
  active: z.boolean().default(true),
});
export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  active: boolean;
  lastLoginAt: number | null;
  createdAt: number;
}

// ---------- thông tin cơ sở + cài đặt dịch vụ tiệc
export const ShopInput = z
  .object({
    name: str(120).min(1, 'Nhập tên cơ sở'),
    address: str(300).default(''),
    phone: str(30).default(''),
    /** Múi giờ tính "ngày" của tiệc, báo cáo; trống = múi giờ của máy chạy phần mềm. */
    timezone: str(60).default(''),
    /** Tài khoản nhận chuyển khoản (hiện mã VietQR trên báo giá). */
    bankBin: str(6).default(''),
    bankAccountNo: str(19).default(''),
    bankAccountName: str(60).default(''),
    /** Điều khoản in cuối báo giá / hợp đồng. */
    quoteTerms: str(2000).default(''),
    /** Lời cảm ơn cuối phiếu in. */
    receiptFooter: str(200).default(''),
  })
  .extend(CateringSettingsInput.shape);
export type ShopDto = z.infer<typeof ShopInput>;
