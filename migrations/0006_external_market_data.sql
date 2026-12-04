PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS market_uploads (
 id TEXT PRIMARY KEY,
 source TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT '',
 data_type TEXT NOT NULL DEFAULT 'popular',
 collected_at TEXT NOT NULL,
 file_name TEXT NOT NULL DEFAULT '',
 row_count INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_uploads_created ON market_uploads(created_at DESC);

CREATE TABLE IF NOT EXISTS market_external_products (
 id TEXT PRIMARY KEY,
 source TEXT NOT NULL,
 external_key TEXT NOT NULL,
 product_name TEXT NOT NULL,
 brand TEXT NOT NULL DEFAULT '',
 category TEXT NOT NULL DEFAULT '',
 product_url TEXT NOT NULL DEFAULT '',
 image_url TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(source, external_key)
);
CREATE INDEX IF NOT EXISTS idx_market_external_products_source_category ON market_external_products(source,category);

CREATE TABLE IF NOT EXISTS market_product_snapshots (
 id TEXT PRIMARY KEY,
 upload_id TEXT NOT NULL,
 product_id TEXT NOT NULL,
 collected_at TEXT NOT NULL,
 rank INTEGER,
 price INTEGER,
 original_price INTEGER,
 review_count INTEGER,
 rating REAL,
 data_type TEXT NOT NULL DEFAULT 'popular',
 raw_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(upload_id) REFERENCES market_uploads(id) ON DELETE CASCADE,
 FOREIGN KEY(product_id) REFERENCES market_external_products(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_market_snapshots_product_date ON market_product_snapshots(product_id,collected_at DESC);
CREATE INDEX IF NOT EXISTS idx_market_snapshots_upload ON market_product_snapshots(upload_id);
