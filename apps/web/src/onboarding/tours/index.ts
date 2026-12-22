// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Catering. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
//
// Màn Chi tiết tiệc (/events/<id>) chỉ mở được từ một tiệc cụ thể: bước của màn này khai báo route kết thúc bằng '/'
// ('/events/'). Bước trước chỉ vào danh sách tiệc và chờ người dùng bấm một tiệc (advanceWhen.appear).
// Người dùng bấm "Tiếp" mà chưa mở tiệc thì engine bỏ qua các bước đó, không chuyển trang.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Catering',
  screen: 'Bắt đầu',
  summary: 'Làm quen menu, nút trợ giúp và cách xem lại hướng dẫn.',
  routes: ['/guide'],
  steps: [
    {
      title: 'Chào mừng đến HOLO Catering',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn bạn được dùng, theo thứ tự công việc nhận và làm tiệc. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Các màn của phần mềm: tổng quan, tiệc, lịch tiệc, mua nguyên liệu, thực đơn, bếp đội xe, báo cáo... Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const shop: TourDef = {
  id: 'shop',
  title: 'Thông tin cơ sở và quy định nhận tiệc',
  screen: 'Cài đặt',
  summary: 'Tên, địa chỉ, tài khoản nhận chuyển khoản; cọc tối thiểu, hạn chốt số lượng, số mâm tối đa một ngày.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin cơ sở',
      body: 'Điền tên, địa chỉ, số điện thoại; các thông tin này in trên báo giá và hợp đồng. Múi giờ dùng để tính ngày của tiệc; để trống thì theo giờ của máy chạy phần mềm.',
      side: 'bottom',
    },
    {
      target: 'settings-bank',
      title: 'Tài khoản nhận chuyển khoản',
      body: 'Nhập mã BIN ngân hàng (6 số theo chuẩn VietQR), số tài khoản và tên chủ tài khoản. Báo giá in ra có mã QR đúng số tiền cọc.',
      side: 'bottom',
    },
    {
      target: 'settings-rules',
      title: 'Quy định nhận tiệc',
      body: 'Số khách mỗi mâm, tỷ lệ cọc để ký hợp đồng, hạn chốt số lượng, mức cho giảm mâm khi chốt, khoảng đệm khi xét trùng lịch và số mâm tối đa nhận một ngày.',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu thay đổi',
      body: 'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const menu: TourDef = {
  id: 'menu',
  title: 'Thực đơn và định mức',
  screen: 'Thực đơn',
  summary: 'Nhóm món, món, giá một phần trên mâm, nguyên liệu và định mức để lập kế hoạch mua.',
  routes: ['/menu'],
  perms: ['menu.manage'],
  steps: [
    {
      target: 'menu-tabs',
      route: '/menu',
      title: 'Món, nhóm món, nguyên liệu',
      body: 'Tạo nhóm món (Khai vị, Món chính, Tráng miệng...) và danh mục nguyên liệu kèm giá nhập, tỷ lệ hao hụt khi sơ chế.',
      side: 'bottom',
    },
    {
      target: 'menu-add',
      route: '/menu',
      title: 'Thêm món',
      body: 'Mỗi món có giá cho một phần trên một mâm và định mức nguyên liệu cho một phần. Phần mềm dùng định mức để tính giá vốn và kế hoạch mua nguyên liệu cho từng tiệc.',
      side: 'left',
    },
  ],
};

const resources: TourDef = {
  id: 'resources',
  title: 'Bếp, đội phục vụ, xe',
  screen: 'Bếp, đội, xe',
  summary: 'Khai báo bếp, đội phục vụ, xe chở để phân công cho tiệc.',
  routes: ['/resources'],
  perms: ['resource.manage'],
  steps: [
    {
      target: 'resources-add',
      route: '/resources',
      title: 'Thêm bếp, đội, xe',
      body: 'Ghi sức chứa (số mâm nấu được, số người, số mâm chở được) và chi phí mỗi tiệc. Khi phân công, phần mềm chặn phân một đội hay một xe cho hai tiệc trùng giờ.',
      side: 'left',
    },
  ],
};

const users: TourDef = {
  id: 'users',
  title: 'Nhân viên',
  screen: 'Nhân viên',
  summary: 'Tạo tài khoản cho quản lý, kinh doanh, bếp, đội phục vụ, kế toán.',
  routes: ['/users'],
  perms: ['users.manage'],
  steps: [
    {
      target: 'users-add',
      route: '/users',
      title: 'Thêm tài khoản',
      body: 'Mỗi người một tài khoản đăng nhập. Chọn vai trò: quản lý, kinh doanh, bếp, đội phục vụ hay kế toán; mỗi vai trò chỉ thấy các màn và nút của mình.',
      side: 'left',
    },
    {
      target: 'users-list',
      optional: true,
      title: 'Danh sách nhân viên',
      body: 'Xem ai đăng nhập gần nhất. Người nghỉ việc thì bấm "Sửa", bỏ chọn "Đang hoạt động" để khóa tài khoản, lịch sử vẫn giữ nguyên.',
      side: 'top',
    },
  ],
};

const events: TourDef = {
  id: 'events',
  title: 'Nhận tiệc và báo giá',
  screen: 'Tiệc',
  summary: 'Danh sách tiệc, tìm kiếm, lọc, xuất Excel; nhận tiệc mới với số mâm và thực đơn.',
  routes: ['/events'],
  perms: ['event.view'],
  steps: [
    {
      target: 'events-new',
      route: '/events',
      optional: true,
      title: 'Nhận tiệc mới',
      body: 'Nhập khách, giờ, địa điểm, số khách (phần mềm gợi ý số mâm), chọn món cho mỗi mâm, yêu cầu ăn kiêng và thiết bị. Tiệc mới ở trạng thái Báo giá.',
      side: 'left',
    },
    {
      target: 'events-filter',
      route: '/events',
      title: 'Tìm và lọc',
      body: 'Tìm theo mã, tên tiệc, khách, điện thoại; lọc theo trạng thái và khoảng ngày. Nút Xuất Excel tải đúng danh sách đang lọc.',
      side: 'bottom',
    },
  ],
};

const eventDetail: TourDef = {
  id: 'event-detail',
  title: 'Làm một tiệc từ đầu đến cuối',
  screen: 'Chi tiết tiệc',
  summary: 'Thu cọc, ký hợp đồng, chốt số lượng, phân công, thực hiện, nghiệm thu, quyết toán.',
  routes: ['/events/'],
  perms: ['event.view'],
  steps: [
    {
      target: 'events-list',
      route: '/events',
      title: 'Mở một tiệc',
      body: 'Bấm vào một tiệc trong danh sách để mở chi tiết. Hướng dẫn tự đi tiếp khi tiệc mở ra.',
      side: 'top',
      advanceWhen: { appear: 'event-actions' },
    },
    {
      target: 'event-pipeline',
      route: '/events/',
      optional: true,
      title: 'Các bước của một tiệc',
      body: 'Báo giá → Hợp đồng (đã thu đủ cọc) → Chốt số lượng (trước hạn) → Nghiệm thu (sau khi phục vụ) → Quyết toán. Mỗi thao tác lưu người làm, thời điểm và lý do.',
      side: 'bottom',
    },
    {
      target: 'event-actions',
      route: '/events/',
      optional: true,
      title: 'Nút theo trạng thái',
      body: 'Nút đổi theo trạng thái tiệc và quyền của bạn: ký hợp đồng, chốt số lượng, nghiệm thu, quyết toán, in báo giá hoặc hợp đồng, hủy tiệc có lý do.',
      side: 'bottom',
    },
    {
      target: 'event-money',
      route: '/events/',
      optional: true,
      title: 'Tiền tiệc',
      body: 'Giá mâm nhân số mâm, phụ phí, giảm giá, đã cọc, còn phải thu. Khách chốt giảm mâm quá mức cho phép thì vẫn tính theo mức tối thiểu.',
      side: 'left',
    },
    {
      route: '/events/',
      optional: true,
      title: 'Các thẻ của tiệc',
      body: 'Thu tiền: cọc, thanh toán, hoàn tiền. Phân công: bếp, đội, xe (chặn trùng giờ). Thực hiện: sơ chế, nấu, kiểm tra, giao, phục vụ, thu hồi dụng cụ; mâm phát sinh, hao hụt, thiếu hỏng. Chi phí & lãi. Nguyên liệu cần mua. Lịch sử thao tác.',
    },
  ],
};

const calendar: TourDef = {
  id: 'calendar',
  title: 'Lịch tiệc',
  screen: 'Lịch tiệc',
  summary: 'Xem tiệc theo tháng, số mâm mỗi ngày, cảnh báo trùng lịch.',
  routes: ['/calendar'],
  perms: ['event.view'],
  steps: [
    {
      target: 'calendar-grid',
      route: '/calendar',
      title: 'Lịch theo tháng',
      body: 'Mỗi ô là một ngày: các tiệc, giờ, số mâm, bếp đội xe đã phân. Ngày nhận quá số mâm tối đa tô đỏ; tiệc dùng chung đội hay xe trùng giờ có viền đỏ.',
      side: 'top',
    },
  ],
};

const purchase: TourDef = {
  id: 'purchase',
  title: 'Kế hoạch mua nguyên liệu',
  screen: 'Mua nguyên liệu',
  summary: 'Gộp nguyên liệu cần mua cho các tiệc trong khoảng ngày theo định mức.',
  routes: ['/purchase'],
  perms: ['purchase.view'],
  steps: [
    {
      target: 'purchase-range',
      route: '/purchase',
      title: 'Chọn khoảng ngày',
      body: 'Chọn các ngày có tiệc. Phần mềm cộng định mức món × số mâm chốt (hoặc hợp đồng) + dự phòng + phát sinh, cộng hao hụt, gộp theo nguyên liệu. Xuất Excel để gửi nhà cung cấp.',
      side: 'bottom',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Lãi từng tiệc, công nợ khách, đối soát tiền cuối ngày.',
  routes: ['/reports'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-tabs',
      route: '/reports',
      title: 'Ba loại báo cáo',
      body: 'Lãi từng tiệc: doanh thu trừ nguyên liệu, nhân công, vận chuyển, hao hụt. Công nợ: khách còn nợ hoặc phải hoàn. Đối soát cuối ngày: tiền thu theo hình thức, so tiền mặt đếm được với sổ.',
      side: 'bottom',
    },
  ],
};

const dashboard: TourDef = {
  id: 'dashboard',
  title: 'Tổng quan',
  screen: 'Tổng quan',
  summary: 'Việc cần làm để bắt đầu, tiệc sắp tới, tiệc sắp hết hạn chốt, cảnh báo trùng lịch.',
  routes: ['/dashboard'],
  perms: ['event.view'],
  steps: [
    {
      target: 'onb-checklist',
      route: '/dashboard',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'dash-stats',
      route: '/dashboard',
      title: 'Số tiệc theo trạng thái',
      body: 'Số tiệc đang báo giá, đã ký, đã chốt, chờ quyết toán. Người xem được báo cáo thấy thêm tiền thu tháng này, lãi và công nợ.',
      side: 'bottom',
    },
    {
      target: 'dash-upcoming',
      optional: true,
      title: 'Tiệc sắp tới',
      body: 'Các tiệc 15 ngày tới. Phía trên là tiệc sắp hết hạn chốt số lượng và tiệc chưa phân bếp, đội, xe để xử lý trước.',
      side: 'top',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, shop, menu, resources, users, events, eventDetail, calendar, purchase, reports, dashboard];

/**
 * Hành trình đầy đủ theo thứ tự công việc: chuẩn bị (cài đặt, thực đơn, bếp đội xe, nhân viên) → nhận tiệc →
 * làm một tiệc → lịch → mua nguyên liệu → báo cáo → tổng quan. Màn người dùng không có quyền thì tự bỏ qua.
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn, từ cài đặt, thực đơn, bếp đội xe tới nhận tiệc, làm tiệc, lịch, mua nguyên liệu và báo cáo.',
  tourIds: ['welcome', 'shop', 'menu', 'resources', 'users', 'events', 'event-detail', 'calendar', 'purchase', 'reports', 'dashboard'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ cơ sở, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin cơ sở', tourId: 'shop', fact: 'shopInfo' },
  { id: 'menu', title: 'Tạo thực đơn', tourId: 'menu', fact: 'hasMenuItem' },
  { id: 'resources', title: 'Khai báo bếp, đội, xe', tourId: 'resources', fact: 'hasResource' },
  { id: 'staff', title: 'Tạo tài khoản nhân viên', tourId: 'users', fact: 'hasStaff' },
  { id: 'first-event', title: 'Nhận tiệc đầu tiên', tourId: 'events', fact: 'hasEvent' },
  { id: 'first-contract', title: 'Ký hợp đồng tiệc đầu tiên', tourId: 'event-detail', fact: 'hasContract' },
];

/** Quyền cần có để thấy checklist người mới (chủ cơ sở). */
export const CHECKLIST_PERM = 'settings.manage';
