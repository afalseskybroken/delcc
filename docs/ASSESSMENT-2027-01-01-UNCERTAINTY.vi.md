# Đánh giá ngày 1 tháng 1 năm 2027 — lưu trạng thái nộp bài chưa rõ kết quả

*English: [ASSESSMENT-2027-01-01-UNCERTAINTY.md](ASSESSMENT-2027-01-01-UNCERTAINTY.md).*

Bản này tiếp nối [đánh giá công việc intent cũ](ASSESSMENT-2027-01-01-INTENTS.vi.md)
ở baseline `3b816509b843a382243aa25505fb560e5d15f4ff`. INT-4 trong bản đó
đã ghi nhận lỗi độ tin cậy được xác nhận: trạng thái chưa rõ kết quả khi nộp bài công
khai/bài tập chỉ thuộc pane giải hiện tại và có thể mất khi điều hướng, mount
lại hoặc khởi động lại. Người dùng yêu cầu sửa sau đánh giá có phạm vi trước.
Công việc hiện tại thêm metadata cục bộ bền vững, tách khỏi phục hồi biên nhận
nộp bài cuộc thi thông thường. Source vẫn **0.3.64-alpha, chưa phát hành**;
cập nhật source không thay đổi executable đang có.

## Phân xử và phạm vi sửa

| ID | Phát hiện và xử lý | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| UNC-1 / INT-4 trước | Xác nhận: trạng thái chỉ trong pane có thể mất sau POST công khai/bài tập chưa có kết quả chắc chắn. Lưu metadata lượt thử theo tài khoản/ngữ cảnh trước khi gửi. | Độ tin cậy trung bình / P2 / Vừa |
| UNC-2 | Rủi ro ownership bất đồng bộ liền kề: chờ lưu mới tạo khoảng cho session, route hoặc điều kiện nộp thay đổi. Chụp request dự định và kiểm ownership sát trước khi gửi. | Độ tin cậy trung bình / P2 / Nhỏ |
| UNC-3 | Tự review: store chung có giới hạn cho phép một tài khoản dùng hết chỗ của tài khoản khác; marker gắn route không còn truy cập được không quản lý được. Tách dung lượng theo owner và thêm trình quản lý trong lịch sử, độc lập với lỗi API bài/lịch sử. Đã sửa cục bộ; bằng chứng và giới hạn nền tảng còn lại ở dưới. | Độ tin cậy trung bình / P2 / Vừa |
| UNC-4 | Tự review: probe bridge null ban đầu trong Tauri có thể chọn browser storage và bỏ qua cảnh báo native đang có. Nhận cả hai marker ngữ cảnh Tauri, chặn khi mất probe native, giữ ranh giới ID lượt thử/dữ liệu lỗi. | Tính toàn vẹn trung bình / P2 / Nhỏ |
| UNC-5 | Tự review: acknowledgement contest so sánh hoa/thường UUID khác save/collision. So sánh không phân biệt hoa/thường, vẫn lọc owner. | Tính nhất quán phòng thủ thấp / P3 / Nhỏ |
| UNC-6 | Tự review tiếp: frontend nhận trường lạ ở envelope cấp cao nhưng validator native từ chối. Chỉ nhận đúng `version` và `attempts`, giữ byte không hỗ trợ. | Nhất quán validation thấp / P3 / Nhỏ |
| UNC-7 | Tự review tiếp: guard chỉ kiểm tồn tại backend khác có thể khóa việc đổi build sau acknowledgement rỗng; ghi native trực tiếp có thể vượt guard chưa đủ. Giữ bản ghi khác chưa giải quyết/lỗi, cho phép xóa có chủ đích và kiểm guard cả đọc lẫn ghi. | Khả dụng phục hồi trung bình / P2 / Nhỏ–Vừa |
| UNC-8 | Review độc lập cuối: chuyển chữ thường có thể làm owner đã giới hạn vượt giới hạn bản ghi lưu. Kiểm lại owner chuẩn hóa trước lưu; giữ owner mở rộng hợp lệ trong giới hạn. | Độ tin cậy browser dev thấp / P3 / Nhỏ |

**UNC-1** `[đã-kiểm-chứng-cục-bộ][P2][vừa]`. Lưu UUID, tài khoản, scope công khai/bài
tập, mã bài và thời điểm tạo trước POST nộp bài. Giữ bản ghi khi request đã gửi
nhưng chưa có phản hồi chắc chắn, dù pane gốc không còn. Mở lại đúng ngữ cảnh
phải hiện trạng thái chưa rõ và yêu cầu chủ động kiểm lịch sử trước lượt khác.
Bản ghi riêng này không lưu source hoặc credential. Xác nhận đã xem lịch sử là
quyết định cục bộ của người dùng, không chứng minh hệ thống chấm đã nhận hay từ
chối request trước.

**UNC-2** `[đã-kiểm-chứng-cục-bộ][P2][nhỏ]`. Chụp tài khoản, scope, bài, ngôn ngữ,
source, provider và token session trước bước bất đồng bộ đầu tiên. Sau preflight
lưu bền vững, kiểm lại session và điều kiện nộp ngay trước dispatch. Nếu chưa
gửi, chỉ xóa đúng lượt đó. Nếu đã gửi, đổi session/view muộn không được làm mất
trạng thái chưa rõ. Tách hoàn thành lưu trữ khỏi quyền repaint pane hiện tại;
pane cũ không được ghi vào UI thay thế.

**UNC-3** `[đã-kiểm-chứng-cục-bộ][P2][vừa]`. Mỗi owner tài khoản chuẩn
hóa có store giới hạn riêng để tài khoản đầy không dùng hết số bản ghi của tài
khoản khác. Liệt kê mọi marker công khai/bài tập của owner hiện tại trong Bài
nộp, gồm ngữ cảnh có request bài/lịch sử nay lỗi. Cho phép chủ động xác nhận
lịch sử của đúng lượt không còn đang gửi mà không mở lại route giải cũ. Giữ
bảo vệ lượt đang gửi và dữ liệu không đọc được. Chặn dung lượng không phải lý
do tự hết hạn kết quả chưa rõ hay âm thầm đẩy bản ghi tài khoản khác ra.

**UNC-4** `[đã-kiểm-chứng-cục-bộ][P2][nhỏ]`. Tuần tự hóa thao tác store, kiểm toàn
bộ envelope có giới hạn và giữ byte gốc khi không đọc được hoặc không hỗ trợ.
Nhận cả ngữ cảnh `__TAURI__` lẫn `__TAURI_INTERNALS__` trước khi chọn lưu trữ:
ngay probe bridge native đầu tiên lỗi cũng phải chặn dispatch thay vì đọc store
browser khác. Ghim lựa chọn suốt đời module. Xác nhận và completion phải khớp
ID đúng scope để kết quả muộn không xóa marker mới. Claim cục bộ bảo vệ pane
đồng thời trong renderer; lỗi lưu trữ luôn hiện và không có nghĩa cảnh báo đã hết.

**UNC-5** `[đã-kiểm-chứng-cục-bộ][P3][nhỏ]`. So sánh UUID intent contest không
phân biệt hoa/thường khi acknowledgement, thống nhất validation và collision
hiện có. Giữ so khớp owner chuẩn hóa và chỉ xóa đúng bản ghi để tài khoản khác
không thể xác nhận thay. Đây là sửa lookup cục bộ không nhất quán, không chứng
minh yếu điểm authorization server. Kiểm UUID biểu diễn chữ hoa xóa đúng bản
ghi cho owner, còn lượt tài khoản khác và payload đã lưu không đổi. Không đổi
endpoint contest hoặc hành vi gửi lại.

Các phát hiện sau được thêm trong lượt tiếp ngày 2 tháng 1 năm 2027
(Asia/Bangkok). Báo cáo giữ tên tệp ngày 1 tháng 1 ban đầu. Các mục này xuất hiện
khi review các sửa đổi chưa publish. Kết quả cục bộ và ranh giới chứng minh
nền tảng còn lại được ghi bên dưới.

**UNC-6** `[đã-kiểm-chứng-cục-bộ][P3][nhỏ]`. Kiểm record nghiêm ngặt của
renderer chưa từ chối trường lạ ở envelope cấp cao, trong khi validator native
mới từ chối. Chỉ nhận object có đúng `version` và `attempts` trước khi dùng
store. Mở rộng matrix dữ liệu lỗi browser/native để envelope không hỗ trợ bị
từ chối mà không ghi, bỏ trường hoặc gửi POST. Việc này thống nhất preservation
và validation giữa backend; không xác lập lộ credential hay exploit từ xa.

**UNC-7** `[đã-sửa-cục-bộ-còn-chứng-minh-nền-tảng][P2][nhỏ–vừa]`. Không che store
của build khác còn bản ghi chưa rõ hoặc hỏng, kể cả khi ghi native trực tiếp.
Chỉ kiểm tồn tại chưa đủ: xác nhận cảnh báo cuối có thể để envelope rỗng hợp
lệ, khóa đổi build vĩnh viễn. Xóa tường minh thành công phải loại bỏ hoặc nhận
đúng trạng thái rỗng mà không coi dữ liệu không đọc được là rỗng. Kiểm cả hai
chiều backend, xóa lỗi và preservation khi ghi trực tiếp. Không thêm migration
tự động. Hành vi giữa cấu hình đã cài vẫn chưa kiểm chứng cho tới receipt thật.

**UNC-8** `[đã-kiểm-chứng-cục-bộ][P3][nhỏ]`. Kiểm giới hạn độ dài owner
sau chuẩn hóa lẫn ở input. Hai trăm ký tự U+0130 chuyển chữ thường thành 400
đơn vị UTF-16; browser trước đây có thể ghi marker mà chính reader từ chối.
Chặn owner mở rộng đó trước mọi thao tác ghi, kiểm 100 ký tự tương tự mở rộng
đúng biên hợp lệ 200 và đọc lại được. Validation native đã chặn bản ghi quá
dài. Chưa xác lập username judge có thể chạm trường hợp này; đây là sửa vận
hành browser dev có giới hạn, không phải lỗ hổng tài khoản/server đã quan sát.

## Hành vi và ranh giới riêng tư

Triển khai dùng store riêng cho mỗi owner tài khoản đã chuẩn hóa. Tên store
native là `submission-warning-<digest>`, digest là SHA-256 của UTF-8
`delcc-submission-uncertainty-v1:<normalizedOwner>` biểu diễn base64url không
padding. Tên ASCII 62 ký tự giữ username thô khỏi đường dẫn native; digest
không làm dữ liệu tài khoản trở nên ẩn danh. Browser thường dùng khóa
localStorage `delcc-submission-uncertainty-v1:<encodeURIComponent(normalizedOwner)>`.
Envelope phiên bản 1 của mỗi tài khoản có tối đa **32 bản ghi / 64 KiB**. Backend
nhận cả hai marker ngữ cảnh Tauri và được ghim trong suốt vòng đời module.
Probe null trong ngữ cảnh Tauri thật chặn ngay từ thao tác đầu; mất bridge đã
từng hoạt động cũng không chuyển store native sang plaintext browser. Lệnh
native `submission_warning_get` và `submission_warning_put` chọn backend có chủ
đích khi compile. Windows có `secure-store` giữ nguyên tên và byte DPAPI tại
`secure/<name>.bin`. Các build native khác dùng JSON metadata tại
`<app_data>/submission-warnings/<name>.json`, với quyền Unix chỉ owner hoặc ACL
Windows chỉ owner/SYSTEM. Đây là metadata sử dụng riêng tư dạng thường, không
phải kho credential được mã hóa. Backend kiểm schema có giới hạn và digest
owner/tên, dùng tệp tạm mới rồi công bố nguyên tử, từ chối thay byte hiện có
không hợp lệ. Lỗi runtime native không chọn backend khác. Credential và store
source contest nguyên bản vẫn cần DPAPI; backend metadata này không mở rộng hỗ
trợ nền tảng cho hai loại đó. Mỗi bản ghi chỉ có UUID
lượt thử, owner tài khoản đã chuẩn hóa, ngữ cảnh `public` hoặc `homework:<key>`,
mã bài nguyên bản và thời điểm tạo. Không có source, mật khẩu, token access/
refresh, ngôn ngữ hay payload biên nhận đã lưu. Metadata tài khoản/ngữ cảnh vẫn
là dữ liệu sử dụng riêng tư dù phạm vi nhỏ hơn.

Các bản ghi không tự hết hạn theo tuổi: thời gian không thể xác định điều đã
xảy ra ở hệ thống chấm. ID bài nộp dương đúng contract hoặc từ chối chắc chắn
có thể giải quyết đúng lượt thử của nó; lỗi transport/session/phản hồi sai
dạng chưa rõ giữ marker. Xác nhận xem lịch sử chỉ xóa cảnh báo cục bộ, không
hủy, thu hồi hoặc xác định trạng thái bài nộp trên server. Store đầy hay không
đọc được cần người dùng xử lý trước dispatch tiếp; dữ liệu lỗi, kể cả dòng
khác owner, không tự reset. Trình quản lý trong Bài nộp liệt kê theo owner cho
phép xác nhận cục bộ mà không cần fetch bài hoặc lịch sử thành công. Nó không
tự xác minh người dùng đã xem lịch sử có thẩm quyền trên server. Claim đang gửi
và thao tác tuần tự chỉ phối hợp renderer này, không phải process độc lập khác.
Khởi động lại phục hồi cảnh báo chưa rõ, không phục hồi job để chạy tiếp.

Không bịa endpoint biên nhận công khai/bài tập. Không thêm nộp nền, tự retry
POST, phát lại source hoặc bảo đảm exactly-once. Phục hồi cuộc thi thường hiện
có là cơ chế khác với payload nguyên bản đã lưu và tra biên nhận có tài liệu.
Xem [SECURITY.vi.md](SECURITY.vi.md) để biết công khai mạng/lưu trữ.

## Phân xử đánh giá cục bộ độc lập

Đợt đánh giá tiếp theo chụp source chưa publish dựa trên `3b816509` lúc
16:32:07 UTC ngày 1 tháng 1 năm 2027. Các kết luận áp dụng cho snapshot đó,
không phải binary đã phát hành hoặc commit về sau. Chấp nhận cả ba yêu cầu sửa
cụ thể dưới đây. Những lần test riêng lẻ đạt trước đó không thay kết quả full
check lỗi hoặc chứng minh bộ kiểm cuối đạt. Review không xác lập lỗ hổng
Critical/High mới, POST sai tài khoản, lộ credential hay bài nộp trùng thật.

| Tuyên bố của review | Phân xử và hành động | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| CHECK-1: disposer debugger trích xuất thiếu `unsubscribeUncertainty` | Xác nhận lỗi tích hợp test. Thêm callback đếm lần gọi vào fixture, giữ cleanup production và hủy debugger. | Độ tin cậy kiểm chứng trung bình / P1 / Nhỏ |
| PERSIST-1: intent contest chọn browser sau lần lỗi bridge desktop đầu tiên | Xác nhận ranh giới cũ không thống nhất. Áp dụng phân loại native/browser nghiêm ngặt, cố định cho store chứa source. | Riêng tư có điều kiện thấp; toàn vẹn phục hồi trung bình / P2 / Nhỏ |
| PERSIST-2: lưu cảnh báo bắt buộc cần Windows DPAPI | Xác nhận qua kết hợp source. Cung cấp backend metadata native có chủ đích thay vì bỏ durability hoặc âm thầm dùng localStorage. Review chưa chạy app non-Windows đã cài. | Tương thích trung bình / P1 / Vừa |
| Race xóa credential SEC-R3 trước | Đóng trong `4046ab7`, có ở baseline `3b816509`. Repro cũ/mới độc lập và 21 fixture tập trung hỗ trợ kết luận; thu hồi server thật và restart native vẫn riêng. | Phát hiện cũ đã đóng / không sửa mới |
| Vòng đời UNC-1–UNC-3, ownership request và quản lý theo owner | Được hỗ trợ bởi triển khai đã đọc và regression kiểm soát. Giữ kiểm ID chính xác, manager nằm ngoài ranh giới lỗi feed lịch sử. | Độ tin cậy trung bình / P2 / đã kiểm chứng cục bộ; giới hạn nền tảng đã cài ở dưới |
| Phân loại native UNC-4 | Được hỗ trợ cho module cảnh báo mới; PERSIST-1 chỉ đúng điểm chưa thống nhất ở store contest cũ. | Toàn vẹn trung bình / P2 / Nhỏ |
| Acknowledgement khác hoa/thường UNC-5 | Sửa tính nhất quán hẹp được hỗ trợ. Không xác lập bypass authorization. | Nhất quán phòng thủ thấp / P3 / Nhỏ |

**CHECK-1** `[đã-kiểm-chứng-cục-bộ][P1][nhỏ]`. Disposer production thêm dependency dọn
subscription hợp lệ nhưng test trích return expression thiếu khai báo bao
quanh. Thêm fixture `unsubscribeUncertainty` có đếm và kiểm dispose lặp chỉ
unsubscribe một lần. Giữ assertion lưu, dọn editor/listener và debugger Stop.
Chạy gate frontend nguyên bản sau sửa rồi toàn bộ umbrella; harness chẩn đoán
đã chỉnh chỉ chứng minh nguyên nhân, không thay bộ test chặn.

**PERSIST-1** `[đã-kiểm-chứng-cục-bộ][P2][nhỏ]`. Nhận cả hai marker ngữ cảnh native trước
khi cho phép browser storage và ghim backend. Thiếu bridge ban đầu hoặc mất
bridge về sau phải từ chối list/save/acknowledge contest mà không đọc/ghi
localStorage, giữ byte native và payload source nguyên bản. Vẫn hỗ trợ browser
dev thật. Kiểm cả hai marker, native bình thường và mất bridge; không migrate
hay reset bản ghi không đọc được. Lộ plaintext có điều kiện cần bridge desktop
lỗi và quyền đọc storage cục bộ, không phải tấn công từ xa đã chứng minh.

**PERSIST-2** `[đã-kiểm-chứng-cục-bộ][P1][vừa]`. Preflight bắt buộc đúng khi chặn POST
không có cảnh báo bền vững, nhưng ghép với lệnh chỉ DPAPI làm chặn nộp công
khai/bài tập trên nền tảng/feature native khác. Lệnh cảnh báo riêng nay chọn
backend native giới hạn tường minh cho bản ghi chỉ metadata, giữ validation
nghiêm, phân vùng owner và công bố nguyên tử. Tách contract mã hóa credential/source nguyên bản. Ghi
giới hạn riêng tư/hỗ trợ từng nền tảng, kiểm backend thật save/read/finish và
lỗi publication, tiếp tục không dispatch khi chưa xác lập được durability.

## Nhánh review còn mở và mục tiêu đợt audit kế

Đây là công việc/ranh giới chứng minh giữ lại, không phải exploit mới đã xác
nhận hoặc tuyên bố sửa mọi vấn đề rộng hơn trong repo ở lượt này.

**PROOF-1** `[mở][P2][công-sức:vừa][mức-độ:kiểm-chứng]`. Chạy store native sạch
trên từng OS được hỗ trợ và feature liên quan, mở lại marker chưa rõ sau
restart process, nối với fixture judge offline. Kiểm dispatch sau lưu và lỗi
ghi giữ byte cũ. Compile và mock bridge phủ ranh giới khác nhau; riêng từng
loại không xác lập GUI đã cài, bảo vệ native, restart hay mất điện. Ghi source,
nền tảng và lệnh chính xác cho từng kết quả thật.

**MAINT-1** `[mở][P2][công-sức:nhỏ–vừa][mức-độ:bảo-trì]`. Tách manager cảnh báo
theo owner khỏi controller `TmathApp.submissions` lớn thành component tập trung
với ownership mount/dispose rõ. Giữ ranh giới lỗi sibling, kiểm session/
generation, acknowledgement đúng lượt và sink chỉ text. Giữ regression manager
và feed khi tách. Độ dài controller là lo ngại bảo trì, không tự chứng minh
lỗ hổng runtime hoặc là lý do bỏ guard vòng đời.

**PROOF-2** `[mở][P2][công-sức:vừa][mức-độ:kiểm-chứng]`. Thêm một luồng hoàn
chỉnh solver → route Bài nộp thật → remount solver dùng module cảnh báo thật
và judge stub. Giữ request đã gửi qua điều hướng, làm feed lịch sử lỗi, kiểm
marker vẫn quản lý được và không có POST thứ hai khi chưa xác nhận tường minh.
Luồng này bổ sung fixture store/solver/manager phân lớp; từng fixture vẫn cần
hữu ích riêng để chẩn đoán regression ownership.

**UX-1** `[mở][P3][công-sức:nhỏ][mức-độ:khả-dụng]`. Dịch chẩn đoán module
storage sang cả ba dictionary mà không lộ nội dung bản ghi riêng tư. Giữ phân
biệt lỗi không khả dụng, đầy, hỏng và lượt đã đổi; cho phép xử lý qua manager
cục bộ hiện có. Chỉ dịch trình bày, không để serialization, validation hoặc
quyết định dispatch phụ thuộc text đã dịch. Chỉ chốt bằng chứng song ngữ và
index sau khi thu receipt kiểm chứng cuối thật.

**ROADMAP-1** `[mở][P2][công-sức:tùy-mục][mức-độ:tùy-phạm-vi]`. Giữ roadmap
trước về vòng đời GUI/updater đóng gói, containment thực thi cục bộ, cảnh báo
bảo trì dependency, nguồn gốc asset, ký/tái lập build và công việc schema/
controller lớn hơn. Review này chưa audit lại hay đóng các vùng đó. Giữ giới
hạn bằng chứng ban đầu, ưu tiên repro cụ thể hoặc cam kết hỗ trợ trước khi
mở rộng phạm vi. Sửa store uncertainty không chứng minh an toàn toàn ứng dụng
hoặc parity Official đầy đủ.

## Trạng thái kiểm chứng

Triển khai và bằng chứng regression cục bộ hỗ trợ các sửa đổi ở trên. Snapshot
độc lập ban đầu có full check lỗi vẫn là kết quả lịch sử; các kiểm tra source
đã sửa được ghi riêng. Review tài liệu và hướng dẫn bàn giao đã sửa tiếp ở
[DOCUMENTATION-REVIEW-2027-01-02.vi.md](DOCUMENTATION-REVIEW-2027-01-02.vi.md).

| Kiểm tra đã thu | Kết quả và phạm vi thật |
| --- | --- |
| Toàn bộ umbrella cục bộ cuối | Exit 0 trong **633,98 giây**, hoàn tất ngày 2 tháng 1 năm 2027 lúc **00:50:09 Asia/Bangkok**. Log của chính lần chạy xác nhận **70 shared**, 53 frontend, 28 hạ tầng, 32 legacy, 7 settings và 14 graph, gồm UNC-8. Gate runtime/types/lint/format/i18n/version/Markdown/session cũng đạt. |
| Build/browser/advisory cuối | Vite và closure đạt: 106 tệp / 237 tham chiếu. Cả bảy suite Chrome offline chạy tuần tự và đạt, gồm Workspace 20/20 cùng các ca uncertainty editor/manager. Hai npm audit đều không có lỗ hổng; policy dùng exit thật của production audit. |
| Bộ frontend/build/browser/advisory đầy đủ trước | Exit 0 trong 720,91 giây trên source 69-shared trước, giữ tại `pre-final-69`. Không dùng thay kết quả 70-shared hiện tại. |
| RustSec | Exit 0; sáu cảnh báo maintenance/unsoundness được phép vẫn hiện. Không tuyên bố toàn bộ dependency hết nợ bảo trì. |
| Build/test/Clippy native Windows mặc định | Build locked đạt; test: 111 đạt, 16 bỏ qua, không lỗi; Clippy mọi target với `-D warnings` đạt. Lệnh này không chạy test bị bỏ qua. |
| Compile feature Windows | Cả năm lựa chọn no-default đạt: không feature, `custom-protocol`, `fonts-enum`, `job-mem-cap`, `secure-store`. Đây là compile, không phải chạy bản đã cài trên từng nền tảng. |
| Backend cảnh báo portable không `secure-store` | Hai native test thật đạt trên Windows: schema/namespace và vòng ghi/đọc filesystem portable, lỗi publication/xóa, giữ byte hỏng. Không xác lập restart Linux/macOS đã cài. |
| Negative control độc lập | Bốn test baseline được chọn đạt; bốn lỗi chèn trong bộ nhớ đều làm regression dự định lỗi: fallback native ban đầu của contest/cảnh báo, completion cũ và persistence chỉ trong renderer. Hash source không đổi trong control. Control có trước UNC-8, không kiểm ca Unicode đó. |
| CLI E2E lịch sử đã ngừng | Bốn invocation chạy riêng đều hiện chẩn đoán từ chối dự định và exit 2; bản thay chỉ import `sys`. Kết quả xác minh ngừng tool, không phải judge thật hay vòng đời app. |

Receipt riêng của maintainer là `native-results.json`, `features-results.json`,
`metadata-no-secure-results.json`, `negative-controls.json` và result/log umbrella
được giữ lại, cộng `retired-probe-validation.json`. Exit code thật được ghi độc
lập với pipeline log. Result umbrella cuối đã thu mới hơn lúc khởi chạy và khớp
log 70-shared; kết quả 69-shared trước được giữ riêng. Source ứng dụng không
đổi trong lần chạy cuối. Các sửa tài liệu về sau và CLI E2E đã ngừng được review
riêng, không được coi là một kết quả runtime ứng dụng khác.

UNC-7 đã sửa trong source đã đọc và có native coverage tập trung cho xóa/dữ
liệu hỏng. Cả hai chiều đổi build feature đã cài, phối hợp liên process,
durability khi mất điện, restart GUI/DPAPI native đóng gói, thực thi macOS,
lịch sử judge thật và thu hồi server vẫn là ranh giới chứng minh chưa chạy.
Fixture và compile không đóng các nhánh đó. Publish và hosted CI đúng commit
vẫn pending trong báo cáo cục bộ này; không tuyên bố Release mới hoặc thay
binary đang chạy.

## Biên nhận công bố và CI đúng source ngày 2 tháng 1

Mốc còn chờ công bố ở trên đã được giải quyết. Bản sửa ứng dụng
`6a42dd39180d8281afcb3d9c89c3779f33702d34` và đợt tài liệu tiếp theo
`8ff6de1ee01081d390460bfb716ab4a56a29a704` đã đẩy lên main không force.
[CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
đạt cả mười job ở SHA đầy đủ thứ hai, gồm build/test, producer/wire PDB, GDB,
File I/O và Clippy Windows/Linux, RustSec, frontend, browser và cả năm job
feature độc lập. Lượt đọc API GitHub ngày 2 tháng 1 xác nhận đúng head và
kết luận từng job/bước; không khẳng định đã đọc lại raw log hay kiểm binary.

Bộ kiểm tra cục bộ cuối với 70 test shared và kết quả native ở trên giữ
nguồn bằng chứng riêng. Kiểm chứng nền tảng/restart/đổi feature bản đã cài,
toàn bộ vòng chuyển trang, liên process/mất điện, updater đóng gói và hệ
thống chấm thật vẫn còn mở. [Phân xử audit ngày 2 tháng 1](ASSESSMENT-2027-01-02.vi.md)
ghi đợt rà kế tiếp và bản sửa hẹp cho trạng thái UI cũ. Source
`0.3.64-alpha` vẫn chưa phát hành.
