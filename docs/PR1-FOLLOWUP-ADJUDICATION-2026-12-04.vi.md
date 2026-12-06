# Phân xử follow-up PR #1 cục bộ — 2026-12-04

*English: [PR1-FOLLOWUP-ADJUDICATION-2026-12-04.md](PR1-FOLLOWUP-ADJUDICATION-2026-12-04.md).*

Nguồn: follow-up cục bộ ghi tác giả Claude Sonnet 5.5, ngày 2026-12-03; tài liệu này không được đăng thành review GitHub. Head kiểm tra ban đầu là `f34134903b7121528d904920dbdc75f00df64e97` trên PR #1, nhánh `auditfix/2026-12-02`. Chuỗi PR đi từ `ad564ea` qua mốc `8229aee`; riêng `f341349` có parent `af555a7`. Lịch sử cục bộ cho phép fast-forward từ `ad564ea`, nhưng không cấp quyền merge.

## Phân xử khẳng định

| Khẳng định | Kết quả |
|---|---|
| Các nhận định cũ về base, send của reaper và “mọi spawn” cần sửa | Đúng: receiver bị drop thì send báo disconnected; không phải mọi child spawn dùng `process.rs`. |
| `f341349` có năm commit phía trên `8229aee` | Được Git xác nhận. |
| Diff có 15 file, +221/−51 | Sai. So trực tiếp từ `8229aee`: 24 file, +560/−52; từ `ad564ea`: 78 file, +7.836/−1.572. |
| Reviewer dùng Rust 1.97/Linux, Python 3.12.3, g++ 13.3, gdb 15.1 | Chỉ là thông tin reviewer tự ghi; không có receipt chạy được lưu. |
| Sửa PF01/PF02/PF05/PF09 đúng | Source và test scoped trong [phân xử ngày 3 tháng 12](PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md) hỗ trợ. Barrier PF05 không chứng minh toàn bộ scheduling của WebView. |
| Sửa cooldown underflow, chưa test expiry | Đúng. Test kiểm tra từ chối ngay và map cap, không chờ 2 giây global hoặc 5 giây theo path. |
| Linux có lỗi `is_absolute()` và Clippy all-target có dead code | Windows path và Linux `cfg(test)` warning tồn tại ở `f341349`, đã sửa bên dưới. Số đếm 57/1/2 do reviewer báo, chưa tái chạy. |
| GDB/PDB smoke thật mỗi loại pass 12 lần | Chỉ là thông tin được báo cáo; scratch receipt đã xóa. Smoke PDB mới được ghi riêng. |
| Cap 64 child, từ chối child 65, phục hồi permit và không còn child sau drop | Cơ chế cap/permit có source hỗ trợ; số đo process là scratch của reviewer. |
| Drop `ManagedChild` chỉ kill child trực tiếp | Đúng ở cấp wrapper. Đường production Unix tạo process group; Windows gán Job trước resume. Đây là source, chưa là bằng chứng cleanup descendant đa nền tảng. |
| Reaper poll mỗi 100 ms khi idle | Source xác nhận, P3 efficiency; chưa đo CPU/wakeup. |
| PDB shared stderr nhận forged frame và ảnh hưởng UI | Cơ chế được source xác nhận; số liệu runtime là scratch reviewer. Ảnh hưởng báo cáo giới hạn trong UI debug; không chứng minh tác động lên host. |
| MI recursion không cap; stack 2 MiB abort ở độ sâu báo cáo | Recursion không giới hạn có trong source. Crash threshold là số scratch không lưu. Chưa có đường chương trình thường tạo MI sâu; giữ P3 defense-in-depth. |
| Kết luận R4/R5 | Phân xử trước còn hiệu lực: Mermaid test không chứng minh cả canvas Excalidraw; workflow evidence không chứng minh attestation hoặc binary signing đã thành công. Không claim dispatch/phát hành ở đây. |

## Sửa đổi và tags

### Luồng điều khiển PDB

[severity:P2] [state:implemented-local-pass] [difficulty:hard] [effort:8–16h] [vector:separate-pdb-control-and-diagnostics]

Stop frame và locals reply PDB chuyển sang child-stdout control pipe; stdout debuggee đi vào file write-through, stderr được drain liên tục vào diagnostic tail có giới hạn. Stop frame mang nonce theo phiên cùng line/function trong một frame, nên log stderr hoặc raw location chen giữa không trở thành stop kế tiếp. Regression production tùy chọn start/step Python thật, ghi marker giả vào stderr, kiểm tra locals có quote và Unicode, xác nhận stdout có trước process exit rồi stop session. Python cùng process vẫn có thể xem handle/wrapper; đây là tách luồng, không phải sandbox.

### Giới hạn độ sâu MI

[severity:P3] [state:implemented-local-pass] [difficulty:easy] [effort:1–2h] [vector:depth-bounded-mi-value-construction]

`parse_mi` từ chối nesting sâu hơn 32 trước khi cấp phát tuple/list mới. Test kiểm tra list/tuple đúng ngưỡng, vượt ngưỡng và 100.000 bracket trên thread stack 128 KiB. Cây `MiVal` parser tạo ra cũng có destruction đệ quy bị chặn; không cần destructor tùy chỉnh hoặc dependency. Sửa cơ chế source, không khẳng định đã tái hiện ngưỡng crash debug/release do reviewer báo.

### Test và lint Linux

[severity:P2] [state:implemented-local-pass] [difficulty:easy] [effort:1–2h] [vector:portable-linux-test-and-all-target-lint]

Fixture compiler không còn giả định path Windows, `ManagedChild::wait` chỉ compile tại nền tảng có callsite Windows, và CI Linux chạy locked tests cùng Clippy all-targets chặn warning. Test hạ tầng khóa runner, Clippy component, layout và lệnh validation. Hosted run mới xác nhận kết quả Ubuntu.

## Xác minh cục bộ

- `npm run build` pass. Vite in cảnh báo directive `use client` từ dependency hiện có.
- Host Windows: `cargo build --locked -j 1` pass; `cargo test --locked -j 1` pass **71, 0 fail, 3 ignored**; `cargo clippy --locked -j 1 --all-targets -- -D warnings` pass.
- Smoke PDB production tùy chọn start/locals/step/stop pass **1/1** trên Python 3.14.3. Chạy production Rust path, không chạy WebView Tauri.
- Check độc lập `--no-default-features` cho `none`, `custom-protocol`, `fonts-enum`, `job-mem-cap`, `secure-store` pass **5/5**.
- Frontend: runtime, TypeScript, i18n, versions, Markdown **28/28**, session integrity **29/29**, security markup, infrastructure **15/15**, shared **23/23**, frontend **42**, graph **11**, dist closure **107 file / 238 tham chiếu** pass. Browser source không đổi; hosted PR run mới còn pending.

## Nhánh còn mở

| Mục | Tags và vector còn lại |
|---|---|
| PF04 consent ownership | [severity:P2] [state:open] [difficulty:hard] [effort:8–16h] [vector:cancelable-request-owned-consent]. Gắn vòng đời hủy cho prompt default-deny, chặn probe sau Stop, test barrier trước/trong/sau consent và dialog Windows thật. |
| PF06 cleanup lúc thoát | [severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:explicit-bounded-exit-shutdown]. Dọn GDB/PDB lúc app exit, giữ thư mục nếu child chưa xác minh kết thúc, test idle/active-step/termination-failure. |
| PF07 locals wire budget | [severity:P3] [state:open-policy] [difficulty:moderate] [effort:2–4h] [vector:serialized-wire-budget-policy]. Giới hạn JSON theo byte UTF-8 với truncation hàng đầy đủ, hoặc giữ bounded refusal có docs/test; giữ consumer fences malformed/oversized. |
| PF08 cache publication | [severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:deadline-checked-cache-publication]. Kiểm tra cache hit, construction, publication theo deadline dùng chung với clock/barrier kiểm soát; send timeout và address pinning là controls riêng. |
| R3a reaper idle | [severity:P3] [state:open] [difficulty:easy] [effort:1–2h] [vector:blocking-idle-retirement-receive]. Chờ blocking khi không có child retired, timeout retry khi child chưa xác minh; test retirement, idle wakeup, disconnect, eventual exit. |
| R3d secure temp sau crash | [severity:P3] [state:open] [difficulty:moderate] [effort:2–4h] [vector:conservative-secure-temp-recovery]. Định nghĩa tên/tuổi/owner; từ chối symlink và file đang ghi, giữ blob committed, test interruption và lỗi replacement. |
| Xác minh cleanup process tree | [severity:P3] [state:open-verification] [difficulty:moderate] [effort:3–6h] [vector:owned-tree-cleanup-validation]. Process groups và Jobs có trong source; thử grandchild chỉ đo `ManagedChild`. Lưu test Unix parent/grandchild lúc Stop/timeout, kiểm tra Windows Job riêng và báo thất bại tree-kill. |
| CI04 action runtime | [severity:P3] [state:maintenance-open] [difficulty:moderate] [effort:1–2h-per-update] [vector:reviewed-action-runtime-pins]. Review revision upstream hỗ trợ runner, pin SHA đã review ở hai workflow, giữ quy trình update mà không đổi Node minimum. |
| Provenance/signing/reproduction | [severity:P3] [state:proof-open] [difficulty:moderate] [effort:per-release] [vector:artifact-bound-provenance]. Claim provenance cần manual workflow chạy thành công với provenance bật và exact artifact digest; pass này không dispatch, ký, phát hành hay chứng minh reproducibility độc lập. |

Ma trận claim cục bộ đầy đủ được giữ trong workspace riêng của maintainer. Không merge, tag, release, promote binary hoặc dispatch manual evidence workflow trong adjudication này.
