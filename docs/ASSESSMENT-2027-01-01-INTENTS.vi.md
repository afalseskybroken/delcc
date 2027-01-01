# Đánh giá ngày 1 tháng 1 năm 2027 — nhánh submission-intent cũ

*English: [ASSESSMENT-2027-01-01-INTENTS.md](ASSESSMENT-2027-01-01-INTENTS.md).*

Checkout cũ `ws-196-intents` chứa bản đang làm dở của tính năng phục hồi bài
nộp contest chờ xác nhận. Đợt này đối chiếu commit gốc
`bb76c1fae8e64144ec8a77f0c8629843b593a478` cùng thay đổi chưa commit với main
`4046ab70762dac84efb56f62f6360a8684a44133`. Tính năng đã có trên main qua
`4c42114` và bản sửa tiếp `5dd4023`; các thay đổi sau đó bổ sung điều kiện
gửi lại, quyền sở hữu và xử lý kết quả không rõ. Phần còn hữu ích là bảo toàn
kho phục hồi cục bộ. Source vẫn **0.3.64-alpha, chưa phát hành**. Các binary
hiện có không thay đổi.

## Phân xử

| ID | Phát hiện và xử lý | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| INT-1 | Xác nhận: dữ liệu phục hồi đã lưu không hợp lệ có thể bị coi là rỗng hoặc lọc một phần, rồi bị lần lưu sau ghi đè. Chuyển kiểm tra đọc chặt chẽ, giữ logic phục hồi mới hơn. | Mất dữ liệu, trung bình / P2 / Nhỏ |
| INT-2 | Xác nhận: lần lưu hiện tại cho phép cùng UUID intent dưới các owner khác nhau hoặc với payload gửi lại đã đổi. Từ chối xung đột trước khi ghi. Chưa chứng minh khai thác được. | Toàn vẹn phòng vệ, thấp / P3 / Nhỏ |
| INT-3 | UI, bản dịch và alias API retry cũ đã được tích hợp hoặc thay thế. Không gộp lại hunk UI cũ. | Không còn khoảng trống cần gộp |
| INT-4 | Public/homework không có endpoint biên nhận được tài liệu hóa; xác nhận đã xem lịch sử trong cùng pane chưa bảo đảm giữ trạng thái không rõ qua remount. | Theo dõi độ tin cậy trung bình có sẵn / P2 / Vừa |
| INT-5 | Tự review: công bố cache trước khi ghi dọn dữ liệu hết hạn xong cho phép lần dọn ghi đè lần lưu mới hơn. Chờ dọn xong rồi công bố cache. | Mất dữ liệu, trung bình / P2 / Nhỏ |

**INT-1** `[sửa][P2][nhỏ]`. Kiểm tra toàn bộ envelope đã lưu trước khi công bố
cache hoặc áp dụng chính sách tuổi dữ liệu. JSON hỏng, giá trị quá lớn, phiên
bản không hỗ trợ, quá số bản ghi, UUID trùng hoặc bất kỳ dòng không hợp lệ nào phải làm
thao tác thất bại và giữ nguyên byte gốc. Lưu hoặc acknowledgement sau đó
không được biến lần đọc lỗi thành kho rỗng để ghi đè. Giữ chia sẻ lần đọc
đồng thời và hàng đợi ghi. Chỉ áp dụng hạn bảy ngày cho bản ghi đúng cấu
trúc; hết hạn không chứng minh máy chấm đã nhận hay từ chối bài nộp.

**INT-2** `[sửa][P3][nhỏ]`. Trước khi thay bản ghi theo UUID, đối chiếu owner
hiện có bằng quy tắc so sánh tài khoản của kho. Từ chối UUID đang thuộc owner
khác hoặc có contest, bài, ngôn ngữ, lượt tham gia hay source khác và giữ
mọi bản ghi nguyên vẹn. Lưu lại cùng payload không ghi lại, giữ timestamp
và byte ban đầu. Giữ acknowledgement lọc theo owner. Đây là bảo vệ liên kết cục bộ, không phải
cam kết phân quyền máy chủ. Giữ hạn bốn bản ghi, dung lượng source và tổng
byte; test xung đột cả trên byte đã lưu lẫn danh sách theo owner. Không đưa
credential, source hay khóa idempotency vào diagnostic.

**INT-5** `[sửa][P2][nhỏ]`. Giữ promise đọc ban đầu được dùng chung cho tới
khi lần ghi dọn dữ liệu hết hạn tùy chọn đã xong. Lưu đồng thời phải chờ
lượt đọc này, không thấy cache sớm để ghi dữ liệu mới trước một lần dọn còn
bị giữ. Sau đó mới công bố cache hợp lệ, giữ cách nhìn đã lọc hiện có nếu
cleanup lỗi. Regression giữ lần ghi dọn, bắt đầu lưu mới, kiểm chỉ một lần
ghi đã bắt đầu; sau khi thả và hoàn tất cả hai, bản ghi mới phải còn trên
kho bền vững và đọc lại được sau reset cache.

**INT-3** `[đã-tích-hợp]`. Main đã lưu chính xác payload gửi lại trước khi
POST, có tra cứu/gửi lại chủ động và xóa bản ghi khi xác nhận biên nhận.
Solver còn kiểm lượt tham gia, quyền nộp, ngôn ngữ cho phép, từ cấm và chặn
thao tác xung đột. Nhánh cleanup lỗi chung cũ có thể xóa bản ghi sau kết quả
máy chủ không rõ; main giữ nó trừ khi có từ chối client chắc chắn. Bản dịch
cũ đã có ở cả ba locale và dictionary chung. Gộp UI cũ sẽ làm lùi các bảo
vệ mới này.

## Hành vi và giới hạn

Kho chứa source và metadata contest nhạy cảm, không chứa credential. Desktop
dùng secure store DPAPI hiện có; trình duyệt phát triển dùng localStorage.
Lượt đọc lọc theo username hiện tại. Bản ghi đúng cấu trúc vẫn chịu chính
sách bảy ngày và dung sai đồng hồ tương lai hiện có. Hết hạn, xác nhận biên
nhận và người dùng chủ động bỏ bản ghi là các lý do xóa khác nhau. Bỏ bản
ghi hay hết hạn không thể hủy bài nộp trên máy chấm. Xem
[SECURITY.vi.md](SECURITY.vi.md) về lưu trữ và mạng.

Kho không đọc được cần sửa có chủ đích hoặc điều tra hỗ trợ sau khi giữ bản
sao tệp desktop gốc hay giá trị localStorage gốc của trình duyệt phát triển.
Không có reset tự động hoặc UI phục hồi riêng. Bản sao thủ công có thể chứa
source nhạy cảm và phải nằm ngoài log audit công khai.

Bản sửa không thêm endpoint, bộ lập lịch retry hay POST tự động. Gửi lại chủ
động dùng nguyên payload và khóa idempotency đã lưu; máy chủ quyết định biên
nhận và quyền nộp. Phục hồi cục bộ không chứng minh gửi đúng một lần. Trạng
thái public/homework không rõ qua điều hướng hoặc remount, restart của ứng
dụng đóng gói và parity máy chủ thực vẫn ngoài phạm vi sửa này.
[Báo cáo đợt 6](ASSESSMENT-2027-01-01-W6.vi.md) giữ phạm vi audit rộng hơn.

## Trạng thái kiểm chứng

Bộ regression shared tập trung đã pass **56/56**. Ba negative control độc lập
trên triển khai trước phát hiện đúng các lỗi cần chặn. Coverage gồm kho hỏng,
quá lớn, phiên bản không hỗ trợ và dòng không hợp lệ; byte giữ nguyên sau
thao tác bị từ chối; UUID trùng khác owner hoặc khác payload; ghi dọn hết hạn
bị giữ rồi lưu đồng thời; hết hạn hợp lệ; cùng luồng lưu/liệt kê/acknowledgement
bình thường. Fixture secure store có kiểm soát chạy module frontend production,
không chứng minh restart DPAPI native.

Toàn bộ `npm run check` đã pass, exit 0 trong 377,53 giây: runtime, TypeScript,
lint/formatting, version/i18n, Markdown/session, shared 56, frontend 53,
infrastructure, legacy 32, settings 7, graph 14, production build/asset closure,
cả bảy suite browser headless chạy tuần tự và hai gate advisory npm. Asset
closure kiểm 106 tệp và 237 tham chiếu; cả hai npm audit báo không có lỗ hổng.
Source native không đổi; không khẳng định một lượt native cục bộ đầy đủ mới.
Checkpoint hosted còn chờ lúc công bố sau đó đã được giải quyết: CI
**53157300431** pass cả mười job ở SHA đã publish
`3b816509b843a382243aa25505fb560e5d15f4ff`. Job Windows/Linux chạy build, unit
test, producer/wire PDB, GDB, File I/O và Clippy; cả năm lựa chọn feature,
RustSec, frontend và browser cũng pass. CI xanh cũ của `4046ab7` là bằng chứng
riêng. Bản sửa không gồm biên dịch binary mới hay phát hành.

Theo dõi ngày 1 tháng 1: một
[triển khai lưu trạng thái chưa rõ riêng](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md)
đang xử lý INT-4; kiểm chứng còn chờ. Điều này không mở rộng hồi tố bản sửa
intent-store trước hoặc đóng việc theo dõi mới trước khi gate pass.

## Biên nhận theo dõi cuối ngày 2 tháng 1

Mốc còn chờ ở trên là lịch sử. Bản sửa source cho INT-4 đã công bố tại
`6a42dd39180d8281afcb3d9c89c3779f33702d34`, tiếp theo là commit tài liệu
`8ff6de1ee01081d390460bfb716ab4a56a29a704`.
[CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
đúng source kết thúc thành công cả mười job. Các bước build/test native,
producer/wire PDB, GDB, File I/O và Clippy trên Windows/Linux đều đạt; cả năm
job feature độc lập cũng đạt. [Báo cáo uncertainty](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md)
ghi bộ kiểm tra cục bộ cuối. Restart/đổi feature bản đã cài, toàn bộ vòng
chuyển trang, hành vi liên process/mất điện và bằng chứng hệ thống chấm thật
vẫn còn mở. Xem [phân xử ngày 2 tháng 1](ASSESSMENT-2027-01-02.vi.md) cho
phát hiện tiếp theo. Source `0.3.64-alpha` vẫn chưa phát hành; việc công bố
source không thay binary đang chạy.
