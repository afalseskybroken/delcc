# Phân xử review PR #1 — 2026-12-03

*English: [PR1-REVIEW-ADJUDICATION-2026-12-03.md](PR1-REVIEW-ADJUDICATION-2026-12-03.md).*

Nguồn là tệp review cục bộ “Review PR #1, auditfix 2026-12-02.md”, do maintainer cung cấp, ghi Claude Sonnet 5.5 và ngày 2 tháng 12; không phải comment GitHub. SHA256 tệp: `2ba7588fd36d7b4dc22409ab8c5b28bdaaf6b837bcc6012860e146e23f980d09`. Mã nguồn được review: `8229aeecb60d93b66c277ddacb43e698778702ad`, cha trực tiếp `ad564ead98f01d672d030f66b01ded327d744a75`. Giữ phiên bản chưa phát hành 0.3.61-alpha. Không merge, tag, release, dispatch workflow bằng chứng hay thay binary đang dùng.

## Phân xử từng nhóm khẳng định

Kết luận áp dụng cho Git object được review. Sửa sau đó không biến một phát hiện đúng tại commit cũ thành sai. Bằng chứng source, fixture, CI thực và khẳng định của reviewer được tách riêng.

| Khẳng định | Kết luận và căn cứ |
|---|---|
| Một commit, 76 tệp, +7.315/−1.559 | Đúng khi so với cha trực tiếp ad564ea. |
| Dựa trên f0bb174; main sau đó mới có ad564ea | Sai. ad564ea đã là cha trực tiếp. f0bb174 mang 0.3.60-alpha, không phải 0.3.61-alpha. |
| Có thể merge sạch | Có giới hạn: quan hệ tổ tiên tại thời điểm xem không chứng minh đã thử merge, cũng không phải cho phép merge. |
| Reviewer chạy toàn bộ gate Node 22.23.5 đã liệt kê | Chỉ ghi nhận lời reviewer; không xác thực độc lập môi trường đó. Các gate của đợt này có biên nhận riêng. Reviewer đã nói rõ chưa chạy Rust/Windows/CI. |
| npm trước đó chỉ có bốn low | Thiếu giai đoạn: bốn low là kết quả cũ; lần audit mới ngày 2 tháng 12 còn tìm critical cross-spawn trước khi sửa. Giữ nguyên lịch sử này. |
| ManagedChild có 64 permit, kill-on-drop và reaper | Đúng trong [process.rs](../src-tauri/src/process.rs). Tiến trình active và retired cùng dùng một giới hạn. |
| Mọi child/spawn đều qua wrapper | Quá rộng. CPH/probe/debug dùng wrapper; Unix mở trình duyệt ngoài bằng đường launch OS riêng và test gọi icacls trực tiếp. Không tự đổi vòng đời trình duyệt của người dùng. |
| Windows Job không còn phụ thuộc feature giới hạn RAM | Đúng cho CPH/probe/debug: gán Job trước resume, lỗi thì từ chối. Feature chỉ điều khiển cờ bộ nhớ. |
| Request ID xử lý Stop đến trước đăng ký | Đúng trong registry có giới hạn 64 ID/120 giây; không có nghĩa PF04/PF05 đã biến mất. |
| Sửa thứ tự argv Go và fallback ứng viên | Đúng theo [cph.rs](../src-tauri/src/cph.rs) và diff cha. Chưa chứng minh chạy Go thực trong review này. |
| Secure atomic write/lock/cap/delete idempotent | Đúng cơ chế Windows ở [secure.rs](../src-tauri/src/secure.rs). Lock chỉ trong một process. Không suy ra lịch sử binary cũ hay không còn tệp tạm sau crash. |
| Test LOW/MEDIUM có đúng hình dạng yêu cầu | Đúng: unrestricted control, đường tự hạ quyền production, RID4096, ghi LOW thành công, MEDIUM bị từ chối. Test ngoài không ignored và cargo test Windows không lọc bao gồm nó. |
| R1: commit quá lớn không bisect được | Có thể bisect như một đơn vị, nhưng không tách từng vấn đề trong đó. Chấp nhận khó review; giữ mốc đã công bố, dùng commit bổ sung có phạm vi rõ. |
| R1: viết lại debug.rs 622 dòng | 622 là churn: thêm325/xóa297; toàn tệp có1.953 dòng. Đã đọc độc lập thêm production parser/readers/transaction/GDB/PDB/start/step/shutdown/CPH. Không gọi đây là review của con người. |
| R2 PF01/PF02 | Xác nhận lỗi khôi phục dữ liệu tại HEAD cũ; đã sửa bên dưới. “P1” trong phần Next là thứ tự trước merge, không nâng hai lỗi P2 thành exploit P1. |
| R2 PF03/PF04 | Đúng cơ chế trộn stderr của PDB và consent không hủy được; còn mở P2. |
| R2 PF05 | Đúng: worker chờ có thể chọn phiên thay thế. Chặn kết quả UI không hoàn tác được lệnh đã gửi. Đã sửa admission theo owner. |
| R2 PF06/PF07/PF08 | Đúng với giới hạn gốc: suy luận cleanup khi exit; policy locals vượt wire cap nhưng bị từ chối có giới hạn; cache có thể công bố muộn, chưa có bypass timeout/SSRF. Còn mở P3. |
| R2 PF09 | Đúng lỗi mất BOM đầu output của worker độc lập; đã sửa. |
| 95 closureClaim:false và10 partial | Đúng:95 ID duy nhất,95 trường implementation.closureClaim=false,10 mục có PF theo sau. Không có nghĩa chưa triển khai mục nào. |
| R3: reaper thức mỗi100ms khi rảnh | Đúng, P3 hiệu suất. |
| R3: send treo khi thread reaper chết | Sai: receiver bị drop thì channel disconnected. Capacity64 cùng64 permit cũng ngăn queue đầy theo invariant hiện tại. Mất cleanup sau panic là một luận điểm khác. |
| R3: kill chỉ child trực tiếp; Unix không có Job | Đúng ở primitive/platform, nhưng production Unix có process_group(0) và group-kill. Không suy ra không có cleanup hậu duệ; chưa chứng minh runtime Unix. |
| R3: crash có thể để lại tệp secure tạm | Suy luận source đúng: Drop dọn lỗi thường, crash bỏ qua Drop; chưa thấy sweeper và chưa tái hiện crash. |
| R4: ép KaTeX ngoài range Mermaid | Đúng lock graph: KaTeX0.19.1 thay range^0.16.47 của Mermaid11.17.2. Override có kiểm tra tương thích, không phải chứng minh semver. |
| Test Mermaid/math/conversion | Đúng phạm vi resolution thật, SVG/MathML và cấu trúc skeleton. Không chứng minh toàn bộ hình ảnh canvas; gate vẫn trong CI. |
| R5: workflow manual, quyền mặc định read-only, checkout không giữ credential | Đúng [workflow](../.github/workflows/build-evidence.yml). Provenance tùy chọn và mặc định false; chưa dispatch thành công thì không được nói đã có attestation. |
| OIDC/attestation job riêng và action bên thứ ba pin SHA | Đúng cấu trúc YAML; không tương đương đã chạy thành công. |
| Pin Node/Rust và feature matrix | Đúng khai báo, nhưng matrix nằm trong ci.yml, không phải workflow bằng chứng manual. Chỉ job thực đã hoàn tất chứng minh hosted execution. |
| Evidence writer kiểm clean tree/hash/check thành công | Đúng cho source tracked. Writer xác thực status được ghi; workflow thực thi lệnh. Đây không phải chứng nhận độc lập các receipt tùy ý. |
| Mọi first-party action chỉ pin tag | Phần lớn đúng; checkout/setup-node/upload/download dùng@v4, nhưng actions/attest đã pin SHA. Pin phần còn lại là gia cố tùy chọn. |
| Không publish/ký; release sau cần dùng workflow để hưởng lợi | Đúng việc không publish/ký. Nếu dùng workflow này, phải dispatch provenance=true thành công rồi promote đúng artifact/digest đã chứng thực. Có thể dùng quy trình provenance hợp lệ khác. |
| Công cụ diagnostic không gọi mạng/phá dữ liệu | Đúng script đã đọc: fixture sở hữu riêng, fixture.invalid được mock, Python expression cố định; không login judge hay xóa tệp người dùng. Ý nghĩa JavaScript probe đã đổi thành regression sau sửa. |

## Các sửa đổi và giới hạn

### PF01 — bảo toàn credential khôi phục

[severity:P2] [state:implemented-scoped-pass] [difficulty:easy] [effort:1–2h] [vector:nonempty-token-validation]

Auth/profile từ chối token rỗng hoặc chỉ khoảng trắng, không trim byte của token dùng được. Secure profile token hỏng không lấn át bản legacy hợp lệ; nếu không còn fallback, giữ danh tính/lock và yêu cầu đăng nhập lại. Fixture kiểm secure hỏng, ghi thay thế thất bại và migration thành công. Chỉ xóa bản khôi phục sau khi thay thế bền vững. Chưa chứng minh đầy đủ restart/DPAPI fault matrix trên Tauri.

### PF02 — giữ cảnh sketch mới nhất bị từ chối lưu

[severity:P2] [state:implemented-scoped-pass] [difficulty:moderate] [effort:2–4h] [vector:live-versus-durable-scene-ownership]

Giữ một snapshot live mới nhất bằng tham chiếu qua unmount/theme/remount, bao gồm dữ liệu vượt giới hạn. Bản chiếu lưu bền vững được xác thực riêng; flush cảnh cũ không xóa cảnh báo của cảnh mới. Test gồm129 ảnh, dữ liệu quá lớn, storage từ chối và giảm về hợp lệ. Không tăng cap lưu. Recovery chỉ ở RAM tới lúc giảm hoặc export; cảnh báo before-unload chỉ best effort, không bảo toàn được dữ liệu khi cưỡng bức kết thúc process.

### PF05 — step thuộc đúng startup owner

[severity:P2] [state:implemented-scoped-pass] [difficulty:moderate] [effort:4–8h] [vector:session-owned-step-dispatch]

UI gửi UUID đã capture lúc startup qua transport vào blocking worker. Native giữ khóa SESSION, so owner trước mọi lệnh GDB/PDB và giữ khóa xuyên action. ID thiếu/cũ/bị hủy bị từ chối; caller cũ phải bắt đầu lại bằng client hiện tại. Test kiểm forwarding IPC, owner cũ/mới, cancellation và worker barrier thay A bằng B trước admission. Chưa coi đây là chứng minh toàn bộ scheduling Tauri/WebView thực.

### PF09 — giữ BOM trong kết quả worker

[severity:P2] [state:implemented-scoped-pass] [difficulty:moderate] [effort:2–4h] [vector:byte-faithful-worker-decoding]

Decoder UTF-8 của capture/preview dùng ignoreBOM:true, giữ U+FEFF đầu chuỗi. Giữ nguyên cap byte và xử lý UTF-8 cuối chuỗi bị cắt. Regression gồm BOM chia byte, byte lỗi, prefix bị giới hạn và bốn tổ hợp BOM expected/actual. Portable fixture yêu cầu kết quả so sánh đúng, thay vì yêu cầu tái hiện false accept/reject cũ. Phạm vi chỉ worker độc lập, không thay bằng chứng native CPH.

### CI01 — bỏ underflow đồng hồ ở fixture

[severity:P2] [state:implemented-scoped-pass] [difficulty:easy] [effort:1–2h] [vector:monotonic-clock-independent-fixture]

Run46869331797 build Windows đạt nhưng test cooldown trừ một giờ từ Instant bị underflow:67 đạt/1 lỗi/3 ignored. Eviction cần path khác nhau, không cần timestamp cũ. Dùng Instant hiện tại và giữ assertion cap/new-key. Kiểm native suite cùng job Windows hosted mới; không đổi cooldown production để làm fixture đạt.

### CI02 — chỉ compile helper đúng nền tảng

[severity:P2] [state:implemented-hosted-check-pending] [difficulty:easy] [effort:1–2h] [vector:platform-scoped-warning-clean-build]

Linux lỗi -Dwarnings ở ManagedChild::wait, confirm_rc_is_yes, OVERRIDE_DIALOG_FLAGS và quote_windows_arg. Caller production chỉ có ở Windows, nhưng test thuần vẫn dùng nơi khác. cfg(any(windows,test)) giữ cả hai và loại helper thừa ở Linux production. Không nới cảnh báo hay lockfile. Phải có build Linux hosted mới thành công trước khi gọi kết quả nền tảng đó đã được xác minh.

### CI03 — cache theo manifest Cargo lồng

[severity:P3] [state:implemented-hosted-check-pending] [difficulty:easy] [effort:30–60min] [vector:manifest-rooted-rust-cache]

Rust setup gọi metadata ở root không có Cargo.toml, gây lỗi cache không fatal. Đặt cache-workspaces:src-tauri -> target ở cả ba setup-action, đã đối chiếu input với revision action pin chính xác. Không đổi kết quả compiler/runtime. Đóng nhánh hosted khi run mới tìm đúng manifest lồng và bước cache tương ứng không còn lỗi root-manifest cũ.

## Công việc còn mở

Còn năm PF runtime và hai quan sát cleanup R3. Giữ sổ95 nghĩa vụ gốc; bảng này không thay thế hay đóng mọi nhánh xác minh của sổ đó.

| ID | Tags | Hướng sửa/điều kiện đóng |
|---|---|---|
| PF03 | severity:P2; state:open; difficulty:hard; effort:8–16h | dedicated-debug-protocol-framing: tách control khỏi stderr tùy ý; kiểm partial/Unicode/fragment và Python start/step thật. |
| PF04 | severity:P2; state:open; difficulty:hard; effort:8–16h | cancelable-request-owned-consent: prompt mặc định deny có lifetime hủy được; barrier quanh consent và kiểm dialog Windows thật. |
| PF06 | severity:P3; state:open; difficulty:moderate; effort:3–6h | explicit-bounded-exit-shutdown: drain SESSION ở exit, giữ thư mục của child chưa xác minh chết; kiểm idle/step/lỗi termination thực. |
| PF07 | severity:P3; state:open-policy; difficulty:moderate; effort:2–4h | serialized-wire-budget-policy: cap JSON theo UTF-8 có truncation trung thực hoặc policy từ chối rõ; giữ fence consumer. |
| PF08 | severity:P3; state:open; difficulty:moderate; effort:3–6h | deadline-checked-cache-publication: kiểm deadline cho literal/cache/construction/publication bằng clock/barrier kiểm soát; giữ pin địa chỉ và timeout gửi riêng. |

[Báo cáo sau sửa gốc](POST-FIX-AUDIT-2026-12-02.vi.md) giữ hướng sửa đầy đủ và giới hạn chứng cứ của từng PF.

### R3a — reaper khi rảnh

[severity:P3] [state:open] [difficulty:easy] [effort:1–2h] [vector:blocking-idle-retirement-receive]

Dùng blocking receive khi không có child chờ thu hồi, timed receive/retry khi còn child chưa xác minh. Giữ64 permit và không thêm wait vô hạn vào Drop. Kiểm first retirement, idle wakeup, disconnect và child exit bằng channel fixture. Chỉ đóng khi chứng minh không còn đánh thức định kỳ lúc rảnh và hành vi termination có giới hạn không đổi. Đây là hiệu suất, không phải chứng cứ leak process/bộ nhớ hiện tại.

### R3d — ciphertext tạm sau crash

[severity:P3] [state:open] [difficulty:moderate] [effort:2–4h] [vector:conservative-secure-temp-recovery]

Định nghĩa grammar tên tệp và policy tuổi/owner trước khi sweep. Chỉ chạm regular file trong secure dir; không xóa publication đang chạy, đích symlink hay công việc owner khác. Giữ tệp .bin đã commit và cap đọc. Test writer bị ngắt, writer active, tên không liên quan và lỗi thay thế. Đóng khi reclaim an toàn mà không phá atomic publication. Lỗi unwind thường đã được Drop dọn.

### R4/R5 — tương thích và phát hành tiếp theo

[severity:P3] [state:maintenance-open] [difficulty:moderate] [effort:1–2h-per-update] [vector:verified-dependency-and-artifact-promotion]

Giữ browser gate Mermaid/KaTeX/converter khi đổi phụ thuộc. Nếu pin các action còn lại, dùng revision upstream chính xác đã review và có quy trình cập nhật. Trước khi khẳng định provenance release, dispatch bật provenance, xác minh thành công attestation/digest rồi promote đúng byte đó. Signing và tái tạo độc lập vẫn riêng. Không cần tự dispatch release, tạo tag hay viết lại history chỉ để phân xử các thông tin này.

## Biên nhận kiểm tra

Mốc công bố ngày3 tháng12: shared23/23, frontend42, infra13/13, portable PF01/PF02/PF09 regression3/3. Cả14 bước frontend còn lại đạt: runtime/TypeScript/i18n/version/Markdown/session/markup/graph/closure, bốn browser suite offline và policy advisory production. Vite được build trước; closure107 tệp/238 tham chiếu. npm production audit trả0 ở mọi mức độ.

Windows native:69 đạt/0 lỗi/3 ignored trong lượt không lọc; containment LOW/MEDIUM, fixture cooldown sửa và replacement-step barrier đều đạt. Chạy riêng GDB/Python PDB thực mỗi bộ1/1 trên executable test đã sao chép, SHA256 `F2BBAB015BC0FA9F5FFC7DF029E131E60D95C0A9B03A5F99AF1738458681B7C0`. Công cụ cục bộ:Node24.14.0/npm11.20.0/Rust1.100.0. Chưa chứng minh toàn bộ Tauri/WebView scheduling hay dialog consent thật.

Tại mốc công bố, Clippy/feature checks/build app debug cục bộ và hosted run mới còn chờ. Run46869331797 cũ lỗi Windows Rust/Linux build; bảy job khác đạt. Phải đọc check mới trên đúng head/run; không suy ra attestation/signing/release. Biên nhận riêng trong workspace có thể bổ sung kết quả sau; đoạn này giữ trạng thái tại lúc công bố.

Công cụ JavaScript nay yêu cầu hành vi đã sửa. Muốn tái hiện lỗi lịch sử phải dùng checkout8229aee tương ứng, không chỉ chép script cũ vào source đã sửa. Công cụ Python vẫn diagnostic PF03/PF07: exit0 nghĩa là xác nhận hai quan sát đó. Không đồng nhất fixture với thực thi Tauri đầy đủ.


## Phát hiện hosted tiếp theo — CI05

[severity:P2] [state:implemented-hosted-check-pending] [difficulty:easy] [effort:1–2h] [vector:explicit-pinned-clippy-component]

Run47004727942 đạt Linux build, Windows build/test, frontend, browser và năm feature job; lint Windows lỗi vì Rust1.90.0 chưa có cargo-clippy. Thêm components:clippy vào job Rust thường và job bằng chứng manual vốn đều gọi nó. Regression hạ tầng mới lỗi trước sửa, đạt sau sửa, có negative control xóa component. Suite đã được CI gọi. Source app và gate runtime cục bộ đã đạt không đổi; cần hosted run mới chứng minh lint trên đúng toolchain pin. Không nới cảnh báo hay tự dispatch workflow provenance.
