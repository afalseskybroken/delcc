# Phân xử đánh giá kho mã — 30/12/2026

Bản ghi lịch sử 30/12. Phân xử tiếp theo: [31 December / 31-12](ASSESSMENT-2026-12-31.vi.md).

English và bảng chi tiết từng nhận định:
[ASSESSMENT-2026-12-30.md](ASSESSMENT-2026-12-30.md).

Bản đánh giá được cung cấp xem main tại `c7a8e05`. Đợt sửa này bắt đầu ở
`c407fe7`, gồm thay đổi UI parity và mô phỏng File I/O về sau. Số liệu, điểm
và suy luận bảo mật của bản đánh giá không chứng minh một binary Windows.

Đã xác nhận và sửa giao diện mặc định cũ, liên kết hồ sơ không mở, thứ tự xử
lý Markdown làm thay đổi thuộc tính, đường dẫn trang công khai và proxy của
bộ tải ảnh. Gỡ lỗi cần xác nhận hệ thống trước từng phiên; Run nói rõ chỉ
hạn chế ghi tệp, vẫn đọc tệp và truy cập mạng. Chương trình Run Windows nhận
các biến môi trường phục vụ runtime đã chọn. Bản ghi vault mới dùng 600.000
vòng PBKDF2-SHA256, giữ khả năng đọc bản ghi cũ hợp lệ.

Đã tách nội dung hồ sơ, liên kết và chức năng cập nhật thành mô-đun; tách
kiểm thử Rust khỏi tệp sản phẩm, giữ tên kiểm thử. Loại chín biến không dùng
và bật noUnusedLocals. Thêm ESLint, Prettier áp dụng dần, cấu hình rustfmt,
Dependabot và kiểm tra dependency định kỳ. Đề bài dùng Marked trực tiếp thay
vì parser nội bộ Monaco. Cập nhật Vite và dependency Rust tương thích; bổ
sung ghi nhận giấy phép React/ReactDOM, Phosphor và Marked. npm audit đầy đủ
không báo lỗ hổng sau sửa; các notice nền tảng/bảo trì Rust vẫn phân loại riêng.

Cập nhật tự động trong Cài đặt mặc định tắt và lưu tùy chọn ở native. Chỉ
tải executable Windows x64 có chữ ký hợp lệ ràng buộc cả nội dung lẫn phiên
bản, từ GitHub Releases của kho này. Cài khi thoát bình thường, giữ bản quay
lui, không ép khởi động lại phiên đang dùng. Tắt tùy chọn ngăn cài đặt.
Xem [AUTOMATIC-UPDATES.vi.md](AUTOMATIC-UPDATES.vi.md). Khóa riêng không đưa
vào source. Người duy trì đã cho phép cấu hình secret ký trong môi trường
GitHub Actions `updater-signing` dành riêng cho nhánh `main`. Bản build không
có chữ ký không dùng được để cài tự động. Provenance mặc định bật, khác với Authenticode.

Các việc còn lại được giữ rõ phạm vi: tách tiếp route và compiler, schema
runtime cho API, giảm any theo dữ liệu thật, đo coverage và E2E GUI đóng
gói. Chưa bỏ layout cũ đang hoạt động; tải media theo thao tác người dùng,
AppContainer, lưu bí mật Linux và ngôn ngữ gỡ lỗi mới là tính năng riêng.
Ký nhà phát hành, rebuild độc lập, sao lưu/cấp khóa vẫn là công việc vận hành.
Chrome offline với IPC giả không chứng minh đối thoại native, thay executable,
macOS hoặc tương thích sàn thật. Kết quả kiểm tra và publication được ghi sau
khi hoàn tất, không suy từ một đợt CI cũ.

Lượt tự kiểm tra tiếp theo sửa phản hồi trạng thái cập nhật đến muộn ghi đè lựa
chọn mới, nhãn Markdown nhiều dòng bị xử lý như heading trong thuộc tính và
định dạng đậm trong link. Sáu test vòng đời cập nhật, 29 test Markdown và 17 gate
frontend đều qua; bảy suite Chrome offline cũng qua. Byte fixture đã ký được giữ
nguyên khi checkout Git trên các hệ điều hành. Fixture Tools nạp trước dependency
lazy để tránh Vite reload làm mất trạng thái test. Helper cài đặt được sao chép
từ ứng dụng đang chạy và xác minh lại bản tải về trước khi thay executable.

Cargo-audit cuối không có vulnerability entry hoặc package bị yanked. Còn năm
notice bảo trì (chrono 0.4.45, proc-macro-error 1.0.4, zbus_names 4.3.5, zvariant
5.15.2, zvariant_derive 5.15.1) và một notice unsoundness glib 0.18.5 qua GTK trên
Linux. Những notice này cần nâng dependency theo graph upstream tương thích;
không bỏ qua bằng cách ép một crate GTK sang major không tương thích.

## Kết quả local Windows

Qua 17 gate frontend, build Vite mới và kiểm tra asset closure, cùng bảy suite
Chrome offline. Rust mặc định qua 99 test, bỏ qua 15 test opt-in; sau đó chọn rõ
và chạy qua tám test PDB, File I/O Python/C++, lọc môi trường tiến trình con và
hủy hộp consent native. Smoke môi trường dùng secret giả và xác minh tiến trình
cha không bị đổi. Build native locked, Clippy all-targets với warning là lỗi, năm
cấu hình feature Windows độc lập, 16 ca producer Python và 21 test hạ tầng đều qua.
Kết quả hosted Rust 1.90/Linux có receipt riêng sau publication.

Tự review phát hiện bước tách tệp test ban đầu làm mất thụt dòng trong source
Python nhúng. Đã khôi phục nguyên byte các fixture từ module gốc trước khi chạy
integration thành công. Unit test thường qua không chứng minh các fixture
production bị ignored vẫn chạy được.

Lần Dependabot đầu trên hosted thử TypeScript 7 ngoài peer range của
typescript-eslint hiện có nên không giải được dependency; nó còn đề xuất các
nâng major độc lập. Cập nhật phiên bản npm/Cargo định kỳ nay loại nâng major,
và React/ReactDOM cùng type nằm chung nhóm tương thích. Nâng major cần review
riêng; dependency-health vẫn kiểm graph đã khóa. Không tự merge đề xuất bot.

Receipt hosted của implementation `776c2a3bbe63c24415123f7a2215af49f6be9321`:
[run 52761360870](https://github.com/afalseskybroken/delcc/actions/runs/52761360870)
qua đủ chín job, gồm Rust 1.90 Windows/Linux, feature Windows độc lập, mọi suite
browser và các kiểm tra I/O production chọn rõ. Thay đổi tài liệu/automation về
sau có receipt đúng head riêng; không gán kết quả này cho source chưa được chạy.

Commit `c570d2f` chỉnh tự động hóa dependency đã qua [cả chín job CI](https://github.com/afalseskybroken/delcc/actions/runs/52763410219)
và bốn lượt Dependabot. Kết quả này có trước thay đổi về chạy test và workflow ký.
