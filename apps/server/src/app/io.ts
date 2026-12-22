// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất bảng ra Excel (xlsx). Tiêu đề cột dịch theo ngôn ngữ người dùng; giờ hiện theo múi giờ cơ sở.
import ExcelJS from 'exceljs';
import { translate, type Lang } from '@ca/shared';

export type ColType = 'text' | 'money' | 'int' | 'num' | 'datetime';
export interface Sheet {
  title: string;
  columns: { key: string; header: string; type?: ColType }[];
  rows: object[];
}

function fmtTime(ms: number, tz?: string): string {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
}

export async function sheetsToXlsx(sheets: Sheet[], lang: Lang, tz?: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HOLO Catering';
  for (const s of sheets) {
    const headers = s.columns.map((c) => translate(lang, c.header));
    const ws = wb.addWorksheet(translate(lang, s.title).slice(0, 31));
    ws.addRow(headers);
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows)
      ws.addRow(
        s.columns.map((c) => {
          const v = (r as Record<string, unknown>)[c.key];
          if (v === null || v === undefined) return '';
          if (c.type === 'datetime') return typeof v === 'number' ? fmtTime(v, tz) : '';
          if (c.type === 'text' || !c.type) return typeof v === 'string' ? translate(lang, v) : String(v);
          return v;
        }),
      );
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.type === 'money' ? 16 : c.type === 'datetime' ? 18 : Math.max(12, headers[i]!.length + 2);
      if (c.type === 'money' || c.type === 'int') col.numFmt = '#,##0';
      if (c.type === 'num') col.numFmt = '#,##0.###';
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
