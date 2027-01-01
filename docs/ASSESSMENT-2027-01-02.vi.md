# Phân xử đợt kiểm toán ngày 2 tháng 1 năm 2027

*English: [ASSESSMENT-2027-01-02.md](ASSESSMENT-2027-01-02.md).*

Đợt kiểm toán độc lập mới xem xét mã nguồn
8ff6de1ee01081d390460bfb716ab4a56a29a704 sau
[bản sửa độ bền của cảnh báo kết quả nộp chưa rõ](ASSESSMENT-2027-01-01-UNCERTAINTY.vi.md)
và [đợt đối chiếu tài liệu công khai](DOCUMENTATION-REVIEW-2027-01-02.vi.md).
Kết luận chính có cơ sở: ba yêu cầu sửa chặn trước đó đã được giải quyết trong
mã nguồn và trong phạm vi fixture đã chạy. Đợt kiểm toán mới không xác lập lỗ
hổng ứng dụng mức Critical/High hay lỗi ứng dụng mới đủ để chặn. Báo cáo chỉ ra
đúng việc gán sai nguồn văn bản thông báo phông và thiếu biên nhận công khai
cuối cùng về xuất bản. Lượt tự rà soát riêng còn tìm và sửa một cập nhật trạng
thái inline đã lỗi thời sau khi phiên tài khoản được thay.

Đợt này sửa các khẳng định trên, bổ sung toàn văn giấy phép JetBrains cạnh tệp
mà không đổi byte phông, ghi nguồn sao chép trực tiếp đã kiểm chứng, và giữ mở
các nhánh lịch sử/runtime chưa được chứng minh. Mã nguồn vẫn là
**0.3.64-alpha, chưa phát hành**. Đợt này không tạo executable, tag hay Release
mới. Binary đã cài không tự nhận bản sửa chỉ vì mã nguồn được cập nhật.

## Sổ phân xử

| ID | Quyết định và phạm vi hiện tại | Mức độ / ưu tiên / công sức |
| --- | --- | --- |
| CHECK-1 | Chấp nhận bản sửa trước: fixture của disposer thật có và đếm việc hủy đăng ký cảnh báo kết quả chưa rõ. | Medium về độ tin cậy kiểm chứng / P1 / Small |
| PERSIST-1 | Chấp nhận bản sửa trước: cả hai dấu hiệu ngữ cảnh native chọn backend native cố định; mất bridge từ đầu hoặc về sau không chuyển sang lưu trên browser. | Low về quyền riêng tư có điều kiện; Medium về tính toàn vẹn khôi phục / P2 / Small |
| PERSIST-2 | Chấp nhận bản sửa trước: preflight bắt buộc cho bài công khai/bài tập có backend metadata native rõ ràng, độc lập với hỗ trợ DPAPI cho thông tin đăng nhập/mã nguồn. | Medium về tương thích / P1 / Medium |
| SEC-R3 | Giữ kết luận đã đóng: xóa thông tin đăng nhập bám theo chủ phiên thực tế đã chụp dù các thao tác hồ sơ WIP chồng lấn. | Trước đây Low về bảo mật / Medium về vòng đời / P2 / Small; không có bản sửa mới |
| AWAIT-STATUS-1 | Tự rà soát xác nhận và sửa việc vẽ trạng thái cũ sau khi chờ ghi dữ liệu và thay phiên. | Low về độ tin cậy UI / P3 / Small |
| DOC-R1 | Chấp nhận và sửa: bổ sung biên nhận xuất bản/CI đúng mã nguồn của đợt trước, liên kết từ điều hướng hiện tại. | Low về độ tin cậy tài liệu / P3 / Small |
| DOC-R2 | Chấp nhận và sửa: tách byte phông lấy từ npm với văn bản thông báo được bổ sung riêng tại repo trong cả hai ngôn ngữ. | Low về độ chính xác ghi nguồn / P2 / Small |
| ASSET-JETBRAINS | Đóng một phần: xác lập byte sao chép từ AGE và cung cấp toàn văn OFL cạnh phông; chuỗi tác giả/biến đổi trước đó còn mở. | Medium về nguồn gốc / P2 / Small–Medium |
| ASSET-LIBERATION | Xác lập nguồn sao chép trực tiếp; điều khoản lịch sử/phép biến đổi chính xác và sự không khớp thông báo còn mở. | Medium về nguồn gốc / P2 / Medium |
| AGE-REGEN | Chấp nhận là việc bảo trì tồn tại từ trước và đã công bố; patch chọn lọc không phải công thức tái tạo đầy đủ. | Low–Medium về khả năng truy vết / P2 / Medium |

## Các bản sửa trước được chấp nhận và bản sửa mã bổ sung

**CHECK-1** [closed-at-source-and-fixture] [severity:Medium-verification]
[P1] [effort:Small]. Disposer production thêm đúng phụ thuộc để hủy đăng ký,
nhưng fixture trích xuất ban đầu thiếu binding tương ứng. Fixture đã sửa cung
cấp callback có bộ đếm, xác nhận chỉ hủy đăng ký một lần khi dispose lặp,
đồng thời giữ các kiểm tra save, abort, hủy editor và debugger Stop. Giữ các
assertion này trong bộ frontend được nối CI. Diagnostic điều chỉnh riêng không
thay thế gate thật; lần chạy đầy đủ từng lỗi vẫn là bằng chứng lịch sử của lỗi
tích hợp.

**PERSIST-1** [closed-at-source-and-fixture]
[severity:Low-privacy/Medium-integrity] [P2] [effort:Small]. Store ý định nộp
thi có chứa mã nguồn nay nhận diện cả hai dấu hiệu Tauri trước khi chọn backend
và cố định lựa chọn đó. Bridge native thiếu từ đầu hay mất về sau đều khiến đọc
và sửa bị từ chối, không đụng localStorage của browser hay bỏ byte khôi phục
native. Giữ chế độ phát triển browser thật, từ chối dữ liệu hỏng và nhận diện
đúng chủ/payload. Các ca kiểm soát đóng cơ chế hạ cấp đã báo; chúng chưa chứng
minh restart đã cài hay mọi cấu hình nền tảng.

**PERSIST-2** [closed-at-source-and-fixture] [severity:Medium-compatibility]
[P1] [effort:Medium]. Preflight bền vững cho bài công khai/bài tập dùng lệnh
cảnh báo native riêng cho metadata có giới hạn. Windows có secure-store giữ
DPAPI; các biến thể native khác chủ động dùng JSON metadata riêng tư với
schema và bảo vệ filesystem rõ ràng. Store thông tin đăng nhập và khôi phục
có chứa mã nguồn giữ hợp đồng riêng. Duy trì không dispatch khi ghi lỗi,
từ chối trường lạ và bảo toàn store thay thế. Build và test helper hỗ trợ bản
sửa; IPC, quyền, restart và đổi feature đã cài vẫn cần kiểm chứng bên dưới.

**SEC-R3** [prior-closure-preserved] [severity:Low-security/Medium-lifecycle]
[P2] [effort:Small]. [Bản sửa wave 6](ASSESSMENT-2027-01-01-W6.vi.md) khiến
xóa thông tin đăng nhập bám theo chủ thông tin đăng nhập thực tế đã chụp, dù
chọn hồ sơ hay ý định xác thực về sau thay công việc UI. Delta cảnh báo/tài
liệu được xem xét không sửa các module production đó và chưa có tái hiện trái
ngược. Giữ regression phiên/storage kiểm soát và thông báo lỗi lưu bền rõ ràng.
Đây là giữ một bản sửa dọn cục bộ cụ thể, không phải bằng chứng thu hồi token
phía server hay hành vi restart native.

**AWAIT-STATUS-1** [repaired] [severity:Low-UI-reliability] [P3]
[effort:Small]. Sau POST của phiên gốc có kết quả chưa rõ, handler nộp chờ
vẽ lại thông tin khôi phục. Đổi phiên trong lúc chờ từng khiến helper trạng
thái inline vẽ thông báo cũ vì chỉ kiểm tra dispose. Helper nay kiểm tra cả
chủ phiên. Regression nối CI dùng handler, store và helper thật trong bốn ca
bài công khai/bài tập và giữ/đổi phiên. Metadata cảnh báo bền vững cùng trạng
thái không còn đang chạy được giữ đúng. Không tái hiện POST sai tài khoản,
nộp trùng hay redirect cũ.

Mã và regression:
[solver](../src/tmath/solve.ts),
[store cảnh báo](../src/lib/submission-uncertainty.ts),
[store ý định thi](../src/lib/submission-intents.ts),
[backend metadata native](../src-tauri/src/submission_warnings.rs),
[regression frontend](../scripts/test-audit-frontend.mjs) và
[regression dùng chung](../scripts/test-audit-shared.mjs).

## Sửa tài liệu và tài nguyên

**DOC-R1** [repaired] [severity:Low-documentation] [P3] [effort:Small].
Bổ sung biên nhận cuối tương đương Anh/Việt cho INTENTS, UNCERTAINTY,
DOCUMENTATION-REVIEW và cập nhật điều hướng. Commit ứng dụng
6a42dd39180d8281afcb3d9c89c3779f33702d34 và commit tài liệu
8ff6de1ee01081d390460bfb716ab4a56a29a704 đã được push không force lên main;
CI 53178029936 đạt cả mười job tại đúng mã nguồn sau cùng đó. Giữ checkpoint
còn chờ trước đây dưới dạng lịch sử có ngày. Run đã hoàn tất kiểm chứng mã
nguồn của nó, không phải đợt về sau này hay executable mới giả định.

**DOC-R2** [repaired] [severity:Low-attribution-accuracy] [P2]
[effort:Small]. Sửa cả tài liệu notice và bảo mật để tách sao chép phông với
lắp ghép văn bản thông báo. Năm notice Excalidraw đặt cạnh phông được bổ sung
cục bộ từ văn bản/metadata có nguồn nêu riêng, không phải tệp đầy đủ có trong
archive npm đã kiểm chứng. Giữ nguyên header từng tệp và đánh dấu revision
chưa xác minh trong inventory. Giữ rõ bất nhất Liberation. Thiếu notice độc
lập không có nghĩa archive không chứa thông tin giấy phép; một số source map
có nội dung giấy phép của họ phông khác.

**ASSET-JETBRAINS** [partially-closed] [severity:Medium-provenance] [P2]
[effort:Small–Medium]. Ba TTF không đổi trùng byte với AGE revision
c11b36ad704b71831a70ccea43af5f52ff9a62f5, tự nhận JetBrains Mono 2.211,
tác giả dự án năm 2020 và SIL OFL 1.1. Bổ sung
[toàn văn OFL tác giả](../public/age/OFL-JetBrainsMono.txt) nguyên byte từ
revision tác giả bb91b14fbbf0c5295165d993983571b9e70eaca8. Văn bản 4.399 byte
có SHA-256 b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d.
Đóng việc cung cấp toàn văn và nguồn sao chép AGE trực tiếp. Regular/Bold của
tác giả khác byte, đường dẫn SemiBold tương ứng vắng; chuỗi phân phối/biến đổi
trước đó chưa được giải quyết.

**ASSET-LIBERATION** [open] [severity:Medium-provenance] [P2]
[effort:Medium]. WOFF2 không đổi trùng byte với nguồn Excalidraw ghim và các
thành viên dev/prod của package npm khóa phiên bản. Metadata nhúng
1.05/Ascender-2007 vẫn khác notice Google-2010/Red-Hat-2012 về sau. Truy font
gốc và phép chuyển đổi chính xác tới điều khoản lịch sử có thẩm quyền, hoặc
xem xét thay thế có nguồn rõ và notice khớp. Ghi công cụ, đầu vào biến đổi,
hash; kiểm tra kích thước chữ, tải lại scene, export, offline. Chưa khẳng định
giấy phép thay thế, sử dụng trái phép hay chuỗi lịch sử hoàn tất.

**AGE-REGEN** [open] [severity:Low–Medium-maintainability] [P2]
[effort:Medium]. Patch AGE hiện ghi thay đổi chọn lọc; mã vendored còn có sửa
parser, giới hạn đồ thị, hủy công việc, viewport/export và vòng đời. Tạo chuỗi
patch đầy đủ hoặc công thức sinh nguồn xác định, ghim dependency, liệt kê tệp
sinh/duy trì và tham số scope CSS. So đầu ra sạch với nguồn hiện tại trước
nâng cấp; chạy gate đồ thị, tools, browser và asset closure. Inventory hash
tăng khả năng truy vết nhưng không tái tạo phép biến đổi thiếu hoặc chứng minh
hành vi upstream còn tương đương.

[Inventory bằng chứng phông](font-provenance.json) ghi đường dẫn, số byte,
digest, nguồn trực tiếp ghim, nguồn notice và các chuỗi còn mở. Kiểm tra
archive dùng 31.234.066 byte / 1.029 thành viên, SHA-512 integrity bằng lock
đã commit. Không chạy mã package thu thập được. Xem
[thông báo bên thứ ba](THIRD-PARTY-NOTICES.vi.md) và
[công bố bảo mật](SECURITY.vi.md). Không đổi binary phông, nội dung notice
hiện có, phiên bản dependency hay giấy phép dự án.

## Các nhánh kiểm chứng và bảo trì còn mở

Đây là mục tiêu nghiệm thu riêng, không phải lỗ hổng vừa được chứng minh.
Các bản sửa nguồn trước vẫn đóng trong phạm vi đã kiểm tra.

**PROOF-NATIVE-1** [open] [severity:verification] [P2] [effort:Medium].
Kiểm tra lưu cảnh báo qua IPC thật trên ứng dụng đã cài ở mỗi nền tảng và
feature được tuyên bố hỗ trợ. Dùng metadata giả để chứng minh
lưu/đóng/mở lại/đọc/xóa, quyền hạn chế, bảo toàn khi ghi lỗi và từ chối rõ khi
backend thay thế còn bản ghi chưa rõ hoặc hỏng. Hòa giải bằng build gốc trước
đổi tiếp. Ghi nguồn, OS, feature, digest. Unit test helper và job compile đạt
bao phủ ranh giới khác, chưa thay thế vòng đời restart/đổi feature đã cài này.

**PROOF-ROUTE-1** [open] [severity:verification] [P2] [effort:Medium].
Thêm một test tổng hợp dùng solver, manager Submissions toàn chủ và store thật:
tạo lần nộp công khai/bài tập có kết quả chưa rõ, chuyển sang feed lịch sử cố
ý lỗi, xác nhận đúng marker không còn đang chạy, rồi mount lại solver. Kiểm
tra đổi phiên, hủy subscription và bảo toàn lần mới hơn suốt chuỗi. Test
handler/store/manager từng lớp hiện chứng minh hành vi component hữu ích,
nhưng chưa chứng minh trọn chuỗi route này hay GUI đã cài tương ứng.

**PROOF-PROCESS-1** [open] [severity:durability-boundary] [P2]
[effort:Medium–Large]. Queue trong tiến trình và thay tệp atomic không cung
cấp giao dịch đọc/sửa/ghi giữa tiến trình hay bảo đảm mất điện. Nếu hỗ trợ các
cam kết đó thành yêu cầu, thêm giao dịch/kiểm tra phiên bản native và thử thao
tác xung đột từ tiến trình độc lập kèm ngắt cưỡng bức. Giữ byte chưa rõ/hỏng,
tách độ bền quan sát khỏi giả định. Không mở rộng cam kết điều phối renderer
thành giao nộp đúng một lần; hợp đồng judge được tài liệu hóa vẫn có thẩm quyền.

**PROOF-UPDATER-1** [open] [severity:verification] [P2] [effort:Medium].
Kiểm chứng updater opt-in đã đóng gói và GUI đã cài với artifact thử được cho
phép: kiểm tra metadata release, xác minh chữ ký executable/phiên bản,
tải/xử lý lỗi, thay thế/restart và giữ tùy chọn.
Tách xác minh chữ ký updater, nguồn gốc build GitHub, ký nhà phát hành Windows
và rebuild độc lập thành kết quả riêng. Test nguồn hay chữ ký release trước
không chứng minh package sau cài đúng. Đợt này không tạo package cập nhật và
không thay executable đang chạy.

**PROOF-LIVE-1** [open] [severity:compatibility-verification] [P2]
[effort:Medium]. Kiểm tra ngân sách request, xử lý 429, receipt và xác nhận
hiện tại với endpoint được tài liệu hóa bằng kế hoạch probe hữu hạn, được cho
phép. Tách request chỉ đọc khỏi mutation server có đồng ý, ghi kết quả cuối
trung thực. Fixture offline không chứng minh giới hạn server hiện tại hay toàn
bộ parity với Official. Probe HTTP trực tiếp cũ vẫn là diagnostic từ chối,
không phải verifier live; đợt này không thêm endpoint hay tự replay.

**MAINT-1** [open] [severity:maintainability] [P2] [effort:Medium].
Cân nhắc resolver backend nghiêm ngặt dùng chung và component manager cảnh báo
nhỏ hơn. Giữ hai dấu hiệu native, chế độ browser cố định, từ chối bridge mất,
độc lập với lỗi feed và chủ phiên/lần nộp chính xác khi tách. Giữ phân biệt lỗi
storage hỏng/đầy/không dùng được/xung đột trong lúc bản địa hóa. Controller lớn
và chính sách lặp là lý do dọn tập trung, không tự chứng minh exploit. Giữ
regression hành vi để refactor không âm thầm làm yếu khôi phục.

**PROOF-BUILD-1** [open] [severity:supply-chain-verification] [P2]
[effort:Medium–Large]. Release sau cần ghi nguồn/toolchain/layout/feature,
lockfile chính xác gắn với byte executable/ZIP/chữ ký tải về. Rebuild độc lập
nếu tuyên bố tái lập; cấu hình và kiểm tra ký nhà phát hành Windows riêng nếu
muốn. Chữ ký updater xác lập thuộc tính khác attestation, hash hay rebuild.
CI nguồn và biên nhận release trước không chứng thực binary 0.3.64 giả định,
và không đóng nguồn gốc phông chính xác.

## Checkpoint kiểm chứng và xuất bản

[CI 53178029936](https://github.com/afalseskybroken/delcc/actions/runs/53178029936)
của đợt trước đạt **cả mười job** tại
8ff6de1ee01081d390460bfb716ab4a56a29a704. Các bước bắt buộc Windows/Linux
native test, PDB producer/wire, GDB, File I/O và Clippy thực sự thành công;
năm lựa chọn feature độc lập đạt. Đây là biên nhận cuối mà DOC-R1 làm dễ truy
cập. Nó vẫn tách biệt với kiểm chứng patch mới.

Đợt này, các suite tập trung đạt **54 frontend / 70 shared**. Regression
trạng thái dùng handler thật đạt trên nguồn đã sửa; negative control độc lập
trên baseline phát hiện đúng cập nhật cũ. Hành vi khi giữ phiên vẫn được thử;
request và redirect của phiên cũ tiếp tục bị chặn. Đây là kết quả cục bộ có
kiểm soát, không phải quan sát judge live hay GUI đã cài.

Toàn bộ `npm run check` cục bộ đạt, exit 0 sau **376,24 giây**: 70 shared,
54 frontend, 28 hạ tầng, 32 legacy, 7 settings, 14 graph; các gate TypeScript,
lint, định dạng được cấu hình, i18n, version, Markdown, session; build Vite
production và asset closure (106 tệp / 237 tham chiếu); cả bảy suite browser
offline tuần tự, gồm Workspace 20/20; hai kiểm tra advisory npm không báo lỗ
hổng. Hash source, test, lockfile và notice mới giữ nguyên trong lần chạy.

Review độc lập tài liệu song ngữ đạt; kiểm liên kết cục bộ toàn repo bao phủ
**70 tài liệu Markdown / 650 liên kết tương đối**, không thiếu tệp hay còn
ứng viên anchor heading chưa giải quyết. Cách khớp anchor là xấp xỉ cục bộ.
Mười kiểm tra kích thước/hash phông/notice đạt, toàn văn OFL nguyên byte có
trong output build; phông/notice cũ, mã vendor, dependency và lockfile không
đổi. Source native không thay đổi; không tuyên bố một lượt Cargo cục bộ đầy
đủ mới.

Các bản sửa đã công bố lên main không force qua commit ứng dụng
`3044cb2e614fb3118f7b8b76a302b4f8d92ae54b` và commit tài liệu/notice
`5f9e48acc456839ece17d6315c49ad0416354a3d`.
[CI 53188414995](https://github.com/afalseskybroken/delcc/actions/runs/53188414995)
đạt cả mười job tại SHA đầy đủ thứ hai. Các bước build/test native,
producer/wire PDB, hostile-I/O, GDB, File I/O và Clippy Windows/Linux đều
thành công, cùng cả năm cấu hình feature độc lập. Kết luận job/bước từ API
GitHub đã được đối chiếu đúng source đó. Phần bổ sung này ghi đợt đã hoàn
tất. Source vẫn chưa phát hành; không khẳng định executable, tag hay Release
mới.
