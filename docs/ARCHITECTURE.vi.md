# ARCHITECTURE.vi.md — cấu trúc delcc

Bản tiếng Anh: [ARCHITECTURE.md](ARCHITECTURE.md). Đọc
[README.vi.md](../README.vi.md), rồi [SECURITY.vi.md](SECURITY.vi.md). Các đường
dẫn mã nguồn dưới đây tính từ gốc repository. Tài liệu mô tả mã nguồn
0.3.64-alpha chưa phát hành. Kết quả kiểm tra có ngày và binary đã phát hành
trước đó không chứng minh phiên bản nguồn hiện tại đã được kiểm tra đầu cuối
với hệ thống thật.

## Tổng thể

Tauri v2 chạy frontend TypeScript trong webview của hệ điều hành. Rust phụ trách
các lệnh proxy HTTP native, lưu trữ bảo mật, thực thi, hộp thoại và thao tác cửa
sổ. Giao diện chính dùng TypeScript thuần, template và định tuyến bằng hash.
Bảng công cụ còn tải theo nhu cầu Excalidraw dựa trên React, web component
Hexcanvas và trình sửa đồ thị AGE được đưa vào repository. React và các gói phụ
thuộc gián tiếp là dependency thật trong lockfile. View và công cụ đều có đường
dọn tài nguyên tường minh.

## Chế độ khởi động và các cây giao diện

DELCC_LAYOUT chọn giao diện khi biên dịch: baseplate là giao diện tab ban đầu,
wip là giao diện lưới trước đây, còn tmath là giao diện tương thích hiện tại
trong src/tmath/. Mặc định là tmath; hai giao diện cũ phải được chọn rõ. Xử lý
nội dung và liên kết profile nằm trong profile-content.ts và profile-links.ts.
Các bộ hồi quy native được tách khỏi mã production vào cph_tests.rs,
debug_tests.rs và network_tests.rs; tên module được giữ ổn định. Browser fetch
có thể đặt header tùy chỉnh nếu server cho phép CORS. Browser không có proxy
native của Tauri, DPAPI hay CPH; riêng header tùy chỉnh không đòi hỏi Tauri.

## Transport — src/lib/transport.ts

Các yêu cầu JSON API thông thường ưu tiên api_fetch của Rust; nếu không có
bridge thì dùng browser fetch. Stream danh sách bài nộp dùng
submission_stream_start/stop, có đường ReadableStream với giới hạn trong
src/lib/substream.ts cho browser. Helper verdict cũ dùng chung transport thay
vì tự mở fetch stream riêng. Stream chỉ báo có thay đổi; REST cung cấp dữ liệu
chính thức. Định danh phạm vi gồm participation cuộc thi; trạng thái kết nối
thuộc consumer tương ứng. Parser browser giới hạn 64 KiB mỗi dòng, 256 KiB mỗi
frame và 64 dòng data mỗi frame; hủy tác vụ sẽ dọn reader và request. Registry
và giới hạn chờ native là những giới hạn riêng. Test giả lập không chứng minh
hành vi server thật hay IPC Tauri thật. Đọc HTML profile công khai và kiểm tra
cập nhật có lệnh native riêng; SECURITY.vi.md còn liệt kê ảnh từ xa và embed.
Cập nhật tự động tùy chọn dùng src/lib/app-updates.ts và
src-tauri/src/updates.rs. Xem [AUTOMATIC-UPDATES.vi.md](AUTOMATIC-UPDATES.vi.md)
về sự đồng ý, chữ ký và vòng đời khi thoát.

## API — src/lib/api.ts

Wrapper có kiểu giữ nguyên endpoint và payload của judge. ApiError giữ mã trạng
thái và thông báo dễ đọc. X-Client-Version lấy từ feed client-releases/current
của judge, khác với phiên bản package delcc. Auth chuẩn hóa các giá trị thời
gian dạng số khi nhận và dùng cơ chế refresh cùng guard session. Các bản sao
API riêng trong workspace được dẫn ở ghi chú cũ là chứng cứ local/lịch sử;
không được giả định chúng có trong một clone công khai mới.

## Định danh — src/lib/profiles.ts, src/lib/google.ts

Profile giữ metadata tài khoản và credential đăng nhập nhanh tùy chọn. Thông
tin xác thực khôi phục được đối chiếu với user đã định danh trước khi gắn vào
profile; tác vụ bất đồng bộ cũ phải qua guard vòng đời/session hiện tại. Đăng
nhập Google dùng PKCE qua server. Dữ liệu bootstrap và self-view được hợp nhất
mà không xóa một trường chỉ vì response khác bỏ qua trường đó.

Hash avatar có thể đến từ trường API đã kiểm tra hoặc profile công khai đọc ẩn
danh qua site_fetch (src/tmath/avatars.ts), có kiểm tra, cache và ảnh chữ cái
dự phòng. Quan sát Gravatar chỉ dành cho chính chủ ngày 2026-10-25 là kết quả
của bề mặt và lần đo đó, không phải quy tắc rằng user khác không có avatar.

## Shell tmath — src/tmath/app.ts

Các view định tuyến bằng hash ghép template, event và hàm dọn tài nguyên. Thế
hệ điều hướng cùng kiểm tra alive/session ngăn tác vụ cũ ghi vào view mới.
Editor giữ bản nháp theo ngôn ngữ và sửa đổi chưa lưu qua các đường state tường
minh. Nội dung đề bài và About đi qua Markdown/KaTeX rồi được làm sạch. Nội suy
HTML dùng text(key, rawVars), escape đúng một lần; các đích textContent, title
và ARIA trực tiếp dùng t(). Danh sách bài nộp dùng tín hiệu stream, REST và
polling dự phòng. scripts/lint-i18n.mjs đối chiếu ba locale en-US, vi-VN, zh-CN
với Dict.

## CPH — chạy bài cục bộ

src-tauri/src/cph.rs chạy testcase có giới hạn; src/tmath/solve.ts phụ trách
giao diện. Run trên Windows dùng launcher hạn chế với token LOW-integrity và
thư mục được gắn nhãn phù hợp. Biên dịch, debug và worker Node độc lập chạy
bằng quyền của user. Run/Compile production cần sự đồng ý native trong tiến
trình trước khi xử lý source; production ngoài Windows từ chối khi không có
host phê duyệt. Fixture tích hợp cấp quyền rõ cho state test riêng. Đây không
phải sandbox mạng. Job đã đăng ký sở hữu Stop/cancel; dò toolchain cần response
phiên bản thật; output bị giới hạn theo stream. Giới hạn bộ nhớ Windows Job
Object mặc định bật qua job-mem-cap. Build tắt feature cũng phải biên dịch
được. Chu kỳ poll không bảo đảm dọn cây tiến trình trong 15 ms. Test hiện nằm
trong module Rust; harness tools/claude11 đã xóa chỉ là công thức lịch sử.
Testcase File I/O dùng thư mục chạy mới cho từng case. Tên file input/output
lấy từ metadata bài đã kiểm tra; dữ liệu input được ghi trước khi chạy và
output được đọc có giới hạn. Các file tạm này không mô phỏng toàn bộ filesystem
và không thay đổi hợp đồng nộp bài của judge.

## Dữ liệu lưu trên máy

Windows bật secure-store giữ secret auth/profile bằng blob DPAPI trong
%APPDATA%\vn.delcc.app\secure\*.bin. Token vẫn đi qua IPC và nằm trong RAM
khi được dùng. Browser development có đường lưu plaintext. Migration profile
cũ có giới hạn chạy trước bước chuyển sang cấu trúc hiện đại ở mọi giao diện.
Chỉ xóa plaintext cũ khi ghi bảo mật thành công; nếu lỗi thì giữ để phục hồi.
Vault mật khẩu tùy chọn dùng AES-GCM với khóa dẫn xuất từ mật khẩu khóa; chỉ có
hash mật khẩu khóa không có nghĩa dữ liệu đã mã hóa. Bản nháp, thiết lập và bộ
lọc còn dùng localStorage; CPH tạo file tạm. Nạp/nhập/xuất testcase giới hạn 40
case và chấp nhận stdin rỗng. Không dùng SQLite.

Phục hồi bài nộp contest trong src/lib/submission-intents.ts lưu đúng payload
ban đầu với UUID bất biến; tra receipt server và retry đã được xác nhận dùng
lại định danh đó. Bài nộp công khai/bài tập về nhà dùng
src/lib/submission-uncertainty.ts cùng các lệnh submission_warning_get/put riêng
trong src-tauri/src/submission_warnings.rs. Kho cảnh báo theo chủ tài khoản chỉ
giữ owner, context, problem, UUID lần thử và thời gian, tối đa 32 bản ghi và
64 KiB. Không chứa source, ngôn ngữ, credential hay payload để gửi lại. Không
có endpoint tra receipt được tài liệu hóa cho các phạm vi này và không tự gửi lại.

Windows có secure-store giữ metadata cảnh báo trong blob DPAPI. Build native
khác chủ động chọn kho metadata plaintext có giới hạn và quyền OS riêng tư.
Ngữ cảnh native đã được nhận diện nhưng thiếu bridge sẽ từ chối thao tác kho
cảnh báo/contest thay vì chọn localStorage của browser. Lỗi lưu trữ chặn lần
gửi công khai/bài tập mới; kết quả chưa rõ giữ cảnh báo đến khi người dùng xác
nhận đã xem hoặc có kết quả hoàn tất chắc chắn. Trình quản lý theo tài khoản
vẫn có trên trang Submissions khi tải lịch sử thất bại. Xem
[SECURITY.vi.md](SECURITY.vi.md) và
[đánh giá uncertainty](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md) về lưu trữ và
giới hạn chứng cứ khi khởi động lại/trên từng nền tảng.

## Các gate kiểm tra

[BUILDING.vi.md](BUILDING.vi.md) và [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md)
liệt kê gate runtime/version/i18n, markup, Markdown, session, shared/frontend/
graph/hạ tầng, build/asset closure, browser và native dùng lockfile. Build Vite
trước Cargo vì Rust nhúng dist. Đọc mã thoát thật. Chính sách npm production
chặn advisory high/critical và báo cáo không lấy được/sai định dạng; số đếm cũ
không phải baseline. Khai báo target CI cần có lần chạy mới chứng minh target
đó. Harness đã xóa không được tính là test hiện có.

## Phương pháp

Phân biệt hợp đồng/mã nguồn, test giả lập, IPC/mạng thật và nguồn gốc binary
phát hành. Ghi sửa sai cạnh khẳng định lịch sử. Một gate qua không chứng minh
các gate khác. [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md) phân biệt
chữ ký cập nhật, chữ ký nhà phát hành Windows và chứng cứ mã nguồn/build.

Phê duyệt thực thi nằm trong src-tauri/src/execution_consent.rs; test cập nhật
trong src-tauri/src/update_tests.rs. Thực thi source và đổi toolchain bị từ
chối khi không có host phê duyệt native. Tải media tùy chọn nằm trong
src/tmath/remote-media.ts và được áp dụng trước khi nguồn từ xa đi vào DOM.
