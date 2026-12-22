# 03 · Kế hoạch xây dựng — HOLO Catering

Nguyên tắc:
- **Dựng từ khuôn HOLO**: sao chép **HOLO Eat**, giữ đăng nhập, phân quyền, i18n, giao diện sáng / tối và
  màu, tour hướng dẫn + nút ❓, kiểm tra bản mới, sao lưu, launcher Windows, bộ cài, Docker, CI; bỏ phần
  nghiệp vụ riêng của khuôn; dựng phần tiệc: lịch tiệc, báo giá, hợp đồng, cọc, chốt số lượng,
  định mức, kế hoạch mua, phân công, thực hiện, nghiệm thu, quyết toán, lãi từng tiệc.
- Phần đơn đặt trước của HOLO Bakery **không chờ**: dựng riêng trong app này.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.**
- Quy tắc nghiệp vụ lấy theo mã trong `02-dac-ta.md`; test đặt tên theo mã (ví dụ `BR-11 phân bếp/đội/xe trùng giờ bị chặn`).
- Giấy phép và miễn trừ bắt buộc theo khuôn (mục 9 `KHUON-DU-AN.md`): `MIEN-TRU-TRACH-NHIEM.md`,
  `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý ở màn Thiết lập lần đầu.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Catering |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `CateringHoloAI` |
| Repo | GitHub `sondv18/holo_catering` (thư mục máy `D:/ai_code/holo_catering`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\CateringHoloAI\data` |
| Tiền tố biến môi trường | `CA_` (ví dụ `CA_DATA_DIR`, `CA_WEB_DIR`, `CA_PORT`, `CA_MODE`, `CA_ALLOW_LAN`, `CA_PUBLIC_HOSTS`) |
| Cookie phiên | `casid` |
| Khóa localStorage | `ca.` (`ca.lang`, `ca.mode`, `ca.accent`, `ca.menu`, `ca.nav`); hướng dẫn `holo.onb.v1:catering:…` |
| Gói | `@ca/shared`, `@ca/web`, `@ca/server` |
| Cổng mặc định | 48380 (Vite khi phát triển: 48381) |
| Ảnh Docker | `ghcr.io/sondv18/holo_catering` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry): máy đã cài sẽ mất dữ
> liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung (xong)

- Sao chép khung HOLO Eat, đổi tên theo bảng trên; bỏ ghi chú phát hành cũ; thay favicon, biểu tượng màn
  đăng nhập, `launcher/assets/app.ico`.
- Menu: Tổng quan, Tiệc, Lịch tiệc, Mua nguyên liệu, Thực đơn, Bếp đội xe, Báo cáo, Nhân viên, Cài đặt,
  Hướng dẫn.
- Vai trò owner / manager / sales / kitchen / crew / accountant và bảng quyền mục 2 của `02-dac-ta.md`.
- Rà chữ ngành cũ trong README, điều khoản, bộ cài, launcher, bản dịch, tour (`tests/industry-text.test.ts`).

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được; chọn ngôn ngữ, sáng / tối, tour chạy.

## Giai đoạn 1 — MVP → bản 0.1.0 (xong)

| STT | Màn / chức năng | Quy tắc |
|---|---|---|
| 1 | Nhận tiệc, sửa tiệc, gợi ý số mâm, thực đơn mỗi mâm | BR-01, BR-02, BR-03, BR-17 |
| 2 | Báo giá in A4 + VietQR cọc | BR-03, BR-05 |
| 3 | Thu cọc, ký hợp đồng | BR-04, BR-05 |
| 4 | Chốt số lượng trước hạn, giảm quá mức | BR-06, BR-07 |
| 5 | Thực đơn, nguyên liệu, định mức, giá vốn món | BR-08 |
| 6 | Kế hoạch mua nguyên liệu theo tiệc và theo khoảng ngày, xuất Excel | BR-08, BR-19 |
| 7 | Bếp, đội, xe; phân công, chặn trùng giờ | BR-11 |
| 8 | Lịch tiệc theo tháng, cảnh báo quá số mâm, trùng nguồn lực | BR-11, BR-12 |
| 9 | Các bước thực hiện, mâm phát sinh, hao hụt, thiếu hỏng | BR-14, BR-15 |
| 10 | Nghiệm thu, chi phí, ghi theo dự toán, quyết toán, công nợ | BR-16, BR-19, BR-20 |
| 11 | Giảm giá, hủy tiệc có lý do và phí hủy | BR-09, BR-10 |
| 12 | Báo cáo lãi từng tiệc, công nợ, đối soát cuối ngày | BR-19, BR-21 |
| 13 | Tổng quan theo vai trò | BR-06, BR-22 |
| 14 | Kiểm soát chung: quyền, lịch sử thao tác có lý do, chống gửi trùng, tìm kiếm, Excel, sao lưu | BR-17, BR-18 |

**Xong khi:** một tiệc chạy trọn từ báo giá tới quyết toán trên dữ liệu mẫu, đúng tiền ở mọi bước; tiếng
Việt / tiếng Anh, sáng / tối; `TZ=UTC pnpm test` qua; test đặt tên theo mã BR.

## Giai đoạn 2 → bản 0.2

1. Gửi báo giá, hợp đồng qua Zalo / email (PDF); mẫu hợp đồng tùy chỉnh nhiều trang.
2. Kho nguyên liệu tồn: nhập theo kế hoạch mua, xuất cho tiệc, kiểm kê; nhiều nhà cung cấp, đơn đặt hàng.
3. Chấm công đội phục vụ theo tiệc, tiền công; chi phí nhân công lấy từ chấm công.
4. Khách hàng: lịch sử tiệc, công nợ theo khách, khách thân thiết; nhắc tiệc định kỳ (đám giỗ hằng năm).
5. Mẫu thực đơn (mâm cưới, mâm giỗ...) để nhận tiệc nhanh; nhiều thực đơn trong một tiệc (mâm chay).
6. Dụng cụ mang theo: danh mục bát đĩa, bàn ghế, phông bạt; giao nhận và thu hồi theo số lượng.

## Giai đoạn 3 — Hoàn thiện và phát hành → bản 1.0

- Cổng khách xem báo giá, ký xác nhận, xem tiến độ; nhiều chi nhánh (bản VPS).
- Hướng dẫn nhanh, trang hướng dẫn sử dụng, video giới thiệu; dữ liệu mẫu + nút xóa.
- Chạy thử với một đội nấu tiệc thật ít nhất hai tuần; phát hành bản 1.0: Setup.exe, portable.zip, Docker, `install.sh`.
