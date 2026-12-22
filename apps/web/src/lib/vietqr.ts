// SPDX-License-Identifier: GPL-3.0-or-later
// Ảnh mã VietQR (data URL) cho tài khoản của cơ sở. Nội dung mã: packages/shared/src/vietqr.ts.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { hasBankAccount, vietQrPayload } from '@ca/shared';

/** Rỗng khi cơ sở chưa khai báo tài khoản hoặc số tiền bằng 0. */
export function useVietQr(bankBin: string | undefined, accountNo: string | undefined, amount: number, note: string): string {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!hasBankAccount(bankBin, accountNo) || amount <= 0) return setUrl('');
    let alive = true;
    void QRCode.toDataURL(vietQrPayload(bankBin!, accountNo!, amount, note), { margin: 1, width: 240 }).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [bankBin, accountNo, amount, note]);
  return url;
}
