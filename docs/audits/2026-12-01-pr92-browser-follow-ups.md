# Các vấn đề cần sửa sau đợt kiểm thử browser PR #92

Trạng thái: **Chưa sửa — để tạo nhánh xử lý riêng sau.**

> Cập nhật 02-12-2026: phân trang đã được sửa trong PR96 và kiểm thử lại trên develop `5fa8d7d0` (24 tổng, tải trang2, stale-response/sort). Dropdown tìm điểm vẫn còn. Giữ nội dung dưới làm lịch sử; xem [báo cáo tích hợp](2026-12-02-pr94-96-integration-review.md) và [kế hoạch sửa tiếp](../superpowers/plans/2026-12-02-pr92-pr93-follow-ups.md).

## Phạm vi và môi trường

- Frontend: bản xuất từ commit merge PR #92 `8ed3239cbe34a39e70accadd51edd0e23a89ea7c`, chưa có PR #93.
- Backend: bản build có sẵn tại workspace gốc đang checkout `feat/ai-chatbot-rag-improvements`; không phải bản build đồng bộ với frontend. Cần tái xác nhận trên nhánh sửa sau này.
- Chrome trên Windows; desktop và viewport mobile 390px; API và MySQL local thật.
- Dữ liệu tái hiện: TP.HCM → Đà Lạt, ngày đi 02-12-2026.

## 1. Mất nút tải thêm và hiển thị thiếu tổng số chuyến

**Hiện tượng:** API trả `meta.page = 1`, `pageSize = 10`, `totalItems = 20`, `totalPages = 2`, nhưng UI chỉ báo 10 kết quả và không có nút tải thêm.

### Cách tái hiện

1. Mở danh sách chuyến cho tuyến/ngày có hơn 10 chuyến.
2. Quan sát response `GET /api/v1/trips/search` trong Network.
3. So sánh tổng số kết quả trên UI và kiểm tra nút tải thêm cuối danh sách.

### Nguyên nhân đã đối chiếu

Trong `apps/web/src/features/trips/components/trip-list.tsx`, hàm tải chuyến ghi đè `meta.totalItems` bằng `Math.min(response.meta.totalItems, upcomingTrips.length)`. Với trang đầu 10 chuyến, tổng bị hạ từ 20 xuống 10. Điều kiện `activeTrips.length < activeMeta.totalItems` của `hasMore` không còn đúng.

Đoạn này có ở cả parent trước merge và commit merge PR #92: **lỗi tồn tại trước PR #92**, không kết luận là regression của PR này.

### Tiêu chí nghiệm thu cho nhánh sửa

- Giữ đúng tổng kết quả do backend xác định; không dùng số chuyến của một trang thay cho tổng toàn bộ kết quả.
- Tải được trang 2, không trùng/mất chuyến; giữ bộ lọc và các ID địa điểm/trạm/khu vực khi tải thêm.
- Sau tải thêm, đổi sắp xếp phải quay về trang 1 và không trộn dữ liệu của thứ tự cũ, cho cả chiều đi và chiều về.
- Kiểm tra phù hợp với việc loại chuyến đã khởi hành; không sửa bằng cách bỏ kiểm tra thời gian.

## 2. Dropdown điểm đón/trả dài chưa hỗ trợ tìm kiếm khi gõ

**Hiện tượng:** bộ lọc điểm đón có 31 địa điểm (32 option tính cả “Tất cả”), chỉ hỗ trợ cuộn/chọn. Không có ô tìm kiếm; gõ `v` khi menu mở không tìm/lọc hoặc chuyển focus tới mục tương ứng.

### Cách tái hiện

1. Mở danh sách chuyến có nhiều điểm đón/trả.
2. Mở dropdown điểm đón hoặc điểm trả.
3. Thử gõ một phần tên địa điểm để tìm.

### Phạm vi liên quan

- `DropdownSelect` và các bộ lọc điểm đón/trả trong `apps/web/src/features/trips/components/trip-list.tsx` được PR #92 thay từ select native sang dropdown tùy chỉnh.
- Repository yêu cầu danh sách địa điểm/trạm bến lớn sử dụng Searchable Combobox.

### Tiêu chí nghiệm thu cho nhánh sửa

- Có ô nhập tìm kiếm cho điểm đón/trả; hiển thị trạng thái không có kết quả.
- Giữ lựa chọn hiện tại khi thay đổi dữ liệu/sắp xếp, kể cả khi mục đã chọn không xuất hiện ở trang mới.
- Giữ khả năng dùng bàn phím, đóng bằng Escape/click ngoài, focus hợp lý và menu xổ xuống dưới.
- Nhãn Việt/Anh và giao diện mobile đọc được, không tràn ngang.

## Giới hạn kiểm thử còn lại

- Không kiểm tra trực tiếp macOS.
- Chưa kiểm chứng luồng đổi sắp xếp sau khi tải trang 2 qua UI vì vấn đề số 1.
- Ghi chú này chỉ ghi nhận công việc tiếp theo; chưa chỉnh code, chưa tạo branch sửa và chưa commit.
