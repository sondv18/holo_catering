# HOLO Catering

Phần mềm quản lý **dịch vụ nấu cỗ, tiệc lưu động**: lịch tiệc, số mâm và số khách, thực đơn, báo giá, hợp đồng, đặt cọc, chốt số lượng trước hạn, định mức nguyên liệu và kế hoạch mua, phân công bếp / đội phục vụ / xe, mâm phát sinh, quyết toán, lãi từng tiệc, cảnh báo trùng lịch. Chạy trên máy Windows không cần mạng (điện thoại, máy tính bảng của đội vào qua Wi-Fi) hoặc trên VPS gắn tên miền.

Giấy phép: GPL-3.0-or-later. Cùng khuôn với HOLO POS, HOLO Eat và HOLO Content.

## Một tiệc đi qua phần mềm

```
Nhận tiệc (báo giá) → thu cọc → ký hợp đồng → phân công bếp, đội, xe → chốt số lượng trước hạn
→ mua nguyên liệu theo định mức → sơ chế, nấu, giao, phục vụ, thu hồi dụng cụ → nghiệm thu → quyết toán → lãi
```

Năm lõi: tiệc — thực đơn và định mức — kế hoạch mua — phân công và thực hiện — tiền. Mọi sửa đổi sau hợp đồng, giảm giá, hủy tiệc, chốt quá hạn, phân công trùng lịch phải ghi lý do và lưu lịch sử. Đặc tả và quy tắc BR-01…BR-22: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1.0 (MVP): nhận tiệc, báo giá in A4 kèm VietQR tiền cọc, hợp đồng, thu cọc / thanh toán / hoàn tiền, chốt số lượng, giảm giá và hủy có lý do, thực đơn + nguyên liệu + định mức, kế hoạch mua nguyên liệu, bếp / đội / xe và chặn trùng giờ, lịch tiệc theo tháng, các bước thực hiện, mâm phát sinh, hao hụt, nghiệm thu, chi phí, quyết toán, công nợ, báo cáo lãi từng tiệc, đối soát cuối ngày, xuất Excel; vai trò Chủ cơ sở / Quản lý / Kinh doanh / Bếp / Đội phục vụ / Kế toán; giao diện sáng/tối, đổi màu, menu ngang/dọc, tiếng Việt/English, tour hướng dẫn; bản Windows (launcher, bộ cài), bản VPS (Docker + Caddy).

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48380 (tsx watch) + giao diện Vite :48381
pnpm typecheck && pnpm lint && pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
CA_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ cơ sở.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_catering/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `CA_DATA_DIR` | Thư mục dữ liệu (`catering.db`, `secret.key`, log) | `%LOCALAPPDATA%\CateringHoloAI\data` hoặc `~/.local/share/CateringHoloAI/data` |
| `CA_PORT` | Cổng | 48380 (chế độ máy tự tìm cổng trống) |
| `CA_WEB_DIR` | Thư mục giao diện đã build | — |
| `CA_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `CA_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `CA_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `CA_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `CA_HOST`, `CA_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `CA_SECURE_COOKIE`, `CA_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `CA_BACKUP_DIR`, `CA_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Catering được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
