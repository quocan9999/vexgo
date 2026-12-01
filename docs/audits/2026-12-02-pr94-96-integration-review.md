# Review và tích hợp PR #94–#96

## Kết quả cuối ngày 02-12-2026

Đã tích hợp tuần tự **#95 → #94 → #96** vào develop bằng merge commit. Bản Customer Web, Admin và API dùng để kiểm thử cùng nguồn **`5fa8d7d0c09b5e1b6fc91c3703811e2ee012f378`**. Còn lỗi nghiệp vụ/UI bên dưới; không kết luận toàn bộ bản tích hợp đạt nghiệm thu.

Nhánh tiếp theo: **`feature/fix-pr92-pr93-follow-ups`**, tạo từ chính origin/develop trên sau kiểm thử. Nhánh hiện chỉ lưu tài liệu, chưa thực hiện các sửa lỗi tiếp theo. [Kế hoạch sửa](../superpowers/plans/2026-12-02-pr92-pr93-follow-ups.md).

| Tích hợp | Commit merge | CI quan sát được |
| --- | --- | --- |
| Baseline #98 | `80ff10365635f77e9f02727d2cecaa38ad03ca7a` | API/Web/Admin pass, run 46712839545 |
| #95 | `44c9cb20c4e609baffdf838ba00d85e7d45489c2` | API/Web/Admin pass, run 46727745908 |
| #94 | `d96da400ff8e64643367d51a482fca8bceff578f` | API/Web/Admin pass, run 46729576080 |
| #96 | `5fa8d7d0c09b5e1b6fc91c3703811e2ee012f378` | API/Admin pass; **Web fail**, run 46731135126 |

Người dùng cho phép dùng admin vượt yêu cầu review approval, sau đó yêu cầu không chờ CI xanh. #96 được merge khi CI đang chạy; không disable check hoặc nới assertion. [Run #96](https://github.com/quocan9999/vexgo/actions/runs/46731135126) sau đó báo 6 lỗi trong payment-page: bốn truy vấn text `Cước hàng` không còn duy nhất, hai selector đóng modal cũ không tìm thấy. Đây là kiểm tra còn đỏ cần cập nhật theo hành vi thật, không được coi là pass hoặc tự động kết luận cả sáu là lỗi runtime. Không thêm test mới sau khi người dùng yêu cầu ưu tiên browser/log.

### Trạng thái sau tích hợp

| Mã | Trạng thái | Kết quả / bằng chứng |
| --- | --- | --- |
| INT-95-01…06 | Đã sửa | Commit bổ sung trên PR gốc; migration/MySQL, quyền HTTP, payment replay, cước hành lý đã kiểm tra theo các checkpoint bên dưới. Browser thanh toán một chiều và quyền hóa đơn cũng đạt |
| INT-94-01 | Đã sửa | Reload, đổi ngày, đổi chiều và back giữ identity URL; station/location IDs không rơi khi chỉ đổi ngày |
| INT-96-01 | Đã sửa | Giữ response A qua logout, gửi request guest rồi thả response A: không lộ tin A, không ghi thêm storage A, không tắt loading guest |
| INT-96-02 / PR92-01 | Đã sửa | Backend 24 chuyến, UI giữ tổng 24; page 2 tăng 10→20. Response page 2 cũ bị bỏ sau đổi sort; chiều về bị bỏ sau đổi ngày đi |
| INT-96-03 | Đã sửa | POST timeout thực sau 15 giây → recovery GET cùng requestId; 1 POST/1 GET, không gửi POST mới, spinner kết thúc |
| INT-96-04 | Đã sửa | Draft chỉ có trong localStorage, sessionStorage getter ném SecurityError: payment vẫn phục hồi 280.000đ, không render loop |
| PR92-02 | Còn lỗi, P2 | Dropdown điểm đón/trả vẫn không có ô tìm kiếm. Lịch sử 31 điểm ở ghi chú PR92; fixture lần này ít điểm nên chưa lặp lại kiểm tra 31 mục |
| PR93-01 | Còn lỗi, P1 thông tin tiền | Booking 196 chưa thanh toán: API refundAmount=0, UI chọn hai vé báo hoàn 300.000đ; chọn một báo 150.000đ. Backend hủy không tạo refund |
| PR93-02 | Còn lỗi, P2 | Sau hủy vé chưa thanh toán, UI vẫn hướng dẫn liên hệ nhà xe nhận tiền hoàn dù không có khoản hoàn |
| INT-64-01 | Lỗi mới phát hiện, P1; có sẵn từ PR64 | Khứ hồi POST bookings 400 vì mã `RTMX54ZCIV19PN` không khớp DTO yêu cầu `RT-…` hoặc `COMBO-…`; chặn nghiệm thu thanh toán khứ hồi |
| INT-94-02 | Lỗi mới phát hiện, còn lỗi P2 | Chọn bến giữa tuyến 2→3 vẫn trả giờ/thời lượng toàn tuyến 08:00→14:00, 360 phút, thay vì segment 10:00→14:00, 240 phút |
| INT-96-05 | Lỗi mới phát hiện, còn lỗi P1 | URL tìm bến 1→3 nhưng booking mặc định trả bến 2 và cộng 10.000đ/vé; tái hiện ở cả một chiều và khứ hồi |
| INT-96-06 | Lỗi mới phát hiện, còn lỗi P2 | Hóa đơn 195 ghi 2 kiện · 5kg dù 2×5kg=10kg; payment hiển thị 10kg. Số tiền cước đúng 50.000đ |
| INT-95-07 | Chưa kiểm chứng | Shortcut replay combo kiểm số lượng/trạng thái event; cần xác minh thêm liên kết order/provider/amount khi reference bất nhất. Không khẳng định có exploit hoặc đã sửa |

“Lỗi mới phát hiện” nghĩa là phát hiện trong đợt kiểm thử này, không mặc nhiên là regression của PR mang mã. Ngoài INT-64-01 đã trace PR64, các lỗi UI/segment mới ghi theo commit tích hợp; chưa quy nguồn commit đầu tiên.

### Bằng chứng browser, HTTP và database

- **Môi trường:** Chrome Windows; Web 3104, Admin 3105, API 4102, MySQL QA riêng 3311; company 22, tài khoản QA 37–40. API build từ cùng SHA với source frontend. Next chạy dev/webpack, không phải production build. Không đụng branch/process/database của agent chatbot. Cấu hình QA Admin đã sửa riêng base URL không lặp `/api/v1`, thêm origin cookie 3105; đây là cấu hình local ignored, không phải sửa sản phẩm.
- **Tìm chuyến:** bốn sort giờ tăng/giảm và giá tăng/giảm đều đúng; 150.000đ/250.000đ, 08:00/19:30. Trang 2, stale response khi đổi sort, đảo station ID chiều về, stale response chiều về khi đổi ngày đi đều đã thử. API thật; chỉ trì hoãn delivery response trong browser để chủ động tái hiện race.
- **Một chiều:** trip 109, booking 195, order 251; hai ghế A1/A2, giá gốc 300.000đ, QA20K giảm 20.000đ, online 280.000đ; hành lý 2 kiện Size S, 10kg, cước 50.000đ trả tại bến. Đã chủ động chọn lại điểm trả đúng trước khi tạo đơn.
- **Thanh toán:** callback SePay tổng hợp ký bằng secret QA, tài khoản số 0; callback và replay đều 200, chỉ một payment thành công 280.000đ, vé chuyển DA_THANH_TOAN, browser mở invoice/195. Không phát sinh chuyển tiền thật. Customer B mở invoice/195 nhận 403 và thông báo không có quyền, không thấy thông tin chủ đơn.
- **Hủy vé đã thanh toán:** hủy vé 71 trước rồi 72; mỗi vé giá sau giảm 140.000đ, phí 10%=14.000đ, hoàn 126.000đ. Cuối cùng order/booking DA_HUY, hai vé HUY, ghế 85/86 TRONG; hai record HOAN_TIEN THÀNH_CÔNG 126.000đ, provider giả lập nhận đúng hai idempotency key. Hành lý 61 được hủy cùng vé cuối. Provider hoàn tiền chỉ là loopback 4110, không hoàn tiền thật.
- **Hủy vé chưa thanh toán:** tạo booking 196/order 252 qua UI, hai vé 73/74 giá 150.000đ/vé. API lookup cho cả hai refundAmount=0, phí 0; UI vẫn báo hoàn 300.000đ/150.000đ. Hủy một vé rồi vé còn lại qua UI thành công; cả hai vé HUY, order DA_HUY, số HOAN_TIEN=0. Lỗi nội dung nhận tiền vẫn xuất hiện sau thành công.
- **Khứ hồi:** trip 109/157, hai ghế đi + một ghế về; preview 300.000+160.000−20.000=440.000đ, hành lý 25.000đ mỗi chiều, tổng 50.000đ tách tiền vé. Giữ ghế cả hai 201, booking đầu tiên 400 `VALIDATION_ERROR`, field comboCode; cleanup cả hai hold 200. Chưa có hai booking hoặc payment khứ hồi từ UI này. Không sửa payload trong browser để giả vờ flow sản phẩm đạt.
- **Chatbot:** giữ completion A sau logout, mở và gửi guest, thả A rồi guest; privateVisible=false, guestStillLoading=true sau thả A, storage A vẫn 4 messages; thả guest thì 3 messages guest/loading=false. Với timeout: requestId `dc5d3879-d83e-41b6-b4d9-31a97a7599ee`, 1 POST và 1 recovery GET cùng ID, có kết quả sau deadline, không gửi lặp. Provider LLM giả lập, transport và backend thật.
- **Admin/mobile/i18n:** Super Admin đăng nhập đúng landing và đọc tri thức global qua API 200; tenant QA đăng nhập đúng khu vực nhà xe, danh sách loại xe chỉ fixture của nhà xe QA. Web English ở 375×667 có 24 kết quả, đủ bốn nhãn sort, chọn sort giá thành công, document scrollWidth=375. Admin tri thức ở 375×667 cũng không tràn ngang; các nhãn danh mục/phạm vi hiển thị tiếng Việt. Đây là smoke test, không phải audit toàn bộ responsive/i18n.
- **Log:** các request nghiệp vụ thành công nói trên có log 200/201. 400 comboCode và 403 hóa đơn trái chủ là các kết quả đã phân loại. 404 lấy lịch sử AI cho session chưa tồn tại và connection refused trong khoảng chủ động restart API QA không được quy thành lỗi nghiệp vụ. Log dev cũ có HMR/Syntax Error trong quá trình chuyển nguồn; trang tích hợp cuối trả 200, không dùng log cũ làm bằng chứng lỗi còn tồn tại.

### Cách tái hiện và vị trí sửa lỗi mới

1. **INT-64-01:** chọn khứ hồi bất kỳ → chọn ghế hai chiều → chấp nhận điều khoản → thanh toán. `round-trip-booking.tsx:240-242` tạo `RT…`; `apps/api/src/bookings/dto/create-booking.dto.ts:250` bắt buộc dấu gạch. Hai payload dùng chung mã tại 1276/1318. `git blame`/review trace về generator `243abb7d`, DTO `820ba6e5`, cùng PR64 merge `e0612e3c`. Sửa generator tương thích contract, không nới validation backend.
2. **INT-96-05:** tìm station 1→3 → mở trip có điểm trả giữa tuyến → quan sát điểm trả mặc định 2 và +10.000đ. `apps/web/src/app/[locale]/(public)/trips/[tripId]/page.tsx:111-125` không truyền identity từ URL; `one-way-booking.tsx:191-193`, `round-trip-booking.tsx:610,648` chọn điểm mặc định/đầu danh sách. ID bến và ID điểm của chuyến là hai namespace khác nhau, cần mapping tường minh.
3. **INT-96-06:** đặt 1 dòng hành lý quantity=2, weight=5 → thanh toán → hóa đơn. `invoice-page.tsx:1030` giữ weight đơn vị và quantity, nhưng 1247-1250 chỉ cộng weight; badge 1677 dùng tổng sai. `payment-page.tsx:1667-1669` đã nhân quantity đúng.
4. **INT-94-02:** tìm station 2→3, ngày 10-12-2026 → inspect API/search và card trip109. `apps/api/src/trips/trips.service.ts:301-302,446,1682` chọn full-trip stops; search mapper cần context segment. Không đổi semantics của API detail nếu không có context.

### Giới hạn và phần chưa kiểm chứng

- Vì INT-64-01 chặn booking đầu tiên, thanh toán khứ hồi, hóa đơn combo và hành lý hai chiều sau lưu/settle **chưa được nghiệm thu browser**; preview đạt không thay thế persistence. Các ca HTTP/MySQL combo của PR95 bên dưới vẫn là bằng chứng backend riêng.
- Ca đơn gốc một vé và hủy đồng thời cả hai vé chưa thanh toán đã có lịch sử PR93; lần này lặp partial → vé cuối, chưa lặp lại hai nhánh đó trên SHA mới. Boundary sát giờ, payment/cancel cạnh tranh và reset chatbot khi recovery đang chờ chưa được thử browser lần cuối.
- Chưa thử picker mở lại nhưng không chọn với hai bến trùng nhãn, và số đếm điểm lọc trên dữ liệu phân trang nhiều địa điểm khác nhau. Chưa kết luận hai ca này pass/fail.
- Browser chưa lặp toàn bộ thao tác khách hàng/review theo từng tổ hợp permission; các targeted HTTP/consumer checks ở checkpoint PR95 là bằng chứng chính cho phần đó. Không kiểm tra provider thật, macOS hoặc production deployment.
- Dữ liệu QA còn lịch sử để tái hiện; đơn 251/252 đều đã hủy, bốn ghế đã giải phóng. Bằng chứng chi tiết local ignored: `.codex-work/browser-one-way-paid.json`, `browser-final-state.json`, `browser-fixtures.json`, log runtime và graph. Không commit credential/token/draft local.

Graph cuối khớp SHA `5fa8d7d0`, GitNexus 1.6.12, 23.423 nodes / 57.164 edges / 1.105 flows. Lập kế hoạch: `generateRoundTripComboCode` LOW, caller handleSubmit; `mapTrip` LOW, caller search và getDetails; `DropdownSelect` **HIGH**, caller TripList và test dropdown (3 flows). CancelTicketPage/InvoicePage/TripDetailPage trả UNKNOWN; đã xác minh routes import trực tiếp qua source, không coi zero callers là an toàn. Analyzer công bố bỏ qua một số entrypoint; graph không thay thế browser/source review.

Các mục tiếp theo giữ nguyên diễn biến lịch sử; trạng thái cuối ở phần trên được ưu tiên khi có khác biệt.

## Tiến độ lúc bắt đầu (lịch sử)

- Baseline: `develop` tại `4a7d4a8e`; worktree riêng `pr94-96-integration/vexgo`, nhánh `feature/restore-ci-baseline`.
- Workspace chatbot được giữ nguyên, bao gồm ba file Admin đang sửa dở.
- MySQL kiểm thử riêng: container `vexgo-pr94-96-qa-mysql`, cổng 3311. Không dùng container/database của agent khác.
- Tại lúc bắt đầu chưa merge PR nào; kết quả cuối đã được cập nhật ở đầu báo cáo.

## Bằng chứng CI baseline

Run `46690413360` trên commit `4a7d4a8e` thất bại ở API tests, Admin tests và Web unit tests.

- Web: ba ca trong `test/unit/payments/invoice-page.spec.tsx` không khớp định dạng tiền có khoảng trắng trước `đ`.
- Admin: ca khóa tài khoản trong `test/customers-read.spec.tsx` không đóng dialog.
- API: 12 ca thuộc booking-status-history, customers, payments-webhook và trips-read thất bại; đang xác định nguyên nhân, chưa quy lỗi cho PR mới.

## PR cần tích hợp

| PR | Head đã kiểm tra | Trạng thái ban đầu | Điểm cần xử lý |
| --- | --- | --- | --- |
| #95 | `e3cf9e49` | CI lỗi | Review security/payment/holds; thiếu migration cho ba index mới |
| #94 | `737ac4aa` | Conflict, CI lỗi | Giữ các thay đổi PR #92 khi hợp nhất tìm kiếm/i18n/tab khứ hồi |
| #96 | `5af8d2db` | Conflict, CI lỗi | Hợp nhất trip-list/i18n; kiểm tra phân trang, booking/payment/chatbot |

## Quyết định thực hiện

### Phát hiện thêm khi đọc diff #95 (chưa chạy regression HTTP)

- Endpoint trạng thái payment được đổi sang `@Public()`, trong khi AccessTokenGuard bỏ qua việc đọc Bearer token với endpoint public. Controller lại yêu cầu principal hoặc guest credentials. Cần regression HTTP với guard thật: customer/admin đăng nhập không gửi guest credentials phải vẫn đọc được payment đúng quyền. Hướng sửa là optional authentication, không bỏ kiểm tra ownership.
- Ngày khóa tài khoản cố định `20-11-2026` trong các test Admin/API đã nằm trong quá khứ; cần thời gian test cố định hoặc fixture tương lai tường minh, giữ các ca ngày quá khứ bị từ chối.
- Trips HTTP test có fixture tên ghế `soGhe`, cần đối chiếu contract `tenGhe` và trường ngày/giờ của object trả từ `findUnique` trước khi kết luận lỗi production.

### Phát hiện thêm khi đọc diff #96 (chưa chạy regression)

- Widget đổi storage key khi account thay đổi, nhưng `handleSendMessage` / `applyBotResponse` không có generation/account guard cho response đang bay. Cần test đổi A → B/guest trước khi response hoặc recovery hoàn tất; response cũ không được đổi messages, session hoặc loading của phiên mới.
- Bản sửa metadata phân trang vẫn trừ số chuyến đã quá giờ của riêng trang hiện tại khỏi tổng backend. Cần xác minh giữ tổng nhất quán khi chuyển trang; `hasMore` phải dựa vào `meta.page/totalPages` và không trộn response tải thêm của truy vấn cũ.

### Review độc lập chỉ đọc

Hai reviewer độc lập đã kiểm tra diff và nguồn tại đúng head PR, chưa chạy tests; cùng kết luận cần sửa trước merge:

1. **#95 / P1:** payment status `@Public()` bỏ qua Bearer, làm hỏng polling của người dùng đã đăng nhập. Cần `@OptionalAuth()` và regression qua guard thật.
2. **#95 / P1:** chỉ tìm các đơn `CHO_THANH_TOAN` khi resolve combo SePay làm callback lặp không tìm thấy đơn; nếu một chặng đã settle, retry không còn nhận đủ combo để kiểm tra tổng tiền và hoàn tất chặng còn lại. Cần resolve combo ổn định rồi deduplicate theo event từng chặng.
3. **#95 / P2:** cước hành lý đi kèm dùng cấu hình nhà xe ở bước booking nhưng acceptance/partial cancellation thiếu pricing context, chuyển về bảng cước; có thể không tiếp nhận được phiếu vừa tạo khi không có bảng cước tương ứng. Cần kiểm thử create → accept với cùng phép đo và cùng nguồn tính giá.
4. **#95 / P2:** ba index schema chưa có migration.
5. **#94 / P2:** picker chỉ khởi tạo selected options qua thao tác chọn, không phục hồi ID bến từ URL; reload → chỉ đổi ngày → tìm lại có thể làm mất ID. Cần cover cả swap và browser history.
6. **#96 / P1:** response/recovery chatbot cũ có thể ghi transcript của tài khoản trước vào UI của tài khoản mới. Cần generation guard cho completion/error/finally/persistence.
7. **#96 / P2:** response tải thêm cũ có thể append vào danh sách truy vấn mới ở cả hai chiều. Cần request generation và search identity đầy đủ.

Điểm giữ lại khi giải quyết conflict: sort của PR #92 trong cả hai search key, dropdown hiện có, ID đảo chiều của #96, tính discount khứ hồi chỉ theo báo giá thực của lượt áp dụng và tổng shippingFee từ hai response booking.

Khoảng trống cần kiểm tra thêm: PaymentDraft fallback khi sessionStorage ném SecurityError; deadline/abort cho request chatbot; bộ đếm lọc điểm đón/trả chỉ phản ánh các trang đã tải. Không coi đây là kết quả đã sửa hay đã pass.

- Phân biệt regression bằng test có mục tiêu trên baseline và head PR; không nới assertion sai nghiệp vụ để xanh CI.
- Không chạy toàn bộ test suite local; GitHub Actions vẫn chạy các kiểm tra bắt buộc.
- Chỉ merge tuần tự #95 → #94 → #96 sau khi review và CI đạt yêu cầu.
- Sau tích hợp mới chạy browser cùng phiên bản frontend/backend và lập kế hoạch sửa phần còn lại.

## Ghi chú lịch sử

- [PR #92](./2026-12-01-pr92-browser-follow-ups.md)
- [PR #93](./2026-12-01-pr93-browser-verification.md)

## Kết quả kiểm thử sau tích hợp

Chưa thực hiện.

## Danh sách điểm chặn tại lần review ban đầu

Các mục dưới đây được xác định bằng review nguồn tại head PR ghi trong bảng. Trạng thái **chưa kiểm chứng** nghĩa là chưa có regression test chạy hoàn tất; chưa được coi là kết luận đã sửa hoặc kết quả browser.

| Mã | PR / commit | Mức độ | Bằng chứng và cách tái hiện cần chạy | Trạng thái |
| --- | --- | --- | --- | --- |
| INT-95-01 | #95 / `e3cf9e49` | P1 | `PaymentsController.getPaymentStatus` dùng public metadata; `AccessTokenGuard` trả về trước bước đọc Bearer. Đăng nhập customer, tạo payment của chính mình rồi GET status chỉ với Bearer như consumer hiện tại: controller không nhận principal và yêu cầu guest credentials. Chạy qua guard thật, thêm ca sai ownership. | Chưa kiểm chứng |
| INT-95-02 | #95 / `e3cf9e49` | P1 | `handleSepayWebhook` chỉ resolve các chặng `CHO_THANH_TOAN`. Test HTTP/MySQL hiện có `authenticates, settles both legs of a round-trip combo order in one SePay transfer` đã tái hiện: lần đầu settle cả hai chặng, replay trả **404 thay vì 200**, tại test dòng 3428; log local `.codex-work/pr95-combo-before.log`. Cần thêm ca settlement chặng hai lỗi sau khi chặng một commit rồi replay cùng event. | Còn lỗi |
| INT-95-03 | #95 / `e3cf9e49` | P2 | Booking truyền `bookingLimits` để lấy cước hành lý của nhà xe; accept shipment và partial cancellation gọi pricing thiếu context đó. Tạo hành lý với cấu hình nhà xe và không có bảng cước gửi hàng, sau đó tiếp nhận cùng số đo; xác minh nguồn giá nhất quán cả khi hủy một kiện. | Chưa kiểm chứng |
| INT-95-04 | #95 / `e3cf9e49` | P2 | Schema thêm index trạng thái/ngày tạo và điện thoại/ngày tạo của `DonGiaoDich`, cùng index trạng thái `PhieuDatVe`, nhưng diff không có migration tương ứng. Deploy migration trên schema QA sạch rồi đối chiếu index thực tế với schema. | Chưa kiểm chứng |
| INT-95-05 | #95 / `e3cf9e49` | P2 | Contract quyền customer/reviews thay đổi nhưng consumer Admin còn cho tenant chọn khóa vĩnh viễn và giấu/hiện action review theo role cũ. Kiểm tra tenant không gửi PATCH `BI_KHOA`, Super Admin đúng quyền thao tác, và moderation dựa trên `review:moderate`; backend vẫn là lớp bảo vệ bắt buộc. | Chưa kiểm chứng |
| INT-95-06 | #95 / `e3cf9e49` | P2 | Frontend dùng giá `motorcycleBig` cho lựa chọn `Xe tay ga lớn / SH`; helper backend mới có thể nhận diện nó thành `motorcycleScooter`. So sánh quote/booking với cấu hình ba mức giá khác nhau và kiểm tra lại khi tiếp nhận cùng chiếc xe. | Chưa kiểm chứng |
| INT-94-01 | #94 / `737ac4aa` | P2 | Selected location options chỉ được gán khi chọn picker. Mở URL có station/location IDs, reload, chỉ đổi ngày và tìm lại; kiểm tra IDs còn đủ. Lặp với đổi chiều và back/forward. | Chưa kiểm chứng |
| INT-96-01 | #96 / `5af8d2db` | P1 | Request chatbot đang chờ không có account generation guard tại completion/recovery/finally. Tài khoản A gửi request bị giữ, chuyển sang B/guest rồi cho response A hoàn tất; messages, session, storage và loading của B phải giữ nguyên. | Chưa kiểm chứng |
| INT-96-02 | #96 / `5af8d2db` | P2 | Load more append dữ liệu, metadata và page mà không đối chiếu truy vấn hiện tại. Giữ response trang 2, đổi tuyến/ngày/sort rồi trả response cũ; xác minh không trộn kết quả ở cả lượt đi và lượt về. | Chưa kiểm chứng |
| INT-96-03 | #96 / `5af8d2db` | P2 | Recovery chỉ bắt đầu sau khi POST thất bại; POST/GET không có deadline nên fetch treo vô hạn vẫn giữ loading. Dùng request bị giữ để xác minh timeout đi vào recovery cùng request ID/key và có hạn tổng thời gian; logout/reset phải vô hiệu hóa request cũ. | Chưa kiểm chứng |
| INT-96-04 | #96 / `5af8d2db` | P2 | PaymentDraft fallback đặt trong một `try`; sessionStorage ném lỗi thì bỏ qua localStorage. Dùng draft hợp lệ chỉ trong localStorage và session getter/getItem ném SecurityError; trang phải phục hồi bằng helper storage hiện có, đồng thời vẫn từ chối draft hỏng. | Chưa kiểm chứng |

Đây là trạng thái lịch sử trước sửa. Kết quả mới nhất nằm ở các checkpoint phía dưới; không dùng bảng này để kết luận trạng thái hiện tại.

## Bằng chứng local trước khi sửa baseline

- Web invoice: 15 tests, 12 pass / 3 fail, tái hiện đúng định dạng tiền khác khoảng trắng so với CI.
- Admin customers-read: 8 tests, 7 pass / 1 fail, ngày hết hạn khóa cố định đã quá hạn.
- API customers unit + customers HTTP + trips HTTP: 88 tests, 82 pass / 6 fail, khớp các lỗi fixture ngày và thiếu dữ liệu ngày/giờ khởi hành của guest seats fixture.
- API build đã hoàn tất; Prisma Client được generate trong worktree này.
- 66 migration baseline đã deploy thành công vào database `vexgo_pr94_96_qa` thuộc container QA riêng.
- Migration của schema history test bị ngắt tại `20261102010000_separate_auth_identity_and_profiles` với P1017 khi Docker Desktop stopped. Các test MySQL chưa có kết quả đáng tin cậy; cần chuẩn bị lại schema thử nghiệm riêng sau khi Docker hoạt động ổn định.
- Người dùng xác nhận đang chủ động khởi động lại Docker; tạm dừng thao tác cần Docker/MySQL cho tới khi người dùng xử lý xong.
- Dependency cache được tái sử dụng bằng junction chỉ đọc tới các package có sẵn; root lockfile của workspace nguồn không khác `develop`. `node_modules` gốc của worktree và các thư mục cache build/test là riêng; không cài hoặc sửa dependency trong workspace chatbot. Thư mục cài đặt chưa hoàn tất được giữ tại `.codex-work/node_modules-incomplete`.

## Khôi phục baseline CI — kết quả local

Người dùng xác nhận Docker đã sẵn sàng. Đã khởi động lại duy nhất container QA `vexgo-pr94-96-qa-mysql`; schema history thử nghiệm bị ngắt migration được tạo lại trong container này, sau đó deploy đủ 66 migration. Không reset database của workspace chatbot.

| Suite / kiểm tra | Trước sửa | Sau sửa | Thay đổi |
| --- | --- | --- | --- |
| Web invoice | 12 pass / 3 fail | 15/15 pass | Giữ số tiền chính xác, khớp khoảng trắng trước ký hiệu tiền trong UI |
| Admin customers-read | 7 pass / 1 fail | 8/8 pass | Cố định riêng `Date` cho ca khóa tài khoản, giữ timer thực cho UI |
| API customers unit + customers HTTP + trips HTTP | 82 pass / 6 fail | 88/88 pass | Thời gian fixture khóa có kiểm soát, bổ sung ngày/giờ cho fixture ghế chuyến |
| Payments webhook/status HTTP với MySQL | 53 pass / 1 fail | 54/54 pass | Fixture chuyến tương lai, reminder timestamp suy ra từ chính fixture |
| Booking status history với MySQL | 74 pass / 5 fail | 79/79 pass | Giữ chặn hàng đã tiếp nhận; kiểm tra hủy hàng mới tạo khi hủy vé cuối; tranh chấp dùng writer thật và báo giá chưa thanh toán 0% |
| TextBee SMS unit | Typecheck lỗi bốn vị trí `never` | 6/6 pass | Thu thập request vào mảng có kiểu, giữ assertion chuẩn hóa số điện thoại và đủ bốn request |
| API TypeScript | Lỗi test TextBee có sẵn trên baseline | Pass | `tsc --noEmit` với TypeScript của API |

Tổng cộng 250 test có mục tiêu đã pass, không chạy toàn bộ app/monorepo test suite local. Các error log được chủ động tạo trong ca rollback/invalid provider vẫn hiện trong output của test thành công.

GitNexus đã index mới tại `4a7d4a8e9377fac2387c5834c1e8e8345aa893e5`: 23.216 nodes, 56.567 edges. Impact của helper `createMultiTicketPayment` là LOW, caller trực tiếp thuộc cùng test file. File-level impact của các test trả UNKNOWN; đã xác minh bằng cấu hình discovery và tìm tham chiếu, không coi tập caller rỗng là an toàn. `detect_changes(scope=all)` cho tám file test: ba symbol được nhận diện, risk low, không có `partial`/`truncated`. Flow index có giới hạn bao phủ được tool công bố; không dùng nó làm bằng chứng bao phủ toàn hệ thống.

Bản sửa baseline: commit `beabfe3156827ec72796bc67376b4b12b3985751`, [PR #98](https://github.com/quocan9999/vexgo/pull/98), [CI run 46711363902](https://github.com/quocan9999/vexgo/actions/runs/46711363902). Review độc lập không có phát hiện chặn; GitHub Actions đang chạy, chưa merge.

Giới hạn test race: đã đảm bảo production writer lấy khóa thật trước khi gửi cancellation; việc xác nhận cancellation đang chờ vẫn dùng khoảng đợi 100 ms có sẵn. Đây là giới hạn độ bao phủ khi máy quá chậm, không phải bằng chứng đầy đủ cho mọi lịch thực thi đồng thời.

CI run đầu của #98: **API CI và Admin CI pass toàn bộ**. Web unit tests và typecheck pass; bước lint mới lộ hai lỗi `no-explicit-any` có sẵn tại helper dịch của `support-widget.tsx:278`, trước đây bị lỗi unit test che khuất. Bổ sung kiểu tham số suy ra từ translator, không đổi runtime behavior; exact-file ESLint và Web typecheck local pass, review độc lập không có phát hiện. Cần chạy CI lại trên commit bổ sung trước merge. Bản sửa baseline vì vậy gồm cả thay đổi kiểu trong một file production Web, ngoài tám file test ban đầu.

**Baseline đã tích hợp:** head cuối `c871a55e6a89c19ef15070904c13cca266ea3dc5` pass cả API CI, Web CI và Admin CI tại [run 46712839545](https://github.com/quocan9999/vexgo/actions/runs/46712839545). Đã đối chiếu head và base trước khi merge PR #98 bằng merge commit `80ff10365635f77e9f02727d2cecaa38ad03ca7a` vào develop. Không bypass check.

PR #95: hai regression unit mới đã fail trước sửa (completed replay: `SEPAY_ORDER_NOT_FOUND`; partial retry: `PAYMENT_AMOUNT_MISMATCH`). Sau khi giữ toàn bộ combo thay vì lọc mất chặng đã thanh toán, PaymentsService unit **66/66 pass** và test HTTP/MySQL combo/replay hiện có **1/1 pass**. Chưa coi là nghiệm thu toàn bộ #95; còn HTTP partial-recovery, quyền, hành lý, migration và các consumer liên quan.

### Checkpoint payment/index của #95

- Nhánh PR gốc đã nhận merge commit `38c31de78321c76285e66551ef073162d5860789` để đồng bộ develop `80ff1036`, không conflict, không force-push.
- Test HTTP dùng AccessTokenGuard và JWT/session thật tái hiện chủ payment bị `401 UNAUTHORIZED` trước sửa; đổi sang optional auth thì chủ payment đọc được, tài khoản khác bị 403, anonymous thiếu thông tin và Bearer hỏng bị 401, polling không đổi record.
- Unit payment **67/67 pass**, HTTP payment **56/56 pass**, gồm retry có fault injection trước settlement chặng hai và replay kiểm tra payment/history không trùng. Ca chặng miễn phí đầu/cuối giữ suffix `-2`/`-1` và không gọi settlement thêm khi replay.
- API typecheck và lint đúng hai file payment pass. Review độc lập duyệt phạm vi này; không đồng nghĩa toàn bộ #95 đã sẵn sàng merge.
- Migration `20261202010000_add_order_booking_query_indexes` deploy thành công trên DB QA. Diff trước migration trả đúng ba CREATE INDEX (exit 2); diff sau migration rỗng (exit 0).
- `detect_changes(scope=all)` đầy đủ sáu file báo **CRITICAL / 1.046 flow**, không `partial`/`truncated`. Không coi đây là kết quả low/clean. Raw output cho thấy toàn bộ 3.316 changed steps chỉ có tên `success`; symbol property ở test có ID rỗng. Đã kiểm tra test không export, production không import test, và API build chỉ lấy `src`/loại tests. Reviewer độc lập xác nhận đây là quy kết theo tên property, không phải dependency runtime của frontend vào test mock. Giữ nguyên cảnh báo và bằng chứng này, không dùng `riskSharedAxes` để miễn trừ.
- Còn ghi chú không chặn: shortcut replay combo hiện chỉ kiểm số lượng/trạng thái event, cần xác minh order/provider/amount chính xác trước early return khi provider phát lại event với reference không nhất quán. Đây là logic có sẵn; đưa vào phần đánh giá tiếp/follow-up, không khẳng định đã sửa.

### Checkpoint bổ sung PR #95 — quyền và hành lý

Đã push bình thường lên nhánh gốc PR #95, head `71bc00d4014550ddf54a740eeb1a9f7e10d395b7`, gồm commit payment/index `71f393eb`, consumer quyền `90e52b97`, hành lý `71bc00d4`. Chưa merge; [CI pull request](https://github.com/quocan9999/vexgo/actions/runs/46725466663) đang chạy. Base develop được xác nhận lại là `80ff10365635f77e9f02727d2cecaa38ad03ca7a`.

| Mã | Trạng thái mới | Bằng chứng local |
| --- | --- | --- |
| INT-95-01 | Đã sửa | JWT/guard thật: owner 200, tài khoản khác 403, guest thiếu thông tin và token hỏng 401; HTTP payment 56/56 |
| INT-95-02 | Đã sửa | Unit payment 67/67; HTTP/MySQL retry sau chặng một commit, replay không thêm settlement/history; cả chặng miễn phí đầu/cuối |
| INT-95-03 | Đã sửa | MySQL tạo → hủy kiện → tiếp nhận cho package/bicycle/motorcycle; giữ phụ phí, giá và nguồn cước. Fault sau tính cước thật rollback cả xóa kiện và tiền. Ca có/chưa phân loại giữ bảng cước 60.000đ sau khi xóa kiện chưa phân loại |
| INT-95-04 | Đã sửa | Migration index deploy QA; thêm migration nullable phân loại cước hành lý. Cả hai schema QA đã có 68 migration; Prisma diff datasource → schema rỗng |
| INT-95-05 | Đã sửa | API khách hàng/kho tri thức 51/51; đánh giá unit + HTTP MySQL 33/33. Admin caller trực tiếp 149 test pass sau sửa kỳ vọng landing; hai ca checking/anonymous bổ sung pass; Admin typecheck pass. Browser UI chưa kiểm chứng |
| INT-95-06 | Đã sửa | Cấu hình giá khác biệt, xe tay ga lớn/SH và côn tay/Moto lấy motorcycleBig; unit và lifecycle MySQL với tên hàng tùy ý giữ đúng phân loại |

Các trạng thái “đã sửa” ở đây chỉ nói về commit và kiểm thử local, chưa thay thế CI bắt buộc hoặc browser bản tích hợp.

- Hành lý: lần chạy liên quan đầu 186/188 pass, hai lỗi là kỳ vọng khuyến mãi cũ. Suite history sau cập nhật 82/83 pass, còn một fixture vô tình gán mặc định Vali cho kiện cần để trống loại; sửa fixture, giữ nguyên assertion 60.000đ và null, ca riêng pass. Như vậy 83 ca history đều đã có kết quả pass trên code cuối tương ứng. Bốn suite unit cước/vận hành/persistence chạy lại cuối **78/78 pass**; bookings unit và timed points đã pass trong lượt liên quan trước đó.
- Khuyến mãi: booking chưa thanh toán hết hạn trả reservation quota và xóa ledger của booking; kiểm tra chạy hết hạn lại không giảm lần hai. Các assertion giữ lượt đã dùng ở luồng đã thanh toán/hủy khác vẫn được giữ.
- Bảo mật trực tiếp: 14 suite 203/208 pass ban đầu; năm lỗi do fixture nhân viên mang loại tài khoản khách hàng và thiếu trạng thái nhà xe. Sau sửa fixture đúng contract, HTTP auth + socket thật **31/31 pass**. Bổ sung hai ca HTTP cho tenant inactive và role/account conflict; HTTP auth cuối **21/21 pass**. Không bỏ hoặc nới kiểm tra quyền backend.
- API typecheck pass sau sửa schema, source và test; oxlint các file API thay đổi không có error (ba cảnh báo unused có sẵn). Lint Admin không có error (một cảnh báo unused có sẵn).
- Review độc lập đã duyệt bản sửa. Phát hiện trong review về đổi nguồn giá khi xóa kiện chưa phân loại đã được sửa, test MySQL tái hiện giữ nguyên assertion và pass.
- Graph mới tại `90e52b97` có 23.329 nodes / 56.886 edges / 1.104 flows; FTS đã khôi phục. Impact cước và persistence **HIGH**, shared Admin guard/layout **CRITICAL**. `detect_changes(scope=all)` trước commit quyền: 18 file, 199 flow, CRITICAL; trước commit hành lý: 12 file, 10 flow, HIGH; không partial/truncated. Đã chạy đúng caller/side effect có liên quan, không coi cảnh báo này là low. File-level schema/test trả UNKNOWN, đã đối chiếu schema, migration, nguồn caller và discovery; index flow vẫn có giới hạn bao phủ do analyzer công bố.
- PR #97 và #99 đang mở là công việc khác, không thuộc phạm vi tích hợp #94–#96 được duyệt; không thay đổi hoặc merge các nhánh đó.

Contract cụ thể: [PR #95 integration contract](../contracts/pr95-integration-contract.md). Kết quả browser cùng commit develop và kế hoạch PR92/93 vẫn chưa thực hiện.

## Checkpoint tích hợp và browser trên develop

- #95 merge `44c9cb20c4e609baffdf838ba00d85e7d45489c2`, #94 merge `d96da400ff8e64643367d51a482fca8bceff578f`, #96 merge `5fa8d7d0c09b5e1b6fc91c3703811e2ee012f378`. Dùng merge commit; #95/#94 Actions pass. Người dùng cho phép admin vượt yêu cầu review approval, sau đó yêu cầu không đợi CI xanh; #96 merge khi Actions đang chạy, chưa được coi là CI pass.
- Frontend và API QA đang chạy từ develop `5fa8d7d0`; API được generate/build lại tại commit này. Ports 3104/3105/4102, MySQL container riêng 3311. Fixture company 22, tài khoản 37–40, 96 chuyến, chỉ dữ liệu QA tự tạo; provider AI/refund giả lập 127.0.0.1:4110.
- Browser: đủ bốn sort; backend total 24, tải trang 2 tăng từ 10 lên 20; giữ response page 2 2,5 giây rồi đổi sort không append vào kết quả mới (10 card, giá mới đúng, loadingMore false).
- Browser khứ hồi: request đảo đúng station IDs; giữ return page 2 rồi đổi ngày đi, kết quả mới vẫn 10 card. Reload/đổi ngày/đổi chiều/back đã giữ đúng nhãn và identity URL.
- **INT-94-02 — lỗi mới P2, còn lỗi:** search station 2→3 (bến giữa tuyến→cuối tuyến) trả chuyến 109 lúc 08:00→14:00, 360 phút; fixture có pickup giữa tuyến 10:00 và drop-off 14:00, nên segment phải là 240 phút. Backend `search → mapTrip → computePickupAndDropoffPoints` chọn điểm đầu/cuối toàn chuyến; không truyền context station đã chọn. Frontend hiển thị đúng dữ liệu API. Cần truyền boarding/alighting context vào search mapper, giữ semantics full-route của details. Đây là phát hiện browser sau tích hợp, đưa vào nhánh follow-up.
- Theo yêu cầu cập nhật của người dùng: dừng thêm test mới; ưu tiên browser/network/log và chỉ sửa fixture test đang chặn CI. Không disable/nới assertion của kiểm tra có sẵn.
