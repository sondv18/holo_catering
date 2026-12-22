# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Catering

Tiền lưu **số nguyên đồng**. Thời gian (giờ tiệc, giờ thu tiền, nhật ký) lưu **mili-giây UTC**, hiển thị
theo giờ máy người xem. Ngày của tiệc trên lịch, mã tiệc trong ngày và báo cáo theo ngày / tháng tính theo
**múi giờ cơ sở** (Cài đặt; trống = giờ máy chạy phần mềm). Máy chủ luôn tự tính lại tiền, không tin số
tiền do giao diện gửi lên.

Quy tắc nghiệp vụ đánh mã **BR-xx**; test đặt tên theo mã (`tests/catering.test.ts`,
`packages/shared/src/shared.test.ts`, `tests/access.test.ts`, `tests/timezone.test.ts`).

---

## 1. Trạng thái tiệc
| Mã | Tên | Vào trạng thái khi | Được làm |
|---|---|---|---|
| `quote` | Báo giá | Nhận tiệc mới | Sửa mọi thông tin, thực đơn; thu cọc; in báo giá |
| `contract` | Hợp đồng | Ký hợp đồng (BR-04, BR-05) | Sửa có lý do (BR-17); phân công; chốt số lượng |
| `confirmed` | Đã chốt số lượng | Chốt số lượng (BR-06) | Thực đơn, số mâm khóa (quản lý sửa được); cập nhật bước, ghi phát sinh |
| `done` | Đã nghiệm thu | Nghiệm thu sau bước Phục vụ (BR-16) | Thu tiền, ghi chi phí, quyết toán |
| `settled` | Đã quyết toán | Quyết toán (BR-20) | Chỉ thu nợ; không sửa (BR-17) |
| `cancelled` | Đã hủy | Hủy có lý do (BR-10) | Hoàn cọc thừa |

## 2. Vai trò và quyền
| Quyền | Nghĩa | Chủ | Quản lý | Kinh doanh | Bếp | Đội phục vụ | Kế toán |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `event.view` | Xem tiệc, lịch tiệc, tổng quan | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `event.manage` | Nhận tiệc, báo giá, ký hợp đồng, chốt số lượng | ✓ | ✓ | ✓ | | | |
| `event.price` | Giảm giá | ✓ | ✓ | | | | |
| `event.cancel` | Hủy tiệc | ✓ | ✓ | | | | |
| `event.override` | Chốt sau hạn, sửa tiệc đã chốt, phân công trùng lịch | ✓ | ✓ | | | | |
| `payment.process` | Thu cọc, thu tiền, hoàn tiền | ✓ | ✓ | ✓ | | | ✓ |
| `assign.manage` | Phân bếp, đội, xe | ✓ | ✓ | | | | |
| `progress.update` | Cập nhật bước, ghi mâm phát sinh, hao hụt | ✓ | ✓ | | ✓ | ✓ | |
| `cost.manage` | Ghi chi phí, nghiệm thu, quyết toán | ✓ | ✓ | | | | ✓ |
| `purchase.view` | Kế hoạch mua nguyên liệu | ✓ | ✓ | | ✓ | | ✓ |
| `report.view` | Lãi, công nợ, đối soát, số tiền ở Tổng quan | ✓ | ✓ | | | | ✓ |
| `menu.manage` | Thực đơn, nguyên liệu, định mức | ✓ | ✓ | | | | |
| `resource.manage` | Danh mục bếp, đội, xe | ✓ | ✓ | | | | |
| `settings.manage` | Cài đặt | ✓ | | | | | |
| `users.manage` | Tài khoản | ✓ | | | | | |

Menu chỉ hiện màn có quyền (`packages/shared/src/pages.ts`); API của màn đó kiểm cùng quyền
(`tests/access.test.ts`).

## 3. Quy định nhận tiệc (Cài đặt)
| Khóa | Mặc định | Dùng ở |
|---|---|---|
| `guestsPerTable` | 10 | Gợi ý số mâm (BR-02) |
| `depositPct` | 30 | Cọc tối thiểu để ký hợp đồng (BR-05); 0 = không bắt buộc |
| `lockDays` | 2 | Hạn chốt số lượng = giờ tiệc − số ngày (BR-06) |
| `reduceTolerancePct` | 10 | Mức cho giảm mâm khi chốt (BR-07), chụp vào tiệc lúc tạo |
| `bufferMinutes` | 120 | Khoảng đệm trước / sau tiệc khi xét trùng nguồn lực (BR-11) |
| `maxTablesPerDay` | 0 | Cảnh báo ngày nhận quá số mâm (BR-12); 0 = không giới hạn |

## 4. Quy tắc nghiệp vụ

**BR-01 Nhận lịch tiệc.** Tiệc mới ở trạng thái Báo giá, mã `TC` + `yyMMdd` (ngày tạo theo múi giờ cơ sở) +
số thứ tự trong ngày. Giờ kết thúc phải sau giờ bắt đầu, một tiệc không quá 3 ngày. Giờ lưu mili-giây UTC.

**BR-02 Gợi ý số mâm** = làm tròn lên (số khách / số khách mỗi mâm). Người nhập vẫn sửa được.

**BR-03 Giá mâm** = Σ (giá một phần × số phần) của các món trong thực đơn tiệc. Giá món được **chụp** vào
`event_menu` lúc lưu tiệc: đổi giá món sau đó không làm đổi báo giá đã có. Món ngừng phục vụ không thêm được.

**BR-04 Ký hợp đồng** chỉ từ trạng thái Báo giá, tiệc phải có ít nhất một món.

**BR-05 Cọc tối thiểu** = tổng tiền × `depositPct`%, làm tròn lên nghìn đồng. Chưa thu đủ cọc thì không ký
được hợp đồng (báo số tiền cần). Cọc chỉ nhận trước giờ tiệc.

**BR-06 Chốt số lượng** chỉ cho tiệc đã ký hợp đồng. Trước hạn chốt: kinh doanh trở lên chốt được. Sau hạn:
chỉ người có `event.override` chốt, bắt buộc lý do. Sau khi chốt, thực đơn và số mâm khóa; mâm thêm ghi là
mâm phát sinh (BR-15). Tổng quan liệt kê tiệc sắp hết hạn chốt.

**BR-07 Tính tiền theo số mâm.** Số mâm tính tiền = max(số mâm chốt, làm tròn lên(số mâm hợp đồng ×
(100 − mức cho giảm)%)). Mâm dự phòng nấu sẵn, không tính tiền nếu không dùng.

**BR-08 Kế hoạch mua nguyên liệu.** Với mỗi nguyên liệu: Σ định mức × số phần × (số mâm chốt, hoặc số mâm
hợp đồng nếu chưa chốt, + mâm dự phòng + mâm phát sinh) × (1 + hao hụt%). Gộp các tiệc Hợp đồng, Đã chốt
trong khoảng ngày; món chưa có định mức được liệt kê để bổ sung.

**BR-09 Giảm giá** cần quyền `event.price` và lý do, không lớn hơn tổng tiền, không đổi sau nghiệm thu.

**BR-10 Hủy tiệc** cần quyền `event.cancel` và lý do; ghi phí hủy khách chịu (giữ cọc). Tổng tiền tiệc hủy
= phí hủy; phần đã thu vượt phí hủy là tiền phải hoàn. Không hủy tiệc đã nghiệm thu, quyết toán.

**BR-11 Trùng lịch nguồn lực.** Hai tiệc trùng nhau khi khoảng [bắt đầu − đệm, kết thúc + đệm] giao nhau.
Phân một bếp, đội, xe cho tiệc trùng giờ với tiệc khác (chưa hủy, chưa quyết toán) bị chặn (409
`RESOURCE_BUSY`, nêu tên tiệc trùng); người có `event.override` vẫn phân được khi ghi lý do, lịch và tổng
quan hiện cảnh báo. Đổi giờ tiệc đã phân công cũng kiểm như vậy.

**BR-12 Lịch theo ngày.** Ngày của tiệc tính theo múi giờ cơ sở. Tổng số mâm các tiệc Hợp đồng trở đi trong
ngày vượt `maxTablesPerDay` thì cảnh báo.

**BR-13 Tổng tiền** = tiền mâm (mâm tính tiền + mâm phát sinh) × giá mâm + phụ phí + thu thêm do hỏng thiếu
− giảm giá, không âm.

**BR-14 Các bước thực hiện** Sơ chế → Nấu → Kiểm tra món → Giao và bày mâm → Phục vụ → Thu hồi dụng cụ:
chỉ khi đã chốt số lượng, làm theo thứ tự; không bỏ đánh dấu một bước khi bước sau đã xong.

**BR-15 Phát sinh.** Mâm phát sinh tính tiền theo giá mâm của tiệc. Hao hụt, dụng cụ hỏng, thiếu ghi số
tiền thu thêm của khách và / hoặc chi phí của mình. Chỉ ghi khi đã chốt và chưa quyết toán.

**BR-16 Nghiệm thu** chỉ cho tiệc đã chốt và đã xong bước Phục vụ; lưu nhận xét của khách.

**BR-17 Khóa sửa.** Sau hợp đồng, sửa tiệc phải ghi lý do; mỗi lần sửa lưu người, thời điểm, lý do vào
nhật ký và hiện ở thẻ Lịch sử. Tiệc đã chốt chỉ quản lý sửa. Tiệc đã nghiệm thu, quyết toán, hủy không sửa.

**BR-18 Chống gửi trùng.** Tiệc, phiếu thu, phát sinh, chi phí mang `clientKey` (UNIQUE); gửi lại cùng mã
trả về bản ghi đã tạo, không tạo thêm.

**BR-19 Lãi từng tiệc** = doanh thu (tổng tiền khi đã chốt trở đi) − chi phí đã ghi (nguyên liệu, nhân
công, vận chuyển, thiết bị, khác) − chi phí phát sinh. Ghi theo dự toán: tiền nguyên liệu theo định mức
(BR-08) + chi phí mỗi tiệc của bếp, đội, xe đã phân công, mỗi khoản một lần. Xuất Excel danh sách tiệc, kế
hoạch mua, lãi, công nợ.

**BR-20 Quyết toán** chỉ cho tiệc đã nghiệm thu. Khách trả thừa phải hoàn trước; còn nợ thì ghi vào công
nợ, sau quyết toán chỉ còn thu nợ. Hoàn tiền không vượt số đã thu.

**BR-21 Đối soát cuối ngày.** Tiền thu, hoàn trong ngày (theo múi giờ cơ sở) theo hình thức; tiền mặt theo
sổ so với tiền mặt đếm được, lưu chênh lệch và người đối soát.

**BR-22 Xem số tiền.** Vai trò không có `report.view` không nhận số tiền ở Tổng quan (máy chủ trả `null`).

## 5. Dữ liệu (SQLite, migration chỉ thêm)
`users`, `sessions`, `audit_log` (nhật ký: người, hành động, đối tượng, `meta.reason`), `settings`,
`menu_categories`, `menu_items` (giá một phần), `ingredients` (đơn vị, giá nhập, hao hụt %, nhà cung
cấp), `dish_norms` (món × nguyên liệu × định mức), `resources` (loại bếp / đội / xe, sức chứa, chi phí mỗi
tiệc), `customers`, `events` (mã, khách, giờ, số khách, số mâm, mâm dự phòng, mâm chốt, giá mâm, phụ phí,
giảm giá và lý do, mức cho giảm, hạn chốt, phí hủy, các mốc thời gian và người làm, `client_key`),
`event_menu` (chụp tên, giá món), `event_payments` (cọc / thanh toán / hoàn; tiền mặt / chuyển khoản /
thẻ), `event_assignments` (UNIQUE tiệc × nguồn lực, lý do phân vượt), `event_steps`, `event_incidents`
(mâm phát sinh / hao hụt / hỏng / thiếu; số lượng, thu thêm, chi phí), `event_costs`, `cash_closes`.

## 6. API chính (`/api/v1`)
| Phương thức | Đường dẫn | Quyền |
|---|---|---|
| GET | `/events?q&status&from&to&format=xlsx` | `event.view` |
| POST / PUT | `/events`, `/events/:id` | `event.manage` |
| POST | `/events/:id/discount` · `/contract` · `/confirm` · `/cancel` | `event.price` · `event.manage` · `event.manage` · `event.cancel` |
| POST | `/events/:id/payments` | `payment.process` |
| POST / DELETE | `/events/:id/assignments[/:aid]` | `assign.manage` |
| POST | `/events/:id/steps` · `/incidents` | `progress.update` |
| POST | `/events/:id/accept` · `/costs` · `/costs/estimate` · `/settle` | `cost.manage` |
| GET | `/events/:id/purchase`, `/purchase?from&to&format=xlsx` | `purchase.view` |
| GET | `/calendar?from&to`, `/dashboard` | `event.view` |
| GET | `/reports/profit`, `/reports/debts`, `/reports/close` (POST lưu) | `report.view` |
| CRUD | `/menu/categories`, `/menu/dishes`, `/ingredients` | `menu.manage` (GET: đăng nhập) |
| CRUD | `/resources` | `resource.manage` (GET: đăng nhập) |
| GET | `/stream` | SSE cập nhật tức thời |

## 7. In
`/print/event/:id?doc=quote|contract|settle` khổ A4: báo giá (thực đơn, giá mâm, cọc tối thiểu, VietQR số
tiền cọc còn thiếu khi đã khai báo BIN + số tài khoản), hợp đồng (điều khoản ở Cài đặt, chữ ký hai bên),
phiếu quyết toán (mâm chốt, mâm phát sinh, phát sinh, các lần thanh toán, còn lại). Kiểm thử trên trình
duyệt: `scripts/print-e2e.ts`.
