# Contract tìm chuyến sau tích hợp PR #94

- Điểm đi/đến được giữ dưới dạng nhãn và identity (`stationId` hoặc `locationId`). Reload và điều hướng history phục hồi cả hai; chỉ đổi ngày không làm mất ID.
- `fromStationId`/`toStationId` ưu tiên hơn location ID cùng phía. URL chỉ nhận số nguyên dương an toàn; ID không hợp lệ bị bỏ, có thể dùng location ID hợp lệ làm fallback.
- Đổi chiều trao đổi toàn bộ hai điểm. Chọn địa điểm mới hoặc xóa địa điểm loại bỏ identity cũ; không suy đoán ID chỉ từ nhãn trùng tên.
- Khi URL đổi ID dù giữ nguyên nhãn, selection chuyến cũ được reset. API lượt về tiếp tục phải đảo đầy đủ ID theo contract của từng request.
- Giữ dropdown của PR #92 và bốn kiểu sắp xếp: giờ đi sớm/trễ, giá tăng/giảm. Query dùng `sortBy`, `sortDirection` hiện có và phân trang backend.
- Date-only của API tìm chuyến hiện vẫn là legacy `YYYY-MM-DD`; đây không phải migration sang target `DD-MM-YYYY` của dự án. Timestamp ISO và quy tắc timezone backend giữ nguyên.
- Bộ đếm điểm đón/trả phản ánh dữ liệu đang có trên client, chưa được coi là tổng toàn bộ các trang. Dropdown nhiều điểm chưa hỗ trợ tìm khi gõ vẫn là follow-up PR #92.
