# Sổ sửa lỗi và phân xử kiểm toán — 2026-12-02

**Kiểm tra ngày 6 tháng 12:** [PF04 và PF06–08](docs/PF04-PF06-08-VERIFICATION-2026-12-06.vi.md)
đã sửa và xác minh local bằng consent Windows thật, exit helper, failed retirement,
producer/consumer và deadline. Trạng thái row bên dưới là snapshot lịch sử;
proof hosted/toolchain tối thiểu và GUI event được ghi giới hạn riêng.

**Cập nhật ngày 3 tháng 12:** [phân xử review PR cục bộ](docs/PR1-REVIEW-ADJUDICATION-2026-12-03.vi.md) ghi sửa PF01/PF02/PF05/PF09, hai lỗi CI và năm PF runtime còn mở. Biên nhận/artifact/trạng thái ngày 2 tháng 12 bên dưới là lịch sử tại8229aee; dùng báo cáo mới để xem trạng thái tiếp theo, không suy ra đóng toàn bộ.

Nhánh: `auditfix/2026-12-02`
Mã nguồn gốc: `ad564ead98f01d672d030f66b01ded327d744a75`
Phiên bản chưa phát hành: `0.3.61-alpha` / `v0.3.61a-alpha`.

63 mục sửa lỗi ban đầu đã có thay đổi triển khai và bằng chứng kiểm tra trong phạm vi được nêu. Điều này **không** có nghĩa là đóng cả 95 mục: danh sách còn gồm 2 mục gia cố, 29 nhánh xác minh và 1 mục bảo trì. Các kết luận lịch sử, có điều kiện hoặc chưa tái hiện vẫn giữ nguyên giới hạn. [Sổ 95 mục và trạng thái đầy đủ](AUDIT-FIXES.md) và [dữ liệu công khai của từng mục](docs/audit-remediation-register-2026-12-02.json) dùng mã định danh ổn định để đối chiếu. Trường mô tả hướng sửa/xác minh là tiêu chí cần đạt, không phải lời khẳng định mọi kiểm tra đó đã được chạy.

[Báo cáo sau sửa lỗi](docs/POST-FIX-AUDIT-2026-12-02.vi.md) bổ sung chín quan sát còn mở: sáu P2 và ba P3. Báo cáo ghi riêng mức độ, độ tin cậy, cách tái hiện, công sức dự kiến và hướng sửa. Đây là trạng thái hiện tại, thay thế nhận định hoàn tất trước lần rà soát thứ hai. [Tóm tắt bằng chứng không ký](docs/audit-evidence-2026-12-02.json) tách kiểm tra cục bộ đã chạy khỏi kiểm tra nền tảng, CI và xuất bản chưa chạy.

## Các đợt triển khai

1. **Hợp đồng dữ liệu dùng chung.** Xác thực cấu trúc ca kiểm thử, ID và tùy chọn ở các điểm nhập; giữ stdin rỗng hợp lệ và giới hạn 40 ca; hiển thị lỗi lưu. Di chuyển hồ sơ/token theo thứ tự giữ dữ liệu khôi phục cho tới khi có bản thay thế bền vững. JSON hỏng không xóa bản dự phòng hợp lệ, nhưng trường hợp token chuỗi rỗng còn mở ở PF01. Chuẩn hóa thời gian token và cho phép khởi tạo lại khi thất bại. Luồng SSE trình duyệt có giới hạn byte và hủy reader thuộc phiên.
2. **Vòng đời giao diện và lưu dữ liệu.** Gắn thao tác bất đồng bộ với tuyến, góc nhìn và phiên; bao gồm đăng nhập, Google, khóa/mã hóa, bài nộp, chạy và bắt đầu/gỡ lỗi. Stop có chủ sở hữu từ trước lần chờ đầu tiên. Bản nháp có phiên bản khôi phục và trạng thái lỗi ghi; sketch lưu dữ liệu ảnh cùng phần tử. Chặn kết quả lazy mount hoặc lập chỉ mục cũ chiếm góc nhìn mới. Đồng bộ lọc ID, phân trang, phạm vi truy vấn và mã hóa đầu ra đúng một lần.
3. **Đồ thị.** Thay DFS đệ quy bằng duyệt lặp; giới hạn 1.000 đỉnh, 5.000 cạnh và 512 KiB đầu vào. Giữ quy ước hai đầu mút bằng nhau biểu diễn đỉnh cô lập. Thống kê lấy cùng mô hình đã phân tích mà renderer sử dụng; đầu vào lỗi không xóa đồ thị trước. Phục hồi độ dày nét và tách ID nội bộ khỏi nhãn người dùng có thể đảo ngược.
4. **Sở hữu và giao thức native.** Gắn hủy với yêu cầu qua dọn phiên cũ, biên dịch, handshake và công bố. Lưu DPAPI bằng tệp cùng thư mục đã sync rồi thay thế nguyên tử; tuần tự hóa xóa. Tiến trình/capture/compiler vào Windows Job được sở hữu trước resume; giới hạn thời gian kết thúc và thu hồi. Sửa fallback công cụ, lỗi thư mục thiếu, đuôi UTF-8, phản hồi PDB JSON, lỗi batch, argv Go và mã thoát MI. Tách quyền dùng Windows API khỏi các feature hành vi không liên quan. Chuẩn hóa URL/IP và giới hạn worker DNS. Chín quan sát sau sửa ghi rõ các góc cạnh còn thiếu.
5. **Hạ tầng và tài liệu.** Giới hạn đầu ra worker theo byte và báo cắt ngắn; harness probe dùng tệp UUID độc quyền. Kiểm tra bảy vị trí phiên bản và ngữ nghĩa escape. Đồng bộ tài liệu EN/VI, yêu cầu runtime, lưu trữ và mạng. CI thêm hồi quy tập trung, feature Windows độc lập và build Linux. Workflow thủ công tạo bằng chứng build và provenance OIDC tùy chọn; chưa có kết quả hosted hay chữ ký nhà phát hành.
6. **Phụ thuộc.** Cập nhật cross-spawn trong major hiện tại; dùng KaTeX 0.19.1 sẵn có cho Mermaid qua override, kiểm tra cài sạch và tương thích trình duyệt thực. Cập nhật Cargo.lock trong các khoảng tương thích cho cookie/url và phụ thuộc liên quan; không thêm danh tính crate mới. Các thông báo upstream còn lại được ghi riêng theo nền tảng.

## Phạm vi kiểm tra đã chạy

Đợt kiểm tra big-fix ghi nhận 16 bước frontend và 8 bước native đều có mã thoát 0. Các bộ Markdown/session/shared/frontend/graph/infra lần lượt có 28/29/21/39/11/9 ca đạt. TypeScript, i18n, bảy vị trí phiên bản, kiểm tra markup, Vite và closure tài nguyên đều đạt; closure bao phủ 107 tệp và 238 tham chiếu theo đồ thị tĩnh được hỗ trợ. Ba bộ trình duyệt statement/boot/tools và kiểm tra Mermaid riêng chạy với Chrome hệ thống, fixture offline. Kiểm tra publication sau đó được ghi riêng; không suy diễn rằng toàn bộ battery cũ được chạy lại sau thay đổi chỉ liên quan tài liệu/hạ tầng xuất bản.

Windows clippy tất cả target với `-D warnings`, cấu hình không default và bốn feature độc lập, biên dịch test và build debug đều đạt. Đúng executable test mới biên dịch có tổng 68 ca đạt, 0 lỗi và 3 ca bỏ qua; GDB thực và Python PDB thực mỗi bộ 1/1. Fixture MIC nghiêm ngặt đạt trong ngữ cảnh Windows được phê duyệt; nguyên nhân chính xác của lần bị giới hạn sandbox trước đó chưa xác định. Không hạ ACL hay nới assertion để lấy kết quả đạt.

Công cụ thực tế: Node 24.14.0/npm 11.9.0, Rust/Cargo 1.100.0, GDB 14.2, g++ 13.2.0, Python 3.14.3. Kiểm tra metadata cho Windows không thấy crate được chọn khai báo Rust cao hơn 1.90; **chưa chạy Rust 1.90 hoặc Node 22.13 thực tế**. Chưa có build/runtime Linux hoặc macOS cục bộ. CI được cấu hình không đồng nghĩa CI đã đạt.

npm production và full cùng trả về 0 ở mọi mức độ vào 2026-12-02. RustSec cho Cargo.lock trả về 0 đối sánh lỗ hổng, nhưng giữ sáu thông báo riêng: glib có vấn đề unsoundness có điều kiện; năm gói có thông báo không còn bảo trì. Không gói nào trong sáu gói xuất hiện ở cây normal/build Windows đã kiểm tra. Linux có glib và bốn gói bảo trì; đường dẫn chrono ở target/cấu hình khác chưa được quy kết. glib cần nâng đồng bộ GTK/WebKitGTK; họ zvariant cần nâng stack zbus. Không ép major không tương thích hoặc che thông báo để làm sạch scanner. Kiểm tra yanked bị tắt và được công bố. Digest npm lock cục bộ là byte CRLF đã quét trên Windows; Git blob công khai dùng LF và có digest riêng. Tóm tắt bằng chứng lưu cả hai danh tính byte cho lock và các công cụ tái hiện, không đồng nhất hai checksum khác nhau.

## Đầu ra debug cục bộ

Bản Windows x86_64/default-feature/tmath debug không ký được giữ riêng, không đính kèm Git:

- Kích thước: `26559488` byte.
- SHA256: `4AC198FB15752052F0217F82EDE225762D04F662CA3EE0C67775438187A11202`.
- File/ProductVersion: `0.3.61-alpha`.

Đã đối chiếu checksum của artifact thật và bản sao cố ý thay đổi; bản sao kiểm soát được xóa. Checksum không xác thực nhà phát hành. Đây không phải asset release hay build do bên độc lập tái tạo.

## Trạng thái mở và xuất bản

Chín PF mới không được tính là đã sửa bởi các test big-fix. Năm probe chẩn đoán tái hiện hành vi hiện có; việc probe chạy thành công có nghĩa là xác nhận quan sát, không phải regression đã được chặn. Xem báo cáo sau sửa để có từng hướng sửa dài khoảng 50–100 từ trong bản tiếng Anh và bản tương ứng tiếng Việt.

PUB01 sửa context không hợp lệ của biến runner trong workflow; PUB02 đưa thư mục bằng chứng riêng vào quy tắc ignore có version; PUB03 đồng bộ hướng dẫn contributor với gate và hợp đồng text sink; PUB04 chuyển danh sách/bằng chứng sang dạng công khai di động và bỏ nhận định all-clear cũ. Raw log vẫn là dữ liệu riêng; tóm tắt công khai không có chữ ký và kết quả hosted phải được kiểm tra trên chính commit xuất bản.

Các nhánh chứng minh rộng hơn vẫn mở: Tauri IPC/WebView2 thực, reload luồng heartbeat, barrier hủy/công bố, restart DPAPI và ma trận lỗi lưu, Go thực, giới hạn Unicode đầy đủ, shutdown tiến trình thù địch, địa chỉ dịch IPv6, lịch sử remote-object, API/mạng mới, nguồn gốc asset, SmartScreen/catalog/chữ ký và build release độc lập. Không thay lời khẳng định thiếu bằng chứng bằng kết quả của fixture hẹp hơn. Bản audit này là đầu vào cho đợt đánh giá tiếp theo.
