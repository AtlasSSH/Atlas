CREATE TABLE IF NOT EXISTS pinned_tabs (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    icon_color TEXT,
    profile_id TEXT,
    mcp_excluded INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
