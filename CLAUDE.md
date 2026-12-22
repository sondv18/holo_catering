# HOLO Catering — ghi chú cho Claude

- Phần mềm quản lý nấu cỗ, tiệc lưu động: lõi **tiệc — thực đơn & định mức — kế hoạch mua — phân công & thực hiện — tiền**. Trạng thái tiệc `quote → contract → confirmed → done → settled` (hoặc `cancelled`). Nghiệp vụ và mã quy tắc BR-01…BR-22 ở `docs/02-dac-ta.md`; test đặt tên theo mã BR (`tests/catering.test.ts`, `packages/shared/src/shared.test.ts`).
- Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite 7 + Tailwind 4), `packages/shared` (alias `@ca/shared`). Dựng từ khuôn HOLO Eat theo `D:/ai_code/content_holoai/docs/KHUON-DU-AN.md`.
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (dạng `D:/` không chạy trong Git Bash).
- Kiểm tra trước khi commit: `pnpm typecheck && pnpm lint && TZ=UTC pnpm test && pnpm build`.
- Cổng: máy chủ 48380, Vite 48381. Cookie phiên `casid`; localStorage `ca.*`; biến môi trường `CA_*`.
- Giao diện tiếng Việt qua `t()`; câu mới phải có bản tiếng Anh: `node scripts/i18n.mjs missing` rồi `merge`. Nhãn động (trạng thái, bước, vai trò, loại tiệc) kiểm ở `tests/i18n.test.ts`; lỗi máy chủ ở `tests/server-messages.test.ts`.
- Mọi route API nằm trong `apps/server/src/http/routes.ts`; kiểm quyền bằng `requirePerm` theo bảng `packages/shared/src/roles.ts`; menu theo `packages/shared/src/pages.ts` (`tests/access.test.ts`).
- Nghiệp vụ tiệc ở `apps/server/src/app/events.ts`; công thức thuần (giá mâm, mâm tính tiền, cọc, trùng giờ, định mức) ở `packages/shared/src/catering.ts`.
- Tiền lưu số nguyên đồng. Thời gian lưu mili-giây UTC; ngày theo múi giờ cơ sở (`shop.timezone`). Test chạy được với `TZ=UTC`.
- Sửa / giảm giá / hủy / chốt quá hạn / phân công trùng: lưu lý do vào `audit_log.meta.reason` (thẻ Lịch sử).
- Chống gửi trùng: cột `client_key` UNIQUE + `seenKey()`.
- Migration chỉ thêm mới trong `db/migrations.ts`, không sửa migration đã phát hành.
- Máy chủ đọc `index.html` một lần lúc khởi động: build lại web thì phải khởi động lại máy chủ.
- Dữ liệu mẫu chạy thử: `scripts/seed-demo.mjs` (mật khẩu chủ qua biến môi trường, không in ra).
- Không font-weight 800; tiếng Việt không bọc trong dấu nháy kép; không nhúng khóa / mật khẩu mặc định.
