# Tự audit và ghi nhận sửa lỗi — ngày 13 tháng 12 năm 2026

*English: [SELF-AUDIT-2026-12-13.md](SELF-AUDIT-2026-12-13.md).*

Đợt audit source này bắt đầu tại
`108d2c4cf2495283c91449c394236e0b61cf95bc`, sau receipt phát hành 0.3.62.
Ứng viên tăng machine version lên `0.3.63-alpha`, tên release cho người đọc là
`v0.3.63a-alpha`. Yêu cầu công bố là source lên `main`; tăng version không đồng
nghĩa đã phát hành binary hay thay executable preview đang chạy.

**Trạng thái receipt: tích hợp local và CI hosted đúng commit đều đạt; source đã lên main.** Các check
dưới đây chỉ chứng minh phạm vi đã nêu, không khẳng định mọi đường chạy, nền
tảng, báo cáo lịch sử hoặc executable đã phát hành đều không còn lỗi.

## Phát hiện và hướng sửa

P1 chỉ nguy cơ mất công việc hoặc hỏng luồng cốt lõi; P2 chỉ luồng được hỗ trợ
bị hỏng hoặc vấn đề độ tin cậy; P3 là lỗi hiển thị/chẩn đoán hẹp hơn. Ước lượng
công sức gồm regression tập trung. Mỗi dòng mô tả lỗi source đã xác nhận và
sửa đổi trong ứng viên; trạng thái kiểm chứng cuối được ghi riêng. Đường dẫn
tính từ gốc repository.

| ID | Mức độ / công sức | Lỗi quan sát và hướng sửa |
|---|---|---|
| HW-01 | P2 / thấp, 1–2 giờ | Dòng bài tập chỉ mang mã bài mà thiếu contest. Mang contest qua nút ở danh sách và lịch sử, kể cả hai contest dùng cùng mã. Tìm kiếm trong contest dùng lời gọi danh sách có filter. |
| HW-02 | P2 / thấp, 1–2 giờ | Bài tập tạo panel phản hồi nhưng không nối điều khiển. Nối toggle dùng chung sau mỗi lần render chi tiết, gồm dòng nhóm và trạng thái expanded cho khả năng truy cập. |
| HW-03 | P2 / vừa, 2–4 giờ | Poll lịch sử có thể chồng request chậm, tiếp tục sau lỗi và xóa chữ đang nhập ở filter. Lên lịch sau khi request hoàn tất, lỗi chuyển sang retry thủ công và chỉ thay card kết quả. |
| CT-01 | P1 / vừa, 3–5 giờ | Countdown ban đầu bỏ qua lệch giờ server; expiry có thể còn hiệu lực sau gia hạn và submit giữ participation cũ. Khởi tạo từ giờ server, hủy/kiểm tra lại expiry, tuần tự hóa poll và đọc participation hiện tại khi submit. |
| CT-02 | P2 / thấp, 1–2 giờ | Response boot/current-contest muộn có thể phục hồi trạng thái sau logout, teardown hoặc workspace mới. Kiểm tra session, vòng đời và quyền sở hữu contest sau await. |
| LIST-01 | P2 / vừa, 3–4 giờ | Scan bài cũ có thể ghi đè scan mới hoặc xóa callback của nó. Mỗi scan có owner riêng, được kiểm tra trước dispatch, progress và publication. Walk lỗi dừng gửi trang mới. |
| LIST-02 | P2 / vừa, 2–4 giờ | Ranking chưa đầy đủ có thể vào cache; trang hai fallback bị slice lần nữa thành rỗng. Chỉ cache sweep đầy đủ, kiểm tra tuổi/kích thước, giữ trang server với cảnh báo và giữ global scope. |
| SOLVE-01 | P1 / vừa, 3–5 giờ | Đổi draft có thể lưu chữ draft cũ vào draft đích khi Monaco dispose. Chỉ đổi active identity sau thay editor; đổi ngôn ngữ/chữ fallback cùng nhau; vẫn lưu draft khi không có ngôn ngữ được phép. Đổi syntax giữ undo. |
| SOLVE-02 | P2 / vừa, 3–5 giờ | Stop muộn vượt qua busy ownership và có thể tác động lệnh kế tiếp; Stop thất bại khóa retry. Giữ ownership đến acknowledgment, cho retry và bỏ response session cũ. Cập nhật điều khiển khi Monaco sẵn sàng. |
| SOLVE-03 | P1 / vừa, 3–5 giờ | Lưu testcase thất bại bị mất khi điều hướng; import file muộn thay pane cũ hoặc công việc chưa lưu. Giữ pool trong bộ nhớ, cảnh báo/retry/export, kiểm tra owner sau đọc và giữ expected output rỗng. |
| SHARED-01 | P2 / vừa, 2–4 giờ | Import có thể ghi đè pool hiện có không đọc được hoặc chỉ phục hồi một phần. Chỉ append sau đọc đầy đủ thành công; import toàn trùng không ghi; giữ ngữ nghĩa expected output. |
| SHARED-02 | P2 / vừa, 2–4 giờ | Probe lỗi biến thành danh sách tool rỗng được cache; probe ban đầu và ép rescan có thể đua nhau. Truyền lỗi lên, tuần tự/gộp probe, giữ danh sách thành công cuối và cập nhật mọi dòng Settings từ một kết quả có owner. |
| STREAM-01 | P2 / vừa, 3–5 giờ | Frame kết thúc và handle đến muộn có thể tiếp tục callback hoặc giữ tài nguyên. Đóng dứt điểm, thu hồi tài nguyên muộn; giữ update verdict trong lúc đọc, giới hạn request treo và tuần tự hóa refresh với bù update khi hiện lại trang. |
| STREAM-02 | P2 / vừa, 2–4 giờ | Review tích hợp phát hiện regression mới: tuần tự hóa đơn thuần đã bỏ giới hạn request mỗi 1.500 ms. Thêm một trailing timer giới hạn thời điểm bắt đầu, giữ update cuối và hủy khi dispose. Check cuối cần burst event với response hoàn tất nhanh. |
| TRANSPORT-01 | P2 / thấp, 1–2 giờ | Body browser thành công bị ngắt biến thành thành công rỗng. Từ chối read lỗi của response thành công, giữ HTTP error đã biết, cancel body asset bị từ chối và release reader lock. Kiểm tra feed trước khi dùng notice cập nhật. |
| COMMUNITY-01 | P2 / vừa, 3–5 giờ | Share/source đồng thời có thể công bố state cũ; revision 0 bị mất và ô class phụ thuộc thứ tự key. Tuần tự mutation, kiểm tra identity source, giữ 0, render theo key cột và thêm pager độc lập/khôi phục sau lỗi. |
| SETTINGS-01 | P2 / vừa, 2–4 giờ | Decode icon muộn có thể đảo Reset/lựa chọn mới; đổi title hủy phục hồi icon đã lưu. Owner hóa lựa chọn, xếp hàng native effect, giữ phục hồi boot khi chỉ đổi title. Hiện lỗi đã settle và cỡ font thực tế sau clamp. |
| LEGACY-01 | P1 / vừa, 3–5 giờ | Save/import chậm có thể đọc globals của bài thay thế. Chụp và flush owner gốc, giữ write lỗi, bỏ import cũ và áp giới hạn field/số dòng trước lưu. Case import quá lớn bị từ chối nguyên case. |
| LEGACY-02 | P2 / vừa, 3–5 giờ | Query danh sách/chi tiết cũ có thể vẽ lên filter mới. Guard generation/session chặn publication và cleanup cũ. Import submission giữ ID chưa xử lý trong trang 20 dòng và giới hạn mỗi click sáu lần thử đọc detail. |
| LEGACY-03 | P2 / vừa, 2–4 giờ | Kết quả có thể gắn vào case/source đã sửa; Mock Submit lỗi để lại thành công cũ. Ràng buộc publication với revision/owner; hiển thị lỗi compile/khởi động hiện tại thay verdict cũ. |
| TOOLS-01 | P1 / vừa, 2–4 giờ | Khoảng đồ thị gần 10^16 có thể lặp vô hạn khi phép tăng tọa độ làm tròn về chính nó. Dùng danh sách tick có giới hạn; sửa resample/lưu pan, refresh góc, arity/kết quả số, ưu tiên XOR và độ chính xác exponent/Ans. |
| TOOLS-02 | P2 / vừa, 2–4 giờ | Đo canvas ẩn có thể xóa hình; reopen/visibility/observer lệch owner. Giữ bitmap, đo owner đang hiện, giới hạn CSS hiển thị graph, dispose observer và cho vẽ khi storage tắt. Sửa notice bên thứ ba. |
| NATIVE-01 | P2 / vừa, 3–5 giờ | PDB có thể báo thành công trước exit hoặc mất stderr cuối không có newline. Chờ status/drain tối đa 500 ms, giữ exit khác 0 và unknown. Run Stop không còn hủy debugger owner không liên quan. |
| NATIVE-02 | P2 / vừa, 2–4 giờ | Chọn Java runtime phụ thuộc sai nền tảng; nhãn MLE/sandbox có thể khẳng định quá mức. Chọn sibling runtime phù hợp, chỉ probe compiler một lần và dựa nhãn vào cấu hình/lần chạy thật. Giới hạn UTF-8 mà không bỏ prefix sai bị cụt. |
| INFRA-01 | P2 / vừa, 2–4 giờ | Worker summary/tham số lỏng có thể báo sai thành công; gate dist/evidence nhận input thiếu. Kiểm tra contract worker, yêu cầu module khởi động đã emit, scan mọi CSS/font fallback và gắn evidence với root/commit/tree ổn định. |
| DOCS-01 | P3 / thấp, 1–2 giờ | Tài liệu build/release/distributed lệch về thứ tự, phạm vi checksum, tool riêng và dữ liệu đầu ra. Đồng bộ hai ngôn ngữ; nối suite legacy, Settings và workspace mới vào CI/bảng build. |

## Phạm vi regression và check đã quan sát

Commit implementation `ee9cc6d65962c0da7c829db7499d48849573453e` chứa sửa đổi
cuối và wiring CI. Mọi lệnh dưới đây có exit zero. Source native không đổi trong
tích hợp; sau correction scheduler và context history bài tập, đã chạy lại
TypeScript, frontend, workspace và boot ứng dụng, rồi nhúng frontend mới bằng
một lần build native có lock cuối.

| Gate | Kết quả local đã quan sát |
|---|---|
| Khả năng Node, TypeScript, i18n, version bảy file | Đạt; Node local 24.14.0 |
| Markdown / toàn vẹn session | 28/28 / 29/29 |
| Security markup / infrastructure | Đạt / 21 test đạt |
| Shared / frontend / graph | 37/37 / 48/48 / 14/14 |
| Legacy / Settings / workspace | 9/9 / 6/6 / 14/14 |
| Năm suite Vite/browser offline | Statement, Monaco, boot, tools và Mermaid đều đạt |
| Build Vite / closure asset | Đạt; quét 107 file, mọi reference sống phân giải được và giữ invariant slim |
| Policy advisory production | Đạt; report npm được kiểm tra, zero advisory production |
| Build native có lock / test mặc định | Đạt / 90 đạt, zero fail, 12 test opt-in ignored |
| Clippy mọi target, từ chối warning | Đạt |
| Check feature Windows độc lập | No-default, custom-protocol, fonts-enum, job-mem-cap và secure-store đều đạt |
| Smoke PDB production chạy riêng | 8/8; không có test ignored trong lượt chọn này |
| Smoke GDB / exit-shutdown / consent chạy riêng | Đều đạt; shutdown gồm owner GDB/PDB idle và active |
| Regression producer Python | 16 fixture đạt |

Smoke opt-in native chạy tuần tự từ bản sao được sở hữu của đúng executable
test do Cargo test có lock tạo, dùng đường dẫn tuyệt đối cho Python/C++ và
timeout ngoài có giới hạn. Số ignored mặc định không được coi là bằng chứng
runtime. Helper LOW-token cô lập vẫn là fixture con do test cha gọi.

`scripts/test-audit-workspace.mjs` chạy declaration production được trích trong
Chrome hệ thống, DOM thật và response API bất đồng bộ có kiểm soát. Mười bốn
scenario gồm burst stream với response nhanh, giữ trạng thái cuối, phục hồi lỗi
và điều hướng hàng history bài tập có dữ liệu. Nó bổ sung năm suite Vite/browser
production, không tự chứng minh boot hay CSP. Negative control riêng xác nhận
rằng bỏ delay refresh, khôi phục invalidation revision title hoặc bỏ lỗi compile
Mock đều làm regression tương ứng fail.

Kiểm chứng ban đầu lộ fixture trích legacy thiếu giới hạn text testcase mới; đã
sửa fixture rồi cả 48 check frontend đạt. Không miễn trừ lỗi source. CI hosted đúng commit implementation cũng đạt: Windows/Linux dùng Rust
1.90.0, frontend dùng Node 22.13.0. Kết quả hosted được ghi riêng với toolchain
local ở trên.

## Phần chưa chứng minh và follow-up được yêu cầu

- Báo cáo Workspace HTTP 429 trên v0.3.62a được xếp hàng để lấy snapshot
  OpenAPI qua đường đã tài liệu hóa và điều tra tổng ngân sách request. Triệu
  chứng được cung cấp chứng minh response 429, chưa xác định nguyên nhân.
  STREAM-02 là regression được phát hiện độc lập trong ứng viên này, không
  chứng minh báo cáo cũ đã được giải quyết.
- Availability, identity artifact và feature parity của official client v1.1.2
  còn được xếp hàng, chưa kiểm chứng trong đợt này. So sánh feature phải giữ
  nguyên tắc client độc lập và API đã tài liệu hóa; implementation độc quyền
  không thuộc publication này.
- Phục hồi trong bộ nhớ bảo vệ điều hướng trong WebView hiện tại; không làm
  write bền vững qua kết thúc process hoặc crash hệ thống.
- Chưa xem lại video Monaco dài ban đầu trong đợt này. Regression hình học
  và vòng đời edit có kiểm soát chỉ chứng minh scenario đã chạy.
- Native window/icon thực sự trên desktop, Windows elevated tương tác thật,
  macOS và phạm vi GUI/descendant Unix rộng hơn cần runtime evidence riêng.
  Kiểm tra source không chứng minh các hành vi đó.
- Code thù địch chung process debugger Python vẫn có giới hạn trust đã công
  bố. Sửa framing/vòng đời không tạo cách ly giữa code đó và debugger.
- Signing, provenance được chứng thực và tái lập độc lập là công việc release
  riêng. Receipt sửa source này không xác định byte của release mới.

## Receipt tích hợp cuối và công bố

Publisher đã được xác minh đẩy commit implementation
`ee9cc6d65962c0da7c829db7499d48849573453e` lên `main` bằng fast-forward không
force từ `108d2c4cf2495283c91449c394236e0b61cf95bc`; đọc lại remote khớp.
[CI hosted run 50204533691](https://github.com/afalseskybroken/delcc/actions/runs/50204533691)
đạt cả chín job tại đúng commit implementation. Windows ghi 90 test mặc định
và tám smoke PDB production; Linux ghi 78 test mặc định và tám smoke PDB
production. Producer đạt 16 fixture trên Windows và 15 trên Linux, do case
biên carriage-return Windows. Frontend/advisory, cả sáu suite browser offline
và năm cấu hình feature Windows độc lập đều đạt. Không job nào skipped hoặc
cancelled trong chín job.

Receipt audit này theo sau trong commit tài liệu. Publication source này không
gồm tag release, asset binary hay thay preview.
