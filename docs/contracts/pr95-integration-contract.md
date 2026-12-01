# Contract tích hợp PR #95

## Trạng thái thanh toán

`GET /api/v1/payments/:paymentId/status` dùng optional authentication:

- Bearer token hợp lệ được xác thực bằng guard thật. Customer chỉ đọc payment thuộc tài khoản của mình; tài khoản khác nhận `403 FORBIDDEN`.
- Không có Bearer token thì phải cung cấp cả `orderCode` và `phoneNumber` theo contract tra cứu guest hiện có. Thiếu thông tin nhận `401 UNAUTHORIZED`; không mở guest lookup cho đơn thuộc tài khoản đã đăng ký.
- Bearer token không hợp lệ nhận `401 ACCESS_TOKEN_INVALID`, không bị bỏ qua để chuyển sang guest lookup.
- Polling chỉ đọc trạng thái. Response dùng envelope `data`, ví dụ `data.status = PENDING` và `data.amount` là số tiền VND.

Consumer Customer Web có thể tiếp tục gửi Bearer token mà không thêm guest credentials. Quyền và ownership vẫn được kiểm tra tại backend.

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

## Migration index

Migration `20261202010000_add_order_booking_query_indexes` bổ sung ba index schema đã khai báo:

- `DonGiaoDich(trangThai, ngayTao)`;
- `DonGiaoDich(soDienThoaiKhachHang, ngayTao)`;
- `PhieuDatVe(trangThai)`.

Đây là index không unique; không thay đổi điều kiện hợp lệ của dữ liệu. Áp dụng qua Prisma Migrate, không chỉnh database ngoài lịch sử migration.
