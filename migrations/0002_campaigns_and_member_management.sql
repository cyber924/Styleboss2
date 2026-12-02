-- Styleboss2 phase 1-3: campaign publishing and member lifecycle
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','deleted'));
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_status_role ON users(status, role);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  campaign_title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  editorial_intro TEXT NOT NULL DEFAULT '',
  banner_headline TEXT NOT NULL DEFAULT '',
  banner_copy TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  link_url TEXT NOT NULL DEFAULT '#shop',
  sns_caption TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  product_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  is_featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_campaigns_public ON campaigns(status, is_featured, sort_order, published_at);
