# 03. Core Feature Specification: Review Screen & Multi-Platform Trigger

> **AI AGENT INSTRUCTION:** Giai đoạn hiện tại triển khai giao diện ôn tập trong `apps/desktop/src/features/review/` và bộ hẹn giờ chạy ngầm trong `apps/desktop/src-tauri/src/features/scheduler/`. Toàn bộ tính toán SRS và so khớp đáp án gọi từ `@hanzipop/core`.

---

## 1. Cơ chế kích hoạt theo khung giờ (Platform-Specific Triggers)

### 1.1. Trên Windows (Giai đoạn 1 — Triển khai ngay)
* **Single-Instance Guard (`src-tauri/src/lib.rs`):**
  * Sử dụng `tauri-plugin-single-instance` đảm bảo chỉ **duy nhất 1 tiến trình `hanzipop.exe`** được chạy tại một thời điểm (tránh chạy song song nhiều tiến trình dưới System Tray gây bật trùng nhiều cửa sổ popup). Nếu mở lại khi app đang chạy nền (không kèm `--minimized`), tiến trình mới sẽ tự thoát và đưa cửa sổ hiện có lên trước.
* **System Tray (`src-tauri/src/core/tray.rs`):**
  * Khởi động cùng Windows với cờ `--minimized` (ẩn vào System Tray).
  * Nhấn nút `X` trên cửa sổ sẽ ẩn về System Tray (không tắt tiến trình).
  * Menu chuột phải Tray: `Ôn tập ngay bây giờ`, `Mở Dashboard`, `Tạm dừng nhắc nhở (1 giờ)`, `Cài đặt`, `Thoát ứng dụng`.
* **Phím tắt ẩn / mở nhanh toàn cục (`tauri-plugin-global-shortcut`):**
  * Mặc định `Ctrl+Shift+H` (cấu hình được trong Cài đặt, lưu ở `device_preferences.toggle_window_shortcut`).
  * Bấm phím tắt ở bất kỳ đâu trên Windows để ẩn nhanh cửa sổ đang mở về Tray, hoặc mở lại & focus ngay cửa sổ đang ẩn.
* **Background Scheduler (`src-tauri/src/features/scheduler/service.rs`):**
  * Chạy vòng lặp `tokio::spawn` kiểm tra mỗi **15 giây**.
  * Kích hoạt khi: không bị pause/snooze + không có phiên ôn đang mở + thứ và `HH:MM` (Local Time) khớp `user_settings.schedule_times_json` + chưa trigger trong phút hiện tại (kiểm tra cả RAM lẫn `last_scheduler_trigger_key` lưu trong SQLite `device_preferences`) + có từ đến hạn/từ mới cần học (bao gồm cả thẻ Từ và thẻ Ảnh).
  * **Auto-Popup:** Chuyển cửa sổ sang kích thước Focus (`560x640px`, giữa màn hình) -> `unminimize()` -> `show()` -> `set_always_on_top(device_pref.always_on_top)` -> `set_focus()` -> emit sự kiện `scheduler:trigger-review`.
* **Auto-Close khi hoàn thành:**
  * Khi trả lời đúng 100% thẻ trong phiên -> Hiện màn chúc mừng ngắn **1.5 giây** -> kích hoạt `syncEngine.syncNow()` chạy ngầm -> gọi command `window_complete_review_and_hide` để tắt `always_on_top` và ẩn cửa sổ về System Tray.

### 1.2. Trên iOS & Android (Giai đoạn 2 — Chuẩn hóa sẵn hành vi)
* Không dùng Auto-Popup đè ứng dụng khác (vi phạm chính sách Apple App Store & Google Play).
* Khi nhận thay đổi `user_settings.schedule_times_json` từ Sync, ứng dụng Mobile tự động lập lịch **Local Repeating Notifications** (qua `expo-notifications`).
* Khi người dùng chạm thông báo -> Mở thẳng màn hình Review qua Deep Link `hanzipop://review`. Khi hoàn thành phiên -> Tự động chạy `syncEngine.syncNow()` để Windows cập nhật ngay lập tức.

---

## 2. Đặc tả Màn hình Ôn tập chính (`apps/desktop/src/features/review/`)

### 2.1. Bố cục giao diện (`FocusLayout`)
```text
+-------------------------------------------------------+
| [Tiến độ: 3 / 10 từ]  [======--------]   [Hoãn 10p]*  |
+-------------------------------------------------------+
|                                                       |
|                  +-----------------+                  |
|                  |     学 习       |  <-- Hanzi 72px+ |
|                  +-----------------+                  |
|                                                       |
|          [🔊 Nghe phát âm]   [HSK 1 • Bộ: Cơ bản]      |
|                                                       |
|   +-----------------------------------------------+   |
|   | [Khu vực Hint 3 cấp độ - Ẩn mặc định]         |   |
|   |  Cấp 1: xué xí                                |   |
|   |  Cấp 2: 我每天学习中文 / h__ t__              |   |
|   |  Cấp 3: Đáp án: học tập; học                  |   |
|   +-----------------------------------------------+   |
|                                                       |
|   Nhập nghĩa tiếng Việt:                              |
|   +-----------------------------------------------+   |
|   |  [ Ô nhập liệu tự động focus...            ]  |   |
|   +-----------------------------------------------+   |
|                                                       |
|   [💡 Gợi ý (Ctrl+H)]          [Kiểm tra (Enter)]     |
+-------------------------------------------------------+
* Nút [Hoãn 10p] ẩn đi nếu Strict Mode đang bật.
```

### 2.2. Hệ thống Gợi ý 3 cấp độ & Phản hồi
* **Cấp 0:**
  * **Thẻ Từ (`cardMode = 'word'`):** Hiện chữ Hán lớn (`Noto Sans SC`, `Microsoft YaHei`), tự phát âm tiếng Trung (`zh-CN`) nếu `auto_play_audio = true`.
  * **Thẻ Ảnh (`cardMode = 'image'`, nếu từ có `image_data`):** Hiện ảnh chuẩn hóa `400×300 px` (tỉ lệ `4:3`), tạm ẩn Chữ Hán và nút nghe phát âm để người học nhớ lại theo hình ảnh. Dùng `matchImageAnswer()` chấp nhận Nghĩa tiếng Việt, Chữ Hán, hoặc Pinyin.
* **Cấp 1 (`Ctrl + H` lần 1):**
  * Thẻ Từ: Hiện Pinyin có dấu thanh + đọc lại phát âm.
  * Thẻ Ảnh: Hiện Chữ Hán + Pinyin + nút/âm thanh phát âm.
* **Cấp 2 (`Ctrl + H` lần 2):** Hiện câu ví dụ tiếng Trung + gợi ý che chữ tiếng Việt (`học tập` -> `h__ t__`).
* **Cấp 3 (`Ctrl + H` lần 3):** Hiện toàn bộ đáp án và nghĩa câu ví dụ. Đánh dấu thẻ thất bại lượt này ($q = 1$), yêu cầu người dùng gõ lại đúng nghĩa rồi đẩy thẻ về cuối phiên.
* **Khi nhấn `Enter`:**
  * Dùng `matchVietnameseAnswer()` (thẻ Từ) hoặc `matchImageAnswer()` (thẻ Ảnh) từ `@hanzipop/core`.
  * **Đúng:** Viền xanh, tiếng "ting", tự mở lộ Chữ Hán/Pinyin/Nghĩa đầy đủ trong 900ms (hoặc nhấn `Enter` qua ngay), gọi `calculateNextSrs(..., { maxIntervalDays })` cập nhật độc lập lịch Từ (`status`, `next_review_at`) hoặc lịch Ảnh (`image_status`, `image_next_review_at`) vào SQLite + `sync_outbox`.
  * **Sai:** Rung ô nhập, viền đỏ, bôi đen toàn bộ text để gõ lại ngay. Sai 2 lần liên tiếp tự mở Hint Cấp 1.

### 2.3. Phím tắt bắt buộc (Windows)
* `Enter`: Kiểm tra đáp án / Sang thẻ tiếp theo.
* `Ctrl + H`: Mở bậc gợi ý tiếp theo.
* `Ctrl + Space`: Nghe lại phát âm tiếng Trung.

### 2.4. Chế độ Ôn tập theo bộ (`mode = 'deck_all'` qua `/review?deckId=...&returnTo=...&limit=...`)
* Kích hoạt thủ công từ nút **"Ôn tập theo bộ"** trên Dashboard (`DeckPracticePickerDialog`), ngay sau khi Import thành công (`FileImportTab`), hoặc trực tiếp trên từng bộ từ tại tab Quản lý (`DeckWordManagerTab`).
* Trước khi vào phiên, dialog `DeckPracticePickerDialog` cho phép chọn giữa **2 chế độ**:
  1. **Ôn tất cả:** Ôn toàn bộ các từ chưa hoàn thành trong chu kỳ hiện tại của bộ từ.
  2. **Chọn số lượng từ muốn ôn trong đợt:** Chọn nhanh (5, 10, 20, 30) hoặc nhập số lượng tùy ý (tối đa bằng số từ còn lại trong chu kỳ).
* Dùng `buildDeckReviewQueue()` từ `@hanzipop/core`: xáo trộn ngẫu nhiên các từ chưa ôn trong chu kỳ (không lọc theo `next_review_at`, quota ngày, `words_per_session`, hoặc cờ `is_active`), đồng thời với mỗi từ có ảnh đính kèm, chọn ngẫu nhiên hiển thị dạng **Từ (`word`)** hoặc **Ảnh (`image`)**.
* Sau khi người dùng trả lời chính xác một từ trong phiên, hệ thống đánh dấu `vocab_id` đó đã ôn trong chu kỳ (`deck_cycle_done:<userId>:<deckId>`) để không xuất hiện lại ở các đợt tiếp theo cho đến khi ôn hết toàn bộ từ của bộ đó (lúc đó chu kỳ tự động đặt lại; người dùng cũng có thể bấm **Đặt lại chu kỳ** trong dialog).
* Giao diện hiển thị nhãn **Ôn tập theo bộ: &lt;Tên bộ&gt;** và nút **Quay lại** thay cho nút **Hoãn 10p**.
* Khi hoàn thành (hoặc bấm Quay lại), tự giải phóng trạng thái scheduler và điều hướng về màn hình trước (`returnTo`) thay vì ẩn cửa sổ xuống System Tray.