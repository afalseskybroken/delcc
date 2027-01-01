# Phân xử audit ngày 1 tháng 1 năm 2027 — đợt 5

*English: [ASSESSMENT-2027-01-01-W5.md](ASSESSMENT-2027-01-01-W5.md).*

Tiếp theo: [đợt 6](ASSESSMENT-2027-01-01-W6.vi.md) ghi race cleanup do deletion
chồng nhau và hướng dẫn testcase cũ. CI đúng source `53137365221` đạt cả mười
job tại `d79cd79`; umbrella local cũng pass trong context thường của maintainer.
Receipt sau đóng checkpoint kiểm chứng dưới đây cho SHA đó, không đổi run fail cũ.

Bản follow-up độc lập xem `e7a55e9412d2d0cec51c03a0e1336d2867ae42af` so
với `a75e60e315401480b04e8dba9b02414adbfd93c4`. Chấp nhận bốn phát hiện cụ
thể theo phạm vi bên dưới. [Biên bản đợt 4](ASSESSMENT-2027-01-01-W4.vi.md)
giữ các sửa đổi trước và giới hạn của chúng. Source vẫn là **0.3.64-alpha**
chưa phát hành; [binary 0.3.63 đã phát hành](RELEASE-2027-01-01.vi.md) và
executable maintainer đang chạy là artifact riêng.

## Kết luận và sửa đổi

| ID | Phân xử | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| F1 | Đúng: xóa hồ sơ WIP chờ ghi có thể logout phiên Google mới đang chờ danh tính. Không chứng minh chiếm tài khoản từ xa hoặc thu hồi phiên thật trên server. | Bảo mật thấp, độ tin cậy vừa / P2 / Nhỏ |
| F2 | Đúng: ghi khóa hoàn tất muộn có thể chọn lại A trong khi B đang resume. | Bảo mật và chức năng thấp / P2 / Nhỏ |
| F3 | Đúng: cargo test Linux thất bại. Đã lấy được log bằng tài khoản chủ repo, xác nhận đúng năm lỗi mà audit chỉ suy luận từ source. | Vận hành vừa / P1 / Nhỏ và CI hosted |
| F4 | Đúng: import testcase cũ biến đáp án không có thành chuỗi rỗng được chấm; dedupe gộp null/rỗng. | Chức năng thấp–vừa / P2 / Nhỏ |
| S1 | Tự rà: hash/verify muộn có thể sửa record sống hoặc khôi phục hồ sơ đã xóa; cảnh báo xóa có thể ghi đè phiên đăng nhập mới. | Thấp / P2 / Nhỏ, sửa cùng F1/F2 |
| V1 | Umbrella độc lập dừng khi môi trường hạn chế không chạy được taskkill. Fail-closed là đúng; chưa chứng minh lỗi production. | Kiểm chứng / P2 / Nhỏ, chạy lại nguyên trạng |

**F1 — quyền sở hữu qua thao tác xóa** `[đã-sửa][P2][nhỏ]`. Chụp tài khoản,
lựa chọn, thế hệ đăng nhập, thao tác và view trước khi chờ lưu. Hoàn tất
việc xóa đã yêu cầu, nhưng continuation cũ không được logout credential mới.
Kết quả ghi của hồ sơ được nêu tên vẫn hiện qua phần tử trạng thái ban đầu.
Kiểm tra thêm sau khi logout kết thúc để cảnh báo lỗi ghi cũ không ghi đè
đăng nhập mới. Không thêm request đến judge.

**F2/S1 — khóa và continuation crypto** `[đã-sửa][P2][nhỏ]`. Hash/verify trên
bản sao hồ sơ; kiểm tra lại ownership và input trước khi ghi. Đổi lựa chọn
hoặc thao tác mới hủy quyền hoàn tất cũ, kể cả khi không seed token. Giữ
credential được refresh trong cùng phiên. Chọn hồ sơ có chủ đích trước lúc
chờ persistence; sau đó không được chọn lại hoặc vẽ phase nếu đã lỗi thời.
Config set/clear lock dùng cùng guard; không khôi phục hồ sơ đã xóa. Lỗi
ghi còn đúng chủ vẫn báo trạng thái chỉ trong bộ nhớ.

**F3 — fixture portable** `[đã-sửa-source][P1][nhỏ]`. Run `53120297725` trước
có chín job thành công; Linux cargo test ghi **93 pass, 5 fail, 11 ignore**.
Hai fixture persistence và hai fixture allowlist dùng đường dẫn Windows;
fixture thứ năm phụ thuộc lỗi tìm cmd.exe. Thay bằng đường dẫn tuyệt đối
native thuộc test và JSON serialization. Test từ chối chạy đi thẳng đến
allowlist bằng executable tuyệt đối, không launch nó. Giữ nguyên yêu cầu
đường dẫn tuyệt đối trong production.

**F4 — đáp án import** `[đã-sửa][P2][nhỏ]`. Không có đáp án, null hoặc kiểu
sai vẫn là null và không chấm; chuỗi rỗng tường minh vẫn được chấm. Dedupe
phân biệt hai trạng thái dù input giống nhau. Regression chạy importer thật,
append, lưu, import lại và chọn case cho Mock Submit; kiểm tra fallback
output/answer, ưu tiên output rỗng và các giới hạn trường/số case hiện có.

## Phạm vi kiểm chứng

Suite legacy đã nối CI hiện có **17 check**, chạy chung handler config,
selector, resume và Google identity handoff thật. DOM, OAuth, network, crypto
và storage được điều khiển; không phải kiểm chứng thu hồi phiên server thật
hay native secure store/UI. Có ghi thành công/thất bại bị trì hoãn, chọn
hồ sơ thay thế khóa/mở, hash muộn, xóa trong lúc hash, token refresh và
phản hồi muộn.

`npm run check` local đạt, gồm bảy suite Chrome headless tuần tự, infra28/28
và npm không có advisory. Native Windows locked đạt109 test (16 opt-in
không nằm trong lệnh mặc định), build và Clippy all-target đạt. Producer16,
PDB8, GDB, Python/C++ File I/O, môi trường hạn chế và fixture shutdown
idle/active đạt riêng. Bốn negative control trong bộ nhớ đều phát hiện lỗi
F1/F2/import/dedupe được cố ý đưa lại. Tám tài liệu đã kiểm97 link local.
Đây là Node24.14/Rust1.100 local, khác chứng minh Linux/minimum toolchain.

Kiểm kết quả CI đúng commit đã công bố trước bàn giao. Run cũ vẫn thất
bại; run mới không làm lịch sử thành xanh. Umbrella nguyên trạng, gồm dọn
parent/child của worker, phải đạt trong môi trường bình thường trước khi
ghi V1 đã kiểm. Unit test Linux và các bước producer/PDB/GDB/file-I/O/Clippy
từng bị bỏ qua phải thực sự chạy trước khi kết luận đóng kiểm chứng Linux.

## Nhận định khác và việc còn lại

Audit ghi nhận đúng durability, phân trang tươi, đường dẫn tuyệt đối, math,
action pin và RustSec trước đó. Danh sách tính năng có phạm vi source; điểm
số là nhận xét chủ quan. Phiên bản source, số test local, CI hosted và
binary đã phát hành có bằng chứng riêng. Đợt này không tái chứng nhận toàn
bộ phần không đổi.

- **[maintainability][P2][vừa][lớn] Controller/schema.** Tách ownership của
  route, persistence và chính sách request theo từng phần; thêm validation
  runtime ở biên API. Giữ hành vi và integration test giữa giao diện mặc
  định/cũ. Viết lại toàn controller sẽ che khuất sửa lỗi nhỏ của đợt này.
  Global sort catalogue/ranking vẫn tốn request theo lượng dữ liệu; cap và
  pacing không biến nó thành sort trên server hoặc chứng minh hết lỗi 429.
- **[dependencies][P2][bảo-trì-vừa][vừa–lớn] Stack Linux.** Giữ năm cảnh báo
  unmaintained và glib unsoundness. Theo dependency GTK/WebKit/Tauri và
  upstream tương thích, rồi chạy lại locked build, smoke, single-instance.
  Audit exit 0 không nghĩa không có notice. Chưa thấy exploit ứng dụng;
  không tắt cảnh báo hoặc nâng riêng framework thiếu căn cứ. Match phiên
  bản zbus có vulnerability trước đó đã được xử lý.
- **[submissions][P2][độ-tin-cậy-vừa][vừa] Kết quả không chắc chắn.** Cảnh
  báo/ack public và homework chỉ sống trong pane hiện tại. Thêm integration
  từ response sang lịch sử/remount; chỉ cân nhắc lưu trạng thái theo account/
  problem khi có chính sách xóa rõ. Giữ kiểm tra lịch sử thủ công và POST
  đầu duy nhất. Không tạo receipt API, replay tự động hoặc hứa exactly-once
  qua reload; durable intent contest có contract riêng.
- **[verification][P2][vừa][vừa–lớn] Updater/GUI đóng gói.** Dùng bản portable
  cách ly kiểm opt-in, stage, exit, helper thay thế, restart, rollback và lỗi
  hiển thị. Chạy native consent/close thật trên desktop/VM riêng, giữ preview
  đang dùng. Fixture source, chữ ký và provenance chỉ chứng minh phần hẹp;
  không đóng lifecycle ứng dụng cài sẵn hoặc mở rộng sang OS chưa chạy.
- **[execution][P2-có-điều-kiện][vừa][lớn] Cách ly/grant.** Nếu cần chứa mã
  độc, định nghĩa read/network cho compile, Run và debug cùng nhau; kiểm
  negative fixture tổng hợp trong môi trường cách ly. Windows Run hiện hạn
  chế ghi, vẫn đọc/network; compiler/debugger dùng quyền user. Giữ công bố
  consent/grant theo process. Revoke phải phối hợp job và prompt đang chờ,
  không chỉ đổi setting.
- **[worker][P2-có-điều-kiện][thấp][vừa] Orphan Windows.** Đã kiểm cleanup
  parent còn sống; descendant của parent đã thoát vẫn ngoài bảo đảm Node.
  Cần native suspended launch và Job Object kill-on-close hoặc backend tương
  đương để sở hữu lifetime. Giữ cleanup error fail-closed và dừng batch.
  Worker phục vụ lifecycle mã tin cậy; taskkill test pass không biến nó
  thành môi trường chứa mã độc.
- **[provenance][P2][bảo-trì-vừa][vừa] AGE/font.** Hoàn thiện công thức
  patch/regenerate AGE tái lập và đối chiếu provenance/notice Liberation với
  file phân phối thật. Đặt upstream, input patch, license, lệnh kiểm cùng
  chỗ để nâng cấp có thể review. Đây là gap bảo trì đã nhận; đợt này không
  đổi asset vendor hoặc giải quyết lịch sử của chúng bằng test frontend hay
  khẳng định trong tài liệu.
- **[release-operations][P2][vừa][tùy-việc] Khóa/publisher.** Giữ backup khóa
  được bảo vệ độc lập và quy trình rotation/recovery. Authenticode và build
  độc lập khác chữ ký updater/provenance hosted. Kiểm byte/source cho mỗi
  release sau; không thay lặng lẽ bản đã phát hành. Sửa source này không đổi
  asset release, khóa riêng, login toàn cục hoặc executable đang chạy.

Không thêm endpoint API, dependency, đích network, branding, parity header
hoặc thay license trong đợt phân xử này.
