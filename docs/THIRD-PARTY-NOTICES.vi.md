# Ghi nhận thành phần bên thứ ba

delcc không phân phối mã hay tài nguyên của client TMath chính thức. Ứng dụng
có đóng gói các thư viện nguồn mở của bên thứ ba, được ghi nhận cùng giấy phép
bên dưới. Bản tiếng Anh: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Bảng công cụ

- **[Another Graph Editor](https://github.com/anAcc22/another_graph_editor)**
  (MIT) — tab đồ thị. Từ pass #111, mã nguồn AGE nằm trong src/vendor/age/,
  tại commit upstream c11b36ad704b71831a70ccea43af5f52ff9a62f5 ngày 27/05/2026,
  được Vite biên dịch trực tiếp. Các component React hiển thị trong bảng công
  cụ delcc, không qua iframe. **Bản vá mã nguồn được duy trì** tại
  [patches/age-c11b36ad.patch](../patches/age-c11b36ad.patch) ánh xạ các giá trị
  bề mặt trung tính của cả hai theme AGE sang token delcc trong
  src/lib/scheme.ts, đồng thời chuyển đường dẫn phông sang /age/. Đây là
  quyết định của maintainer ở pass #110: sửa bảng màu trong mã nguồn đang có
  thay vì chèn bản vá lúc chạy. Stylesheet src/vendor/age/age.css được tạo từ
  mã đã vá, với tiền tố .tm-age-scope trên mỗi selector. Phần bổ sung được
  ghi rõ của delcc ở pass #113 thay bố cục standalone: vùng canvas lấp đầy
  pane thay vì nổi ở nửa viewport; URL @font-face JetBrainsMono trỏ đến phông
  được đóng gói dưới /age/.

  Quy trình vendoring ban đầu: clone upstream, git checkout c11b36ad, áp dụng
  bản vá, build, giới hạn phạm vi CSS đã sinh, sao chép phông vào public/age/,
  và vô hiệu hóa đăng ký service worker. Tệp service worker không được phân
  phối; custom protocol của Tauri không phải host cho nó. Đây là cùng ứng dụng
  mà công cụ đồ thị của client chính thức nhúng. Công cụ chạy trong bảng,
  không tải tài nguyên mạng. **Các sửa đổi trực tiếp khác ngoài bản vá đã lưu**
  ở pass #142, wave-8 W8-L07 và W8-11, gồm thay các lượt quét O(n²) trong cả hai
  parser parseGraphInput.ts bằng kiểm tra thành viên Set và thêm phần tử tại
  chỗ, giữ thứ tự và quy tắc loại trùng; thêm hàm hủy cho animateGraph và
  GraphCanvas để vòng vẽ 90 FPS và listener keydown trên cửa sổ dừng khi
  unmount. Các thay đổi về sau còn có giới hạn kích thước đồ thị, điều chỉnh
  lại sau resize, biến đổi khung nhìn, zoom/pan, xuất theo phép biến đổi và xử
  lý vòng đời canvas ẩn. Bản patch chỉ ghi một phần thay đổi, không phải công
  thức tái tạo nguyên byte toàn bộ cây hiện tại; mã vendored trong repo là
  phần triển khai có thẩm quyền.
- **[Excalidraw](https://github.com/excalidraw/excalidraw)** (MIT, 0.18.1) —
  tab Vẽ nháp, cùng thư viện mà client chính thức tải. Công cụ là component
  React được nạp qua lazy chunk trong bảng công cụ, cùng stylesheet riêng
  @excalidraw/excalidraw/index.css từ pass #113. Thiếu import này thì component
  không có kiểu dáng. Phông được phục vụ từ bundle, không qua CDN. Cảnh vẽ được
  lưu cục bộ ở khóa localStorage delcc-sketch-scene, gồm các phần tử và tệp ảnh
  được chúng tham chiếu, với thao tác ghi có debounce.
- **Bộ phông Excalidraw** dưới public/excalidraw/fonts/ gồm năm họ: Excalifont,
  Nunito, Liberation Sans, Cascadia Code và ComicShanns. Chúng là các tệp nguyên
  byte từ bộ phông của package npm, có giấy phép riêng được đặt cạnh ở pass
  #170: OFL-1.1 cho Excalifont (© 2024 Excalidraw), Cascadia Code (© 2020
  Microsoft Corporation), Liberation Sans (xem ghi chú nguồn gốc bên dưới),
  Nunito (© 2014 The Nunito Project Authors); MIT cho ComicShanns (© 2018
  Shannon Miwa và chuỗi tác giả sửa đổi ghi trong phông: Jesus Gonzalez,
  Rodrigo Batista de Moraes, Fini Jastrow, Kyle Beechly). Mỗi LICENSE-*.txt nằm
  cạnh các tệp mà nó bao phủ. Dòng bản quyền được trích từ bảng tên trong
  chính tệp phông, không được phỏng đoán.

  **Ghi chú nguồn gốc Liberation (pass #187, phát hiện wave-16 SW-D1):** binary
  Liberation được phân phối là phiên bản 1.05, có metadata bảng tên chỉ về thời
  Ascender-2007, trong khi LICENSE-Liberation.txt đi kèm ghi các bản
  Google-2010/Red-Hat-2012. Cả hai dữ kiện đều được giữ rõ: phông lấy nguyên
  byte từ package npm, không được tạo lại; metadata trong phông mô tả chính
  binary đó, còn tệp giấy phép là văn bản đi kèm package. Sự không khớp này vẫn
  cần kiểm tra nguồn gốc; riêng giấy phép package chưa xác lập điều khoản cho
  đúng binary lịch sử này. Không tự soạn giấy phép để dung hòa hai bên. Người
  kiểm toán cần xem metadata, văn bản đi kèm và xác lập nguồn gốc upstream
  chính xác trước khi coi vấn đề đã được giải quyết.
- Công cụ đồ thị của client chính thức gọi chính editor này theo tên
  (“Đang mở Another Graph Editor…”); tab vẽ nháp của họ tải Excalidraw (cũng
  dùng MIT). Tab vẽ nháp delcc dùng cùng cơ sở thư viện đó.
- **[@hexcanvas/core + @hexcanvas/element](https://github.com/htcom-code/hexcanvas)**
  (MIT, 0.2.0) — trình xem hex của tab Byte & mã hóa, từ pass #114. Maintainer
  chọn dùng editor có sẵn thay vì tự viết lại: web component
  &lt;hexcanvas-editor&gt; không phụ thuộc framework, có bộ vẽ canvas, con trỏ,
  vùng chọn, sửa theo chế độ ghi đè/chèn, undo và tìm kiếm, không có dependency
  runtime. Component được dùng nguyên bản và nạp trễ để không vào chunk chính.
  delcc chỉ chỉnh theme qua các thuộc tính CSS --hexcanvas-* đã được tài liệu
  hóa, truyền MemoryBinaryBuffer; nút “Apply edits” là phần tích hợp do delcc viết.

## Thư viện runtime và biểu tượng dùng chung

Ba tệp public/age/JetBrainsMono-*.ttf được đóng gói tự nhận diện trong bảng tên
là JetBrains Mono 2.211, bản quyền 2020 The JetBrains Mono Project Authors,
theo SIL Open Font License 1.1. Checkout này chưa có toàn văn giấy phép phông
đặt cạnh; việc đối chiếu chính xác từng byte với bản upstream vẫn còn mở.
Văn bản MIT của AGE bên dưới không xác lập giấy phép của những phông đó.
Thông tin nhận diện được nhúng giúp thu hẹp việc kiểm tra nguồn gốc, nhưng
không chứng minh các notice hiện có đã bao phủ mọi tệp được đóng gói.

- React và ReactDOM (MIT), bản quyền Facebook, Inc. và các đơn vị liên kết,
  được đóng gói cho công cụ đồ thị và vẽ nháp.
  [Văn bản đầy đủ](licenses/react-MIT.txt).
- Phosphor Icons (MIT) cung cấp các hình SVG điều hướng và tiện ích inline
  trong src/tmath/phosphor.ts. Việc quan sát cách Official chọn icon không
  thay đổi ghi nhận upstream. [Văn bản đầy đủ](licenses/phosphor-MIT.txt).
- Marked (MIT), bản quyền các tác giả upstream, là parser Markdown trực tiếp
  cho đề bài. [Văn bản đầy đủ](licenses/marked-MIT.txt).

Các dependency runtime khác được đóng gói — DOMPurify, KaTeX, Monaco và API
JavaScript của Tauri — được dùng nguyên bản theo giấy phép riêng, lần lượt
Apache-2.0 / MIT / MIT / MIT, và được khai báo trong package.json.

Văn bản MIT dưới đây áp dụng cho Another Graph Editor. Giữ nguyên tiếng Anh
để không thay đổi điều khoản:

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
