# 01. Architecture & Monorepo Folder Structure Specification

> **AI AGENT INSTRUCTION:** Dự án áp dụng **Monorepo + Hybrid Architecture (Folder by Feature ở cấp cao nhất + Folder by Type bên trong từng Feature)**. Giai đoạn hiện tại CHỈ triển khai `packages/core` và `apps/desktop`. Thư mục `apps/mobile` chỉ giữ chỗ kiến trúc để phát triển ở Phase 6.

---

## 1. Tổng quan kiến trúc đa nền tảng (Cross-Platform Architecture)

```text
+-----------------------------------------------------------------------+
|                       packages/core (Pure TS)                         |
|  [srs/] SM-2 Engine   [matcher/] VN Answer Matcher   [types/] DTOs    |
|  [sync/] Offline-First Delta Sync Engine (StorageAdapter Interface)   |
+-------------------+-------------------------------+-------------------+
                    |                               |
     (Giai đoạn 1: Hiện tại)             (Giai đoạn 2: Tương lai)
+-------------------v-------------------+   +-------v-------------------+
|      apps/desktop (Windows .exe)      |   | apps/mobile (iOS/Android) |
|  Frontend: React 19 + Tailwind + UI   |   |  Expo + React Native UI   |
|  Adapter: Tauri IPC -> Rust SQLite    |   |  Adapter: expo-sqlite     |
|  Native: Tray, Scheduler, Auto-Popup  |   |  Native: Local Notif, TTS |
+-------------------+-------------------+   +-------+-------------------+
                    |                               |
                    +---------------+---------------+
                                    | HTTPS (Supabase RPC + Realtime)
                    +---------------v---------------+
                    |     Supabase Cloud Backend    |
                    |  Auth | Postgres (RLS) | RPC  |
                    +-------------------------------+
```

---

## 2. Cấu trúc thư mục chi tiết (Directory Tree)

```text
hanzipop/
├── package.json                      # Root scripts (dev:desktop, typecheck, test:core)
├── pnpm-workspace.yaml               # Khai báo packages/* và apps/*
├── CLAUDE.md                         # Master instructions cho AI Agent
├── .cursorrules                      # Rules tự động cho Cursor IDE
│
├── context/                          # Single Source of Truth (toàn bộ spec.md)
│   ├── 00-project-overview.spec.md
│   ├── 01-architecture-and-structure.spec.md
│   ├── 02-database-and-srs-engine.spec.md
│   ├── 03-feature-review-and-scheduler.spec.md
│   ├── 04-features-import-dashboard-auth-settings.spec.md
│   └── 05-build-windows-exe-and-roadmap.spec.md
│
├── supabase/                         # ================= CLOUD BACKEND SQL =================
│   ├── migrations/                   # SQL schema Postgres, RLS, Triggers, sync_pull/push RPC
│   └── functions/                    # Edge Functions (VD: delete-account cho Apple App Store)
│
├── packages/                         # ================= SHARED LOGIC (ALL PLATFORMS) =================
│   └── core/                         # Pure TypeScript — KHÔNG import React/DOM/Tauri/Expo
│       ├── package.json              # Tên package: "@hanzipop/core"
│       ├── tsconfig.json
│       └── src/
│           ├── db/
│           │   ├── schema.sql.ts     # Chuỗi SQL migration chuẩn dùng chung cho SQLite
│           │   └── storage.adapter.ts# Interface StorageAdapter (Desktop & Mobile implement)
│           ├── srs/
│           │   ├── sm2Engine.ts      # Thuật toán SM-2 + Fuzz Factor + Status classifier
│           │   ├── queueBuilder.ts   # Chọn từ đến hạn + Fisher-Yates Shuffle
│           │   └── sm2Engine.test.ts # Unit tests đảm bảo độ chính xác tuyệt đối
│           ├── matcher/
│           │   ├── answerMatcher.ts  # Chuẩn hóa Unicode NFC, đa nghĩa, Levenshtein
│           │   └── answerMatcher.test.ts
│           ├── sync/
│           │   ├── syncEngine.ts     # Delta Pull + Outbox Push + Conflict Resolution
│           │   ├── sync.types.ts
│           │   └── realtimeClient.ts # Lắng nghe ping đồng bộ từ thiết bị khác
│           ├── import/
│           │   └── vocabValidator.ts # Validate & chuẩn hóa dữ liệu import CSV/Excel/JSON
│           ├── types/                # Domain Entities (Deck, Vocab, SrsProgress, Settings...)
│           └── index.ts              # Public exports của @hanzipop/core
│
├── apps/
│   ├── desktop/                      # ================= WINDOWS APP (TAURI v2) =================
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts
│   │   ├── src/                      # Frontend React + TypeScript
│   │   │   ├── app/                  # Router, Providers, Layouts (MainLayout, FocusLayout)
│   │   │   ├── features/             # >>> FOLDER BY FEATURE <<<
│   │   │   │   ├── review/           # >>> FOLDER BY TYPE bên trong mỗi feature <<<
│   │   │   │   │   ├── components/   # VocabCard, MeaningInput, HintPanel, SessionProgress, DeckPracticePickerDialog
│   │   │   │   │   ├── hooks/        # useReviewSession, useChineseTts
│   │   │   │   │   ├── pages/        # ReviewPage
│   │   │   │   │   ├── services/     # reviewRepository (gọi desktopStorage + @hanzipop/core)
│   │   │   │   │   ├── stores/       # reviewStore (Zustand)
│   │   │   │   │   ├── types/
│   │   │   │   │   └── index.ts
│   │   │   │   ├── vocab-import/     # Import CSV/XLSX/JSON + Kho HSK + Quản lý Deck
│   │   │   │   ├── dashboard/        # KPI, SRS Chart, Heatmap 90 ngày, Leeches
│   │   │   │   ├── auth/             # Login, Register, Guest Migration, Delete Account
│   │   │   │   ├── settings/         # Lịch học, Quy tắc học, Cài đặt Windows cục bộ
│   │   │   │   └── updater/          # UpdateDialog + useAppUpdater (Auto-update hỏi user)
│   │   │   └── shared/               # >>> FOLDER BY TYPE (Dùng chung trong desktop) <<<
│   │   │       ├── adapters/         # desktopStorageAdapter.ts (kết nối Rust SQLite)
│   │   │       ├── assets/           # HSK presets JSON, âm thanh correct/wrong
│   │   │       ├── components/ui/    # shadcn/ui primitives
│   │   │       ├── constants/
│   │   │       ├── hooks/
│   │   │       ├── lib/              # supabase.ts, tauri.ts, cn.ts
│   │   │       └── utils/            # imageProcessor.ts (chuẩn hóa ảnh 400x300), dateUtils, themeUtils
│   │   └── src-tauri/                # Native Windows Core (Rust)
│   │       ├── Cargo.toml
│   │       ├── tauri.conf.json       # Cấu hình Window, NSIS .exe, Updater Pubkey
│   │       ├── icons/
│   │       └── src/
│   │           ├── main.rs
│   │           ├── lib.rs
│   │           ├── core/             # db.rs (SQLite bundled), error.rs, tray.rs, window.rs
│   │           └── features/         # Chỉ giữ các Native Capabilities đặc thù Windows:
│   │               ├── db_bridge/    # Execute SQL / Batch Transaction / Query từ TS Adapter
│   │               ├── scheduler/    # Tokio background loop kiểm tra giờ & Auto-Popup
│   │               └── settings/     # Windows Autostart Registry & Always-on-top
│   │
│   └── mobile/                       # ================= FUTURE: iOS & ANDROID (EXPO) =================
│       └── README.md                 # Chưa khởi tạo code ở Giai đoạn 1 (Triển khai ở Phase 6)
```

---

## 3. Luật phụ thuộc & Quy tắc bất di bất dịch (Strict Dependency Rules)

1. **Luồng phụ thuộc một chiều:**
   * `apps/desktop` (và sau này `apps/mobile`) $\rightarrow$ `@hanzipop/core`.
   * `@hanzipop/core` **TUYỆT ĐỐI KHÔNG** import bất kỳ thứ gì từ `apps/*`, `window`, `document`, `@tauri-apps/*`, hay `expo-*`. Mọi thao tác đọc/ghi DB hoặc lấy thông tin thiết bị trong `core` đều đi qua Interface (Dependency Injection).
2. **Cấm Cross-Feature Deep Import:**
   * Trong `apps/desktop/src/features/`, Feature A không được import file nội bộ của Feature B. Chỉ import qua `index.ts` công khai của feature đó hoặc đẩy logic dùng chung ra `shared/` hoặc `@hanzipop/core`.
3. **Mỏng hóa tầng Rust (Thin Native Shell):**
   * Rust trong `apps/desktop/src-tauri` chỉ làm tốt những việc Native Windows cần: quản lý SQLite file (`rusqlite` bundled), System Tray, Background Scheduler, Window focus/hide, Autostart và Auto-Updater.
   * Toàn bộ nghiệp vụ SRS, chấm điểm đáp án và Sync Protocol nằm tại `@hanzipop/core` để đảm bảo Windows, iOS và Android hành xử **giống nhau 100% không lệch bug**.

---

## 4. Quy ước đặt tên (Naming Conventions)
* **React Components & Pages:** `PascalCase.tsx` (VD: `VocabCard.tsx`, `UpdateDialog.tsx`).
* **Hooks, Services, Utils, Stores, Adapters:** `camelCase.ts` (VD: `desktopStorageAdapter.ts`, `sm2Engine.ts`).
* **Types files:** `*.types.ts`.
* **Rust Files & Tauri Commands:** `snake_case` kèm tiền tố module (VD: `db_execute_batch`, `scheduler_reload_config`, `window_show_review_mode`).
* **Tauri Events (Rust $\rightarrow$ Frontend):** `namespace:event-name` (VD: `scheduler:trigger-review`, `tray:navigate`).