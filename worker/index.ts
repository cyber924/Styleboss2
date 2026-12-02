export interface Env {
  DB: D1Database; ASSETS: Fetcher; APP_ENV?: string;
}
type UserRow={id:string;email:string;name:string;role:string;password_hash:string};
type ProductRow={id:string;name:string;category_id:string|null;price:number;compare_at_price:number|null;image_url:string;badge:string|null;color:string|null;sizes_json:string;description:string;slug:string;stock:number;featured:number;};
const enc=new TextEncoder();
const json=(data:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...extra}});
const uid=()=>crypto.randomUUID();
const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const unb64=(v:string)=>Uint8Array.from(atob(v.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const PASSWORD_ITERATIONS=100000;
async function hashPassword(password:string,salt?:Uint8Array,iterations=PASSWORD_ITERATIONS){const s=salt||crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:s,iterations,hash:"SHA-256"},key,256);return "pbkdf2$"+iterations+"$"+b64(s)+"$"+b64(new Uint8Array(bits));}
async function verifyPassword(password:string,stored:string){const [kind,rounds,salt,hash]=stored.split("$");if(kind!=="pbkdf2"||!["100000","210000"].includes(rounds)||!salt||!hash)return false;try{return await hashPassword(password,unb64(salt),Number(rounds))===stored;}catch(err){console.error("STYLEBOSS_PASSWORD_VERIFY_ERROR",err);return false;}}
async function tokenHash(token:string){const digest=await crypto.subtle.digest("SHA-256",enc.encode(token));return b64(new Uint8Array(digest));}
async function newSession(userId:string,env:Env){const token=b64(crypto.getRandomValues(new Uint8Array(32)));const hash=await tokenHash(token);const expires=new Date(Date.now()+7*86400000).toISOString();await env.DB.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(uid(),userId,hash,expires).run();return token;}
function getCookie(req:Request,name:string){return (req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1)||"";}
async function readBody(req:Request){const len=Number(req.headers.get("content-length")||0);if(len>100000)return null;try{return await req.json() as Record<string,unknown>}catch{return null}}
async function userFor(req:Request,env:Env){const token=getCookie(req,"sb_session");if(!token)return null;const hash=await tokenHash(token);return await env.DB.prepare("SELECT u.id,u.email,u.name,u.role,u.password_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND datetime(s.expires_at)>CURRENT_TIMESTAMP").bind(hash).first<UserRow>();}
function productOut(p:ProductRow){let sizes:string[]=[];try{sizes=JSON.parse(p.sizes_json||"[]")}catch{}return {...p,category:String(p.category_id||"").replace("cat-","").toUpperCase(),sizes};}
const sessionCookie=(token:string)=>"sb_session="+token+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800";
const expiredCookie="sb_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
export default {async fetch(req:Request,env:Env):Promise<Response>{
 const u=new URL(req.url),p=u.pathname,m=req.method;
 if(p==="/api/health"){try{const row=await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{count:number}>();return json({ok:true,service:"styleboss2",database:"connected",users_table:true,user_count:row?.count||0,environment:env.APP_ENV||"production"});}catch(err){console.error("STYLEBOSS_HEALTH_DB_ERROR",err);return json({ok:false,service:"styleboss2",database:"error",error:"D1 연결 또는 users 테이블 확인 실패"},503);}}
 if(p==="/api/auth/register"&&m==="POST"){
let stage="request";
try{
const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);
const email=String(d.email||"").trim().toLowerCase(),name=String(d.name||"").trim(),pw=String(d.password||"");
if(!/^\S+@\S+\.\S+$/.test(email)||!name||name.length>60||pw.length<8||pw.length>128)return json({error:"이름, 이메일 또는 비밀번호 형식을 확인해 주세요. 비밀번호는 8자 이상이어야 합니다."},400);
stage="email_check";
if(await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first())return json({error:"이미 가입된 이메일입니다. 기존 계정으로 로그인해 주세요."},409);
stage="password_hash";
const id=uid(),ph=await hashPassword(pw);
stage="user_and_session_insert";
const token=b64(crypto.getRandomValues(new Uint8Array(32))),hash=await tokenHash(token),expires=new Date(Date.now()+7*86400000).toISOString();
await env.DB.batch([
  env.DB.prepare("INSERT INTO users(id,email,password_hash,name,role) VALUES(?,?,?,?,'customer')").bind(id,email,ph,name),
  env.DB.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(uid(),id,hash,expires)
]);
return json({user:{id,email,name,role:"customer"}},201,{"set-cookie":sessionCookie(token)});
}catch(err){
console.error("STYLEBOSS_REGISTER_ERROR",stage,err);
return json({error:"회원가입을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."},500);
}}
 if(p==="/api/auth/login"&&m==="POST"){try{const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const email=String(d.email||"").trim().toLowerCase(),pw=String(d.password||"");const user=await env.DB.prepare("SELECT id,email,name,role,password_hash FROM users WHERE email=?").bind(email).first<UserRow>();if(!user||!await verifyPassword(pw,user.password_hash))return json({error:"이메일 또는 비밀번호를 확인해 주세요."},401);const token=await newSession(user.id,env);return json({user:{id:user.id,email:user.email,name:user.name,role:user.role}},200,{"set-cookie":sessionCookie(token)});}catch(err){console.error("STYLEBOSS_LOGIN_ERROR",err);return json({error:"로그인 처리 중 서버 오류가 발생했습니다."},500);}}
 if(p==="/api/auth/logout"&&m==="POST"){const token=getCookie(req,"sb_session");if(token)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await tokenHash(token)).run();return json({ok:true},200,{"set-cookie":expiredCookie});}
 if(p==="/api/auth/me"&&m==="GET"){const user=await userFor(req,env);return user?json({user:{id:user.id,email:user.email,name:user.name,role:user.role}}):json({user:null});}
 if(p==="/api/admin/bootstrap"&&m==="POST"){const n=await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin'").first<{count:number}>();if((n?.count||0)>0)return json({error:"관리자 계정이 이미 생성되어 있습니다."},409);const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const email=String(d.email||"").trim().toLowerCase(),name=String(d.name||"").trim(),pw=String(d.password||"");if(!/^\S+@\S+\.\S+$/.test(email)||!name||pw.length<8||pw.length>128)return json({error:"관리자 이메일과 이름을 확인하고 비밀번호는 8자 이상 설정해 주세요."},400);const id=uid(),ph=await hashPassword(pw);await env.DB.prepare("INSERT INTO users(id,email,password_hash,name,role) VALUES(?,?,?,?,'admin')").bind(id,email,ph,name).run();const token=await newSession(id,env);return json({ok:true,user:{id,email,name,role:"admin"}},201,{"set-cookie":sessionCookie(token)});}

 if(p==="/api/categories"&&m==="GET"){const rows=await env.DB.prepare("SELECT id,name,slug,sort_order FROM categories WHERE active=1 ORDER BY sort_order").all();return json({categories:rows.results});}
 if(p==="/api/products"&&m==="GET"){const cat=u.searchParams.get("category"),q=u.searchParams.get("q"),sort=u.searchParams.get("sort");let sql="SELECT id,name,category_id,price,compare_at_price,image_url,badge,color,sizes_json,description,slug,stock,featured FROM products WHERE active=1";const args:(string|number)[]=[];if(cat&&cat!=="ALL"){sql+=" AND category_id=?";args.push(cat.startsWith("cat-")?cat:"cat-"+cat.toLowerCase());}if(q){sql+=" AND (name LIKE ? OR description LIKE ?)";args.push("%"+q.slice(0,80)+"%","%"+q.slice(0,80)+"%");}sql+=" ORDER BY "+(sort==="price_asc"?"price ASC,":sort==="price_desc"?"price DESC,":"featured DESC,")+" created_at DESC LIMIT 100";const rows=await env.DB.prepare(sql).bind(...args).all<ProductRow>();return json({products:rows.results.map(productOut)});}
 if(p.startsWith("/api/products/")&&m==="GET"){const key=decodeURIComponent(p.slice(14));const item=await env.DB.prepare("SELECT id,name,category_id,price,compare_at_price,image_url,badge,color,sizes_json,description,slug,stock,featured FROM products WHERE active=1 AND (id=? OR slug=?)").bind(key,key).first<ProductRow>();return item?json({product:productOut(item)}):json({error:"상품을 찾을 수 없습니다."},404);}

 if(p==="/api/orders"&&m==="POST"){
  const user=await userFor(req,env);if(!user)return json({error:"로그인이 필요합니다."},401);
  const d=await readBody(req);if(!d)return json({error:"주문 정보가 올바르지 않습니다."},400);
  const recipient=String(d.recipient||"").trim(),phone=String(d.phone||"").trim(),postal=String(d.postal_code||"").trim(),address1=String(d.address1||"").trim(),address2=String(d.address2||"").trim();
  const items=Array.isArray(d.items)?d.items:[];
  if(!recipient||recipient.length>60||!phone||phone.length>30||!postal||postal.length>12||!address1||address1.length>240||address2.length>240||items.length<1||items.length>30)return json({error:"배송 정보와 주문 상품을 확인해 주세요."},400);
  const normalized=items.map((x:any)=>({id:String(x.product_id||""),size:String(x.size||"").slice(0,30),quantity:Number(x.quantity)}));
  if(normalized.some((x:any)=>!x.id||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>10))return json({error:"상품 수량을 확인해 주세요."},400);
  try{
   let subtotal=0;const orderItems:any[]=[];
   for(const item of normalized){
    const product=await env.DB.prepare("SELECT id,name,price,image_url,color,stock,active,sizes_json FROM products WHERE id=?").bind(item.id).first<any>();
    if(!product||!product.active)return json({error:"판매가 종료되었거나 찾을 수 없는 상품이 있습니다."},409);
    if(product.stock<item.quantity)return json({error:product.name+" 재고가 부족합니다. 현재 재고: "+product.stock},409);
    let sizes:string[]=[];try{sizes=JSON.parse(product.sizes_json||"[]")}catch{}
    if(sizes.length&&!sizes.includes(item.size))return json({error:product.name+"의 사이즈 선택을 확인해 주세요."},400);
    subtotal+=product.price*item.quantity;
    orderItems.push({id:uid(),product_id:product.id,product_name:product.name,image_url:product.image_url||"",size:item.size,color:product.color||"",quantity:item.quantity,unit_price:product.price});
   }
   if(!Number.isSafeInteger(subtotal)||subtotal>100000000)return json({error:"주문 금액을 확인해 주세요."},400);
   const shipping=subtotal>=70000?0:3000,total=subtotal+shipping,id=uid(),orderNumber="SB"+new Date().toISOString().slice(0,10).replace(/-/g,"")+uid().slice(0,6).toUpperCase();
   const statements=[env.DB.prepare("INSERT INTO orders(id,user_id,order_number,status,subtotal,shipping_fee,discount,total,recipient,phone,postal_code,address1,address2) VALUES(?,?,?,'pending_payment',?,?,0,?,?,?,?,?,?)").bind(id,user.id,orderNumber,subtotal,shipping,total,recipient,phone,postal,address1,address2),...orderItems.map((x:any)=>env.DB.prepare("INSERT INTO order_items(id,order_id,product_id,product_name,image_url,size,color,quantity,unit_price) VALUES(?,?,?,?,?,?,?,?,?)").bind(x.id,id,x.product_id,x.product_name,x.image_url,x.size,x.color,x.quantity,x.unit_price))];
   await env.DB.batch(statements);
   return json({ok:true,order:{id,order_number:orderNumber,status:"pending_payment",subtotal,shipping_fee:shipping,total,items:orderItems}},201);
  }catch(err){console.error("STYLEBOSS_ORDER_CREATE_ERROR",err);return json({error:"주문 저장 중 오류가 발생했습니다."},500);}
 }
 if(p==="/api/orders"&&m==="GET"){
  const user=await userFor(req,env);if(!user)return json({error:"로그인이 필요합니다."},401);
  const rows=await env.DB.prepare("SELECT id,order_number,status,subtotal,shipping_fee,discount,total,recipient,phone,postal_code,address1,address2,created_at,paid_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all<any>();
  const orders=await Promise.all(rows.results.map(async(o:any)=>{const it=await env.DB.prepare("SELECT product_id,product_name,image_url,size,color,quantity,unit_price FROM order_items WHERE order_id=?").bind(o.id).all<any>();return {...o,items:it.results};}));
  return json({orders});
 }

 if(p==="/api/admin/orders"&&m==="GET"){
  const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);
  const rows=await env.DB.prepare("SELECT o.*,u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT 200").all<any>();
  const orders=await Promise.all(rows.results.map(async(o:any)=>{const it=await env.DB.prepare("SELECT product_id,product_name,image_url,size,color,quantity,unit_price FROM order_items WHERE order_id=?").bind(o.id).all<any>();return {...o,items:it.results};}));
  return json({orders});
 }
 if(p.startsWith("/api/admin/orders/")&&m==="PATCH"){
  const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);
  const id=decodeURIComponent(p.slice("/api/admin/orders/".length)),d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);
  const allowed=["pending_payment","paid","preparing","shipped","delivered","cancelled"],status=String(d.status||"");
  if(!allowed.includes(status))return json({error:"허용되지 않은 주문 상태입니다."},400);
  const r=await env.DB.prepare("UPDATE orders SET status=? WHERE id=?").bind(status,id).run();
  return r.meta.changes?json({ok:true}):json({error:"주문을 찾을 수 없습니다."},404);
 }

 if(p==="/api/admin/users"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const rows=await env.DB.prepare("SELECT id,email,name,role,created_at FROM users ORDER BY created_at DESC LIMIT 500").all<any>();
  return json({users:rows.results});
 }
 if(p.startsWith("/api/admin/users/")&&m==="PATCH"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/users/".length)),d=await readBody(req),role=String(d?.role||"");
  if(!["customer","admin"].includes(role))return json({error:"올바르지 않은 권한입니다."},400);
  if(id===actor.id&&role!=="admin")return json({error:"현재 로그인한 본인의 관리자 권한은 여기서 해제할 수 없습니다."},400);
  const result=await env.DB.prepare("UPDATE users SET role=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(role,id).run();
  return result.meta.changes?json({ok:true}):json({error:"회원을 찾을 수 없습니다."},404);
 }
 if(p==="/api/admin/products"&&m==="GET"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const rows=await env.DB.prepare("SELECT id,name,category_id,price,compare_at_price,image_url,badge,color,sizes_json,description,slug,stock,featured FROM products ORDER BY created_at DESC LIMIT 300").all<ProductRow>();return json({products:rows.results.map(productOut)});}
 if(p==="/api/admin/products"&&m==="POST"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const name=String(d.name||"").trim(),cat=String(d.category_id||""),price=Number(d.price),slug=String(d.slug||"").trim()||name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+uid().slice(0,6);if(!name||name.length>160||!["cat-new","cat-women","cat-men","cat-acc"].includes(cat)||!Number.isSafeInteger(price)||price<0)return json({error:"상품명, 카테고리, 가격을 확인해 주세요."},400);const id=uid();await env.DB.prepare("INSERT INTO products(id,category_id,name,slug,description,price,compare_at_price,image_url,badge,color,sizes_json,stock,featured,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)").bind(id,cat,name,slug,String(d.description||""),price,d.compare_at_price==null?null:Number(d.compare_at_price),String(d.image_url||""),d.badge?String(d.badge):null,d.color?String(d.color):null,JSON.stringify(Array.isArray(d.sizes)?d.sizes:[]),Math.max(0,Number(d.stock)||0),d.featured?1:0).run();return json({ok:true,id},201);}
 if(p.startsWith("/api/admin/products/")&&m==="PUT"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const id=decodeURIComponent(p.slice("/api/admin/products/".length)),d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const name=String(d.name||"").trim(),cat=String(d.category_id||""),price=Number(d.price);if(!name||!["cat-new","cat-women","cat-men","cat-acc"].includes(cat)||!Number.isSafeInteger(price)||price<0)return json({error:"상품명, 카테고리, 가격을 확인해 주세요."},400);const r=await env.DB.prepare("UPDATE products SET category_id=?,name=?,description=?,price=?,compare_at_price=?,image_url=?,badge=?,color=?,sizes_json=?,stock=?,featured=?,active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(cat,name,String(d.description||""),price,d.compare_at_price==null?null:Number(d.compare_at_price),String(d.image_url||""),d.badge?String(d.badge):null,d.color?String(d.color):null,JSON.stringify(Array.isArray(d.sizes)?d.sizes:[]),Math.max(0,Number(d.stock)||0),d.featured?1:0,d.active===false?0:1,id).run();return r.meta.changes?json({ok:true}):json({error:"상품을 찾을 수 없습니다."},404);}
 if(p.startsWith("/api/admin/products/")&&m==="DELETE"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const id=decodeURIComponent(p.slice("/api/admin/products/".length));const r=await env.DB.prepare("UPDATE products SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();return r.meta.changes?json({ok:true}):json({error:"상품을 찾을 수 없습니다."},404);}
 if(p.startsWith("/api/"))return json({error:"Not found"},404);
 return env.ASSETS.fetch(req);
}} satisfies ExportedHandler<Env>;
