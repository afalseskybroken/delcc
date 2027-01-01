# Công cụ probe trực tiếp cũ — đã ngừng sử dụng

*English: [README-e2e.md](README-e2e.md).*

`tools/delcc-e2e.py` được giữ làm điểm vào tương thích: luôn in thông báo ngừng
sử dụng và thoát với mã **2**, bất kể tham số. Nó không đọc cấu hình, mở trình
duyệt hay gửi yêu cầu mạng; nó không chạy kiểm thử đầu cuối. Mẫu TOML lỗi thời
đã được gỡ. Các tệp `delcc-e2e.local.toml` riêng tư đang được Git bỏ qua không
bị đọc, sửa hoặc xóa. Nếu còn giữ tệp này, hãy coi đó là dữ liệu tài khoản
riêng tư vì tệp có thể chứa thông tin đăng nhập dạng văn bản rõ.

## Vì sao ngừng sử dụng phần triển khai cũ

Script trước đây gọi trực tiếp hệ thống chấm bằng thư viện HTTP của Python. Nó không
chạy webview, IPC hay lớp truyền tải thực tế của delcc. Script ghi cứng các
header client cũ và dùng cấu trúc nộp bài/polling lỗi thời; các bước mặc định
có thể tham gia contest sau khi đăng nhập. Nộp bài có các điều kiện bật riêng,
nhưng chúng không kiểm soát thao tác tham gia trước đó. Hết số lần poll vẫn có
thể báo thành công dù chưa có kết quả chấm cuối; phần in lỗi không bảo đảm
che thông tin nhạy cảm trong nội dung phản hồi bất kỳ.

Vì vậy, kết quả của script không phù hợp để kiểm chứng ứng dụng hiện tại. Lượt
đối chiếu tài liệu ngày 2 tháng 1 năm 2027 đã ngừng phần triển khai gọi mạng,
thay vì mở rộng thêm một client riêng với cơ chế xác thực, gửi lại và tra cứu
biên nhận khác. Mã cũ vẫn còn trong lịch sử Git. Các quan sát có ngày tháng
chỉ là bằng chứng về source và môi trường lúc đó; chúng không phải hướng dẫn
chạy lại script cũ hay bằng chứng về hành vi server hiện tại.

## Kiểm tra được hỗ trợ và giới hạn bằng chứng

Chạy `npm run check` từ gốc repo. Khi sửa mã native, dùng
`npm run check:native` với điều kiện tiên quyết trong
[BUILDING.vi.md](../docs/BUILDING.vi.md).
[Trình chạy gate cục bộ](../scripts/check.mjs) và
[workflow CI](../.github/workflows/ci.yml) xác định các kiểm tra thực tế, gồm
bảy bộ test trình duyệt ngoại tuyến, các cấu hình nền tảng/feature riêng và
các smoke test native tường minh. Fixture trình duyệt chặn yêu cầu ra ngoài.

Các gate này không chứng minh việc nộp bài thật, khởi động lại GUI đã cài,
chuyển đổi store native hay cập nhật ứng dụng đóng gói. Một probe đầu cuối
trực tiếp trong tương lai cần phạm vi được review riêng, quyền dùng tài khoản/
thay đổi server tường minh và định nghĩa thành công dựa trên kết quả cuối thật.
Không cung cấp công cụ gọi mạng thay thế trong lượt này.
