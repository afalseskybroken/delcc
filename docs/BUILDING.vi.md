# BUILDING.vi.md — công cụ, nền tảng, gate phát hành

delcc hướng tới các nền tảng Tauri v2 hỗ trợ. Windows x64 là nền tảng desktop
của maintainer. CI hosted cũng chạy build, unit test, Clippy và các fixture
debugger Python/Rust trên Linux. Các ghi chú dưới đây chỉ rõ phần kiểm chứng
runtime còn thiếu. Bản gốc tiếng Anh tại [BUILDING.md](BUILDING.md).

## Yêu cầu

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Node.js | 22 LTS ≥ 22.13.0 hoặc ≥ 24.0.0 | Gate dùng `node:module.stripTypeScriptTypes`; chạy `node scripts/check-runtime.mjs` |
| npm | đi kèm Node | |
| Rust | ≥ 1.90.0 | khuyến nghị `rustup` |
| Webview nền tảng | xem dưới | Tauri dùng webview hệ thống |
| Công cụ build native | VS C++ Build Tools trên Windows, Xcode CLT trên macOS, build-essential trên Linux | Cần cho build Rust/Tauri native |
| Toolchain CPH | Compiler C/C++ hoặc Python theo ngôn ngữ đã chọn | Được dò từ PATH hoặc executable đã cấu hình lúc chạy |

Ghi chú webview theo nền tảng:

- **Windows**: WebView2 Runtime (có sẵn trên Win11; bundler Tauri có thể tự tải).
  Rust toolchain: `x86_64-pc-windows-msvc` là host đã kiểm chứng (VS Build Tools
  với workload C++). Host GNU có thể link nhưng chưa thử.
- **macOS**: WKWebView, có sẵn theo OS. Xcode CLT cho linker.
- **Linux**: `webkit2gtk-4.1` + các gói dev (`libgtk-3-dev`,
  `libayatana-appindicator3-dev`, `librsvg2-dev`, patchelf) — bộ prerequisite
  chuẩn của Tauri v2.

## Chỉ frontend (không cần Rust)

```
cd delcc   # thư mục clone mặc định mang tên repository
npm ci
npm run dev      # Vite dev server; gọi API cần server cho phép CORS
npm run build    # tsc + vite → dist/
```

Browser thuần dùng `fetch` và có thể đặt custom header khi server cho phép CORS. Nó không có bridge Tauri, DPAPI, proxy HTTP native hay runner CPH; khả năng gọi API phụ thuộc CORS của server.

Chế độ phát triển browser lưu credential không mã hóa trong browser profile; dùng
account giả/test. Đây là giới hạn khác với secure store desktop: lỗi lưu native
không cho phép fallback plaintext. Ảnh/embed tự tải có thể tiết lộ metadata mạng
cho host. Settings có tải media thủ công, mặc định tắt; giữ lựa chọn đã lưu.
Xem [đối chiếu đánh giá](ASSESSMENT-2027-01-01-W4.vi.md).

## Build đầy đủ (Tauri)

```
cd delcc   # thư mục clone mặc định mang tên repository
npm ci
npm run tauri dev     # shell dev với hot reload. Dừng trước khi build.
npm run tauri build   # bundle release; targets: "all" (xem src-tauri/tauri.conf.json)
```

Trên máy Windows của maintainer, output Cargo được chuyển ra ngoài cây nguồn:
`$env:CARGO_TARGET_DIR='C:\rust-target'` trong PowerShell. Máy khác không bắt
buộc dùng vị trí này. Checkout khác có thể ghi đè output dùng chung; ghi SHA
nguồn/layout/feature và sao chép artifact thuộc lần build của mình trước lần
build tiếp theo.

Bundle theo nền tảng: Windows → MSI (WiX) + installer NSIS; macOS → .app/.dmg;
Linux → .deb/.appimage. `productName: delcc`, identifier `vn.delcc.app`. Đây là
target bundle được cấu hình, không phải chứng cứ mọi installer đã được build
và thử. Identifier góp phần xác định cả kho webview lẫn thư mục dữ liệu Tauri.
Trên Windows, blob native bảo mật nằm trong `%APPDATA%\vn.delcc.app\secure`,
tách biệt với localStorage webview. Đổi identifier có thể làm profile/token/
thiết lập cũ không còn được tìm thấy; cần quyết định migration.

### Windows (đường đã kiểm chứng)

1. Cài VS Build Tools (workload C++) + Rust MSVC + Node.
2. `npm ci`, rồi `npm run tauri build`.
3. Lần build Cargo đầu tải và biên dịch cây dependency đã khóa; có thể mất nhiều
   phút và cần **xác minh mã thoát thật**. Xem cảnh báo trong
   [AGENTS.md](../AGENTS.md#build-and-gate-discipline). Một build
   "thành công" với chuỗi version sai là false positive do exit code bị pipe nuốt.
   Chuyện này từng xảy ra; được ghi lại để không lặp lại.

### Phạm vi kiểm chứng runtime trên macOS / Linux

- Trạng thái nộp công khai/bài tập chưa rõ dùng lệnh metadata native riêng.
  Windows có `secure-store` giữ DPAPI; build native khác dùng JSON giới hạn dạng
  thường trong app data với quyền OS riêng tư. Đây là lựa chọn khi compile,
  không phải fallback sau lỗi lưu trữ. Credential và phục hồi contest chứa
  source nguyên bản vẫn cần DPAPI. Vòng đời metadata native, restart bản đã
  cài và GUI macOS cần receipt nền tảng riêng; build thành công không xác lập
  các kết quả đó. Xem [đánh giá uncertainty](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md).
- Các lần chạy Linux hosted có ngày đã qua build dùng lockfile, unit test,
  Clippy cho mọi target và fixture producer Python 3.12/consumer Rust.
  [Bản ghi ngày 6 tháng 12](PF04-PF06-08-VERIFICATION-2026-12-06.vi.md) và
  [đánh giá intent ngày 1 tháng 1](ASSESSMENT-2027-01-01-INTENTS.vi.md) nêu phạm
  vi nguồn/lần chạy tương ứng; không chứng minh kết quả cho source sửa sau đó.
- CPH tương tác và vòng đời GUI trên Linux, việc thực thi trên macOS cùng phạm
  vi dọn tiến trình con rộng hơn trên Unix vẫn cần kiểm chứng riêng. Runner Unix
  dùng process group và readiness polling. Giới hạn bộ nhớ bằng Windows Job
  Object áp dụng trên Windows và được bật mặc định trong Cargo.
- Ký/notarize bundle macOS chưa cấu hình. Gatekeeper có thể chặn build chưa ký;
  repository không tuyên bố đã kiểm chứng việc cài đặt trên macOS.

## Chọn layout (thời điểm build)

Layout được nướng vào binary lúc build — **không phải** thiết lập runtime. Shell
Rust đọc biến môi trường `DELCC_LAYOUT` khi `cargo` biên dịch
(`src-tauri/src/main.rs`, `option_env!`), và `src/main.ts` boot đúng layout mà
shell báo:

```
DELCC_LAYOUT=tmath npm run tauri dev      # nhánh parity (bản người dùng đang chạy)
DELCC_LAYOUT=baseplate npm run tauri dev  # UI tab gốc (chọn rõ)
DELCC_LAYOUT=wip npm run tauri dev        # bản thử nghiệm UI gốc sớm
```

Build release cũng vậy: `DELCC_LAYOUT=tmath npm run tauri build`. Bỏ qua biến thì
ra **tmath**. PowerShell: `$env:DELCC_LAYOUT="tmath"` trước khi build.
Tiêu đề mặc định của cửa sổ `tmath` là `delcc`. Các layout khác dùng
`delcc — custom frontend`. Tiêu đề tùy chỉnh được ưu tiên.

## Bộ test

`npm run check` chạy tuần tự frontend/hạ tầng, Vite, asset closure, cả bảy
browser suite offline và hai chính sách npm audit. Nó cũng kiểm phạm vi Rust
format hiện hành, nên cần Rustfmt. `npm run check:native` thêm native build/
test/Clippy locked và RustSec; cài trước bằng
`cargo install cargo-audit --version 0.22.2 --locked`. Đặt CARGO_TARGET_DIR và
mức song song phù hợp máy trước lệnh native. CI vẫn kiểm riêng ma trận mức
toolchain tối thiểu/platform/feature và các smoke native opt-in. Lỗi dừng chuỗi
local với exit status thật.

| Bộ | Lệnh |
|---|---|
| Type check | `npx tsc --noEmit` |
| Lint source và định dạng tăng dần | `npm run lint` và `npm run format:check` |
| Vòng đời cập nhật tự động | `node --test scripts/test-app-updates.mjs` |
| Link profile và cài đặt cập nhật tự nguyện | `node scripts/test-profile-ui.mjs` — fixture Vite offline, Chrome hệ thống |
| Node runtime | `node scripts/check-runtime.mjs` |
| Hồi quy hạ tầng | `node --test scripts/test-audit-infra.mjs` |
| Auth/storage/stream dùng chung | `node --experimental-vm-modules scripts/test-audit-shared.mjs` |
| Vòng đời/dữ liệu frontend | `node --experimental-vm-modules scripts/test-audit-frontend.mjs` |
| Quyền sở hữu testcase layout cũ và Settings | `node scripts/test-legacy-ui.mjs` và `node scripts/test-settings-ui.mjs` |
| Trạng thái workspace, bài tập và cộng đồng (browser offline) | `node scripts/test-audit-workspace.mjs` — hàm production được trích, Chrome hệ thống |
| Regression graph | `node scripts/test-audit-frontend-graph.mjs` |
| Bundle closure | `node scripts/test-dist-closure.mjs` — sau build |
| Lệch khoá i18n (3 locale + interface Dict) | `node scripts/lint-i18n.mjs` |
| Nhất quán phiên bản (manifests + tên release README) | `node scripts/lint-versions.mjs` |
| Byte phông/notice và archive đã khóa trong danh mục | `node scripts/check-font-provenance.mjs`; thêm `--dist` sau build để kiểm tra tệp được đóng gói. Chỉ bao phủ các mục trong danh mục, không giải quyết nguồn tác giả lịch sử hay khả năng tái tạo còn thiếu. |
| Render markdown của đề bài | `node --experimental-vm-modules scripts/test-tmath-md.mjs` |
| Toàn vẹn phiên đăng nhập | `node --experimental-vm-modules tools/verify-session-integrity.mjs` |
| Bộ browser (statement) | `node scripts/test-tmath-statement.mjs` — fixture Vite offline, Chrome hệ thống |
| Gate khởi động CSP (browser) | `node scripts/test-tmath-boot.mjs` |
| Tải font Monaco và vị trí caret khi gõ (browser) | `node scripts/test-tmath-editor.mjs` |
| Vòng đời panel Tools (browser) | `node scripts/test-tmath-tools.mjs` |
| Tương thích Mermaid/KaTeX (browser ngoại tuyến) | `node scripts/test-audit-mermaid.mjs` |
| Advisory phụ thuộc | `npm audit --omit=dev --audit-level=high` — chặn high/critical production |
| Test Rust | `cargo test --locked` trong `src-tauri/` |
| Lint Rust | `cargo clippy --locked --all-targets -- -D warnings` — warning là lỗi |
| Security markup | `node --test scripts/security-markup.test.mjs` |

Chính sách advisory chặn high/critical production; low/moderate vẫn cần review.
Gate ghi output của `npm audit --omit=dev --audit-level=high --json`, rồi đưa
đường dẫn báo cáo và mã thoát thật cho `scripts/check-advisory-policy.mjs`.
Lỗi dịch vụ hoặc báo cáo thiếu dữ liệu làm gate thất bại. Lệnh thứ hai
`npm audit --audit-level=critical` còn chặn critical trong cả dependency phát
triển. Không có chính sách “baseline không tăng” hay tuyên bố hiện không có
advisory. Khi dịch vụ không truy cập được, trạng thái là chưa xác minh.

Các ghi chú pass #75 và lỗi máy ngày 2026-10-25 dưới đây là lịch sử có ngày, không phải kết quả của checkout hiện tại. Các đường `tools/claude11/verify/*` đã bị xoá, không phải gate đang có.

Ghi chú pass #75: các dòng phụ trước đây (transport-probe, công thức
stop-semantics CPH, solve-jsdom) nằm dưới `tools/claude11/verify/` — payload
lane đó đã bị xoá; bộ i18n lint được vendor về `scripts/i18n-lint.mjs`
(`scripts/lint-i18n.mjs` là wrapper). Harness transport-probe vốn đã mục ruỗng
(0/6 — fixture VM của nó từ chối `import "./applog"` của transport.ts).

Caveat môi trường lịch sử (2026-10-25, máy/lần chạy đó): binary g++ (MinGW)
khi bị spawn thì segfault và `python3` trên PATH là Store stub, nên các cph test
cần g++/python thật sẽ đỏ ở đây. Bộ stop-semantics miễn nhiễm (fixture build bằng
rustc). Kết quả đỏ chưa phải là regression của code cho đến khi bạn loại trừ
yếu tố máy.

## Kiểm tra debugger native opt-in

Suite Rust mặc định bỏ qua smoke cần toolchain thật hoặc desktop tương tác.
Trên Windows, chọn compiler và Python bằng đường dẫn tuyệt đối, đặt GDB tương
ứng vào PATH rồi chạy tuần tự với timeout ngoài (ví dụ step CI ba phút):

```powershell
$env:DELCC_TEST_CPP = 'C:\path\to\g++.exe'
$env:DELCC_TEST_PYTHON = 'C:\path\to\python.exe'
# Từ src-tauri, với DELCC_LAYOUT=tmath và frontend dist hợp lệ:
cargo test --locked cph::tests::production_ -- --ignored --test-threads=1
cargo test --locked production_pdb_locals_wire_boundaries_smoke -- --ignored --test-threads=1
cargo test --locked native_debugger_consent_cancel_smoke -- --ignored --test-threads=1
cargo test --locked restricted_run_environment_smoke -- --ignored --test-threads=1
```

Lệnh đầu gồm fixture GDB/PDB idle/active trong process riêng, gọi cùng helper
với app Exit và kiểm process chết, dọn thư mục, giải phóng owner; không phát
GUI exit event thật. Lệnh native_debugger_consent_cancel_smoke hiện ngắn rồi tự
đóng hộp consent Windows; cần desktop tương tác. Smoke môi trường kiểm tra Python
bị hạn chế không nhận secret giả, vẫn nhận SYSTEMROOT và không đổi môi trường
tiến trình cha. Từ root repo, chạy producer regression bằng
Python 3.12+: `python tools/audit-pdb-repros-2026-12-02.py`. CI chạy suite
producer và smoke Rust producer/consumer trên Windows/Linux; kết quả Windows
local không thay thế lần chạy hosted.

Cả hai job CI native còn chạy
`cargo test --locked production_gdb_start_step_nonzero_exit_stop_smoke -- --ignored --test-threads=1`
với timeout ngoài ba phút. Fixture cần đường dẫn tuyệt đối tới compiler C++ và
GDB cùng thư mục; nó chỉ cấp quyền cho đúng đường dẫn debugger đó trong state
test mới. Test kiểm khởi động thật, một bước, mã thoát 7 và Stop, không mở hộp
thoại native hay thay đổi chính sách phê duyệt production.

`cargo test --locked production_pdb_ -- --ignored --test-threads=1` chọn các smoke
chỉ cần Python cho wire và I/O qua đường production, gồm mã thoát và thông báo lỗi cuối. CI Windows và Linux đều
chạy filter này với đường dẫn Python tuyệt đối và timeout ngoài ba phút. Các
assertion kiểm tiến độ thật khi có nhiễu sai nonce, output flood có giới hạn,
cleanup sau EOF điều khiển, timeout/khôi phục khi lệnh bị đọc mất và khôi phục
sau output điều khiển chưa xuống dòng. Fixture output dở kiểm prefix ngắn,
lặp lại và dài hơn 256 KiB, cùng `repr` ghi nhiễu trước reply locals, rồi xác minh
Stop và cleanup. Regression producer/consumer giữ nguyên biên từ chối toàn bộ
reply trên wire. Fixture đánh cắp lệnh chủ ý chờ deadline production 30 giây.
Ký tự phân cách đầu và ghi trọn dòng xử lý lỗi framing có thể tránh; không bảo
đảm ghi nguyên tử hoặc cô lập code thù địch chạy chung process Python.

## Nghi thức phát hành

1. Cập nhật cả bảy file phiên bản **trước khi** chạy gate và build. Ví dụ, tag
   `v0.3.62a-alpha` tương ứng với phiên bản máy `0.3.62-alpha` trong `package.json`,
   `package-lock.json` (cả hai vị trí ở gốc), `src-tauri/Cargo.toml`,
   `src-tauri/Cargo.lock` (package của ứng dụng) và `src-tauri/tauri.conf.json`.
   Tiêu đề trong cả hai README dùng tag phát hành.
2. Chạy các gate, build mới frontend trước Rust và ghi đầy đủ commit nguồn,
   toolchain, layout và kết quả kiểm tra vào sổ theo dõi của maintainer.
3. Chuẩn bị `delcc.exe`, ZIP có tên kèm phiên bản và chỉ chứa đúng file thực thi
   này, cùng `hash.txt` ghi `delcc.exe SHA256=<UPPERCASE HEX>`. ZIP trong ví dụ
   trên có tên `delcc-v0.3.62a-alpha.zip`. Cập nhật portable có chữ ký còn cần
   `delcc.exe.sig`; dùng signer cô lập chỉ dành cho main và kiểm chữ ký rời với
   executable cùng phiên bản cuối. Không đưa khóa riêng vào source, job build
   thông thường hay artifact.
4. Ghi SHA-256 của từng file cuối cùng và đăng checksum ZIP riêng trong release
   notes hoặc metadata asset. Khi dùng workflow chứng cứ, giữ source manifest,
   build record và asset provenance. Xem
   [kiểm tra phát hành](RELEASE-VERIFICATION.vi.md) và [xuất bản](PUBLISH.vi.md)
   về bộ artifact đầy đủ, kiểm đúng source và giới hạn nhà phát hành/tái lập.
   Chữ ký cập nhật không cung cấp Windows Authenticode hay build tái lập độc lập.

## CI theo target và feature

CI khai báo Windows default build/test/clippy, check không default và từng feature
custom-protocol, fonts-enum, job-mem-cap, secure-store độc lập. Linux cài prerequisite
desktop Tauri rõ trong workflow rồi chạy build, unit test và Clippy all-targets
đều có khóa. Lần chạy hosted thành công chứng minh các lệnh đó trong lần chạy ấy;
sửa workflow trên Windows local không chứng minh Linux chạy được hay sandbox Unix
ở phạm vi rộng hơn đúng. Xem [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md)
về workflow build, ký cô lập và provenance thủ công.

Xem [cập nhật tự động](AUTOMATIC-UPDATES.vi.md) về tùy chọn mặc định tắt, chữ ký và cài khi thoát.

## Định dạng áp dụng dần và thực thi source — 31/12/2026

Nguồn được format dùng LF qua `.gitattributes`, kể cả checkout Windows mới
với `core.autocrlf=true`. Giữ ngoại lệ byte vendor và fixture đã ký; không
cần đổi cấu hình Git toàn cục.
Checkout đang có có thể giữ CRLF cũ đến khi file được ghi lại;
`npm run format` áp dụng style đã kiểm cho các file trong danh sách của nó.

Chạy `npm run format:rust:check` sau khi cài Rustfmt. Danh sách đầu vào hiện gồm
updates.rs, execution_consent.rs, toolchain_path.rs và submission_warnings.rs;
Rustfmt còn theo module được khai báo, gồm update_tests.rs. Danh sách trong
package.json là nguồn chính thức, không phải tuyên bố định dạng cả cây. CI Windows/Linux cài
rustfmt rõ ràng. Browser chạy --headless=new, tiến trình con ẩn console và Git
test không hỏi credential; không đổi môi trường của người dùng.

Run/Compile production cần đối thoại Windows trước khi xử lý source; nền tảng
khác từ chối khi không có đối thoại. Fixture integration chỉ cấp quyền cho state
test của chính nó. Smoke hủy consent native có hiện hộp thoại nên không chạy
trong bộ test local không tương tác.
