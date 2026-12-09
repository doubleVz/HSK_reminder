# 04. Feature Specifications: Import, Dashboard, Auth & Settings

> **AI AGENT INSTRUCTION:** Bốn tính năng này hiển thị trong `MainLayout` (Sidebar bên trái, kích thước cửa sổ mặc định `1024x720px`). Mọi thao tác ghi dữ liệu phải ghi vào Local SQLite kèm `sync_outbox` để tự động đồng bộ sang Mobile sau này.

---

## 1. Feature: Import Dữ liệu & Kho Từ Gợi Ý (`apps/desktop/src/features/vocab-import/`)
* **Tab 1 — Import từ file (CSV / Excel `.xlsx` / JSON + Ảnh minh họa):**
  * Kéo thả file, cung cấp nút **Tải file mẫu (.xlsx / .csv)**.
  * Mapping cột tự động (`hanzi`, `pinyin`, `meaning_vi`, `example_cn`, `example_vi`, `image_data`) và cho phép chỉnh tay.
  * **Import & Bộ lọc chuẩn hóa ảnh (`imageProcessor.ts`):** Ảnh là tùy chọn (có từ có ảnh, có từ không). Hỗ trợ chọn nhiều ảnh hàng loạt (tự ghép theo tên file/Chữ Hán/Pinyin/cột Ảnh) hoặc chọn ảnh trực tiếp từng dòng. Mọi ảnh import đều đi qua bộ lọc Canvas crop giữa & resize đồng bộ đúng kích thước **`400×300 px`** (tỉ lệ `4:3`, WebP/JPEG nhẹ lưu trong SQLite `image_data`).
  * Sử dụng `validateImportRows()` từ `@hanzipop/core` để kiểm tra lỗi, phát hiện từ trùng (`Bỏ qua` hoặc `Cập nhật nghĩa`).
  * Lưu hàng loạt vào SQLite + `sync_outbox` trong **1 Transaction duy nhất** và tự tạo `srs_progress` trạng thái `'new'` cho cả lịch Từ và lịch Ảnh. Hiển thị nút **"Ôn tập theo bộ"** ngay trong thông báo thành công để mở dialog chọn ôn tất cả hoặc chọn số lượng từ trong đợt cho bộ vừa import.
* **Tab 2 — Kho từ gợi ý của App (Built-in Suggested Decks):**
  * Tích hợp sẵn HSK 1, HSK 2, HSK 3 và Giao tiếp cơ bản (JSON đóng gói cục bộ). Cho xem trước danh sách và thêm vào lộ trình với 1 click.
* **Tab 3 — Quản lý Bộ từ & Từ vựng:**
  * Nút **"Ôn tập theo bộ"** trên từng dòng bộ từ (mở `DeckPracticePickerDialog` chọn **Ôn tất cả** hoặc **Chọn số lượng từ trong đợt**, không lặp lại từ đã trả lời đúng cho đến khi hết bộ); **nút "Xuất Excel" (`.xlsx`)** để xuất toàn bộ từ vựng của bộ từ đó; bật/tắt `is_active` cho từng bộ từ; tìm kiếm, thêm/sửa (hỗ trợ tải/đổi/xóa ảnh chuẩn hóa `400×300 px`)/xóa mềm (`deleted_at`) từng từ.

---

## 2. Feature: Dashboard Thống kê (`apps/desktop/src/features/dashboard/`)
* **4 thẻ KPI tổng quan:**
  1. **Chuỗi ngày học (Streak):** Tính từ bảng `review_logs` (gộp chung tất cả thiết bị Windows + Mobile).
  2. **Tiến độ hôm nay:** Số từ đã ôn / Số từ đến hạn + nút **"Ôn tập ngay"** và nút **"Ôn tập theo bộ"** (mở `DeckPracticePickerDialog` chọn bộ từ và chọn **Ôn tất cả** hoặc **Chọn số lượng từ trong đợt**).
  3. **Tổng từ đã thuộc (Mastered):** Tỷ lệ từ đạt trạng thái `'mastered'`.
  4. **Tỷ lệ chính xác 7 ngày (Retention Rate):** % trả lời đúng không xem đáp án.
* **Biểu đồ phân bổ SRS (Donut/Bar):** `New`, `Learning`, `Review`, `Mastered`.
* **Bản đồ nhiệt chuyên cần (Heatmap 90 ngày):** Đậm nhạt theo tổng lượt ôn mỗi ngày.
* **Top 10 "Từ hay quên nhất" (Leeches):** Sắp xếp theo `lapses` giảm dần.

---

## 3. Feature: Đăng nhập, Đồng bộ & Chuẩn Store (`apps/desktop/src/features/auth/`)
* **Đăng nhập / Đăng ký / Quên mật khẩu:** Email + Mật khẩu qua **Supabase Auth** (dễ dàng mở rộng thêm Google Sign-In & Sign in with Apple ở giai đoạn Mobile).
* **Offline Persistence & Guest Mode:**
  * Lưu session cục bộ; mất mạng vẫn học bình thường, không đẩy về trang đăng nhập.
  * Cho phép dùng thử `local_guest`; khi đăng nhập/đăng ký sẽ migrate toàn bộ `user_id` từ `local_guest` sang UUID thật và đẩy vào `sync_outbox`.
* **Thanh trạng thái đồng bộ (Sync Status Indicator):** Hiển thị ở chân Sidebar (`Đã đồng bộ HH:MM` / `Đang đồng bộ...` / `Đang chờ đồng bộ (N mục)` / `Offline`) kèm nút **Đồng bộ ngay**.
* **BẮT BUỘC cho Apple App Store (Guideline 5.1.1(v)) — Xóa tài khoản:**
  * Trong mục Quản lý tài khoản phải có nút **"Xóa vĩnh viễn tài khoản"** (yêu cầu xác nhận nhập lại email/mật khẩu).
  * Gọi Supabase Edge Function `delete-account` để xóa toàn bộ dữ liệu người dùng trên Cloud + `auth.users`, sau đó xóa sạch dữ liệu phiên Local. Làm chuẩn từ bây giờ để khi lên App Store không bị Apple từ chối duyệt.

---

## 4. Feature: Cài đặt Ứng dụng (`apps/desktop/src/features/settings/`)

Chia rõ 2 nhóm dữ liệu để không xung đột khi đồng bộ đa thiết bị:

### 4.1. Nhóm Đồng bộ Đa thiết bị (`user_settings` — Synced)
* **Lịch khung giờ học:** Danh sách giờ (`09:30`, `14:30`, `20:00`...) và các ngày trong tuần (`T2..CN`).
* **Quy tắc ôn tập:** Số từ/phiên (`3–30`, mặc định `10`), từ mới tối đa/ngày (`15`), **Mức trần chu kỳ lặp tối đa (`max_interval_days`, mặc định `365` ngày, `0` = không giới hạn) kèm tùy chọn áp dụng ngay để kéo các thẻ vượt trần về hàng đợi**, chế độ Nghiêm khắc (`Strict Mode`), cho phép gõ tiếng Việt không dấu, tự động phát âm thanh.

### 4.2. Nhóm Cục bộ theo thiết bị (`device_preferences` — Local Only)
* **Tích hợp Windows:** Khởi động cùng Windows (`tauri-plugin-autostart`), luôn hiển thị trên cùng (`always_on_top`), **phím tắt toàn cục ẩn/mở nhanh cửa sổ (`toggle_window_shortcut`, mặc định `Ctrl+Shift+H`)**, nút **"Thử nghiệm Popup ngay"**.
* **Giao diện:** Light / Dark / System.
* **Cập nhật & Sao lưu:** Nút **"Kiểm tra cập nhật phiên bản"** (gọi `useAppUpdater`) và nút **Xuất Backup JSON/CSV**.