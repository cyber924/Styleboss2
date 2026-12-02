-- Styleboss2 phase 4: sales, inventory audit, CRM and coupons
ALTER TABLE orders ADD COLUMN coupon_code TEXT;
ALTER TABLE coupons ADD COLUMN usage_limit INTEGER;
ALTER TABLE coupons ADD COLUMN used_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE coupons ADD COLUMN created_at TEXT NOT NULL DEFAULT '';
UPDATE coupons SET created_at=CURRENT_TIMESTAMP WHERE created_at='';

CREATE TABLE IF NOT EXISTS inventory_movements (
 id TEXT PRIMARY KEY,
 product_id TEXT NOT NULL REFERENCES products(id),
 delta INTEGER NOT NULL,
 reason TEXT NOT NULL,
 reference_id TEXT,
 created_by TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_date
 ON inventory_movements(product_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_reference
 ON inventory_movements(reference_id);

-- Track only inventory reserved by orders created after this migration.
-- This prevents legacy orders from restoring stock they never deducted.
CREATE TABLE IF NOT EXISTS order_inventory_reservations (
 order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 product_id TEXT NOT NULL REFERENCES products(id),
 quantity INTEGER NOT NULL CHECK(quantity > 0),
 reserved INTEGER NOT NULL DEFAULT 1 CHECK(reserved IN (0,1)),
 PRIMARY KEY(order_id,product_id)
);


CREATE TABLE IF NOT EXISTS coupon_redemptions (
 id TEXT PRIMARY KEY,
 coupon_id TEXT NOT NULL REFERENCES coupons(id),
 order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id),
 discount_amount INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon
 ON coupon_redemptions(coupon_id,created_at DESC);

-- Reserve inventory atomically when each order item is inserted.
CREATE TRIGGER IF NOT EXISTS trg_order_item_stock_guard
BEFORE INSERT ON order_items
WHEN NEW.product_id IS NOT NULL
BEGIN
 SELECT CASE WHEN COALESCE((SELECT stock FROM products WHERE id=NEW.product_id),-1) < NEW.quantity
 THEN RAISE(ABORT,'INSUFFICIENT_STOCK') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_item_stock_decrease
AFTER INSERT ON order_items
WHEN NEW.product_id IS NOT NULL
BEGIN
 UPDATE products SET stock=stock-NEW.quantity,updated_at=CURRENT_TIMESTAMP WHERE id=NEW.product_id;
 INSERT INTO order_inventory_reservations(order_id,product_id,quantity,reserved)
 VALUES(NEW.order_id,NEW.product_id,NEW.quantity,1)
 ON CONFLICT(order_id,product_id) DO UPDATE SET quantity=quantity+NEW.quantity;
 INSERT INTO inventory_movements(id,product_id,delta,reason,reference_id)
 VALUES(lower(hex(randomblob(16))),NEW.product_id,-NEW.quantity,'order_reserved',NEW.order_id);
END;

-- Restore reserved inventory exactly once when an order is cancelled/refunded.
CREATE TRIGGER IF NOT EXISTS trg_order_cancel_stock_restore
AFTER UPDATE OF status ON orders
WHEN NEW.status IN ('cancelled','refunded') AND OLD.status NOT IN ('cancelled','refunded')
BEGIN
 UPDATE products
 SET stock=stock+COALESCE((SELECT quantity FROM order_inventory_reservations r WHERE r.order_id=NEW.id AND r.product_id=products.id AND r.reserved=1),0),
     updated_at=CURRENT_TIMESTAMP
 WHERE id IN (SELECT product_id FROM order_inventory_reservations WHERE order_id=NEW.id AND reserved=1);
 INSERT INTO inventory_movements(id,product_id,delta,reason,reference_id)
 SELECT lower(hex(randomblob(16))),product_id,quantity,'order_cancel_restore',NEW.id
 FROM order_inventory_reservations WHERE order_id=NEW.id AND reserved=1;
 UPDATE order_inventory_reservations SET reserved=0 WHERE order_id=NEW.id AND reserved=1;
END;

-- Re-opening a cancelled/refunded order reserves stock again, with an atomic guard.
CREATE TRIGGER IF NOT EXISTS trg_order_reopen_stock_guard
BEFORE UPDATE OF status ON orders
WHEN OLD.status IN ('cancelled','refunded') AND NEW.status NOT IN ('cancelled','refunded')
BEGIN
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM order_inventory_reservations r JOIN products p ON p.id=r.product_id
  WHERE r.order_id=NEW.id AND r.reserved=0 AND p.stock < r.quantity
 ) THEN RAISE(ABORT,'INSUFFICIENT_STOCK') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_reopen_stock_reserve
AFTER UPDATE OF status ON orders
WHEN OLD.status IN ('cancelled','refunded') AND NEW.status NOT IN ('cancelled','refunded')
BEGIN
 UPDATE products
 SET stock=stock-COALESCE((SELECT quantity FROM order_inventory_reservations r WHERE r.order_id=NEW.id AND r.product_id=products.id AND r.reserved=0),0),
     updated_at=CURRENT_TIMESTAMP
 WHERE id IN (SELECT product_id FROM order_inventory_reservations WHERE order_id=NEW.id AND reserved=0);
 INSERT INTO inventory_movements(id,product_id,delta,reason,reference_id)
 SELECT lower(hex(randomblob(16))),product_id,-quantity,'order_reopened_reserve',NEW.id
 FROM order_inventory_reservations WHERE order_id=NEW.id AND reserved=0;
 UPDATE order_inventory_reservations SET reserved=1 WHERE order_id=NEW.id AND reserved=0;
END;

-- Coupon validity and usage limit are enforced inside the same D1 batch as the order.
CREATE TRIGGER IF NOT EXISTS trg_coupon_redemption_guard
BEFORE INSERT ON coupon_redemptions
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM coupons c WHERE c.id=NEW.coupon_id AND c.active=1
   AND (c.expires_at IS NULL OR date(c.expires_at)>=date('now'))
   AND (c.usage_limit IS NULL OR c.used_count<c.usage_limit)
 ) THEN RAISE(ABORT,'COUPON_UNAVAILABLE') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_coupon_redemption_count
AFTER INSERT ON coupon_redemptions
BEGIN
 UPDATE coupons SET used_count=used_count+1 WHERE id=NEW.coupon_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_coupon_redemption_undo
AFTER DELETE ON coupon_redemptions
BEGIN
 UPDATE coupons SET used_count=MAX(0,used_count-1) WHERE id=OLD.coupon_id;
END;

-- Release coupon usage when an order is cancelled or refunded.
CREATE TRIGGER IF NOT EXISTS trg_order_coupon_release
AFTER UPDATE OF status ON orders
WHEN NEW.status IN ('cancelled','refunded') AND OLD.status NOT IN ('cancelled','refunded')
BEGIN
 DELETE FROM coupon_redemptions WHERE order_id=NEW.id;
END;

-- Re-validate and reserve the coupon again if a cancelled order is reopened.
CREATE TRIGGER IF NOT EXISTS trg_order_coupon_redeem_again
AFTER UPDATE OF status ON orders
WHEN OLD.status IN ('cancelled','refunded') AND NEW.status NOT IN ('cancelled','refunded')
 AND NEW.coupon_code IS NOT NULL AND NEW.coupon_code<>''
BEGIN
 INSERT INTO coupon_redemptions(id,coupon_id,order_id,user_id,discount_amount)
 SELECT lower(hex(randomblob(16))),id,NEW.id,NEW.user_id,NEW.discount
 FROM coupons WHERE code=NEW.coupon_code;
END;
