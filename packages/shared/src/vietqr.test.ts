// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { crc16, hasBankAccount, transferNote, vietQrPayload } from './vietqr.ts';

describe('VietQR', () => {
  it('CRC-16/CCITT-FALSE đúng giá trị kiểm tra chuẩn', () => {
    expect(crc16('123456789')).toBe('29B1');
  });
  it('nội dung chuyển khoản bỏ dấu, ký tự lạ, tối đa 50 ký tự', () => {
    expect(transferNote('Đơn DS2612200001 · Bàn 01!')).toBe('Don DS2612200001 Ban 01');
    expect(transferNote('a'.repeat(80))).toHaveLength(50);
  });
  it('mã có số tiền: trường EMVCo đúng thứ tự, đuôi CRC khớp', () => {
    const p = vietQrPayload('970436', '0123456789', 190000, 'DS2612200001');
    expect(p.startsWith('000201010212')).toBe(true); // mã động (có số tiền)
    expect(p).toContain('0010A000000727');
    expect(p).toContain('01240006970436011001234567890208QRIBFTTA');
    expect(p).toContain('5303704');
    expect(p).toContain('5406190000');
    expect(p).toContain('5802VN');
    expect(p).toContain('62160812DS2612200001');
    expect(p.slice(-8, -4)).toBe('6304');
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });
  it('không có số tiền: mã tĩnh, không có trường 54', () => {
    const p = vietQrPayload('970436', '0123456789', 0, '');
    expect(p.startsWith('000201010211')).toBe(true);
    expect(p).not.toContain('5406');
  });
  it('chỉ coi là có tài khoản khi đủ BIN 6 số và số tài khoản', () => {
    expect(hasBankAccount('970436', '0123')).toBe(true);
    expect(hasBankAccount('97043', '0123')).toBe(false);
    expect(hasBankAccount('970436', ' ')).toBe(false);
    expect(hasBankAccount(undefined, undefined)).toBe(false);
  });
});
