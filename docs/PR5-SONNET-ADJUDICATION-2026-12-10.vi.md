# Phân xử review PR #5 của Claude Sonnet 5.5 — 2026-12-10

Đối tượng: `delcc-PR5-verification-2026-12-09.md` lưu cục bộ, head PR #5
`b142282dc2d56b0edbe825b36b56a9d9f3b98c8d` và `notes.zip` được cung cấp.
Đích tích hợp hiện tại: `main` tại `0d1c27325489be4e62fd51b901704e8d8e2b84cf`.
Đây là phân xử và rà source; tại mốc mở đầu chưa có check hosted/release mới.
Receipt cuối bên dưới ghi các check hoàn tất sau đó.

## Kết luận từng claim

**Quan sát Linux pp1–pp8 — quy cho reviewer, chưa chạy lại độc lập.** ZIP có
source probe và bảng tổng hợp A/B nhưng không có log từng lượt. Số mẫu nhỏ và
giới hạn pipe chỉ kiểm tra trên Linux được nêu đúng. Giả nonce pp2 có thể xảy ra
vì debuggee cùng process Python và đọc được wrapper. Ảnh hưởng nằm trong phiên
debug của chính nó, không vượt ranh giới quyền OS, và đã công bố trong
`SECURITY.md`. Pack được giữ tại `tools/audit-fixtures/sonnet-pr5-2026-12-09/`;
README ghi nguồn gốc và nói rõ đây không phải regression suite có assertion.

**Kẹt do control line dở — đã xác nhận sửa.** Ghi chưa có newline có thể dính
vào marker PDB kế tiếp. Producer nay ghi separator đầu cùng toàn frame trong một
lần write; reader bỏ phần line dở. Smoke `production_pdb_partial_control_prefix_smoke`
kiểm tra trường hợp này và filter PDB production CI hiện có chọn smoke trên
Windows/Linux. Số Linux trong probe cũ vẫn là của reviewer; receipt cũ chỉ áp
dụng với revision được ghi trong receipt.

**Monaco trôi font — xác nhận code và fixture; video dùng lâu chưa chạy lại độc
lập ở đây.** Editor đo lại sau khi font tải, đồng thời chặn callback sau dispose.
`scripts/test-tmath-editor.mjs` kiểm tra font tải trễ, hình học caret, gõ, undo
và quyền sở hữu; CI browser trước đó đạt ở head được ghi nhận. Fixture không
chứng minh mọi tổ hợp timing/font trong video ban đầu đã được giải quyết.

**Câu hỏi privilege khi chạy elevated — rủi ro source đã xác nhận, chưa tái hiện
exploit.** Ở head được review, privilege khác traversal bị disable nhưng còn
trong token; không thấy chặn caller elevated. Reviewer nêu đúng đây là câu hỏi,
không phải exploit đã chứng minh. Bản tích hợp này dùng `SE_PRIVILEGE_REMOVED`
cho mọi privilege đang giữ, trừ `SeChangeNotifyPrivilege` nếu vốn đã bật. Test
token Windows xác minh privilege khác bị xóa và bật lại trả
`ERROR_NOT_ALL_ASSIGNED`. Source đã đóng đường khôi phục privilege này; unit test
Windows local hiện đã đạt, nhưng chưa có kiểm tra khi chạy tương tác bằng token
elevated thực sự. Hosted sau đó đã đạt, như receipt cuối bên dưới. Điều chỉnh group Administrators sang deny-only vẫn là
best-effort và được công bố riêng trong `SECURITY.vi.md`.

**Giữ probe pack P3 — đã xử lý.** Hai file được giữ trong repo kèm ghi chú nguồn
gốc. Chúng là audit fixture, không phải CI gate thường lệ; production PDB smokes
vẫn là các check CI có assertion.

**Đếm đường dẫn trong hướng dẫn — lỗi đếm của audit, không phải path hỏng đã ship.**
Review nói thiếu năm path nhưng liệt kê bốn. Bốn path (`tools/unwrap-bundle.mjs`,
`scripts/test-unwrap-bundle.mjs`, `docs/api-docs.md`, `tools/carve-account.txt`)
cố ý là file maintainer-local hoặc bị ignore. Báo cáo không nêu path thứ năm;
con số đúng theo danh sách hiện tại là bốn, trừ khi reviewer bổ sung path còn thiếu.

**Khuyến nghị sẵn sàng merge — đã cũ theo state hiện tại.** Khi review thực hiện,
PR #5 dựa trên `d3e0af9`. Ngày 10 tháng 12, GitHub báo PR vẫn OPEN và CONFLICTING
với base cũ sau khi `main` tiến lên. Run chín job và check local của reviewer chỉ
áp dụng revision đã ghi. Bản tích hợp mang source đã review sang main hiện tại và
cần check mới. Chưa kết luận sẵn sàng merge cho tới khi các check đó đạt.

## Rà source mới

Đã rà runner token, framing/reader PDB, font refresh Monaco và test Windows/Linux
liên quan. Không thấy defect mới nào được xác nhận trong các vùng đó. Còn hai
giới hạn chứng cứ: chưa replay video Monaco thời lượng dài theo cùng điều kiện;
chưa có runtime test bằng token elevated tương tác thật.

Hardening privilege sau release cần machine version `0.3.62-alpha` và tên/tag
release `v0.3.62a-alpha` theo luật version bảy file của repo. Mốc local bên dưới
ghi check đã hoàn tất; CI hosted đúng commit, kiểm chứng artifact/source hosted
và publication là các gate riêng.

## Sổ finding có tag và mốc kiểm tra local — ngày 11 tháng 12

| Claim | Severity | State tại mốc này | Effort | Fix vector |
| --- | --- | --- | --- | --- |
| SNT-01: privilege bị tắt có thể bật lại | P2, rủi ro source; chưa tái hiện exploit | Đã sửa, xác minh Windows local | Medium | Xóa privilege trừ traversal vốn bật; kiểm toàn bộ danh sách và việc bật lại privilege bị xóa |
| SNT-02: chưa giữ probe pack | P3 | Đã giữ nguyên source/summary được cung cấp | Low | Giữ nguồn gốc và nói rõ thiếu log từng lượt |
| MP-01: font Monaco bị trôi | P2 | Source và fixture browser đã đạt | Medium | Đo lại metric sau tải font, giữ ownership editor/model |
| Control line PDB chưa hoàn tất | P3 | Đã sửa; producer và smoke production đạt | Medium | Ghi separator và toàn frame một lần, flush và drain nhiễu có giới hạn |
| Tỷ lệ pp1–pp8 Linux và giả nonce cùng process | Giới hạn, không phải finding mới vượt ranh giới OS | Quy cho reviewer; chưa chạy lại độc lập | Medium | Nêu rõ thiếu log thô và giới hạn process |
| Đếm path bị thiếu | Lỗi tài liệu audit | Phân xử: danh sách có bốn, không phải năm | Low | Giữ scope private-tooling, không tự tạo path thứ năm |
| Khuyến nghị merge | Trạng thái quy trình | Được thay bằng bản tích hợp mới | Medium | Check source tích hợp và gắn evidence với commit đầy đủ |

Đợt local mới đạt: npm ci theo lock, TypeScript, runtime, version, i18n,
Markdown 28/28, session 29/29, infrastructure 18/18, shared 23/23, frontend 42/42,
graph 11/11, security markup, 16 fixture producer, Vite, closure 107 file/238
reference và cả năm suite Chrome offline. Windows locked build/test đạt 84 test,
11 test chủ ý ignore; Clippy all-targets với warnings bị từ chối đạt. Bảy smoke
PDB production được chọn rõ đều đạt, gồm timeout/khôi phục và line dở. npm audit
production mới có số lượng bằng không ở mọi severity.

Build Windows tối ưu local hoàn tất trong 9m04s, executable 18.057.728 byte,
SHA-256 `F947B5F737127199D1C7824B189ACF898B5BDD4A19B211D5A783F50B684C115A`.
Cả 14 assertion ACL Python/C++ thật đều đạt trên đúng file đó: khởi chạy thường,
đường dẫn/thư mục làm việc bị chặn traversal, giữ stderr, C++ ở LOW integrity,
và tiếp tục từ chối file đích bị cấm thực thi. Ba deny ACL tạm đã được phục hồi.
Binary local này chưa ký và không tự động là artifact được phát hành.

## Các nhánh bằng chứng còn mở

**[ELEV-01][severity:P2][state:open-proof-limit][effort:medium]
[vector:elevated-runtime-controls].** Test token bản sao xác minh xóa privilege
trong fixture; chưa xác minh group state của child khi chạy tương tác elevated
thật. Điều chỉnh Administrators/NETWORK vẫn best-effort. Đợt sau cần ghi privilege
và group của child từ phiên elevated dùng riêng, so sánh traversal bật, tắt và
vắng mặt, đồng thời giữ control user thường trước khi khẳng định containment
elevated rộng hơn. Chưa có exploit elevated được chứng minh.

**[MONACO-01][severity:P2][state:open-original-video-proof][effort:medium]
[vector:replay-original-typing-conditions].** Regression font trễ kiểm thay đổi
độ rộng glyph, caret, gõ tiếp, sửa giữa dòng, undo và dispose. Chưa replay độc
lập recording gốc trong cùng điều kiện dùng lâu. Giữ scope này khi mô tả sửa
đổi. Nếu lỗi lại xuất hiện, ghi font, zoom, display scaling và timing tải font,
rồi bổ sung fixture đúng điều kiện quan sát trước khi mở rộng kết luận ngoài
control browser hiện đã đạt.

**[PDB-01][severity:P2][state:disclosed-process-boundary][effort:high]
[vector:separate-debuggee-and-control-trust].** Debuggee chung process Python có
thể đọc wrapper, lấy nonce, giả frame hoặc phá control I/O. Sửa framing xử lý
output dở, không đóng ranh giới tin cậy này. Cách ly debuggee thù địch cần
controller tin cậy riêng và protocol có secret/I/O mà debuggee không truy cập
được. Giữ công bố debug không sandbox, bounded refusal và test timeout/Stop khi
đánh giá riêng thay đổi kiến trúc đó.

**[REL-01][severity:P2][state:publication-gates-pending-at-checkpoint]
[effort:medium][vector:bind-source-ci-and-release-bytes].** Check local chưa xác
định binary hosted tương lai. Cần CI mới tại commit đầy đủ, kiểm từng Git blob
trong evidence hosted, chạy ACL trên executable phát hành thật và so hash asset
upload/download trước khi kết luận hoàn tất. Trang release phải ghi receipt
đúng. Evidence chưa ký không xác thực publisher hay kết quả build tái lập độc
lập; các check này không đưa ra hai khẳng định đó.

## Receipt phát hành cuối — ngày 11 tháng 12

Bản tích hợp đã lên main tại merge
`43b04c11a13a1868c4152ba5f94fb7d39ce9fd9d`; GitHub báo PR #5 MERGED.
[CI run 48707251844](https://github.com/afalseskybroken/delcc/actions/runs/48707251844)
đạt cả chín job tại đúng commit này. Log tải về xác nhận Windows 84 test default
đạt (11 ignore), Linux 72 đạt (8 ignore), bảy smoke PDB production được chọn rõ
đạt trên mỗi nền tảng, không smoke nào ignore. Năm check feature Windows độc lập
và năm suite browser offline đều đạt.

[Build-evidence unsigned run 48707251814](https://github.com/afalseskybroken/delcc/actions/runs/48707251814)
đạt với Node 22.13.0, npm 10.9.2 và Rust/Cargo 1.90.0. Hash/length của cả 229
tracked file khớp Git blob tại commit nguồn, tree
`9379fb50b6fa447ec03e8285796eacdc68a9669e`. 17 lệnh thành công được ghi khớp
checks.json; hash artifact/toolchain khớp; member ZIP khớp executable. Provenance
tùy chọn được skip.

Đúng executable hosted phát hành đã đạt cùng 14 assertion ACL Python/C++ thật
như bản local; mọi deny ACL tạm đã phục hồi. File 18.255.872 byte có SHA-256
`CA8AEB11EEE1A97AD51BAC31B877843033192DE3D9DD7C131CED1623A5679D29`.
Artifact phát hành là bản hosted này, không phải bản build toolchain local khác.
ZIP 9.039.089 byte có SHA-256
`B9D99A908A4249F7FA7191290797FD56F0AD9D838A5FE1E5F92209E71A836815`.

[Prerelease v0.3.62a-alpha](https://github.com/afalseskybroken/delcc/releases/tag/v0.3.62a-alpha)
được đăng lúc 03:56:27 UTC (10:56:27 Asia/Bangkok). Tag trỏ commit nguồn đầy đủ
ở trên. Ba asset tải về khớp staging và digest GitHub; ZIP chỉ chứa delcc.exe
giống hệt; hash.txt chỉ ghi digest executable. Notes song ngữ đọc lại khớp sau
chuẩn hóa newline. Timeout ban đầu cần retry/resume; receipt chỉ tính download
hoàn tất và khớp.

**[REL-01][severity:P2][state:closed-scoped-verified][effort:medium]
[vector:bind-source-ci-and-release-bytes].** Gate publication tại mốc trước đã
đạt cho cặp source/artifact này. ELEV-01, MONACO-01 và PDB-01 giữ phạm vi bằng
chứng/kiến trúc đã nêu. Binary vẫn chưa ký, không có khẳng định build tái lập
độc lập. Follow-up tài liệu này ghi publication sau commit release; không gán
binary cho revision văn bản về sau.
