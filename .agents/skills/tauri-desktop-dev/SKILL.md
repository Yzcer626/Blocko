---
name: tauri-desktop-dev
description: >-
  Best practices, architecture conventions, IPC command definitions, window management,
  and SQLite persistence for Blocko Tauri v2 desktop application. Use when developing,
  refactoring, or debugging `apps/desktop` and Rust backend code.
---

# Tauri v2 Desktop Development Skill (Blocko)

This skill provides comprehensive guidelines and patterns for building the desktop client of Blocko using **Tauri v2 + Rust** and **Vue 3 frontend**.

---

## 1. Core Architecture & Folder Layout

```
apps/desktop/
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── src/
│   │   ├── main.rs            # Entry point & plugin registration
│   │   ├── commands/          # Tauri IPC invoke commands
│   │   │   ├── mod.rs
│   │   │   ├── calendar.rs
│   │   │   └── window.rs
│   │   ├── db/                # SQLite connection pool & migrations
│   │   │   ├── mod.rs
│   │   │   └── schema.rs
│   │   └── tray/              # System tray & global shortcut handlers
│   │       └── mod.rs
│   └── icons/
└── src/                       # Frontend UI (Vue 3 / TypeScript)
```

---

## 2. IPC Command Standards

All Tauri commands must return a strongly-typed `Result<T, AppError>` where `AppError` is serializable.

### Rust Command Example
```rust
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Serialize, Deserialize)]
pub struct CalendarEventDto {
    pub id: String,
    pub title: String,
    pub start_time: i64,
    pub end_time: i64,
}

#[derive(Debug, thiserror::Error, Serialize)]
pub enum AppError {
    #[error("Database error: {0}")]
    DbError(String),
    #[error("Not found")]
    NotFound,
}

#[tauri::command]
pub async fn get_events(
    start: i64,
    end: i64,
    state: State<'_, AppState>,
) -> Result<Vec<CalendarEventDto>, AppError> {
    state.db.query_events(start, end).await.map_err(|e| AppError::DbError(e.to_string()))
}
```

### TypeScript IPC Invocation
Always type frontend invocations in a centralized API service:
```typescript
import { invoke } from '@tauri-apps/api/core';

export async function fetchEvents(start: number, end: number): Promise<CalendarEventDto[]> {
  return await invoke<CalendarEventDto[]>('get_events', { start, end });
}
```

---

## 3. Window & Tray Management

1. **Frameless Window**: Custom title bar with drag region (`data-tauri-drag-region`).
2. **System Tray**:
   - Left-click: Toggle window visibility.
   - Right-click: Context menu (Show, Quick Add Event, Preferences, Quit).
3. **Global Shortcuts**:
   - `Ctrl+Alt+C` (or configurable) for quick wake-up popup.

---

## 4. Local SQLite Persistence

- Use `rusqlite` or `sqlx` (with SQLite driver).
- Store database file in `app_data_dir()`.
- Run migrations on application startup.
- Store times in UTC timestamps (milliseconds or ISO8601 strings).
