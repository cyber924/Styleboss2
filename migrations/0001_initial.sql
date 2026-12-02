PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS categories (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
 sort_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS products (
 id TEXT PRIMARY KEY, category_id TEXT REFERENCES categories(id), name TEXT NOT NULL,
 slug TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK(price >= 0),
 compare_at_price INTEGER, image_url TEXT NOT NULL DEFAULT '', gallery_json TEXT NOT NULL DEFAULT '[]',
 badge TEXT, color TEXT, sizes_json TEXT NOT NULL DEFAULT '[]', stock INTEGER NOT NULL DEFAULT 0,
 featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_products_active_featured ON products(active, featured);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id, active);
CREATE TABLE IF NOT EXISTS addresses (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 recipient TEXT NOT NULL, phone TEXT NOT NULL, postal_code TEXT NOT NULL,
 address1 TEXT NOT NULL, address2 TEXT NOT NULL DEFAULT '', is_default INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 order_number TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending',
 subtotal INTEGER NOT NULL, shipping_fee INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0,
 total INTEGER NOT NULL, recipient TEXT NOT NULL, phone TEXT NOT NULL, postal_code TEXT NOT NULL,
 address1 TEXT NOT NULL, address2 TEXT NOT NULL DEFAULT '', payment_provider TEXT,
 payment_id TEXT, paid_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 product_id TEXT REFERENCES products(id), product_name TEXT NOT NULL, image_url TEXT NOT NULL DEFAULT '',
 size TEXT, color TEXT, quantity INTEGER NOT NULL, unit_price INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), product_id TEXT NOT NULL REFERENCES products(id),
 order_id TEXT REFERENCES orders(id), rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS coupons (
 id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, discount_type TEXT NOT NULL CHECK(discount_type IN ('fixed','percent')),
 discount_value INTEGER NOT NULL, min_order INTEGER NOT NULL DEFAULT 0, expires_at TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS banners (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL,
 link_url TEXT NOT NULL DEFAULT '/shop', position TEXT NOT NULL DEFAULT 'hero', active INTEGER NOT NULL DEFAULT 1,
 sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS inquiries (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), email TEXT NOT NULL,
 subject TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO categories(id,name,slug,sort_order) VALUES
 ('cat-new','NEW ARRIVALS','new',1),('cat-women','WOMEN','women',2),('cat-men','MEN','men',3),('cat-acc','ACCESSORIES','accessories',4);
