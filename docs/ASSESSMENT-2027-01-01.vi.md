# Đối chiếu đánh giá đợt 3 — ngày 1 tháng 1 năm 2027

English: [ASSESSMENT-2027-01-01.md](ASSESSMENT-2027-01-01.md).

Đánh giá thứ ba kiểm `d3e2237`, có mã runtime giống `00f6f1b`. Các test
của người đánh giá chạy trên Linux; họ không chạy Windows, gọi judge thật
hay kiểm executable ứng viên. Báo cáo này tách lỗi tái hiện được, chính
sách phê duyệt có chủ đích và công việc cần làm ở phạm vi lớn hơn.

| Nhận định | Kết luận | Mức độ / công sức / hướng sửa |
| --- | --- | --- |
| R1 ảnh trong liên kết biến mất | Xác nhận với cả Markdown và HTML được cung cấp. Placeholder ảnh còn nằm trong liên kết tạo sau. Bung fragment đã lưu trước khi lưu fragment cha; từ chối fragment trong URL và nhãn ảnh. Giữ guard center và cách ly thuộc tính. | Thấp / nhỏ / renderer và test giữ nội dung |
| R2 smoke GDB lỗi | Xác nhận lỗi fixture: override compiler không cấp quyền cho debugger cùng thư mục. Fixture phải cấp quyền đúng đường dẫn GDB đó trong registry test mới. Hai job CI native đều chạy GDB thật với timeout ba phút. Không đổi phê duyệt production. | Thông tin / nhỏ / fixture và CI |
| R3 README thiếu giới hạn nền tảng | Xác nhận. Hai README nêu Run, biên dịch/kiểm cú pháp, debug và đăng ký toolchain production cần host phê duyệt native Windows. Quyền của fixture Linux không bật production. Giữ target build khác vì UI judge và công cụ ngoại tuyến vẫn hữu ích. | Thông tin / nhỏ / tài liệu song ngữ |
| S3 bản phát hành chậm hơn nguồn | Xác nhận khoảng trống vận hành. Prerelease công bố mới nhất là `v0.3.62a-alpha`, ngày 11 tháng 12 năm 2026, chỉ có EXE, ZIP và hash, thiếu chữ ký updater tách rời. Push nguồn không cập nhật asset đó. | Trung bình / phát hành / công bố bản ký khi được yêu cầu riêng |
| S2 Run hạn chế vẫn đọc file/dùng mạng | Đúng và đã công bố. Run hạn chế quyền ghi và đặc quyền, không có AppContainer hay biên mạng. Compiler và debugger chạy với quyền người dùng. | Thấp / lớn / thiết kế cách ly mạnh hơn riêng |
| S1 quyền Run dùng suốt process | Chính sách có chủ đích được giữ. Hộp native hỏi quyền Run và Compile đến khi thoát; chỉ đồng ý Compile không cấp Run. Mỗi phiên debug xin quyền thực thi riêng. Quyền ràng buộc nội dung là thay đổi sản phẩm. | Thông tin / quyết định sản phẩm / không âm thầm đổi chính sách |
| W3-EOL format lỗi ở checkout Windows mới | Mới tái hiện trong lần xử lý này. `core.autocrlf=true` đổi nguồn sang CRLF khiến formatter từ chối. Cố định LF cho TypeScript, TSX, MJS, Rust; giữ ngoại lệ byte upstream và fixture đã ký. Test dùng index/checkout Git thật kiểm byte nguồn và chữ ký. | Thông tin / nhỏ / attributes và regression hạ tầng |

## Chi tiết sửa và giới hạn

R1 giữ ảnh badge hợp lệ khi liên kết có thêm chữ hoặc nhiều ảnh. Mỗi fragment
lưu sẵn nội dung đã bung từ các fragment trước nên bước khôi phục cuối chỉ
cần một lượt. Cho phép placeholder ở nội dung liên kết, từ chối ở capture
được đưa vào thuộc tính. Test mới kiểm số ảnh, chữ nhãn, heading, center,
không sót sentinel và không sinh thuộc tính sai cấu trúc. Fixture trình
duyệt kiểm cả hai mẫu tái hiện qua sanitizer và asset bridge native, giữ
liên kết/ảnh mà không có yêu cầu trình duyệt ra ngoài. DOMPurify vẫn là
cổng markup cuối cùng.

R2 dùng compiler tường minh và GDB cùng thư mục tương ứng. Chỉ state trong
bộ nhớ mới của fixture nhận quyền; không ghi registry bền vững. CI phải
lỗi nếu thiếu debugger, compiler hay regression; không cho phép bỏ qua
lỗi và có timeout ngoài. Test phủ khởi động, bước chạy, mã thoát khác 0
và Stop. Không coi đây là bằng chứng GUI phê duyệt thật, không cấp quyền
cho mọi ứng viên PATH hay nới lỏng từ chối production.

R3 giữ cấu hình bundle Linux/macOS và công bố giới hạn thực thi ngay cạnh
hướng dẫn cài đặt. Quyền Run/Compile Windows và quyền debug có thời hạn
khác nhau; không quyền nào đảm bảo cách ly code mạnh. Hướng dẫn tải phân
biệt chữ ký updater tách rời với Authenticode chưa cấu hình. Nguồn vẫn
là `0.3.63-alpha` chưa phát hành; ứng viên nội bộ cũ thuộc `00f6f1b` và
có R1. Phải build lại trước lần phát hành công khai sau, không đổi nhãn
bằng chứng cũ để coi như đã chứa bản sửa.

W3-EOL bổ sung hợp đồng byte còn thiếu của checkout mới, không đổi logic
ứng dụng ngoài phạm vi. Test bật `core.autocrlf=true`, stage nguồn LF và
đường dẫn fixture đã ký, checkout index tạm vào thư mục mới rồi so byte thật.
Bỏ quy tắc nguồn phải tái hiện CRLF trong khi byte đã ký vẫn giữ nguyên. Các
đuôi nguồn cố định LF; thư mục vendor giữ ngoại lệ byte upstream và
fixture đã ký giữ `-text`. Không đổi cấu hình Git toàn cục hay khóa ký
riêng. Lỗi format Windows được khóa regression đồng thời giữ ý nghĩa
kiểm format Linux và xác minh chữ ký.

## Đối chiếu nhận định cũ và sửa thông tin đánh giá

Nguồn và regression hiện vẫn hỗ trợ kết luận đã sửa S1/S9, U1–U4, S6 và
S10 tùy chọn: phê duyệt native fail closed, runner ký riêng, lỗi cài bền
vững hiển thị được, fixture khóa dùng một lần, đổi tùy chọn mặc định No,
guard center và media từ xa trì hoãn. Hỏi trước media vẫn tùy chọn và
mặc định tắt. Giới hạn nhánh của môi trường ký khác với gate reviewer
bắt buộc. Đợt này không thêm đích mạng, dependency ứng dụng hay đường
vượt phê duyệt.

Regression renderer xuất phát từ `776c2a3`, không phải `c570d2f`. Commit
sau chỉ đổi Dependabot và tài liệu; lỗi đã có ở commit cha. Đánh giá tái
hiện R1 đúng nhưng quy sai commit phát sinh. Số test Linux và thử 120.000
đầu vào vẫn là số liệu người đánh giá nếu chưa chạy lại độc lập. Điểm
số, kích thước nguồn, số contributor là mô tả snapshot, không đảm bảo an
toàn hay đo binary hiện tại. Ứng viên ngày 31 tháng 12 đã kiểm có
18.622.464 byte, khác con số 13 MB của đánh giá.

Con trỏ stable `releases/latest` của GitHub hiện chọn `v0.3.58a-alpha`,
ngày 12 tháng 11. Bản công bố mới nhất thật là prerelease ngày 11 tháng
12. Updater đã dùng danh sách releases nên không cần đổi feed hay mức
hiển thị release vì khác biệt metadata này.

## Việc còn mở

Lifecycle updater Windows đóng gói thật, build độc lập tái lập,
Authenticode, sao lưu/luân chuyển khóa độc lập và reviewer ký trong tương
lai còn là việc vận hành. Cách ly mạnh hơn, schema runtime cho API, đo
coverage, tách controller/compiler dần và thêm ngôn ngữ debug là việc kỹ
thuật có phạm vi riêng. Bỏ layout hay ràng quyền với từng bản code cần
quyết định tương thích/sản phẩm tường minh. Các nhận định 429 lịch sử và
parity đầy đủ vẫn cần bằng chứng judge thật có kiểm soát. Fixture ngoại
tuyến đạt không chứng minh các việc đó.

## Kiểm thử local

Cả 18 gate frontend/build và bảy suite Chrome ngoại tuyến tuần tự đã đạt.
Renderer đạt 33 kiểm tra; hạ tầng đạt 25. Cả hai mẫu ảnh trong liên kết gốc
giữ nội dung qua sanitizer/tải native, không có request trực tiếp từ trình
duyệt đến host ảnh. Một đợt sinh 120.000 đầu vào có tính xác định đạt bốn
thuộc tính cấu trúc, mỗi thuộc tính có đối chứng âm phát hiện được. Đây là
bằng chứng với ngữ pháp sinh có giới hạn, không chứng minh mọi chuỗi
Markdown hay mọi hành vi trình duyệt.

Harness sinh đầu vào riêng ban đầu sai escape; bản chỉnh còn nhận nhầm chữ
event handler an toàn nằm trong giá trị alt được trích dẫn. Giữ cả hai log
trung gian. Kiểm tra cuối bỏ giá trị thuộc tính được trích dẫn trước khi
kiểm tên thuộc tính và xác nhận bốn đối chứng âm. Các regression unit/browser
được đưa vào repo đạt độc lập trong suốt quá trình.

Windows đạt locked build, 104 test Rust mặc định (16 opt-in không chọn),
Clippy mọi target và năm cấu hình feature độc lập. Fixture GDB cũ chưa sửa
đầu tiên lỗi đúng thông báo consent; bản sửa chạy đạt khởi động, bước,
thoát mã 7 và Stop. Tám integration PDB tường minh, bốn ca shutdown GDB/PDB
idle/active riêng process, File I/O Python/C++, môi trường hạn chế và 16
regression producer đều đạt. Đợt không tương tác này không chạy test hộp
thoại native tương tác.

Regression checkout ban đầu dùng lại file chưa đổi. Lượt kiểm cuối tăng
cường bằng thư mục đầu ra mới và đối chứng âm bỏ quy tắc LF. Clone đang
có có thể giữ CRLF cũ đến khi formatter ghi lại file thuộc phạm vi; chỉ
Git status sạch không chứng minh format đạt.

Báo cáo npm production và đầy đủ mới không có advisory. RustSec không có
lỗ hổng, vẫn hiện năm thông báo bảo trì và thông báo unsoundness
`RUSTSEC-2024-0429` cũ. Mười tài liệu công khai sửa đã qua 57 kiểm tra link
local. Không đổi dependency hay lockfile.

Kết quả hosted và biên nhận công bố được ghi khi có commit chính xác;
Windows local đạt không chứng minh Linux hay toolchain tối thiểu hosted.
