# Phân xử đánh giá lần hai — 31/12/2026

English và bảng từng nhận định: [ASSESSMENT-2026-12-31.md](ASSESSMENT-2026-12-31.md).

Đợt tiếp ngày 1 tháng 1: [đánh giá đợt 3](ASSESSMENT-2027-01-01.vi.md) sửa
mất ảnh trong liên kết, fixture GDB opt-in và làm rõ hỗ trợ nền tảng. Ứng viên
ghi bên dưới có trước các bản sửa đó và chứa R1.

Bản đánh giá xem c570d2f, chạy kiểm tra Linux nhưng không chạy Windows. Các kết
quả cũ thuộc đúng commit và phạm vi đã ghi; báo cáo 30/12 được giữ làm lịch sử.

Đã xác nhận và sửa S1: Run cần xác nhận native cho phiên ứng dụng; Compile chỉ
cho phép biên dịch, không cho phép Run. Kiểm tra diễn ra trước compiler, thư mục
tạm hoặc cache. Stop hủy hộp thoại đang chờ; từ chối không trở thành quyền chạy.
S9 được đóng bằng cách từ chối khi thiếu đối thoại native, kể cả override toolchain.
S2 vẫn là giới hạn đã công bố: Run có thể đọc tệp và truy cập mạng, compiler và
debugger có đầy đủ quyền người dùng. Chưa có AppContainer.

U1: job ký riêng chạy Linux mới, dùng environment updater-signing chỉ cho main.
Không cài dependency ứng dụng hoặc build ở job có khóa; tải một module signer
native theo lockfile và kiểm tra SHA-512 trước khi dùng. Thiếu khóa khiến job lỗi.
Ràng buộc nhánh khác với yêu cầu người duyệt. U2: kiểm tra quyền ghi thư mục trước
khi tải; ghi dấu cài chưa xong trước khi chạy helper, phục hồi thông báo trong
Cài đặt ở lần mở tiếp. Không tự xóa lỗi bằng kiểm tra nền; người dùng chọn thử lại.
U4: mỗi lần đổi tùy chọn cập nhật cần hộp thoại native mặc định Không.

S6: link, ảnh và embed chứa placeholder center được giữ ở dạng văn bản escape;
không chèn block vào thuộc tính sinh ra. Đây là lỗi cấu trúc, chưa chứng minh XSS.
U3: fixture nay dùng khóa dùng một lần; chỉ giữ khóa công khai và chữ ký test.
Kiểm thử bắt buộc khóa production từ chối fixture. S10: thêm tùy chọn hỏi trước
khi tải media, hiện nút ghi host cho ảnh đề bài và media hồ sơ, dùng chữ cái đầu
thay Gravatar. Nguồn ảnh/video được xử lý trong template chưa gắn DOM, tránh
request thoáng qua. Mặc định tải tự động được giữ.

S3 còn công việc phát hành: kiểm tra 31/12 cho thấy bản công khai vẫn là
v0.3.62a-alpha ngày 11/12, chỉ có EXE, ZIP và hash. Phiên bản source là
0.3.63-alpha, chưa phát hành. Đợt này chuẩn bị artifact đúng commit cùng chữ ký
và provenance, không tạo release mới. Authenticode và rebuild độc lập chưa có.

Đã mở rộng lint với sáu quy tắc kiểm tra tính đúng, mở rộng Prettier áp dụng dần
và thêm gate rustfmt cho updater và module consent. Không tuyên bố toàn bộ mã
lịch sử đã được format. Tách consent và test cập nhật để dễ xem xét. Còn nợ tách
route/compiler, schema API, đo coverage và kiểm thử GUI đóng gói. Bỏ layout đang
hoạt động, thêm ngôn ngữ debug hoặc AppContainer là quyết định tính năng riêng.

Kiểm thử mới xác minh phạm vi consent, hủy/từ chối, giữ executable khi từ chối,
thư mục read-only, trạng thái lỗi qua lần mở lại, phân tách khóa test/production,
thử lại thủ công và media chờ nhấp. Chrome offline dùng IPC giả không chứng minh
sàn thật, sự kiện đóng app đóng gói hay cập nhật giữa hai phiên bản phát hành.
Điểm số, số contributor, số dòng và kích thước bundle là snapshot của auditor;
không thay cho chứng nhận bảo mật hoặc đo hiệu năng hiện tại.

## Kết quả local

Qua 18 gate frontend/build, bảy suite Chrome tuần tự, 104 test Rust mặc định
(16 opt-in không chọn), build native locked, Clippy all-targets và năm cấu hình
feature. Tám integration PDB, 16 producer và 23/23 test hạ tầng đều qua. npm
policy production high/critical qua, báo cáo không có low/moderate. API ký native
đã tạo chữ ký gắn phiên bản bằng khóa dùng một lần; chưa chứng minh job Linux
hoặc secret hosted. File I/O lần đầu timeout ở retry Python khi Chrome còn chạy;
lần chạy lại nguyên lệnh sau khi Chrome thoát đã qua. Giữ cả hai kết quả, không
tăng timeout production. Đây là nhạy với lập lịch, không bảo đảm mọi máy đạt hạn.

## Receipt hosted và candidate đã ký

Implementation 00f6f1b5771c716eea8110003b692351ddc2e88c qua chín job trong
[CI 52934357850](https://github.com/afalseskybroken/delcc/actions/runs/52934357850).
[Build 52934357787](https://github.com/afalseskybroken/delcc/actions/runs/52934357787)
qua Windows build, job ký riêng và provenance. Cả 269 hash tệp nguồn khớp Git blob
đúng commit. ZIP chứa executable giống hệt.

EXE 18.622.464 byte, SHA256
088BA2BF1B6328D117AAF83FCE04E206395D67214BB0C39811B611F49F70E872.
ZIP 9.207.555 byte, SHA256
314FDCB5A49E0350BD47C68246F369EFCE0B79C834D37B1E1F203804861D08F0.
Chữ ký cập nhật đã xác minh bằng khóa production nhúng và ràng buộc phiên bản
0.3.63-alpha qua verifier native với byte tải thật. GitHub CLI xác minh provenance
cho EXE, ZIP và build-evidence.json, bắt buộc đúng kho, workflow, nhánh main,
source SHA và runner GitHub-hosted.

Đây là candidate nội bộ, chưa tạo Release công khai hoặc chứng minh Authenticode,
rebuild độc lập hay vòng đời cập nhật app đóng gói. Commit receipt tài liệu về sau
không đổi source SHA của artifact này.
