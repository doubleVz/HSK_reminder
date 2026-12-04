# HanziPop — AI Agent Master Instructions

> **QUAN TRỌNG:** Trước khi viết bất kỳ dòng code nào, bạn **BẮT BUỘC** phải đọc và tuân thủ bộ đặc tả trong thư mục `context/`. Dự án dùng kiến trúc **Monorepo** (`packages/core` + `apps/desktop`, chuẩn bị sẵn cho `apps/mobile` sau này).

## 1. Nguồn chân lý duy nhất (Single Source of Truth)
1. `context/00-project-overview.spec.md` — Mục tiêu, Tech Stack Monorepo và giới hạn nền tảng (Windows, iOS 16+, Android 7.0+).
2. `context/01-architecture-and-structure.spec.md` — Cấu trúc thư mục Monorepo + Folder by Feature + Folder by Type và luật phụ thuộc.
3. `context/02-database-and-srs-engine.spec.md` — Unified SQLite Schema, Offline-First Cursor Delta Sync (`sync_outbox`, `sync_push`/`sync_pull`), SM-2 SRS và bộ so khớp tiếng Việt.
4. `context/03-feature-review-and-scheduler.spec.md` — Màn hình ôn tập, 3-Tier Hint, Windows Tray, Auto-Popup & Auto-Close.
5. `context/04-features-import-dashboard-auth-settings.spec.md` — Import, Dashboard, Auth (kèm Delete Account chuẩn App Store) và Settings (tách Synced vs Local).
6. `context/05-build-windows-exe-and-roadmap.spec.md` — Đóng gói Windows `.exe`, Interactive Auto-Updater, kế hoạch Mobile và Roadmap 6 Phase.

## 2. Quy tắc bất di bất dịch (Hard Rules)
- **Tách Core & Platform:** Mọi logic SRS, Answer Matcher, Validation và Delta Sync nằm trong `packages/core` (Pure TypeScript). Không import React, DOM, Tauri hay Expo vào `packages/core`.
- **Kiến trúc Feature:** Mọi nghiệp vụ mới trong `apps/desktop/src/features/<feature-name>/` phải chia theo Type (`components`, `hooks`, `pages`, `services`, `stores`, `types`). Cấm Cross-Feature Deep Import.
- **Offline-First & Sync Outbox:** Mọi thao tác ghi vào các bảng đồng bộ (`decks`, `vocabularies`, `srs_progress`, `review_logs`, `user_settings`) BẮT BUỘC phải ghi kèm bản ghi vào `sync_outbox` trong cùng 1 SQLite Transaction. Chỉ dùng Soft Delete (`deleted_at`), cấm `DELETE` cứng.
- **Khóa phạm vi khi cập nhật (Scope Lock):** Khi triển khai tính năng mới hoặc nâng cấp, chỉ tạo/sửa file trong phạm vi được giao; không tự ý refactor hay đổi tên code ở các feature không liên quan. Luôn liệt kê danh sách file dự kiến tạo/sửa trước khi viết code nếu được yêu cầu.
- **Kiểm tra trước khi hoàn thành:** Chạy `pnpm typecheck`, `pnpm test:core`, và `cargo check` (trong `apps/desktop/src-tauri/`).