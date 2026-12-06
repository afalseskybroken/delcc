# Kiểm tra PF04 và PF06–08 local — 2026-12-06

*English: [full record](PF04-PF06-08-VERIFICATION-2026-12-06.md).*

PR04/PR06–08 trong yêu cầu tương ứng ID PF của audit sau sửa. Chứng cứ ban đầu
được lấy từ working tree Windows chưa phát hành trên `f341349`. Đã chạy test
trước khi tự review implementation. Kết quả hosted của các follow-up đã đẩy
được ghi bên dưới; bản ghi này không chứng minh một release build.

| Mục | Phân xử local | Chứng cứ |
|---|---|---|
| PF04 | [severity:P2] [state:closed-local] [difficulty:hard] [vector:cancelable-request-owned-consent] | Barrier hủy candidate, regression chờ khóa registry và hộp Windows thật tự hủy đều đạt. |
| PF06 | [severity:P3] [state:closed-local] [difficulty:moderate] [vector:verified-exit-and-retirement-cleanup] | Bốn subprocess GDB/PDB idle/active và regression kill bị từ chối/kênh reaper đứt đều đạt. |
| PF07 | [severity:P3] [state:closed-local-policy] [difficulty:moderate] [vector:documented-bounded-whole-reply-refusal] | Producer Python thật và reader/parser Rust kiểm biên đều đạt; SECURITY EN/VI ghi policy từ chối toàn reply có giới hạn. |
| PF08 | [severity:P3] [state:closed-local] [difficulty:moderate] [vector:deadline-checked-cache-publication] | Cùng orchestration production kiểm literal/cache/build/lock hết hạn và helper publication. |

Review phát hiện race PF04: Stop trong lúc chờ khóa registry vẫn có thể lưu
quyết định cũ. Commit consent nay kiểm token dưới khóa. Lệnh No đóng đúng hộp
Yes/No của owner cũ, bỏ kết quả sau hủy và chặn probe. Smoke native thấy hộp thật
biến mất, owner cũ giải phóng và owner mới được nhận.

PF06 hủy CPH trước khi khóa/drain session debugger để step đang chạy thoát.
Bốn fixture kiểm handle process chính xác, thư mục và admission. Review còn tìm
ra Drop của failed reaper handoff xóa thư mục khi child chưa xác minh chết.
Nay chỉ dọn sau khi xác nhận exit; handoff lỗi giữ handle, permit và thư mục
đến khi app process thoát, có log đường dẫn. Giới hạn admission 64 child vẫn áp
dụng. Regression từ chối kill rồi ngắt receiver xác nhận thư mục còn nguyên,
sau đó kill thật và xác minh mới dọn.

PF07 giữ bounded whole-reply refusal. Giới hạn 200 row/2.000 ký tự không bảo đảm
JSON dưới 256 KiB. Test prompt/CRLF phân biệt chỉ mất CR vận chuyển với mất byte
JSON: frame còn đầy đủ có thể hợp lệ; frame thiếu, malformed hoặc oversized làm
lỗi toàn query. Truncation display riêng vẫn có cờ trung thực. Đây không sandbox
code thù địch chạy cùng process Python. Script diagnostic cũ được cập nhật để
chạy wrapper/command hiện tại; SECURITY sửa mô tả stderr lỗi thời.

PF08 giữ DNS validation và address pinning, kiểm deadline chung sau chờ khóa,
xây client và trước publication. Work hết hạn không làm nóng cache. Sửa scope
khóa cũng giải quyết future non-Send mà compile ban đầu phát hiện.

Kết quả: suite native **83 pass, 0 fail, 6 ignored**; smoke production riêng
**4 pass**, trong đó một test chứa bốn fixture exit; smoke consent Windows thật
**1 pass**; Python **10 fixture đạt**; infrastructure **15 pass**; Markdown
**28 pass**. Test bảo toàn failed handoff được chạy lại sau sửa assertion bị
Clippy từ chối. Clippy all-targets `-D warnings`, production cargo check và
`cargo build --locked -j 1` đều đạt. Đây là debug build local, chưa là release.
Thời gian helper exit cuối khoảng **13–120 ms**.

Hai lỗi compile ban đầu đã sửa trước suite đạt. Lệnh lint-md đặt sai tên file
không được tính là gate đạt; suite Markdown thật đã chạy sau đó. Tool local:
Rust/Cargo 1.100.0, Node 24.14.0, Python 3.14.3, GDB 14.2, g++ 13.2.0; native
build dùng dist tmath sẵn có. Lệnh opt-in ở [BUILDING.vi.md](BUILDING.vi.md).
CI nay khai báo producer Python và consumer Rust trên Windows/Linux.

## Lần hosted đầu và sửa CI

Run `47604050982` tại `1b0b248` chạy đủ chín job. Browser và năm Windows feature
check đạt. Build/unit Rust Windows/Linux đạt trước khi cả hai job lỗi fixture
Python 3.12: một lệnh `n` có thể dừng giữa comprehension setup thay vì frame đã
chuẩn bị. Fixture nay chạy đến temporary breakpoint ở dòng 2 và assert stop
dòng 1 rồi dòng 2; giữ nguyên so sánh payload production đầy đủ. Đã đạt local
trên Python 3.12.6 và 3.14.3. Đây là lỗi điều phối fixture, không chứng minh
production serialize locals sai.

Frontend đạt source test/build/closure rồi bị gate advisory hiện hữu chặn vì
DOMPurify 3.4.17 (`GHSA-hrxw-jjj6-2g2j`, ảnh hưởng version dưới 3.5.0). Đã nâng
floor dependency và lockfile lên 3.5.0; audit policy giữ nguyên trả zero advisory
production. Không thêm dependency hay bỏ gate. Follow-up commit cần chạy lại
toàn CI; xem check ở PR head để biết kết quả cuối. Receipt local phía trên không
khẳng định run hosted đầu đạt.

Run đầy đủ kế tiếp `47605452095` tại `10c7b40` đạt frontend, browser và năm
feature job. Hai job native đạt build/unit cùng cả producer/consumer Python,
rồi Rust 1.90 Clippy chặn một needless borrow ở adapter lỗi cleanup PDB. Truyền
trực tiếp closure Copy sửa lint, không tắt warning hay đổi hành vi cleanup.
Run đầy đủ [47605905000](https://github.com/afalseskybroken/delcc/actions/runs/47605905000)
tại `1b363be66b0e9788cac65f4ba91ee8c7337e348a` sau đó đạt **9/9 job**.
Frontend gate, policy advisory production, bốn suite browser offline,
build/test native Windows/Linux, producer Python 3.12 và consumer Rust,
Clippy chặn warning cùng cả năm cấu hình Windows feature độc lập đều đạt.
Đây là kết quả hosted của commit ấy, bổ sung cho receipt local có ngày ở trên.

Phạm vi chứng cứ:

- [severity:verification] [state:closed-hosted] [difficulty:moderate] [effort:1–3h]
  [vector:hosted-minimum-toolchain-parity] Run đầy đủ `47605905000` chứng minh
  các check Rust 1.90 Windows/Linux và Python 3.12 đã chạy tại `1b363be`, đóng
  khoảng trống giữa toolchain local mới hơn và version CI khai báo. Hai run lỗi
  trước đó vẫn được ghi ở trên. Kết quả bao phủ job/fixture thực tế của workflow;
  macOS, chuyển phát event GUI và provenance artifact phát hành vẫn có phạm vi
  kiểm chứng riêng.
- [severity:verification] [state:open] [difficulty:moderate] [effort:1–2h]
  [vector:gui-exit-event-smoke] Fixture gọi đúng helper được nối vào Tauri Exit,
  chưa phát GUI close event. Nếu acceptance release yêu cầu đầu-cuối, đóng app
  thật khi idle/Continue đang chờ và ghi nhận descendant cùng thư mục. Evidence
  hiện tại chứng minh helper và source wiring, chưa chứng minh observation UI ấy.

Các PF khác, R3a/R3d và proof release giữ adjudication riêng. Đóng bốn mục local
không có nghĩa đóng toàn audit.
