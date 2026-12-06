# SUCCESSION.vi.md — nếu bạn đọc dòng này sau khi maintainer rời đi

File này tồn tại cho ngày người xây nên delcc tốt nghiệp và đi tiếp. Một dự án
như thế này chết khi câu chuyện chỉ sống trong một cái đầu. Mọi thứ quan trọng
đã được viết ra tại đây và tại các file mà nó trỏ tới. Nếu có thứ gì chưa được
viết ra, hãy coi nó như chưa tồn tại — và sửa bằng cách viết nó ra. Bản gốc
tiếng Anh: [SUCCESSION.md](SUCCESSION.md).

## delcc là gì, trong một đoạn

delcc là một client desktop độc lập, có thể kiểm toán, cho sàn lập trình thi
đấu TMATH (`oj.tmathcoding.vn`). Nó dùng API công khai đã được tài liệu hoá
của sàn và các dịch vụ mạng bổ sung được liệt kê trong SECURITY.vi.md. Không
telemetry, analytics hay crash reporting. Danh mục mạng là hợp đồng.
[SECURITY.vi.md](SECURITY.vi.md)

Nó ra đời vì
client chính thức là closed-source, và một bộ phận người dùng muốn có thứ gì đó
họ đọc được, kiểm toán được, tự sửa được. Nó bắt đầu như một thí nghiệm giảm
thiểu nhỏ rồi muốn tuyết lở. Đó là toàn bộ câu chuyện — bạn không mất gì khi
bắt đầu từ đây.

## Thứ tự đọc cho maintainer mới

1. [README.vi.md](../README.vi.md) — đây là gì, chạy thế nào, luật versioning.
2. [ARCHITECTURE.vi.md](ARCHITECTURE.vi.md) — các mảnh ghép và lý do chúng vậy.
3. [BUILDING.vi.md](BUILDING.vi.md) — toolchain, ghi chú theo nền tảng, gate phát hành.
4. [SECURITY.vi.md](SECURITY.vi.md) — hợp đồng client trung thực và threat model hiện tại.
5. Lịch sử Git, pull request và [AUDITS.vi.md](AUDITS.vi.md) — các thay đổi,
   adjudication và giới hạn kiểm chứng đã công bố.
6. [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md) và [AGENTS.md](../AGENTS.md) — hướng
   dẫn đóng góp và hướng dẫn agent, cùng các gate thực thi trong
   [workflow CI](../.github/workflows/ci.yml).
7. Đặc tả OpenAPI trực tuyến là hợp đồng API công khai, chỉ đọc.
   [OpenAPI](https://oj.tmathcoding.vn/api/v3/openapi.json)

Sổ cái `todo.md`, `states.md` và các bản sao API
(`../docs/api-docs.md`, `../tools/openapi-frontend.json`) của maintainer là tài
liệu bàn giao riêng, tuỳ có sẵn. Clone mới chứa các nguồn công khai ở trên. Ghi
các quyết định cần thiết cho người kế nhiệm vào commit, PR và tài liệu công khai
sau khi bỏ chi tiết workspace riêng.

## Các tree (layout)

- **tmath** (`src/tmath/`) — nhánh parity, nhánh người dùng đang chạy. Phản
  chiếu kiến trúc thông tin và ngôn ngữ thị giác của client chính thức để việc
  chuyển qua lại giữa hai bên không tốn công sức. Nơi hành vi chính thức quan
  trọng (avatar, luồng contest, deadline), delcc khớp hành vi quan sát được;
  lý do của từng hành vi được khắc vào comment trong code.
- **baseplate** (`src/main.ts`, layout `baseplate`) — UI tab gốc ổn định. Giữ
  nó sống; đó là phương án dự phòng khi nhánh parity trôi.
- **wip** (`src/main.ts`, layout `wip`) — bản thử nghiệm sớm của home grid gốc.
  Giữ để tham chiếu.
- Một UI gốc hoàn toàn được dự tính: một tree nơi maintainer thoát khỏi ràng
  buộc parity. Chưa có gì stage; khi nó tồn tại, hãy tài liệu hoá tại đây.

## Bất di bất dịch

Đây là bản sắc của dự án. Một successor phá những điều này đã fork nó về mặt
tinh thần, bất kể repo ghi gì:

1. **Không telemetry. Mãi mãi.** Bề mặt mạng trong SECURITY.vi.md là đóng. Mọi
   thay đổi thêm lượt gọi mạng phải cập nhật file đó trong cùng commit.
2. **Không hành vi ẩn.** delcc chỉ làm những gì người dùng đọc được trong source
   và trong hợp đồng API. Không endpoint chui, không tính năng stealth.
3. **Trung thực về khoảng trống của chính mình.** Điểm yếu đã biết được tài liệu
   hoá (xem SECURITY.vi.md — ví dụ token tại máy), không bị che. Một client
   user-first phải chỉ cho người dùng biết xác chết chôn ở đâu.
4. **Luật versioning** trong README.md, gồm luật hai cách viết và cảnh báo
   pipe-eaten-exit. Nó tồn tại vì từng bị vi phạm và phí mất một đêm.
5. **Giấy phép**: PolyForm Noncommercial 1.0.0 (pass #75, trước đây là
   CC BY-NC-SA 4.0) — chỉ phi thương mại, viết riêng cho phần mềm, có điều khoản
   sáng chế rõ ràng. Nói thẳng: PolyForm không có ShareAlike, nên fork được phép
   đóng thay đổi của mình (vẫn phải phi thương mại); tính "fork buộc mở" của CC
   SA cũ không còn. Nếu cần lại tính đó, hướng revisit đã định là họ Fair Core.
6. **Bản ghi thay đổi.** Ghi thay đổi, lý do, commit nguồn và các kiểm tra
   liên quan trong commit và PR. Maintainer còn giữ sổ cái `todo.md` riêng với
   hash bản build và bối cảnh tại máy.

## Nghi thức phát hành (như đã thực hành)

1. Ghi phạm vi release và commit nguồn đầy đủ trong PR hoặc release notes.
   Maintainer có thể lưu thêm entry sổ cái riêng.
2. Chạy các gate hiện hành và giữ exit code thật.
   [BUILDING.vi.md](BUILDING.vi.md)
3. Bump cả bảy nơi mang version theo luật hai cách viết.
4. Stage binary, README song ngữ, zip và hash SHA-256 đầy đủ. Ghi phiên bản công
   cụ và kiểm tra hỗ trợ các tuyên bố về artifact.
   [RELEASE-VERIFICATION.vi.md](RELEASE-VERIFICATION.vi.md)
5. Công bố release đã được cho phép theo quy trình đóng góp hiện hành, cập nhật
   tài liệu tính năng hoặc giới hạn khi nội dung tương ứng thay đổi.
   [CONTRIBUTING.vi.md](../CONTRIBUTING.vi.md)

## Về nguồn gốc (để có bối cảnh, không để khoe)

Người dùng client chính thức mệt mỏi; không ai chịu viết phương án thay thế.
Tác giả delcc là một trong những người dùng đó, bắt đầu bằng một thí nghiệm giảm
thiểu, có được OpenAPI spec, và build ra ngoài. Dọc đường dự án tích luỹ một
phương pháp: quan sát hành vi thật, tài liệu hoá nó, hiện thực nó một cách sạch
sẽ against hợp đồng công khai, viết lý do vào code nơi người sau tìm thấy được.
Phương pháp đó — không phải tính năng nào cả — mới là thứ đáng được kế thừa.

## Nếu maintainer biến mất ngày mai

Bạn có thể fork delcc theo **PolyForm Noncommercial 1.0.0** cho các mục đích
được giấy phép cho phép. Giấy phép có hạn chế về mục đích phi thương mại và
nghĩa vụ giữ thông báo. Bên cấp phép có thể cấp giấy phép khác, và PolyForm
không yêu cầu công bố source của fork. Khả năng kiểm tra source công khai có
được nhờ việc công bố repository này. Văn bản giấy phép quy định các quyền.
[LICENSE](../LICENSE)

Dùng thứ tự đọc công khai ở trên để xác định source hiện tại và công việc còn
mở. Ghi thay đổi và kết quả kiểm chứng trong commit và PR để maintainer sau có
thể tiếp tục từ lịch sử đã công bố.

Về dòng epigraph trong README — *"and in that light, I find deliverance"*: đó
của người sáng lập, mượn từ một thứ họ từng yêu, được giữ lại vì nó hợp. Bạn
được phép giữ nó, hay thêm dòng của riêng bạn bên dưới. Sự kế thừa cũng là cái
đó.
