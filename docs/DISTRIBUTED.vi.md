# DISTRIBUTED.vi.md — phát triển và chia sẻ CPU qua PR

Bản EN: [DISTRIBUTED.md](DISTRIBUTED.md). Mọi việc qua Git PR bình thường, chỉ
chạy khi người điều khiển máy chủ động chọn. Không coordinator server, daemon,
khởi động cùng máy hay lịch chạy nền.

## Phát triển phân tán

Fork afalseskybroken/delcc, tạo branch từ main, giữ mỗi PR một vấn đề. Chạy
`npm run check` cho bộ frontend/build/browser/advisory local; thay đổi native
còn cần `npm run check:native` và kiểm tra nền tảng/feature liên quan trong
[BUILDING.vi.md](BUILDING.vi.md). Bộ frontend tổng hợp vẫn cần Rustfmt và Chrome
hệ thống. PR nêu thay đổi, lý do, cách kiểm tra và ảnh nếu sửa UI. Maintainer
hoặc reviewer được giao kiểm tra diff rồi merge; không tự merge. Với đóng góp
mã nguồn hoặc tài liệu, chỉ cần quy trình này.

## Chia sẻ CPU

Maintainer commit job.json và source trong branch job/<slug>. Người chạy fetch
branch, đọc toàn bộ job và source rồi tự gõ lệnh. Code chạy bằng toolchain và
quyền user của chính người chạy. Không chạy source không tin cậy chỉ vì nó nằm
trong PR; byte/time cap không phải sandbox.

~~~sh
node scripts/delcc-worker.mjs job.json --out results-operator.json
~~~

Toolchain repo cần Node 22 LTS ≥ 22.13.0 hoặc Node ≥ 24.0.0. Job cpp dùng g++ từ PATH (đổi bằng CXX); job
python dùng python (đổi bằng PYTHON). Kiểm tra file kết quả trước khi commit vào
branch job và mở PR `results: <job name> — <handle>`. Báo cáo gồm kết quả, thời gian,
lệnh compiler/interpreter đã chọn và phần trích output chương trình hoặc thông báo của compiler.
Các trường đó có thể chứa đường dẫn cục bộ hoặc dữ liệu do job in ra. Chỉ nên dùng
thời gian đo để so sánh tương đối giữa các máy.

Đường dẫn tương đối của file job, giá trị `source` và `--out` được tính từ
thư mục gọi lệnh worker. Nếu job nằm trong thư mục con, đường dẫn source phải
tính từ thư mục gọi lệnh hoặc dùng đường dẫn tuyệt đối. Compiler và chương trình
bài giải chạy với thư mục làm việc là thư mục tạm riêng của worker. Job C++
biên dịch bằng `-O2 -std=c++17 -static`; nhãn toolchain của worker không phải
bản ghi phiên bản compiler hay chứng cứ build tái lập.

Bỏ `expected` để chạy case mà không chấm đáp án. Lần chạy thành công có nhãn
`RAN` và được đếm riêng với đáp án đúng. Lỗi biên dịch hoặc lỗi khi chạy vẫn
trả mã thoát khác 0, kể cả với job không chấm đáp án.
Chỉ chấp nhận chế độ so sánh `exact`, nhưng chế độ này chuẩn hóa CRLF, bỏ
khoảng trắng cuối mỗi dòng và bỏ newline cuối trước khi so sánh. Đây không phải
bộ so sánh từng byte của judge.

## Các giới hạn thật

- Deadline mỗi case tối đa 60 giây trong ngân sách thực thi cả batch 120 giây,
  gồm biên dịch. Timeout chờ dọn process group Unix hoặc thử taskkill hệ thống
  tuyệt đối trên Windows với thời gian dọn có hạn. Không chạy case tiếp nếu chưa
  xác nhận dọn được. Windows có thể mất descendant khi parent đã thoát; đây không
  phải biên cô lập process.
- Tối đa 64 case; JSON job 16 MiB, source 1 MiB, mỗi input 256 KiB và expected
  1 MiB tính theo byte UTF-8.
- Capture giữ tối đa 1 MiB byte thô mỗi stdout/stderr rồi decode prefix một lần.
  Đúng bằng cap vẫn đầy đủ; chỉ phần vượt mới bật stdoutTruncated/stderrTruncated.
  Preview JSON giữ tối đa 4.000 byte stdout / 2.000 byte stderr cộng marker khi
  capture hoặc preview bị cắt. Child exit thành công nhưng tràn capture là OLE;
  child đã lỗi vẫn RTE. Diagnostic compiler bị cắt cũng có marker. Lỗi biên
  dịch là CE; lỗi spawn, hết ngân sách batch hoặc dọn chưa xác nhận trong các
  case là RUNERR.
- Không áp memory limit cho job Node. Orchestration chỉ đọc/ghi local, không gọi
  judge/coordinator; code được chạy vẫn có quyền truy cập mạng của user.
- finally thử dọn thư mục tạm riêng khi hoàn tất hoặc lỗi orchestration. Crash,
  descendant còn sống và file code ghi nơi khác không được rollback. Kiểm tra
  lỗi cleanup trước khi chạy lượt khác.

## Tạo job

~~~json
{
  "problem": "example stress job",
  "language": "cpp",
  "source": "main.cpp",
  "cases": [{ "name": "1", "input": "3\n1 2 3\n", "expected": "2\n" }],
  "timeLimitMs": 1000
}
~~~

Commit job.json + main.cpp vào branch job/<slug>, đưa branch cho người chạy tự
pull. Review PR kết quả như mọi PR khác. Quyền chọn chạy thuộc người sở hữu máy;
không ai kết nối vào máy họ, không agent chạy ngầm, không tự động nhận job.
Thời gian do máy người chạy báo chỉ phù hợp so sánh định hướng, không phải
phép đo chuẩn đã được xác thực.

## Các ràng buộc vận hành

- Worker chỉ chạy job mà người vận hành chủ động lấy về; không có coordinator
  kết nối vào máy để giao việc.
- Người dùng tự chạy lệnh trong từng phiên, trên từng máy.
- Máy chạy áp giới hạn cục bộ; các giới hạn không biến code thành an toàn.
- Job và kết quả là commit thông thường để review qua PR.
- Mặc định không có tác vụ khởi động cùng máy, chạy nền hay chạy theo lịch.
