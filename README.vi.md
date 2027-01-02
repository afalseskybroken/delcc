# delcc — client độc lập, minh bạch cho TMATH

> *"and in that light, I find deliverance"*
[![CI](https://github.com/afalseskybroken/delcc/actions/workflows/ci.yml/badge.svg)](https://github.com/afalseskybroken/delcc/actions/workflows/ci.yml)
>
> *— và trong ánh sáng ấy, tôi tìm thấy sự giải thoát*

Đây **không phải** sản phẩm của TMATH. delcc là một client desktop độc lập cho
sàn lập trình thi đấu TMATH (`oj.tmathcoding.vn`), ra đời vì client chính thức
là closed-source và một bộ phận người dùng muốn có thứ gì đó họ đọc được, kiểm
toán được, tự sửa được. Thao tác với sàn dùng API công khai đã được tài liệu
hoá; các yêu cầu khác phục vụ nội dung hồ sơ và cập nhật GitHub. Không có telemetry hay analytics. Toàn bộ các
lượt gọi mạng mà delcc có thể thực hiện được liệt kê trong
[SECURITY.vi.md](docs/SECURITY.vi.md); danh sách đó chính là lời cam kết.

Các hướng dẫn kỹ thuật bên dưới có bản tiếng Việt: [ARCHITECTURE.vi.md](docs/ARCHITECTURE.vi.md)
· [BUILDING.vi.md](docs/BUILDING.vi.md) · [SECURITY.vi.md](docs/SECURITY.vi.md) ·
[SUCCESSION.vi.md](docs/SUCCESSION.vi.md). Bản gốc tiếng Anh luôn là bản chuẩn khi
mâu thuẫn.

## Bản đồ tài liệu

| Tài liệu | Nội dung |
|---|---|
| [ARCHITECTURE.vi.md](docs/ARCHITECTURE.vi.md) | Kiến trúc: transport, định danh, shell tmath, trình chạy CPH, phương pháp luận |
| [BUILDING.vi.md](docs/BUILDING.vi.md) | Công cụ build theo từng nền tảng, bộ test, nghi thức phát hành |
| [SECURITY.vi.md](docs/SECURITY.vi.md) | Toàn bộ bề mặt mạng, dữ liệu lưu trữ tại máy, các điểm yếu đã biết |
| [SUCCESSION.vi.md](docs/SUCCESSION.vi.md) | Bàn giao maintainer: thứ tự đọc, những điều bất di bất dịch |
| [DISTRIBUTED.vi.md](docs/DISTRIBUTED.vi.md) | Đóng góp tài nguyên tính toán hoặc mã qua PR, worker và giới hạn vận hành |
| `todo.md` / `states.md` | Nhật ký dự án — mọi pass từ đầu đến nay, và trạng thái tính năng *(của maintainer, cố ý không nằm trong repo công khai — xem [PUBLISH.md](docs/PUBLISH.md))* |
| [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md) | Cách build, chạy gate, và đưa thay đổi vào — prefix commit, bộ test, tóm tắt doctrine |
| [AGENTS.md](AGENTS.md) | Chỉ thị cố định cho coding agent làm việc trên delcc |

## Các "tree" (layout)

delcc khởi động một trong ba layout (`src/main.ts`):

- **tmath** (`src/tmath/`) — giao diện mặc định cho người dùng. Bố cục theo
  client chính thức, với các khác biệt được công bố bên dưới.
- **baseplate** (`src/main.ts`) — giao diện tab gốc; chọn tường minh khi build.
- **wip** (`src/main.ts`) — bản thử nghiệm UI gốc sớm; giữ để tham chiếu.
  Một nhánh UI gốc hoàn toàn được dự tính — xem SUCCESSION.md.

## Chạy nhanh

```
cd delcc              # thư mục clone mang tên repo
npm ci
npm run dev          # chỉ frontend, chạy trên trình duyệt thường
npm run tauri dev    # shell desktop đầy đủ (cần Rust — xem BUILDING.md)
npm run tauri build  # bundle phát hành (MSI/NSIS trên Windows)
```

Layout mặc định là `tmath`. Hai layout cũ `baseplate` và `wip` cần được chọn
tường minh qua `DELCC_LAYOUT`. Settings có tùy chọn
[cập nhật tự động](docs/AUTOMATIC-UPDATES.vi.md), mặc định tắt.

Browser thuần dùng `fetch` trong giới hạn CORS của server. Shell desktop cung cấp proxy native, DPAPI và trình chạy CPH cục bộ. Toàn bộ gate/build cần Node 22 LTS ≥ 22.13.0 (hoặc Node ≥ 24.0.0), cộng Rust ≥ 1.90.0.

Run cục bộ, biên dịch/kiểm tra cú pháp, gỡ lỗi và đăng ký toolchain hiện cần
phê duyệt native trên Windows. Bản Linux và macOS dùng được giao diện sàn và
công cụ ngoại tuyến, nhưng các thao tác thực thi và đổi toolchain này bị từ
chối khi không có host phê duyệt native. CI Linux cấp quyền tường minh cho
fixture nội bộ của riêng nó; test đạt không bật thực thi trong bản production.
Metadata uncertainty công khai/bài tập có store native portable có chủ đích;
lưu credential và phục hồi contest chứa source nguyên bản vẫn cần Windows
DPAPI. Store portable không bỏ các giới hạn nền tảng hiện có đó. Restart bản
đã cài và GUI macOS vẫn cần kiểm chứng riêng; xem
[đánh giá uncertainty](docs/ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md).

## Kiểm tra bản tải về

Trước khi chạy `delcc.exe`, đối chiếu SHA-256 đầy đủ với `hash.txt` của đúng bản phát hành. Hash chứng minh byte khớp bản ghi; nó không tự xác thực nhà phát hành. Chưa cấu hình chữ ký publisher Windows (Authenticode). Bản `v0.3.64a-alpha` đã xác minh có chữ ký updater tách rời ràng buộc phiên bản và provenance GitHub có ràng buộc. Bản tải `v0.3.62a-alpha` ngày 11 tháng 12 có trước hỗ trợ updater và cần cập nhật thủ công. Xem [hướng dẫn kiểm tra](docs/RELEASE-VERIFICATION.vi.md) và giới hạn bằng chứng nguồn/build ở đó.

## Tính năng hiện có (v0.3.65a-alpha)

Mã nguồn hiện tại là **0.3.65-alpha, chưa phát hành**. Bản sửa chỉ cho phép
phiên sở hữu hiện hành hiển thị lỗi phục hồi contest đến muộn; xem
[phân xử sau phát hành](docs/ASSESSMENT-2027-01-02-W2.vi.md).

Prerelease Windows x64 đã xác minh là v0.3.64a-alpha; xem
[biên nhận phát hành ngày 2 tháng 1](docs/RELEASE-2027-01-02.vi.md) để biết
commit nguồn đầy đủ, đúng tệp tải, chữ ký và bằng chứng build.
[Mục lục kiểm toán](docs/AUDITS.vi.md) ghi các bản sửa nguồn và bằng chứng còn
thiếu, gồm [đánh giá tình trạng chưa rõ kết quả nộp bài](docs/ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md).
Các asset v0.3.63a-alpha trước đó được giữ nguyên.
Xem [đáp án testcase cục bộ cũ](docs/TESTCASE-EXPECTATIONS.vi.md) trước khi
dùng lại đáp án trống đã lưu để chấm điểm.

Đăng nhập (+ luồng Google) → thi → workspace → bài tập → nộp bài → poll kết
quả; bảng xếp hạng, bộ lọc bài nộp, tài khoản, cài đặt; CPH biên dịch/chạy cục
bộ với giới hạn theo từng test; multi-profile quick-login với silent refresh;
i18n (EN / VI / ZH). Giao diện dịch các lỗi API thường gặp; lỗi lưu trữ và
hạ tầng khác vẫn có thể kèm thông báo chẩn đoán bằng tiếng Anh.

Công cụ ngoại tuyến (chỉ cục bộ, không gì rời máy): máy tính với đồ thị f(x) —
thu phóng bằng lăn chuột/chụm ngón tay hoặc các nút +/−/⟲, kéo để di chuyển, số trục
luôn cùng cỡ chữ; byte & mã hóa với trình soạn hex tự tách cặp mỗi 2 ký tự hex
khi bạn gõ; tab đồ thị (bố cục đồ thị thuật toán) với zoom bằng lăn chuột, pan
hai ngón, và nút đặt lại một chạm — kéo node vẫn đúng ở mọi mức zoom; và vẽ
nháp lưu cục bộ (Excalidraw).

## Hợp đồng API

delcc coi hợp đồng API được tài liệu hóa là chuẩn và không tự đặt endpoint
cho sàn. Các yêu cầu gồm thao tác đọc và thay đổi do người dùng yêu cầu, chẳng
hạn nộp bài. Checklist và bản máy nằm trong workspace của maintainer; tài liệu
tham chiếu công khai là OpenAPI của sàn:

- `https://oj.tmathcoding.vn/api/v3/openapi.json` — tài liệu OpenAPI của chính sàn, công khai
- `../docs/api-docs.md`, `../tools/openapi-frontend.json` — bản mirror riêng (maintainer workspace)
- `../delcc/index.html` — tham chiếu PoC (giữ lại, không import)

## Giao diện và màu sắc

Settings của layout `tmath` có chế độ sáng, tối, theo hệ thống; màu nền và màu
nhấn tùy chọn; nút đặt lại riêng về màu mặc định của theme; và tùy chọn bật/tắt
chuyển động. Người dùng cũng có thể chỉnh tỷ lệ giao diện, phông và cỡ chữ của
đề bài/trình soạn thảo. Đây là các tính năng bổ sung của delcc, không chứng minh
giao diện giống hoàn toàn Official. Xem `src/tmath/settings.ts`, `preferences.ts`
và `tmath.css` để biết phần triển khai của layout này.

## Kiểm toán

Các phiên kiểm toán độc lập bằng mô hình ngôn ngữ rà soát cây mã; từng phát hiện
được đối chiếu với mã nguồn và sửa trước khi phát hành. Lịch sử kiểm toán, những
điểm từng bị bỏ sót và các giới hạn đang được công bố nằm trong
[docs/AUDITS.vi.md](docs/AUDITS.vi.md).

## thông báo

- **Ghi công trình soạn đồ thị (pass #109).** Tab đồ thị là bản nhúng offline của
  **[Another Graph Editor](https://github.com/anAcc22/another_graph_editor)** (MIT) —
  chính ứng dụng mà công cụ đồ thị của client chính thức tải ("Đang mở Another Graph Editor…").
  Đóng gói tại một commit upstream cố định, tắt service-worker; ghi chú tại
  [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md). Wrapper cytoscape của pass #108
  được loại bỏ bởi việc thay này (chỉ là glue thừa khi đã tìm ra nguồn gốc thật).
- **Ghi công tab vẽ nháp (pass #112).** Tab vẽ nháp mount **[Excalidraw](https://github.com/excalidraw/excalidraw)** (MIT) — thư viện mà Vẽ nháp của client chính thức tải — dưới dạng React component lười trong bảng công cụ; scene lưu cục bộ. Ghi chú tại [docs/THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md).
- **Không phải sản phẩm của TMATH.** delcc là client cộng đồng độc lập;
  "TMATH" và client chính thức thuộc về chủ sở hữu tương ứng. delcc không
  ship bất kỳ code/asset chính thức nào (API nó gọi là API công khai, đã tài liệu hoá).
  Icon cửa sổ của pass #135 từng là mark của client chính thức và đã được REVERT ở
  pass #137 (wave-5 M2): icon của riêng delcc quay lại, bộ trích chỉ còn nằm trong
  kho lưu trữ riêng ngoài repository.
- **Giống thiết kế — nói thẳng.** delcc gần như 100% không chứa code nguồn đóng.
  Layout `tmath` cố ý theo ngôn ngữ thiết kế của client chính thức — dưới nguyên
  tắc "port trung thực": hiện thực của riêng mình, tham chiếu quan sát carve cho
  các câu hỏi parity, không có source hay asset chính thức nào trong repo (ngoại lệ
  icon của pass #135 đã được revert ở pass #137 theo wave-5 M2).
- **Shim X-Client-Version.** `src/lib/api.ts` gửi phiên bản tương thích riêng
  với phiên bản của delcc. `syncClientVersion()` ưu tiên `required_version`
  trong feed chính thức, chấp nhận các trường dự phòng được hỗ trợ và giữ giá
  trị hiện có nếu đồng bộ thất bại. Các lần probe trước từng ghi nhận cơ chế
  chặn theo phiên bản; chúng không chứng minh mọi route hiện tại đều áp dụng.
  Header tương thích này không chứng minh sự chấp thuận chính thức, quyền sử
  dụng client bên thứ ba hay miễn trừ chính sách của server.
- **Thi đấu và thi có giám sát**: đừng dùng delcc trong kỳ thi có điểm, có xếp
  hạng, có giám sát, hoặc bị theo dõi dưới bất kỳ hình thức nào trừ khi ban tổ
  chức cho phép rõ ràng client bên thứ ba. Client chính thức gắn cả khối máy giám
  sát thi (clipboard, fullscreen, khoá máy); delcc cố ý không ship gì trong số
  đó — hãy đọc đó là ranh giới, không phải lời mời.
## giấy phép

**PolyForm Noncommercial 1.0.0** (`SPDX: PolyForm-Noncommercial-1.0.0`, toàn văn
trong [LICENSE](LICENSE)) — chọn có chủ đích, không phải mặc định:

- **Bạn được**: sử dụng, nghiên cứu, sửa đổi, phân phối lại, chạy ở bất cứ đâu —
  cho mọi mục đích *phi thương mại*. Dùng trong trường học, CLB, cá nhân, cộng
  đồng sàn thi đấu: đều ổn, không cần xin phép. PolyForm viết riêng cho phần
  mềm và có điều khoản cấp bằng sáng chế rõ ràng (giấy phép CC cũ không có).
- **Bạn không được**: thương mại hoá (bán, đóng gói vào sản phẩm có phí, vận hành
  chủ yếu vì lợi thế thương mại).
- **Nói thẳng về khác biệt so với CC BY-NC-SA 4.0 cũ**: PolyForm NC **không có
  mệnh đề ShareAlike** — fork không bị buộc phải công khai thay đổi của mình
  (nhưng vẫn phải phi thương mại và mang các notice của giấy phép này). Ràng
  buộc không-thương-mại-hoá — bản sắc thật của dự án — giữ nguyên; tính "fork
  buộc phải mở" là một đánh đổi được ghi lại ở đây, không giấu. Những gợi ý
  trước đây về họ giấy phép khác không phải kế hoạch chuyển đổi đã được thông
  qua; thay đổi giấy phép cần quyết định tường minh của maintainer.
- **Nói thẳng**: đây là *source-available*, không phải open source theo OSI —
  định nghĩa OSI cấm giới hạn lĩnh vực sử dụng, còn giới hạn không-thương-mại hoá
  chính là điểm của dự án này.
- **Lối thoát**: bản quyền thuộc về maintainer, người có thể cấp lại giấy phép
  cho các phiên bản tương lai; đóng góp được nhận theo cùng giấy phép.

Required Notice: Copyright afalseskybroken and delcc contributors (https://github.com/afalseskybroken/delcc)

## versioning (luật của He — LLM, đọc trước khi đụng vào phiên bản)
`v[BREAKING].[NON_BREAKING].[TWEAK][MATURITY]`
- `BREAKING` giữ nguyên **0 cho đến bản Stable đầu tiên** — không được nâng lên 1 trước đó.
- `MATURITY`: `a` = alpha, `b` = beta, bỏ trống = stable. Các hậu tố khác sẽ đến sau.
- Ví dụ: `v0.2.1a` = vẫn pre-stable, đợt non-breaking thứ 2, tweak thứ 1, alpha.
- **Hai cách viết là chủ đích** (LLM: đừng "sửa" cái này thành cái kia):
  - Tên release phía người dùng giữ nguyên luật: `delcc-v0.2.1a-alpha`
    (đuôi `-alpha` là tag kênh trên thư mục/zip artifact).
  - Trường máy (package.json / Cargo.toml / tauri.conf.json) cần semver nghiêm ngặt,
    nên mang `0.2.1-alpha` — cùng một phiên bản, maturity viết đầy đủ.
    Cargo từ chối thẳng `0.2.1a-alpha`; một build "thành công" với chuỗi đó là
    false positive do exit code bị pipe nuốt mất.
- Sổ cái release nằm ở `todo.md` (pass entry) và `../ship-staging/`.

Xem [cập nhật tự động](docs/AUTOMATIC-UPDATES.vi.md) về tùy chọn mặc định tắt, chữ ký và cài khi thoát.
