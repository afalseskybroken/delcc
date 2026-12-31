# ARCHITECTURE.vi.md — cấu trúc delcc

Bản EN: [ARCHITECTURE.md](ARCHITECTURE.md). Đọc [README.vi.md](../README.vi.md)
và [SECURITY.vi.md](SECURITY.vi.md). Đường dẫn source tính từ gốc repo. Tài liệu
mô tả source 0.3.63-alpha; ghi chú pass có ngày không chứng minh mọi đường chạy
hiện tại đã được kiểm tra live đầu-cuối.

## Bức tranh lớn

Tauri v2 chứa frontend TypeScript trong webview hệ thống. Rust sở hữu proxy HTTP,
secure store, chạy code, dialog và thao tác cửa sổ. UI lõi dùng TypeScript thuần,
template và hash routing. Panel công cụ còn mount lười Excalidraw dựa trên React,
web component Hexcanvas và graph editor AGE vendored. React cùng dependency bắc cầu là các
dependency thật trong lockfile. View/công cụ có đường dispose tường minh.

## Boot mode và các tree

DELCC_LAYOUT chọn layout lúc compile: baseplate là tab UI gốc, wip là home-grid
cũ, tmath là lane parity hiện tại trong src/tmath/. Browser fetch đặt được custom
header khi server cho CORS. Browser thiếu proxy Tauri, DPAPI và CPH; riêng custom
header không đòi hỏi Tauri.

## Transport — src/lib/transport.ts

JSON API ưu tiên api_fetch của Rust, nếu không có bridge thì dùng browser fetch.
Stream danh sách dùng submission_stream_start/stop, có fallback ReadableStream
với giới hạn trong src/lib/substream.ts. Helper verdict cũ dùng cùng transport,
không mở fetch stream riêng. Stream chỉ là chuông; REST cung cấp row chính.
Scope gồm participation cuộc thi, health gắn với consumer liên quan. Parser
browser chặn 64 KiB/dòng, 256 KiB/frame, 64 dòng data/frame; cancel dọn reader và
request. Registry/watchdog native có cap riêng. Test giả lập không chứng minh
server live hay IPC Tauri thật. Profile avatar và update có lệnh native riêng;
SECURITY.vi.md còn kê ảnh từ xa và embed.

## API — src/lib/api.ts

Wrapper có kiểu giữ nguyên endpoint/payload judge. ApiError giữ status và lời
báo lỗi. X-Client-Version lấy từ feed client-releases/current của judge, khác
version package delcc. Auth chuẩn hoá số thời gian ở ingress, dùng refresh và
guard session. API mirror ngoài repo được dẫn trong ghi chú cũ là chứng cứ
local/lịch sử, không mặc định có trong clone công khai.

## Định danh — src/lib/profiles.ts, src/lib/google.ts

Profile giữ metadata và credential quick-login tuỳ chọn. Session khôi phục được
đối chiếu user trước khi bind; tác vụ async cũ phải qua guard lifecycle/session
hiện tại. Google dùng PKCE qua server. Bootstrap/self-view và chi tiết merge,
không xoá field chỉ vì một response không có field đó.
Hash avatar có thể đến từ API đã validate hoặc profile công khai đọc ẩn danh qua
site_fetch (src/tmath/avatars.ts), có validate/cache và fallback chữ. Quan sát
Gravatar chỉ-chính-chủ ngày 2026-10-25 là kết quả của bề mặt/lần đo đó, không phải
quy tắc rằng user khác không bao giờ có avatar.

## Shell tmath — src/tmath/app.ts

View hash-route ghép template, event và disposer. Generation điều hướng cùng
guard alive/session chặn tác vụ cũ ghi vào view mới. Editor giữ draft từng ngôn
ngữ và sửa đổi chưa lưu qua state tường minh. Đề/about đi qua markdown/KaTeX và
sanitizer. HTML dùng text(key, rawVars), escape một lần; sink textContent/title/
ARIA trực tiếp dùng t(). Danh sách bài nộp dùng chuông stream, REST và polling
fallback. scripts/lint-i18n.mjs đối chiếu en-US, vi-VN, zh-CN với Dict.

## CPH — runner cục bộ

src-tauri/src/cph.rs chạy case có giới hạn; src/tmath/solve.ts giữ UI. Windows
Run dùng launcher token LOW hạn chế và thư mục gắn label. Compile, debug và
worker Node độc lập chạy bằng quyền user. Nền tảng khác có giới hạn riêng; đây
không phải sandbox mạng tổng quát. Job đăng ký sở hữu Stop/cancel; detector đòi
response version thật; cap output theo stream. Job Object Windows mặc định bật
qua job-mem-cap. Build tắt feature cũng phải compile. Chu kỳ poll không bảo đảm
dọn cây tiến trình trong 15 ms. Test hiện ở module Rust; harness tools/claude11
đã xoá chỉ là công thức lịch sử, không phải gate chạy được.

## Dữ liệu tại máy

Windows bật secure-store giữ secret auth/profile bằng DPAPI trong
%APPDATA%\vn.delcc.app\secure\*.bin. Token vẫn qua IPC và nằm trong RAM khi dùng.
Browser dev có fallback plaintext. Migration profile cũ có giới hạn chạy trước
projection hiện đại ở mọi layout; chỉ xoá plaintext khi publish secure thành
công, giữ bản phục hồi khi thất bại. Vault mật khẩu tuỳ chọn dùng AES-GCM với
key từ lock; chỉ có lock hash không có nghĩa dữ liệu đã mã hoá. Draft/preference/
filter còn dùng localStorage; CPH tạo file tạm. Load/import/export case chặn tối
đa 40 case, chấp nhận stdin rỗng. Không dùng SQLite. Xem SECURITY.vi.md.

## Verification gates

[BUILDING.vi.md](BUILDING.vi.md), [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md) kê
các gate runtime/version/i18n, markup, markdown, session, shared/frontend/graph/
infra, build/asset closure, browser và native locked. Build Vite trước cargo vì
Rust nhúng dist. Đọc exit code thật. Policy npm production fail với high/critical
hoặc report lỗi/không lấy được; số advisory cũ không phải baseline. Khai báo
target CI cần kết quả chạy mới chứng minh target đó. Harness đã xoá không được
tính là test hiện tại.

## Phương pháp

Tách contract/source, test giả lập, IPC/mạng live và nguồn gốc binary phát hành.
Ghi correction cạnh khẳng định lịch sử. Một gate pass không chứng minh các phần
còn lại. Xem [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md) cho giới hạn
của binary unsigned và chứng cứ source/build.

Xem [cập nhật tự động](AUTOMATIC-UPDATES.vi.md) về tùy chọn mặc định tắt, chữ ký và cài khi thoát.

Consent thực thi ở src-tauri/src/execution_consent.rs; test cập nhật ở
src-tauri/src/update_tests.rs. Thiếu đối thoại native thì từ chối thực thi và
đổi toolchain. Tải media theo thao tác ở src/tmath/remote-media.ts, xử lý trước
khi đưa nguồn remote vào DOM.
