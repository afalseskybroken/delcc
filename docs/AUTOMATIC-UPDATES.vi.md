# Cập nhật tự động

English: [AUTOMATIC-UPDATES.md](AUTOMATIC-UPDATES.md).

Cài đặt → Nâng cao có tùy chọn tự động cập nhật delcc, mặc định tắt.
Mỗi lần đổi tùy chọn cần đối thoại native mặc định Không. Khi bật, ứng dụng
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

Bản công khai đầu có bộ cập nhật này là [v0.3.63a-alpha](RELEASE-2027-01-01.vi.md).
Bản công khai cũ và build nội bộ cũ cùng phiên bản máy cần tải thủ công để nhận
đúng byte đã phát hành.

## Duy trì bản phát hành có chữ ký

Khóa công khai ở `src-tauri/updater.pub`; khóa riêng do người duy trì giữ
và sao lưu ở nơi được bảo vệ, ngoài Git và artifact. Để ký trên CI, chỉ cho
nhánh `main` dùng môi trường GitHub `updater-signing` và đặt secret
`DELCC_UPDATER_SIGNING_KEY` trong môi trường đó, không đặt ở cấp kho.
Chỉ khi chạy build-evidence thủ công trên `main` mới có job ký riêng. Job này
kiểm tra commit và mã băm tệp trước khi ký. Lấy `delcc.exe.sig` từ artifact
`delcc-update-signature-<SHA>` và tệp thực thi từ `delcc-unsigned-evidence-<SHA>`
trong cùng lần chạy. Job chỉ tải signer native theo lock và kiểm tra SHA-512,
không cài dependency ứng dụng hoặc chạy lifecycle script. Thiếu khóa trên main
khiến job lỗi, không tạo kết quả xanh giả. Ràng buộc nhánh khác yêu cầu người duyệt. Provenance mặc định bật cho đầu ra của job Windows; đây là bước
riêng, không phải chữ ký cập nhật hay chữ ký nhà phát hành Windows Authenticode.

Thêm `delcc.exe.sig` bên cạnh executable, ZIP và mã băm khi phát hành.
Ký đúng executable với phiên bản máy trong package.json:

```powershell
node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version 0.3.63-alpha --private-key-path <private-key-file> delcc.exe
```

Trusted comment của chữ ký ràng buộc phiên bản. Bộ cập nhật đổi tag công
khai `v0.3.63a-alpha` thành `0.3.63-alpha` để so sánh. Không dùng lại chữ
ký cho tệp hoặc phiên bản khác. Mã băm không thay thế xác minh chữ ký. Bản
phát hành cũ thiếu asset mới vẫn có thể tải và cài thủ công.

Thư mục cài đặt được kiểm tra trước khi tải. Dấu cài chưa hoàn tất được giữ qua
lúc thoát và hiện trong Cài đặt lần mở sau, chờ Kiểm tra ngay để thử lại. Không
xóa thông báo bằng kiểm tra tự động.

## Thay khóa

Giữ bản sao khóa riêng ở nơi bảo vệ độc lập. Nếu nghi bị lộ, vô hiệu môi trường
ký và gỡ asset bị ảnh hưởng trước khi điều tra. Client ghim khóa công khai trong
binary; khi không còn tin khóa cũ, cần cập nhật thủ công đã xác minh để chuyển
khóa. Đổi khóa công khai, secret và receipt cùng nhau; không ký lại executable
cũ thành phiên bản mới. Fixture dùng khóa dùng một lần, không giữ khóa riêng.
