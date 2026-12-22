# Hướng dẫn trong ứng dụng (Product Tour / Onboarding)

Module `apps/web/src/onboarding/` chỉ người dùng từng bước ngay trên màn hình: hành trình liền mạch qua các màn
theo thứ tự công việc nhận và làm tiệc, checklist người mới, tour theo từng màn, trang **Hướng dẫn** để xem lại.
Chép từ HOLO POS (bản mẫu `D:/ai_code/pos_local/docs/onboarding.md`); phần chung giữ nguyên, chỉ thay
`adapter.ts`, `tours/index.ts`, `facts.ts`, `i18n.en.ts`, `routeEvent` trong `Provider.tsx`; `engine.ts` có thêm
phần xử lý màn chi tiết (xem mục *Màn chi tiết tiệc*); `registry.ts` chọn tour khớp đường dẫn cụ thể nhất
(`/events/` thắng `/events` ở `/events/<id>`).

## Nguyên tắc

- **Không đụng luồng nghiệp vụ**: không sửa server, API, service, DB. Trong giao diện chỉ thêm thuộc tính
  `data-tour="..."` (hoặc một `<div data-tour>` bọc ngoài), bọc `OnboardingProvider` ở `App.tsx`, mục menu
  **Hướng dẫn**, nút ❓ nổi, thẻ bật/tắt trong Cài đặt > Giao diện & ngôn ngữ và checklist ở Tổng quan.
- **Lỗi không lan ra app**: thành phần của module nằm trong ranh giới lỗi riêng (`Boundary.tsx`), bộ chạy bọc
  `try/catch`. Không tìm thấy phần tử của một bước (chờ tối đa 5 giây, bước `optional` 1,2 giây) thì bỏ bước đó.
- **Chạy offline**: Driver.js (MIT) cài qua npm, đóng gói cùng app, không dùng CDN.
- **Lưu trên máy**: trạng thái lưu `localStorage`, khóa `holo.onb.v1:catering:main:<userId>` (một cơ sở nên
  `storeId` cố định `main`). Không lưu gì trên server.
- **Lọc theo quyền**: mỗi tour khai báo `perms` giống quyền của menu (`Layout.tsx`); nhân viên chỉ thấy màn mình
  được dùng. Checklist chỉ hiện cho người có `settings.manage` (chủ cơ sở). Thiết lập lần đầu và Đăng nhập nằm
  ngoài Provider.
- **Tắt được**: công tắc ở trang Hướng dẫn hoặc Cài đặt > Giao diện & ngôn ngữ (lưu theo tài khoản trên máy đó).
  Tắt hẳn khi build: `VITE_HOLO_ONBOARDING=off pnpm build` (trang Hướng dẫn vẫn còn phần chữ).

## Hành trình của HOLO Catering

Hành trình `journey-full` "Hướng dẫn đầy đủ", theo thứ tự công việc (chuẩn bị → nhận tiệc → làm một tiệc →
lịch → mua nguyên liệu → báo cáo → tổng quan); màn không có quyền tự bỏ qua:

| # | Màn (tour) | Đường dẫn | Quyền |
| --- | --- | --- | --- |
| 1 | Bắt đầu (`welcome`) | `/guide` | mọi tài khoản |
| 2 | Cài đặt (`shop`) | `/settings` | `settings.manage` |
| 3 | Thực đơn (`menu`) | `/menu` | `menu.manage` |
| 4 | Bếp, đội, xe (`resources`) | `/resources` | `resource.manage` |
| 5 | Nhân viên (`users`) | `/users` | `users.manage` |
| 6 | Tiệc (`events`) | `/events` | `event.view` |
| 7 | Chi tiết tiệc (`event-detail`) | `/events` → `/events/<id>` | `event.view` |
| 8 | Lịch tiệc (`calendar`) | `/calendar` | `event.view` |
| 9 | Mua nguyên liệu (`purchase`) | `/purchase` | `purchase.view` |
| 10 | Báo cáo (`reports`) | `/reports` | `report.view` |
| 11 | Tổng quan (`dashboard`) | `/dashboard` | `event.view` |

Theo vai trò mặc định:

- Chủ cơ sở: cả 11 màn; hành trình **tự hiện** lần đầu đăng nhập (`autoStartRoles: ['owner']`).
- Quản lý: Bắt đầu → Thực đơn → Bếp, đội, xe → Tiệc → Chi tiết tiệc → Lịch tiệc → Mua nguyên liệu → Báo cáo → Tổng quan.
- Kinh doanh, Đội phục vụ: Bắt đầu → Tiệc → Chi tiết tiệc → Lịch tiệc → Tổng quan.
- Bếp: Bắt đầu → Tiệc → Chi tiết tiệc → Lịch tiệc → Mua nguyên liệu → Tổng quan.
- Kế toán: Bắt đầu → Tiệc → Chi tiết tiệc → Lịch tiệc → Mua nguyên liệu → Báo cáo → Tổng quan.

Nhân viên không tự hiện hành trình: mở ở mục menu **Hướng dẫn** ("Xem toàn bộ từ đầu") hoặc nút ❓.

**Checklist 6 việc** (Tổng quan + trang Hướng dẫn, chủ cơ sở), tính từ dữ liệu thật qua API GET có sẵn:
thông tin cơ sở có SĐT hoặc địa chỉ (`GET /shop`), có món (`GET /menu/dishes`), có bếp / đội / xe
(`GET /resources`), có tài khoản nhân viên (`GET /users` > 1), *nhận tiệc đầu tiên* và *ký hợp đồng tiệc đầu
tiên* (`GET /events?status=all`: có tiệc; có tiệc không ở Báo giá / Đã hủy). Bấm một việc chạy tour của việc đó.

### Màn chi tiết tiệc

Màn chi tiết (`/events/<id>`) chỉ mở được từ một tiệc cụ thể. Cách làm:

- Bước đầu của tour ở danh sách tiệc (`route: '/events'`, chỉ vào `events-list`) và chờ người dùng bấm một tiệc:
  `advanceWhen: { appear: 'event-actions' }`. Không dùng `advanceWhen.route` (đổi đường dẫn xảy ra trước khi dữ
  liệu tải xong).
- Các bước ở màn chi tiết khai báo route `'/events/'` (kết thúc bằng `/`) và là bước `optional`.
- `engine.ts` (phần thêm so với HOLO POS, đánh dấu `HOLO Catering` trong chú thích): bước có route kết thúc `/` mà
  người dùng chưa ở màn đó thì **bỏ qua, không chuyển trang**; lúc vào màn các bước đó không tính vào
  "Bước x/y"; khi người dùng mở tiệc, các bước của màn đó được tính lại.
- Người dùng bấm "Tiếp" thay vì bấm tiệc: hướng dẫn sang màn kế ngay.

## Cách hoạt động (chung với HOLO POS)

- **Hành trình liền mạch** (`JOURNEYS`, hiện có `journey-full` "Hướng dẫn đầy đủ"): chuỗi tour theo thứ tự
  nghiệp vụ (bảng ở trên). Mỗi tour là một "màn"; tour vẫn chạy lẻ được.
  - Bước cuối của mỗi màn có nút **"Tiếp: <màn kế> →"** (chuyển màn, chờ vẽ xong rồi chạy tiếp); **"Trước"** ở bước
    đầu màn quay về bước cuối màn trước; **"Bỏ qua"** hoặc ✕ dừng cả hành trình.
  - Bộ đếm **"Màn 3/11 · Bước 2/4"**. Bước bị bỏ (vd. bước Nhận tiệc mới khi tài khoản không có quyền nhận tiệc) **không tính** vào bộ đếm,
    và nút ở bước trước nó ghi đúng "Tiếp: <màn kế> →" / "Xong".
  - Màn tài khoản không có quyền bị bỏ khỏi chuỗi (đội phục vụ: Bắt đầu → Tiệc → Chi tiết tiệc → Lịch tiệc → Tổng quan). Màn lỗi hoặc thiếu hết phần tử
    được bỏ qua, hành trình đi tiếp màn kế, không dừng.
  - Tự hiện ~1 giây sau khi chủ cơ sở (`autoStartRoles: ['owner']` của hành trình) đăng nhập lần đầu. Đóng
    giữa chừng cũng tính là đã xem (không tự hiện lại) nhưng **lưu chỗ dừng** (màn + bước, `state.resume`).
  - Trang Hướng dẫn: **"Xem toàn bộ từ đầu"** và **"Tiếp tục từ chỗ dừng"** (hiện khi có chỗ dừng, ghi "Đang dừng ở:
    <màn>"). Xem hết thì xóa chỗ dừng. Bước đã lưu không còn trên thiết bị này (vd. bước chỉ có trên máy tính) thì
    tiếp ở bước sau đó; màn không còn quyền thì chạy từ đầu.
- **Nút ❓** trên màn thuộc hành trình mở menu: **"Từ màn này đến hết"** (chạy hành trình từ màn đang xem), **"Chỉ màn này"**, "Tất cả hướng dẫn".
  Màn không thuộc hành trình mà có tour thì chạy tour đó; không có tour thì mở trang Hướng dẫn.
- Hộp giữa màn hình (bước không có `target`) có nền mờ phía sau (`body.holo-tour-center`).
- Checklist: đọc lại khi đổi màn (tối đa 4 giây/lần) và khi quay lại cửa sổ; thu gọn / ẩn được, mở lại ở trang Hướng dẫn.
- **Xem lại**: (a) nút ❓ — nổi ở góc dưới phải mọi màn; (b) trang **Hướng dẫn** (mục menu dưới Cài đặt): thẻ hành trình như trên, rồi
  từng màn riêng lẻ mà tài khoản được xem, ✓ Đã xem / Mới / Có cập nhật, nút Xem / Xem lại, nút "Hiện lại hướng dẫn cho
  người mới" (xóa trạng thái đã xem, hiện lại checklist), công tắc bật/tắt, và nội dung
  `docs/HUONG-DAN-NHANH.txt`; (c) bấm việc trong checklist.
- **Có gì mới**: tour có `whatsNewVersion`. Lần đầu mở app sau khi số phiên bản (`package.json`) tăng qua mốc đó,
  tour hiện một lần. Người dùng mới (chưa từng mở app) không thấy — họ xem hành trình đầy đủ.
- **Tour nhiều màn**: bước có `route` khác màn hiện tại thì chuyển màn rồi chờ phần tử.
- **Chuyển bước theo thao tác**: `advanceWhen: { appear: 'menu-form' }` (phần tử xuất hiện) hoặc
  `{ route: '/menu' }` (đã sang màn). Bộ chạy tự kiểm tra mỗi 300 ms, không chèn lệnh vào hàm nghiệp vụ.

## Thêm một tour

1. Gắn `data-tour="ten-moi"` vào phần tử trong JSX (phần tử có khung hiển thị; với component không nhận
   thuộc tính lạ thì bọc một `<div data-tour="...">`). Cùng tên có thể gắn ở cả bố cục máy tính và điện thoại:
   bộ chạy lấy phần tử **đang hiện** đầu tiên. `target` cũng nhận mảng tên để dự phòng
   (vd. `['nav-main', 'nav-mobile-menu']`).
2. Thêm `TourDef` vào `tours/index.ts`:

   ```ts
   const promotions: TourDef = {
     id: 'promotions',
     title: 'Khuyến mãi',
     summary: 'Tạo mã giảm giá.',
     routes: ['/promotions'],          // nút ❓ ở màn này chạy tour
     perms: ['promotions.read'],       // ai được thấy
     steps: [
       { target: 'promotions-add', route: '/promotions', title: 'Thêm khuyến mãi', body: '...', side: 'bottom' },
       { target: 'customer-form', optional: true, title: '...', body: '...' },
     ],
   };
   ```

   Trường của bước: `target`, `route`, `title`, `body`, `side`, `optional` (bước có điều kiện, thiếu không
   báo lỗi), `device: 'desktop' | 'mobile'`, `advanceWhen`. Sửa nội dung lớn: tăng `version` của tour để người
   đã xem thấy nhãn "Có cập nhật".
3. Thêm bản dịch tiếng Anh cho mọi câu vào `i18n.en.ts` (test báo câu thiếu).
4. Muốn tour nằm trong hành trình: đặt `screen: 'Tên màn ngắn'` (hiện ở nút "Tiếp: Tên màn →"; thiếu thì dùng
   `title`) và thêm `id` vào `tourIds` của hành trình trong `tours/index.ts`, đúng vị trí theo thứ tự nghiệp vụ:

   ```ts
   export const FULL_JOURNEY: JourneyDef = {
     id: 'journey-full',
     title: 'Hướng dẫn đầy đủ',
     summary: '...',
     tourIds: ['welcome', 'shop', 'menu', 'resources', 'users', 'events', 'event-detail', 'calendar', 'purchase', 'reports', 'dashboard'],
     autoStartRoles: ['owner'],
   };
   ```

   Hành trình khác (vd. cho đội phục vụ) là một `JourneyDef` nữa trong `JOURNEYS`. Bước đầu của tour nên có `route`
   (để chạy từ màn khác thì chuyển màn được); tour trong hành trình không cần `autoStartRoles` riêng.
5. `TZ=UTC pnpm test` (kiểm tra tĩnh selector + bản dịch), rồi chạy `scripts/tour-e2e.ts` trên app đang chạy.

**Tour Có gì mới** cho bản mới: thêm `TourDef` với `whatsNewVersion: 'x.y.z'` (bằng số phiên bản sẽ phát hành),
bước đầu không có `target` (hộp giữa màn hình), các bước sau chỉ vào tính năng mới.

## Kiểm thử

```bash
TZ=UTC pnpm test        # gồm apps/web/src/onboarding/onboarding.test.ts
pnpm typecheck && pnpm lint && pnpm build

# Trên app đang chạy (Edge hoặc Chrome có sẵn trên máy; tài khoản thử, không dùng dữ liệu thật):
CA_E2E_URL=http://127.0.0.1:48380 CA_E2E_USER=<chủ cơ sở> CA_E2E_PASS=<mk> \
CA_E2E_USER2=<kinh doanh> CA_E2E_PASS2=<mk> CA_E2E_SHOTS=./tour-shots node scripts/tour-e2e.ts
```

Kịch bản e2e báo lỗi (thoát mã 1) nếu phần tử `data-tour` của một bước không có trên màn hình tương ứng
(trừ bước `optional`), nếu tour không hiện popover, hoặc còn lớp phủ sau bước cuối. Với hành trình, nó báo lỗi
nếu thứ tự màn khác `journeySegments` theo quyền, số "Màn x/y" sai, bộ đếm bước vượt tổng, "Trước" ở đầu màn 2
không về cuối màn 1, "Bỏ qua" không dừng, "Tiếp tục từ chỗ dừng" mở sai bước, hoặc ❓ > "Từ màn này đến hết" ở màn
giữa không đi đúng tới hết. Thêm phần **mở tiệc thật**: chạy tour Chi tiết tiệc, bấm một tiệc trong danh sách, kiểm
tra hướng dẫn tự đi tiếp vào màn chi tiết (không bấm thao tác nào). Cần ít nhất một tiệc đang làm; không có thì
kịch bản ghi lưu ý và bỏ qua phần màn chi tiết. Kịch bản không ghi dữ liệu (chỉ đăng nhập).

## Giới hạn hiện tại

- Trạng thái lưu theo máy: đổi máy/trình duyệt thì hành trình hiện lại và mất chỗ dừng (không sửa server).
- Chưa có tour "Có gì mới"; thêm khi phát hành bản sau (xem mục Thêm một tour).
- Hai việc checklist về đơn / thanh toán suy từ số liệu hôm nay (chưa có API lịch sử đơn), xem ở trên.
- Hướng dẫn dạng chữ (`docs/HUONG-DAN-NHANH.txt`) chỉ có tiếng Việt.
