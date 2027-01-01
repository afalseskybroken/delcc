# Nhật ký audit — kết quả có phạm vi và ngày tháng

Bản EN và toàn bộ các wave lịch sử: [AUDITS.md](AUDITS.md). Một kết luận “clean”
cũ chỉ có phạm vi phương pháp, fixture và ngày quan sát của nó; không chứng minh
source hiện tại hay binary cũ không có lỗi. Các correction được giữ công khai.

## Phân xử đánh giá — 01/01/2027

[Đợt 4](ASSESSMENT-2027-01-01-W4.vi.md) ghi sửa durability, progress, toolchain,
worker và CI. [Đợt 5](ASSESSMENT-2027-01-01-W5.vi.md) sửa race hồ sơ WIP còn
lại, semantic import cũ và fixture native portable. Giữ lịch sử Linux fail;
source và binary release có receipt riêng.

[Đợt 6](ASSESSMENT-2027-01-01-W6.vi.md) sửa cleanup bị hủy bởi thao tác hồ sơ
legacy chồng nhau, mở rộng regression module/lifecycle/crypto và sửa tài liệu
scan/privacy. Ghi review đáp án testcase trống cũ có chủ ý, không migration phá dữ liệu.

## Phân xử đánh giá — 30–31/12/2026

[Bản đầu](ASSESSMENT-2026-12-30.vi.md) và [lần hai](ASSESSMENT-2026-12-31.vi.md) ghi consent chạy source, cập nhật opt-in, job ký riêng, báo lỗi cài đặt và media. Kết quả source không chứng minh binary đã phát hành.

## Tự audit và sửa lỗi — 2026-12-13

[Phát hiện source, hướng sửa và kiểm chứng có phạm vi](SELF-AUDIT-2026-12-13.vi.md)
ghi tự audit từ `108d2c4`, ứng viên 0.3.63-alpha, regression hành vi mới và các
giới hạn chứng minh còn lại. Sửa đổi đã lên main tại `ee9cc6d`; check local và
CI hosted đúng commit đạt cả chín job. Nguyên nhân 429 được báo trên v0.3.62a
và review parity official client v1.1.2
còn được xếp hàng; công bố source không đồng nghĩa phát hành binary mới.

## Phân xử review Claude Sonnet PR #5 — 2026-12-10

[Phân xử từng claim và rà source mới](PR5-SONNET-ADJUDICATION-2026-12-10.vi.md)
ghi lại review cục bộ được cung cấp, pack probe pp1–pp8 được giữ, hardening xóa
privilege đã xác nhận và các mục chưa kiểm chứng. Ứng viên release tích hợp
Monaco/PDB của PR #5 cùng hardening này. Check local đã chạy lại ngày 11 tháng
12; CI hosted đúng commit sau đó đạt cả chín job. Receipt cuối được liên kết ghi
source `43b04c1`, xác minh artifact hosted, 14 assertion ACL trên binary release,
publication và readback byte tải về cho `v0.3.62a-alpha`.

## Sửa runner Windows trong phạm vi hẹp — 2026-12-10

Snapshot lịch sử giữ từ main tại `0d1c273`: mục này mô tả việc chuẩn bị release trước đó chỉ sửa runner. Ứng viên tích hợp hiện tại được mô tả trong phân xử ngày 10 tháng 12 ở trên.

Chuẩn bị phát hành tạm 0.3.61-alpha tách sửa launcher hạn chế từ PR #5 lên
main tại `d3e0af9`. Thay đổi runtime chỉ nằm trong `src-tauri/src/restrict.rs`:
giữ duy nhất `SeChangeNotifyPrivilege` vốn đã bật của người gọi, không thêm
privilege chưa có hoặc bật privilege đang tắt. Các privilege khác bị tắt;
LOW integrity, launch fail-closed và kiểm tra ACL file đích vẫn giữ nguyên.
Các control Python/C++ cũ/mới trước đó tái hiện và sửa một nguyên nhân liên
quan đến duyệt đường dẫn của lỗi `CreateProcessW failed (5)`, trong khi file
đích bị từ chối quyền thực thi rõ ràng vẫn không chạy được. Fixture này không
xác định mọi nguyên nhân error 5 từ ACL/policy hay môi trường chưa rõ của người
báo lỗi thứ ba.

Sửa font metric Monaco và framing PDB vẫn ở
[PR #5](https://github.com/afalseskybroken/delcc/pull/5) đang mở để audit rộng hơn
và build thử nội bộ; source phạm vi hẹp này không chứa chúng. Công bố security
ở đây mô tả hành vi PDB hiện có của cây này, không mô tả framing chưa merge
của PR. Check PR đã đạt chỉ áp dụng cho revision được ghi nhận. Control trên
binary release, check hosted đúng source, hash asset và publication cần receipt
riêng; mục này không khẳng định check đang chờ hoặc chưa chạy đã pass. Việc
chuẩn bị này không thay preview maintainer đang sử dụng.

## Số đo font editor và tương thích runner Windows — 2026-12-08

Các follow-up này liên quan đến vị trí caret của editor và tương thích Run trên
Windows. Chúng được phát hiện sau head PR #5 đã công bố `5febf51`; kết quả CI
xanh trước đó không xác minh source mới này. Chưa thay binary preview đang có
trong đợt điều tra này.

**MP-01 — số đo editor cũ sau khi font tải xong.** [severity:P2]
[state:scoped-fixed-verified] [difficulty:medium]
[vector:refresh-font-metrics] Editor đo bằng font dự phòng có thể giữ độ rộng ký
tự cũ sau khi font đã chọn tải xong. Probe font local có kiểm soát tái lập caret
chậm khoảng 12 pixel trên biểu thức Python ngắn; đo lại khôi phục căn chỉnh.
Sửa đổi làm mới số đo Monaco khi font ban đầu ổn định và các lượt tải font sau
hoàn tất, chặn callback sau dispose và gỡ listener thuộc editor. Gate browser mới
giữ lượt tải font, thả sau khi tạo editor, rồi xác minh độ tiến glyph thực sự đổi
cùng vị trí caret so với chữ. Gate còn kiểm tiếp tục gõ, sửa giữa dòng, undo và
quyền sở hữu sau dispose. Negative control dùng wrapper cũ thất bại ở kiểm tra
hình học này; wrapper đã sửa đạt mà không thay model.

**MP-02 — cảnh báo đường dẫn lúc Python khởi động.** [severity:P3]
[state:scoped-fixed-verified] [difficulty:medium]
[vector:preserve-existing-traversal] Launcher cũ tắt
`SeChangeNotifyPrivilege`, khiến CPython 3.14.3 phân giải đường dẫn executable
lỗi 5 dù chương trình vẫn hoàn tất ở LOW integrity. Sửa đổi chỉ giữ đặc quyền
traverse đã được bật sẵn của caller, đồng thời tắt đặc quyền khác; đặc quyền
vắng mặt hoặc bị tắt vẫn không khả dụng. Regression kiểm traversal bình thường,
bị tắt và bị xóa trên token bản sao, chủ động tắt một đặc quyền khác đang giữ,
cùng ghi LOW được phép/ghi MEDIUM bị từ chối. Kiểm Python thật đạt phân giải
đường dẫn executable, import thư viện chuẩn, output mẫu đúng và giữ stderr có
chủ đích của chương trình, với integrity RID đo được là 4096 và không còn cảnh
báo đường dẫn lúc khởi động. Mục ngày 8 tháng 12 này ghi bản sửa giữ traversal
và kiểm tra tương ứng; không khẳng định các kiểm tra đó đã thử hardening
`SE_PRIVILEGE_REMOVED` được thêm trong revision sau.

**MP-03 — Windows từ chối tạo process con.** [severity:P2]
[state:scoped-fixed-verified] [difficulty:medium]
[vector:preserve-existing-traversal] Source release `214e83c` và PR đã công bố
`5febf51` giữ cùng hành vi launcher liên quan. Artifact PR cũ tái lập
`CreateProcessW failed (5)`, exit 3 với cả Python và C++ sau thư mục cha từ chối
traverse, trong khi khởi chạy thường thành công. Sửa MP-02 khắc phục cơ chế đã
tái lập này: artifact mới chạy được cả hai ngôn ngữ qua đường dẫn thường và bị
chặn traverse, trong khi control từ chối thực thi ngay trên file đích vẫn bị
từ chối. Bộ 12 so sánh giữ các control chạy thường và qua launcher hạn chế.
Lỗi 5 còn có nguyên nhân chính sách truy cập hợp lệ khác; báo cáo không đủ xác định môi trường bên thứ ba, và thực
thi đích bị cấm phải tiếp tục bị từ chối, không fallback ra ngoài sandbox. Các
control Python/C++ ngày 8 tháng 12 xác minh implementation giữ traversal trong
PR ở revision được ghi. Hardening xóa privilege là revision riêng; control local
mới ngày 11 tháng 12 được ghi trong phân xử liên kết ở trên.

Kiểm Windows local đạt Vite build mới, 16 gate frontend/browser hiện có và
regression browser mới về tải font Monaco. Kiểm native đạt build có khóa,
84 test Rust thường (11 test opt-in bỏ qua), bảy smoke PDB production được chọn
chạy rõ và Clippy all-targets với `-D warnings`. Artifact debug do đợt sửa này
build và lưu riêng đạt positive control Python thật cùng toàn bộ 12 so sánh
khởi chạy Python/C++, gồm giữ từ chối thực thi đích. Chưa thay preview đang dùng.

[Run hosted 48032773099](https://github.com/afalseskybroken/delcc/actions/runs/48032773099)
đạt cả chín job tại commit sửa
`459557d6027dd01db96bbc84745831d2f48e9ebc`. Log native xác nhận 84 test thường
Windows (11 bỏ qua), 72 test thường Linux (tám bỏ qua), cùng bảy smoke PDB
production chạy rõ đều đạt và không bỏ qua smoke nào trên từng nền tảng.
Job browser hosted trên Linux cũng đạt gate tải font Monaco mới. Các kết quả
này xác minh ma trận đã chạy tại revision sửa nêu trên; receipt này chỉ đổi tài
liệu, và mỗi head về sau có check riêng. Không khẳng định đã đóng mọi trường hợp
lỗi 5 hoặc đã chẩn đoán chính xác môi trường bên thứ ba. Xem
[tư thế bảo mật](SECURITY.vi.md) về ngoại lệ traversal và giới hạn sandbox Windows
còn lại.

## Follow-up PR #5: output điều khiển chưa xuống dòng — 2026-12-08

Review ngày 7 tháng 12 của Claude Sonnet 5.5 nhắm `9c5a3d4`. Bản review và
`AB-RESULTS-main-vs-PR5.txt` được cung cấp tóm tắt so sánh Linux và ba lượt smoke
lặp lại. Source probe pp7/pp8 mở rộng và log từng lượt không đi kèm follow-up này,
nên tỷ lệ tổng hợp vẫn là quan sát được quy cho reviewer, chưa phải số đo đã
tái lập độc lập. Pack pp1–pp6 trước đó là bộ chứng cứ riêng.

[severity:P3] [state:fixed-verified] [difficulty:small]
[vector:leading-control-line-separator] Cơ chế pp8 được xác nhận trong source:
ghi trực tiếp vào descriptor điều khiển mà không xuống dòng sẽ ghép prefix vào
marker stop kế tiếp; parser chặt bỏ qua marker đó và bước debug có thể chạm
deadline 30 giây. Mỗi frame stop, locals thành công và locals lỗi nay có ký tự
phân cách đầu trong cùng lần write với payload và ký tự xuống dòng cuối, rồi
flush. Cách này cũng kết thúc output dở phát ra trong lúc tính `repr`. Việc khớp
parser, cap dòng và từ chối toàn bộ reply vẫn giữ chặt; ghi đồng thời tùy ý và
giả nonce trong cùng process vẫn nằm ngoài bảo đảm của sửa đổi này.

Smoke mới `production_pdb_partial_control_prefix_smoke` assert tiến độ thật sau
prefix dở ngắn, lặp lại, dài hơn 256 KiB và `repr` ghi nhiễu, rồi xác minh Stop
và cleanup. Filter `production_pdb_` Windows/Linux hiện có tự chọn smoke thứ bảy
này. Fixture producer và Rust wire kiểm ký tự phân cách mới cùng biên dòng vật
lý chính xác. Lần tích hợp local đầu đạt sáu trên bảy smoke và phát hiện prompt
lọt vào output: bỏ khoảng trắng cuối trước khi gỡ đúng prefix `(Pdb) ` khiến
việc khớp prefix thất bại. `wait_location` nay gỡ prompt trước. Regression assert
prompt không lọt vào output; fixture EOF vẫn parse toàn bộ output định danh
thành JSON. Lần lỗi đầu được giữ lại; lần cuối đạt cả bảy smoke.

Kiểm tra Windows local cuối (Rust 1.100.0, Python 3.14.3) đạt build native có
khóa, 83 test Rust mặc định (11 test opt-in bị bỏ qua), bảy smoke PDB production
được chạy rõ và Clippy all-targets với `-D warnings`. Vite build mới, 16 gate
frontend/browser, 16 case producer và chính sách advisory production đều đạt.
Negative control từ chối producer locals cũ; probe wrapper trực tiếp cho thấy
stop thứ ba bị ẩn với wrapper cũ và được nhận diện với wrapper đã sửa.

[Run hosted 47962302627](https://github.com/afalseskybroken/delcc/actions/runs/47962302627)
đạt cả chín job tại commit sửa `8c43c0f`. Log xác nhận bảy smoke PDB đạt và không
bỏ qua test nào trên từng nền tảng Windows và Linux, gồm case prefix dở mới.
Suite thường đạt 83 test Windows và 72 test Linux. Lần cập nhật receipt này chỉ
đổi tài liệu; check của PR xác định kết quả tại head về sau. Cảnh báo runtime
action bị deprecate hiện có vẫn là phần bảo trì CI riêng.

[severity:info] [state:verified-prior-revision] [difficulty:small]
[vector:platform-evidence] Phần Windows reviewer chưa chạy đã có chứng cứ cho
head PR trước đó: [hosted run 47721763805](https://github.com/afalseskybroken/delcc/actions/runs/47721763805)
đạt cả chín job tại `9c5a3d4`, với sáu smoke PDB thực thi thành công trên cả
Windows và Linux. Chứng cứ này có phạm vi fixture đã chọn, không bảo đảm pipe
nguyên tử nói chung. Bản review và tóm tắt A/B được giữ riêng; chữ ký/nguồn gốc
release, phạm vi runtime rộng hơn và ranh giới tin cậy debuggee đã công bố vẫn
giữ phạm vi riêng.

## Audit lại luồng điều khiển PDB — 2026-12-07

Follow-up do maintainer cung cấp nhắm source đã merge `d3e0af9`. Receipt pp1–pp6
được giữ lại đến từ test harness Linux biên dịch mới, không phải executable phát
hành Windows đã xác định danh tính. Chúng ghi nhận giả frame khi biết nonce,
can thiệp descriptor trực tiếp, flood có giới hạn, đóng descriptor, lấy lệnh từ
command stream và độ lồng MI. Exit code của pack không thay thế assertion
regression; các khẳng định rộng hơn về build, browser, quét secret và fetch object
cũ không có raw receipt trong pack, nên giữ trạng thái chứng cứ riêng.

[severity:P3] [state:disclosed] [difficulty:architecture]
[vector:debuggee-trust-boundary] Nonce riêng mỗi phiên phân biệt frame cũ hoặc vô
tình trùng; chương trình debug cùng process có thể đọc nonce trong wrapper và giả
hoặc làm gián đoạn chính control stream của mình. Giới hạn này đã được công bố,
nay nêu rõ hơn trong [SECURITY.vi.md](SECURITY.vi.md). Chuyển wrapper không tạo
cô lập process. Toàn quyền user mà chương trình debug đã có vẫn là ranh giới thực
thi cần xét; review này không xác nhận host an toàn.

[severity:P3] [state:fixed-and-verified-local] [difficulty:small]
[vector:whole-frame-control-write] Reply thành công/lỗi nay gồm ký tự xuống dòng
trong một lần write rồi flush. Regression xen kẽ xác định từ chối producer cũ
ghi tách dòng, đồng thời đưa frame qua reader/parser Rust thật mà không nới chính
sách từ chối toàn bộ reply. Cách này thu hẹp một race có thể tránh; không hứa
pipe atomic với kích thước bất kỳ hoặc cô lập code thù địch.

Lần hosted đầu `47720557812` phát hiện race trong fixture EOF Linux mới:
EOF giao thức đến trước khi sentinel hoàn tất được ghi xong. Fixture nay chủ ý
tách hai sự kiện và chờ đủ nội dung sentinel với deadline hữu hạn, giữ nguyên
các assertion xác minh Stop và cleanup.

Kiểm tra Windows local (Rust 1.100.0, Python 3.14.3, Node 24.14.0) đều đạt:
83 test Rust mặc định; sáu smoke PDB thật chạy tuần tự, gồm deadline production
30 giây khi lệnh bị đọc mất và khôi phục; 12 fixture producer; build có khóa và
Clippy all-targets; 17 gate frontend/browser/producer, Vite build mới và chính
sách advisory production. CI chọn rõ cả sáu smoke PDB trên Windows/Linux; kết quả
hosted ở phiên bản tối thiểu và từng nền tảng thuộc lần chạy tại head PR.
Timing Linux và số frame giả được chấp nhận theo xác suất trong audit vẫn là
quan sát, không phải ngưỡng bảo đảm. Bằng chứng PF04/PF06–08 trước đó, GUI exit
event, phạm vi macOS và nguồn gốc bản phát hành giữ phạm vi riêng đã ghi.

## Kiểm tra PF04 và PF06–08 local — 2026-12-06

[Test trước, tự review sau](PF04-PF06-08-VERIFICATION-2026-12-06.vi.md)
([English](PF04-PF06-08-VERIFICATION-2026-12-06.md)) đóng bốn finding trong phạm
vi local, gồm race lưu consent sau Stop và lỗi xóa thư mục khi reaper handoff
thất bại được phát hiện lúc kiểm tra. Native test, hộp consent Windows thật,
GDB/PDB idle/active shutdown, biên wire Python/Rust và deadline barrier đều đạt.
Proof version tối thiểu, Linux hosted và GUI exit event vẫn ghi giới hạn riêng.
Các trạng thái mở bên dưới thuộc snapshot lịch sử theo ngày.

## Follow-up PR #1 cục bộ — 2026-12-04

[Phân xử khẳng định và ghi nhận sửa lỗi](PR1-FOLLOWUP-ADJUDICATION-2026-12-04.vi.md)
([English](PR1-FOLLOWUP-ADJUDICATION-2026-12-04.md)) đối chiếu follow-up
Claude Sonnet 5.5 cục bộ tại `f341349`. Ghi nhận diff Git chính xác, bằng chứng
source cho PDB/MI/Linux, số liệu scratch chỉ được review báo cáo, ba sửa đổi
phạm vi hẹp và check local. Tách PDB stderr khỏi control pipe không sandbox
được code chạy cùng process. PF04, PF06–PF08, R3a/R3d và nhánh proof release
vẫn mở.

## Audit residual sau sửa ngày 2026-12-02 (chưa phát hành)

[Audit sau sửa](POST-FIX-AUDIT-2026-12-02.vi.md)
([English](POST-FIX-AUDIT-2026-12-02.md)) ghi **chín vấn đề runtime còn mở:
sáu P2 và ba P3**. Năm mục có diagnostic tái hiện; bốn mục chỉ có chứng cứ
source/cơ chế đồng thời. Không coi đây là chín lần tái hiện toàn bộ Tauri;
publication này chưa triển khai các sửa runtime. Bốn mục chuẩn bị công bố
PUB01–PUB04 được sửa riêng. Tool diagnostic cố ý tái hiện hành vi còn lỗi;
exit 0 không là regression pass.
[Register 95 nghĩa vụ](audit-remediation-register-2026-12-02.json) và
[receipt chứng cứ chưa ký](audit-evidence-2026-12-02.json) giữ giới hạn triển
khai, verification, upstream và nền tảng. Receipt gate bên dưới vẫn đúng trong
phạm vi đã chạy, không là kết luận hết lỗi.

## Kiểm tra source sửa ngày 2026-12-02 (chưa phát hành)

Pass này sửa source 0.3.61-alpha dựa trên commit
`ad564ead98f01d672d030f66b01ded327d744a75`. Working tree sửa không phải binary
đã phát hành, không chứng minh file tải cũ có các thay đổi này. Danh mục chi tiết:
[AUDIT-FIXES.md](../AUDIT-FIXES.md).

| Bề mặt | Kết quả quan sát và giới hạn |
|---|---|
| Frontend | Bản ghi tích hợp có **16/16 stage exit 0**; các check source bị ảnh hưởng sau review và Vite/closure/cả ba suite Chrome của app đã chạy lại thành công. Suite lifecycle/data mới nhất **39/39**; các số fixture còn lại gồm Markdown 28/28, session 29/29, infra 9/9, shared 21/21, graph 11 check. Closure cuối quét **107 file build / 238 tham chiếu asset**. |
| Native | Lần chạy Windows cuối có **68 pass, 0 fail, 3 ignored**. Smoke production GDB và PDB mở rộng với Unicode/quoted locals chạy riêng **1/1 mỗi loại**. Cả **tám stage native** đều pass: clippy --all-targets với -D warnings, năm check no-default/custom-protocol/fonts-enum/job-mem-cap/secure-store, compile test và debug build app sau Vite mới. |
| Dependency | cross-spawn 7.1.2 và KaTeX 0.19.1 thay các version khớp advisory npm. npm ci riêng mới và cả production/full npm audit pass, hai audit đều báo zero ở mọi mức. RustSec không còn vulnerability match sau sửa cookie/url, nhưng còn sáu notice và dùng --no-yanked; xem [SECURITY.vi.md](SECURITY.vi.md). |
| Mermaid | Chrome hệ thống thật render SVG/MathML và phân số; chuyển Mermaid sang Excalidraw với đồ thị thường và math đều trả skeleton ba phần tử hợp lệ. Zero page/console error, warning hay request ra ngoài. Không khẳng định canvas Excalidraw hiển thị math giống hệt. |
| CI/phát hành | Đã khai báo check feature Windows, build-only Linux, workflow chứng cứ build/source thủ công và job GitHub OIDC provenance bật riêng, scope riêng. Chưa dispatch các workflow đó. Chúng không ký Authenticode cho Windows hay chứng minh hồi tố binary cũ. |

Fixture quyết định và host Windows này không bao phủ mọi tổ hợp navigation,
account/locale/keyboard/editor, graph lớn, độ phản hồi của mọi WebView hỗ trợ,
reload/IPC ownership của stream hay hành vi server/API live. **Chưa chạy kịch bản
reload Tauri/WebView thật. Build Linux, runtime Linux/macOS, công cụ ở bản tối
thiểu Node 22.13 / Rust 1.90, hosted CI và signing vẫn chưa được xác minh.**
Dọn descendant của worker độc lập, nguồn gốc
binary/source lịch sử, fetch object remote cũ và independent reproducibility là
các nhánh chứng cứ riêng. Gate hẹp pass không đóng tất cả. Năm notice RustSec
còn trong cây normal/build Linux; target của chrono chưa xác định. Không kết luận
sạch ở mọi target. Pass này không publish release. Xem [xác minh phát hành](RELEASE-VERIFICATION.vi.md).

## Dependency và giới hạn còn lại

RustSec còn sáu notice: không có trong cây normal/build Windows đã kiểm tra;
năm notice có ở Linux; chưa quy target cho chrono. Lần quét không kiểm tra gói
yanked. Xem bảng đầy đủ trong [SECURITY.vi.md](SECURITY.vi.md). Npm audit zero
chỉ là kết quả có ngày cho lockfile đã kiểm tra, không là cam kết cho tương lai.
Các hạn chế đồ hoạ/consent không-Windows/WebView khác và lịch sử adjudication
được ghi trong [bản EN](AUDITS.md).


## Review PR #1 cục bộ — ngày3 tháng12 năm2026

[Phân xử từng khẳng định](PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md) đối chiếu review Claude Sonnet5.5 do maintainer cung cấp cho8229aee. Sửa trong phạm vi PF01/PF02/PF05/PF09; còn năm PF runtime. Đính chính base/version và nhận định send treo khi reaper chết; sửa lỗi fixture/platform CI, chờ hosted mới. Không suy ra review con người, dispatch, chữ ký hay quyền release.
