# Bộ probe audit PR #5

Thư mục này lưu hai file được cung cấp cùng bản xác minh PR #5 ngày 9 tháng 12
năm 2026 của Claude Sonnet 5.5: `cph_probe_pack.rs` và bản tổng hợp so sánh
Linux được quy nguồn là `AB-RESULTS-main-vs-PR5.txt`.

File Rust là module test opt-in, dự định được ghép tạm vào
`src-tauri/src/cph.rs` khi điều tra cục bộ. Nó không nằm trong build thường hay
CI. Các case mở phiên debug Python cục bộ và thử output thù địch, frame protocol
giả, can thiệp control stream và độ sâu parser. Hãy dùng checkout dùng một lần
và đặt `DELCC_TEST_PYTHON` thành đường dẫn interpreter Python cụ thể trước khi
chạy. Pack in ra quan sát; nó không assert mọi kết quả dự kiến và không phải gate
phát hành. Các smoke `production_pdb_*` có assertion trong repo vẫn là regression
gate.

Bản tổng hợp có số đo Linux với số mẫu nhỏ. Không có log thô từng lượt được cung
cấp, và các con số này chưa được chạy lại độc lập trong đợt phân xử. Hãy xem đây
là chứng cứ được quy cho reviewer, không phải receipt test mới hay kết quả Windows.
Giới hạn giả nonce trong cùng process được ghi trong `docs/SECURITY.vi.md`.
