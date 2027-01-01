# Đối chiếu đánh giá ngày 1 tháng 1 năm 2027 — đợt 6

*English: [ASSESSMENT-2027-01-01-W6.md](ASSESSMENT-2027-01-01-W6.md).*

Đánh giá độc lập kiểm `d79cd79e84d568a658a1a9cdcd0a0b47cb2b5f7d`, xác nhận
bốn sửa đổi [đợt 5](ASSESSMENT-2027-01-01-W5.vi.md) trong các tình huống đã
ghi và tìm thêm race xóa thông tin đăng nhập ở giao diện WIP tùy chọn. Bản này
đối chiếu race đó cùng các claim về tài liệu, dữ liệu cũ và thiếu regression.
Source vẫn **0.3.64-alpha, chưa phát hành**; [binary đã phát hành](RELEASE-2027-01-01.vi.md)
và executable maintainer đang dùng là các artifact riêng.

## Phát hiện và xử lý

| ID | Phân xử | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| SEC-R3 | Xác nhận: xóa A đang đăng nhập rồi xóa B khi ghi hồ sơ A còn chờ có thể bỏ logout A, giữ bản ghi auth riêng. Chỉ đường WIP tùy chọn; không phải TMATH mặc định. | Bảo mật thấp / độ tin cậy lifecycle trung bình / P2 / Nhỏ |
| S1 | Tự review handler trước đó: kiểm mật khẩu khóa thất bại có thể tăng login generation và xóa owner dù auth session chưa đổi, làm bỏ cùng cleanup cần thiết. | Bảo mật thấp / độ tin cậy trung bình / P2 / Nhỏ |
| S2 | Tự review: ghi hồ sơ thất bại muộn có thể báo vào node status đã bị render logout gỡ khỏi DOM. | Độ tin cậy thấp–trung bình / P2 / Nhỏ |
| S3 | Tự review: đăng nhập mạng thay thế đang chờ hoặc thất bại tăng auth intent nhưng chưa thay token cũ, khiến cleanup khi xóa mất liên kết với owner của token đó. | Bảo mật thấp / độ tin cậy trung bình / P2 / Nhỏ |
| T1 | Xác nhận thiếu test: tên test crypto config nói có selection nhưng chỉ chạy deletion. Chưa chứng minh lỗi handler riêng. | Kiểm chứng thấp / P2 / Nhỏ |
| D1 | Xác nhận: giải thích quét catalogue/progress lần đầu trong SECURITY đã cũ. | Tài liệu thấp / P2 / Nhỏ |
| M1 | Xác nhận dữ liệu cũ mơ hồ: không phân biệt đáng tin chuỗi rỗng có chủ ý với đáp án vắng mặt. Sửa importer mới vẫn đúng. | Chức năng trung bình / P2 / Nhỏ–Vừa |
| V1 | Worker-cleanup fail trong context hạn chế của reviewer; chạy lại infrastructure không đổi trong context thường đã pass. Umbrella gốc vẫn fail. | Giới hạn kiểm chứng, chưa chứng minh lỗi sản phẩm |

**SEC-R3/S1** `[đã-sửa][P2][nhỏ]`. Tách quyền cleanup auth session đã chụp khỏi
quyền repaint UI. Thao tác hồ sơ khác hoặc đổi selection không hủy logout của
session chưa đổi thuộc tài khoản đang bị xóa. Phiên bản auth đã chụp cho phép
refresh trong cùng session; cùng đối tượng token cũng cho phép cleanup sau khi
intent đăng nhập thay thế đang chờ hoặc thất bại tăng version. Token mới đã cài,
kể cả session mới cùng tài khoản, được bảo vệ. Kiểm khóa cục bộ giữ owner auth
cũ. Giữ selection hồ sơ khác và báo trung thực nếu xóa bền vững thất bại. Không
thêm endpoint hay quyền hạn.

**S2** `[đã-sửa][P2][nhỏ]`. Theo dõi promise ghi snapshot hồ sơ legacy đầy đủ mới
nhất. Logout chờ các ghi được xếp hàng trong lúc chờ, kiểm lại quyền auth sau
mỗi lần await, rồi mới thay DOM cũ. Durability của snapshot cuối quyết định cảnh
báo logout hiện tại. Snapshot đầy đủ mới thành công bao gồm thay đổi trước; save
cuối fail vẫn là lỗi. Deletion không đưa lại cảnh báo lỗi cũ sau khi logout đã
xác định kết quả cuối. Regression giữ riêng ghi thứ hai, thay node status khi
render và kiểm cảnh báo trên DOM hiện tại. Không thêm disk write hay chuyển lỗi
qua session.

**S3** `[đã-sửa][P2][nhỏ]`. Giữ owner auth trước khi request mật khẩu thay thế
còn chờ. Listener token mới chỉ tách owner đó khi credential thay thế thực sự
được cài; resume hồ sơ gắn owner sau khi seed. Nếu request bị từ chối vẫn giữ
cùng token và hồ sơ owner đã bị xóa, xóa session đó dù UI khởi tạo đã cũ.
Deletion có thể vô hiệu lần đăng nhập thay thế chưa xong; session thay thế đã
cài vẫn được giữ. Test hành vi gồm thời điểm reject, nhiều lần thử thất bại
chồng lấn, refresh rotation và handoff đăng nhập thành công.

Liên kết session dùng authenticated profile ID, không chỉ giá trị selector.
Session baseplate chưa gắn hồ sơ không thể được nhận diện đáng tin từ selection
cũ; xóa bản ghi được chọn không logout tài khoản chưa gắn hoặc tài khoản khác.
Vẫn có Logout rõ ràng. Khóa UI không mã hóa auth session đang chạy.

**T1** `[đã-sửa-test][P2][nhỏ]`. Cả set-lock và clear-lock config kiểm xóa target,
đổi selection config, đổi profile và chỉ đổi input trong lúc hash/verify chờ.
Kết quả cũ không được đổi hồ sơ sống, xóa input mới hoặc lưu state cũ. Giữ test
Google handoff, logout chậm, chọn hồ sơ khi khóa và refresh rotation. Test hành vi
chạy handler production với dependency ngoài được kiểm soát.

**D1** `[đã-sửa-docs][P2][nhỏ]`. Hai bản SECURITY phân biệt phân trang/progress
server thông thường với global sort được chọn hoặc đã lưu gây quét catalogue.
Ghi đúng page cap, retry có giới hạn, pacing thích ứng và cache trong RAM; không
hứa chặn mọi 429. Bổ sung testcase pool dùng chung theo mã bài qua layout/account.
Đây là sửa tài liệu, không đổi networking.

**M1** `[chính-sách-đã-ghi][P2][nhỏ-vừa]`. Giữ chuỗi cũ và no-output check có chủ ý.
[Hướng dẫn nâng cấp](TESTCASE-EXPECTATIONS.vi.md) chỉ backup/export, review Check
từng case, phục hồi khi save fail và reimport nối thêm bằng control đang có.
Fixture schema chung kiểm load không đổi, review rõ ràng, save/reload, portable
roundtrip và null/rỗng cùng input tồn tại riêng. Không có tự migration, suy đoán
nguồn gốc, prompt review hay marker xác nhận bền vững.

## Phạm vi kiểm chứng

Regression deletion mới chạy module auth, profiles, vault, handler và token
listener production; API, secure store, DOM và timer được kiểm soát. Module
instance mới kiểm restore từ store trong RAM, không chứng minh DPAPI restart
hay server revocation thật. Fixture dữ liệu cũ chạy schema/persistence chung,
không suy ra ý định ban đầu của người dùng.

Một lần `npm run check` local đầy đủ ban đầu đã pass với 26 legacy check và 53
shared check trước sửa S3 cuối. Suite legacy cuối đã chốt hiện pass **32 check**
bằng dependency mới của worktree, không cần fallback phân giải module. Cả
**chín negative control trong RAM** fail đúng assertion dự kiến: two-delete cũ,
bỏ bảo vệ session, bỏ chờ snapshot cuối, phát lại cảnh báo cũ, chỉ kiểm version,
xóa owner quá sớm, bỏ cleanup khi login bị từ chối, bỏ tách owner khi có token
mới và sai thứ tự gắn owner khi resume. Hash source không đổi qua các lần
control; biến thể chỉ được tiêm vào bản sao bằng chứng.

Lần **`npm run check` đầy đủ cuối đã pass**, exit 0 trong 470,7 giây, trên
source đã chốt với 32 legacy check và 53 shared check. Runtime, TypeScript, lint,
formatting trong phạm vi cấu hình, đồng bộ i18n/phiên bản, các regression còn
lại, Vite production build, cả bảy suite browser offline chạy tuần tự và các
cổng advisory đều pass. Kiểm closure rà 106 tệp build và 237 tham chiếu asset;
hai npm audit production và toàn dependency không có finding. Chín negative
control ở trên được kiểm riêng và đều fail đúng dự kiến.

CI hosted đang chờ tại thời điểm publication và được ghi riêng. Source native
không đổi và đợt này chưa chạy lại toàn bộ Cargo local; workflow hosted tiếp
theo sẽ chạy matrix platform/feature đầy đủ. Kết quả native cũ chỉ thuộc run
đã hoàn thành tương ứng.

Kết quả local và hosted đúng source được ghi riêng sau khi chạy. Reviewer đã
quan sát cả mười hosted job thành công ở SHA trước; continuation riêng thành
công không đổi receipt umbrella fail trong context hạn chế. Log Linux có xác
thực owner và số test native cũ vẫn thuộc run đã ghi, không phải test mới ở đây.

## Claim kế thừa và việc còn mở

Inventory kiến trúc/tính năng và điểm chủ quan không phải benchmark, coverage
hay chứng nhận toàn diện mới. F1–F4 vẫn đóng cho tình huống đã tái hiện. Phân
biệt source/release, sáu dependency notice Linux, quyền thực thi và giới hạn
worker vẫn có phạm vi đúng ở [đợt 5](ASSESSMENT-2027-01-01-W5.vi.md).

- **[dependency][P2][bảo trì trung bình][công sức vừa-lớn]** Theo đường nâng cấp
  GTK/WebKit/Tauri được hỗ trợ cho năm notice unmaintained và glib unsoundness.
  Receipt RustSec mới của reviewer không có vulnerability-list entry nhưng còn
  sáu notice. Không ẩn chúng hoặc suy ra exploit ứng dụng. Thay framework cần
  công việc tương thích/platform riêng; không đổi dependency trong sửa lỗi này.
- **[bảo trì][P2][trung bình][lớn]** Tách dần controller hồ sơ, route, request
  policy và validate API envelope lúc chạy. Giữ behavior giữa layout hiện tại
  và legacy. Kích thước file chỉ ra chi phí bảo trì, không đo complexity hoặc
  chứng minh exploit. Rewrite lớn sẽ che sửa lifecycle có phạm vi này.
- **[kiểm chứng][P2][trung bình][vừa-lớn]** Updater đóng gói, consent native và
  close/restart/rollback còn cần test bản cài độc lập. Source test, CI và
  provenance build có ký chứng minh các thuộc tính khác nhau. Không đổi updater
  opt-in; đợt này không phát hành binary hoặc khẳng định đã test GUI lifecycle.
- **[nguồn gốc][P2][trung bình][vừa]** Hoàn tất tái tạo AGE và đối chiếu nguồn
  Liberation font; tách backup/rotation key, Authenticode và rebuild độc lập. Giữ
  notice asset và signing material. Sửa source không chứng minh hồi tố nguồn gốc
  asset hoặc xác thực publisher.
- **[request][P3][thấp-vừa][vừa]** Catalogue/global ranking còn tăng request theo
  lượng dữ liệu. Tiếp tục trì hoãn scan và ưu tiên server support có tài liệu.
  Không giả định endpoint mới, không kiểm live 429 hoặc server parity official.
  Uncertainty public/homework qua remount và worker con có parent đã thoát vẫn
  là các việc mở từ trước.
