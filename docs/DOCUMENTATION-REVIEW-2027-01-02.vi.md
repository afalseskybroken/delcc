# Đối chiếu tài liệu công khai — ngày 2 tháng 1 năm 2027

*English: [DOCUMENTATION-REVIEW-2027-01-02.md](DOCUMENTATION-REVIEW-2027-01-02.md).*

Maintainer yêu cầu rà soát tài liệu trong repository và các bản dịch tiếng Việt,
đặc biệt là [SUCCESSION.md](SUCCESSION.vi.md). Công việc tiếp nối
[sửa lỗi chưa rõ kết quả nộp bài](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md), dựa
trên commit đã công bố `3b816509b843a382243aa25505fb560e5d15f4ff`. Lượt này đối
chiếu các mô tả vận hành với mã nguồn, manifest, script, workflow và bằng chứng
có ngày tháng. Đây không phải lượt kiểm toán mới đối với hệ thống chấm thật, pháp lý hay
GUI của ứng dụng đã cài đặt.
Phần sửa ứng dụng đã kiểm được ghi tại commit
`6a42dd39180d8281afcb3d9c89c3779f33702d34`; tài liệu và việc ngừng công cụ
probe là phần tiếp nối riêng.

Mã nguồn được rà soát vẫn là **0.3.64-alpha, chưa phát hành**. Prerelease đã được
kiểm chứng riêng là **v0.3.63a-alpha**; xem
[biên bản phát hành](RELEASE-2027-01-01.vi.md). Cập nhật mã hoặc văn bản không
làm thay đổi một executable hiện có. Lượt rà soát này không thay binary cục bộ
hay công bố Release mới.

## Phương pháp đối chiếu

Hướng dẫn hiện hành phải mô tả đúng mã hiện tại. Một quan sát lịch sử giữ nguyên
ngày tháng và giới hạn bằng chứng, kể cả khi lỗi đã được sửa sau đó. Bản dịch
phải giữ các điều kiện có hiệu lực, giới hạn, định danh và trạng thái bằng
chứng; bản tóm tắt ngắn hơn không tương đương nếu bỏ mất những chi tiết đó.
Hướng dẫn tiếng Anh được sửa trước khi dịch ở những chỗ cần thiết. Giấy phép,
bản sắc dự án, các quyết định cần maintainer và chính sách header tương thích
đã được chấp thuận đều không thay đổi.

Các điểm vào công khai của hướng dẫn hiện hành gồm [README](../README.vi.md),
[CONTRIBUTING](../CONTRIBUTING.vi.md), [AGENTS](../AGENTS.md),
[ARCHITECTURE](ARCHITECTURE.vi.md), [BUILDING](BUILDING.vi.md),
[SECURITY](SECURITY.vi.md), [SUCCESSION](SUCCESSION.vi.md),
[PUBLISH](PUBLISH.vi.md) và [mục lục kiểm toán](AUDITS.vi.md). Nhật ký riêng,
credential và dữ liệu ký không phải điều kiện tiên quyết để hiểu mã nguồn
công khai. Quyền phát hành thực tế và khóa được bảo vệ vẫn là yêu cầu vận
hành riêng.

## Phát hiện và hướng sửa

| ID | Kết luận đối chiếu | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| DOC-1 | Chấp nhận vấn đề về lời bảo đảm bàn giao và thiếu nội dung tiếng Việt; sửa đồng bộ. | Thấp–Vừa về độ tin cậy cho người đóng góp / P2 / Vừa |
| DOC-2 | Chấp nhận việc danh sách gate sao chép bị lệch và thứ tự phát hành thiếu; đồng bộ với điểm vào thực thi. | Vừa về kiểm chứng/phát hành / P2 / Nhỏ–Vừa |
| DOC-3 | Chấp nhận việc mô tả kiến trúc/lưu trữ bỏ mất khác biệt nền tảng có hiệu lực. | Vừa về độ chính xác tài liệu / P2 / Nhỏ |
| DOC-4 | Chấp nhận các mô tả README, hợp đồng API và suy luận chính sách server không còn đúng phạm vi. | Thấp–Vừa về độ chính xác / P2 / Nhỏ |
| DOC-5 | Điều hướng lịch sử và bản dịch kiểm toán thiếu bằng chứng quan trọng; đã khôi phục nội dung tương đương. | Vừa về khả năng dùng bằng chứng / P2 / Vừa |
| DOC-6 | Bản dịch thông báo bên thứ ba và đánh giá lịch sử bỏ mất chi tiết quan trọng; đã khôi phục nội dung sát bản gốc. | Thấp về độ đầy đủ/minh bạch tài liệu / P3 / Nhỏ–Vừa |
| DOC-7 / DOC-E2E | Hướng dẫn E2E HTTP trực tiếp cũ mô tả quá mức độ an toàn/parity; đã ngừng triển khai lỗi thời. | Vừa về kiểm chứng/hướng dẫn vận hành / P2 / Nhỏ |
| DOC-8 | Mô tả thiết kế/probe không ghi thời điểm, lời bảo đảm an toàn đề xuất và liên kết riêng/đã bỏ bị lệch; đã sửa và giới hạn phạm vi. | Vừa về độ chính xác tuyên bố an toàn / P2 / Nhỏ–Vừa |
| DOC-9 | Hướng dẫn updater/công bố bỏ mất điều kiện nền tảng, ký và cô lập tài khoản có hiệu lực. | Vừa về độ tin cậy phát hành / P2 / Nhỏ–Vừa |
| DOC-10 | Cách mô tả nhập testcase bỏ mất việc chấp nhận từng phần; đã sửa theo triển khai. | Thấp về độ chính xác hướng dẫn / P3 / Nhỏ |
| DOC-11 | Hướng dẫn worker thiếu giới hạn chấm/toolchain có hiệu lực; đã làm rõ, không đổi thực thi. | Thấp về độ chính xác hướng dẫn vận hành / P3 / Nhỏ |

**DOC-1** `[chấp-nhận][đã-sửa-tài-liệu]`. SUCCESSION mô tả việc bàn giao như
thể đã đầy đủ và coi layout cũ là phương án dự phòng tương đương. Bản tiếng Việt
có những chỗ dịch sai đáng kể; CONTRIBUTING tiếng Việt thiếu quy trình phát
hành. Viết lại hai hướng dẫn tiếng Anh theo layout thực tế, bằng chứng công
khai và giới hạn kiểm chứng, rồi dịch lại đầy đủ hai bản tiếng Việt. Giữ bảy
nơi mang phiên bản, ba locale, nguyên tắc dự án và ranh giới riêng/công khai.
Nêu rõ clone mã không chuyển giao quyền phát hành, quyền ký hay credential.

**DOC-2** `[chấp-nhận][đã-sửa-tài-liệu]`. Danh sách kiểm tra đóng góp thủ công
đã lệch khỏi runner cục bộ; hướng dẫn bàn giao đặt bước chọn phiên bản sau
kiểm tra cuối. Dùng `npm run check` và `npm run check:native` làm điểm vào thực
thi; mô tả Rustfmt, trạng thái advisory thật, kiểm tra native có khóa dependency
và các gate nền tảng, feature, smoke bị bỏ qua mặc định. Chọn/đặt phiên bản
nguồn trước khi kiểm chứng cuối. Yêu cầu executable, archive, hash, chữ ký rời
và bằng chứng khớp nhau; phân biệt artifact workflow, Release và từng loại
bằng chứng ký/nguồn gốc.

**DOC-3** `[chấp-nhận][đã-sửa-tài-liệu]`. Mô tả kiến trúc/build gộp lưu trữ
WebView với dữ liệu ứng dụng native được bảo vệ và bỏ mất ranh giới store cảnh
báo mới. Mô tả riêng phục hồi contest chứa mã nguồn bất biến với metadata có
giới hạn về lượt nộp công khai/bài tập chưa rõ kết quả cùng các lệnh native
riêng. Giữ backend nền tảng có chủ đích và cơ chế từ chối khi mất bridge native;
không ngụ ý mọi nền tảng đều có DPAPI. Bản Việt phải giữ cùng giới hạn consent
host, dung lượng, riêng tư và restart. Target installer trong cấu hình không
phải bằng chứng đã chạy cài đặt.

**DOC-4** `[chấp-nhận][đã-sửa-tài-liệu]`. README vẫn nói ứng dụng cố ý chưa
có theme, hứa mọi lỗi được dịch và dùng cách nói hợp đồng chỉ đọc dễ che khuất
các thao tác ghi đã được tài liệu hóa. Mô tả đúng tùy chọn nền, màu nhấn, theme,
chuyển động và các chẩn đoán tiếng Anh còn lại. Khôi phục mục layout mặc định,
updater và kiểm toán bị thiếu trong bản Việt. Mô tả đúng cách chọn phiên bản
tương thích và giữ giá trị dự phòng. Quan sát cũ về chặn phiên bản hay không
tìm thấy chính sách không chứng minh quyền sử dụng, hành vi mọi route hiện
tại hay miễn trừ chính sách server; bỏ suy luận đó, giữ nguyên yêu cầu mạng.

**DOC-5** `[chấp-nhận][đã-sửa-tài-liệu]`. Điều hướng kiểm toán phải phân
biệt phát hiện có ngày tháng với lỗi hiện tại và liên kết các sửa đổi kế tiếp.
Mục lục tiếng Việt thiếu bảng lịch sử và công bố giới hạn thường trực; bản
Việt của danh sách sửa lỗi cũ thiếu bảng ID phát hiện. Khôi phục đủ 17 hàng
lịch sử và 95 hàng nhật ký sửa lỗi, giữ khớp ID, mức độ, công sức và trạng
thái triển khai. Giữ hiển thị các lần kiểm tra
thất bại ban đầu, sửa đổi sau đó và giới hạn bằng chứng. Kiểm liên kết/ngôn
ngữ xác nhận được tham chiếu và độ tương ứng, không thể biến kiểm toán lịch
sử thành kết quả runtime mới.

**DOC-6** `[chấp-nhận][đã-sửa-tài-liệu]`. Thông báo bên thứ ba tiếng Việt
chỉ tóm tắt bản tiếng Anh dài hơn nhiều về thành phần, phông, giấy phép và
nguồn gốc. Một bản dịch đánh giá lịch sử cũng bỏ định danh và chi tiết quan
trọng. Khôi phục nội dung tiếng Việt sát bản tiếng Anh đã sửa hoặc được xác
định rõ ngày tháng; giữ nguyên văn thông báo giấy phép, tên kỹ thuật, liên kết
và điều kiện bằng chứng. Giữ nguyên toàn bộ trích dẫn MIT trong cả hai ngôn
ngữ. Đối chiếu nguồn gốc với metadata có sẵn, giữ mở các câu hỏi về đúng font
bên dưới. Việc dịch không đổi giấy phép dependency hay xác lập một lượt rà
soát pháp lý độc lập các điều khoản.

**DOC-7 / DOC-E2E** `[chấp-nhận][đã-ngừng][đã-kiểm-cục-bộ]`. Hướng dẫn cũ mô tả
trace IPC an toàn, trong khi script cũ gọi HTTP trực tiếp, xác thực, mặc định
có thể tham gia contest, dùng payload lỗi thời hoặc báo thành công khi chưa
có kết quả cuối. Thay triển khai bằng chẩn đoán cùng đường dẫn, chỉ import
`sys` và thoát mã 2 trước khi đọc cấu hình hay truy cập mạng. Bốn cách gọi,
gồm cờ cũ có thể thay đổi dữ liệu và cấu hình không tồn tại, đều trả chẩn đoán/
mã thoát đó. Bỏ ví dụ lỗi thời, giữ cấu hình người dùng bị ignore và lịch sử
Git, ghi rõ việc ngừng công cụ bằng hai ngôn ngữ. Không tuyên bố có runner
live thay thế.

**DOC-8** `[chấp-nhận][đã-sửa-tài-liệu]`. Thiết kế và bảng probe cũ dùng
số liệu ở thì hiện tại mà không ghi rõ thời điểm, hoặc mô tả đề xuất như
triển khai hiện có. Ghi rõ phạm vi, sửa chính sách ghi hiện tại của vault
thành 600.000 vòng lặp và bỏ bảo đảm chỉ dựa phần cứng chưa kiểm chứng khỏi
thiết kế passkeys chưa triển khai. Kiểm toán ngày 24 tháng 10 còn giữ
liên kết tới công cụ riêng và test đã bỏ; trình bày chúng là đường dẫn lịch
sử thay vì target hiện tại có thể nhấp. Giữ phát hiện và tham chiếu dòng gốc,
không trỏ sang mã hiện đại không liên quan. Sửa thiết kế không đồng nghĩa
triển khai Windows Hello mới.

**DOC-9** `[chấp-nhận][đã-sửa-tài-liệu]`. Hướng dẫn updater thiếu giới hạn
hỗ trợ Windows x64 và ràng buộc tải xuống; ví dụ ký thủ công có thể gắn byte
hiện tại với phiên bản viết cứng đã cũ. Mô tả hỗ trợ nền tảng, host cho phép,
giới hạn byte/thời gian và tải thủ công theo mã nguồn. Đọc phiên bản từ đúng
checkout phát hành khi ký byte đã chuẩn bị của nó. Hướng dẫn công bố phải cô
lập credential theo owner, tôn trọng quyền đẩy main trực tiếp đã cấp, yêu
cầu push không force và CI đúng nguồn, đồng thời không đổi tài khoản toàn
cục của người dùng.

**DOC-10** `[chấp-nhận][đã-sửa-tài-liệu]`. Hướng dẫn testcase nói từ chối
trường sai kiểu mà chưa phân biệt envelope hỏng với hàng không hợp lệ trong
tệp nhập vẫn dùng được. Mô tả đúng `importCasePool()` bằng cả hai ngôn ngữ:
envelope hỏng bị từ chối; hàng không hợp lệ, trùng hoặc quá dung lượng bị bỏ
qua trong khi hàng hợp lệ vẫn có thể được thêm. Giữ hành vi thêm nối tiếp,
giới hạn 40 case và phân biệt đáp án chưa biết, cố ý trống, không trống. Đây
là sửa kỳ vọng người dùng, không đổi case đã lưu hay cách nhập.

**DOC-11** `[chấp-nhận][đã-sửa-tài-liệu]`. Hướng dẫn worker mô tả chưa đủ
cờ biên dịch thực tế, phân biệt verdict và cách chuẩn hóa của chế độ so
sánh. Đồng bộ hai ngôn ngữ với mã điều phối: nhãn lệnh compiler không phải
phiên bản compiler đã ghi nhận; so sánh exact chuẩn hóa whitespace theo mô
tả; lỗi biên dịch và lỗi thực thi giữ riêng. Giữ giới hạn thời gian/đầu
ra/byte và việc job vẫn có quyền người dùng cùng truy cập mạng. Cleanup do
timeout không hoàn tác được thao tác ghi bên ngoài đã xảy ra. Lượt này
không đổi triển khai worker hay lời bảo đảm containment.

## Các nhánh rà soát còn mở

**ASSET-JETBRAINS** `[mở][Vừa:nguồn-gốc][P2][công-sức:nhỏ–vừa]`. Metadata
nhúng trong ba tệp JetBrainsMono của AGE ghi phiên bản 2.211 và OFL 1.1.
Chưa có toàn văn giấy phép đặt cạnh các tệp; chưa xác lập được byte của
chúng khớp bản phát hành upstream nào. Gắn cả ba hash, phiên bản và thông
báo bản quyền với một bản phân phối upstream có thể xác định nguồn, rồi
giữ toàn văn thông báo áp dụng cạnh byte phân phối. Thông báo MIT của AGE
chưa đủ làm bằng chứng cho các phông. Metadata thu hẹp định danh, không tự
xác thực bản phát hành upstream hay xác lập kết luận pháp lý về quyền dùng.

**ASSET-LIBERATION** `[mở][Vừa:nguồn-gốc][P2][công-sức:vừa]`. Thông báo đã
nêu metadata binary Liberation phiên bản 1.05 thuộc một giai đoạn và ghi công giấy phép
thuộc giai đoạn khác, nhưng khẳng định chuỗi cấp phép bao phủ mà thiếu bằng
chứng cho đúng binary. Hai bản nay giữ sự không khớp và để mở việc giải
quyết. Gắn hash đóng gói với bản phân phối/giấy phép upstream, hoặc rà
phương án thay thế có hồ sơ. Khớp byte với package dependency cục bộ chứng
minh đã sao chép byte nào; riêng nó không xác lập nguồn gốc upstream hay
đóng sự không khớp của thông báo.

**DOC-OPEN-1** `[mở][Vừa:kiểm-chứng][P2][công-sức:vừa]`. Runner E2E live được
hỗ trợ trong tương lai là công việc riêng sau khi ngừng công cụ lỗi thời.
Nó cần xác thực request/header/payload hiện hành, consent độc lập cho từng
loại thay đổi, polling có giới hạn và mã thoát trung thực khi lỗi/chưa có kết
quả cuối. Giữ credential và đầu ra phản hồi riêng tư. Test ứng dụng hiện có
dùng fixture offline riêng; không âm thầm thay chúng bằng runner tương lai
hay dùng lần thoát thành công lịch sử của script đã ngừng làm bằng chứng
một bài đã được chấm.

**DOC-OPEN-2** `[mở][Thấp:bảo-trì][P3][công-sức:nhỏ–vừa]`. Tiếp tục cập nhật
tiếng Anh và tiếng Việt theo cặp sau lượt này. Rà từng mệnh đề thay đổi điều
kiện/ngoại lệ, giữ định danh thực thi ổn định và ghi ngày tháng quan sát.
Kiểm liên kết tương đối cần tiếp tục phân biệt target thực trong repository
với tài liệu riêng tùy chọn hoặc đã bỏ. Các kiểm tra này không phát hiện được
mọi lệch nghĩa hay lời bảo đảm an toàn thiếu căn cứ. Thay đổi đáng kể về bàn
giao, phát hành và mạng vẫn cần đối chiếu nguồn/bằng chứng, kể cả khi công cụ
kiểm liên kết đạt.

**DOC-OPEN-3** `[mở][mức-độ:tùy-phạm-vi][P2][công-sức:tùy-mục]`. Giữ các giới
hạn hiện có về nền tảng/restart, GUI/updater đóng gói, containment mã không
tin cậy, bảo trì dependency, nhiều process, ký/tái lập build và parity live.
Lượt rà văn bản này không bổ sung bằng chứng thực thi cho chúng.
[Đánh giá uncertainty](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md) ghi riêng công
việc manager, tích hợp và bản địa hóa còn lại. Giữ phạm vi từng nhánh rõ ràng;
hướng dẫn viết lại hay một bộ kiểm tra cục bộ đạt không xác lập mọi vấn đề
trong repository hoặc mọi câu dịch đều đúng.

## Trạng thái kiểm chứng và công bố

`npm run check` cục bộ cuối đã kết thúc mã 0 sau **633,98 giây**: 70 kiểm tra
shared, 53 frontend, 28 hạ tầng, 32 legacy, 7 settings và 14 graph; Vite và
kiểm tra asset closure (106 tệp / 237 tham chiếu); cả bảy bộ trình duyệt
offline chạy tuần tự, gồm Workspace 20/20; hai kiểm tra advisory npm không
có lỗ hổng. Lần chạy 720,91 giây trước diễn ra trước regression Unicode cuối
và được giữ như bằng chứng cũ, không thay cho kết quả 70 test cuối này.

Build native có khóa dependency, test (**111 đạt / 16 bỏ qua**) và Clippy
all-target nghiêm ngặt đều đạt. RustSec trả mã 0; thông báo bảo trì được phân
biệt với kết quả gate lỗ hổng. Năm kiểm tra feature Windows độc lập và test
cảnh báo riêng không bật secure-store (**2 đạt**) cũng đạt. Các kết quả cục
bộ không xác lập smoke native chưa chạy, restart bản đã cài, GUI macOS, hành
vi của hệ thống chấm thật hay cập nhật đóng gói.

Các nhánh tài liệu kiểm liên kết/heading/whitespace cục bộ. Kiểm tra công cụ
đã ngừng chỉ chạy chẩn đoán từ chối, không truy cập mạng. Mốc kiểm chứng cục
bộ ngày 2 tháng 1 này không tuyên bố CI hosted đạt. Việc công bố và kết quả
hosted phải gắn với đúng commit đã công bố; lần chạy ở head trước không
kiểm chứng được thay đổi sau. Không ký hay thay executable đã cài trong
lượt này.

## Biên nhận công bố và đính chính tiếp theo

Mốc trước công bố ở trên được giữ làm lịch sử. Commit ứng dụng
`6a42dd39180d8281afcb3d9c89c3779f33702d34` và đợt tài liệu tại
`8ff6de1ee01081d390460bfb716ab4a56a29a704` đã công bố lên main không
force. [CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
đạt cả mười job ở `8ff6de1`, gồm các bước smoke native Windows/Linux đã
thực thi và năm job feature độc lập. Mốc cục bộ cũ không thay thế biên nhận
đúng source này.

[Phân xử kế tiếp](ASSESSMENT-2027-01-02.vi.md) chấp nhận DOC-R1/DOC-R2:
các notice Excalidraw riêng được bổ sung cục bộ, không do archive npm đã khóa
cung cấp. Thông báo và hướng dẫn an toàn hiện hành sửa ghi nhận đó ở cả hai
ngôn ngữ. [Danh mục phông](font-provenance.json) nay ghi việc bổ sung toàn
văn OFL JetBrains và byte khớp AGE; các chuỗi tác giả/biến đổi trước đó cùng
việc tái tạo AGE vẫn còn mở. Những cập nhật này hoàn thiện DOC-6, giữ nguyên
kết luận có ngày ở trên. Công bố source không tạo Release hay kiểm chứng
executable đang chạy.
