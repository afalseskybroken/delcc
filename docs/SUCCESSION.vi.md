# SUCCESSION.vi.md — tiếp quản việc duy trì delcc

*Bản tiếng Anh: [SUCCESSION.md](SUCCESSION.md).*

Đây là hướng dẫn bàn giao công khai cho người tiếp tục duy trì delcc. Tài liệu
ghi lại mục đích của dự án, những nguyên tắc cần giữ và nơi tìm bằng chứng.
Hướng dẫn vẫn có thể thiếu sót: hãy đối chiếu với mã nguồn hiện tại và lịch sử
Git, rồi ghi lại những quyết định còn thiếu ở nơi người đóng góp sau có thể tìm.

## delcc là gì

delcc là ứng dụng máy tính độc lập cho hệ thống chấm bài lập trình thi đấu
TMATH (`oj.tmathcoding.vn`), có mã nguồn công khai để kiểm tra. Ứng dụng dùng
API công khai đã được tài liệu hóa của hệ thống chấm và những dịch vụ bổ sung
được kê trong [SECURITY.vi.md](SECURITY.vi.md). Dự án cấm thu thập telemetry,
phân tích hành vi và gửi báo cáo sự cố. Mọi thay đổi về các kết nối mạng đều
cần quyết định của người duy trì và phải cập nhật danh mục tương ứng.

Mục đích ban đầu được ghi lại là cung cấp một ứng dụng mà người dùng có thể
đọc, kiểm toán và tự sửa. Một thử nghiệm nhỏ nhằm giảm thiểu vấn đề đã phát
triển thành ứng dụng hiện nay. Lịch sử đó giải thích vì sao dự án tồn tại; nó
không chứng minh mọi tính năng hiện tại đều tương đương ứng dụng chính thức
hay mọi môi trường được hỗ trợ đều đã qua kiểm thử.

## Thứ tự đọc dành cho người tiếp quản

1. [README.vi.md](../README.vi.md) — mục đích, tính năng trong mã nguồn hiện tại,
   giới hạn và quy tắc phiên bản. Phân biệt phiên bản mã nguồn với tệp thực thi
   đã phát hành.
2. [ARCHITECTURE.vi.md](ARCHITECTURE.vi.md) — các giao diện frontend và thành
   phần native.
3. [BUILDING.vi.md](BUILDING.vi.md) — bộ công cụ, thứ tự biên dịch, giới hạn
   nền tảng và các bước kiểm tra bắt buộc.
4. [SECURITY.vi.md](SECURITY.vi.md) — danh mục kết nối mạng, dữ liệu cục bộ,
   rủi ro khi thực thi mã và công việc bảo mật còn mở.
5. Lịch sử Git, pull request và [AUDITS.vi.md](AUDITS.vi.md) — các phát hiện
   có ngày tháng, kết quả thẩm định và những kiểm tra làm căn cứ.
6. [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md) và [AGENTS.md](../AGENTS.md) —
   quy tắc cho người đóng góp và tác nhân tự động. Đối chiếu với
   [trình chạy kiểm tra cục bộ](../scripts/check.mjs) và
   [workflow CI](../.github/workflows/ci.yml).
7. [AUTOMATIC-UPDATES.vi.md](AUTOMATIC-UPDATES.vi.md) và
   [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md) trước khi tạo hoặc
   công bố tệp thực thi.
8. [Đặc tả OpenAPI công khai](https://oj.tmathcoding.vn/api/v3/openapi.json)
   khi đối chiếu hợp đồng API của hệ thống chấm.

`todo.md`, `states.md`, các bản sao tài liệu API và khu chuẩn bị phát hành của
người duy trì là dữ liệu riêng trong workspace, có thể không có trong bản clone
mới. Nếu được bàn giao, chúng là bằng chứng bổ sung hữu ích, không phải điều
kiện để đọc mã nguồn công khai. Ghi các quyết định cần cho người kế nhiệm vào
commit, PR và tài liệu công khai sau khi loại bỏ thông tin xác thực cùng các
chi tiết riêng tư khác.

## Các giao diện

- **tmath** (`src/tmath/`) là giao diện mặc định, được chọn qua
  `DELCC_LAYOUT=tmath`. Cách tổ chức thông tin và hình thức của giao diện này
  hướng tới sự tương đương với ứng dụng chính thức. Các hành vi đã quan sát
  và những khác biệt có chủ đích có bằng chứng, giới hạn riêng; đây không
  phải tuyên bố tương đương toàn bộ.
- **baseplate** (`src/main.ts`, `DELCC_LAYOUT=baseplate`) giữ giao diện tab
  ban đầu. Khi sửa mã dùng chung, cần bảo toàn các hành vi đang được hỗ trợ;
  đừng mặc định đây là phương án thay thế có đủ tính năng như `tmath`.
- **wip** (`src/main.ts`, `DELCC_LAYOUT=wip`) giữ giao diện trang chủ dạng lưới
  đang thử nghiệm để tham khảo. Các luồng hồ sơ và xác thực của nó cũng cần
  được kiểm tra hồi quy khi mã dùng chung thay đổi.

Một giao diện nguyên bản trong tương lai là định hướng của dự án, không phải
giao diện thứ tư đã được triển khai. Chọn được giao diện, biên dịch thành công
và kiểm thử được một luồng sử dụng là ba tuyên bố khác nhau; hãy nói rõ bằng
chứng xác nhận điều nào.

## Những nguyên tắc bắt buộc

1. **Không telemetry, phân tích hành vi hay cập nhật ép buộc.** Người dùng phải
   tự bật việc tự động cập nhật tệp thực thi. Danh mục mạng phải mô tả đúng
   chức năng này và lần kiểm tra thông báo bản phát hành riêng biệt.
2. **Không hành vi ẩn hay endpoint tự bịa.** Triển khai luồng thật theo hợp
   đồng API đã được tài liệu hóa. Tính năng chưa hoàn thiện phải được ghi
   trong phần giới hạn và thể hiện đúng trạng thái cho người dùng.
3. **Nêu rõ rủi ro.** Run trên Windows dùng token hạn chế ở mức toàn vẹn LOW
   để giới hạn thao tác ghi; chương trình vẫn có thể đọc dữ liệu và truy cập
   mạng. Biên dịch, gỡ lỗi và tác vụ worker phân tán chạy với quyền của người
   dùng. Việc chấp thuận thực thi qua hộp thoại native không biến chúng thành
   một sandbox đầy đủ. Kho thông tin xác thực và kho dữ liệu khôi phục có
   những giới hạn nền tảng, quyền riêng tư khác nhau; xem chi tiết trong
   [SECURITY.vi.md](SECURITY.vi.md).
4. **Giữ đúng quy tắc phiên bản.** Năm tệp manifest/khóa phụ thuộc và hai README
   mang phiên bản theo cách viết cho máy và cho người đọc đã quy định. Cả bảy
   phải nhất quán. Sửa một bản đã phát hành cần phiên bản mới. Khi kiểm tra
   bản dựng, phải giữ đúng mã thoát của lệnh thực sự được chạy.
5. **Giữ giấy phép và bản sắc dự án.** Giấy phép hiện tại là
   [PolyForm Noncommercial 1.0.0](../LICENSE). Văn bản giấy phép quy định các
   quyền, giới hạn mục đích sử dụng và nghĩa vụ giữ thông báo; nó không yêu
   cầu công bố mã nguồn của bản fork. Thay đổi giấy phép hoặc nhận diện dự án
   cần quyết định rõ ràng của người duy trì. Những ý tưởng lịch sử về giấy
   phép khác không phải kế hoạch đổi giấy phép đã được thông qua.
6. **Giữ bản ghi thay đổi hữu ích.** Ghi nội dung, lý do, commit nguồn đầy đủ
   và kết quả kiểm chứng liên quan trong commit và PR. Ghi ngày cho phát hiện
   kiểm toán, phân biệt bản sửa với tuyên bố chưa kiểm thử, kết quả cục bộ
   với kết quả trên CI, và kiểm tra mã nguồn với xác minh tệp thực thi.

## Bàn giao việc phát hành

1. Có chỉ định phát hành từ người duy trì. Chọn mã nguồn dự kiến, đặt phiên
   bản, cập nhật đủ bảy tệp cùng tài liệu tính năng/giới hạn song ngữ, rồi
   chạy các bước kiểm tra liên quan trên chính mã nguồn đó.
2. Ghi commit nguồn đầy đủ, phiên bản công cụ, giao diện, các feature native,
   chế độ biên dịch và mã thoát thực tế. Phải dựng frontend trước khi Cargo
   nhúng `dist`.
3. Theo [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md) để tạo tệp
   thực thi, tệp nén, hash, chữ ký cập nhật tách rời và bằng chứng đi kèm.
   Workflow tạo bằng chứng bản dựng thủ công không tự công bố Release.
4. Xác minh các tệp đã tải xuống/chuẩn bị khớp với mã nguồn dự kiến và từng
   chữ ký hoặc chứng thực được tuyên bố. Chữ ký cập nhật, bằng chứng nguồn
   gốc của GitHub, chữ ký nhà phát hành Windows và bản dựng tái lập độc lập
   xác nhận những thuộc tính khác nhau; không dùng điều này thay cho điều kia.
5. Công bố bản phát hành đã được cho phép cùng bộ tệp khớp nhau đầy đủ. Giữ
   bản ghi xác minh và phân biệt nó với các bản xem trước cũ trên máy.
   Xem [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md#phát-hành).

Khóa ký, quyền GitHub và thông tin xác thực tài khoản là những tài sản vận hành
riêng. Chúng cố ý không được lưu trong Git. Người kế nhiệm cần được bàn giao
hợp lệ hoặc có kế hoạch rõ ràng để thay thế khóa và chuyển đổi quan hệ tin cậy;
chỉ clone repository không mang lại quyền ký bản phát hành. Không đưa khóa
riêng hay token vào bản ghi bàn giao công khai.

## Tiếp tục dự án

Phương pháp cần giữ là quan sát hành vi thực, ghi lại bằng chứng, triển khai
theo hợp đồng công khai và để lời giải thích gần mã liên quan. Một lần thăm dò
lịch sử hay fixture đã chạy qua đều có ngày tháng và phạm vi. Hãy kiểm tra lại
giả định liên quan khi hệ thống chấm, công cụ hoặc nền tảng thay đổi. Đừng xóa
một báo cáo kiểm toán có ngày tháng chỉ vì bản sửa sau đã thay thế kết luận
cũ; hãy liên kết bản sửa và bằng chứng của nó.

Nếu người duy trì hiện tại rời đi, dùng thứ tự đọc công khai để xác định trạng
thái mã nguồn và công việc còn lại. Việc fork và phân phối lại vẫn tuân theo
[LICENSE](../LICENSE); khả năng kiểm tra công khai có được nhờ công bố
repository này. Ghi lại thay đổi và kết quả kiểm chứng để người kế nhiệm sau
có thể tiếp tục từ lịch sử đã công bố.

Câu đề từ trong README thuộc về lịch sử đã ghi lại của người sáng lập. Giữ bối
cảnh đó khi chỉnh sửa, và coi mọi thay đổi về bản sắc dự án là quyết định của
người duy trì.
