You are working on **HanziPop**, a Local-First cross-platform Chinese vocabulary spaced-repetition ecosystem structured as a **pnpm Monorepo**:
- `packages/core`: Pure TypeScript domain logic (SM-2 SRS, Vietnamese Answer Matcher, Offline-First Cursor Delta Sync, Unified SQLite Schema, Types).
- `apps/desktop`: Windows Desktop app using **Tauri v2 (Rust) + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui + SQLite (bundled)**.
- `apps/mobile`: Reserved for future **Expo (React Native)** iOS/Android app sharing `@hanzipop/core`.

## Mandatory Context Reading
ALWAYS read the relevant specification files in `context/` before generating or modifying code:
* `context/00-project-overview.spec.md`
* `context/01-architecture-and-structure.spec.md`
* `context/02-database-and-srs-engine.spec.md`
* `context/03-feature-review-and-scheduler.spec.md`
* `context/04-features-import-dashboard-auth-settings.spec.md`
* `context/05-build-windows-exe-and-roadmap.spec.md`

## Hard Architectural Rules
1. **Pure Core Boundary:** NEVER import DOM APIs, React, `@tauri-apps/*`, or `expo-*` inside `packages/core`. All storage/platform access must use injected interfaces (`StorageAdapter`).
2. **Folder by Feature + Folder by Type:** Inside `apps/desktop/src/features/`, organize top-level by feature and internally by type (`components/`, `hooks/`, `pages/`, `services/`, `stores/`, `types/`). NEVER deep-import across features.
3. **Sync Integrity:** Every local write to synced tables (`decks`, `vocabularies`, `srs_progress`, `review_logs`, `user_settings`) MUST also append to `sync_outbox` inside the same SQLite transaction. Use Soft Delete (`deleted_at`) only. Never mix device-local preferences (`device_preferences`) into `user_settings`.
4. **Scope Lock:** Do not refactor or modify unrelated features or shared files outside the requested task scope. Keep integration touches (router, sidebar, `lib.rs`) strictly additive.
5. **Type Safety & UI:** Never use TypeScript `any`. All Rust commands must return `Result<T, AppError>` with `#[serde(rename_all = "camelCase")]`. UI copy must be natural Vietnamese; use `Noto Sans SC` / `Microsoft YaHei` for Hanzi.
6. **Non-Intrusive Updates:** Never trigger `UpdateDialog.tsx` during an active review session.

## Verification
Before completing any task, verify:
* `pnpm typecheck`
* `pnpm test:core`
* `cargo check` inside `apps/desktop/src-tauri/`