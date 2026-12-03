# Audit sau sửa — 2026-12-02

**Snapshot lịch sử:** chín quan sát bên dưới mô tả8229aee ngày2 tháng12. [Phân xử ngày3 tháng12](PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md) sửa trong phạm vi PF01/PF02/PF05/PF09; giữ PF03/PF04/PF06/PF07/PF08. JavaScript tool nay kiểm ba trường hợp đã sửa như regression; Python PF03/PF07 vẫn diagnostic lỗi/policy. Xem báo cáo mới để biết trạng thái gate.

*English: [POST-FIX-AUDIT-2026-12-02.md](POST-FIX-AUDIT-2026-12-02.md).*

Review có giới hạn này tiếp nối đợt sửa source chưa phát hành, dựa trên commit
`ad564ead98f01d672d030f66b01ded327d744a75` (0.3.61-alpha). Còn **chín vấn đề
runtime mở: sáu P2 và ba P3**. Năm vấn đề có diagnostic tái hiện; bốn vấn đề
chỉ có chứng cứ source hoặc cơ chế đồng thời. Gate sửa trước đó pass không đóng
các vấn đề này hay chứng nhận binary đã phát hành. Đợt công bố này chỉ bổ sung
tài liệu và công cụ tái hiện, **không sửa runtime** bên dưới.

[Register 95 nghĩa vụ](audit-remediation-register-2026-12-02.json) giữ nguyên
nội dung yêu cầu, trạng thái triển khai và nhánh sau sửa. [Biên nhận chứng
cứ](audit-evidence-2026-12-02.json) chứa bản tóm tắt đã loại dữ liệu riêng, chưa
ký. Xem thêm [báo cáo sửa](../AUDIT-FIXES.md), [lịch sử audit](AUDITS.vi.md)
và [giới hạn xác minh phát hành](RELEASE-VERIFICATION.vi.md).

## Phương pháp, số lượng và độ tin cậy

Review dùng source hiện tại, fixture JavaScript trích từ source, producer
Python/PDB do người kiểm tra sở hữu và phép đo serialization. Diagnostic chỉ
xác nhận cơ chế đã nêu; không tương đương tái hiện toàn bộ Tauri/WebView hay
mọi nền tảng. P2 là lỗi correctness, recovery hoặc ownership cần sửa trước khi
dựa vào hành vi đó; P3 là cleanup hoặc policy ít khẩn cấp hơn. Ước lượng dành
cho một maintainer quen mã, gồm regression tập trung, không tính thời gian chờ
phê duyệt, hosted run hoặc quyền truy cập nền tảng.

| ID | Mức | Chứng cứ và giới hạn | Nghĩa vụ gốc liên quan |
|---|---|---|---|
| PF01 | P2 | Fixture source tái hiện; cần secure credentials sai | A11, A24 |
| PF02 | P2 | Fixture source tái hiện; sketch mới vượt giới hạn bị từ chối | A08 |
| PF03 | P2 | Producer PDB riêng và kiểm tra parser source; chưa tái hiện Tauri tích hợp | A12 |
| PF04 | P2 | Cơ chế source; chưa thử hủy hộp thoại consent Windows | A01, A22 |
| PF05 | P2 | Cơ chế đồng thời trong source; chưa tái hiện worker bị trì hoãn | A22 |
| PF06 | P3 | Suy luận ownership lúc thoát; chưa chụp vòng đời thư mục khi process thoát | A32a |
| PF07 | P3 | Đã đo wire; còn quyết định policy truncation hay refusal | A12 |
| PF08 | P3 | Suy luận deadline từ source; chưa tái hiện timing hay bypass mạng | A27c |
| PF09 | P2 | Fixture capture/preview/judgment tái hiện; worker độc lập | A28a |

## Các vấn đề runtime còn mở

### PF01 — Token secure rỗng xóa bản phục hồi hợp lệ

[severity:P2] [state:open] [difficulty:easy] [effort:1–2h] [vector:nonempty-token-validation]

Source: [validator token](../src/lib/auth.ts#L15) và
[restore/xóa fallback](../src/lib/auth.ts#L67).
Validator nhận access/refresh là chuỗi rỗng. Object restore vẫn truthy nên thay
cặp legacy hợp lệ rồi xóa bản recovery. Fixture riêng quan sát được việc xóa
mà không có lần ghi migration. Đây là điều kiện storage sai, không là chứng
cứ đánh cắp credentials từ xa.

**Hướng sửa:** Chỉ coi secure record là nguồn chính khi access và refresh đều
không rỗng; thống nhất validator auth/profile. Nếu sai, giữ cặp legacy hợp lệ
và bản recovery; chỉ xóa sau khi ghi thay thế bền vững. Thêm fixture chuỗi
rỗng, toàn khoảng trắng, record hỏng và ghi thất bại. Đóng khi restore chọn
được cặp dùng được hoặc báo lỗi có thể phục hồi, không xóa credentials hợp
lệ duy nhất.

### PF02 — Flush sketch cũ che mất thay đổi bị từ chối

[severity:P2] [state:open] [difficulty:moderate] [effort:2–4h] [vector:live-versus-durable-scene-ownership]

Source: [từ chối update](../src/tmath/sketch.tsx#L84),
[trạng thái flush](../src/tmath/sketch.tsx#L71) và
[flush khi unmount](../src/tmath/sketch.tsx#L131).
Snapshot 129 ảnh vượt policy 128 file và hiện Unsaved. Unmount ghi lại scene
cũ có một phần tử, xóa cờ lỗi; mở lại thấy scene cũ và cảnh báo bị ẩn. Từ chối
quá giới hạn là đúng policy; coi flush bản cũ là phục hồi thay đổi mới thì sai.

**Hướng sửa:** Tách snapshot live/recovery bị từ chối khỏi scene đã kiểm tra và
lưu bền vững. Flush bản cũ không được xóa lỗi của nội dung mới hơn. Giữ phần
có thể phục hồi trong giới hạn RAM, hoặc yêu cầu xác nhận bỏ với cách export
hay giảm nội dung. Thêm fixture vượt giới hạn, unmount/remount, lỗi storage
và giảm về hợp lệ. Đóng khi chuyển trang không âm thầm thay scene chưa lưu
bằng bản cũ.

### PF03 — Stderr thiếu newline phá framing vị trí PDB

[severity:P2] [state:open] [difficulty:hard] [effort:8–16h] [vector:dedicated-debug-protocol-framing]

Source: [wrapper dùng chung stderr](../src-tauri/src/debug.rs#L1083) và
[parser vị trí](../src-tauri/src/debug.rs#L1095).
Fixture PDB riêng ghi stderr không có newline. Vị trí dừng kế tiếp bị ghép vào
cùng dòng, dạng `partial-log> ...`, nên parser prefix từ chối. Đã tái hiện cơ
chế producer/parser, chưa tái hiện startup/step qua toàn bộ command Tauri cho
trường hợp này.

**Hướng sửa:** Cho control record debugger một kênh hoặc framing rõ ràng, độc
lập với stderr tùy ý của debuggee. Giữ log người dùng riêng; vị trí thiếu hay
sai phải thành lỗi tường minh có giới hạn. Thêm fixture ghi dở, prompt,
Unicode thiếu newline, record bị chia nhỏ và vị trí bình thường. Đóng bằng
fixture producer cùng phiên Python thật được hỗ trợ, chứng minh log không
nuốt hoặc giả nhận record protocol.

### PF04 — Stop chưa kết thúc được owner đang chờ consent GDB

[severity:P2] [state:open] [difficulty:hard] [effort:8–16h] [vector:cancelable-request-owned-consent]

Source: [startup/chọn candidate](../src-tauri/src/debug.rs#L854),
[dialog đồng bộ](../src-tauri/src/cph.rs#L1384) và
[hủy request](../src-tauri/src/cph.rs#L2397).
Stop đặt token hủy nhưng dialog Windows chặn đồng bộ không có đường hủy theo
owner. Job guard và workspace tạm có thể bị giữ đến khi người dùng trả lời;
probe candidate có thể chạy tiếp trước check hủy sau đó. Chỉ xác nhận bằng
source, chưa tái hiện dialog Windows.

**Hướng sửa:** Gắn consent với owner request, cho phép hủy thời gian chờ và
vòng đời dialog mà không tự cấp quyền. Stop phải đóng hoặc tách đúng prompt,
chặn probe muộn và giữ busy đến khi tài nguyên kết thúc. Giữ mặc định từ
chối. Thêm adapter dialog điều khiển được, barrier trước/trong/sau consent
và kiểm tra Windows thật. Đóng khi hủy giải phóng pending owner mà không tác
động request mới.

### PF05 — Step xếp hàng có thể tác động session thay thế

[severity:P2] [state:open] [difficulty:moderate] [effort:4–8h] [vector:session-owned-step-dispatch]

Source: [request frontend](../src/lib/transport.ts#L232),
[đưa vào worker](../src-tauri/src/cph.rs#L2390) và
[chọn session toàn cục](../src-tauri/src/debug.rs#L1021).
Step không mang ID của request startup. Worker bị trì hoãn đến sau Stop A và
Start B sẽ chọn engine đang nằm trong `SESSION`. Guard frontend chỉ bỏ được
snapshot muộn, không hoàn tác lệnh đã gửi B. Đây là suy luận concurrency từ
source, chưa có barrier tái hiện.

**Hướng sửa:** Truyền ID request/session kỳ vọng qua transport, command và
worker. So với owner engine dưới khóa session trước khi gửi lệnh; từ chối
work cũ rõ ràng. Quy định tương thích cho caller không có ID. Thêm barrier
xác định: xếp step A, thay A bằng B, rồi thả worker cũ. Đóng khi B không đổi
trạng thái và step đúng owner vẫn hoạt động.

### PF06 — Session debugger static thiếu cleanup tường minh khi thoát

[severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:explicit-bounded-exit-shutdown]

Source: [owner static](../src-tauri/src/debug.rs#L512),
[shutdown session](../src-tauri/src/debug.rs#L492) và
[callback thoát app](../src-tauri/src/main.rs#L973).
Exit gọi cleanup CPH nhưng không lấy và shutdown session debugger idle. Đóng
Job handle Windows có thể giết engine, song cleanup thư mục trì hoãn của
session không có owner thoát tường minh. Chưa chạy capture process-exit/thư
mục tạm riêng cho vấn đề này.

**Hướng sửa:** Hủy và lấy session debugger khi app shutdown, kết thúc engine
có deadline và xác minh cleanup child, rồi mới dọn CPH. Không giữ mutex job
khác lúc chờ; không xóa workspace còn child chưa xác minh đã chết. Thêm
fixture thoát GDB/PDB idle, shutdown giữa step và lỗi termination. Đóng bằng
quan sát process thoát thật, chứng minh engine kết thúc và thư mục được xóa
hoặc báo còn giữ.

### PF07 — Giới hạn producer locals vượt hàng rào wire PDB

[severity:P3] [state:open-policy] [difficulty:moderate] [effort:2–4h] [vector:serialized-wire-budget-policy]

Source: [producer locals](../src-tauri/src/debug.rs#L1149),
[cap dòng](../src-tauri/src/debug.rs#L471) và
[lỗi reply quá cỡ](../src-tauri/src/debug.rs#L1160).
Đánh giá biểu thức producer với 140 locals riêng tạo **283.665 byte UTF-8**,
vượt hàng rào **262.144 byte**, dù chưa vượt giới hạn số hàng/ký tự từng value.
Parser hiện từ chối marked reply quá cỡ một cách tường minh. Còn quyết định
truncate hợp lệ hay công bố refusal; không cáo buộc RAM vô hạn hoặc báo thành
công âm thầm.

**Hướng sửa:** Định nghĩa hợp đồng locals theo byte UTF-8 đã serialize, tính cả
marker, quote JSON và escape. Hoặc cắt đủ hàng trước phát với cờ đúng, hoặc
công bố và kiểm tra refusal có giới hạn. Giữ fence consumer và lỗi malformed.
Thêm ASCII, quote, Unicode quanh hai giới hạn, gồm fixture đã đo. Đóng khi
policy hai phía khớp nhau, không nhầm frame quá cỡ với locals hoàn chỉnh đã
truncate thành công.

### PF08 — Công bố client cache có thể vượt deadline asset

[severity:P3] [state:open] [difficulty:moderate] [effort:3–6h] [vector:deadline-checked-cache-publication]

Source: [tạo client/cache pin](../src-tauri/src/main.rs#L229) và
[send theo deadline](../src-tauri/src/main.rs#L317).
DNS có thể xong trước hạn, rồi build client/công bố cache đồng bộ chạy qua
hạn. IP public dạng literal cũng bỏ qua check deadline ở resolver. Cache có
thể ấm lên sau khi caller hết hạn, nhưng send vẫn bị `timeout_at` giới hạn.
Chưa tái hiện timing hay bypass transport, SSRF, address pinning.

**Hướng sửa:** Kiểm tra deadline chung trước build client, sau thời gian chặn
hay chờ khóa cache, và ngay trước publish/return. Áp dụng cả IP literal và
cache hit. Không publish kết quả của caller hết hạn; giữ pin địa chỉ đã
kiểm tra cùng deadline send/body. Dùng clock, resolver và barrier build điều
khiển được thay vì DNS public. Đóng khi request hết hạn không cập nhật cache
hay khởi động work tiếp, còn cache bình thường vẫn dùng được.

### PF09 — Decode UTF-8 worker xóa BOM đầu có ý nghĩa

[severity:P2] [state:open] [difficulty:moderate] [effort:2–4h] [vector:byte-faithful-worker-decoding]

Source: [decoder capture/preview](../scripts/worker-output.mjs#L17) và
[so sánh judgment](../scripts/delcc-worker.mjs#L65).
Decoder mặc định bỏ BOM UTF-8 đầu. Fixture portable quan sát U+FEFF bị thay
bằng `a` ở đầu `answer`, dù không truncation; comparison có thể nhận nhầm
output có BOM hoặc từ chối expected có BOM. Đây là worker độc lập, không
phải judgment native CPH đã tái hiện.

**Hướng sửa:** Decode output giữ BOM đầu, dùng cùng policy trung thực byte cho
preview. Chỉ bỏ phần UTF-8 cuối chưa đủ khi truncation thật, vẫn có marker
tường minh. Thêm tổ hợp expected/actual có và không BOM, điểm chia byte,
UTF-8 sai và output chạm cap. Đóng khi output decode giữ ký tự đầu có ý
nghĩa, judgment theo policy chuẩn hóa whitespace đã nêu thay vì mặc định
tình cờ của decoder.

## Các sửa chuẩn bị công bố đã hoàn thành

Bốn mục publication đã hoàn thành này tách khỏi chín residual runtime mở và
tổng sáu P2/ba P3 của chúng. Mức ở đây nói về tác động publication. Không mục
nào chứng minh workflow hosted đã chạy hay release đã ký.

### PUB01 — Context workflow hợp lệ cho khởi tạo build

[severity:P2] [state:completed] [difficulty:easy] [effort:1–2h] [vector:workflow-context-validity]

Source: [bước khởi tạo PowerShell đầu tiên](../.github/workflows/build-evidence.yml#L18).

**Sửa xong/chứng cứ:** Đã bỏ expression runner context sai khỏi env cấp job.
Bước PowerShell đầu lấy thư mục target từ môi trường runner, xuất
`CARGO_TARGET_DIR` qua `GITHUB_ENV`, kiểm tra lệnh cấu hình byte Git trước
checkout. Đây là sửa khởi tạo; checkout bất biến và provenance tùy chọn đã
có từ trước. Validation workflow/source và PowerShell cục bộ hỗ trợ thay đổi.
Dispatch hosted, tạo artifact và ký publisher vẫn là chứng cứ riêng chưa chạy.

### PUB02 — Ignore audit scratch bằng rule versioned

[severity:P3] [state:completed] [difficulty:easy] [effort:1–2h] [vector:versioned-evidence-exclusion]

Source: [ignore rule trong repository](../.gitignore#L6).

**Sửa xong/chứng cứ:** Đã thêm rule loại audit scratch và receipt build cục bộ
vào repository; fresh clone nhận ranh giới publication mà không cần Git config
riêng. Tài liệu công khai trỏ summary portable đã lọc, không coi file bị ignore
là download có sẵn. Check ignore và link xác nhận packaging hiện tại, không
chứng minh mọi object lịch sử sạch dữ liệu riêng hoặc biến summary chưa ký
thành provenance build độc lập.

### PUB03 — Đồng bộ hợp đồng build, sink và advisory cho coding agent

[severity:P3] [state:completed] [difficulty:moderate] [effort:2–4h] [vector:agent-contract-reconciliation]

Source: [escape theo destination](../AGENTS.md#L22) và
[kỷ luật build/gate](../AGENTS.md#L31).

**Sửa xong/chứng cứ:** Đã cập nhật `AGENTS.md` để khớp hợp đồng build/contributor:
battery bị ảnh hưởng, bốn suite browser offline, Vite trước Cargo, version bảy
file, translation raw so với HTML, ngưỡng advisory high/critical production
và exit status thật. Review source đối chiếu BUILDING, CONTRIBUTING và CI.
Đây là sửa tài liệu entry point của agent, không chứng nhận đã chạy công cụ
ở bản tối thiểu, job hosted hay hành vi nền tảng chưa kiểm tra.

### PUB04 — Công bố register và chứng cứ portable có giới hạn rõ

[severity:P3] [state:completed] [difficulty:moderate] [effort:3–6h] [vector:portable-qualified-audit-evidence]

Source: [register công khai](audit-remediation-register-2026-12-02.json),
[chứng cứ chưa ký](audit-evidence-2026-12-02.json) và
[ledger gốc đã đối soát](../AUDIT-FIXES.md).

**Sửa xong/chứng cứ:** Đã công bố đủ 95 nội dung/metadata nghĩa vụ gốc, trạng
thái triển khai, PF follow-up và summary chứng cứ đã lọc, chưa ký. Ledger gốc
thay link chỉ riêng workspace và kết luận sạch lỗi cũ bằng artifact portable,
giới hạn proof rõ ràng. Check JSON, ID/số lượng và link hỗ trợ packaging,
không đóng hết verification. Provenance lịch sử, notice upstream, nền tảng,
signing và tái lập độc lập vẫn có giới hạn riêng.

## Tái hiện diagnostic portable

Sau khi cài dependency phát triển đã khai báo, dùng môi trường Node/Python phù
hợp:

```sh
node tools/audit-repros-2026-12-02.mjs
python tools/audit-pdb-repros-2026-12-02.py
```

[Tool JavaScript](../tools/audit-repros-2026-12-02.mjs) tái hiện PF01, PF02,
PF09. [Tool PDB riêng](../tools/audit-pdb-repros-2026-12-02.py) tái hiện cơ
chế producer/parser PF03 và đo wire PF07. Assert cố ý xác nhận lỗi hoặc lệch
policy hiện tại: **exit 0 nghĩa là diagnostic tái hiện thành công, không phải
regression pass**. Tool dùng dữ liệu fixture riêng, không login, gọi judge hay
mở app. Consent, scheduling, exit và WebView Tauri thật cần chứng cứ riêng.

## Những gì audit này chưa chứng minh

- Register 95 mục gồm fix, hardening, verification và maintenance. Source đã
  triển khai cùng scoped pass khác với đóng toàn bộ. Mapping gốc sang PF giữ
  các ngoại lệ mới; nhánh verification vẫn mở nếu chưa quan sát đúng authority.
- Số gate trước đó là receipt có ngày cho fixture đã chọn. Năm diagnostic không
  chứng minh hết account/navigation/locale/keyboard/editor, reload WebView thật,
  ownership stream, độ phản hồi graph hay barrier hủy native.
- Chạy bản công cụ tối thiểu, runtime Linux/macOS, hosted CI, tái lập độc lập,
  ký Authenticode và provenance binary/source/object remote lịch sử cần chứng
  cứ riêng. Receipt cục bộ chưa ký và job GitHub provenance tùy chọn không thay
  thế được các bằng chứng đó.
- Advisory dependency, notice package, license/provenance asset và tương thích
  render upstream giữ giới hạn theo ngày/target trong
  [SECURITY.vi.md](SECURITY.vi.md) và hồ sơ xác minh phát hành. Audit này không
  xóa mọi rủi ro upstream hay thay posture chạy compile/debug đã công bố.

Không residual runtime nào ở đây được đánh dấu đã sửa; không khẳng định phát
hành release hoặc một kết luận “clean” rộng hơn chỉ vì công bố audit.
