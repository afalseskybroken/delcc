# Đối chiếu đánh giá ngày 1 tháng 1 năm 2027 — đợt 4

*English: [ASSESSMENT-2027-01-01-W4.md](ASSESSMENT-2027-01-01-W4.md).*

Tiếp theo: [đợt 5](ASSESSMENT-2027-01-01-W5.vi.md) ghi lỗi fixture Linux
thực tế và sửa ba lỗi giao diện cũ còn lại. Kết quả local bên dưới không
chứng minh run hosted đã thất bại đó đạt.

Báo cáo mới xem commit `a75e60e315401480b04e8dba9b02414adbfd93c4`, nguồn
của v0.3.63a-alpha đã phát hành. Đợt này đối chiếu lỗi cụ thể, giới hạn thiết
kế và phần chưa kiểm chứng. Mã nguồn chuyển sang **0.3.64-alpha**, chưa có
binary phát hành cho phiên bản đó. Giữ nguyên asset Release và executable
maintainer đang dùng. [Biên bản release](RELEASE-2027-01-01.vi.md) ghi rõ nguồn
và bằng chứng của binary trước.

## Quyết định và sửa đổi

| Nhận định | Mức độ / công sức | Kết luận và thay đổi |
| --- | --- | --- |
| S1: kết quả logout bỏ qua ghi hồ sơ | Bảo mật thấp, độ tin cậy vừa / Vừa | Đúng. Lưu hồ sơ chụp JSON tại lúc gọi và trả kết quả bền vững. Auth chờ cả listener hồ sơ và xóa bản ghi auth. Logout cũ gộp hai kết quả; xóa hồ sơ/đổi khóa báo lỗi ghi thay vì thành công. Fixture module thật kiểm tra lỗi, restart và thứ tự snapshot. |
| Tiến độ cũ, quét catalogue không cần thiết | Chức năng vừa / Vừa | Đúng. Trang thường luôn đọc dữ liệu phân trang mới. Chỉ lựa chọn sắp xếp toàn cục mới quét; cache giữ tiến độ server, hết hạn sau một phút, bị xóa khi chuyển sang bài nộp hoặc nộp homework xong. Fence account/session/route bỏ kết quả muộn. Không suy ra giới hạn server hoặc đã đóng mọi báo cáo 429 cũ. |
| S2: advisory zbus | Dependency vừa / Nhỏ | Đúng ở graph Linux. zbus và zbus_macros từ 5.19.2 lên 5.19.3 tương thích. RUSTSEC-2026-0752 mô tả deadlock dịch vụ D-Bus, chưa chứng minh đường kích hoạt trong delcc; Windows không dùng dependency này. RustSec mới trở thành gate bắt buộc main/PR và trước evidence build; notice khác vẫn hiển thị. |
| S4: đường dẫn compiler/GDB tương đối | Thấp / Vừa | Đúng. Module dùng cwd đã chụp để tạo đường dẫn tuyệt đối trước chạy. Bỏ thành phần PATH rỗng, vẫn hỗ trợ thư mục tương đối được chỉ định rõ. Override lưu tuyệt đối; ứng viên GDB tuyệt đối trước consent/probe. Fixture chỉ tạo/kiểm file, không chạy file giả. |
| Cache compiler không nhận thay file | Chức năng thấp / Nhỏ | Đúng với thay thế thông thường cùng vị trí. Khóa thêm executable đã phân giải, kích thước và thời gian tạo/sửa. Fixture thay file làm mất hit, file không đổi giữ cùng khóa. Không phải kiểm chứng tính xác thực compiler; không theo dõi mọi header, thư viện hoặc metadata cố tình giữ nguyên. |
| S5: Actions dùng tag có thể đổi | Thấp / Nhỏ | Đúng. Checkout/setup còn lại dùng commit đầy đủ, giữ chú thích phiên bản và Dependabot. Test hạ tầng kiểm revision bất biến và RustSec bắt buộc. Signing vẫn runner/environment riêng; key không đến bước cài dependency ứng dụng hoặc build. |
| Expected rỗng không được chấm | Chức năng thấp / Nhỏ | Đúng ở native và hai bộ đếm. Công tắc Kiểm tra đã đủ biểu diễn: null là không chấm; chuỗi, kể cả rỗng, là so sánh. Case mới mặc định null. Import/export và khử trùng lặp giữ null/rỗng riêng. Vẫn bỏ khoảng trắng cuối dòng; cả ba locale giải thích khớp. |
| Toán inline/display lẫn nhau ở layout cũ | Thấp / Nhỏ | Đúng. Gom match theo vị trí nguồn, ưu tiên display nếu delimiter chồng lấn. Giữ loại trừ code/pre/kbd và fallback text node. Browser regression kiểm inline–display–inline, vùng code và text node gợi ý nhưng không có công thức thật. |
| Nộp public/homework mơ hồ | Rủi ro độ tin cậy vừa / Vừa | Đúng về xử lý bất định, chưa chứng minh server nhận trùng. Gửi một POST, kiểm ID dương, phân biệt phản hồi mơ hồ; không tự tạo endpoint tra biên nhận. Solver hướng đến lịch sử và cần xác nhận trước gửi mới trong cùng pane. Recovery contest vẫn riêng; không bảo đảm exactly-once qua reload. |
| Worker tùy chọn: descendant/batch | Lifecycle code tin cậy thấp / Vừa | Đúng. Timeout chờ dọn process group Unix hoặc taskkill tuyệt đối Windows; không chạy tiếp nếu không xác nhận dọn xong. Giới hạn số case, text/source và thời gian tổng; cleanup trong finally. Fixture hai process vô hại kiểm đường này. Windows còn giới hạn khi parent thoát trước. |
| Thiếu lệnh gate tổng hợp | Bảo trì / Nhỏ | Đúng. npm run check chạy tuần tự frontend, build, bảy browser suite và npm audit. check:native thêm RustSec/build/test/Clippy. Lỗi dừng các bước sau, giữ exit status. Ma trận platform/toolchain/feature và native smoke ignore cần chọn riêng vẫn là gate CI độc lập. |
| Tài liệu release dùng lời hiện hành đã cũ | Thông tin / Nhỏ | Đúng ở snapshot; commit tài liệu 5c58fb3 đã sửa và đẩy. Hai ngôn ngữ nêu đúng v0.3.63a-alpha, source và giới hạn. Candidate nội bộ cũ cùng machine version cần tải thủ công để có đúng byte release. CI nguồn không nâng executable cũ. |

## Bằng chứng và giới hạn

Tự kiểm cũng xét approval cũ: không dùng lại grant override/debugger tương đối
sau restart vì không biết cwd gốc. Lần dùng override sau cần xác nhận đường
dẫn tuyệt đối. Giữ approval tuyệt đối và refusal đã nhớ. Regression kiểm cả
registry flat cũ lẫn document mới. Editor case layout cũ cũng có công tắc kiểm
đầu ra rõ ràng, cho phép đưa case về trạng thái không chấm.

Regression mới kiểm lỗi ghi/restart, snapshot tuần tự, phản hồi public/homework
mơ hồ, null/rỗng, đường dẫn tuyệt đối, thay compiler, tiến độ mới, toán theo thứ
tự, xác nhận lịch sử, timeout descendant và cấu hình CI. Chúng nằm trong các
shared/infrastructure/browser/Rust suite hiện hành. Lệnh và exit status chính
xác được giữ cạnh audit riêng của workspace. Hosted CI phải khớp commit mới
đã đẩy; kết quả lịch sử không chứng minh sửa đổi sau đó.

RustSec snapshot `ed81e34d4f13e39c65491e87248f5ce52b3c8e2a` báo **0
vulnerability** sau bản vá zbus. Còn năm notice unmaintained (chrono,
proc-macro-error, zbus_names, zvariant, zvariant_derive) và glib 0.18.5
unsoundness. Không gọi đây là sáu cách khai thác delcc đã chứng minh.

CI riêng tài liệu release 53114243826 đạt tại 5c58fb3. Chữ ký updater,
provenance GitHub có ràng buộc và tải lại asset công khai thuộc binary nguồn
a75e60e, build 53014322994. Không tuyên bố có binary mới, build tái lập độc
lập, kiểm trọn vòng updater, parity judge trực tiếp hoặc an toàn toàn diện.

## Các nhánh còn lại

Kiểm local Windows dùng Node 24.14/Rust 1.100:19 lệnh frontend đạt, gồm
Markdown 33, session 29, shared 52 sau control biên nhận thành công cuối,
frontend 53, infrastructure 28, legacy 10, settings 7, graph 14. Cả bảy browser
suite offline đạt, có 19 regression workspace. Rust mặc định109 đạt, 16 test
opt-in không chạy trong lệnh đó; locked build và Clippy all-target đạt.
Producer16, PDB 8, GDB, File I/O Python/C++, môi trường restricted và shutdown
GDB/PDB idle/active đạt riêng; cả năm feature Windows độc lập đạt. Control
exit-status của lệnh tổng hợp đạt. Phiên bản tool local không chứng minh mức
toolchain tối thiểu hoặc kết quả Linux hosted.

- **[S3][thiết kế][vừa nếu chạy mã độc][công sức lớn] Cô lập thực thi.** Run
  vẫn đọc file và dùng mạng; compiler/debugger giữ quyền user. Giữ consent và
  thông báo hiện hành. Backend mạnh hơn cần chính sách file/mạng cho cả ba giai
  đoạn, negative test bằng dữ liệu giả/loopback trong VM riêng. Grant theo
  process là thiết kế đã công bố. Nút thu hồi tương lai phải phối hợp với job
  và prompt đang chạy.
- **[worker][platform][thấp][công sức vừa] Orphan Windows.** Test mới chứng
  minh dọn parent còn sống và child. Parent thoát trước có thể làm taskkill mất
  cây. Cần native suspended launcher và Job Object kill-on-close, hoặc backend
  sở hữu lifetime tương đương. Không gọi worker Node là sandbox hay suy từ test
  timeout sang detached child, crash hoặc hành vi mã độc bất kỳ.
- **[kiểm chứng][vừa][công sức vừa-lớn] Updater đóng gói và GUI.** Dùng hai
  bản portable riêng để kiểm opt-in, stage, thoát thường, helper thay file,
  restart, rollback và hiển thị lỗi. Dialog/close event thật cần desktop riêng
  hoặc VM; giữ nguyên bản maintainer đang dùng. Kiểm từng platform được công bố
  riêng. Browser/unit/chữ ký/provenance không tự đóng nhánh lifecycle này.
- **[dependency][bảo trì][vừa][công sức vừa-lớn] Stack Linux.** Theo route thật
  của năm notice và glib VariantStrIter. Phối hợp nâng GTK/WebKit/Tauri với mức
  Rust/platform hỗ trợ, rồi chạy locked build Linux, native fixture và
  single-instance. Vá zbus chỉ đóng advisory đã xác định; không suy ra glib
  không thể tới hoặc nâng toàn framework mà chưa chứng minh tương thích.
- **[bảo trì][vừa][công sức lớn theo bước] Controller/schema.** Tách ownership
  route/cache, chiến lược compiler và case I/O thành phần review được. Module
  đường dẫn là một bước nhỏ. Dùng unknown-to-typed ở ingress có cap, envelope
  giả theo dữ liệu thật, kiểm field sai/thiếu. Giữ query đã đối chiếu hợp đồng,
  session, ba layout và browser regression. Số dòng/test không đo coverage.
- **[vendor][nguồn gốc][bảo trì vừa][công sức vừa] AGE/font.** Patch AGE chưa
  tái tạo mọi thay đổi in-tree; cần recipe import/patch/build/scope đầy đủ, so
  byte với upstream đã pin. Metadata Liberation và notice vẫn chỉ thời kỳ khác
  nhau. Giữ ghi nhận, tìm bản có nguồn gốc rõ và notice khớp; không kết luận tuân
  thủ hoặc vi phạm pháp lý chỉ bằng metadata.
- **[quyền riêng tư][đã công bố][thông tin][công sức nhỏ-vừa] Browser/media.**
  Browser thuần lưu credential không mã hóa trong profile. Lỗi secure store
  native không cho phép fallback plaintext; dùng account giả/test để phát triển.
  Media thủ công là tùy chọn, mặc định tắt, nên ảnh tự tải có thể tiết lộ metadata
  request. Onboarding nhấn rõ điều này; lựa chọn lần đầu tương lai phải giữ setting.
- **[vận hành][thông tin][công sức tùy việc] Key/publisher.** Giữ environment
  ký riêng, key được bảo vệ và updater opt-in. Backup độc lập, đổi key, reviewer
  thứ hai tùy chọn và Authenticode là việc vận hành. Chữ ký publisher/build tái
  lập khác với updater signature/provenance. Đẩy source không thay asset
  v0.3.63a-alpha hoặc tự chuyển binary maintainer đang dùng.

Điểm đánh giá là chủ quan; số dòng/check mô tả a75e60e. Báo cáo phân biệt đúng
offline và hosted, không nhận đã kiểm GUI Windows, quyền judge trực tiếp, toàn
lịch sử secret hoặc chạy binary Release.
