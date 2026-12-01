# Kế hoạch sửa lỗi sau tích hợp PR92–96

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Không tự triển khai trong lượt chỉ lưu báo cáo/kế hoạch này.

**Goal:** Sửa các lỗi còn được chứng minh trên develop sau tích hợp; khôi phục đặt vé khứ hồi, giữ đúng điểm đón/trả và thông tin tiền/hành lý.

**Architecture:** Backend tiếp tục quyết định báo giá, quyền, trạng thái và refund. Frontend dùng identity và quote backend, không tính lại business rule. Mỗi nhóm sửa có commit riêng, tránh refactor ngoài phạm vi.

**Tech Stack:** Customer Next.js/React, NestJS, Prisma/MySQL; dùng phiên bản có sẵn trong lockfile.

**Spec:** [Báo cáo tích hợp và bằng chứng](../../audits/2026-12-02-pr94-96-integration-review.md). Giữ lịch sử [PR92](../../audits/2026-12-01-pr92-browser-follow-ups.md) và [PR93](../../audits/2026-12-01-pr93-browser-verification.md).

## Workspace, phạm vi và ràng buộc

- Nhánh đã tạo: `feature/fix-pr92-pr93-follow-ups`, base `5fa8d7d0c09b5e1b6fc91c3703811e2ee012f378` của origin/develop. Worktree `C:/Users/trinh/.codex/worktrees/pr94-96-integration/vexgo`. Không checkout/sửa nhánh `feat/ai-chatbot-rag-improvements` hoặc tiến trình của agent khác.
- Trước thực hiện: đọc AGENTS root và apps/web, kiểm tra remote develop có tiến thêm không; nếu có thì đồng bộ và xác minh lại các ca bị ảnh hưởng. Báo cáo này chưa thực hiện sửa source của nhánh follow-up.
- Theo chỉ đạo mới nhất: **không viết thêm test mới**, ưu tiên browser + Network + log + DB. Chạy check tĩnh có mục tiêu; chỉ cập nhật test có sẵn nếu selector/fixture không còn đúng contract. Không chạy cả app/monorepo suite, không bỏ/nới kiểm tra để có CI xanh. Không chờ CI là điều kiện hoàn tất theo chỉ đạo hiện tại, nhưng luôn công bố trạng thái thật.
- Npm scripts/dependencies chạy từ root với `--workspace`; không cài package mới. Không cần schema migration cho các sửa UI. Nếu phải bổ sung field response để mapping bến, cập nhật contract và consumer, không đổi schema lưu trữ.
- QA riêng API4102/Web3104/Admin3105/MySQL3311, database `vexgo_pr94_96_qa`; chỉ dữ liệu company22 tự tạo. Callback/refund giả lập loopback4110. Không thanh toán/hoàn tiền thật.
- GitNexus impact trước mỗi sửa symbol; cảnh báo HIGH/CRITICAL phải được báo trước sửa. `detect_changes(scope=all)` đầy đủ trước từng commit; UNKNOWN không có nghĩa an toàn. Commit Conventional tiếng Việt có dấu, body bullet theo AGENTS. Force-add chỉ đúng tài liệu vì docs đang ignore.

## Bằng chứng và phạm vi graph

Index tại đúng base SHA, GitNexus1.6.12, 23.423 nodes/57.164 edges/1.105 flows. Không có PDG đã được xác minh cho các hàm dưới; không suy diễn đường phụ thuộc từ zero. Lần thực hiện phải chạy lại impact trên diff hiện tại.

| Target | Kết quả hiện tại | Phạm vi cần giữ |
| --- | --- | --- |
| generateRoundTripComboCode | LOW, caller RoundTripBooking.handleSubmit | Hai request booking, draft, mã thanh toán dùng cùng combo |
| mapTrip | LOW, caller TripsService.search/getDetails | Search theo segment; details full route không bị đổi ngoài ý muốn |
| DropdownSelect | **HIGH**, 2 caller/3 flows | TripList và test dropdown; giữ bốn sort, native keyboard và các filter khác |
| InvoicePage / CancelTicketPage / TripDetailPage | UNKNOWN | Source xác nhận các route import trực tiếp; không coi là không có consumer |

Source đã kiểm tra ở base: combo generator240–242 và DTO250; TripDetailPage111–125; fallback one-way191–193/round-trip610,648; cancel586–603; invoice1030,1247–1250,1677; API mapper301–302,446, search1682. Dòng chỉ là mốc, xác nhận lại khi source thay đổi.

## Thứ tự thực hiện

### 1. P1 — Khôi phục mã khứ hồi hợp lệ (INT-64-01)

**Files:** `apps/web/src/features/booking/components/round-trip-booking.tsx`; đối chiếu nhưng không nới `apps/api/src/bookings/dto/create-booking.dto.ts`.

**Contract:** `generateRoundTripComboCode(): string` phải khớp `/^(?:COMBO|RT)-[A-Z0-9_-]{4,44}$/i`, cùng một giá trị cho hai booking, draft và nội dung thanh toán. Giữ cơ chế bù trừ nếu chặng hai lỗi.

- [ ] Tái hiện browser chọn trip109/157, ghế hai chiều → hiện tại POST đầu400 comboCode, holds được cleanup.
- [ ] Chỉ đổi prefix generator thành `RT-`, giữ phần suffix và một lần tạo mã trong handleSubmit; không sửa regex backend để chấp nhận mã trái contract.
- [ ] Browser tạo khứ hồi hai ghế đi + một ghế về: tổng vé460.000đ, promo QA20K áp dụng đúng quote chặng đi, tổng online440.000đ; không trừ20.000đ thêm lần hai ở chặng về.
- [ ] Bật hành lý25.000đ mỗi chiều; đối chiếu hai booking/shipment lưu riêng, tổng cước50.000đ trả tại bến, không cộng vào online. Kiểm tra bỏ “giống chuyến đi” và chỉnh riêng chiều về.
- [ ] Callback giả lập combo440.000đ rồi replay: hai chặng trả về thanh toán đúng, không thêm payment/history; kiểm tra invoice và tổng cước hai chiều. Đổi thứ tự chọn chuyến không đảo sai chiều/ID.
- [ ] Cập nhật contract khứ hồi nếu cần mô tả mã; commit `fix(web): tạo mã khứ hồi đúng hợp đồng API`.

### 2. P1 — Giữ điểm đón/trả từ tìm kiếm sang booking (INT-96-05)

**Files:** `apps/web/src/app/[locale]/(public)/trips/[tripId]/page.tsx`, `apps/web/src/features/booking/components/one-way-booking.tsx`, `round-trip-booking.tsx`, `apps/web/src/features/trips/services/trips.api.ts`; nếu thiếu identity trong response, sửa `apps/api/src/trips/trips.service.ts` và contract liên quan.

**Interfaces:** Bổ sung props lựa chọn ban đầu theo station ID cho hai booking component. Phân biệt `diemDonTraId` (bến) với `diemDonTraChuyenXeId` (điểm của chuyến). Không so sánh station URL với `ApiTripStopPoint.id` vốn đang là trip-stop ID.

- [ ] Xác minh response details có đủ station identity chưa; nếu thiếu, bổ sung `stationId` số ổn định cho pickup/dropoff mapper và type client, giữ field cũ tương thích.
- [ ] Parse positive safe integer từ query ở TripDetailPage, truyền ID đã chọn xuống component. Mapping đúng loại DON/TRA, chiều về đảo from/to; tên hiển thị không dùng làm khóa vì có thể trùng.
- [ ] Khi mở form, ưu tiên điểm khớp identity tường minh; dùng fallback hiện có cho link không có station context. Nếu URL có ID không còn hợp lệ, báo cần chọn lại, không âm thầm chọn bến khác rồi thu phụ phí.
- [ ] Không reset lựa chọn người dùng sau rerender/refetch; đổi trip thực sự thì giải quyết lại identity theo trip mới.
- [ ] Browser1→3 phải chọn đúng điểm cuối, phụ phí0; 2→3 chọn bến giữa, phụ phí10.000đ theo backend. Thử link trực tiếp không IDs, ID không tồn tại, bến cùng tên, roundtrip3→1; inspect cả payload/snapshot vé.
- [ ] Commit `fix(web): giữ bến đã chọn khi mở biểu mẫu đặt vé`.

### 3. P1/P2 — Quote và nội dung hủy vé (PR93-01/02)

**Files:** `apps/web/src/features/tickets/components/cancel-ticket-page.tsx`, từ điển locale tương ứng đang được component dùng. API refund không đổi.

**Contract:** Hiển thị `cancelFee`/`refundAmount` từ báo giá backend cho đúng tập vé được chọn; không suy ra `price - fee` cho vé chưa thanh toán. Sau POST, response hủy là nguồn số tiền cuối.

- [ ] Thay nhánh tính quote multi bằng tổng quote từng vé được chọn từ lookup. Không giả định một tỷ lệ fee chung khi backend cung cấp phí/số tiền riêng. Vé thiếu quote phải yêu cầu tra cứu lại, không tự tính số tiền hoàn.
- [ ] Điều kiện copy xác nhận/success dựa trên refundAmount>0. Với0: nêu rõ không phát sinh khoản hoàn, bỏ hướng dẫn nhận tiền và phần đồng ý nhắc tiền hoàn. Giữ việc đồng ý hủy vé.
- [ ] Browser đơn chưa thanh toán1vé/2vé; chọn1/chọn2, hủy một phần/toàn bộ: luôn hoàn0, DB không có HOAN_TIEN, ghế được trả. Giữ ca sai điện thoại và quote hết hiệu lực báo lỗi đúng.
- [ ] Browser vé đã thanh toán giá sau giảm140.000đ/fee14.000đ/refund126.000đ vẫn đúng; không dùng giá niêm yết150.000đ. Fakeprovider nhận đúng số tiền và idempotency key, retry không hoàn thêm.
- [ ] Kiểm tra Việt/Anh, cả hai alias route cancel-ticket và tickets/[ticketId]/cancel; commit `fix(web): hiển thị báo giá hoàn vé theo backend`.

### 4. P2 — Giờ và thời lượng theo segment tìm kiếm (INT-94-02)

**Files:** `apps/api/src/trips/trips.service.ts`; contract tìm chuyến, consumer `apps/web/src/features/trips/services/trips.api.ts` và `components/trip-list.tsx` chỉ khi response cần field mới.

**Interface:** `mapTrip` nhận context search tùy chọn, phân giải cặp stop từ IDs đã validate tại `TripsService.search`. Không bắt details phải có search context. Backend xác định timezone/thời điểm thực.

- [ ] Dùng thoiGianDuKien/phutLech và thứ tự stop để lấy boarding/alighting của segment hợp lệ; không lấy first pickup/last dropoff toàn tuyến cho request có bến cụ thể. Giữ ISO timestamps, tính chênh theo thời điểm, không sort chuỗi ngày DD-MM-YYYY.
- [ ] Trip109 station2→3 phải trả10:00→14:00/240phút; full1→3 vẫn08:00→14:00/360phút. Chiều về cũng đúng. Không trả điểm xuống nằm trước điểm lên.
- [ ] Đối chiếu sort theo giờ lên tại bến, filter giờ, và phân trang count/order trên toàn tập trước paginate; không chỉ sửa label trên card hoặc sort lại từng trang ở frontend.
- [ ] Browser tìm theo tỉnh không có station, bến, qua ngày, qua nửa đêm, đổi chiều, reload; details không context vẫn giữ full route. Chỉ HTTP QA + targeted check tĩnh; commit `fix(api): ánh xạ thời gian theo chặng khách tìm kiếm`.

### 5. P2 — Tổng khối lượng hóa đơn (INT-96-06)

**Files:** `apps/web/src/features/payments/components/invoice-page.tsx`.

- [ ] Sửa reduce tổng cargo weight thành tổng weight đơn vị × quantity hợp lệ, đồng nhất payment-page. Với record legacy thiếu quantity, xác nhận fallback hiện có của mapper rồi dùng cùng quy ước; không nhân lại khi nguồn đã là tổng.
- [ ] Booking một dòng2kiện×5kg → badge10kg, cước50.000đ giữ đúng; nhiều dòng, quantity1, không cargo; kiểm tra tổng hai chiều sau task1. Chi tiết từng kiện vẫn thể hiện weight đơn vị rõ ràng.
- [ ] Browser reload invoice, Việt/Anh và mobile; commit `fix(web): cộng khối lượng hành lý theo số kiện`.

### 6. P2 — Tìm kiếm dropdown điểm đón/trả (PR92-02)

**Files:** `apps/web/src/features/trips/components/trip-list.tsx` (`DropdownSelect`, các caller điểm đón/trả). Không thay bốn sort bằng control khác.

- [ ] **Báo cảnh báo HIGH** từ graph trước chỉnh shared DropdownSelect. Thêm chế độ searchable tùy chọn chỉ bật cho địa điểm; giữ hành vi sort/filter khác.
- [ ] Ô tìm kiếm lọc nhãn không phân biệt hoa/thường, hỗ trợ tiếng Việt; empty state Việt/Anh. Giá trị lưu theo ID, không theo chuỗi lọc; giữ lựa chọn ngay cả khi option chưa có ở trang mới.
- [ ] Bàn phím nhập/Arrow/Enter/Escape, click ngoài, focus khi đóng; menu dưới trigger, không tràn ngang375px. Không tự submit form khi Enter chọn option.
- [ ] Browser dữ liệu QA ít nhất31 điểm, chọn điểm không có ở trang đầu rồi tải thêm/đổi sort; request giữ IDs. Xác minh bốn sort vẫn đủ và không thêm search vào sort nếu không cần; commit `fix(web): hỗ trợ tìm nhanh điểm đón trả`.

### 7. Kiểm chứng khoảng trống và cập nhật test hiện có

**Files:** chỉ test payment-page hiện có bị selector drift nếu xác nhận hành vi UI đúng; không tạo file test mới.

- [ ] Sau task1 kiểm tra modal chi tiết chuyến mở/đóng thực tế. Với bốn lỗi `Cước hàng`, scope truy vấn vào summary/section đúng thay vì xóa assertion. Với hai lỗi close, query accessible name thực tế sau khi xác minh nút tồn tại/dùng được; nếu nút hỏng thì sửa UI trước.
- [ ] Chỉ chạy file payment-page liên quan nếu có chỉnh test; không chạy toàn Web suite. Typecheck/lint các phần đã đổi. Ghi CI thật, không chờ xanh nếu user vẫn giữ chỉ đạo hiện tại.
- [ ] Xác minh picker mở lại không chọn trên hai bến trùng tên; filter điểm nhiều trang, reset chatbot trong recovery. Chỉ đưa vào danh sách sửa nếu tái hiện thất bại; không mặc định mở rộng scope.
- [ ] INT-95-07 là điều tra riêng: đối chiếu source và HTTP event replay reference/order/provider/amount bất nhất trước khi quyết định có bug. Nếu xác nhận, lập commit backend riêng với impact; không sửa phỏng đoán.

## Nghiệm thu và báo cáo

- [ ] Chạy Web/API từ cùng SHA chứa bản sửa; ghi SHA, runtime mode, fixture IDs, Network outcomes và DB state. Không tuyên bố toàn bộ pass nếu khứ hồi hoặc quyền chưa xác minh.
- [ ] Recheck bốn sort, loadmore/stale response, giữ endpoint IDs để bảo vệ phần PR92/94/96 đã đạt. Không đưa lỗi phân trang đã sửa vào backlog lần nữa.
- [ ] Mỗi commit chỉ stage file cần thiết, `git diff --check`, impact/detect_changes đầy đủ; không commit env, token, manifest tài khoản hoặc provider secret. Theo dõi CI và báo kết quả thật.
- [ ] Cập nhật bảng trạng thái audit với bằng chứng mới; giữ lịch sử, không xóa lỗi chỉ vì source trông đúng. Không merge thêm PR97/99 trong phạm vi này.

## Review focus

1. Hai chặng khứ hồi phải cùng mã; failure chặng hai phải giải phóng/bù trừ đúng, không để chặng một mồ côi.
2. Bến URL và trip-stop không chung namespace; bến trùng tên không được làm đổi vé/phụ phí.
3. Vé chưa thanh toán không có tiền hoàn; vé đã giảm giá hoàn theo giá thực trả.
4. Thời gian segment phải nhất quán với filter/sort/pagination và timezone backend.
5. Shared dropdown phải giữ sort và keyboard; tổng kg không làm đổi nguồn cước backend.

Kế hoạch đã self-review theo các bằng chứng trên. Chỉ tài liệu được tạo trong lượt này; các checkbox triển khai còn mở.
