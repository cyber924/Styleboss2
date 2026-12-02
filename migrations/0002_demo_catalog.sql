-- Demonstration catalog for the new Styleboss2 store. No legacy customer or order data is imported.
INSERT OR IGNORE INTO products
(id,category_id,name,slug,description,price,compare_at_price,image_url,badge,color,sizes_json,stock,featured,active)
VALUES
('demo-p01','cat-women','Soft Tailored Blazer','soft-tailored-blazer','부드러운 텍스처와 정제된 실루엣의 데일리 테일러드 재킷.',189000,229000,'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=85','BEST','OATMEAL','["S","M","L"]',20,1,1),
('demo-p02','cat-women','Everyday Cotton Shirt','everyday-cotton-shirt','매일 편안하게 입기 좋은 코튼 셔츠.',89000,NULL,'https://images.unsplash.com/photo-1598554747436-c9293d6a588f?auto=format&fit=crop&w=900&q=85','NEW','WHITE','["S","M","L"]',35,1,1),
('demo-p03','cat-men','Relaxed Straight Denim','relaxed-straight-denim','여유로운 스트레이트 핏의 데님 팬츠.',119000,NULL,'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85',NULL,'INDIGO','["S","M","L","XL"]',24,0,1),
('demo-p04','cat-acc','Minimal Leather Tote','minimal-leather-tote','군더더기 없는 형태의 미니멀 토트백.',159000,NULL,'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85','EDITOR PICK','BLACK','["ONE SIZE"]',12,1,1),
('demo-p05','cat-men','Fine Knit Polo','fine-knit-polo','가벼운 착용감의 데일리 파인 니트 폴로.',98000,NULL,'https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=900&q=85',NULL,'CHARCOAL','["M","L","XL"]',18,0,1),
('demo-p06','cat-acc','Sculpted Shoulder Bag','sculpted-shoulder-bag','입체적인 실루엣이 돋보이는 숄더백.',178000,NULL,'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=900&q=85','LIMITED','TAN','["ONE SIZE"]',9,1,1),
('demo-p07','cat-women','Essential Wide Trousers','essential-wide-trousers','다양한 스타일에 매치하기 좋은 와이드 팬츠.',128000,NULL,'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=900&q=85',NULL,'STONE','["S","M","L"]',22,0,1),
('demo-p08','cat-men','Weekend Oversized Tee','weekend-oversized-tee','여유로운 핏의 코튼 오버사이즈 티셔츠.',59000,NULL,'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85','NEW','CREAM','["M","L","XL"]',40,0,1);