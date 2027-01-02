# Phân xử audit sau phát hành — ngày 2 tháng 1 năm 2027

*English: [ASSESSMENT-2027-01-02-W2.md](ASSESSMENT-2027-01-02-W2.md).*

Audit độc lập mới đánh giá main
`5177c8ffa07adf3b5320db9159ef17faca5658e3`, tám tệp tài liệu thay đổi từ
`0cb96b32ef114187a71d04e77da36d5307744c16` và
[bản phát hành v0.3.64a-alpha](RELEASE-2027-01-02.vi.md). Kết luận chấp nhận
đợt phát hành đó có cơ sở. Đợt này sửa lỗi UI phục hồi contest mức Low còn
lại và cải thiện kiểm chứng cục bộ. Không xác lập lỗ hổng Critical/High mới.
Biên nhận phát hành trước giữ nguyên phạm vi đúng source và artifact.

Nguồn hiện tăng thành **0.3.65-alpha, chưa phát hành** theo quy tắc sửa sau
phát hành. Đợt này không thay executable đã công bố, tag release, phông,
nội dung notice, phiên bản dependency, đích mạng hay giấy phép. Chính sách
EOL checkout notice thay đổi như mô tả bên dưới.

## Quyết định hiện tại

| Mục | Quyết định | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| AWAIT-PENDING-1 | Xác nhận; sửa điều kiện vòng đời UI khi đọc pending và các nhánh phục hồi lân cận. | Low độ tin cậy UI / P3 / Nhỏ |
| LOCAL-CLEANUP-1 | Tái hiện nguyên nhân do ngữ cảnh host; bộ gốc không sửa đạt trong tiến trình con Windows thông thường được phê duyệt. | Medium độ tin cậy kiểm chứng / P2 / Nhỏ |
| AWAIT-STATUS-1 | Giữ xác nhận bản sửa trạng thái theo phiên trước. | Low độ tin cậy UI / P3 / đã đóng trong phạm vi trước |
| CHECK-1, PERSIST-1, PERSIST-2, SEC-R3 | Giữ kết luận source/test có kiểm soát trước; tích hợp bản cài cần chứng minh riêng. | Phát hiện trước có phạm vi / chưa chứng minh lỗi mới |
| DOC-R1, DOC-R2 | Giữ bản sửa biên nhận công bố và mô tả nguồn notice. | Low độ chính xác tài liệu / đã đóng trước |
| ASSET-JETBRAINS | Đóng một phần: xác nhận nguồn sao chép trực tiếp và OFL đầy đủ bên cạnh; lịch sử trước đó chưa rõ. | Medium nguồn gốc / P2 / Vừa |
| ASSET-LIBERATION | Xác nhận byte Excalidraw/npm trực tiếp; điều khoản lịch sử và phép chuyển đổi chưa rõ. | Medium nguồn gốc / P2 / Vừa |
| AGE-REGEN | Patch chọn lọc vẫn chưa đủ tái tạo toàn bộ. | Low khả năng truy vết / P2 / Vừa |
| FONT-DRIFT-1 | Thêm kiểm tra byte source/build và việc đóng gói notice trong phạm vi danh mục. | Low độ tin cậy kiểm chứng / P3 / Nhỏ |
| FONT-EOL-1 | Peer review tìm và sửa lệch byte notice giữa nền tảng trước khi công bố. | Medium tính tương thích build / P2 / Nhỏ |
| DOC-VERIFY-1 | Thêm ví dụ kiểm tra đúng bản tải 0.3.64 bằng cả hai ngôn ngữ. | Low hỗ trợ người đóng góp / P3 / Nhỏ |
| EXECUTION-SCOPE | Giữ công bố giới hạn quyền thực thi; không khẳng định containment mới. | Thông tin / P2 có điều kiện / Lớn |
| Uncertainty bản cài, luồng route đầy đủ, updater đóng gói | Vẫn là kiểm chứng còn thiếu, chưa phải lỗi nguồn mới đã chứng minh. | P2 / Vừa–Lớn |

## Bản sửa và quyết định kiểm chứng

**AWAIT-PENDING-1** [đã-sửa] [mức:Low-độ-tin-cậy-UI] [P3]
[công-sức:Nhỏ]. Lần đọc kho contest bị từ chối muộn có thể ghi lỗi vào pane
cũ vẫn gắn DOM sau khi đổi tài khoản/phiên. Điều kiện vòng đời chung cho
phục hồi contest nay yêu cầu đúng phiên đã chụp, view chưa dispose và pane
còn kết nối. Điều kiện đó áp dụng cho đọc, hiển thị thành công/lỗi, thao tác
phục hồi và cập nhật control cuối. Acknowledgement bền vững vẫn theo chủ sở
hữu attempt đã chụp dù UI hết hiệu lực. Regression phải giữ lỗi phiên hiện
hành hiển thị, giữ bản ghi phục hồi và không nộp bài ngoài ý định.

**LOCAL-CLEANUP-1** [đã-giải-quyết-trong-ngữ-cảnh-hỗ-trợ]
[mức:Medium-kiểm-chứng] [P2] [công-sức:Nhỏ]. Bộ hạ tầng gốc không sửa tái
hiện lỗi 27/28 trong shell hạn chế: `taskkill` của Windows báo lỗi credential
và worker trả `cleanup-error` đúng thiết kế. Trong tiến trình con Windows
thông thường được phê duyệt, cùng bộ đạt 28/28, gồm assertion không còn tiến
trình con. Chẩn đoán cây tiến trình riêng xác nhận dừng thành công và không
còn hậu duệ do test tạo. Giữ fail-closed; dùng ngữ cảnh thông thường được
phê duyệt khi môi trường hạn chế từ chối cleanup.

**FONT-DRIFT-1** [đã-thực-hiện] [mức:Low-kiểm-chứng] [P3]
[công-sức:Nhỏ]. [Gate bằng chứng phông](../scripts/check-font-provenance.mjs)
chỉ đọc, đối chiếu kích thước và SHA-256 của mười mục trong
[font-provenance.json](font-provenance.json), yêu cầu notice bên cạnh từng
phông đã ghi và so phiên bản, URL đã resolve cùng SRI Excalidraw với lock.
`--dist` kiểm tra thêm byte được đóng gói. Check local, CI thường và build
evidence đều chạy gate. Phạm vi là các mục đã chọn; gate không tải archive,
không xác lập tác giả hay điều khoản lịch sử, không bao phủ mọi phông và
không chứng minh khả năng tái tạo.

**FONT-EOL-1** [đã-sửa] [mức:Medium-tương-thích-build] [P2]
[công-sức:Nhỏ]. Hash của năm notice Excalidraw ghi byte CRLF sẵn có trên
Windows, còn Git lưu LF chuẩn hóa. Ghim `text eol=crlf` cho đúng đường dẫn
notice để checkout sạch giữ byte được đóng gói đã ghi trên mọi host. Nội
dung notice, blob chuẩn hóa và danh mục giữ nguyên. Byte notice của build
sau theo chính sách mới; release đã công bố và chính sách attributes của
nó giữ nguyên. Regression checkout
thật kiểm tra cả hai cấu hình autocrlf, bản source/đóng gói và negative
control bỏ riêng quy tắc. Kiểm chứng release sau phải so bằng chứng source
với checkout đúng source có áp dụng attributes, thay vì coi mọi blob Git
thô đều bằng byte checkout.

**DOC-VERIFY-1** [đã-sửa] [mức:Low-tài-liệu] [P3] [công-sức:Nhỏ].
Cặp [hướng dẫn kiểm chứng](RELEASE-VERIFICATION.vi.md) nay nêu trực tiếp tên
asset 0.3.64 đã công bố và SHA source/signer. Dùng nguồn ứng dụng đã phát
hành `0cb96b3`, thay vì HEAD tài liệu về sau, khi ràng buộc provenance. Giữ
phân biệt chữ ký updater, attestation GitHub và Authenticode. Biên nhận
0.3.63 cũ vẫn là bằng chứng lịch sử; ví dụ mới không thay asset công khai
hay trust root. [Mục lục audit](AUDITS.vi.md) dẫn tới quyết định hiện tại.

Mã và regression CI: [solver](../src/tmath/solve.ts),
[frontend](../scripts/test-audit-frontend.mjs),
[hạ tầng](../scripts/test-audit-infra.mjs),
[runner local](../scripts/check.mjs),
[CI](../.github/workflows/ci.yml) và
[workflow evidence](../.github/workflows/build-evidence.yml).

## Nhánh bảo trì và chứng minh còn mở

**ASSET-JETBRAINS** [đóng-một-phần] [mức:Medium-nguồn-gốc]
[P2] [công-sức:Vừa]. Kiểm tra local mới giữ ba byte-match phông từ AGE đã
ghim và OFL đầy đủ 4.399 byte bên cạnh. Lịch sử tác giả/chuyển đổi trước đó,
gồm nguồn chính xác SemiBold, vẫn chưa rõ. Giữ byte/notice khi truy phân phối
gốc đã ghim và từng phép chuyển đổi, hoặc chuẩn bị phông thay có nguồn rõ
để đánh giá riêng. Trước khi thay, kiểm tra metric, glyph tiếng Việt, vị trí
caret, xuất đồ thị và tải ngoại tuyến. Gate toàn vẹn đạt không bổ sung được
bằng chứng lịch sử còn thiếu.

**ASSET-LIBERATION** [mở] [mức:Medium-nguồn-gốc] [P2]
[công-sức:Vừa]. Có bằng chứng byte trực tiếp trùng Excalidraw/npm đã giữ.
Metadata nhúng Version 1.05/Ascender-2007 vẫn khác lịch sử notice về sau bên
cạnh. Xác định đúng đầu vào lịch sử, điều khoản áp dụng và chuyển đổi, hoặc
đánh giá phông thay có nguồn rõ. Giữ nguyên byte và nêu rõ bất định; không
suy vi phạm pháp lý hay chọn điều khoản chỉ từ tên họ phông. Nếu thay, kiểm
tra sửa cảnh, mở lại, bố trí chữ, xuất và sử dụng ngoại tuyến.

**AGE-REGEN** [mở] [mức:Low-truy-vết] [P2] [công-sức:Vừa].
Cả 38 tệp vendor và patch chọn lọc giữ byte theo danh mục trước. Patch đó
chưa bao quát mọi thay đổi đang duy trì về parser, bounds, hủy, viewport/
export và vòng đời. Cần chuỗi patch đã ghim đầy đủ hoặc công thức tái tạo
xác định, gồm input source/CSS và tham số công cụ, rồi so mọi output. Chạy
gate graph, tools, browser và asset closure. Byte ổn định và danh mục không
chứng minh tái tạo được hay hành vi upstream không đổi.

**RUNTIME-PROOF** [mở-kiểm-chứng] [P2] [công-sức:Vừa–Lớn].
Thử IPC warning native của bản cài, restart, đổi backend/feature và đầy đủ
luồng solver → history lỗi → acknowledgement → mount lại solver trong bản
cài cô lập. Thử riêng updater opt-in, staging, thoát bình thường, helper
hoàn thành, phiên bản sau restart và rollback/báo lỗi. Giữ ứng dụng
maintainer đang dùng. Yêu cầu warning bền vững khi lỗi, không thao tác sai
chủ và không tự phát lại source. Test thành phần cùng biên nhận chữ ký/
provenance đúng release giữ phạm vi hẹp hơn; chúng chưa hoàn tất các luồng này.

**CONDITIONAL-DESIGN** [theo-dõi-đã-công-bố] [P2] [công-sức:tùy-hạng-mục].
Controller phục hồi nhỏ hơn có thể giảm lặp quyết định sở hữu, nhưng
refactor phải giữ nghĩa vụ lưu trữ độc lập với dispose view. Containment
thực thi mạnh hơn, bảo đảm đa tiến trình/mất điện, khôi phục khóa ký,
Authenticode và tái build độc lập cần hợp đồng cùng bằng chứng riêng. Run
vẫn cho đọc tệp/mạng; compiler/debugger giữ quyền người dùng như
[SECURITY.vi.md](SECURITY.vi.md) công bố. Audit này, chữ ký updater hay build
đạt không tạo lời hứa mạnh hơn.

## Mốc kiểm chứng

Tái hiện cleanup gốc mới: shell hạn chế exit 1 / 27 trên 28; ngữ cảnh thông
thường được phê duyệt exit 0 / 28 trên 28. Kiểm tra nguồn gốc: mười mục danh
mục, 40 mục bằng chứng giữ lại, 36 đối chiếu font-member npm dev/prod và
67 đường dẫn asset/vendor/manifest khớp bằng chứng đã chụp. Lock chỉ tăng
phiên bản package/crate gốc. Không khẳng định đã thực hiện lại phép chuyển
đổi upstream hay kết luận pháp lý. Kết quả cuối của bản sửa/gate sẽ được ghi
sau khi hoàn tất toàn bộ bộ kiểm tra chịu ảnh hưởng.

Toàn bộ `npm run check` local hoàn tất thành công trong 533,81 giây:
57 frontend, 70 shared, 29 hạ tầng, 32 legacy, bảy settings và 14 graph;
gate type/lint/format/i18n/version/session/markup, build production và
closure (106 tệp / 237 tham chiếu), kiểm tra phông source/dist, cả bảy bộ
browser offline tuần tự và hai scan advisory npm (không có vulnerability).
Lần chạy này chỉ trước thuộc tính EOL notice phạm vi hẹp và regression
checkout mới. Kiểm tra bổ sung cuối đạt cả 30 test hạ tầng, gồm positive/
negative control checkout sạch, toàn vẹn source/dist, version, format và
whitespace. Không khẳng định chạy lại toàn bộ Cargo local khi nguồn ứng
dụng native không đổi; ma trận hosted đúng commit tiếp theo là bằng chứng riêng.
