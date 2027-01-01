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
  Nunito, Liberation Sans, Cascadia Code và ComicShanns, được sao chép từ bộ
  phông của package npm. Năm tệp LICENSE-*.txt đầy đủ được bổ sung cục bộ ở
  pass #170 từ các nguồn riêng; chúng không có trong archive npm 0.18.1 đã
  khóa. Phần đầu các notice lần lượt ghi nguồn là trang Excalifont/metadata
  phông, microsoft/cascadia-code, liberationfonts/liberation-fonts, họ Nunito
  trên Google Fonts và shannpersand/comic-shanns cùng ghi công người sửa đổi
  được nhúng trong phông. [Danh mục](font-provenance.json) ánh xạ từng tên
  tệp notice với nguồn ghi trong header; các lời ghi nhận đó chưa được xác
  thực lại thành revision upstream đã ghim. Các văn bản giữ lại ghi OFL-1.1 cho Excalifont,
  Cascadia Code và Nunito, MIT cho ComicShanns. Header và metadata phông là
  bằng chứng để kiểm tra, không tự xác thực điều khoản của từng binary cụ thể.
  Việc áp dụng notice Liberation vẫn chưa được xác lập như ghi dưới đây.
  Một số source map trong archive có thông tin OFL; thiếu notice riêng không
  có nghĩa package không chứa bất kỳ thông tin giấy phép nào.

  **Ghi chú nguồn gốc Liberation (pass #187, phát hiện wave-16 SW-D1):** binary
  Liberation được phân phối là phiên bản 1.05, có metadata bảng tên chỉ về thời
  Ascender-2007, trong khi LICENSE-Liberation.txt đi kèm ghi các bản
  Google-2010/Red-Hat-2012. Phông khớp nguyên byte với các tệp dev/prod trong
  npm 0.18.1 đã khóa và source Excalidraw tại commit
  a2ec2889babf7d2295469c6d90ebe77fae57df84. LICENSE-Liberation.txt đặt cạnh
  được bổ sung cục bộ từ nguồn ghi trong header, không có trong archive npm
  đó. Việc khớp byte xác lập bản phân phối đã sao chép; chuỗi trước đó từ tác
  giả phông qua biến đổi và giấy phép áp dụng vẫn chưa được xác minh. Không
  thay bằng giấy phép của giai đoạn khác chỉ dựa vào tên họ phông. Xem
  [phân xử ngày 2 tháng 1](ASSESSMENT-2027-01-02.vi.md) và
  [danh mục bằng chứng phông](font-provenance.json) để biết hash và giới hạn.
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
theo SIL Open Font License 1.1. Tại mốc rà trước, checkout chưa có toàn văn
giấy phép đặt cạnh. Nay đã bổ sung nguyên văn
[OFL](../public/age/OFL-JetBrainsMono.txt) từ commit của tác giả JetBrains
bb91b14fbbf0c5295165d993983571b9e70eaca8. Cả ba phông khớp từng byte với
AGE tại c11b36ad704b71831a70ccea43af5f52ff9a62f5. Các tệp Regular/Bold ở
commit tác giả khác byte, nên chuỗi bản phân phối của tác giả và phép biến
đổi trước đó vẫn còn mở. Bổ sung notice và xác lập nguồn sao chép trực tiếp
không đóng chuỗi này. Văn bản MIT của AGE bên dưới tách biệt với notice
phông. Xem [danh mục](font-provenance.json).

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
