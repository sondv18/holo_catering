// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { billedTables, depositRequired, eventTotal, ingredientQty, normalizeSearch, overlaps, permissionsOf, pricePerTable, roleCan, suggestTables, translate } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm tiếng Việt', () => {
    expect(normalizeSearch('  Đám  Cưới Hà Nội ')).toBe('dam cuoi ha noi');
  });

  it('quyền theo vai trò (đặc tả mục Phân quyền)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'event.override')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('sales', 'payment.process')).toBe(true);
    expect(roleCan('sales', 'event.price')).toBe(false);
    expect(roleCan('kitchen', 'progress.update')).toBe(true);
    expect(roleCan('kitchen', 'payment.process')).toBe(false);
    expect(roleCan('accountant', 'cost.manage')).toBe(true);
    expect(permissionsOf('crew')).toEqual(['event.view', 'progress.update']);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});

describe('hàm tính tiệc', () => {
  it('BR-02 gợi ý số mâm theo số khách', () => {
    expect(suggestTables(0, 10)).toBe(0);
    expect(suggestTables(95, 10)).toBe(10);
    expect(suggestTables(100, 10)).toBe(10);
    expect(suggestTables(101, 10)).toBe(11);
  });
  it('BR-03 giá mâm = tổng giá món × số phần', () => {
    expect(pricePerTable([{ unitPrice: 150_000, qty: 1 }, { unitPrice: 60_000, qty: 2 }])).toBe(270_000);
  });
  it('BR-05 cọc tối thiểu làm tròn lên nghìn đồng', () => {
    expect(depositRequired(10_000_500, 30)).toBe(3_001_000);
    expect(depositRequired(10_000_000, 0)).toBe(0);
  });
  it('BR-07 giảm mâm quá tỷ lệ cho phép vẫn tính mức tối thiểu', () => {
    expect(billedTables(30, null, 10)).toBe(30);
    expect(billedTables(30, 28, 10)).toBe(28);
    expect(billedTables(30, 20, 10)).toBe(27);
    expect(billedTables(30, 35, 10)).toBe(35);
  });
  it('BR-08 định mức nguyên liệu nhân số mâm và hao hụt', () => {
    expect(ingredientQty(0.3, 1, 10, 0)).toBe(3);
    expect(ingredientQty(0.25, 2, 11, 10)).toBe(6.05);
  });
  it('BR-11 xét trùng giờ có khoảng đệm', () => {
    const h = 3_600_000;
    expect(overlaps(10 * h, 14 * h, 14 * h, 18 * h)).toBe(false);
    expect(overlaps(10 * h, 14 * h, 15 * h, 18 * h, 2 * h)).toBe(true);
    expect(overlaps(10 * h, 14 * h, 19 * h, 22 * h, 2 * h)).toBe(false);
  });
  it('BR-13 tổng tiền không âm', () => {
    expect(eventTotal({ pricePerTable: 2_000_000, billedTables: 10, extraTables: 1, serviceFee: 500_000, incidentCharges: 100_000, discount: 600_000 })).toBe(22_000_000);
    expect(eventTotal({ pricePerTable: 0, billedTables: 1, extraTables: 0, serviceFee: 0, incidentCharges: 0, discount: 5 })).toBe(0);
  });
});
