# Đầu ra mong đợi của ca kiểm thử và dữ liệu đã lưu từ trước

*English: [TESTCASE-EXPECTATIONS.md](TESTCASE-EXPECTATIONS.md).*

Hướng dẫn này áp dụng cho source 0.3.64-alpha chưa phát hành. Đây không phải
migration tự động và không khẳng định binary cũ đã có các quy tắc này. Kết quả
so sánh của trình chạy cục bộ tách biệt với kết quả của hệ thống chấm chính thức.

## Ý nghĩa của tuỳ chọn Chấm

| Đầu ra mong đợi đã lưu | Trạng thái trình sửa | Khi chạy cục bộ thành công |
|---|---|---|
| `null` hoặc không có trường đầu ra mong đợi | Tắt Chấm; ô đầu ra mong đợi bị khoá | Chạy nhưng không so sánh đầu ra (`RAN`). |
| Chuỗi rỗng `""` | Bật Chấm; ô đầu ra mong đợi để trống | So sánh với không có đầu ra: đầu ra rỗng hoặc chỉ có khoảng trắng đạt; có ký tự khác thì không đạt. |
| Chuỗi không rỗng | Bật Chấm; hiển thị đầu ra mong đợi | So sánh đầu ra thực tế với nội dung mong đợi. |

Phép so sánh chuẩn hoá xuống dòng CRLF và bỏ khoảng trắng cuối dòng/cuối đầu
ra. Lỗi thực thi và quá thời gian vẫn có thể làm ca không chấm bị lỗi. Trong
giao diện cũ, Mock Submit chỉ chấm các ca được đưa vào và có đầu ra mong đợi
dạng chuỗi; bỏ qua ca không chấm. Trình chạy TMATH cũng không tính ca không
chấm vào điểm đạt/tổng, nhưng vẫn chạy các ca đã chọn.

Ca thêm thủ công mới bắt đầu ở trạng thái không chấm. Nhập ca từ chi tiết bài
nộp của hệ thống chấm hiện giữ đáp án thiếu hoặc không phải chuỗi ở trạng thái
không chấm, và giữ chuỗi rỗng được cung cấp rõ ràng làm phép kiểm tra không có
đầu ra. Khi nhập JSON di động, cấu trúc bao ngoài không hợp lệ bị từ chối; từng
ca có kiểu trường sai bị bỏ qua và được tính vào số ca bỏ qua. Các ca hợp lệ
trong cùng tệp vẫn có thể được thêm. Ca trùng và ca vượt giới hạn 40 cũng bị
bỏ qua.

## Xem xét đáp án trống cũ trước khi dùng để chấm

Giá trị mặc định và chức năng nhập từ bài nộp trước đây có thể lưu `""` khi
không có đáp án để so sánh. Kiểm tra cố ý không có đầu ra cũng được lưu hệt
như vậy. Định dạng bộ ca phiên bản 1 không ghi nguồn gốc đáng tin cậy để phân
biệt hai ý định này. Tải bộ ca cũ giữ nguyên các chuỗi; không đoán ý định, tự
tắt Chấm hoặc âm thầm đổi chuỗi rỗng thành `null`.

Chính sách nâng cấp được hỗ trợ là chủ động xem xét bằng trình sửa hiện có:

1. Mở từng bài có ca cục bộ cũ mà bạn muốn dùng lại. Trong giao diện TMATH
   mặc định, mở **Tuỳ chọn** cạnh vùng nhập/xuất để hiện **Trình chấm cục bộ
   (CPH)**, rồi dùng **Xuất case** để sao lưu trước khi sửa. JSON xuất giữ đầu
   vào và đầu ra mong đợi; không giữ ID ca, cờ đưa vào chấm hay giới hạn thời
   gian/bộ nhớ từng ca. Bộ ca được lưu theo mã bài, dùng chung giữa các giao
   diện và tài khoản trong cùng hồ sơ ứng dụng.
2. Chọn từng **Kiểm thử** bị ảnh hưởng, mở tab **Output** và xem **Kết quả mong
   đợi** trống khi đang bật **Chấm**. Tắt **Chấm** nếu bạn chỉ muốn chạy đầu vào
   mà không chấm. Giữ bật nếu đáp án đúng là không có đầu ra. Điền đáp án thực
   tế nếu biết. Trong bảng CPH của giao diện cũ, dùng ô tương ứng **check output
   (checked blank means no output)** bên cạnh ca đó.
3. Xem thông báo lưu thất bại trước khi đóng. Giữ bản xuất các ca đã sửa nếu
   không lưu được; đừng cho rằng dữ liệu lưu thất bại sẽ còn sau khi mở lại
   ứng dụng. Trong giao diện TMATH, **Xuất case** bao gồm các ca hiện ở bộ nhớ
   khi lỗi lưu đã tạo bản phục hồi.
4. Chạy các ca đã xem xét và kiểm tra đầu ra cùng điểm cục bộ trước khi tiếp
   tục dùng bộ ca. Đây là quyết định của người dùng, không phải xác nhận nâng
   cấp có phiên bản được lưu. Không có lời nhắc tự động hay dấu hoàn tất
   migration.

Nhập lại dữ liệu đã sửa **thêm** vào bộ ca, không thay thế ca chuỗi rỗng cũ.
Cùng đầu vào với `null` và với `""` được chủ ý coi là hai ca khác nhau. Nếu
ca cũ không đúng ý định, đổi trạng thái Chấm hoặc xoá qua trình sửa ca. Sửa bản
xuất rồi nhập lại không xoá bản ghi gốc. Giới hạn 40 ca cũng có thể ngăn thêm
ca mới. Không đổi toàn bộ chuỗi rỗng: việc đó làm mất các phép kiểm tra cố ý
không có đầu ra.

Ví dụ bộ ca di động phiên bản 1 chứa đủ ba trạng thái được hỗ trợ:

```json
{
  "format": "delcc-cases",
  "version": 1,
  "source": "example-problem",
  "cases": [
    { "input": "unscored input", "expected": null },
    { "input": "no-output input", "expected": "" },
    { "input": "scored input", "expected": "42\n" }
  ]
}
```

## Ranh giới bảo trì

Migration có phiên bản sau này cần quyết định rõ ràng cho chuỗi cũ mơ hồ, thay
vì đoán qua thời gian, ID hoặc trường bị thiếu. Fixture nâng cấp nên giữ nguyên
bộ ca chuỗi rỗng cũ khi tải, kiểm tra cả hai lựa chọn trong trình sửa cùng vòng
lưu/tải lại/xuất/nhập, và cho thấy nhập lại đáp án null đã sửa không thể âm thầm
xoá đầu ra rỗng hiện có. Schema và lưu trữ nằm trong
[cph.ts](../src/lib/cph.ts); trình sửa mặc định trong
[solve.ts](../src/tmath/solve.ts), trình sửa/nhập cũ trong
[main.ts](../src/main.ts), phép so sánh đầu ra trong
[cph.rs](../src-tauri/src/cph.rs).
