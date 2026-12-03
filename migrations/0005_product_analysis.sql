PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS market_competitor_observations (
 id TEXT PRIMARY KEY,
 category TEXT NOT NULL,
 product_name TEXT NOT NULL,
 brand TEXT NOT NULL DEFAULT '',
 seller TEXT NOT NULL DEFAULT '',
 price INTEGER NOT NULL CHECK(price >= 0),
 original_price INTEGER,
 rating REAL,
 review_count INTEGER NOT NULL DEFAULT 0,
 product_url TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 observed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_market_observations_category_date
 ON market_competitor_observations(category, observed_at DESC);

CREATE TABLE IF NOT EXISTS product_analysis_reports (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT '',
 keyword TEXT NOT NULL DEFAULT '',
 season TEXT NOT NULL DEFAULT '',
 target_customer TEXT NOT NULL DEFAULT '',
 report_json TEXT NOT NULL,
 data_snapshot_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_product_analysis_reports_created
 ON product_analysis_reports(created_at DESC);
