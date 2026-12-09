# 02. Database Schema, Multi-Device Sync Engine & SRS Algorithm

> **AI AGENT INSTRUCTION:** Đây là tài liệu xương sống đảm bảo dữ liệu trên **Windows, iOS và Android** đồng bộ chính xác 100%, không mất lịch sử khi học Offline trên nhiều thiết bị cùng lúc và không bị lỗi lệch giờ đồng hồ máy (Clock Skew).

---

## 1. Thiết kế Cơ sở dữ liệu Local thống nhất (Unified SQLite Schema)

Schema này nằm tại `packages/core/src/db/schema.sql.ts` và được dùng giống hệt nhau cho:
* **Windows:** `%APPDATA%/com.hanzipop.app/hanzipop.db` (via Rust `rusqlite` bundled).
* **iOS & Android (Phase 6):** App Documents Directory `hanzipop.db` (via `expo-sqlite`).

Bật bắt buộc: `PRAGMA journal_mode = WAL;` và `PRAGMA foreign_keys = ON;`.

### 1.1. Các bảng đồng bộ đa thiết bị (Synced Tables)
Mọi bảng đồng bộ đều dùng **UUID v4** làm khóa chính (sinh ở client để tạo được khi Offline), có trường `updated_at` (ISO 8601 UTC từ client) và `deleted_at` (Soft Delete / Tombstone — **cấm dùng lệnh `DELETE` cứng**).

```sql
-- 1. Bộ từ vựng
CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    source TEXT NOT NULL DEFAULT 'user',    -- 'user' | 'preset_hsk'
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);

-- 2. Từ vựng tiếng Trung
CREATE TABLE IF NOT EXISTS vocabularies (
    id TEXT PRIMARY KEY,
    deck_id TEXT NOT NULL REFERENCES decks(id),
    user_id TEXT NOT NULL,
    hanzi TEXT NOT NULL,
    traditional TEXT,
    pinyin TEXT NOT NULL,
    meaning_vi TEXT NOT NULL,               -- Các nghĩa ngăn cách bởi ';'
    example_cn TEXT,
    example_vi TEXT,
    hsk_level INTEGER,
    image_data TEXT,                        -- Ảnh chuẩn hóa 400x300 (WebP/JPEG Data URL, optional)
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_vocab_deck ON vocabularies(deck_id);
CREATE INDEX IF NOT EXISTS idx_vocab_user_hanzi ON vocabularies(user_id, hanzi);

-- 3. Tiến độ lặp lại ngắt quãng (SRS song song: Chữ Hán & Ảnh minh họa)
CREATE TABLE IF NOT EXISTS srs_progress (
    vocab_id TEXT PRIMARY KEY REFERENCES vocabularies(id),
    user_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',     -- 'new' | 'learning' | 'review' | 'mastered'
    ease_factor REAL NOT NULL DEFAULT 2.5,
    interval_days REAL NOT NULL DEFAULT 0,
    repetitions INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    next_review_at TEXT NOT NULL,
    last_reviewed_at TEXT,
    image_status TEXT NOT NULL DEFAULT 'new',
    image_ease_factor REAL NOT NULL DEFAULT 2.5,
    image_interval_days REAL NOT NULL DEFAULT 0,
    image_repetitions INTEGER NOT NULL DEFAULT 0,
    image_lapses INTEGER NOT NULL DEFAULT 0,
    image_next_review_at TEXT,
    image_last_reviewed_at TEXT,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_srs_due ON srs_progress(user_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_srs_image_due ON srs_progress(user_id, image_next_review_at);

-- 4. Lịch sử ôn tập (Append-Only Event Log — KHÔNG BAO GIỜ SỬA/XÓA)
CREATE TABLE IF NOT EXISTS review_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    vocab_id TEXT NOT NULL REFERENCES vocabularies(id),
    session_id TEXT NOT NULL,
    device_id TEXT NOT NULL,                -- Phân biệt học trên Windows / iOS / Android
    card_mode TEXT NOT NULL DEFAULT 'word', -- 'word' | 'image'
    quality INTEGER NOT NULL,               -- 0..5
    hint_level_used INTEGER NOT NULL DEFAULT 0,
    response_time_ms INTEGER NOT NULL,
    is_correct INTEGER NOT NULL,
    reviewed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_date ON review_logs(user_id, reviewed_at);

-- 5. Cài đặt học tập (ĐỒNG BỘ GIỮA CÁC THIẾT BỊ)
CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    schedule_times_json TEXT NOT NULL DEFAULT '["09:30","14:30","20:00"]',
    schedule_days_json TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]',
    words_per_session INTEGER NOT NULL DEFAULT 10,
    new_words_per_day INTEGER NOT NULL DEFAULT 15,
    max_interval_days INTEGER NOT NULL DEFAULT 365, -- Trần interval_days (0 = không giới hạn)
    strict_mode INTEGER NOT NULL DEFAULT 0,
    ignore_vn_diacritics INTEGER NOT NULL DEFAULT 0,
    auto_play_audio INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);
```

### 1.2. Các bảng cục bộ theo thiết bị (Device-Only Tables — KHÔNG ĐỒNG BỘ)
```sql
-- 6. Cài đặt đặc thù từng thiết bị (Windows khác iOS/Android)
CREATE TABLE IF NOT EXISTS device_preferences (
    key TEXT PRIMARY KEY,                   -- 'device_id', 'autostart_windows', 'always_on_top', 'theme', 'last_pulled_cursor', 'active_user_id', 'last_scheduler_trigger_key', 'toggle_window_shortcut'
    value TEXT NOT NULL
);

-- 7. Hàng đợi thay đổi chờ đẩy lên Cloud (Offline Outbox Pattern)
CREATE TABLE IF NOT EXISTS sync_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name TEXT NOT NULL,               -- 'decks' | 'vocabularies' | 'srs_progress' | 'review_logs' | 'user_settings'
    record_id TEXT NOT NULL,
    operation TEXT NOT NULL,                -- 'upsert' | 'delete'
    payload_json TEXT NOT NULL,             -- Bản chụp dữ liệu đầy đủ tại thời điểm ghi
    created_at TEXT NOT NULL,
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_created ON sync_outbox(created_at);
```

---

## 2. Cơ chế Đồng bộ Đa thiết bị (Offline-First Cursor Delta Sync)

Toàn bộ logic đồng bộ nằm tại `packages/core/src/sync/syncEngine.ts`.

### 2.1. Thiết kế Backend trên Supabase (PostgreSQL)
* Các bảng trên Supabase giống 5 bảng đồng bộ ở mục 1.1, **BỔ SUNG thêm 1 cột hệ thống**:
  * `server_updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()`
  * `last_modified_by_device TEXT`
* **PostgreSQL Trigger chống lệch đồng hồ (Anti-Clock-Skew):**
  Mọi thao tác `INSERT` hoặc `UPDATE` trên Supabase tự động gán `NEW.server_updated_at = clock_timestamp()`. Client chỉ dùng mốc thời gian của Server làm con trỏ tải (`last_pulled_cursor`), tuyệt đối không dùng giờ máy tính/điện thoại làm điều kiện lọc Pull.
* **Row Level Security (RLS):** Bật bắt buộc trên mọi bảng với policy `auth.uid() = user_id`.

### 2.2. Hai hàm RPC cốt lõi trên Supabase (`supabase/migrations/`)
1. **`sync_push(p_device_id TEXT, p_batch JSONB)`:**
   * Nhận mảng thay đổi từ `sync_outbox` của client (tối đa 200 bản ghi/lần, tự chia chunk nếu nhiều hơn, VD khi import 2.000 từ).
   * Thực thi trong 1 Transaction với luật giải quyết xung đột:
     * **`review_logs`:** `INSERT ... ON CONFLICT (id) DO NOTHING` (Append-Only tuyệt đối, đảm bảo học offline trên cả Windows và iPhone đều giữ đủ lịch sử & streak).
     * **`srs_progress`:** So sánh `last_reviewed_at` (nếu bản đẩy lên mới hơn hoặc bằng thì cập nhật; giữ `lapses = GREATEST(existing.lapses, incoming.lapses)` để không mất thống kê từ hay quên).
     * **`decks`, `vocabularies`, `user_settings`:** Last-Write-Wins (LWW) dựa trên `incoming.updated_at >= existing.updated_at`.
   * Trả về danh sách ID đã xử lý thành công để client xóa khỏi `sync_outbox`.
2. **`sync_pull(p_last_pulled_at TIMESTAMPTZ, p_device_id TEXT)`:**
   * Truy vấn tất cả bản ghi có `user_id = auth.uid()` và `server_updated_at > p_last_pulled_at` (bỏ qua các bản ghi do chính `p_device_id` vừa đẩy lên trừ khi `p_last_pulled_at` là `NULL` — tức đăng nhập thiết bị mới).
   * Trả về `{ changes: { decks, vocabularies, srs_progress, review_logs, user_settings }, next_cursor: TIMESTAMPTZ }`.

### 2.3. Chu trình đồng bộ (Sync Lifecycle & Realtime Wake-up)
* **Ghi cục bộ (Atomic Write):** Khi người dùng trả lời thẻ, import từ hay đổi cài đặt -> Ghi vào bảng chính VÀ chèn vào `sync_outbox` trong **cùng 1 SQLite Transaction**.
* **Thứ tự đồng bộ (`syncNow()`):**
  1. Kiểm tra có mạng & đang có phiên đăng nhập hợp lệ (không phải `local_guest`).
  2. Chạy **PUSH** trước: đọc `sync_outbox` theo batch -> gọi `sync_push` -> xóa các mục thành công khỏi `sync_outbox`.
  3. Chạy **PULL** sau: gọi `sync_pull(last_pulled_cursor, device_id)` -> ghi đè/gộp vào Local SQLite trong 1 Transaction -> cập nhật `last_pulled_cursor = next_cursor`.
* **Thời điểm kích hoạt tự động:**
  1. Ngay khi mở app / đăng nhập thành công / chuyển từ Offline sang Online.
  2. Ngay sau khi hoàn thành phiên ôn tập hoặc Import dữ liệu.
  3. **Realtime Ping (Đồng bộ gần thời gian thực):** Sau khi Device A `sync_push` thành công, phát một broadcast event nhẹ trên kênh Supabase Realtime `sync:{user_id}` chứa `{ senderDeviceId }`. Nếu Device B đang mở và online, nó lập tức gọi `sync_pull()` để cập nhật trạng thái từ vừa ôn — tránh việc vừa ôn xong trên điện thoại, mở Windows lại gặp lại chính các từ đó!

---

## 3. Thuật toán Ghi nhớ Ngắt quãng (Modified SM-2 SRS Engine)
Cài đặt tại `packages/core/src/srs/sm2Engine.ts` (kèm Unit Test).

### 3.1. Chấm điểm chất lượng tự động $q \in \{1, 3, 4, 5\}$
* $q = 5$ (Hoàn hảo): Đúng ngay lần đầu, `hint_level = 0`, thời gian trả lời $\le 4\text{ giây}$.
* $q = 4$ (Tốt): Đúng ngay lần đầu, `hint_level = 0`, thời gian trả lời $> 4\text{ giây}$.
* $q = 3$ (Khó): Đúng sau khi dùng Hint cấp 1 (Pinyin/Audio) hoặc cấp 2 (Ví dụ/Che chữ).
* $q = 1$ (Quên): Nhập sai hoặc mở Hint cấp 3 (Xem đáp án).

### 3.2. Công thức SM-2
1. Cập nhật hệ số dễ $EF'$ (khởi tạo $EF = 2.5$, sàn tối thiểu $1.3$):
   $$EF' = \max\left(1.3,\; EF + \left(0.1 - (5 - q) \cdot (0.08 + (5 - q) \cdot 0.02)\right)\right)$$
2. **Nếu $q \ge 3$:**
   * $n = 0 \Rightarrow I = 1$ ngày; $n = 1 \Rightarrow I = 6$ ngày; $n \ge 2 \Rightarrow I = \text{round}(I \cdot EF')$.
   * Tăng $n' = n + 1$. Áp dụng Fuzz Factor $\pm 5\%$ khi $I \ge 7$ ngày.
   * **Mức trần tùy chọn (`max_interval_days` trong `user_settings`):** Nếu `max_interval_days > 0`, kẹp $I = \min(I, \text{max\_interval\_days})$ (mặc định `365` ngày; `0` = không giới hạn). Khi người dùng áp dụng mức trần mới trong Cài đặt, `applyMaxIntervalCapToTrack()` tính lại `interval_days` và kéo `next_review_at` của các thẻ vượt trần quay về hàng đợi ngay.
   * $I \ge 21 \Rightarrow \text{'mastered'}$, ngược lại $\text{'review'}$.
3. **Nếu $q < 3$:**
   * Đặt lại $n' = 0$, $I = 0.5$ ngày (12 giờ), tăng `lapses += 1`, `status = 'learning'`.
   * **Luật trong phiên:** Đẩy thẻ lại cuối hàng đợi phiên hiện tại; người dùng phải gõ đúng lại không cần xem đáp án mới kết thúc phiên. (Các lượt gõ lại trong cùng phiên đánh dấu `isRetryInSession = true` để không trừ điểm SRS nhiều lần).

### 3.3. Chọn & Trộn hàng đợi song song Từ + Ảnh (`packages/core/src/srs/queueBuilder.ts`)
1. **Phiên ôn theo lịch SRS (`buildReviewQueue`):**
   * Gộp ứng viên từ **cả 2 lịch song song**: lịch ôn **Từ (`cardMode = 'word'`)** dựa theo `next_review_at` và lịch ôn **Ảnh (`cardMode = 'image'`)** dựa theo `image_next_review_at` (chỉ áp dụng cho từ có `image_data`).
   * Lấy tối đa $N = \text{words\_per\_session}$ thẻ đến hạn thuộc các bộ từ `is_active = 1` và `deleted_at IS NULL`.
   * Nếu thiếu ($K < N$), bổ sung thêm tối đa $\min(N - K, \text{remaining\_new\_words\_today})$ thẻ trạng thái `'new'`.
   * Xáo trộn ngẫu nhiên bằng **Fisher-Yates Shuffle** để popup mỗi ngày xen kẽ ngẫu nhiên cả thẻ Từ và thẻ Ảnh theo đúng lịch của từng loại.
2. **Phiên ôn tập theo bộ (`buildDeckReviewQueue`):**
   * Nhóm các ứng viên chưa xóa mềm (`deleted_at IS NULL`) thuộc `deck_id` được chọn theo từng từ (`vocab_id`), không giới hạn bởi `words_per_session`, `remaining_new_words_today`, `next_review_at` hay trạng thái `is_active`.
   * Loại trừ các `vocab_id` đã trả lời chính xác trong chu kỳ hiện tại của bộ từ (`completedVocabIds`, lưu theo thiết bị trong `device_preferences` với khóa `deck_cycle_done:<userId>:<deckId>`). Khi toàn bộ từ của bộ đã được ôn xong (`unreviewedGroups.length === 0`), chu kỳ tự động reset để bắt đầu vòng mới.
   * Xáo trộn danh sách từ còn lại bằng **Fisher-Yates Shuffle**, cắt theo `limit` nếu người dùng chọn ôn theo số lượng trong đợt (hoặc lấy tất cả nếu chọn ôn toàn bộ), rồi chọn ngẫu nhiên 1 thẻ cho mỗi từ: **`word`** hoặc **`image`** (nếu từ có `image_data`).

---

## 4. Bộ so khớp nghĩa tiếng Việt & đáp án Ảnh (`packages/core/src/matcher/answerMatcher.ts`)
1. **Chuẩn hóa chuỗi:** Unicode `NFC` (tương thích Unikey/EVKey trên Windows lẫn bàn phím Telex/VNI trên iOS/Android), trim, gộp dấu cách, `toLowerCase()`, bỏ dấu câu thừa.
2. **Đa nghĩa (`matchVietnameseAnswer`):** Tách `meaning_vi` theo `;`, `/`, `,`. Bỏ qua ghi chú trong ngoặc đơn `(n)`, `(v)`. Nhập khớp ít nhất 1 nghĩa hợp lệ $\Rightarrow$ ĐÚNG.
3. **Dung sai:** Hỗ trợ bỏ dấu tiếng Việt nếu `ignore_vn_diacritics = true`. Với nghĩa dài từ 6 ký tự trở lên, cho phép Levenshtein Distance tối đa 1 (chấp nhận đúng và hiện nhắc chính tả nhẹ).
4. **Đáp án thẻ Ảnh (`matchImageAnswer`):** Khi hiển thị thẻ Ảnh (`cardMode = 'image'`), chấp nhận khớp đúng **Nghĩa tiếng Việt** (`matchVietnameseAnswer`) **HOẶC** **Chữ Hán** (`hanzi` / `traditional`) **HOẶC** **Pinyin** (có dấu hoặc không dấu thanh).