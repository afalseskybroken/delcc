# Cập nhật tự động

English: [AUTOMATIC-UPDATES.md](AUTOMATIC-UPDATES.md).

Cài đặt → Nâng cao có tùy chọn tự động cập nhật delcc, mặc định tắt. Khi bật, ứng dụng
kiểm tra lúc khởi động và mỗi sáu giờ khi cửa sổ hiện. Bộ cập nhật tải tệp
Windows x64 cùng chữ ký ràng buộc phiên bản từ GitHub Releases của kho này,
xác minh nội dung và phiên bản trước khi chuẩn bị cài. Chỉ thay tệp sau khi
bạn đóng delcc bình thường; bản cũ được giữ ở `.previous.exe`. Phiên đang
dùng không bị khởi động lại. Tắt tùy chọn sẽ ngăn cài cả bản đã tải.

Bản phát hành thiếu chữ ký không được cài tự động; có thể thử lại hoặc tải
thủ công. Thư mục được bảo vệ có thể cần cập nhật thủ công. Không nâng quyền.
Tiến trình hỗ trợ là bản sao của ứng dụng đang chạy; tệp tải về không được chạy
làm helper. Helper kiểm tra đường dẫn và mã băm tiến trình gốc, rồi xác minh lại
tệp tải về trước khi thay. Nếu chuẩn bị thất bại thì giữ nguyên tệp đang cài.

GitHub API, github.com, objects.githubusercontent.com và
release-assets.githubusercontent.com nhận lưu lượng cập nhật, không nhận
token, cookie hay định danh tài khoản của sàn. Kiểm tra thông báo phiên bản
hiện có là chức năng riêng và vẫn hoạt động khi tắt cập nhật tự động.

## Duy trì bản phát hành có chữ ký

Khóa công khai ở `src-tauri/updater.pub`; khóa riêng do người duy trì giữ
và có thể cấu hình secret `DELCC_UPDATER_SIGNING_KEY` để ký trên CI. Cần sao lưu khóa riêng
ở nơi được bảo vệ, không đưa vào Git hoặc hồ sơ bằng chứng. Workflow
build-evidence mặc định tạo provenance và ký khi đã cấu hình secret; nếu chưa
có secret thì artifact không có chữ ký và không cài tự động được. Đây
không phải chữ ký nhà phát hành Windows Authenticode.

Thêm `delcc.exe.sig` bên cạnh executable, ZIP và mã băm khi phát hành.
Ký đúng executable với phiên bản máy trong package.json:

```powershell
node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version 0.3.63-alpha --private-key-path <private-key-file> delcc.exe
```

Trusted comment của chữ ký ràng buộc phiên bản. Bộ cập nhật đổi tag công
khai `v0.3.63a-alpha` thành `0.3.63-alpha` để so sánh. Không dùng lại chữ
ký cho tệp hoặc phiên bản khác. Mã băm không thay thế xác minh chữ ký. Bản
phát hành cũ thiếu asset mới vẫn có thể tải và cài thủ công.
