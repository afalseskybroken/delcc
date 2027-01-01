# Đóng góp vào delcc

*Bản tiếng Anh: [CONTRIBUTING.md](CONTRIBUTING.md).*

Đọc tài liệu này trước khi mở PR. Thay đổi đóng góp phải giữ các nguyên tắc
hành vi của dự án và vượt qua những bước kiểm tra liên quan. Ghi rõ bước nào
đã thực sự chạy và giữ mã thoát của chúng. Phần đóng góp được phân phối theo
[giấy phép PolyForm Noncommercial 1.0.0](LICENSE) của repository.

## Điều kiện chuẩn bị

- Node 22.x từ 22.13.0, hoặc Node từ 24.0.0 trở lên, có
  `node:module.stripTypeScriptTypes`. Node 23 nằm ngoài phạm vi đã khai báo.
  Chạy `node scripts/check-runtime.mjs` để kiểm tra runtime đang chọn.
- Rust từ 1.90.0, gồm `rustfmt` và Clippy, cùng các điều kiện tiên quyết của
  Tauri v2 cho hệ điều hành đang dùng. Bản dựng Windows dùng WebView2 và bộ
  công cụ MSVC. Xem yêu cầu nền tảng trong [BUILDING.vi.md](docs/BUILDING.vi.md).
- Cài đồ thị phụ thuộc npm đã commit bằng `npm ci`; lệnh native dùng tệp khóa
  Cargo đã commit qua `--locked`. Chỉ các đầu vào này chưa đủ chứng minh hai
  lần biên dịch tạo ra tệp thực thi giống hệt từng byte.
- Cài Chrome hệ thống cho bảy bộ kiểm thử trình duyệt ngoại tuyến và
  `cargo-audit` cho bước kiểm tra cảnh báo phụ thuộc native. Hướng dẫn build
  liệt kê phiên bản công cụ hiện hành và điều kiện cho các phép thử nhanh
  Python/C++/trình gỡ lỗi tùy chọn.

## Các giao diện

`DELCC_LAYOUT` chọn giao diện cho bản dựng native: `tmath` là giao diện mặc
định hướng tới sự tương đương với ứng dụng chính thức, `baseplate` giữ giao
diện tab ban đầu, còn `wip` giữ trang chủ dạng lưới thử nghiệm. Hai giao diện
sau dùng chung `src/main.ts`. Khi sửa mã chung, cần bảo toàn các giao diện và
từ điển liên quan; chỉ chọn được giao diện không chứng minh đủ tính năng
tương đương hay đã kiểm thử GUI.

Dựng frontend trước Cargo: `generate_context!` nhúng `../dist`. Frontend bị
thiếu hoặc đang ghi dở có thể gây lỗi biên dịch native với thông báo khó hiểu.

## Bộ kiểm tra bắt buộc: chạy đủ và giữ mã thoát thật

Chạy các lệnh cục bộ được hỗ trợ từ thư mục gốc của repository:

```sh
npm run check
# Thêm kiểm tra advisory/build/test/Clippy native khi sửa mã native:
npm run check:native
```

[Trình chạy cục bộ](scripts/check.mjs) quy định danh sách và thứ tự thực thi.
Nó gồm kiểm tra khả năng runtime, TypeScript, lint, định dạng tăng dần cho cả
frontend **và Rust**, hồi quy cập nhật/hồ sơ, tính nhất quán i18n và phiên bản,
các bộ Markdown/phiên/markup/lưu trữ/vòng đời/hạ tầng, giao diện cũ, cài đặt,
đồ thị, Vite, tính đầy đủ của tài nguyên, bảy bộ trình duyệt ngoại tuyến chạy
tuần tự và cảnh báo phụ thuộc npm. Vì có định dạng Rust, ngay cả
`npm run check` cũng cần `rustfmt`; riêng máy chủ phát triển frontend không
cần Rust. Biến thể native chạy thêm RustSec, build/test với tệp khóa và Clippy
cho mọi target, coi cảnh báo là lỗi. Một tiến trình con thất bại sẽ dừng chuỗi.

Xem từng lệnh và điều kiện trong [BUILDING.vi.md](docs/BUILDING.vi.md), cùng
[workflow CI](.github/workflows/ci.yml) cho các kiểm tra Windows/Linux, bộ
công cụ tối thiểu và từng feature native độc lập. Các phép thử native tường
minh chạy thêm trường hợp Python/C++/trình gỡ lỗi; một số mặc định bị bỏ qua.
Một lượt chạy cục bộ thành công không xác nhận các bước chưa chạy đó, hành vi
macOS, GUI sau khi cài đặt hay hành vi của hệ thống chấm thật.

Chạy các bộ trình duyệt tuần tự trong cùng checkout. Chúng dùng fixture Vite
ngoại tuyến, Chrome hệ thống, `--headless=new` và ẩn cửa sổ tiến trình con trên
Windows. Giữ cờ `--experimental-vm-modules` tường minh của các bộ dùng VM. Giữ
các biến Git không tương tác trong môi trường tiến trình con tự động; không
sửa xác thực toàn cục của người dùng hay mở cửa sổ hiển thị để né lỗi bộ máy
kiểm thử.

Không suy ra mã thoát của lệnh từ bộ lọc ở cuối đường ống. Ghi lại trạng thái
lệnh gốc ngay sau khi chạy, hoặc dùng trình chạy có lưu trạng thái đó.

- `lint-i18n` yêu cầu mọi khóa UI có trong **en-US, vi-VN, zh-CN** và interface
  `Dict` tại `src/i18n/index.ts`.
- `lint-versions` yêu cầu cả **bảy** tệp mang phiên bản nhất quán:
  `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`,
  `src-tauri/Cargo.lock`, `package-lock.json`, `README.md` và `README.vi.md`.
  Manifest/tệp khóa dùng `X.Y.Z-tag`; README dùng tên bản phát hành cho người
  đọc, chẳng hạn `v0.3.64a-alpha`. Hai cách viết đều có chủ đích.
- Thay đổi markup cần kiểm tra hồi quy tương ứng. `text(key, vars)` nhận biến
  thô và escape đúng một lần cho HTML; setter `textContent`/title/ARIA nhận
  bản dịch thô từ `t()`.
- Kiểm tra hồi quy mới phải được đưa vào CI. Bản tài liệu tiếng Việt phải giữ
  cùng tuyên bố, giới hạn và phạm vi kiểm chứng với bản tiếng Anh.

Cảnh báo npm mức high/critical trong phụ thuộc production chặn bước kiểm tra.
Trình chạy lưu báo cáo JSON và truyền mã thoát npm thật cho
`scripts/check-advisory-policy.mjs`; phản hồi sai định dạng hoặc lỗi dịch vụ
bị tính là thất bại. Low/moderate vẫn hiển thị để xem xét. Một bước riêng cũng
kiểm tra mức critical trên toàn bộ phụ thuộc. Lỗ hổng RustSec chặn CI main/PR
và bản dựng bằng chứng; thông báo bảo trì vẫn hiển thị để phân loại xử lý.
Không khẳng định có đường cơ sở lịch sử mà số advisory không được tăng.

## Kiểu commit

Giữ mỗi commit tập trung vào một vấn đề khi có thể:

- `fix:` — sửa lỗi; mô tả triệu chứng và nguyên nhân đã biết.
- `feat:` — thêm hành vi.
- `docs:` — chỉ sửa tài liệu.
- `release:` — chuẩn bị phiên bản và các tệp phát hành.

## Tóm tắt nguyên tắc: bản đầy đủ trong SUCCESSION.md

Xem hướng dẫn bàn giao công khai tại [SUCCESSION.vi.md](docs/SUCCESSION.vi.md).

1. **Trung thực hơn bóng bẩy.** Không nút giả, luồng dựng phông hay cắt ngắn
   im lặng. Không đưa hành vi chưa hoàn thiện vào ứng dụng và phải nêu giới hạn.
2. **Máy của người dùng thuộc về người dùng.** Run trên Windows dùng token
   hạn chế ở mức toàn vẹn LOW để giới hạn ghi; vẫn có thể đọc và truy cập
   mạng. Biên dịch, gỡ lỗi và tác vụ worker phân tán giữ quyền của người dùng.
   Việc chấp thuận thực thi qua native không chứng minh có sandbox đầy đủ.
   Giữ đúng danh mục mạng thực tế trong [SECURITY.vi.md](docs/SECURITY.vi.md)
   và cập nhật nó trong cùng thay đổi khi bề mặt mạng thay đổi.
3. **Mã hóa đúng một lần theo nơi nhận.** Dùng biến thô với `text()` cho HTML
   bản địa hóa, `t()` cho nơi nhận văn bản/title/ARIA, `esc()` cho nội suy HTML
   khác và `safeUrl` cho URL. Chỉ nhúng YouTube; DOMPurify là bước cuối của
   quá trình lọc markup.
4. **Kiểm tra dữ liệu cục bộ.** Giới hạn và kiểm tra dữ liệu đã lưu trước khi
   dùng. Một id tìm thấy trong localStorage không xác nhận quyền sở hữu hay
   quyền truy cập.
5. **Giữ kín thông tin xác thực.** Token không được xuất hiện trong log,
   commit hay tài liệu.
6. **Coi hợp đồng API là chỉ đọc.** Không tự bịa endpoint. Đối chiếu lời gọi
   tới hệ thống chấm với
   [đặc tả OpenAPI công khai](https://oj.tmathcoding.vn/api/v3/openapi.json).
   Nguyên tắc này giới hạn việc thay đổi hợp đồng; các thao tác ghi đã được
   tài liệu hóa và người dùng cho phép, như nộp bài, vẫn thuộc ứng dụng.
7. **Tôn trọng quyết định của người duy trì.** Thay đổi giấy phép, nhận diện,
   định hướng tương đương ứng dụng chính thức, phụ thuộc hoặc bề mặt mạng
   được phân phối cần quyết định rõ ràng của người duy trì. Áp dụng sự cho
   phép đã có đúng phạm vi của nó.

## Những gì nằm ngoài repository này

`todo.md`, `states.md`, các bản sao tài liệu API và khu chuẩn bị phát hành của
người duy trì là dữ liệu riêng trong workspace. Tham chiếu tới
`../docs/api-docs.md` hoặc `../tools/openapi-frontend.json` mô tả tài liệu cục
bộ tùy có đó. Bản clone mới không được kỳ vọng chứa chúng. Dùng mã nguồn/lịch
sử/tài liệu công khai và đặc tả OpenAPI công khai; chú thích tham chiếu riêng
thay vì xóa bối cảnh lịch sử. Không công bố thông tin xác thực hay khóa ký
trong quá trình bàn giao.

## Phát hành

Cần chỉ định của người duy trì để phát hành. Đặt phiên bản cho mã nguồn dự
kiến và chạy các bước liên quan trước khi biên dịch, ghi bằng chứng của tệp
phát hành. Tạo tag `vX.Y.Za-alpha` tại **commit nguồn có SHA đầy đủ**. Giữ
nguyên byte của bản đã công bố; lỗi sau phát hành cần phiên bản mới. Chỉ được
sửa tiếp trong cùng phiên bản khi phiên bản đó chưa phát hành.

Bộ tệp portable gồm `delcc.exe`, cùng tệp thực thi đó trong
`delcc-vX.Y.Za-alpha.zip`, `hash.txt` chứa
`delcc.exe SHA256=<UPPERCASE HEX>`, và chữ ký cập nhật tách rời tương ứng
`delcc.exe.sig`. Kèm bản ghi build, kết quả kiểm tra và bản ghi bộ công cụ
được quy trình phát hành yêu cầu. Tính SHA-256 đầy đủ riêng cho tệp thực thi
và tệp nén cuối cùng. Xem cách tạo, ký, đối chiếu nguồn và xác minh bản tải
xuống trong [RELEASE-VERIFICATION.vi.md](docs/RELEASE-VERIFICATION.vi.md).

Workflow tạo bằng chứng bản dựng thủ công tạo artifact; nó không công bố
Release. Các job ký và chứng thực nguồn gốc riêng cần kết quả thành công của
chính chúng. Giữ khóa ký ngoài Git. Chữ ký cập nhật khác với Authenticode của
Windows, chứng thực nguồn gốc GitHub và khả năng tái lập bản dựng độc lập.
Xem luồng người dùng tự bật tại
[AUTOMATIC-UPDATES.vi.md](docs/AUTOMATIC-UPDATES.vi.md).

## Pull request

Mô tả đã đổi gì và vì sao, đúng phạm vi nguồn/kiểm tra và kết quả thực tế,
cùng cập nhật SECURITY.md khi bề mặt mạng thay đổi. Giữ các phát hiện kiểm
toán có ngày tháng và liên kết bản sửa thay thế. PR thêm telemetry, phân tích
hành vi, cập nhật ép buộc hay endpoint không được tài liệu hóa vi phạm các
nguyên tắc của dự án.
