# Báo cáo kiểm thử browser PR #93

> Cập nhật 02-12-2026: hai lỗi UI dưới vẫn tái hiện trên develop `5fa8d7d0`, booking QA196; backend hủy chưa thanh toán không tạo refund. Đã thêm ca thanh toán/hủy/hoàn tiền với provider giả lập. Xem [báo cáo tích hợp](2026-12-02-pr94-96-integration-review.md) và [kế hoạch sửa tiếp](../superpowers/plans/2026-12-02-pr92-pr93-follow-ups.md). Nội dung cũ được giữ làm lịch sử.

## Kết luận

**Backend xử lý đúng các ca hủy vé chưa thanh toán đã kiểm tra. UI chưa đồng bộ hoàn toàn: đơn nhiều vé hiển thị sai tiền hoàn và nội dung hướng dẫn vẫn nói có hoàn tiền.** Chưa coi flow hoàn chỉnh là pass.

## Môi trường

- Frontend và backend đều xuất từ commit merge PR #93 trên `develop`: `4a7d4a8e9377fac2387c5834c1e8e8345aa893e5`.
- Bản nguồn kiểm thử: `E:/Huit_Local/KhoaLuanCuNhan/SourceCode/vexgo-pr93-browser-check` (git archive, không checkout branch).
- Backend được biên dịch lại bằng TypeScript từ bản nguồn này, Prisma Client được generate theo schema cùng bản nguồn. Không dùng lại backend build của nhánh chatbot.
- Tái sử dụng dependencies local; không sửa schema hoặc chạy migration vào database.
- Customer Web `http://localhost:3004`, API `http://localhost:4002/api/v1`, MySQL Docker local thật.
- Chrome trên Windows. Tạo dữ liệu qua các API giữ ghế/đặt vé thật trong browser; thao tác tra cứu, chọn vé, đồng ý điều kiện và xác nhận hủy qua UI `/vi/cancel-ticket`.
- Chỉ hủy các đơn tự tạo có tên liên hệ bắt đầu bằng “Kiểm thử PR93”. Không hủy vé có sẵn của người dùng.

## Các ca đã kiểm tra

| Ca kiểm tra | Kết quả quan sát |
| --- | --- |
| Đơn chưa thanh toán, chuyến khởi hành trong 24 giờ | Lookup API: `eligible: true`, phí hủy 0%, phí hủy 0đ, tiền hoàn 0đ |
| Hủy một trong hai vé của đơn | Thành công qua UI; vé chọn chuyển `HUY`, ghế chuyển `TRONG`; vé còn lại vẫn `DA_DAT`, ghế còn lại vẫn `DA_DAT` |
| Hủy vé còn lại | Thành công qua UI; đơn đặt vé và đơn giao dịch chuyển `DA_HUY` |
| Đơn chưa thanh toán, chuyến khởi hành sau hơn 24 giờ | Phí hủy 0%, không phát sinh tiền hoàn; không áp phí 10% |
| Hủy đồng thời hai vé | Thành công qua UI; cả hai vé hủy và cả hai ghế được giải phóng |
| Đơn chỉ có một vé | UI hiển thị phí hủy 0đ, tiền hoàn dự kiến 0đ; xác nhận hủy thành công |
| Sai số điện thoại | Request trong browser bị chặn: HTTP 404 `TICKET_NOT_FOUND` |
| Gửi lại yêu cầu hủy vé đã hủy | Request trong browser bị chặn: HTTP 400 `TICKET_ALREADY_CANCELLED` |
| Gửi tỷ lệ phí cũ 20% cho vé chưa thanh toán | HTTP 409 `CANCELLATION_QUOTE_EXPIRED`; báo giá mới trả 0% / 0đ / 0đ |
| Không có thanh toán thành công để làm nguồn hoàn | Vẫn hủy thành công, không gặp `REFUND_SOURCE_NOT_FOUND`; các payment của đơn thử chỉ ở trạng thái `DANG_XU_LY` |
| Đối chiếu database sau hủy | 5 vé thử đều `HUY`, các ghế đã dùng đều `TRONG`, có lịch sử chuyển `DA_DAT` → `HUY`; số record `HOAN_TIEN` của các đơn thử = 0 |

HTTP thành công thực tế của endpoint hủy là **201**; lookup là **200**.

## Lỗi UI cần xử lý tiếp

### 1. Tiền hoàn dự kiến sai ở đơn nhiều vé chưa thanh toán

**Mức độ: cao về thông tin tiền hiển thị cho khách; chưa thấy backend tạo hoàn tiền sai.**

Ví dụ đơn hai vé, mỗi vé 180.000đ:

- API lookup của từng vé: `cancelFeeRate: 0`, `cancelFee: 0`, `refundAmount: 0`.
- Chọn hai vé trên UI: báo tiền hoàn dự kiến **360.000đ**.
- Bỏ chọn một vé: UI vẫn báo hoàn **180.000đ** cho vé được chọn.
- API hủy thực tế trả `refundAmount: 0` và thông báo “Hủy vé thành công. Không phát sinh khoản hoàn tiền.”

**Nguyên nhân đã đối chiếu:** `apps/web/src/features/tickets/components/cancel-ticket-page.tsx`, đoạn tính tiền tại khoảng dòng 584–603: khi `isMultiTicket`, UI dùng `selectedSubtotal - calculatedCancelFee` thay vì tổng báo giá hoàn của các vé từ backend. Phí 0% của vé chưa thanh toán bị hiểu thành hoàn đủ giá vé.

**Cách tái hiện:** tạo đơn hai ghế chưa thanh toán → mở trang hủy → nhập mã vé hoặc mã đặt vé và điện thoại → quan sát tiền hoàn khi chọn hai vé hoặc một vé.

**Kỳ vọng:** tiền hoàn dự kiến bằng 0đ cho vé chưa thanh toán, cả hủy toàn bộ và hủy một phần đơn; giữ đúng báo giá cho vé đã thanh toán.

### 2. Nội dung xác nhận/thành công hướng dẫn nhận tiền hoàn dù không có khoản hoàn

- Bước xác nhận nói “Bạn đủ điều kiện hủy vé có hoàn tiền”, hiển thị hướng dẫn liên hệ nhà xe nhận tiền và checkbox đồng ý nhắc nhận tiền hoàn.
- Trang thành công vẫn nói “Vui lòng liên hệ nhà xe để nhận tiền hoàn”.
- Tái hiện ở cả đơn một vé và nhiều vé; đơn một vé đã hiển thị số tiền 0đ nhưng nội dung vẫn sai.

**Kỳ vọng:** với tiền hoàn 0đ, nêu rõ đã hủy/giải phóng ghế và không phát sinh khoản hoàn tiền; không hướng dẫn khách đi nhận tiền.

PR #93 chỉ sửa backend. Các lỗi trên là phần frontend chưa tương thích đầy đủ với hành vi báo giá mới; chưa chỉnh sửa trong đợt kiểm thử này.

## Dữ liệu kiểm thử và trạng thái cuối

- Booking IDs: `61`, `62`, `63`; order IDs: `97`, `98`, `99`.
- Ticket IDs: `104`–`108`, đều đã hủy qua UI.
- Trip IDs: `10000` (02-12-2026), `10048` (03-12-2026).
- Các ghế dùng để thử đã được giải phóng; không còn booking thử ở trạng thái chờ thanh toán. Giữ lịch sử thử nghiệm, không hard-delete.
- Các request negative chỉ gửi tới vé thử, không thay đổi dữ liệu nghiệp vụ khác.

## Giới hạn

- Không có mẫu vé đã thanh toán với chuyến tương lai trong database khi truy vấn, nên chưa kiểm thử browser luồng hoàn tiền của vé đã thanh toán.
- Chưa kiểm thử cutoff sát giờ khởi hành, đơn kèm hàng đang vận chuyển, callback thanh toán hoặc race với thanh toán; không kết luận các luồng này đã pass.
- Không chạy toàn bộ test suite và không thay đổi code ứng dụng.
