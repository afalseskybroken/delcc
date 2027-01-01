# Sổ sửa lỗi và phân xử kiểm toán — 2026-12-02

**Bản ghi lịch sử, không phải danh sách việc hiện hành.** Trạng thái triển khai,
phiên bản phụ thuộc, số kiểm thử và nhánh bằng chứng chưa chạy bên dưới mô tả
đợt sửa ngày 2 tháng 12 cùng các cập nhật có ngày rõ ràng. Đây không phải lần
audit mới của mã nguồn hôm nay. Đọc [mục lục audit](docs/AUDITS.vi.md) để theo
dõi các sửa đổi về sau, [hồ sơ kết quả nộp bài chưa rõ](docs/ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md)
cho đợt sửa này, và [SECURITY.vi.md](docs/SECURITY.vi.md) cho công bố hiện hành.
Bản này giữ đủ 95 ID ban đầu cùng ước lượng kế hoạch, không nâng trạng thái
chứng minh của các mục lịch sử.

**Kiểm tra ngày 6 tháng 12:** [PF04 và PF06–08](docs/PF04-PF06-08-VERIFICATION-2026-12-06.vi.md)
đã sửa và xác minh local bằng consent Windows thật, exit helper, failed retirement,
producer/consumer và deadline. Trạng thái row bên dưới là snapshot lịch sử;
proof hosted/toolchain tối thiểu và GUI event được ghi giới hạn riêng.

**Cập nhật ngày 3 tháng 12:** [phân xử review PR cục bộ](docs/PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md) ghi sửa PF01/PF02/PF05/PF09, hai lỗi CI và năm PF runtime còn mở. Biên nhận/artifact/trạng thái ngày 2 tháng 12 bên dưới là lịch sử tại8229aee; dùng báo cáo mới để xem trạng thái tiếp theo, không suy ra đóng toàn bộ.

Nhánh: `auditfix/2026-12-02`
Mã nguồn gốc: `ad564ead98f01d672d030f66b01ded327d744a75`
Phiên bản chưa phát hành: `0.3.61-alpha` / `v0.3.61a-alpha`.

63 mục sửa lỗi ban đầu đã có thay đổi triển khai và bằng chứng kiểm tra trong phạm vi được nêu. Điều này **không** có nghĩa là đóng cả 95 mục: danh sách còn gồm 2 mục gia cố, 29 nhánh xác minh và 1 mục bảo trì. Các kết luận lịch sử, có điều kiện hoặc chưa tái hiện vẫn giữ nguyên giới hạn. [Sổ 95 mục và trạng thái đầy đủ](AUDIT-FIXES.md) và [dữ liệu công khai của từng mục](docs/audit-remediation-register-2026-12-02.json) dùng mã định danh ổn định để đối chiếu. Trường mô tả hướng sửa/xác minh là tiêu chí cần đạt, không phải lời khẳng định mọi kiểm tra đó đã được chạy.

[Báo cáo sau sửa lỗi](docs/POST-FIX-AUDIT-2026-12-02.vi.md) bổ sung chín quan sát còn mở: sáu P2 và ba P3. Báo cáo ghi riêng mức độ, độ tin cậy, cách tái hiện, công sức dự kiến và hướng sửa. Đây là trạng thái tại mốc ngày 2 tháng 12, thay thế nhận định hoàn tất trước lần rà soát thứ hai. [Tóm tắt bằng chứng không ký](docs/audit-evidence-2026-12-02.json) tách kiểm tra cục bộ đã chạy khỏi kiểm tra nền tảng, CI và xuất bản chưa chạy.

## Các đợt triển khai

1. **Hợp đồng dữ liệu dùng chung.** Xác thực cấu trúc ca kiểm thử, ID và tùy chọn ở các điểm nhập; giữ stdin rỗng hợp lệ và giới hạn 40 ca; hiển thị lỗi lưu. Di chuyển hồ sơ/token theo thứ tự giữ dữ liệu khôi phục cho tới khi có bản thay thế bền vững. JSON hỏng không xóa bản dự phòng hợp lệ, nhưng trường hợp token chuỗi rỗng còn mở ở PF01. Chuẩn hóa thời gian token và cho phép khởi tạo lại khi thất bại. Luồng SSE trình duyệt có giới hạn byte và hủy reader thuộc phiên.
2. **Vòng đời giao diện và lưu dữ liệu.** Gắn thao tác bất đồng bộ với tuyến, góc nhìn và phiên; bao gồm đăng nhập, Google, khóa/mã hóa, bài nộp, chạy và bắt đầu/gỡ lỗi. Stop có chủ sở hữu từ trước lần chờ đầu tiên. Bản nháp có phiên bản khôi phục và trạng thái lỗi ghi; sketch lưu dữ liệu ảnh cùng phần tử. Chặn kết quả lazy mount hoặc lập chỉ mục cũ chiếm góc nhìn mới. Đồng bộ lọc ID, phân trang, phạm vi truy vấn và mã hóa đầu ra đúng một lần.
3. **Đồ thị.** Thay DFS đệ quy bằng duyệt lặp; giới hạn 1.000 đỉnh, 5.000 cạnh và 512 KiB đầu vào. Giữ quy ước hai đầu mút bằng nhau biểu diễn đỉnh cô lập. Thống kê lấy cùng mô hình đã phân tích mà renderer sử dụng; đầu vào lỗi không xóa đồ thị trước. Phục hồi độ dày nét và tách ID nội bộ khỏi nhãn người dùng có thể đảo ngược.
4. **Sở hữu và giao thức native.** Gắn hủy với yêu cầu qua dọn phiên cũ, biên dịch, handshake và công bố. Lưu DPAPI bằng tệp cùng thư mục đã sync rồi thay thế nguyên tử; tuần tự hóa xóa. Tiến trình/capture/compiler vào Windows Job được sở hữu trước resume; giới hạn thời gian kết thúc và thu hồi. Sửa fallback công cụ, lỗi thư mục thiếu, đuôi UTF-8, phản hồi PDB JSON, lỗi batch, argv Go và mã thoát MI. Tách quyền dùng Windows API khỏi các feature hành vi không liên quan. Chuẩn hóa URL/IP và giới hạn worker DNS. Chín quan sát sau sửa ghi rõ các góc cạnh còn thiếu.
5. **Hạ tầng và tài liệu.** Giới hạn đầu ra worker theo byte và báo cắt ngắn; harness probe dùng tệp UUID độc quyền. Kiểm tra bảy vị trí phiên bản và ngữ nghĩa escape. Đồng bộ tài liệu EN/VI, yêu cầu runtime, lưu trữ và mạng. CI thêm hồi quy tập trung, feature Windows độc lập và build Linux. Workflow thủ công tạo bằng chứng build và provenance OIDC tùy chọn; chưa có kết quả hosted hay chữ ký nhà phát hành.
6. **Phụ thuộc.** Cập nhật cross-spawn trong major hiện tại; dùng KaTeX 0.19.1 sẵn có cho Mermaid qua override, kiểm tra cài sạch và tương thích trình duyệt thực. Cập nhật Cargo.lock trong các khoảng tương thích cho cookie/url và phụ thuộc liên quan; không thêm danh tính crate mới. Các thông báo upstream còn lại được ghi riêng theo nền tảng.

## Phạm vi kiểm tra đã chạy

Đợt kiểm tra big-fix ghi nhận 16 bước frontend và 8 bước native đều có mã thoát 0. Các bộ Markdown/session/shared/frontend/graph/infra lần lượt có 28/29/21/39/11/9 ca đạt. TypeScript, i18n, bảy vị trí phiên bản, kiểm tra markup, Vite và closure tài nguyên đều đạt; closure bao phủ 107 tệp và 238 tham chiếu theo đồ thị tĩnh được hỗ trợ. Ba bộ trình duyệt statement/boot/tools và kiểm tra Mermaid riêng chạy với Chrome hệ thống, fixture offline. Kiểm tra publication sau đó được ghi riêng; không suy diễn rằng toàn bộ battery cũ được chạy lại sau thay đổi chỉ liên quan tài liệu/hạ tầng xuất bản.

Windows clippy tất cả target với `-D warnings`, cấu hình không default và bốn feature độc lập, biên dịch test và build debug đều đạt. Đúng executable test mới biên dịch có tổng 68 ca đạt, 0 lỗi và 3 ca bỏ qua; GDB thực và Python PDB thực mỗi bộ 1/1. Fixture MIC nghiêm ngặt đạt trong ngữ cảnh Windows được phê duyệt; nguyên nhân chính xác của lần bị giới hạn sandbox trước đó chưa xác định. Không hạ ACL hay nới assertion để lấy kết quả đạt.

Công cụ thực tế: Node 24.14.0/npm 11.9.0, Rust/Cargo 1.100.0, GDB 14.2, g++ 13.2.0, Python 3.14.3. Kiểm tra metadata cho Windows không thấy crate được chọn khai báo Rust cao hơn 1.90; **chưa chạy Rust 1.90 hoặc Node 22.13 thực tế**. Chưa có build/runtime Linux hoặc macOS cục bộ. CI được cấu hình không đồng nghĩa CI đã đạt.

npm production và full cùng trả về 0 ở mọi mức độ vào 2026-12-02. RustSec cho Cargo.lock trả về 0 đối sánh lỗ hổng, nhưng giữ sáu thông báo riêng: glib có vấn đề unsoundness có điều kiện; năm gói có thông báo không còn bảo trì. Không gói nào trong sáu gói xuất hiện ở cây normal/build Windows đã kiểm tra. Linux có glib và bốn gói bảo trì; đường dẫn chrono ở target/cấu hình khác chưa được quy kết. glib cần nâng đồng bộ GTK/WebKitGTK; họ zvariant cần nâng stack zbus. Không ép major không tương thích hoặc che thông báo để làm sạch scanner. Kiểm tra yanked bị tắt và được công bố. Digest npm lock cục bộ là byte CRLF đã quét trên Windows; Git blob công khai dùng LF và có digest riêng. Tóm tắt bằng chứng lưu cả hai danh tính byte cho lock và các công cụ tái hiện, không đồng nhất hai checksum khác nhau.

## Đầu ra debug cục bộ

Bản Windows x86_64/default-feature/tmath debug không ký được giữ riêng, không đính kèm Git:

- Kích thước: `26559488` byte.
- SHA256: `4AC198FB15752052F0217F82EDE225762D04F662CA3EE0C67775438187A11202`.
- File/ProductVersion: `0.3.61-alpha`.

Đã đối chiếu checksum của artifact thật và bản sao cố ý thay đổi; bản sao kiểm soát được xóa. Checksum không xác thực nhà phát hành. Đây không phải asset release hay build do bên độc lập tái tạo.

## Trạng thái mở và xuất bản

Chín PF mới không được tính là đã sửa bởi các test big-fix. Năm probe chẩn đoán tái hiện hành vi hiện có; việc probe chạy thành công có nghĩa là xác nhận quan sát, không phải regression đã được chặn. Xem báo cáo sau sửa để có từng hướng sửa dài khoảng 50–100 từ trong bản tiếng Anh và bản tương ứng tiếng Việt.

PUB01 sửa context không hợp lệ của biến runner trong workflow; PUB02 đưa thư mục bằng chứng riêng vào quy tắc ignore có version; PUB03 đồng bộ hướng dẫn contributor với gate và hợp đồng text sink; PUB04 chuyển danh sách/bằng chứng sang dạng công khai di động và bỏ nhận định all-clear cũ. Raw log vẫn là dữ liệu riêng; tóm tắt công khai không có chữ ký và kết quả hosted phải được kiểm tra trên chính commit xuất bản.

Các nhánh chứng minh rộng hơn vẫn mở tại mốc đó: Tauri IPC/WebView2 thực,
reload luồng heartbeat, barrier hủy/công bố, restart DPAPI và ma trận lỗi lưu,
Go thực, giới hạn Unicode đầy đủ, shutdown tiến trình thù địch, địa chỉ dịch
IPv6, lịch sử remote-object, API/mạng mới, nguồn gốc asset,
SmartScreen/catalog/chữ ký và build release độc lập. Không thay bằng chứng còn
thiếu bằng kết quả fixture hẹp hơn. Báo cáo ngày 2 tháng 12 là đầu vào cho các
đợt đánh giá tiếp theo, không phải nhận định về source mới nhất.

## Biên nhận kiểm tra chi tiết của đợt lịch sử

| Kiểm tra | Kết quả quan sát | Bằng chứng được giữ |
| --- | --- | --- |
| TypeScript; i18n; bảy vị trí phiên bản | Đạt | `gate-typecheck.log`, `gate-i18n.log`, `gate-versions.log` |
| Markdown / session / shared / frontend / graph / infra | 28 / 29 / 21 / 39 / 11 / 9 ca đạt trong battery big-fix; đợt chuẩn bị công bố ghi riêng hạ tầng | Các `gate-*.log` tương ứng |
| Markup an toàn theo ngữ nghĩa | Đạt | `gate-markup.log` |
| Build Vite cuối và closure tài nguyên được hỗ trợ | Đạt; 107 tệp / 238 tham chiếu; tham chiếu đang dùng đều resolve | `gate-vite.log`, `gate-closure.log` |
| Bộ trình duyệt statement / boot / tools | Đều đạt sau thay đổi source cuối; fixture offline, Chrome hệ thống | `frontend-gates.json` và log trình duyệt |
| Math Mermaid thực và chuyển đổi | Đạt; KaTeX root/Mermaid/browser 0.19.1; không lỗi/yêu cầu ngoài | `gate-mermaid.log` |
| `npm ci` riêng mới và cây cài đặt | Đạt; 286 gói; không ghi qua junction dùng chung | Lockfile, biên nhận npm, assertion resolver Mermaid |
| Npm advisory production và full | Cả hai phản hồi hoàn chỉnh có 0 mục ở mọi mức | `npm-audit-production.json`, `npm-audit-full.json` |
| RustSec đúng Cargo.lock | 0 đối sánh lỗ hổng; giữ riêng 6 thông báo; tắt kiểm yanked | `rust-audit-status.json`, báo cáo thô, cây theo target |
| Clippy Windows mọi target, `-D warnings` | Đạt | `cargo-clippy.log` |
| Windows không default và bốn feature riêng | Cả 5 đạt | `native-gates.json`, `cargo-feature-*.log` |
| Biên dịch test native mới | Đạt | `cargo-test-build.log` |
| Đúng executable test native cuối được sao chép | Tổng 68 đạt, 0 lỗi, 3 bỏ qua | `native-unit-final.json/log` |
| GDB thực / Python PDB mở rộng thực | Mỗi bộ 1/1; thoát khác không 7, giải phóng owner, locals có quote/Unicode | `native-gdb-final.json`, `native-pdb-final.json` |
| Executable debug native sau Vite cuối | Đạt; Windows x86_64/default features/tmath | `cargo-debug-build.log`, biên nhận artifact |
| Checksum artifact thật và control sửa byte | Khớp artifact gốc; bản sửa khác; đã xóa control | `native-debug-artifact-receipt.json` |
| Khoảng trắng | `git diff --check` đạt | Biên nhận kiểm tra cuối |

Tên tệp trên là biên nhận local riêng, không phải liên kết tới log thô công
khai. Quy tắc ignore có version loại `/.audit-fix-evidence/` cả trong clone
mới. Người đọc công khai có thể xem tóm tắt đã làm sạch, chạy gate đã commit
và đối chiếu CI đúng commit; đây vẫn là tóm tắt do người vận hành báo cáo,
không có chữ ký. Artifact debug được chép ngay từ Cargo cuối; executable
canonical không bị thay bởi lượt này.

## Bản đồ source và kiểm tra tập trung của mốc lịch sử

| Mã | Source chính / gate tập trung |
| --- | --- |
| A01/A03/A04/A12/A13/A14/A22/A32 | `src-tauri/src/cph.rs`, `debug.rs`, `process.rs` mới; bộ 68 test và smoke debugger thực |
| A02 | `src-tauri/src/secure.rs`; thất bại giữ blob cũ, put/delete đồng thời, test DPAPI |
| A26/A27/A25e | `src-tauri/Cargo.toml`, `cph.rs`, `main.rs`; ma trận feature, test URL/classifier/DNS/owner |
| A05/A06/A09/A16/A17/A18/A19/A20/A21/A22-ui | `src/tmath/app.ts`, `solve.ts`, `tools.ts`, `src/main.ts`; 39 ca frontend và bộ trình duyệt |
| A07/A08/A15 | `src/tmath/solve.ts`, `sketch.tsx`; phục hồi bản nháp, ghi có tên, byte ảnh |
| A10/A11/A23/A24 | `src/lib/cph.ts`, `auth.ts`, `profiles.ts`, `transport.ts`, `src/main.ts`; 21 ca shared và 39 frontend |
| A25 | `src/lib/substream.ts`, `verdict.ts`, `src/tmath/app.ts`, `src-tauri/src/main.rs`; byte cap, dự phòng khi lỗi, cleanup/owner |
| A33/A34 | `src/vendor/age/**`, `src/tmath/tools.ts`; 11 ca đồ thị độc lập và bộ tools trình duyệt thực |
| A28/A29/A30/A31 | Script worker/harness/runtime/advisory/version/markup; 9 ca infra big-fix, đợt công bố, markup ngữ nghĩa và docs song ngữ |
| RH / bảo trì | Workflow/script build-evidence thủ công, docs xác minh phát hành Anh/Việt, ledger 95 ID và phần đầu audit gốc không đổi |

## Phát hiện phụ thuộc mới tại mốc ngày 2 tháng 12

**DEP-NPM-SPAWN** `[severity:critical-advisory] [difficulty:low] [effort:1–2h]`
`[vector:compatible-lock-update]` — **đã sửa và xác minh trong đợt đó**.
Production report mới trả GHSA-ghv9-86vm-4v8m cho cross-spawn 7.0.6 trong
Excalidraw → cross-env. Đã đổi thành 7.1.2 trong major 7 cha cho phép; cài mới
riêng, kiểm cây cài đặt và hai truy vấn npm đạt. Không hạ Excalidraw hay thêm
runtime dependency. Có tên trong graph production không tự chứng minh đầu vào
WebView bất kỳ khai thác được việc spawn batch Windows.

**DEP-NPM-MATH** `[severity:low-advisory] [difficulty:medium] [effort:2–4h]`
`[vector:tested-existing-dependency-override]` — **đã sửa và xác minh có phạm vi**.
Thay KaTeX 0.16.47 lồng trong Mermaid bằng direct 0.19.1 sẵn có qua
`overrides.katex=$katex`; hòa giải lock lồng cũ và khôi phục version/metadata
platform không liên quan. Cài mới resolve đúng. Chrome hệ thống render
KaTeX/MathML và skeleton chuyển đổi thường/math không lỗi hoặc request ngoài.
Override vượt minor pre-1.0 mà Mermaid khai báo, nên giữ gate tương thích CI;
không khẳng định canvas math giống hệt.

**DEP-RUST-PATCHES** `[severity:conditional-advisories] [difficulty:low]`
`[effort:1–3h] [vector:compatible-transitive-lock-updates]` — **đã sửa, build và
test**. Database khi đó trả RUSTSEC-2026-0594 cookie và RUSTSEC-2026-0592 url.
Lock có cookie 0.18.3, url 2.5.9, form_urlencoded 1.2.3 mà url yêu cầu. Cargo
chọn syn 2.0.119 đã có thay syn 3.0.9 cho khoảng `>=2,<4` của
cssparser-macros 0.7.1, không thêm danh tính gói mới. Lock sửa đạt Clippy, năm
feature, test và debug build. Điều kiện Unix-fork/private-cookie của cookie
không áp Windows; chưa xác lập khả năng khai thác qua ứng dụng.

**DEP-RUST-GTK** `[severity:conditional-unsoundness] [difficulty:high]`
`[effort:1–3d] [vector:coordinated-upstream-GTK-migration]` — **còn mở tại mốc đó**.
glib 0.18.5 có RUSTSEC-2024-0429, sửa từ 0.20. Tauri/Wry → gtk 0.18/WebKitGTK
giới hạn đường này ở glib ^0.18; thêm 0.20 riêng không thay graph bị ảnh hưởng.
Vắng ở cây Windows normal/build đã kiểm, có ở Linux. Cần nâng stack GTK/WebKitGTK
tương thích và kiểm tích hợp Linux thực; không ẩn thông báo, tự khẳng định đã
chạy VariantStrIter, hay ép GTK khác ABI/type chỉ để sạch scanner.

**DEP-RUST-MAINT** `[severity:maintenance-risk] [difficulty:high] [effort:1–3d]`
`[vector:upstream-stack-upgrades]` — **còn mở tại mốc đó**. chrono 0.4.45,
proc-macro-error 1.0.4, zbus_names 4.3.5, zvariant 5.15.1 và zvariant_derive
5.15.1 có notice không còn bảo trì, không có bản vá được liệt kê. Không gói
nào có trong cây Windows đã kiểm; Linux có bốn gói sau. Chưa quy đường
target/cấu hình của chrono. Dependency single-instance Linux ghim zbus 5;
chuyển họ zvariant riêng trỏ tới zbus 6. Tách nghĩa vụ bảo trì theo target
khỏi lỗ hổng ứng dụng đã chứng minh khi lên kế hoạch nâng stack và test platform.

Biên nhận scanner lịch sử: cargo-audit 0.22.2, database 1.594 mục tại
`8b46c1ad6c00f8bf237b4b12a64652364eb3b2e8`; Cargo.lock cuối có SHA256
`7042774f69d98e672bc7a9bd026b17d0832c2a13f6fb642fb1fad703b7a57770`.
Cố ý dùng no-yanked và công bố điều đó. Hai truy vấn npm ngày 2/12/2026 dùng
lock Windows CRLF có SHA256
`86fabe9bb36198a25bb0dc332e0b5d8f4ee891fefcda8ca4c91f07ac58d48062`;
Git blob LF công khai là
`913387b35cd1b504087691db6b7366f7fdc8b39983066060e7dae790449a842d`.
Chỉ khác chuẩn hóa xuống dòng; tóm tắt công khai giữ cả hai danh tính. Không
digest hay lần scan nào là bảo đảm an toàn vĩnh viễn.

## Danh mục đủ 95 mục tại mốc ngày 2 tháng 12

Các ID và nhãn hướng sửa được giữ nguyên để đối chiếu với bản tiếng Anh
và JSON. “Đã triển khai / đạt trong phạm vi đã kiểm” không có nghĩa đã
thỏa hết tiêu chí chứng minh ban đầu. Những trạng thái PF còn mở bên dưới
là trạng thái tại ngày 2 tháng 12; các cập nhật được dẫn ở đầu trang.
Độ khó và công sức là ước lượng kế hoạch ban đầu, không phải giờ đã đo.

| ID | Loại | Mức độ | Độ khó / công sức | Hướng sửa | Triển khai / phân xử tại mốc đó | Nghĩa vụ |
| --- | --- | --- | --- | --- | --- | --- |
| FX-A01 | sửa lỗi | cao | trung bình / 8–16h | `job-owned-cancellation` | đã triển khai / đạt có phạm vi; còn mở PF04 hủy chấp thuận | Quyền sở hữu hủy khởi động GDB |
| FX-A02a | sửa lỗi | trung bình | trung bình / 4–8h | `atomic-publication` | đã triển khai / đạt trong phạm vi đã kiểm | Công bố blob DPAPI nguyên tử |
| FX-A02b | sửa lỗi | thấp | thấp / 2–4h | `linearized-store-operations` | đã triển khai / đạt trong phạm vi đã kiểm | Thực hiện xóa và put đồng thời |
| FX-A03 | sửa lỗi | trung bình | thấp / 2–4h | `candidate-fallback` | đã triển khai / đạt trong phạm vi đã kiểm | Dự phòng bằng ứng viên executable khác |
| FX-A04 | sửa lỗi | thấp | thấp / 1–2h | `spawn-error-contract` | đã triển khai / đạt trong phạm vi đã kiểm | Lỗi khi thiếu thư mục phiên |
| FX-A12 | sửa lỗi | cao | trung bình / 8–16h | `framed-PDB-JSON` | đã triển khai / đạt có phạm vi; còn mở PF03 giao thức và PF07 ngân sách | Giao thức JSON cho biến cục bộ PDB |
| FX-A13 | sửa lỗi | thấp | thấp / 2–4h | `UTF8-boundaries` | đã triển khai / đạt trong phạm vi đã kiểm | Phần Unicode cuối đầu ra GDB |
| FX-A14a | sửa lỗi | trung bình | thấp / 2–4h | `PDB-error-propagation` | đã triển khai / đạt trong phạm vi đã kiểm | Truyền lỗi batch Python |
| FX-A14b | sửa lỗi | trung bình | trung bình / 4–8h | `pending-start-cancellation` | đã triển khai / đạt trong phạm vi đã kiểm | Quyền sở hữu Stop sớm của Python |
| FX-A22 | sửa lỗi | trung bình | trung bình / 6–12h | `cancellable-start-contract` | đã triển khai / đạt có phạm vi; còn mở PF04 chấp thuận và PF05 chủ step | Hợp đồng backend cho debug đang chuẩn bị có thể hủy |
| FX-A26a | sửa lỗi | trung bình | thấp / 3–6h | `portable-return-contract` | đã triển khai; kiểm tra Windows đạt; chưa chạy build Unix | Kiểu kết quả kill ngoài Windows |
| FX-A26b | sửa lỗi | trung bình | trung bình / 6–12h | `feature-cfg-coherence` | đã triển khai / đạt trong phạm vi đã kiểm | Tính nhất quán phụ thuộc feature Windows |
| FX-A27a | sửa lỗi | thấp | thấp / 2–4h | `canonical-path-scope` | đã triển khai / đạt trong phạm vi đã kiểm | Ranh giới đường dẫn API chuẩn hóa |
| FX-A27b | sửa lỗi | thấp | trung bình / 4–8h | `explicit-IPv6-prefix-policy` | đã triển khai / đạt trong phạm vi đã kiểm | Phân xử bộ phân loại IPv6 |
| FX-A27c | sửa lỗi | thấp | trung bình / 6–12h | `whole-operation-DNS-deadline` | đã triển khai / đạt có phạm vi; còn mở PF08 công bố cache muộn | Deadline DNS và quyền sở hữu worker |
| FX-A32a | sửa lỗi | trung bình | cao / 16–32h | `owned-handle-termination` | đã triển khai / đạt có phạm vi; còn mở PF06 dọn khi thoát | Kết thúc và thu hồi tiến trình trong thời hạn |
| FX-A32b | sửa lỗi | thấp | trung bình / 4–8h | `hermetic-process-tests` | đã triển khai / đạt trong phạm vi đã kiểm | Kiểm thử tiến trình native độc lập môi trường ngoài |
| OB-native-go-flags | xác minh | chưa xếp mức | thấp / 2–4h | `Go-CLI-fixture` | đã sửa argv/test đơn vị đạt; không có Go thực | Phân xử thứ tự đối số debug Go |
| OB-native-gdb-exit | xác minh | chưa xếp mức | trung bình / 3–6h | `MI-terminal-records` | đã sửa chức năng; GDB thực thoát 7 và giải phóng chủ sở hữu đạt | Phân xử GDB thoát khác không |
| OB-native-drop | xác minh | chưa xếp mức | trung bình / 4–8h | `teardown-fault-injection` | đã triển khai giảm thiểu; chưa đóng tái hiện leak lịch sử | Phân xử thứ tự dọn thư mục debugger |
| OB-native-sandbox-negative | xác minh | chưa xếp mức | trung bình / 6–12h | `MIC-negative-integration` | hành vi nghiêm ngặt đạt trong ngữ cảnh được duyệt; còn mở đọc lại SACL native | Xác minh thực thi giới hạn giữa child LOW và đích Medium |
| OB-native-test-host | xác minh | chưa xếp mức | trung bình / 4–8h | `host-process-control-diagnostics` | bộ test tại mốc này đạt; chưa xác định nguyên nhân host ban đầu | Phân xử gate native lỗi hoặc mắc kẹt |
| OB-native-integration | xác minh | chưa xếp mức | cao / 12–24h | `native-contract-integration` | GDB/PDB thực đạt; còn mở ma trận Tauri/WebView và race | Xác minh hợp đồng native đầu cuối thực |
| FX-A05a | sửa lỗi | thấp | thấp / 1–2h | `localization-contract` | đã triển khai / đạt trong phạm vi đã kiểm | Bỏ escape hai lần trong HTML bản địa hóa |
| FX-A05b | sửa lỗi | thấp | thấp / 2–4h | `text-sink-contract` | đã triển khai / đạt trong phạm vi đã kiểm | Dùng bản dịch thô cho sink văn bản |
| FX-A06 | sửa lỗi | cao | cao / 8–16h | `session-generation` | đã triển khai / đạt trong phạm vi đã kiểm | Gắn ghi danh tính và hồ sơ vào cùng phiên |
| FX-A07 | sửa lỗi | trung bình | trung bình / 4–8h | `draft-versioning` | đã triển khai / đạt trong phạm vi đã kiểm | Ưu tiên bản phục hồi lưu lỗi trước bản nháp đã lưu |
| FX-A08 | sửa lỗi | trung bình | cao / 8–16h | `scene-persistence` | đã triển khai / đạt có phạm vi; còn mở PF02 phục hồi tràn | Lưu file ảnh sketch cùng phần tử scene |
| FX-A09 | sửa lỗi | trung bình | cao / 8–16h | `route-lifecycle` | đã triển khai / đạt trong phạm vi đã kiểm | Gắn dispatch route và disposer vào thế hệ sở hữu |
| FX-A10a | sửa lỗi | trung bình | thấp / 2–3h | `capacity-accounting` | đã triển khai / đạt trong phạm vi đã kiểm | Chỉ đếm ca nhập một lần |
| FX-A10b | sửa lỗi | thấp | thấp / 1–2h | `import-schema` | đã triển khai / đạt trong phạm vi đã kiểm | Giữ đầu vào chuẩn rỗng hợp lệ |
| FX-A11 | sửa lỗi | trung bình | cao / 8–16h | `migration-ordering` | đã triển khai / đạt có phạm vi; còn mở PF01 phục hồi token rỗng | Di chuyển hồ sơ cũ có giới hạn trước làm sạch |
| FX-A15 | sửa lỗi | trung bình | trung bình / 4–6h | `persistence-schema` | đã triển khai / đạt trong phạm vi đã kiểm | Đồng bộ giới hạn kích thước lưu và tải bản nháp |
| FX-A16a | sửa lỗi | trung bình | trung bình / 3–5h | `async-mount-ownership` | đã triển khai / đạt trong phạm vi đã kiểm | Hủy lazy mount sketch đã cũ |
| FX-A16b | sửa lỗi | trung bình | trung bình / 3–6h | `async-mount-ownership` | đã triển khai / đạt trong phạm vi đã kiểm | Chặn import AGE và push theo lịch đến muộn |
| FX-A17 | sửa lỗi | trung bình | trung bình / 3–5h | `background-view-ownership` | đã triển khai / đạt trong phạm vi đã kiểm | Không để lập chỉ mục nền thay góc nhìn giải bài đang dùng |
| FX-A18 | sửa lỗi | trung bình | trung bình / 5–8h | `submit-context` | đã triển khai / đạt trong phạm vi đã kiểm | Giữ bài nộp legacy đến muộn trong ngữ cảnh ban đầu |
| FX-A19 | sửa lỗi | trung bình | cao / 8–12h | `run-lifecycle` | đã triển khai / đạt trong phạm vi đã kiểm | Giữ chủ sở hữu lượt chạy khi CPH legacy đổi bài |
| FX-A20a | sửa lỗi | thấp | thấp / 1–2h | `filter-semantics` | đã triển khai / đạt trong phạm vi đã kiểm | Tách tìm ID bài nộp khỏi lọc văn bản bài |
| FX-A20b | sửa lỗi | thấp | thấp / 1–2h | `pagination-contract` | đã triển khai / đạt trong phạm vi đã kiểm | Truyền tổng đúng cho phân trang bài nộp contest |
| FX-A20c | sửa lỗi | thấp | thấp / 1–2h | `scope-normalization` | đã triển khai / đạt trong phạm vi đã kiểm | Chuẩn hóa bí danh scope luyện tập công khai |
| FX-A21a | sửa lỗi | thấp | trung bình / 3–5h | `shortcut-routing` | đã triển khai / đạt trong phạm vi đã kiểm | Chỉ gán F11 cho một lệnh đang hoạt động |
| FX-A21b | sửa lỗi | thấp | trung bình / 3–5h | `focus-scoped-shortcuts` | đã triển khai / đạt trong phạm vi đã kiểm | Giới hạn undo AGE trong đồ thị đang dùng |
| FX-A23a | sửa lỗi | trung bình | trung bình / 4–8h | `storage-validation` | đã triển khai / đạt trong phạm vi đã kiểm | Xác thực và giới hạn ca đã lưu tại bộ tải chung |
| FX-A23b | sửa lỗi | trung bình | thấp / 2–4h | `attribute-sinks` | đã triển khai / đạt trong phạm vi đã kiểm | Bỏ giá trị đã lưu thô khỏi thuộc tính HTML legacy |
| FX-A33a | sửa lỗi | trung bình | trung bình / 6–10h | `algorithm-budgets` | đã triển khai / đạt trong phạm vi đã kiểm | Giới hạn công việc đồ thị và bỏ phụ thuộc DFS đệ quy |
| FX-A33b | sửa lỗi | thấp | trung bình / 3–5h | `graph-input-semantics` | đã triển khai / đạt trong phạm vi đã kiểm | Định nghĩa self-loop độc lập thứ tự khai báo |
| FX-A33c | sửa lỗi | thấp | thấp / 2–4h | `single-model-statistics` | đã triển khai / đạt trong phạm vi đã kiểm | Lấy thống kê đồ thị từ mô hình đã phân tích |
| FX-A33d | sửa lỗi | thấp | trung bình / 3–5h | `parse-error-propagation` | đã triển khai / đạt trong phạm vi đã kiểm | Báo lỗi phân tích mà không xóa đồ thị |
| FX-A34a | sửa lỗi | thấp | thấp / 1–3h | `renderer-transform` | đã triển khai / đạt trong phạm vi đã kiểm | Khôi phục độ dày nét từ giá trị ổn định |
| FX-A34b | sửa lỗi | thấp | trung bình / 4–6h | `generator-budgets` | đã triển khai / đạt trong phạm vi đã kiểm | Kiểm kích thước bộ sinh trước cấp phát các cặp ứng viên |
| FX-A34c | sửa lỗi | thấp | trung bình / 4–8h | `identity-encoding` | đã triển khai / đạt trong phạm vi đã kiểm | Tách danh tính nội bộ đồ thị khỏi nhãn người dùng |
| FX-A24 | sửa lỗi | thấp | thấp / 1–2h | `token-timing` | đã triển khai / đạt có phạm vi; còn mở PF01 đầu vào credential | Chuẩn hóa thời gian token trước đặt lịch |
| FX-A25a | sửa lỗi | thấp | thấp / 1–2h | `stream-open` | đã triển khai / đạt trong phạm vi đã kiểm | Xử lý từ chối mở stream native tại bên gọi |
| FX-A25b | sửa lỗi | trung bình | trung bình / 2–4h | `stream-liveness` | đã triển khai / đạt trong phạm vi đã kiểm | Tổng hợp trạng thái mọi scope stream được yêu cầu |
| FX-A25c1 | sửa lỗi | thấp | trung bình / 2–4h | `browser-stream-bounds` | đã triển khai / đạt trong phạm vi đã kiểm | Áp giới hạn dòng và frame hoàn chỉnh trong trình duyệt |
| FX-A25c2 | sửa lỗi | thấp | thấp / 1–2h | `browser-stream-cleanup` | đã triển khai / đạt trong phạm vi đã kiểm | Hủy reader trình duyệt ở mọi nhánh kết thúc |
| FX-A25d | sửa lỗi | thấp | trung bình / 3–5h | `legacy-verdict-stream` | đã triển khai / đạt trong phạm vi đã kiểm | Đưa theo dõi verdict legacy qua transport có giới hạn |
| OB-A25e-OWNER | xác minh | trung bình | trung bình / 3–6h | `native-stream-ownership` | sửa vòng đời/test đơn vị đạt; còn mở đo reload chỉ có heartbeat | Xác minh chủ sở hữu stream chỉ heartbeat và sửa khoảng trống vòng đời |
| FX-A28a | sửa lỗi | thấp | trung bình / 2–4h | `worker-output-bytes` | đã triển khai / đạt có phạm vi; còn mở PF09 giữ BOM | Áp giới hạn đầu ra worker theo byte |
| FX-A28b | sửa lỗi | thấp | thấp / 1–2h | `worker-truncation-marker` | đã triển khai / đạt trong phạm vi đã kiểm | Báo cắt ngắn độc lập độ dài được giữ |
| OB-A28-DESCENDANTS | xác minh | chưa xếp mức | trung bình / 2–4h | `worker-process-lifecycle` | CHƯA TÁI HIỆN; không tự khẳng định con cháu đã chết | Tiến trình con cháu còn sống sau timeout vẫn CHƯA TÁI HIỆN |
| FX-A29a | sửa lỗi | thấp | thấp / 1–2h | `version-consistency-gate` | đã triển khai / đạt trong phạm vi đã kiểm | Buộc gate phiên bản kiểm đủ bảy tệp |
| FX-A29b | sửa lỗi | thấp | trung bình / 2–4h | `security-test-oracle` | đã triển khai / đạt trong phạm vi đã kiểm | Thay assertion hình dạng escape bằng kiểm tra đầu ra |
| FX-A29c | sửa lỗi | thấp | trung bình / 2–4h | `advisory-ci-policy` | đã triển khai / đạt trong phạm vi đã kiểm | Định nghĩa và áp chính sách baseline advisory |
| FX-A30a | sửa lỗi | thấp | thấp / 1–3h | `build-prerequisites` | đã sửa khai báo/docs/CI; chưa đóng chạy Rust 1.90 thực | Sửa và xác minh phiên bản Rust tối thiểu |
| FX-A30b | sửa lỗi | thấp | thấp / 1–3h | `node-prerequisites` | đã kiểm mức sàn/năng lực; chưa đóng chạy Node 22.13 thực | Chọn mức Node tối thiểu chạy được gate đã hướng dẫn |
| FX-A30c | sửa lỗi | thấp | trung bình / 2–4h | `architecture-storage-docs` | đã triển khai / đạt trong phạm vi đã kiểm | Đồng bộ công bố kiến trúc và lưu trữ |
| FX-A30d | sửa lỗi | thấp | thấp / 1–3h | `historical-documentation` | đã triển khai / đạt trong phạm vi đã kiểm | Tách snapshot lịch sử khỏi chỉ dẫn hiện hành |
| FX-A31 | sửa lỗi | thấp | thấp / 1–2h | `probe-workspace-files` | đã triển khai / đạt trong phạm vi đã kiểm | Ngăn probe ghi đè harness có sẵn |
| OB-W17-2a | xác minh | chưa xếp mức | trung bình / 1–3h | `fresh-install-evidence` | cài mới cây đã sửa đạt; chưa chứng minh tái tạo base ban đầu | Xác minh cài npm mới một cách độc lập |
| OB-HIST-RUNS | xác minh | chưa xếp mức | thấp / 1–2h | `historical-test-evidence` | giữ khẳng định lịch sử có quy nguồn; log gốc không đầy đủ | Tách khẳng định chạy lịch sử khỏi kiểm tra hiện tại |
| OB-NPM-ADVISORIES | xác minh | chưa xếp mức | thấp / 1–2h | `npm-advisory-access` | phản hồi production/full tại mốc đó đã xác minh: 0; chỉ đúng ngày đã ghi | Giải quyết bất định truy cập mạng advisory npm |
| OB-RUST-ADVISORIES | xác minh | chưa xếp mức | trung bình / 2–4h | `rust-advisory-evidence` | scan tại mốc đó hoàn tất; sửa 2 mục; giữ 6 thông báo | Xác lập trạng thái advisory Rust theo target liên quan |
| OB-W17-3 | xác minh | chưa xếp mức | trung bình / 2–4h | `historical-secret-scan` | giữ scan hữu hạn; không khẳng định không có secret ở mọi nơi | Giữ giới hạn rõ ràng của lần scan đã hoàn thành |
| OB-W17-10a | xác minh | chưa xếp mức | trung bình / 2–4h | `release-provenance` | đã định danh artifact local mới; nguồn gốc release cũ còn mở | Gắn danh tính bản phát hành vào bản ghi nguồn gốc |
| OB-W17-10b | xác minh | chưa xếp mức | trung bình / 2–4h | `binary-import-evidence` | giữ kiểm kê tĩnh hữu hạn; import trì hoãn/động còn mở | Giới hạn đúng kết luận từ bảng import tĩnh |
| OB-W17-10c | xác minh | chưa xếp mức | trung bình / 2–4h | `windows-signature-status` | chỉ quan sát chứng thư nhúng; độ tin cậy catalog còn mở | Tách chữ ký nhúng khỏi độ tin cậy catalog |
| OB-W17-10d | xác minh | chưa xếp mức | cao / 4–8h | `binary-network-evidence` | kiểm kê tĩnh/source có phạm vi; capture runtime đầy đủ còn mở | Ghi giới hạn khẳng định host-string và hành vi mạng |
| OB-W17-10e | xác minh | chưa xếp mức | trung bình / 2–4h | `windows-reputation` | quan sát môi trường SmartScreen còn mở | Xác minh SmartScreen như quan sát của môi trường |
| OB-W17-11 | xác minh | chưa xếp mức | cao / 8–16h | `build-reproducibility` | tái tạo release độc lập còn mở | Tái tạo build với môi trường được ghi lại |
| RH-RELEASE-HASH | gia cố | thấp | thấp / 1–2h | `release-verification-docs` | đã có hướng dẫn Anh/Việt; control artifact thật và bản sửa byte đạt | Cung cấp và kiểm tra hướng dẫn hash cho người dùng |
| RH-RELEASE-ATTESTATION | gia cố | thấp | cao / 8–16h | `publisher-attestation` | đã chuẩn bị cơ chế thủ công tùy chọn; proof hosted/ký còn mở | Quyết định và công bố tư thế ký và attestation |
| OB-W17-14 | xác minh | chưa xếp mức | thấp / 1–2h | `remote-git-object` | fetch object remote lịch sử còn mở; không thay bằng tổ tiên local | Kiểm riêng khả năng fetch object remote cũ với quan hệ tổ tiên |
| OB-C2-RENDERING | xác minh | chưa xếp mức | trung bình / 3–6h | `renderer-bounds` | giới hạn đồ thị đạt; khẳng định tổng hợp renderer đề/hồ sơ còn mở | Chỉ đóng giới hạn renderer ở các điểm vào đã kiểm kê |
| OB-C5-CLOSURE | xác minh | chưa xếp mức | trung bình / 2–4h | `asset-graph-closure` | đồ thị tĩnh được hỗ trợ đạt với 107 tệp/238 tham chiếu; đồ thị rộng hơn còn mở | Ghi giới hạn và tăng bằng chứng closure tài nguyên |
| OB-C6-API | xác minh | chưa xếp mức | trung bình / 3–6h | `live-api-contract` | giữ bằng chứng contract trước có ngày; đối chiếu live mới còn mở | Kiểm API live so với snapshot có ngày |
| OB-C6-NETWORK | xác minh | chưa xếp mức | cao / 4–8h | `network-surface-closure` | giữ phạm vi source/offline có kiểm soát; khẳng định mọi traffic còn mở | Chứng minh bề mặt mạng đã công bố |
| MAINT-C8 | bảo trì | chưa xếp mức | trung bình / 3–6h | `aggregate-audit-closure` | đã có ledger 95 ID, biên nhận giữ lại và trạng thái từng phần rõ ràng | Thay kết luận sạch tổng hợp bằng ledger bằng chứng |
| FX-A22-ui | sửa lỗi | trung bình | trung bình / 4–8h | `pending-debug-ui-ownership` | đã triển khai / đạt có phạm vi; PF04 hộp thoại native còn mở | Giữ Stop khả dụng trong lúc chuẩn bị debug |
| OB-W17-1 | xác minh | chưa xếp mức | trung bình / 2–4h | `historical-reference-authentication` | giữ metadata Git; chưa chứng minh tác giả/tính liên tục rộng hơn | Giới hạn khẳng định tác giả và viết lại lịch sử |
| OB-C3-TOOL | xác minh | chưa xếp mức | thấp / 2–4h | `fresh-clone-tool-availability` | đã làm rõ chỉ-local; helper bị ignore không được tính là CI | Làm rõ phạm vi công cụ unwrap chỉ có cục bộ |
| OB-ASSET-PROVENANCE | xác minh | chưa xếp mức | trung bình / 4–8h | `asset-origin-records` | giữ notice có sẵn; nguồn gốc/quyền lịch sử thiếu còn mở | Giữ bằng chứng nguồn gốc và quyền dùng tài nguyên bên thứ ba |
| OB-F5-WORKLOAD | xác minh | chưa xếp mức | trung bình / 3–6h | `scope-contract-and-bounded-workload-evidence` | cáo buộc tải server lịch sử chưa có chứng cứ; không đổi scope | Phân xử cáo buộc tải server từ scope bài nộp |
| OB-A27-REACHABILITY | xác minh | chưa xếp mức | cao / 4–8h | `controlled-address-routing-evidence` | đã kiểm classifier; định tuyến qua bộ dịch đã cấu hình còn mở | Tách phân loại IPv6 khỏi khả năng đi qua bộ dịch địa chỉ |
