CREATE TABLE links (
    code VARCHAR(32) PRIMARY KEY,
    original_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    click_count BIGINT NOT NULL DEFAULT 0,

    CHECK (code ~ '^[A-Za-z0-9_-]{1,32}$'),
    CHECK (click_count >= 0)
);
