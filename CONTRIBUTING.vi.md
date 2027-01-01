# Đóng góp vào delcc

Đọc file này trước khi mở PR. delcc nhỏ, có cá tính rõ, và chạy trên kỷ luật
gate nghiêm ngặt — thay đổi không qua được các gate dưới đây sẽ không được
merge, và thay đổi "lách" gate sẽ bị revert. Giấy phép là **PolyForm
Noncommercial 1.0.0**: khi đóng góp, bạn chấp nhận công việc của mình được phân
phối dưới giấy phép đó (xem README §giấy phép).

## Chuẩn bị

- Node 22 LTS ≥ 22.13.0 hoặc Node ≥ 24.0.0 (các bộ test dựa trên VM cần `--experimental-vm-modules` trên một
  số bản Node — lệnh dưới đây đã kèm flag; giữ nguyên)
- Rust ≥ 1.90.0 + điều kiện tiên quyết của Tauri v2 cho hệ điều hành của bạn
  (Windows: WebView2 + MSVC — xem [BUILDING.vi.md](docs/BUILDING.vi.md))
- `npm ci` (không phải `npm install`) để cây thư mục tái lập được

## Các layout

`DELCC_LAYOUT` chọn lane UI lúc biên dịch: `tmath` (mặc định, nhánh người dùng
đang chạy), `baseplate` (UI tab gốc), hoặc `wip` (bản thử nghiệm tham chiếu).
Cả ba phải qua gate; từ điển i18n dùng chung cho
mọi lane. Thứ tự build quan trọng: **frontend (`vite build`) trước cargo** —
macro Rust `generate_context!` nhúng `../dist`, và sẽ lỗi khó hiểu nếu thư mục
đó vắng mặt hoặc đang ghi dở.

## Bộ gate (chạy hết, lấy exit code thật)

Dùng `npm run check` cho chuỗi frontend/build/browser/npm audit local, hoặc
`npm run check:native` để thêm RustSec và native locked. Xem [hướng dẫn build](docs/BUILDING.vi.md#bộ-test)
về công cụ cần cài cùng ma trận platform/feature và smoke opt-in riêng của CI.
Vulnerability RustSec chặn CI main/PR và evidence build; notice bảo trì vẫn hiển thị.

```
node scripts/check-runtime.mjs
npx tsc --noEmit
npm run lint
npm run format:check
node --test scripts/test-app-updates.mjs
node scripts/test-legacy-ui.mjs
node scripts/test-settings-ui.mjs
node scripts/lint-i18n.mjs
node scripts/lint-versions.mjs
node --experimental-vm-modules scripts/test-tmath-md.mjs
node --experimental-vm-modules tools/verify-session-integrity.mjs
node --test scripts/security-markup.test.mjs
node --test scripts/test-audit-infra.mjs
node --experimental-vm-modules scripts/test-audit-shared.mjs
node --experimental-vm-modules scripts/test-audit-frontend.mjs
node scripts/test-audit-frontend-graph.mjs
npx vite build
node scripts/test-dist-closure.mjs
node scripts/test-tmath-statement.mjs   # browser, fixture ngoại tuyến, Chrome hệ thống
node scripts/test-profile-ui.mjs        # link profile và cài đặt cập nhật tự nguyện
node scripts/test-audit-workspace.mjs   # trạng thái workspace, bài tập và cộng đồng
node scripts/test-tmath-boot.mjs        # browser, đường boot thật
node scripts/test-tmath-editor.mjs      # browser, tải font và vị trí caret khi gõ
node scripts/test-audit-mermaid.mjs    # math Mermaid + chuyển Excalidraw, ngoại tuyến
node scripts/test-tmath-tools.mjs       # browser, panel công cụ (5 khối)
npm audit --omit=dev --audit-level=high  # chặn high/critical production; lỗi dịch vụ là thất bại
# với thay đổi Rust:
cargo test --locked -j 2                         # trong src-tauri/
cargo clippy --locked -j 2 --all-targets -- -D warnings  # warning là lỗi
```

Tuyệt đối đừng tin exit code sau đường ống (`cmd | tail; echo $?` trả về exit
của *tail*). Redirect vào file rồi đọc file.

- `lint-i18n` — mỗi khoá chuỗi UI phải tồn tại ở **cả en-US, vi-VN và zh-CN**
  lẫn interface `Dict` trong `src/i18n/index.ts`. Ba locale, không phải hai.
- `lint-versions` — `package.json`, `src-tauri/Cargo.toml`,
  `src-tauri/tauri.conf.json` phải cùng mang phiên bản máy `X.Y.Z-tag`, và
  heading "Tính năng hiện có" ở cả hai file README phải mang đúng tên release
  dạng người-đọc tương ứng (kiểu `v0.2.23a-alpha`). Bump phiên bản = cập nhật
  đủ 7 file — gồm cả hai lock file (`Cargo.lock`, `package-lock.json`), điểm
  ra mất hay gần nhất.
- `security-markup` — canh doctrine escape-first. Nếu thay đổi đụng vào các
  điểm chèn HTML, mở rộng bộ test trong cùng pass. `text(key, vars)` nhận biến thô và escape đúng một lần; setter `textContent`/title/ARIA dùng `t()`.

Policy advisory dùng ngưỡng high/critical production tường minh, không khẳng định baseline lịch sử. CI kiểm tra định dạng báo cáo và exit code thật; low/moderate vẫn phải được review. Bằng chứng build/phát hành và giới hạn publisher: [RELEASE-VERIFICATION.vi.md](docs/RELEASE-VERIFICATION.vi.md).

## Kiểu commit

Một vấn đề mỗi commit khi có thể. Prefix:

- `fix:` — sửa lỗi (ghi triệu chứng, và nguyên nhân nếu biết)
- `feat:` — hành vi mới
- `docs:` — chỉ tài liệu
- `release:` — bump phiên bản + artifact phát hành

## Tóm tắt doctrine (bản ngắn — toàn văn trong SUCCESSION.md)

1. **Thẳng thắn hơn bóng bẩy**: không nút giả, không luồng dựng phông, không
   cắt ngắn im lặng; tính năng không hoàn thành nổi một cách trung thực thì
   để ngoài và ghi vào phần hạn chế.
2. **Máy của người dùng là của người dùng**: Run trên Windows dùng token
   LOW-integrity hạn chế ghi file; vẫn có thể đọc file và dùng mạng. Compile/debug và
   worker phân tán chạy với quyền của chính người dùng; không thứ gì gọi về nhà
   ngoài API của sàn, profile công khai của sàn, gravatar.com (avatar công khai
   đã validate), GitHub Releases (kiểm tra update), cùng ảnh/embed đã kê trong SECURITY.md. Mọi lượt gọi mạng mới đồng nghĩa cập nhật SECURITY.md
   **trong cùng pass**.
3. **Escape-first ở mọi nơi**: giá trị nội suy đi qua `esc()`; URL đi qua
   `safeUrl`; embed chỉ YouTube; DOMPurify là cổng cuối, không phải cổng duy nhất.
4. **Dữ liệu cục bộ là dữ liệu không tin**: mọi thứ nạp từ localStorage đều
   được kiểm chứng hình dạng và giới hạn. Đừng tin một id đã lưu.
5. **Token không bao giờ xuất hiện trong log, commit, hay tài liệu.**
6. **Hợp đồng API là chỉ-đọc**: không bịa endpoint; đối chiếu với spec sống
   (`https://oj.tmathcoding.vn/api/v3/openapi.json`).

## Những gì nằm ngoài repo này (private có chủ đích)

Sổ cái của maintainer (`todo.md`, `states.md`), bản mirror tài liệu API
(`../docs/api-docs.md`, `../tools/openapi-frontend.json`), và khu staging phát
hành là workspace riêng. Nếu tài liệu ở đây nhắc tới chúng, coi spec OpenAPI
sống là chuẩn công khai. Đừng "sửa" kiểu tham chiếu đó bằng cách xoá đi —
chú thích thay thế (xem README §Hợp đồng API để tham khảo cách làm).

## Pull request

PR nhỏ, một vấn đề mỗi PR, được duyệt nhanh nhất. Kèm theo: đã đổi gì và vì
sao, bạn đã chạy những gate nào (với exit code thật), và diff SECURITY.md nếu
bề mặt mạng dịch chuyển. Chỉ dùng phi thương mại (giấy phép trên) — PR thêm
telemetry, analytics, kiểm tra cập nhật ép buộc, hay endpoint không tài liệu
sẽ bị từ chối ngay tại chỗ.
