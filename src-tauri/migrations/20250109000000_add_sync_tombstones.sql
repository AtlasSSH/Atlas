CREATE TABLE IF NOT EXISTS sync_tombstones (
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    deleted_at TEXT NOT NULL,
    PRIMARY KEY (entity_type, entity_id)
);

-- server_profiles/folders ids are stored as BLOB (sqlx encodes Uuid bindings as
-- 16-byte blobs); environments/pinned_tabs ids are TEXT. Normalize blob ids to
-- canonical lowercase uuid text so entity_id matches Uuid::to_string().
CREATE TRIGGER IF NOT EXISTS tombstone_server_profiles AFTER DELETE ON server_profiles
BEGIN
    INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at)
    VALUES (
        'server_profiles',
        CASE WHEN typeof(OLD.id) = 'blob' THEN
            lower(substr(hex(OLD.id), 1, 8) || '-' || substr(hex(OLD.id), 9, 4) || '-' || substr(hex(OLD.id), 13, 4) || '-' || substr(hex(OLD.id), 17, 4) || '-' || substr(hex(OLD.id), 21))
        ELSE OLD.id END,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at);
END;

CREATE TRIGGER IF NOT EXISTS tombstone_folders AFTER DELETE ON folders
BEGIN
    INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at)
    VALUES (
        'folders',
        CASE WHEN typeof(OLD.id) = 'blob' THEN
            lower(substr(hex(OLD.id), 1, 8) || '-' || substr(hex(OLD.id), 9, 4) || '-' || substr(hex(OLD.id), 13, 4) || '-' || substr(hex(OLD.id), 17, 4) || '-' || substr(hex(OLD.id), 21))
        ELSE OLD.id END,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at);
END;

CREATE TRIGGER IF NOT EXISTS tombstone_environments AFTER DELETE ON environments
BEGIN
    INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at)
    VALUES (
        'environments',
        CASE WHEN typeof(OLD.id) = 'blob' THEN
            lower(substr(hex(OLD.id), 1, 8) || '-' || substr(hex(OLD.id), 9, 4) || '-' || substr(hex(OLD.id), 13, 4) || '-' || substr(hex(OLD.id), 17, 4) || '-' || substr(hex(OLD.id), 21))
        ELSE OLD.id END,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at);
END;

CREATE TRIGGER IF NOT EXISTS tombstone_pinned_tabs AFTER DELETE ON pinned_tabs
BEGIN
    INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at)
    VALUES (
        'pinned_tabs',
        CASE WHEN typeof(OLD.id) = 'blob' THEN
            lower(substr(hex(OLD.id), 1, 8) || '-' || substr(hex(OLD.id), 9, 4) || '-' || substr(hex(OLD.id), 13, 4) || '-' || substr(hex(OLD.id), 17, 4) || '-' || substr(hex(OLD.id), 21))
        ELSE OLD.id END,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    )
    ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at);
END;
