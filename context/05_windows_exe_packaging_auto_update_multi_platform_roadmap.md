# 05. Packaging, Auto-Update & Multi-Platform Roadmap (Windows -> iOS/Android)

> **AI AGENT INSTRUCTION:** Giai đoạn 1 tập trung hoàn thiện bản **Windows `.exe`** (Phase 1 đến Phase 5). Kiến trúc đã sẵn sàng để sang Phase 6 (iOS & Android) mà không cần sửa lại lõi nghiệp vụ hay Database Schema.

---

## 1. Đóng gói file `.exe` hoàn chỉnh cho Windows (Zero-Error NSIS)
* **Bộ cài NSIS (`.exe`):** Cấu hình trong `apps/desktop/src-tauri/tauri.conf.json` với `"installMode": "currentUser"` (không cần quyền Admin trên máy công ty).
* **Chống lỗi WebView2:** Cấu hình `"webviewInstallMode": { "type": "downloadBootstrapper" }` để tự động cài WebView2 nếu máy Windows 10 cũ chưa có.
* **Chống lỗi thiếu `sqlite3.dll`:** Bắt buộc dùng `rusqlite = { version = "0.32", features = ["bundled"] }` trong `Cargo.toml`.

---

## 2. Cơ chế Cập nhật Phiên bản Tự động trên Windows (Interactive Auto-Updater)
Sử dụng `tauri-plugin-updater` + `tauri-plugin-process`, đặt tại `apps/desktop/src/features/updater/`.
* **Kiểm tra ngầm:** Tự kiểm tra sau khi mở app 10 giây, mỗi 24 giờ khi chạy dưới Tray, hoặc khi người dùng bấm kiểm tra trong `Cài đặt`.
* **Không làm phiền khi đang ôn tập:** Chỉ hiển thị `UpdateDialog.tsx` khi ở Dashboard/Settings hoặc sau khi hoàn tất phiên ôn.
* **Hộp thoại hỏi người dùng:** Hiện phiên bản mới + Release Notes + 2 nút: **`Cập nhật ngay`** (hiện thanh tiến trình `%`, tải về, cài đè và tự khởi động lại bằng `relaunch()`) và **`Để sau`**.
* **Phát hành an toàn:** Upload file `.exe`, chữ ký `.sig` và manifest `latest.json` lên **GitHub Releases** kèm xác thực khóa Ed25519 (`pubkey` trong `tauri.conf.json`). Dữ liệu người dùng tại `%APPDATA%` được bảo toàn 100%.

---

## 3. Kế hoạch sẵn sàng cho App Store & Google Play (Phase 6 Blueprint)

Khi bắt đầu triển khai `apps/mobile` bằng **Expo (React Native)**, toàn bộ `@hanzipop/core` và `supabase/` được tái sử dụng trực tiếp:

| Hạng mục | Yêu cầu iOS (Apple App Store) | Yêu cầu Android (Google Play / CH Play) |
| :--- | :--- | :--- |
| **Phiên bản hỗ trợ** | **iOS 16.0+** (chuẩn Xcode mới nhất) | **Android 7.0+ (API 24)**, `targetSdkVersion` theo chuẩn Google Play mới nhất (API 35/36) & hỗ trợ 16 KB page size |
| **Đóng gói & Build** | `.ipa` build bằng **Expo EAS Build** (build được ngay từ máy Windows mà không cần mua Mac) | `.aab` (Android App Bundle) ký bằng Play App Signing |
| **Local Database** | `expo-sqlite` chạy chính file `schema.sql.ts` từ `@hanzipop/core` | Giống iOS |
| **Nhắc giờ ôn tập** | `expo-notifications` (Local Scheduled Notifications) + Deep Link `hanzipop://review` | `expo-notifications` (High-priority channel + Exact alarm fallback) + Deep Link |
| **Phát âm & Import** | `expo-speech` (`zh-CN`) + `expo-document-picker` | Giống iOS |
| **Cập nhật phiên bản** | Qua App Store + bản vá JS nhanh qua `expo-updates` (OTA) | Qua Google Play + `expo-updates` (OTA) |
| **Tuân thủ duyệt Store** | Có nút **Xóa tài khoản** trong app (Guideline 5.1.1(v)); nếu thêm Google Login phải kèm Sign in with Apple (4.8); cung cấp Privacy Policy URL | Điền biểu mẫu Data Safety, Privacy Policy URL, tuân thủ quy trình Closed Testing cho tài khoản cá nhân mới |

---

## 4. Lộ trình triển khai từng Phase (Phased Roadmap)

> **HƯỚNG DẪN CHO AI AGENT:** Hoàn thành và kiểm tra `pnpm typecheck`, `pnpm test:core`, và `cargo check` sau mỗi Phase. Không tự ý code sang Phase 6 (Mobile) cho đến khi người dùng yêu cầu.

* **Phase 1 — Khởi tạo Monorepo, Core Engine & Hạ tầng Windows:**
  * Tạo workspace `pnpm` gồm `packages/core` và `apps/desktop` (Tauri v2 + React 19 + Tailwind v4 + shadcn/ui).
  * Cài đặt `@hanzipop/core`: `schema.sql.ts`, `StorageAdapter`, `sm2Engine.ts`, `queueBuilder.ts`, `answerMatcher.ts` kèm Unit Tests.
  * Cài đặt Rust Core: `db_bridge` (SQLite bundled + Transaction), `tray.rs`, `window.rs`.
* **Phase 2 — Lõi Ôn tập & Windows Scheduler:**
  * Cài đặt Rust Background Scheduler (`scheduler/service.rs`) tự bật cửa sổ đúng giờ.
  * Xây dựng `apps/desktop/src/features/review/` (Card lớn, 3-Tier Hint, TTS, Auto-Close).
* **Phase 3 — Import Dữ liệu & Kho Từ Gợi Ý:**
  * Xây dựng `apps/desktop/src/features/vocab-import/` (CSV/Excel/JSON, file mẫu, HSK 1-2-3 presets, quản lý Deck).
* **Phase 4 — Dashboard, Cài đặt, Auth & Multi-Device Sync Engine:**
  * Triển khai SQL Migrations & RPC `sync_push` / `sync_pull` + Edge Function `delete-account` trong `supabase/`.
  * Hoàn thiện `syncEngine.ts` + Realtime ping trong `@hanzipop/core`.
  * Xây dựng `dashboard/`, `settings/` (tách `user_settings` và `device_preferences`), `auth/` (kèm Delete Account).
* **Phase 5 — Auto-Updater & Đóng gói Windows `.exe`:**
  * Xây dựng `apps/desktop/src/features/updater/` (`UpdateDialog.tsx`, `useAppUpdater.ts`).
  * Cấu hình NSIS, Signing Key và GitHub Actions build `.exe` + `latest.json`.
* **Phase 6 (Tương lai) — Mobile App (iOS & Android):**
  * Khởi tạo `apps/mobile` (Expo + React Native) nối thẳng vào `@hanzipop/core`.
  * Viết `mobileStorageAdapter.ts` (`expo-sqlite`) và `mobileNotificationScheduler.ts` (`expo-notifications`).
  * Build & phát hành lên Apple App Store và Google Play qua EAS Build.