# Contract tích hợp PR #95

## Trạng thái thanh toán

`GET /api/v1/payments/:paymentId/status` dùng optional authentication:

- Bearer token hợp lệ được xác thực bằng guard thật. Customer chỉ đọc payment thuộc tài khoản của mình; tài khoản khác nhận `403 FORBIDDEN`.
- Không có Bearer token thì phải cung cấp cả `orderCode` và `phoneNumber` theo contract tra cứu guest hiện có. Thiếu thông tin nhận `401 UNAUTHORIZED`; không mở guest lookup cho đơn thuộc tài khoản đã đăng ký.
- Bearer token không hợp lệ nhận `401 ACCESS_TOKEN_INVALID`, không bị bỏ qua để chuyển sang guest lookup.
- Polling chỉ đọc trạng thái. Response dùng envelope `data`, ví dụ `data.status = PENDING` và `data.amount` là số tiền VND.

Consumer Customer Web có thể tiếp tục gửi Bearer token mà không thêm guest credentials. Quyền và ownership vẫn được kiểm tra tại backend.

## Hết hạn booking và khuyến mãi

Booking chưa thanh toán hết hạn giải phóng ghế, hủy hàng gửi kèm mới tạo và trả lại lượt khuyến mãi đang giữ: xóa ledger của booking và giảm đúng số lượt đã giữ. Chạy hết hạn lần nữa không giảm thêm. Lượt khuyến mãi đã dùng của booking thanh toán/hủy theo luồng nghiệp vụ khác giữ contract hiện có; không đánh đồng với reservation hết hạn.

## Callback SePay khứ hồi

`POST /api/v1/payments/sepay-webhook` giữ nguyên yêu cầu chữ ký, timestamp, tài khoản nhận tiền, loại giao dịch và số tiền nguyên VND.

- Resolve toàn bộ combo theo thứ tự `donGiaoDichId`, kể cả chặng đã thanh toán; tổng tiền và vị trí chặng phải ổn định qua retry.
- Mã sự kiện của mỗi chặng là `<providerTransactionId>-<vị trí 1-based trong combo>`. Chặng 0 đồng đã hoàn tất không tạo settlement mới nhưng vẫn giữ vị trí trong combo.
- Nếu chặng sau tạm lỗi sau khi chặng trước đã commit, gửi lại chính callback đó phải hoàn tất phần còn lại. Replay sau khi hoàn tất phải trả thành công và không tạo payment/history trùng.
- Không giữ transaction database mở qua cuộc gọi tới provider. Test sử dụng callback được ký bằng secret QA, không gọi thanh toán thật.

## Quyền Admin và consumer

- Khách hàng: `customer:read` cho tenant và platform; tenant chỉ thấy dữ liệu trong nhà xe và CCCD được che. `customer:update_status` cho phép khóa tạm; khóa vĩnh viễn chỉ dành cho platform có quyền này. Backend từ chối tenant khóa vĩnh viễn trước khi ghi dữ liệu.
- Đánh giá: `review:read` cho phép đọc trong phạm vi tenant hoặc toàn hệ thống với platform; phản hồi và ẩn/hiện đều cần `review:moderate`. Sidebar, route guard và nút thao tác dùng cùng quyền tương ứng; API vẫn là nơi kiểm tra quyết định.
- Kho tri thức AI: controller yêu cầu vai trò `SUPER_ADMIN` hoặc `NHA_XE_ADMIN`, không dùng `chat:read`/`chat:manage` làm điều kiện thay thế. Nhân viên CSKH có quyền chat không được mở route này; quản trị nhà xe vẫn có thể truy cập khi quyền chat bị gỡ.
- Phiên đang kiểm tra hoặc chưa đăng nhập không được hiển thị thao tác quản lý đánh giá.

## Hành lý gửi kèm vé

- Ngữ cảnh `BOOKING_LUGGAGE` được backend suy ra từ việc tạo booking hoặc quan hệ `DonGiaoDich.phieuDatVe`, độc lập với giới hạn cân nặng/kích thước. Nhà xe có cấu hình hành lý dùng giá theo nhà xe/tuyến; gửi hàng độc lập và nhà xe chưa cấu hình giữ `BangCuocGuiHang`.
- Backend chuẩn hóa loại vật lý và lựa chọn dòng xe từ DTO thành `HangHoa.phanLoaiCuoc`: `KIEN_HANG`, `XE_DAP`, `XE_MAY_SO`, `XE_MAY_TAY_GA`, `XE_MAY_LON`. Đây là metadata nội bộ, không hiển thị enum cho người dùng. Xe tay ga lớn/SH và xe côn tay/Moto dùng giá xe máy lớn; tên kiện do người dùng nhập không quyết định loại cước.
- Migration `20261202020000_persist_luggage_tariff_classification` thêm cột nullable. Record cũ để null và giữ cách tính bảng cước cũ; không suy diễn xe đạp từ nhóm hàng cồng kềnh.
- Chi tiết bảng cước đã lưu là dấu nguồn tính giá: phiếu có `ChiTietCuocGuiHang` tiếp tục dùng bảng cước khi tiếp nhận/hủy bớt kiện, kể cả khi sau đó nhà xe thêm cấu hình hoặc kiện chưa phân loại bị xóa. Không đổi nguồn giá chỉ vì tập kiện còn lại thay đổi.
- Tiếp nhận và hủy bớt kiện dùng lại phân loại đã lưu. Tiếp nhận giữ phụ phí dịch vụ đã chọn; giá thay đổi do cân đo/cấu hình vẫn cần xác nhận và lý do theo contract hiện có. Hủy bớt kiện giữ phụ phí một lần và tính lại đúng loại kiện còn lại.
- Nếu tính lại cước của hành lý đã phân loại thất bại, transaction rollback cả thao tác xóa kiện và cập nhật tiền; không chia cước theo tỷ lệ số kiện. Hành lý vẫn thanh toán tại bến theo luồng hiện có, không gộp vào khoản thanh toán vé online.

## Migration index

Migration `20261202010000_add_order_booking_query_indexes` bổ sung ba index schema đã khai báo:

- `DonGiaoDich(trangThai, ngayTao)`;
- `DonGiaoDich(soDienThoaiKhachHang, ngayTao)`;
- `PhieuDatVe(trangThai)`.

Đây là index không unique; không thay đổi điều kiện hợp lệ của dữ liệu. Áp dụng qua Prisma Migrate, không chỉnh database ngoài lịch sử migration.
