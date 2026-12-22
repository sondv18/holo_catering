# 01 · Mô tả sản phẩm — HOLO Catering

**HOLO Catering** — phần mềm quản lý dịch vụ nấu cỗ, tiệc lưu động: nhận lịch tiệc, số mâm và số khách,
lên thực đơn, báo giá, ký hợp đồng và thu cọc, chốt số lượng trước hạn, tính nguyên liệu theo định mức và
lập kế hoạch mua, phân công bếp, đội phục vụ, xe, theo dõi các bước thực hiện, ghi mâm phát sinh và hao
hụt, nghiệm thu, quyết toán, lãi từng tiệc, cảnh báo trùng lịch.

Hướng đến **đội nấu cỗ, dịch vụ tiệc cưới, tiệc lưu động, bếp nhận đặt tiệc tại nhà, tại công ty**.

Thuộc bộ sản phẩm HOLO (dựng từ khuôn HOLO Eat): chạy **offline trên một máy Windows** hoặc **trên VPS**
(nhiều máy, điện thoại qua mạng), giao diện Việt / Anh, sáng / tối, mã nguồn mở GPL-3.0-or-later.

## Khác biệt cốt lõi so với khuôn HOLO Eat
| Nghiệp vụ | Khuôn HOLO Eat | Nấu cỗ, tiệc |
|---|---|---|
| Đơn vị bán | Món lẻ, gọi tại chỗ | **Mâm** (một thực đơn × số mâm), đặt trước nhiều ngày |
| Thời điểm thu tiền | Sau khi ăn | **Cọc khi ký hợp đồng**, phần còn lại khi quyết toán |
| Số lượng | Biết ngay | **Chốt số lượng trước hạn**; giảm quá mức vẫn tính mức tối thiểu |
| Nguyên liệu | Theo đơn trong ngày | **Định mức × số mâm**, mua theo kế hoạch nhiều tiệc |
| Nguồn lực | Cố định một chỗ | **Bếp, đội phục vụ, xe** di chuyển, dễ trùng lịch |
| Phát sinh | Gọi thêm món | **Mâm phát sinh, dụng cụ hỏng thiếu, hao hụt** |
| Lãi | Theo ngày | **Theo từng tiệc** (doanh thu − nguyên liệu − nhân công − xe − hao hụt) |

## Năm lõi nghiệp vụ
1. **Tiệc** — mã tiệc, khách, loại tiệc, giờ bắt đầu và kết thúc, địa điểm, số khách, số mâm, mâm dự
   phòng, thực đơn mỗi mâm (chụp giá lúc báo giá), phụ phí, giảm giá, yêu cầu ăn kiêng, thiết bị mang theo.
   Trạng thái: Báo giá → Hợp đồng → Đã chốt số lượng → Đã nghiệm thu → Đã quyết toán (hoặc Đã hủy).
2. **Thực đơn và định mức** — nhóm món, món (giá một phần trên mâm), nguyên liệu (giá nhập, hao hụt khi sơ
   chế, nhà cung cấp), định mức nguyên liệu cho một phần; giá vốn món tự tính.
3. **Kế hoạch mua nguyên liệu** — cộng định mức × số phần × số mâm (chốt hoặc hợp đồng) + dự phòng +
   phát sinh, cộng hao hụt, gộp nhiều tiệc trong khoảng ngày, xuất Excel gửi nhà cung cấp.
4. **Phân công và thực hiện** — bếp, đội phục vụ, xe có sức chứa và chi phí mỗi tiệc; chặn phân một nguồn
   lực cho hai tiệc trùng giờ (có khoảng đệm); các bước Sơ chế → Nấu → Kiểm tra món → Giao và bày mâm →
   Phục vụ → Thu hồi dụng cụ; ghi mâm phát sinh, hao hụt, dụng cụ hỏng thiếu.
5. **Tiền** — cọc, thanh toán, hoàn tiền (tiền mặt, chuyển khoản, thẻ); VietQR trên báo giá; nghiệm thu,
   quyết toán, công nợ; chi phí thực tế và lãi từng tiệc; đối soát tiền mặt cuối ngày.

## Quy trình một tiệc
```
Nhận tiệc (Báo giá) ─ in báo giá + QR cọc ─▶ thu cọc ─▶ Ký hợp đồng ─▶ phân công bếp / đội / xe
   ─▶ trước hạn chốt: Chốt số lượng (khóa thực đơn, số mâm) ─▶ kế hoạch mua nguyên liệu
   ─▶ Sơ chế → Nấu → Kiểm tra → Giao, bày mâm → Phục vụ (ghi mâm phát sinh, hao hụt) → Thu hồi dụng cụ
   ─▶ Nghiệm thu (nhận xét của khách) ─▶ ghi chi phí ─▶ Quyết toán (thu nốt / ghi công nợ) ─▶ lãi từng tiệc
```

## Màn hình
| Màn | Dành cho | Nội dung |
|---|---|---|
| Tổng quan | Mọi vai trò | Số tiệc theo trạng thái, tiệc sắp hết hạn chốt, tiệc chưa phân công, cảnh báo trùng lịch, tiệc 15 ngày tới; tiền thu, lãi, công nợ cho người xem được báo cáo |
| Tiệc | Mọi vai trò | Danh sách, tìm, lọc trạng thái và ngày, xuất Excel, nhận tiệc mới |
| Chi tiết tiệc | Mọi vai trò (nút theo quyền) | Thông tin và báo giá, Thu tiền, Phân công, Thực hiện, Chi phí và lãi, Nguyên liệu, Lịch sử |
| Lịch tiệc | Mọi vai trò | Lịch tháng, số mâm mỗi ngày, ngày vượt số mâm tối đa, tiệc trùng nguồn lực |
| Mua nguyên liệu | Chủ, quản lý, bếp, kế toán | Kế hoạch mua theo khoảng ngày, xuất Excel |
| Thực đơn | Chủ, quản lý | Món, nhóm món, nguyên liệu, định mức |
| Bếp, đội, xe | Chủ, quản lý | Khai báo nguồn lực, sức chứa, chi phí mỗi tiệc |
| Báo cáo | Chủ, quản lý, kế toán | Lãi từng tiệc, công nợ, đối soát cuối ngày (xuất Excel) |
| Nhân viên, Cài đặt | Chủ | Tài khoản, vai trò; thông tin cơ sở, quy định nhận tiệc, tài khoản ngân hàng, giao diện, sao lưu |
| In | Theo tiệc | Báo giá (kèm VietQR tiền cọc), hợp đồng, phiếu quyết toán khổ A4 |

## Vai trò
Chủ cơ sở · Quản lý · Kinh doanh (nhận tiệc, báo giá, thu tiền) · Bếp (xem tiệc, cập nhật bước, xem kế
hoạch mua) · Đội phục vụ (xem tiệc, cập nhật bước) · Kế toán (thu tiền, chi phí, kế hoạch mua, báo cáo).
Ma trận quyền chi tiết ở `02-dac-ta.md` mục 2.

## Kiểm soát chung
- Phân quyền theo vai trò ở cả giao diện và máy chủ.
- Sửa sau hợp đồng, giảm giá, hủy tiệc, chốt quá hạn, phân công trùng lịch: **bắt buộc lý do**, lưu người
  làm, thời điểm vào nhật ký và hiện ở thẻ Lịch sử của tiệc.
- Chống gửi trùng (mất mạng, bấm hai lần) bằng mã gửi `clientKey` cho tiệc, phiếu thu, phát sinh, chi phí.
- Tìm kiếm không dấu, lọc, **xuất Excel** (danh sách tiệc, kế hoạch mua, lãi, công nợ).
- Sao lưu tự động mỗi ngày, trước khi nâng cấp, khi thoát; sao lưu ngay trong Cài đặt.
- **Đối soát cuối ngày**: tiền thu theo hình thức, so tiền mặt đếm được với sổ.

## Ngoài phạm vi 0.1.0
Xem `03-ke-hoach.md` › Giai đoạn 2: gửi báo giá qua Zalo / email, ký điện tử, kho nguyên liệu tồn,
nhiều chi nhánh, chấm công đội phục vụ, khách hàng thân thiết, cổng khách tự xem tiệc.
