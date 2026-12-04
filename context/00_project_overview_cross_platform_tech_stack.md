# 00. Project Overview & Cross-Platform Tech Stack Specification

> **AI AGENT INSTRUCTION:** Đọc file này đầu tiên trước khi thực hiện bất kỳ task nào. Dự án hiện tại tập trung triển khai **Windows Desktop trước**, nhưng cấu trúc Monorepo và lõi nghiệp vụ được thiết kế sẵn để mở rộng lên **iOS (App Store)** và **Android (Google Play)** mà không phải viết lại logic cốt lõi hay cơ chế đồng bộ.

---

## 1. Mục tiêu dự án (Project Vision)
Xây dựng hệ sinh thái ứng dụng **HanziPop** giúp ôn tập từ vựng tiếng Trung theo phương pháp **Lặp lại ngắt quãng (SRS)**, hoạt động Offline-First và đồng bộ dữ liệu liền mạch giữa **Windows, iOS và Android**.

### Luồng trải nghiệm cốt lõi theo từng nền tảng
1. **Trên Windows (Ưu tiên triển khai giai đoạn 1):**
   * Chạy ngầm nhẹ dưới **System Tray** (RAM dưới 50 MB).
   * Đúng khung giờ cài đặt, cửa sổ ôn tập **tự động bật lên (Auto-Popup)** nếu có từ đến hạn.
   * Người dùng nhập nghĩa tiếng Việt (có hệ thống Hint 3 cấp độ). Sai từ nào đẩy lại cuối phiên.
   * Trả lời đúng 100% -> Ghi nhận Local SQLite -> Tự động đồng bộ lên Cloud -> **Tự động ẩn cửa sổ về Tray**.
2. **Trên iOS & Android (Giai đoạn mở rộng lên App Store & CH Play):**
   * Do chính sách bảo mật của iOS và Android hiện đại **không cho phép app tự bật đè lên ứng dụng khác**, cơ chế nhắc học được chuyển hóa chuẩn Native thành **Local Scheduled Notifications** đúng khung giờ đã đồng bộ từ tài khoản.
   * Người dùng chạm vào thông báo -> Deep Link (`hanzipop://review`) mở thẳng màn hình ôn tập với chính xác danh sách thẻ SRS đã đồng bộ từ Windows.

---

## 2. Yêu cầu tương thích nền tảng & Quy mô (Compatibility & Scale)
* **Quy mô ban đầu:** ~100 người dùng hoạt động thường xuyên (MAU), kiến trúc sẵn sàng scale lên 10.000+ người dùng đa thiết bị.
* **Windows:** Windows 10 (1809+) và Windows 11 (64-bit), đóng gói 1 file cài đặt `.exe` (NSIS) chạy ngay không lỗi thiếu DLL.
* **iOS:** Tương thích **iOS 16.0 trở lên** (đáp ứng chuẩn App Store & Xcode mới nhất).
* **Android:** Khuyến nghị chuẩn **Android 7.0 (API 24) trở lên** (chiếm ~99% thiết bị hoạt động).
  * *Lưu ý kỹ thuật về Android 6.0 (API 23):* Tất cả framework đa nền tảng hiện đại (React Native 0.78+/Expo SDK 53+, Flutter 3.35+, Tauri v2 Mobile, Capacitor 8) đều đã nâng mức tối thiểu lên API 24 để đáp ứng chuẩn `targetSdkVersion` (API 35/36) và bộ nhớ trang 16 KB bắt buộc của Google Play. Nếu bắt buộc hỗ trợ Android 6.0 cho thiết bị nội bộ đặc thù, cần build một client Android Native (Kotlin) độc lập dùng chung API đồng bộ Supabase.

---

## 3. Lựa chọn Tech Stack (Monorepo Cross-Platform Strategy)

Dự án sử dụng **pnpm Workspaces Monorepo** để chia sẻ 100% logic miền nghiệp vụ, thuật toán SRS và bộ máy đồng bộ viết bằng TypeScript thuần cho cả Windows lẫn Mobile.

| Tầng hệ thống | Công nghệ lựa chọn | Phạm vi sử dụng & Lý do |
| :--- | :--- | :--- |
| **Monorepo Manager** | **pnpm workspaces** | Quản lý `packages/core`, `apps/desktop` và `apps/mobile` gọn nhẹ, cài đặt nhanh, không cần công cụ build phức tạp. |
| **Shared Core (`packages/core`)** | **Pure TypeScript + Zod** | Chứa Thuật toán SM-2 SRS, Bộ so khớp nghĩa tiếng Việt, Bộ máy Delta Sync, Schema validation và Types. **Không phụ thuộc DOM, Node hay Rust** -> Chạy giống hệt 100% trên Windows, iOS, Android. |
| **Desktop App (`apps/desktop`)** | **Tauri v2 (Rust + WebView2) + React 19 + Vite + Tailwind v4 + shadcn/ui** | Nhẹ hơn Electron 5-10 lần, hỗ trợ System Tray, Autostart, Always-on-top, Auto-Updater và xuất file `.exe` nhỏ gọn. |
| **Mobile App (`apps/mobile` - Giai đoạn sau)** | **Expo (React Native) + Expo Router + NativeWind** | Giao diện 100% Native giúp vượt duyệt Apple App Store & CH Play mượt mà; hỗ trợ **EAS Build** biên dịch bản iOS `.ipa` trên Cloud ngay từ máy Windows mà không bắt buộc mua Mac sớm. |
| **Local Database** | **SQLite** (`rusqlite` bundled trên Windows; `expo-sqlite` trên iOS/Android) | Dùng chung 1 bộ SQL Schema thống nhất. Local-First tốc độ 0ms, chạy hoàn toàn khi mất mạng. |
| **Backend, Auth & Sync** | **Supabase** (PostgreSQL + Auth + RPC + Realtime + RLS) | Miễn phí cho giai đoạn đầu (tới 50.000 MAU), bảo mật cấp dòng (RLS), hỗ trợ Delta Sync qua PostgreSQL RPC và kích hoạt đồng bộ tức thì qua Realtime. |
| **State Management** | **Zustand + TanStack Query** | Tương thích 100% giữa React Web (Desktop) và React Native (Mobile). |

---

## 4. Quy tắc làm việc cho AI Agent (AI Agent Rules)
1. **Tách biệt tuyệt đối Core và Platform:** Mọi logic tính toán SRS, chấm điểm đáp án tiếng Việt, parse dữ liệu và logic đồng bộ **BẮT BUỘC** phải viết trong `packages/core` (TypeScript thuần). Không nhúng logic SRS vào Rust hoặc UI Component.
2. **Tuân thủ kiến trúc thư mục:** Xem `context/01-architecture-and-structure.spec.md`. Mọi nghiệp vụ mới phải nằm trong `features/<feature-name>/`.
3. **Không phá vỡ cấu trúc khi cập nhật:** Chỉ tạo/sửa file trong phạm vi feature được yêu cầu. Không tự ý refactor code ở feature khác hoặc `packages/core` khi chưa được duyệt.
4. **Strict TypeScript & Rust Clippy:** Cấm dùng `any` trong TypeScript. Mọi Tauri Command trả về `Result<T, AppError>` với `#[serde(rename_all = "camelCase")]`.
5. **Tách biệt cài đặt đồng bộ và cài đặt cục bộ:** Các thiết lập chung (khung giờ học, số từ/phiên) lưu bảng `user_settings` để đồng bộ; thiết lập đặc thù máy (Autostart Windows, Always-on-top) lưu bảng `device_preferences` cục bộ.