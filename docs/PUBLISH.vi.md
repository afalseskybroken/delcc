# PUBLISH.vi.md — duy trì repository công khai

Repository đã được công bố từ ngày 2026-10-25. Dùng quy trình này cho các lần
đóng góp tiếp theo và release đã được cho phép. Hướng dẫn đóng góp quy định các
gate và quy trình review hiện hành. [Repository](https://github.com/afalseskybroken/delcc)
· [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md)

*Bản tiếng Anh tại [PUBLISH.md](PUBLISH.md).*

## Trước khi công bố thay đổi

Làm việc trong branch hoặc checkout riêng. Đọc trạng thái Git và lịch sử gần
nhất, giữ phạm vi thay đổi rõ ràng, chạy các gate liên quan trong BUILDING.vi.md
và workflow CI. PR cần ghi revision nguồn, thay đổi và các kiểm tra đã chạy.
[BUILDING.vi.md](BUILDING.vi.md) · [Workflow CI](../.github/workflows/ci.yml)

Người đóng góp bên ngoài dùng danh tính của mình trong quy trình fork và PR.
Khi công bố dưới quyền maintainer từ workspace của dự án, kiểm tra danh tính
commit và tài khoản GitHub trước mỗi lần push hoặc merge. Workspace này dùng
`afalseskybroken` và địa chỉ noreply bên dưới. Sửa mọi sai lệch trước khi công bố
từ workspace đó.

```sh
git config user.name
# afalseskybroken
git config user.email
# 347668057+afalseskybroken@users.noreply.github.com
gh auth status
# Xác nhận có afalseskybroken và lệnh công bố dùng đúng tài khoản đó.
```

Các tài khoản đăng nhập khác có thể cùng tồn tại hợp lệ. Không đăng xuất chúng
hoặc đổi tài khoản active toàn cục của người dùng cho tác vụ này. Dùng đúng tài
khoản chủ repository trong tiến trình công bố, không in token; chỉ áp cài đặt
credential không tương tác cho các process con tự động.

Stage từng file dự định công bố, đọc diff đã stage và kiểm tra tác giả của các
commit sẽ push. File nằm trong `.gitignore` vẫn có thể vào lịch sử nếu đã được
track từ trước hoặc được force-add. Kiểm tra nội dung thực tế đã stage.

```sh
git status --short
git diff --cached --stat
git diff --cached --check
git diff --cached
```

Push branch rồi mở hoặc cập nhật PR, trừ khi maintainer đã cho phép rõ ràng việc
công bố thẳng lên `main`. Fetch nhánh đích trước, tích hợp thay đổi đồng thời và
push không force. Ghi kết quả hosted cho đúng head đã công bố. Maintainer hoặc
reviewer được giao quyền merge PR đã cho phép sau khi kiểm tra diff và các gate.
Sửa gate lỗi rồi xem kết quả mới; run xanh ở SHA trước không xác minh head mới.

## Tài liệu riêng trong workspace

Source công khai gồm code ứng dụng, fixture kiểm thử được hỗ trợ và tài liệu
dành cho người đóng góp. Workspace của maintainer còn chứa tài liệu riêng.
Kiểm tra có chủ đích các đường dẫn mới theo ignore rules được version hoá.
[.gitignore](../.gitignore)

| Tài liệu giữ riêng | Lý do |
|---|---|
| `todo.md`, `states.md` | Sổ cái tại máy, lịch sử quy trình và ghi chú làm việc |
| `chunks/`, `BUNDLE.md` | Sổ sách và hợp đồng relay |
| `tools/carve-account.txt` | Source độc quyền của bên thứ ba được trích xuất |
| Script bảo trì bị ignore và công cụ unwrap | Đường dẫn tại máy, bối cảnh lane và đầu vào relay riêng |
| `.audit-fix-evidence/` | Receipt thô, dữ liệu tạm và artifact stage tại máy |
| Thông tin đăng nhập, profile runtime và capture riêng | Dữ liệu tài khoản và người dùng |

Giữ giá trị thông tin đăng nhập ngoài source, commit message, log và báo cáo.
Tên biến như `savedPw` và trường ví dụ rỗng cần được review theo ngữ cảnh. Kiểm
tra link tài liệu có phụ thuộc đường dẫn riêng hay không, ghi các quyết định mà
người đóng góp cần vào tài liệu dùng đường dẫn tương đối trong repository.

## Release

Maintainer chọn phạm vi release. Tuân thủ luật bảy file mang version và quy
trình phát hành hiện hành. Chỉ công bố tag đã được cho phép trỏ tới full SHA
nguồn cùng executable, ZIP có version, bản ghi SHA-256 và `delcc.exe.sig` ràng
buộc version tương ứng. Đính kèm bằng chứng build/check/toolchain hiện có từ cùng
nguồn và build. Công bố source không cho phép tự phát hành binary hay thay tệp
thực thi đang được dùng. Không thay asset đã công bố bằng build khác dưới tag cũ;
sửa runtime cần version mới. Việc ký, provenance và tái dựng độc lập cần bằng
chứng riêng cho từng tuyên bố.
[CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md)
· [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md)

## Lịch sử công bố

Lần công bố đầu tiên hoàn tất ngày 2026-10-25 tại commit `b5f8163`. Đợt kiểm tra
staging ban đầu loại các file relay riêng và đổi link workspace tuyệt đối sang
link tương đối trong repository. Đợt kiểm tra đó ghi lại trạng thái lúc công bố
ban đầu. Mỗi lần đóng góp tiếp theo vẫn cần review nội dung của chính nó.

Dự án chuyển sang PolyForm Noncommercial 1.0.0 trong pass #75. File giấy phép
trong repository quy định các điều khoản. [LICENSE](../LICENSE)
