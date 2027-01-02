# Kiểm tra bản tải delcc và bản ghi build

Bản EN: [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md).

Receipt công khai hiện tại: [v0.3.64a-alpha, ngày 2/1/2027](RELEASE-2027-01-02.vi.md).
Receipt ghi build Windows x64 đúng nguồn, chữ ký cập nhật ràng buộc phiên bản,
provenance GitHub có ràng buộc và kết quả kiểm cả bảy tệp tải công khai.
[Receipt v0.3.63a-alpha](RELEASE-2027-01-01.vi.md) và candidate nội bộ bên dưới
vẫn là bản ghi lịch sử riêng. Commit nguồn hay tài liệu về sau không đổi nguồn
hay xác minh lại executable đã tải trước đó.

## Trước khi chạy

Dùng `delcc.exe`, ZIP asset có tên theo version và `hash.txt` của cùng một
release. Dùng đúng tên asset trên trang release; với `v0.3.64a-alpha`, ZIP asset là
`delcc-v0.3.64a-alpha.zip`. `hash.txt` chỉ chứa SHA-256 của executable, không
có digest của ZIP. Trong PowerShell:

~~~powershell
Get-FileHash -LiteralPath .\delcc.exe -Algorithm SHA256
Get-FileHash -LiteralPath .\delcc-v0.3.64a-alpha.zip -Algorithm SHA256
Get-Content -LiteralPath .\hash.txt
Get-AuthenticodeSignature -LiteralPath .\delcc.exe | Select-Object Status, StatusMessage, SignerCertificate
~~~

So đủ 64 chữ số hex: đối chiếu `delcc.exe` với `hash.txt`, và đối chiếu ZIP với
digest hiển thị cho đúng release asset đó hoặc trong release notes. Dừng nếu thiếu
digest kỳ vọng hoặc digest khác. Byte khớp chỉ xác nhận file trùng digest đã công
bố; nếu cùng lấy từ một kênh bị xâm nhập thì không xác thực được nhà phát hành.
Chưa cấu hình chữ ký nhà phát hành. `delcc.exe.sig` là chữ ký cập nhật riêng ràng buộc version,
không phải chữ ký publisher Windows; updater native kiểm tra bằng khóa công
khai nhúng. Receipt công khai ghi xác minh đúng các byte đó, không phải build
khác cùng nhãn version. Authenticode trả trạng thái thật của file; không hứa reputation
SmartScreen, chữ ký publisher tin cậy hay tư cách thành viên catalog Windows.
Không suy ra source commit của exe chỉ từ chuỗi version.

## Chứng cứ build cho maintainer

Build từ full Git commit dự định với source tracked sạch và cả hai lockfile đã
commit. Dùng Node 22 LTS ≥ 22.13.0 hoặc Node ≥ 24.0.0, Rust ≥ 1.90.0, npm ci và cargo --locked; ghi phiên bản
công cụ chính xác, target, layout, feature và exit code gate thật. Build Vite trước
Rust. Stage exe xong mới tạo zip và tính SHA-256 riêng cho hai file cuối cùng.
Không ghi đè bản hash cũ bằng hash của build khác nhưng giữ nguyên tên.

.github/workflows/build-evidence.yml chỉ chạy khi dispatch thủ công. Nó checkout
full source SHA của GitHub, tắt persisted checkout credential, chạy các source gate/
native check ghi trong workflow, build Windows tmath rồi upload artifact gồm
delcc.exe, delcc.zip, hash.txt, checks.json, toolchain.txt và build-evidence.json.
Job build mặc định chỉ đọc repo và upload artifact CI, không xin OIDC hay publish
release. Trên `main`, job riêng dùng môi trường hạn chế `updater-signing` để đối
chiếu tệp thực thi với hồ sơ build và tải lên artifact chứa `delcc.exe.sig` nếu
đã cấu hình secret trong môi trường đó; thiếu secret khiến job ký trên main
thất bại. Runner ký không cài dependency ứng dụng. Dùng hai artifact cùng lần chạy. Đây
không phải Authenticode. Input attest_provenance mặc định true. Giữ true
sẽ chạy job GitHub provenance phụ thuộc riêng; chỉ job đó có contents:read,
id-token:write, attestations:write. Job dùng immutable revision actions/attest
đã pin trong workflow và create-storage-record:false. Nó publish metadata
attestation GitHub, không dùng secret code-signing và không publish release.
Release không tự dispatch luồng này. Workflow Windows unsigned mặc định đã chạy
thành công trên hosted runner cho source commit
30f660838380e0dcaefa331d589cca032359bdb6 trong run 48478288502. Run lịch sử đó
chỉ xác minh đường artifact mặc định; provenance chưa được bật khi ấy. Luồng
hiện tại đã được xác minh và có biên nhận được liên kết phía trên.

`scripts/write-build-evidence.mjs` yêu cầu thư mục gốc của checkout và danh sách
file tracked không rỗng. Nó từ chối khi file tracked hoặc index có thay đổi,
`GITHUB_SHA` không khớp hoặc HEAD thay đổi ở lần kiểm tra cuối. Nó ghi đầy đủ
commit và tree, hash byte từng file tracked và artifact, các lệnh
thực sự exit 0 và hash file toolchain. Nó không ghi đè output đã có; chỉ ghi metadata
CI cho phép, không dump environment, credential hay profile user. Bản ghi chỉ phủ
file tracked, không phủ file untracked. Dependency npm/Rust gắn với lockfile, không
được manifest này chứng minh là vô hại.

Hash source mô tả byte checkout sau xử lý `.gitattributes`. Các notice
Excalidraw `LICENSE-*.txt` được checkout có chủ đích thành CRLF trên mọi host,
trong khi blob Git giữ LF. Với build sau này, đối chiếu checkout sạch đúng
source có áp dụng attributes; chỉ so blob Git thô không đủ xác minh năm hash
tệp nguồn đó.

## Xác minh GitHub provenance tuỳ chọn

Để kiểm tra đúng các asset công khai của **v0.3.64a-alpha**, chạy các lệnh sau
trong shell tương thích `sh` đã cài GitHub CLI, từ thư mục cha chưa có
`delcc-v0.3.64a-alpha-verify`. Bản tải không thay thế tệp thực thi trong thư
mục hiện tại. Mỗi lệnh thất bại sẽ dừng script với đúng exit status của nó.

~~~sh
source_sha=0cb96b32ef114187a71d04e77da36d5307744c16
verify_dir=./delcc-v0.3.64a-alpha-verify
gh release download v0.3.64a-alpha --repo afalseskybroken/delcc \
  --dir "$verify_dir" --pattern delcc.exe \
  --pattern delcc-v0.3.64a-alpha.zip --pattern build-evidence.json || exit "$?"
for artifact in delcc.exe delcc-v0.3.64a-alpha.zip build-evidence.json; do
  gh attestation verify "$verify_dir/$artifact" --repo afalseskybroken/delcc \
    --signer-workflow afalseskybroken/delcc/.github/workflows/build-evidence.yml \
    --signer-digest "$source_sha" --source-digest "$source_sha" \
    --source-ref refs/heads/main --deny-self-hosted-runners || exit "$?"
done
~~~

Ví dụ ghim nguồn và signer của binary đã phát hành, **không phải** commit tài
liệu về sau hay `main` hiện tại. ZIP có version giữ nguyên byte archive gốc
của workflow, nên digest vẫn xác minh được theo subject `delcc.zip` đã được
attest dù tên công khai khác. Các lệnh này kiểm tra ba asset công khai có
attestation; không chạy ứng dụng và không xác minh chữ ký cập nhật riêng của
nó. Xem receipt đúng release được liên kết phía trên để biết cả bảy tệp công
khai và từng phép kiểm riêng.

Sau lần dispatch thành công có bật attest_provenance, dùng
GitHub CLI kiểm tra đúng file tải từ workflow artifact (lặp lại cho từng
artifact). Archive trong artifact của workflow có tên `delcc.zip`; tên này khác
ZIP asset có version trên trang Release. Bản công khai hiện tại đã được xác minh
provenance GitHub; receipt của đúng nguồn được liên kết phía trên.

Ví dụ cho artifact workflow dưới đây ghim full source và revision signer của
build v0.3.63a-alpha. Với build khác, chọn độc lập full revision nguồn/workflow
của nó; không thay bằng head hiện tại của nhánh.

~~~sh
source_sha=a75e60e315401480b04e8dba9b02414adbfd93c4
for artifact in delcc.exe delcc.zip build-evidence.json; do
  gh attestation verify "./$artifact" --repo afalseskybroken/delcc \
    --signer-workflow afalseskybroken/delcc/.github/workflows/build-evidence.yml \
    --signer-digest "$source_sha" --source-digest "$source_sha" \
    --source-ref refs/heads/main --deny-self-hosted-runners || exit 1
done
~~~

ZIP có version công khai có byte archive giống `delcc.zip` của lần chạy đó,
như receipt phát hành đã ghi. Khi kiểm tra bản tải công khai, dùng tên ZIP có
version thật trong vòng lặp. Giữ nguyên exit status thật của verifier.

Đối chiếu repo, source SHA và định danh workflow đã xác minh với đúng lần chạy
build-evidence.yml. Attestation hợp lệ từ workflow khác không phải build đang
được khẳng định. GitHub provenance gắn digest với workflow GitHub; không phải
chữ ký publisher Authenticode, reputation SmartScreen hay independent
reproducibility. Tắt provenance thì artifact không có attestation và verify phải
fail. Mặc định mới không tạo attestation cho build cũ. Mỗi bản build và kết quả
xác minh thực tế cần biên nhận riêng, kể cả biên nhận công khai hiện tại được
liên kết phía trên.

## Phần chưa được chứng minh

JSON tự nó là chứng cứ build local unsigned. Chỉ attestation GitHub optional
được verify riêng mới bổ sung provenance workflow; cả hai không phải xác thực
publisher Windows. Nó chỉ ghi các lệnh của job đó; browser/advisory/Linux/feature
job trong CI thường có coverage riêng. Nó không chứng minh independent reproducible
build, nguồn gốc binary cũ, object remote lịch sử còn fetch được, advisory RustSec/npm
hiện tại, trust store của host hay hành vi mạng live. Muốn kết luận reproducible,
build độc lập cùng source/công cụ/target/feature/input, so byte artifact và giải thích
khác biệt. Không suy ra kết luận đó từ hai source hash hoặc version giống nhau.

Xem [cập nhật tự động](AUTOMATIC-UPDATES.vi.md) về tùy chọn mặc định tắt, chữ ký và cài khi thoát.

31/12: job ký chạy Linux mới, chỉ tải module Tauri native theo lock và kiểm tra
integrity. Secret chỉ có ở bước ký; thiếu khóa trên main khiến job lỗi. Cần dispatch
thành công thật trước khi khẳng định ký/provenance; run unsigned cũ không chứng minh
luồng mới.

## Candidate nội bộ đã xác minh — 31/12/2026

Run [52934357787](https://github.com/afalseskybroken/delcc/actions/runs/52934357787)
ở source 00f6f1b5771c716eea8110003b692351ddc2e88c qua ba job build, ký và
provenance. EXE tải thật qua kiểm tra chữ ký bằng khóa production và phiên bản;
269 hash nguồn khớp Git, EXE trong ZIP giống hệt. GitHub CLI xác minh attestation
cho EXE, ZIP và build record với ràng buộc workflow, source SHA, main và runner
hosted. Xem [receipt đánh giá](ASSESSMENT-2026-12-31.vi.md) để biết digest và giới
hạn. Các receipt trong tương lai vẫn phải gắn với đúng artifact và source SHA.
Artifact nội bộ này không được đăng Release. Tại checkpoint 31/12 đó, bản công
khai 11/12 thiếu chữ ký cập nhật/provenance của workflow này. Receipt
v0.3.63a-alpha về sau ở đầu tài liệu thay thế trạng thái công bố cũ bằng một
build riêng từ source đã sửa.

Ngày 1 tháng 1 năm 2027: ứng viên này chứa regression ảnh trong liên kết R1.
[Đánh giá đợt 3](ASSESSMENT-2027-01-01.vi.md) ghi bản sửa và chỉnh fixture GDB.
Chữ ký, attestation lịch sử xác minh đúng byte và nguồn cũ; phải build lại
từ nguồn đã sửa trước lần phát hành sau.
