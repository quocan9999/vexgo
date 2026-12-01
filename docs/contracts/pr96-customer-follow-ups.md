# Contract bổ sung khi tích hợp PR #96

- Chatbot gửi Bearer của tài khoản hiện tại khi gửi tin và khôi phục lịch sử. Đổi tài khoản tạo lại state của widget; request cũ bị abort và không được ghi message/session/storage/loading sau unmount hoặc reset.
- POST có deadline 15 giây; khôi phục dùng cùng request ID/recovery key trong tối đa 30 giây, mỗi GET tối đa 5 giây. Không tự gửi lại POST bằng ID mới. Lỗi validation/quyền/không tồn tại/rate limit dừng recovery; timeout và lỗi tạm thời được truy vấn lại trong budget.
- Mỗi chiều tìm chuyến có generation theo identity đầy đủ, gồm nhãn, ngày, sort, filter và các ID. Chiều về còn phụ thuộc ngày đi để vô hiệu hóa request cũ khi kiểm tra khoảng ngày thay đổi. Response cũ không được append hoặc cập nhật page/meta/loading của truy vấn mới.
- Metadata phân trang giữ tổng backend; chưa tải hết trang không được coi là hết dữ liệu. Lượt về đảo location/station/area IDs theo chiều đi thực tế.
- PaymentDraft dùng helper chung để thử từng storage độc lập và validate draft; snapshot React là chuỗi JSON ổn định, tránh render loop do tạo object mới.
- Giữ giá/khuyến mãi khứ hồi theo payload backend và tổng phí hành lý từ hai response booking, không nhân đôi giảm giá lượt đi.
