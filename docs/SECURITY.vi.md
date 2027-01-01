# SECURITY.vi.md — hợp đồng client trung thực

Lời hứa của delcc đơn giản: **bạn đọc được mọi thứ nó làm.** File này là bản tóm
tắt có thể kiểm toán. Nếu code và file này mâu thuẫn thì một trong hai là bug —
report, và sửa cái sai. Bản gốc tiếng Anh: [SECURITY.md](SECURITY.md).

## Tư thế phạm vi — những gì repo này quyết định công khai (2026-11-14)

- Repo này ghi lại những gì đã xuất bản. Các quyết định hướng đi quan trọng
  được thực hiện ngoài repo; chúng đến đây như những commit bình thường như
  mọi thay đổi khác. Mọi hành vi hiện có đều kiểm toán được trong cây này;
  hành vi còn trong kế hoạch không được ghi lại ở đây cho đến khi nó tồn tại.
- delcc chỉ nói API công khai có tài liệu của sàn thi. Nếu spec chính thức mở
  thêm bề mặt mới, việc hỗ trợ sẽ tuân cùng quy tắc như mọi thứ ở trên: không
  bịa endpoint, không telemetry, render escape-first, và mọi call mạng mới
  cập nhật file này trong cùng commit.
- **Ranh giới attestation:** nếu giao thức của sàn thi có mang tuyên bố về
  tính toàn vẹn hay khóa máy của client, delcc báo đúng trạng thái thật và
  không bao giờ nhận một mức mà nó không giữ. Khi attestation có phân mức,
  delcc nêu mức của mình một cách trung thực và để server tự đánh giá; mọi
  dạng báo cáo như vậy sẽ được công bố trong file này trước khi xuất bản.
- Bề mặt exam trên danh sách contest hiện chỉ là hiển thị (badge và trường
  display có kiểu). Cảnh báo trong README vẫn đứng: delcc không dành cho các
  contest có chấm điểm, xếp hạng hay giám sát.

## Bề mặt mạng trong source 0.3.62-alpha (cập nhật 2026-12-21)

| Điểm đến | Khi nào | Vì sao |
|---|---|---|
| `oj.tmathcoding.vn/api/v3/*` | toàn bộ traffic API | sàn thi đấu: auth, contests, problems, submissions, leaderboard, manifest client-release |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/code-share/me` (GET/PUT/DELETE) và `/code-shares` (danh sách, `{student_id}`, `{student_id}/status`) (pass #181) | chỉ trong cuộc thi, khi mở Chia sẻ code | đọc có xác thực danh sách code đã chia sẻ và mã nguồn của học sinh khác; PUT/DELETE có `expected_revision` chỉ cho **bài chia sẻ của chính bạn**. Client không bao giờ ghi vào bài của người khác. |
| `oj.tmathcoding.vn/api/v3/auth/verify-password`, `/organizations`, `/organizations/{id}`, `/years`, `/achievements`, `/achievements/featured` (pass #181) | chỉ trên tab kiểm tra tài khoản / duyệt của trang Cộng đồng | cổng xác thực mật khẩu trong Settings và các danh sách duyệt chỉ đọc. `/years` và `/achievements*` là đọc công khai không cần đăng nhập; các dòng còn lại mang token phiên. Không bên thứ ba nào được gọi thêm. |
| `oj.tmathcoding.vn/api/v3/homework` và `oj.tmathcoding.vn/api/v3/contests/<contest_key>/homework*` (pass #181, Official 1.1.1) | chỉ khi mở trang Bài tập — danh sách chung, ngữ cảnh bài tập của cuộc thi, chi tiết/nộp bài, hoặc lịch sử/chi tiết/mã nguồn bài nộp | đọc có xác thực các bài được giao, hạn nộp/trạng thái/tiến độ và bài nộp của chính bạn. POST chỉ gửi `{language_key, source}` với cùng bộ header nộp bài đã công khai. Contract không có stream SSE cho bài tập: bài đang chấm được kiểm tra bằng REST polling có giới hạn (10 giây), không dùng endpoint tự bịa. Điều hướng Bài tập bị chặn khi đang tham gia cuộc thi, đúng như ứng dụng chính. |
| `oj.tmathcoding.vn/api/v3/bootstrap`, `/problem-classes`, `/problem-class-requests` (GET/POST), `/problem-class-requests/{id}/votes` (POST), `/problem-class-revocations` (POST) (pass #185) | chỉ khi mở tab site/classes của trang Cộng đồng, theo yêu cầu | payload khởi động được tài liệu hóa, chỉ quan sát (không dùng làm điều hướng của delcc) và các input của hệ thống lớp bài tập nguyên văn. Các shape GET không được tài liệu hóa trong spec — view hiển thị như server gửi, phòng thủ, không bịa gì. Không liên lạc bên thứ ba mới. |
| `oj.tmathcoding.vn/api/v3/submissions/stream` và `oj.tmathcoding.vn/api/v3/participations/<id>/submissions/stream` (SSE) | khi mở view Submissions — feed công khai, hoặc contest bạn có tham gia | một kết nối Server-Sent Events xác thực, sống lâu, dùng làm **chuông**: mọi event không phải ready kích hoạt refresh qua lệnh gọi REST list đã document, và bản thân payload stream không bao giờ được tin là dữ liệu (pass #164). Do lệnh shell Rust `submission_stream_start` / `submission_stream_stop` mở (EventSource không mang được header Bearer và `api_fetch` buffer toàn bộ body); fallback browser-dev đọc cùng wire qua `fetch` + ReadableStream (`src/lib/substream.ts`). Mang `Authorization: Bearer <token>`. Path được ghim đúng hai dạng này với id khác rỗng, chỉ gồm chữ số, và giới hạn 256 byte. Có giới hạn: tối đa **4 stream đồng thời** (giữ chỗ nguyên tử dưới lock registry trước khi connect), dòng 64 KiB / frame 256 KiB / 64 dòng data mỗi frame ở browser (native có cap riêng), watchdog idle 90 s. Registry gắn với label cửa sổ; page-load Started/window Destroyed huỷ các stream của owner đó, kể cả lúc chờ header và chỉ có heartbeat. Send channel thất bại cũng dọn pump. Không coi đây là detector chung cho mọi Channel bị thả; vẫn cần quan sát reload WebView thật để xác minh tích hợp. |
| `oj.tmathcoding.vn/api/v3/client-releases/downloads` POST | chỉ khi bạn bấm nút "open official installer" trên banner cập nhật | bộ đếm tải của chính feed release — cùng lệnh gọi mà client chính thức thực hiện; chỉ mang channel, platform và release id, không có gì về bạn |
| `oj.tmathcoding.vn/<trang profile người dùng>` | chỉ khi xem profile của người dùng khác | đọc trang profile **công khai** của site — đúng những byte mà browser ẩn danh nhận được — để lấy hash gravatar mà chính site công bố ở đó. Được validate, cache tại máy (giới hạn FIFO); một GET *thành công* mỗi người dùng, trượt thì thử lại ở lần xem sau. Do shell Rust (`site_fetch`) thực hiện — các trang này không có header CORS cho webview. Xem `src/tmath/avatars.ts`. |
| `api.github.com/repos/afalseskybroken/delcc/releases?per_page=1` | một lần mỗi lần khởi động (pass #134, chấm trạng thái update ở footnote) | kiểm tra READ-ONLY xem có bản delcc mới hơn không — chấm màu ở footnote của sidebar (xanh [Đã mới nhất] / đỏ [Có bản cập nhật], bấm mở trang phát hành). Feed client-releases của sàn không thể trả lời câu này (delcc nhận phiên bản client mà feed đó yêu cầu, qua shim ở trên, nên luôn "đồng bộ" với sàn một cách hiển nhiên). Không mang token hay cookie; `Accept: application/vnd.github+json` + user agent delcc; timeout 10 s; cùng giới hạn 8 MiB như mọi đường byte khác; URL được ghim vào đúng một host:path bên trong lệnh `update_check` — nội dung webview không thể nhắm nó đi đâu khác; lỗi thì chấm chuyển xám trung tính (không bằng chứng, không khẳng định) |
| `www.gravatar.com/avatar/<sha256>` | mỗi khi có hash gravatar: của chính bạn VÀ của người dùng khác — hash lấy từ trang profile công khai qua `site_fetch` và từ các danh sách công khai | ảnh avatar, gợi với `referrerpolicy="no-referrer"`, `d=404` nên không thứ gì khác được fetch |
| `www.youtube-nocookie.com/embed/<id>` (+ `www.youtube.com/embed/<id>`) | chỉ khi About của một profile nhúng video YouTube (client chính thức render cùng kiểu embed) | iframe sanitizer CHỈ giữ cho hai origin này (kiểm tra scheme+host+path); CSP `frame-src` của app đóng khung đúng hai host đó |

| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/submission-history` và `/{submission_id}` và `/{submission_id}/source` (GET) (pass #197, Official 1.1.2) | chỉ khi bạn chuyển khung Bài nộp ở phạm vi cuộc thi sang nguồn lịch sử, và dữ liệu cuộc thi mang `can_view_submission_history` | đọc có xác thực, có phân trang (`page`, `page_size` 1..100, chặn trước khi gửi) lịch sử bài nộp của cuộc thi cho mọi thí sinh, chi tiết chấm của một bài nộp, và mã nguồn của nó khi máy chủ cho phép. Chính cờ `can_view_detail` / `can_view_source` của máy chủ quyết định giao diện; client không bao giờ yêu cầu dòng mà máy chủ đánh dấu ẩn. Không liên hệ bên thứ ba mới. |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/workspace?participation_id=&problem_code=` (GET) | Màn hình cuộc thi | Khi mở một bài cụ thể và đã biết ID lượt tham gia của cuộc thi hiện tại, ứng dụng gửi cả hai tham số. Khi cập nhật trạng thái định kỳ hoặc thiếu một trong hai giá trị, ứng dụng bỏ cả hai tham số. |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/leaderboard?include_metadata=true` (GET) (pass #197) | chỉ cho bảng xếp hạng chốt của cuộc thi đã kết thúc | xin máy chủ trả biến thể `LeaderboardViewSchema` (name, problems, rows, canPoll) thay cho mảng dòng trần, để tiêu đề bài của bảng chốt đến từ máy chủ. Nếu máy chủ lỗi với biến thể metadata, client thử lại một lần bằng dạng trần đã tài liệu hóa. |
| `oj.tmathcoding.vn/api/v3/contests/<contest_key>/problems/<problem_code>/submit?participation_id=<id>` (GET) (pass #198) | sau POST nộp bài contest không rõ kết quả, hoặc khi bạn chủ động chọn tra cứu một bài nộp đang chờ đã lưu | đọc biên nhận `SubmitResponseSchema` đã tài liệu hóa bằng cùng `Idempotency-Key` và `X-Device-Id`. Biên nhận xác nhận sẽ ghi nhận và xóa bản ghi chờ cục bộ có giới hạn; biên nhận thiếu, bị từ chối hoặc không đọc được sẽ giữ bản ghi để bạn chủ động xử lý. Mã nguồn, contest và khóa chỉ được giữ trong kho mã hóa theo chủ sở hữu trên bản desktop (localStorage rõ trong môi trường trình duyệt phát triển) cho tới khi ghi nhận. |

Các request tự mang theo gì, công khai: call có xác thực mang `Authorization: Bearer <token>`;
POST nộp bài và đọc chi tiết bài mang `X-Device-Id` (một UUID v4 ngẫu nhiên mới mỗi lần khởi app — pass #178 đối chiếu dạng id của Official; chỉ nằm trong bộ nhớ, không suy ra từ gì cả — không phải phần cứng,
không phải tài khoản, không bao giờ lưu; key cũ đã lưu bị xoá khi tải) và `X-Client-Version`, báo phiên bản mới nhất từ feed release chính thức thay vì phiên bản
của delcc — sàn 426-chặn chuỗi cũ hơn, nên shim này chịu tải cho bất kỳ client độc lập nào. Phán
quyết của maintainer 2026-10-29: sàn không công bố ToS nào, và shim được công khai rõ ràng
(README §thông báo, `src/lib/api.ts`) — che giấu mới là điều doctrine cấm, không phải shim.
Pass #177 (cuộc đối chiếu parity, 2026-11-14) thêm ba header nữa trên cùng điều kiện gắn:
`X-Client-Platform` — nhãn lớp build theo từ vựng platform của feed chính thức (windows-x64 …),
chỉ gửi khi ánh xạ trung thực được, bỏ qua trong trượng hợp ngược lại; `X-Request-Id` — id tương
quan ngẫu nhiên MỖI request, chỉ trong bộ nhớ, server echo lại trong error envelope (client
chính thức cache một id mỗi lần chạy; delcc chủ động mint mỗi request — không phân biệt được với
server khi đã xác thực, và ít liên kết hơn hẳn); `Idempotency-Key` — khóa ngẫu nhiên cho MỖI
lần submit hợp lệ, mint một lần để các lần replay (bump phiên bản 426, refresh token 401) dùng
lại (server replay kết quả gốc; thao tác khác tái dùng khóa sẽ nhận `IDEMPOTENCY_CONFLICT`). Với
submit contest thông thường, bản ghi phục hồi có giới hạn cũng giữ khóa cùng source, contest,
bài, ngôn ngữ và participation ID trong kho theo chủ sở hữu cho tới khi người dùng chủ động
tra cứu hoặc retry xác nhận kết quả; xóa sau khi acknowledgement và không bao giờ tự gửi. `X-API-Scope`
chủ động VẮNG MẶT: probe trực tiếp chứng minh server bỏ qua nó trên mọi bề mặt đọc, và bản đồ
literal theo từng endpoint phía ghi chưa được kiểm chứng — gửi sai nhãn có thể kích hoạt phán
xét mà việc vắng header thì không.

Hết. Cụ thể là KHÔNG có:

- không analytics, metrics hay usage reporting — với đúng một ngoại lệ trong bảng
  phía trên: bộ đếm tải của feed release, chỉ chạy khi bạn bấm nút installer trên
  banner (được thêm vào bảng này ở pass #123; trước đó lệnh gọi đã tồn tại trong mã
  mà không có hàng nào ở đây — đúng kiểu mâu thuẫn mà quy tắc mở đầu của file này
  sinh ra để bắt)
- không crash reporting hay upload lỗi
- không tự tải cập nhật trước khi bật tùy chọn trong Cài đặt. Thông báo phiên bản
  chỉ đọc metadata; cập nhật opt-in tải binary có chữ ký và cài khi thoát bình thường.
  Xem AUTOMATIC-UPDATES.vi.md.
- không CDN/font/script bên thứ ba — mọi asset đi kèm bundle. Markdown trong ô
  Giới thiệu có thể chứa ảnh **remote** (pass #83 khôi phục theo pass #78 — He: cô
  lập, đỡ cụt tính năng): ảnh tải qua lệnh `asset_fetch` của shell, KHÔNG qua webview
  — https-only, chỉ nhận `image/*`, giới hạn 2 MiB (stream-enforced từ #141), không
  bao giờ đính kèm cookie/token, và host được resolve-một-lần + verify-mọi-địa-chỉ +
  pin từ pass #96; từ pass #142 MỖI hop redirect đi qua đúng quy trình resolve →
  verify → pin đó (redirect tự động bị TẮT). Ảnh fail/lớn quá → render thành link
  thường (tối đa 8 ảnh/pane, phần thừa thành link). Cả hai luồng ảnh (asset_fetch và
  gravatar) nằm trong bảng trên
- trình chạy CPH cục bộ (`src-tauri/src/cph.rs`) không bao giờ chạm mạng — nó
  biên dịch và chạy *code của bạn* trên *máy của bạn*. Từ pass #159 bước RUN được
  sandbox (xem khối Pass #159 bên dưới); bước compile và debug lane giữ tư thế
  lịch sử (không bọc launcher, chạy ở medium integrity của người gọi). Pass #166
  (wave-10 S1) nói rõ hệ quả: debug lane (`debug_start`) là **đường thực thi KHÔNG
  sandbox mà page chạm tới được với toàn quyền của user**; sandbox restricted-token
  chỉ là **defense-in-depth riêng cho Run, KHÔNG phải ranh giới chống page bị chiếm**
  — đây là tư thế lịch sử trước đợt sửa ngày 30-12-2026. Hiện mỗi phiên debug trên
  Windows cần xác nhận native trước khi biên dịch source. Production trên nền tảng
  khác từ chối debug khi không lấy được xác nhận này; test tự động dùng chế độ đồng ý
  không tương tác tường minh. Xác nhận đường dẫn toolchain/debugger là cổng riêng và
  nay từ chối khi thiếu đối thoại native. Run/Compile cần xác nhận cho từng phiên
  ứng dụng; chỉ cho phép Compile không cho phép Run. CSP, sanitizer và boot gate
  tiếp tục bảo vệ page; Run hạn chế quyền không phải ranh giới chống page bị chiếm.

JSON API dùng src/lib/transport.ts (proxy Rust trước, fetch browser khi không
có bridge). Stream ở src/lib/substream.ts dùng lệnh native và fallback browser
có giới hạn; src/lib/verdict.ts dùng cùng transport. Profile công khai dùng
src/tmath/avatars.ts và site_fetch; update delcc dùng updateCheck() trong src/lib/transport.ts và lệnh update_check;
src/lib/updater.ts dùng API cho release của judge.
Bảng trên còn kê ảnh/embed. Cần đọc các module đó và lệnh Rust; không có một
danh sách “bốn file” chứng minh toàn bộ bề mặt.


Bảo vệ đường dẫn (pass #163, wave-12 W12-24/25): `api_fetch`/`site_fetch` từ chối path
không bắt đầu bằng `/`, chứa `..` literal, hoặc dạng canonical của nó
(`reqwest::Url::parse`, chuẩn hoá các dot-segment mã hoá đơn `%2e%2e`) rời khỏi
`/api/v3`. Redirect được kiểm tra lại scheme+host mỗi hop (judge đã ghim), nên redirect
cùng host vẫn nằm trong origin tin cậy — path không được re-scope mỗi hop, nhưng judge
tự redirect chính nó là trong ranh giới tin cậy, không phải escape cross-origin. Phần
còn lại (W12-25, giả thuyết): `%252e%252e` mã hoá KÉP sống sót qua canonicalization
(parser giải `%25`→`%` một lần và không quét lại) và lọt qua bảo vệ phía client; để thoát
`/api/v3` khi đó cần SERVER giải mã kép path. Ghi chú trước giả định server chỉ
giải mã một lần. Pass sửa này không kiểm tra lại server đã triển khai, nên giả
định lịch sử đó không phải chứng minh hiện tại về tính không thể chạm tới.

**Trang Bài tập của giao diện TMATH mặc định thường phân trang trên máy chủ.**
Tìm kiếm, chủ đề, nhóm và bộ lọc tiến độ được gửi tới API; trạng thái mỗi dòng
lấy từ trường `user_progress` của máy chủ. Bộ lọc tiến độ vẫn dùng được khi chưa
có danh mục phía client. Chọn sắp xếp toàn danh mục theo mã, tên, chủ đề, điểm
hoặc số người giải, kể cả thứ tự đã lưu từ lần trước, có thể bắt đầu đợt quét
đọc nhiều dữ liệu. Đợt quét đọc tối đa 300 trang danh sách bài; khi danh sách
hoàn chỉnh, nó đọc `solved_problems` từ profile công khai của bạn và tối đa 50
trang bài nộp của chính bạn, mỗi trang 100 dòng. Trang ngắn hoặc phản hồi hết
danh sách dừng lượt đọc; lỗi chưa khắc phục dừng việc lên lịch trang mới và
để chỉ mục ở trạng thái chưa hoàn chỉnh. Chặn số trang không phải chặn tổng
số lần HTTP: phản hồi 429/5xx được thử lại có giới hạn và có chờ tăng dần.
Các đợt quét dùng chung mức song song thích nghi, giảm sau phản hồi 429; điều
này không bảo đảm client sẽ không bao giờ bị máy chủ giới hạn tốc độ.

Chỉ mục chỉ ở trong bộ nhớ và gắn với tài khoản đang đăng nhập. Nó bị vô hiệu
sau 60 giây khi trang Bài tập render lần tiếp theo, khi chủ động làm mới và
khi có thay đổi liên quan tới bài nộp, điều hướng hoặc phiên. Đợt quét dở bị
gián đoạn sẽ bị bỏ. Sắp xếp toàn danh mục dùng chỉ mục hoàn chỉnh phù hợp;
trong lúc chưa có, trang vẫn hiển thị kết quả máy chủ kèm thông báo đang lập
chỉ mục hoặc chưa có chỉ mục. Không lưu danh mục xuống bộ nhớ lâu dài; riêng
tuỳ chọn sắp xếp được lưu. Xem `src/tmath/app.ts` để biết chính xác quy tắc vô
hiệu hoá, dự phòng và giới hạn số đợt quét.

## Dữ liệu xác thực và phục hồi tại máy — bức tranh trung thực (source 0.3.62-alpha, cập nhật 2026-12-21)

- Refresh token nằm trong **secure store mã hoá DPAPI** (pass #78): shell Rust
  mã hoá bằng `CryptProtectData` và ghi blob vào
  `%APPDATA%\vn.delcc.app\secure\*.bin`. `localStorage` của webview không còn
  giữ token mới. Bản plaintext cũ (delcc-auth, delcc-profiles) chỉ bị xoá
  sau khi migration có giới hạn publish secure thành công. Khởi tạo profile
  chạy migration trước projection cho mọi layout. Nếu publication thất bại,
  giữ plaintext cũ để phục hồi và ghi chẩn đoán; bản còn lại vẫn là dữ liệu
  nhạy cảm. Không mô tả thất bại chỉ là đăng nhập lại một lần.
- **DPAPI không phải sandbox.** Nó ở scope user và gắn vào máy: malware đã
  chạy bằng user Windows *của bạn* giải mã được các blob này, y như nó có thể
  đánh cắp entry Credential Manager của client chính thức. Điều migrate này
  mua được: mối đe doạ dịch từ "đọc được file plaintext" thành "chạy code bằng
  user" — đúng ranh giới mà mọi client local (cả của mình lẫn chính thức) đang
  đứng sau. Khi đang dùng, token vẫn đi qua IPC của webview và nằm trong bộ
  nhớ dưới dạng Bearer header — điều vốn có của một webview client, nói rõ ở
  đây thay vì giấu.
- Dev bằng browser thường (không có shell Tauri) vẫn dùng localStorage
  plaintext — đó là lane dev, không phải tư thế ship.
- Quick-login (tuỳ chọn) có thể lưu mật khẩu theo profile: lane vault
  (`src/lib/vault.ts`, AES-GCM sau hash PBKDF2) không đổi bởi #78; việc nối nó
  vào layout tmath vẫn nằm trong hàng đợi.
- Để so sánh: client chính thức lưu refresh token trong Windows Credential
  Manager (DPAPI, scope user) và đã bị quan sát thấy mang credential qua bề mặt
  IPC dạng plaintext. delcc giờ đạt tư thế at-rest tương đương và công khai
  đường IPC của mình.

Giảm thiểu khả dụng hiện tại: profile có thể không token (`needsReauth`), tính
năng khoá chặn việc dùng profile sau một hash, và đăng xuất xoá session đã lưu
(blob secure store cùng các key localStorage).

Orchestration CPH không gọi mạng judge/coordinator. Code compile/debug/job
vẫn có thể dùng mạng của host; restricted Run token không phải firewall.

## Dữ liệu khác tại máy

- drafts/filters/preferences: khoá `localStorage`, toàn bộ tiền tố `delcc-`
  (drafts, preferences, sidebar, sort orders, subs filters, con trỏ profile
  đang hoạt động)
- Các bộ ca kiểm thử cục bộ nằm trong `localStorage` dạng thường, khoá
  `cph-tc:<problemCode>`, dùng chung theo mã bài giữa các giao diện và không
  tách theo tài khoản. Trình chạy cục bộ không tải chúng lên máy chủ. Đầu ra
  mong đợi rỗng khác với ca không chấm; những mục rỗng cũ cần người dùng xem
  xét có chủ đích. Xem [hướng dẫn đầu ra và nâng cấp](TESTCASE-EXPECTATIONS.vi.md).
- phục hồi bài nộp contest: `submission-intents.bin` trong secure store DPAPI trên desktop;
  source, khóa idempotency UUID, contest/bài/ngôn ngữ và participation ID được giới hạn
  bốn bản ghi và bảy ngày, lọc theo username hiện tại. Bản ghi hợp lệ ngoài giới hạn
  tuổi/dung sai đồng hồ tương lai hiện có bị loại và có thể được xóa khi đọc; ngoài
  ra chỉ xóa sau xác nhận biên nhận hoặc chủ động bỏ bản ghi. Hết hạn và bỏ bản ghi
  không thể hủy bài nộp trên máy chấm. JSON hỏng, dữ liệu quá lớn, phiên bản không
  hỗ trợ, quá số bản ghi, UUID trùng hoặc dòng không hợp lệ làm từ chối đọc và thao tác thay đổi
  tiếp theo, giữ nguyên byte đã lưu. Không thay UUID đã thuộc owner khác hoặc có
  payload gửi lại khác. Lưu lại cùng intent giữ nguyên byte ban đầu. Trình
  duyệt phát triển dùng `delcc-submission-intents-v1`
  trong localStorage. Đây là dữ liệu phục hồi nhạy cảm, không phải token, và không ghi log.
  Không tự retry. Xem [đối chiếu nhánh intent cũ](ASSESSMENT-2027-01-01-INTENTS.vi.md).
  Kho không đọc được không có reset tự động hay UI phục hồi riêng: giữ bản sao
  tệp gốc hoặc giá trị lưu trữ của trình duyệt phát triển trước khi sửa có chủ
  đích hay điều tra hỗ trợ.
- token + profile đã lưu: blob mã hoá DPAPI tại
  `%APPDATA%\vn.delcc.app\secure\*.bin` (như trên)
- Với bài dùng tệp, Run tạo thư mục riêng cho từng ca kiểm thử, tách khỏi
  bản biên dịch đã lưu. Chỉ chấp nhận tên tệp do đề bài khai báo, không
  nhận đường dẫn. Dữ liệu kiểm thử được ghi vào tệp vào; tệp ra ban đầu
  trống, được đọc qua handle gốc để chấm (giới hạn 1 MiB). Hãy ghi trực tiếp:
  Windows chặn việc thay tệp, còn Unix báo lỗi khi chấm nếu tệp bị thay.
  Giới hạn này áp dụng cho dữ liệu thu về, không phải dung lượng đĩa giữa
  hai lần kiểm tra. Nếu thiếu tên
  một bên thì dùng stdin hoặc stdout tương ứng. Trên Windows chỉ thư mục
  tạm này truyền nhãn LOW cho các tệp. Thư mục được dọn cả khi lỗi hoặc
  nhấn Dừng; tệp bị khóa hoặc ứng dụng gặp sự cố có thể để lại dữ liệu
  tạm. Chế độ gỡ lỗi không mô phỏng tệp.
- build dir CPH: temp dir từng lần chạy (`delcc-cph-*`) và thư mục build cache.
  Dọn theo ownership/thoát bình thường; crash/lỗi OS có thể để lại file, và
  code thực thi có thể ghi nơi khác. Dừng chạy gọi `taskkill.exe` bằng đường dẫn tuyệt đối từ
  `%SystemRoot%\System32` (chỉ dùng tên trần khi không lấy được biến môi trường),
  nên một `taskkill.exe` đặt cạnh app không thể che khuất nó (#154)

## Luồng điều khiển Python và giới hạn locals (cập nhật 2026-12-08)

delcc tạo wrapper trong thư mục temp của phiên để chạy bản nháp dưới `pdb`.
Stdin của chương trình là file test (`input()` không đọc pipe lệnh), còn stdout
ghi thẳng vào file output của phiên. Frame stop/locals của PDB dùng pipe stdout
của tiến trình con (`sys.__stdout__`); stderr thông thường của chương trình được
đọc riêng vào đuôi chẩn đoán có giới hạn. Nonce riêng mỗi phiên phân biệt frame
cũ hoặc vô tình trùng. Code cùng process Python có thể đọc trạng thái wrapper
và handle, nên marker này không tạo sandbox. Nonce có trong wrapper được tạo và
không phải bí mật đối với chương trình đang debug. Code cố ý có thể lấy nonce,
ghi trực tiếp vào descriptor điều khiển, giả frame stop/locals hoặc làm gián đoạn
truy vấn. Điều này có thể làm sai lệch hoặc gián đoạn chính phiên debug đó;
chuyển file wrapper không cô lập được code chạy cùng process. Giả frame không
cấp thêm quyền ngoài toàn quyền user mà chương trình đang debug đã có.
Mỗi frame stop, locals thành công hoặc locals lỗi bắt đầu bằng ký tự xuống dòng
để kết thúc phần output điều khiển đã ghi nhưng chưa xuống dòng, kể cả output
từ việc tính `repr`. Ký tự phân cách, frame và ký tự xuống dòng cuối dùng chung
một lần write Python rồi flush. Cách này tránh để rác có sẵn nuốt marker kế
tiếp; writer thù địch đồng thời vẫn có thể can thiệp. Một lần ghi text không
bảo đảm tính nguyên tử ở mức hệ điều hành cho reply có kích thước bất kỳ.
Bộ lệnh cố định là n/s/r/c và một
truy vấn locals mỗi lần dừng; không chuyển tiếp lệnh tùy ý. Binary được chạy là
Python đã qua allowlist.

**Policy PF07 là từ chối toàn bộ reply có giới hạn.** Producer chọn tối đa 200
locals và cắt `repr` của mỗi giá trị ở 2.000 ký tự trước khi mã hóa JSON. Đây là
giới hạn hàng/ký tự: escape JSON và tên biến/kiểu chưa bị chặn có thể vượt wire
budget. Reader giữ tối đa 256 KiB của mỗi dòng protocol vật lý rồi đọc bỏ phần
dư. Frame được tạo bắt đầu trên dòng riêng, tách khỏi prompt hoặc rác chưa
xuống dòng trước đó. Frame locals thiếu, sai JSON hoặc quá lớn làm cả truy
vấn trả lỗi; không công bố snapshot một phần như thành công. Reply hợp lệ,
đầy đủ còn chịu giới hạn riêng 200 hàng và 64 KiB để hiển thị; bỏ hàng sẽ đặt
`locals_truncated`. Regression producer
(`tools/audit-pdb-repros-2026-12-02.py`) chạy wrapper/lệnh hiện tại với fixture
do kiểm thử sở hữu và báo biên byte thực tế. Chỉ script này pass chưa xác nhận
Rust consumer hoặc toàn bộ ứng dụng đã hoàn tất.

## Giấy phép font của Sketch (pass #170)

Năm bộ font đi kèm tab Vẽ nháp qua @excalidraw/excalidraw (Excalifont, Nunito,
Liberation Sans, Cascadia Code, ComicShanns — byte-identical với bộ của npm package)
mang giấy phép riêng của chúng, ĐÓNG GÓI CÙNG file font từ pass #170:
`public/excalidraw/fonts/LICENSE-*.txt`. OFL-1.1 cho Excalifont (© 2024 Excalidraw),
Cascadia Code (© 2020 Microsoft Corporation), Liberation Sans (© 2007 Ascender
Corporation / Liberation Font Authors), Nunito (© 2014 The Nunito Project Authors);
MIT cho ComicShanns (© 2018 Shannon Miwa và chuỗi người sửa đổi nhúng trong font).
Dòng bản quyền được TRÍCH TỪ bảng name của chính file font (nguồn chính xác), không
phải đoán. Bản EN chi tiết: docs/THIRD-PARTY-NOTICES.md.

Gọn bundle (pass #171, lệnh của He): dist không còn hai lớp byte chết — font fallback
woff/ttf của KaTeX (WebView2 là Chromium, luôn chọn woff2; CSS build được viết lại
chỉ-còn-woff2 lúc build) và 48 chunk locale Excalidraw ngoài bề mặt ngôn ngữ của
delcc (en/vi-VN/zh-CN — loader của Excalidraw có try/catch và rơi về tiếng Anh, chọn
ngôn ngữ đã bỏ trong picker của sketch chỉ render tiếng Anh, không crash). Cả hai lần
xóa chạy trong build (plugin delcc-slim-dist trong vite.config.ts).

## Cảnh báo phụ thuộc — kết quả có ngày

Ngày 2026-12-02, npm audit production và toàn bộ dependency trên lockfile đã sửa báo **0** lỗ hổng ở mọi
mức độ. Trước sửa có **1 critical** (`cross-spawn` 7.0.6, GHSA-ghv9-86vm-4v8m) và 4 entry
low lan truyền theo chuỗi Mermaid/KaTeX. `cross-spawn` nay là **7.1.2**; override KaTeX
giải cả import root và Mermaid về **0.19.1**. npm ci riêng mới và regression Chrome
ngoại tuyến cho math/chuyển đổi Mermaid đã pass. Đây là kết quả dependency graph
có ngày, không chứng minh khả năng khai thác trước sửa, tương thích toàn bộ,
clearance advisory tương lai hay điều gì về binary phát hành riêng.

### Kết quả RustSec — 2026-12-02

cargo-audit 0.22.2 dùng database advisory checkout
`8b46c1ad6c00f8bf237b4b12a64652364eb3b2e8` (1.594 advisory), ban đầu khớp
`cookie` 0.18.2 (RUSTSEC-2026-0594) và `url` 2.5.8 (RUSTSEC-2026-0592).
Lockfile nay giải về `cookie` 0.18.3, `url` 2.5.9 và `form_urlencoded` 1.2.3
đi kèm. Quét lại báo **không có vulnerability match** cho lockfile SHA-256
`7042774f69d98e672bc7a9bd026b17d0832c2a13f6fb642fb1fad703b7a57770`.
Đây là đối chiếu lockfile/database có ngày, không phải tái hiện exploit hay
clearance mọi feature/target. Lần chạy dùng **--no-yanked**: không kiểm tra gói
bị yanked, không có nghĩa đã chứng minh chúng sạch.

Còn sáu notice:

| Loại / advisory | Package | Target đã đối chiếu |
|---|---|---|
| unmaintained / RUSTSEC-2026-0543 | chrono 0.4.45 | vắng ở hai cây normal/build đã kiểm tra; chưa quy được target khác |
| unmaintained / RUSTSEC-2024-0370 | proc-macro-error 1.0.4 | cây normal/build Linux |
| unmaintained / RUSTSEC-2026-0371 | zbus_names 4.3.5 | cây normal/build Linux |
| unmaintained / RUSTSEC-2026-0370 | zvariant 5.15.1 | cây normal/build Linux |
| unmaintained / RUSTSEC-2026-0372 | zvariant_derive 5.15.1 | cây normal/build Linux |
| unsound / RUSTSEC-2024-0429 | glib 0.18.5 (khoảng patched >=0.20.0) | cây normal/build Linux |

Không notice nào trong sáu notice trên xuất hiện ở cây dependency normal/build
đã kiểm tra của `x86_64-pc-windows-msvc`; năm notice có ở
`x86_64-unknown-linux-gnu`. Đây là dữ kiện chọn dependency, không phải kiểm tra
binary hay chạy Linux. Các notice vẫn là giới hạn bảo trì/target; không gọi là
“không còn cảnh báo RustSec” hoặc suy ra chrono thuộc một trong hai target đó.

### Bản ghi lịch sử 2026-11-01

Đây là đợt quét cũ, không xác nhận advisory hiện tại. Policy chặn high/critical
của npm production; report lỗi/không lấy được là gate thất bại. Số low/moderate
không phải baseline đã xác minh. RustSec cần quét riêng với dữ liệu advisory
mới; build/test offline không thay thế được.

Pass #117 xử lý đợt quét RustSec đầu tiên mà cây mã này từng có (cargo-audit 0.22.2,
1.395 advisory, chạy ngày 2026-11-01): `rustls-webpki` 0.103.15 → 0.103.16
(RUSTSEC-2026-0382 — việc xác minh chứng chỉ có thể chấp nhận intermediate bị thu hồi
niềm tin) và `webpki-root-certs` 1.0.9 → 1.0.11 (RUSTSEC-2026-0383 — bộ root đóng gói
sẵn tin các intermediate emSign đã bị thu hồi niềm tin). Cả hai nằm trên đường xác
minh TLS của mọi lệnh gọi HTTPS mà shell thực hiện (`reqwest` → `rustls`), nên bản
vá chạy trong binary, không chỉ trong lockfile — đã xác minh bằng `cargo tree`.
Advisory npm chuỗi dev tìm thấy trong cùng đợt quét (lỗi `server.fs.deny` của vite,
GHSA-8g5g-mxqh-grgj, mức moderate) chỉ ảnh hưởng dev-server và cũng được nâng trong
cùng pass (6.4.5). Công cụ quét được giữ lại để các pass sau chạy lại; gate npm production
vẫn là audit của CI.

## Reporting

Báo cáo tại **https://github.com/afalseskybroken/delcc/issues** — với nội dung
nhạy cảm, đánh dấu riêng tư qua form issue hoặc mở một issue công khai tối thiểu
trước và hỏi kênh riêng tư. Cách kiểm toán nhanh nhất vẫn là `git grep fetch`
cộng với đọc `src/lib/transport.ts`.

## Bất di bất dịch (lặp lại từ SUCCESSION.vi.md vì nó thuộc về đây)

1. Bề mặt mạng ở trên là đóng. Mọi thay đổi thêm lượt gọi phải cập nhật file
   này trong cùng commit.
2. Không hành vi ẩn: không thứ gì ship mà người đọc source không thấy được.
3. Khoảng trống được ghi lại, không bao giờ bị che giấu.


## Pass #159/#160 — sandbox làm run-path (sửa đổi pass #163, wave-12 W12-01/02/08)

Bước RUN của code contest không tin cậy thực thi dưới RESTRICTED token qua
launcher của delcc: intermediate tự hạ token CỦA CHÍNH NÓ (các privilege bị
xóa khỏi token, ngoại trừ `SeChangeNotifyPrivilege` đã được bật sẵn để duyệt đường dẫn;
group Administrators và NETWORK được đặt deny-only theo kiểu best-effort,
integrity level là LOW), và thư mục temp của phiên chạy mang LOW
mandatory label (góc ghi duy nhất của tiến trình sandbox). Nó là FAIL-CLOSED:
self-restriction lỗi thì run bị từ chối (launcher exit 3 kèm lý do trên stderr)
— KHÔNG có fallback về spawn thường. Ngoại lệ duyệt đường dẫn chỉ giữ quyền
đã được bật của người gọi; không bật privilege đang tắt hoặc chưa có. Ngoại lệ
này cho phép đi qua thư mục cha để đến file vốn đã được phép truy cập, không cấp
quyền đọc/ghi file và không vượt qua LOW integrity. Tắt quyền này làm lỗi truy
vấn đường dẫn cuối cùng trên Windows và gây cảnh báo khởi động của CPython
"Failed to find real location". Regression native kiểm tra privilege khác traverse
đã bị xóa và không thể bật lại, trạng thái traverse được giữ chính xác, phân giải
đường dẫn executable, LOW integrity, quyền ghi vào LOW và việc từ chối ghi vào
MEDIUM. Regression trên token bản sao đã đạt trong test Windows local. Control
Python/C++ trên binary release cũng đạt với đường dẫn thường, thư mục cha và
working directory bị chặn traversal, LOW integrity đúng và stderr được giữ.
File đích bị cấm thực thi vẫn bị từ chối; các nguyên nhân ACL/policy khác của
lỗi 5 nằm ngoài bản sửa này. Filter xóa privilege khác traverse khỏi token trước khi tạo
process con, kể cả khi delcc được khởi chạy elevated. Điều chỉnh group
Administrators sang deny-only vẫn là best-effort; chưa có runtime test với token
interactive elevated thật để xác nhận trạng thái group đó. Việc này không biến
Run thành ranh giới chống page bị chiếm. Bước COMPILE (toolchain tin cậy, đã
allowlist) và debug lane KHÔNG được bọc launcher; chúng chạy ở medium integrity
của người gọi, đúng tư thế lịch sử. Pass #166 (wave-10 S1) nói rõ hệ quả: debug lane
(`debug_start`) là **đường thực thi KHÔNG sandbox mà page chạm tới được với toàn quyền
của user** — debuggee chạy ở TOÀN quyền user (không sandbox), KHÁC với Run đã sandbox,
nên bán kính ảnh hưởng của nó LỚN HƠN một run đã sandbox chứ không bằng nhau (lối viết
"cùng bán kính ảnh hưởng như một run thường" đã lạc hậu từ khi có sandbox Run #159).
Sandbox restricted-token vì thế là **defense-in-depth riêng cho Run, KHÔNG phải ranh
giới chống page bị chiếm**: page bị chiếm không cần đánh bại nó, chỉ cần gọi debug lane.
Ranh giới page (CSP, các sanitizer, boot gate) mới là bức tường thật. Pass #163
khôi phục ranh giới này: #159–#161
đã vô tình bọc cả bước compile, làm hỏng biên dịch C++/Rust — compiler
low-integrity không ghi được file temp trung gian vào `%TEMP%` medium-integrity
của user (Windows MIC no-write-up). Công bố còn lại: deny group NETWORK là
best-effort (token logon interactive thường không mang S-1-5-2) và chỉ chặn kết
nối có xác thực — LOW integrity KHÔNG chặn lượt gọi ra ngoài với quyền của user;
response của run mang cờ `sandboxed` (true khi mọi case chạy được bọc với góc
temp đã gán nhãn) để chẩn đoán; solve view hiển thị trạng thái sandbox dưới dạng
thông tin.

  **SỬA CHỮA VỀ NHÃN (pass #186, điều tra wave-16):** `label_dir_low` từng truyền con trỏ security descriptor vào chỗ của con trỏ SACL — lệnh gán nhãn rất có thể đã thất bại trên mọi run từ #159, và tuyên bố “corner được gán nhãn” của #159–#181 là SAI trong thực tế (miss của chính auditor ở wave-10, tự công bố). #182 sửa lệnh gọi API; #186 phát hiện route đã sửa vẫn lỗi (ERROR_NO_TOKEN 1008 — ghi SACL sau khi tạo cần SeSecurityPrivilege mà tiển trình thường không có) và thay bằng đường không cần ưu quyền được tài liệu hóa: thư mục session được TẠO kèm nhãn LOW (`create_dir_low`, nhãn nằm trong security attributes của lệnh tạo), test presence (`icacls` read-back) ghim nó trong CI, và lỗi gán nhãn giờ nêu rõ lỗi OS trong spawn_err của run.

## Consent toolchain & debugger — phần còn lại công khai (pass #163, wave-12)

Mô hình consent confirm-once (toolchain đặt sẵn, debugger PATH, override Settings) là
mô hình **trust-on-first-use, theo chuỗi đường dẫn**. Giới hạn của nó, nói rõ:

- **Consent đi theo đường dẫn, không theo file (W12-15).** Chấp nhận và từ chối được ghi
  theo chuỗi đường dẫn trong các set `confirmed_fixed` / `refused_fixed` dùng chung, cho
  CẢ compiler lẫn debugger (`consent_debugger`). Không ghim danh tính file (hash,
  size+mtime, hay signer). Hai hệ quả: một file đã confirm có thể bị **tráo** (cùng đường
  dẫn, byte mới) và chạy mà không hỏi lại; và một đường dẫn đã confirm là *compiler* được
  tự động chấp nhận là *debugger*. Ranh giới nó đứng sau: kẻ tấn công local ghi đè được
  toolchain đã confirm thì đã có quyền ghi vào thư mục toolchain của bạn — đúng ranh giới
  mọi client local (cả của mình lẫn chính thức) đang đứng sau. Việc ghim nội dung nằm
  trong hàng đợi.
- **Follow symlink trong lớp user-tin-cậy (W12-13).** Từ chối reparse-point C5
  (`symlink_metadata`, không bao giờ follow symlink) phủ các gốc discovery kẻ tấn công
  đặt được: glob fixed-root, quét extension VS Code, `walk_find`, *detection* Java
  sibling, và fpc. Nó cố ý KHÔNG phủ `resolve_in_path` (phân giải PATH), kiểm tra
  `is_file` của override Settings, Java sibling lane run, hay `find_gdb` — các chỗ đó
  follow symlink vì entry PATH hợp lệ (`python3` → `python3.12`) và override user đăng ký
  VỐN là symlink; từ chối chúng sẽ hỏng detection và việc ghim thực thi #163. Một symlink
  đặt trong thư mục PATH hoặc đăng ký làm override do đó có thể chuyển hướng sang
  executable khác; cả hai là input user kiểm soát, không phải fixed-root kẻ tấn công đặt được.
- **Coalescing dialog và cooldown (W12-14).** Detection tuần tự hoá trên một async gate
  (`detect_gate`) giữ xuyên suốt dialog planted-candidate — coalescing có chủ đích để các
  detection đồng thời không hỏi trùng hay spawn-storm; một câu trả lời chậm chặn các
  detection khác tới khi nó xong. Dialog override Settings do page điều khiển
  (`cph_set_override`) bị chặn nhịp bằng cooldown trong bộ nhớ (2 s toàn cục, 5 s mỗi
  đường dẫn, tối đa 128 đường dẫn được theo dõi, cũ nhất bị loại) để page không thể mở mỗi
  lệnh gọi một modal. Cooldown bị quên khi restart; consent thì không. Từ chối override cố
  ý KHÔNG sticky — đăng ký lại override là lối thoát đổi ý của user (từ chối
  planted-candidate THÌ sticky).
- **Hàng đợi event debugger (W12-19).** Hàng đợi event gdb mỗi phiên bị chặn ở 512 record,
  drop-oldest — chặn theo SỐ LƯỢNG (mỗi record ≤ line cap 256 KiB, nên ~128 MiB trường hợp
  xấu nhất dưới một debugger đã approve bị hỏng). Pass #163 sửa desync: `wait_stopped` giờ
  drain tới `*stopped` kế tiếp, bỏ qua các notification `=thread-*` / `=library-loaded` /
  `*running` mà `transact` xếp hàng, thay vì đưa `snapshot` record đầu tiên bất kỳ loại
  nào. Phần còn lại: một trận lụt >512 event trong một transaction vẫn có thể loại
  `*stopped` trước khi nó được tiêu thụ; wait khi đó timeout trung thực (một step lỗi,
  không phải desync). Hàng đợi theo byte-budget nằm trong hàng đợi. Mô hình đe doạ xuyên
  suốt là một debugger đã được approve — tin cậy để chạy code của bạn.

Xem [cập nhật tự động](AUTOMATIC-UPDATES.vi.md) về tùy chọn mặc định tắt, chữ ký và cài khi thoát.

## Điều chỉnh sau đánh giá ngày 30/12/2026

Bộ tải ảnh hồ sơ tắt proxy tự động để kết nối đúng địa chỉ DNS đã kiểm tra.
Mạng bắt buộc proxy có thể không tải ảnh. Đọc avatar qua trang công khai chỉ
nhận đường dẫn `/user/` sau chuẩn hóa. Liên kết hồ sơ hiện đầy đủ địa chỉ,
cần xác nhận hệ thống trước khi mở máy chủ HTTPS bất kỳ trong trình duyệt.
Liên kết OAuth và bộ cài vẫn giữ danh sách máy chủ riêng. Nội dung đa phương
tiện hồ sơ vẫn tải tự động, bên thứ ba có thể thấy IP; tải theo thao tác người
dùng còn là tính năng tùy chọn chưa triển khai.

Mỗi phiên gỡ lỗi cần xác nhận hệ thống trước khi biên dịch hoặc chạy. Bộ biên
dịch và gỡ lỗi vẫn có toàn quyền người dùng. Bản chạy thật ngoài Windows từ
chối nếu không có xác nhận hệ thống; kiểm thử dùng triển khai không tương tác
riêng. Run Windows hạn chế ghi tệp, vẫn đọc tệp và truy cập mạng được. Chỉ
truyền các biến môi trường phục vụ runtime và đường dẫn đã nêu; biên dịch và
gỡ lỗi giữ môi trường thường. Đây không phải AppContainer. Bản ghi mật khẩu
và khóa mới dùng 600.000 vòng PBKDF2-SHA256; bản ghi cũ hợp lệ dùng số vòng
đã lưu để duy trì tương thích.

## Media và xác nhận — 31/12/2026

Cài đặt có tùy chọn hỏi trước khi tải media: ảnh đề bài và nội dung hồ sơ hiện
nút ghi host, Gravatar dùng chữ cái đầu. Xử lý nguồn ảnh/video trong template
chưa gắn DOM ngăn request thoáng qua. Mặc định vẫn tải tự động. Lựa chọn áp dụng
cho trang mở mới; host được người dùng yêu cầu tải vẫn thấy IP.

Mỗi lần đổi tùy chọn cập nhật tự động cần xác nhận native mặc định Không.
Tệp đích không ghi được bị phát hiện trước khi tải. Lỗi cài qua lúc thoát
được giữ và hiện trong Cài đặt lần mở tiếp, chờ người dùng chọn thử lại.
