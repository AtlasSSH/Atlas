CREATE TABLE IF NOT EXISTS environments (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

ALTER TABLE pinned_tabs ADD COLUMN environment_id TEXT REFERENCES environments(id) ON DELETE CASCADE;

INSERT INTO environments (id, name, created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000001', 'Default', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE EXISTS (SELECT 1 FROM pinned_tabs);

UPDATE pinned_tabs SET environment_id = '00000000-0000-0000-0000-000000000001' WHERE environment_id IS NULL;
