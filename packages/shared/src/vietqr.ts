// SPDX-License-Identifier: GPL-3.0-or-later
// Mã VietQR (chuẩn EMVCo của NAPAS) cho chuyển khoản: ngân hàng + số tài khoản + số tiền + nội dung.
// Hàm thuần, tạo hoàn toàn trên máy, không gọi dịch vụ ngoài (ảnh QR vẽ ở apps/web/src/lib/vietqr.ts).

const tlv = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;

/** CRC-16/CCITT-FALSE (đa thức 0x1021, khởi tạo 0xFFFF) theo chuẩn EMVCo, 4 ký tự hex in hoa. */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (const ch of new TextEncoder().encode(s)) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Nội dung chuyển khoản: chỉ chữ không dấu, số, khoảng trắng (ngân hàng hay cắt ký tự lạ), tối đa 50 ký tự. */
export const transferNote = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);

/** Cơ sở đã khai báo đủ tài khoản nhận chuyển khoản (BIN 6 số + số tài khoản). */
export const hasBankAccount = (bankBin: string | undefined, accountNo: string | undefined) => /^\d{6}$/.test(bankBin ?? '') && !!accountNo?.trim();

export function vietQrPayload(bankBin: string, accountNo: string, amount: number, note: string): string {
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bankBin) + tlv('01', accountNo.trim())) + tlv('02', 'QRIBFTTA');
  let s = tlv('00', '01') + tlv('01', amount > 0 ? '12' : '11') + tlv('38', merchant) + tlv('53', '704');
  if (amount > 0) s += tlv('54', String(Math.round(amount)));
  s += tlv('58', 'VN');
  const n = transferNote(note);
  if (n) s += tlv('62', tlv('08', n));
  s += '6304';
  return s + crc16(s);
}
