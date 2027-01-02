# Nhật ký audit — kết quả có phạm vi và ngày tháng

Bản tiếng Anh: [AUDITS.md](AUDITS.md). Trang này ghi báo cáo của các bên đánh
giá và quyết định phân xử tại những phiên bản được nêu. Kết luận “không phát
hiện lỗi” trước đây chỉ có giá trị trong phạm vi phương pháp, bộ dữ liệu kiểm
thử và ngày quan sát của nó; không chứng minh mã nguồn hiện tại hay bản thực
thi cũ không có lỗi. Những đính chính và phát hiện về sau được giữ lại.

## Chọn đúng bản ghi để đọc

[Phân xử sau phát hành ngày 2 tháng 1](ASSESSMENT-2027-01-02-W2.vi.md) ghi
bản sửa vòng đời phục hồi contest, tái hiện cleanup worker trong ngữ cảnh
thông thường, gate toàn vẹn phông/notice và các nhánh chứng minh còn thiếu.
Nguồn 0.3.65-alpha chưa phát hành; asset 0.3.64 công khai giữ nguyên.

[Phân xử audit ngày 2 tháng 1 trước đó](ASSESSMENT-2027-01-02.vi.md)
ghi việc chấp nhận các bản sửa trước, sửa trạng thái UI cũ, đính
chính nguồn notice, [danh mục bằng chứng phông](font-provenance.json) và
biên nhận cuối đúng source của đợt uncertainty/tài liệu trước.

[Biên nhận phát hành ngày 2 tháng 1](RELEASE-2027-01-02.vi.md) ghi bản tải
Windows x64 **v0.3.64a-alpha** đã xác minh, commit nguồn binary đầy đủ, build,
kiểm tra chữ ký/provenance và lần tải lại cả bảy tệp công khai. Đọc các đợt
ngày 1 tháng 1 bên dưới, [phân xử kho ý định nộp bài](ASSESSMENT-2027-01-01-INTENTS.vi.md)
và [đợt xử lý bài nộp công khai/bài tập về nhà chưa rõ kết quả](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md)
để biết quyết định sửa cùng bằng chứng còn thiếu. Mô tả chưa phát hành/đang
chờ trong các báo cáo giữ nguyên mốc lịch sử.
[Biên nhận phát hành ngày 1 tháng 1](RELEASE-2027-01-01.vi.md) nói về bản tải
**v0.3.63a-alpha** riêng biệt, có byte được giữ nguyên. Commit tài liệu về sau
không đổi nguồn hay CI của bất kỳ binary nào.
[Bản phân xử tài liệu ngày 2 tháng 1](DOCUMENTATION-REVIEW-2027-01-02.vi.md)
ghi đợt rà tài liệu xuất bản và sửa bản dịch riêng với kiểm chứng hành vi
chương trình.

Các mục có ngày bên dưới giữ nguyên những gì đã biết tại từng phiên bản, kể cả
PR khi đó còn mở và kế hoạch đã được thay thế về sau. Cách diễn đạt ở thì hiện
tại trong mục cũ mô tả mốc lịch sử ấy. Lệnh hiện hành nằm trong
[BUILDING.vi.md](BUILDING.vi.md), công bố an toàn hiện hành nằm trong
[SECURITY.vi.md](SECURITY.vi.md). Hai mục lục Anh/Việt giữ cùng mã định danh các
đợt lịch sử; không mục lục nào là lần tái hiện mới các thử nghiệm của người
đánh giá trước.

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
CI hosted đúng commit đạt cả chín job. Tại mốc ngày 13 tháng 12 đó, nguyên nhân
429 được báo trên v0.3.62a và việc so sánh với ứng dụng chính thức v1.1.2 còn
được xếp hàng. [Đợt 4](ASSESSMENT-2027-01-01-W4.vi.md) ghi các sửa đổi giảm số
yêu cầu về sau; chúng không xác định mọi nguyên nhân 429 lịch sử. Công việc
tương đương tính năng cũng cần bằng chứng trong phạm vi riêng. Công bố mã nguồn
không đồng nghĩa phát hành bản thực thi mới.

## Phân xử review Claude Sonnet PR #5 — 2026-12-10

[Phân xử từng claim và rà source mới](PR5-SONNET-ADJUDICATION-2026-12-10.vi.md)
ghi lại review cục bộ được cung cấp, pack probe pp1–pp8 được giữ, hardening xóa
privilege đã xác nhận và các mục chưa kiểm chứng. Ứng viên release tích hợp
Monaco/PDB của PR #5 cùng hardening này. Check local đã chạy lại ngày 11 tháng
12; CI hosted đúng commit sau đó đạt cả chín job. Receipt cuối được liên kết ghi
source `43b04c1`, xác minh artifact hosted, 14 assertion ACL trên binary release,
publication và readback byte tải về cho `v0.3.62a-alpha`.

## Sửa runner Windows trong phạm vi hẹp — 2026-12-10

Snapshot lịch sử giữ từ main tại `0d1c273`: mục này mô tả việc chuẩn bị release trước đó chỉ sửa runner. Ứng viên tích hợp về sau trong tháng 12 được mô tả trong phân xử ngày 10 tháng 12 ở trên.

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

## Các báo cáo lịch sử

Bảng này giữ kết luận tại mốc được đánh giá; “đã sửa” chỉ nói về thay đổi và
bằng chứng được nêu ở hàng đó. Các tranh luận về chính sách được ghi lại như
quyết định lịch sử của người bảo trì, không phải kết luận mới của đợt tài liệu.

| Đợt | Bên đánh giá | Phương pháp | Kết quả tại mốc đó |
| --- | --- | --- | --- |
| 1–7 | Claude Sonnet 5.5 | Xem diff theo từng lượt | Các phát hiện được sửa trong lượt; đợt 7 không phát hiện thêm lỗi. |
| 8 | Kimi K3.1 Pro qua Qoder | Rà toàn cây | 12 Medium và 18 Low; người phân xử xác nhận cả 12 Medium và sửa trong #141–#144. |
| Đánh giá lại | Claude Sonnet 5.5 | Toàn kho tại `105f1f0` | Bốn phát hiện mã nguồn đều được xác nhận và sửa trong #145; người đánh giá tự ghi rằng rà diff bỏ sót những gì rà toàn cây có thể tìm ra. |
| 9, toàn cây | Claude Sonnet 5.5 | Toàn cây tại `edb9553` | Hai P2 được xác nhận và sửa trong #154: màn hình khởi động lỗi chưa escape và số liệu server thô. Bổ sung quyền CI tối thiểu, ghim action bằng SHA, đường dẫn tuyệt đối cho `taskkill` và ghim mọi địa chỉ đã xác thực. Xác minh lại bốn mục đợt 8 đã sửa trong mã nguồn. |
| 10, toàn cây | Buffy, tác tử Freebuff | Toàn cây tại `bc3530b` | Ba phát hiện mới: vị trí đối số cho phép gọi `taskkill`, bộ nhớ đệm ghim host bỏ qua cổng và giải mã base64 icon không giới hạn; cùng nhóm P2 đợt 9 đã được sửa. Khi đó câu hỏi `/submissions` không scope còn MỞ, cần quyết định phạm vi từ người bảo trì. |
| c, phạm vi hẹp | Claude Sonnet 5.5 | Chỉ `cph.rs` tại HEAD | C1–C10; #158 gia cố lớp chấp thuận: mặc định Không, làm sạch dữ liệu hộp thoại, từ chối symlink, đưa hộp thoại khỏi async runtime, thư mục tạm độc quyền, giới hạn yêu cầu phía Rust, xác thực và tuần tự hóa registry. C1, chạy interpreter không sandbox, được chấp nhận là tư thế đã công bố; sandbox token hạn chế là việc tương lai, sau đó được triển khai cho RUN trong #159/#160 và sửa #163. Compile/debug vẫn không được bọc; xem SECURITY. |
| 11, qua Qoder | Độc lập | Diff và ranh giới tin cậy tại `ad0c472` | Xác nhận 10 Medium trong mã nguồn kèm tái hiện; #156 sửa sáu mục: chuẩn hóa DNS pin, Job fail-closed, Stop khi step, toolchain javac, PDB cắt trước và hàng đợi sự kiện hữu hạn, cùng hai Low. Bốn mục kiến trúc được để đợt sau: ghim tên công cụ trần, cô lập probe, regex trong worker và gắn chủ sở hữu phiên. Câu hỏi `/submissions` không scope được ĐÓNG theo quyết định #155. |
| 12, qua Qoder | Độc lập | Toàn cây và ranh giới tin cậy tại `993bf52`, cùng nhánh #162 | Một HIGH, sáu Medium, 18 Low và hai Info. HIGH: #159–#161 đã bọc cả COMPILE, khiến g++/rustc LOW không ghi được `%TEMP%` MEDIUM; biên dịch C++/Rust hỏng trong bản phát hành, được tái hiện thật. #163 miễn compile khỏi bọc, RUN vẫn sandbox fail-closed; sửa cả sáu Medium và 15 Low: công bố fallback/network, DNS pin qua redirect, ghim thực thi tên trần, phân trang contest, cắt chuỗi đúng biên ký tự, ràng buộc chủ resume, quote argv, dispatch theo cfg, kho bảo mật lúc khởi tạo và put/del ngoài luồng chính, từ chối symlink detector, cooldown hữu hạn, giới hạn request/registry, race deadline probe, GDB `wait_stopped`, vòng đời regex worker và race Stop-step. Ba Low giả thuyết được phân xử: W12-19 sửa desync tiềm ẩn kèm phần còn lại; W12-24/25 không phải lỗi hoặc chưa chứng minh với judge. DebugMode W12-22 lên #162; W12-L1..L4 sửa ở #165: Join bắn hai lần, khóa payload scoreboard, lá ca theo submission id có giới hạn, wiring chết và clamp/role/thrash của panel. Các Low đợt 11 L06/L08/L10/L11/L15/L16–L18 đóng trong #164. Giới hạn chuỗi đường dẫn/symlink/gộp hộp thoại được công bố trong SECURITY. |
| Đợt 10 chạy lại | Claude Sonnet 5.5 | Toàn cây tại `a03b446` | S1: debug là đường thực thi không sandbox mà trang gọi được sau #159; câu “cùng phạm vi tác động” sai, được CÔNG BỐ trong #166, sandbox debug chờ quyết định người bảo trì. Low ký tự bidi/định dạng được xác nhận ở ba sink và sửa #166 bằng loại Cf tại sink. S2/S3/S4 đã công bố đúng. Nhánh Qoder phân xử trong `delcc-wave10-adjudication-and-sweep-2026-11-13.md`; lần rà riêng phát hiện Low giới hạn SSE, sửa #166, và xác minh transport/DebugMode/nhóm đợt 11. |
| Đợt 11 chạy lại | Claude Sonnet 5.5 | Toàn kho tại `a03b446` trên GitHub | Năm mục stream: N1 panic do slice chồng nhau và N2 không giới hạn đồng thời đã sửa trong nhánh #166 chưa merge; N3 bỏ qua lỗi gửi channel khiến pump sống với trang chết nếu server còn heartbeat và N4 kiểm tra line-cap không hiệu lực được sửa #168; N5 thiếu danh mục lệnh stream trong docs sửa #168. Thiếu OFL font đi kèm được coi là quyết định cần người bảo trì; đã xác minh byte nguồn gốc, không tự đoán nội dung giấy phép. Phân xử ở `delcc-wave11-adjudication-2026-11-13.md`. |
| 13, rà cuối | Qwen-4-Max-Preview qua Qoder | Kiểm tra lại OpenAPI trực tiếp và gate cây đã merge tại `6ab73d0` | API chính thức bỏ `is_organization_private` khỏi schema bài, được nhánh GLM xác minh live; thích ứng #169. `?ended=true` và `can_view_ended_leaderboard` khi đó chưa triển khai, chờ quyết định parity. Drill Rankings #167 được làm lại bằng danh sách bài nộp công khai toàn cục vì feed contest chỉ dành cho participation và drill cũ hiển thị hàng của chính bạn. Nhánh GLM chạy lại mọi gate đạt. |
| 14, đợt 13 chạy lại | Claude Sonnet 5.5 | Toàn cây tại `9209bcf` | L1 race đánh thức stream-stop có thật: `notify_waiters` không giữ permit; #174 sửa bằng `notify_one` theo hình dạng tối thiểu người đánh giá đề xuất. Xác minh giấy phép font, telemetry sandbox và ghim debug đã đóng; người đánh giá tự build/kiểm tra closure plugin nhỏ. QUYẾT ĐỊNH NGƯỜI BẢO TRÌ ngày 14/11/2026: gỡ kế hoạch parity exam khỏi docs công khai; lúc đầu giữ badge, join gate nguyên văn server và scaffold NGỦ trong transport thường, chỉ nối khi public spec có route. ĐÍNH CHÍNH cùng ngày: tip sau đó bỏ hẳn scaffold khỏi cây ngoài; chỉ giữ trường hiển thị, badge và join gate. Lịch sử được viết lại để bỏ tài liệu kế hoạch khỏi cây commit #172. Kết quả kỹ thuật vẫn giữ, L1 đóng trong một ngày và ranking escape đúng. |
| Đợt 14 chạy lại | Claude Sonnet 5.5 | Toàn cây tại tip trước viết lại `d10e4fd` | Gate của người đánh giá đều đạt, gồm scan regex secret toàn lịch sử; xác minh tip không có exam-session, vẫn có badge và cảnh báo README. Ba mục quy trình được sửa: (1) rewrite trước chưa tới main nên plan còn qua #172; viết lại chuỗi từ #172, bỏ doc khỏi mọi cây và làm sạch hai message, xác minh cây cuối byte-identical, giữ backup cũ local-only; hash cũ trong docs cố ý không còn reachable từ chuỗi mới; (2) closure bỏ sót `./x.js`, 16 chunk gồm sáu ngôn ngữ Monaco, và chưa nối CI; bổ sung resolve tương đối theo thư mục file tham chiếu, nối sau build frontend và `test:dist-closure`, control xóa chunk thất bại đúng; (3) ledger mô tả scaffold đã bỏ, được sửa. Quyết định attestation: heartbeat chỉ gửi đúng public spec và công bố thật; không giả khẳng định integrity/lockdown. Mức attestation có phân cấp, delcc chỉ báo mức thực có, ghi trong SECURITY. |
| 15, phạm vi hẹp | Claude Sonnet 5.5 | BẢN NHÁP `device.ts` v2 chưa nối, 326 dòng; đọc cây `f4ac472` để đối chiếu | D1 mint bỏ qua bounds mà reader áp, có thể tạo entry lần tải sau làm hỏng toàn kho: sửa bằng validate và từ chối tại mint. D2 localStorage lộ contest, account VÀ thời gian mint: sửa công bố và thiết kế nối qua DPAPI. D3 `endHint` chỉ kiểm `Number.isFinite`, có thể xóa sớm hoặc giữ mãi: chặn khoảng hợp lý. D4 comment cũ được sửa; D5 giả định một cửa sổ đã ghi. Bất đồng chính sách được giữ: người đánh giá xem key theo contest/account là vượt kiểm soát integrity và chỉ audit lỗi độc lập mục đích. Người bảo trì giữ thiết kế: device key là credential tham gia, không assertion integrity/lockdown; UUID Official cũng tự mint và không gắn phần cứng; server quyết định nguyên văn; màn disclaimer có quay lại/tải Official/tiếp tục với sự thật đã nêu. Giới hạn phạm vi của người đánh giá được tôn trọng; khuyến nghị chỉ luyện tập, không thi có chấm/proctor, không đổi. |
| 16, đợt 15 chạy lại | Claude Sonnet 5.5 | Toàn kho `95224f7`, chạy sâu bản nháp device.ts v2 bằng Node 22 type stripping, localStorage bộ nhớ, hai module chung kho, 17 probe | Gate của người đánh giá đạt; xác minh các mục đợt 14 và tự xóa chunk để kiểm độ nhạy closure. #177 H1 fallback `Date.now()`/`Math.random()` gây lớp va chạm không chấp nhận, #179 sửa fail-closed; H2 prefix `delcc-req-`/`delcc-idem-` trái comment, đổi cả hai thành UUID v4; H3 comment trích offset binary Official, đổi thành hành vi wire quan sát; H4 công bố. Chạy sâu phát hiện D7 hai mint trong một instance mất entry do read/await/write, sửa mutex chuỗi promise và đọc lại; D8 NUL trong đầu vào làm salt HKDF mơ hồ, từ chối control tại mint; D9 cap 4 đẩy nhầm entry hoạt động, đổi hết hạn trước rồi kết thúc sớm rồi cũ nhất; D10 entry không endHint giữ mãi, thêm sweep dữ liệu trước F3. D6 không có single-instance guard, ghi yêu cầu nối guard Tauri cùng commit tích hợp. D1–D3 có thật qua probe và đối chiếu mô tả bản sửa. Người đánh giá RÚT nhận định vượt integrity, đồng ý ranh giới attestation; bỏ correlation cùng máy giữa account được chấp nhận là công bố cần chính xác, bên cạnh IP/account vẫn hiện với server. Quyền cho phép của operator vẫn là quản trị của kỳ thi/judge. Điểm derivation 8/10, state 5,5/10; state sau đó có mutex, bounds, eviction và sweep. |
| 17, đợt 16 chạy lại | Claude Sonnet 5.5 | Toàn kho tại `6715dce` | Gate phía người đánh giá đạt; D6/H1/H2/H3 đóng, rewrite đã tới nơi. Đọc #182 phát hiện lỗi từng bị đợt 10 bỏ sót: `label_dir_low` truyền con trỏ descriptor thay vì SACL, nhãn có khả năng luôn thất bại từ #159, run vẫn tiếp tục nên công bố #159–#181 không đúng thực tế. #182 sửa API; kiểm tra containment mới của #186 chứng minh route sửa vẫn lỗi `ERROR_NO_TOKEN 1008` do ghi SACL sau tạo cần SeSecurityPrivilege. Thay bằng tạo thư mục kèm nhãn (`create_dir_low`) không cần privilege đó; CI ghim đọc lại nhãn qua icacls và lỗi ghi OS error. `sandboxed` chỉ true khi đã áp dụng, compile/debug vẫn không sandbox. Code-share tải source lên judge đã công bố. zvariant_derive unmaintained và glib unsound trong zbus/Linux, vắng ở cây Windows được kiểm. Harness `tools/draft-verify-d7d10.mjs` của người bảo trì xác minh D7–D10, mutex, NUL, eviction, sweep và guard account. Test nhãn tồn tại đã có; enforcement phụ thuộc kernel policy, nửa LOW-token chạy ở mỗi Run. Khuyến nghị sử dụng không đổi. |
| 18, GLM recarve đã phân xử | Nhánh Tencent-Hy4 GLM độc lập | #170–#173, patch Ranking, ranh giới debug/runner, docs và contract live, `recarve-2026-11-14/findings.json` | Ba lỗi Ranking tái hiện được sửa trong patch của nhánh: SW-R1 bố cục board không bài, SW-R2 refresh mất nút điểm đang focus, SW-R3 resize chỉ đổi chiều cao bỏ self-ghost. Chín mục ghi cho lượt sau đã được phân xử và đưa vào #187 ngày 28/11/2026: SW-N1 race công bố sau interrupt ở cả debug, SW-N2 leak phiên khi dispose lúc startup, SW-N3 `kill_tree` chưa kiểm rồi bỏ watcher, SW-G1 `controls()` xóa công bố sandbox, SW-G2 pin owner sống sau thay view, SW-G3 JSON pin tự click để đóng, SW-B1 locale kaa/kab còn trong bundle nên mở family `[a-z]{2,3}` cùng region ba ký tự, SW-D1 công bố đúng hai thời kỳ nguồn gốc Liberation mà không đoán. SW-B2 đóng bằng dẫn commit `0f6f07c` đã thêm counter closeBundle trước phát hiện. Hàng đợi native Hy4 trùng lặp: NQA-2/NQA-3 thay bởi #182/#186; NQA-1 cạn slot SSE đã sửa; SW-N1/N2/N3 cùng nguồn; NQA-4 đóng #180. Lượt được hẹn để sửa chín mục chính là #187. |

## Công bố hiện có và quan sát lịch sử được giữ lại

- Lần RustSec ngày 2 tháng 12 giữ sáu thông báo: không có trong cây normal/build
  Windows được kiểm khi đó, năm có ở Linux, chưa quy target cho chrono. Lần
  lịch sử đó không kiểm gói yanked. Lần scan về sau và chính sách hiện hành
  nằm riêng trong [SECURITY.vi.md](SECURITY.vi.md); không áp tùy chọn scanner
  hay kết luận target cũ cho lần chạy mới.
- Chuỗi Mermaid/KaTeX bốn Low là kết quả lịch sử, không phải baseline hiện
  hành. Ngày 2/12, sửa dependency đưa cross-spawn lên 7.1.2 và KaTeX lên
  0.19.1 trong cây cài đặt; npm production audit mới không báo lỗi ở mọi mức.
  Override ban đầu còn lock lồng cũ; chỉ sau hòa giải lock và `npm ci` riêng
  mới xác nhận kết quả. Gate Chrome offline về math/chuyển đổi đã đạt. Xem
  SECURITY để có ngày scan và các thông báo còn lại.
- Lớp chú thích AGE dùng bitmap theo tọa độ màn hình; nét bút không đi theo
  zoom đồ thị. Đây là ngữ nghĩa v1 được công bố từ ghi chú phát hành #152.
- Ngoài Windows, thực thi mã nguồn production, đổi toolchain và đổi tùy chọn
  cập nhật bị từ chối khi không có host chấp thuận native. Fixture tự cấp
  quyền rõ ràng cho chính chúng; đó không phải bằng chứng hộp thoại production.
- Pinch ở mức trình duyệt trong app phụ thuộc khác biệt WebView2 so với Chrome
  ([WebView2Feedback #5179](https://github.com/MicrosoftEdge/WebView2Feedback/issues/5179)).
  Wheel, ctrl+wheel và nút bao phủ đầu vào WebView phát được; mã trang không
  thể bắt cử chỉ mà WebView không phát.

## Nguyên tắc

Sai sót của người đánh giá được ghi lại, không che đi; phát hiện đã xác nhận
phải được sửa, không bị gạt bằng tranh luận. Nhật ký audit chịu cùng tiêu chuẩn
minh bạch như mã nguồn.


## Review PR #1 cục bộ — ngày 3 tháng 12 năm 2026

[Phân xử từng khẳng định](PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md) đối chiếu review Claude Sonnet5.5 do maintainer cung cấp cho8229aee. Sửa trong phạm vi PF01/PF02/PF05/PF09; còn năm PF runtime. Đính chính base/version và nhận định send treo khi reaper chết; sửa lỗi fixture/platform CI, chờ hosted mới. Không suy ra review con người, dispatch, chữ ký hay quyền release.
