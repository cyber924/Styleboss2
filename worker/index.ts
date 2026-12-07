export interface Env {
  DB: D1Database; ASSETS: Fetcher; APP_ENV?: string; GEMINI_API_KEY?: string; GEMINI_MODEL?: string;
}
type UserRow={id:string;email:string;name:string;role:string;password_hash:string};
type ProductRow={id:string;name:string;category_id:string|null;price:number;compare_at_price:number|null;image_url:string;gallery_json?:string;badge:string|null;color:string|null;sizes_json:string;description:string;marketing_copy?:string;slug:string;stock:number;featured:number;active?:number;};
const enc=new TextEncoder();
const isAllowedImageUrl=(value:unknown)=>{const v=String(value||"").trim();return /^https:\/\//i.test(v)||/^\/api\/hub\/[\w-]{1,150}$/.test(v);};
const normalizeImageUrl=(value:unknown)=>{const v=String(value||"").trim();if(!v)return "";if(/^https:\/\//i.test(v))return v;if(/^\/api\/hub\/[\w-]{1,150}$/.test(v))return v;if(/^[\w-]{1,150}$/.test(v))return "/api/hub/"+encodeURIComponent(v);return "";};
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
async function userFor(req:Request,env:Env){const token=getCookie(req,"sb_session");if(!token)return null;const hash=await tokenHash(token);try{return await env.DB.prepare("SELECT u.id,u.email,u.name,u.role,u.password_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND datetime(s.expires_at)>CURRENT_TIMESTAMP AND u.status='active'").bind(hash).first<UserRow>();}catch{return await env.DB.prepare("SELECT u.id,u.email,u.name,u.role,u.password_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND datetime(s.expires_at)>CURRENT_TIMESTAMP").bind(hash).first<UserRow>();}}
function productOut(p:ProductRow){let sizes:string[]=[],gallery_images:string[]=[];try{sizes=JSON.parse(p.sizes_json||"[]")}catch{}try{gallery_images=JSON.parse(p.gallery_json||"[]")}catch{}return {...p,image_url:normalizeImageUrl(p.image_url),category:(({ "cat-women":"WOMEN", "cat-men":"MEN", "cat-acc":"ACCESSORIES", "cat-new":"NEW" } as Record<string,string>)[String(p.category_id||"")] || String(p.category_id||"").replace("cat-","").toUpperCase()),sizes,gallery_images:gallery_images.map(normalizeImageUrl).filter(Boolean).slice(0,8)};}
async function geminiJson(env:Env,prompt:string){
 if(!env.GEMINI_API_KEY)throw new Error('Cloudflare Workers 변수 GEMINI_API_KEY가 설정되지 않았습니다.');
 const model=env.GEMINI_MODEL||'gemini-3.8-flash';
 const endpoint='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent?key='+encodeURIComponent(env.GEMINI_API_KEY);
 const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',temperature:0.75,maxOutputTokens:8192}})});
 const data:any=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data?.error?.message||('Gemini API 오류 ('+response.status+')'));
 const output=data?.candidates?.[0]?.content?.parts?.map((x:any)=>x.text||'').join('')||'';
 if(!output)throw new Error('Gemini가 결과를 반환하지 않았습니다.');
 return JSON.parse(output.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim());
}

const HUB_FIREBASE_PROJECT_ID="studio-9240700230-1dd9a";
const HUB_FIREBASE_WEB_API_KEY="AIzaSyDEpFAsf1fI65xXklKYsukAWFYw5bzaHyc";
async function readPublicHubDocument(id:string){
 if(!/^[\w-]{1,150}$/.test(id))throw new Error("이미지 ID가 올바르지 않습니다.");
 const base="https://firestore.googleapis.com/v1/projects/"+HUB_FIREBASE_PROJECT_ID+"/databases/(default)/documents/images/"+encodeURIComponent(id)+"?key="+HUB_FIREBASE_WEB_API_KEY;
 const response=await fetch(base,{signal:AbortSignal.timeout(18000)});
 if(!response.ok)throw new Error("이미지허브 원본 조회 실패 ("+response.status+")");
 const doc:any=await response.json(),fields=doc.fields||{};
 if(fields.visibility?.stringValue!=="public")throw new Error("공개 이미지가 아닙니다.");
 const dataUrl=fields.dataUrl?.stringValue||"";
 const match=dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
 if(!match)throw new Error("이미지 데이터가 없거나 지원하지 않는 형식입니다.");
 const tags=(fields.tags?.arrayValue?.values||[]).map((x:any)=>String(x.stringValue||"")).filter(Boolean);
 const title=String(fields.title?.stringValue||"이름 없는 이미지");
 const categoryText=(title+" "+tags.join(" ")).toLowerCase();
 const fashion=/패션|의류|옷|룩북|원피스|블라우스|재킷|자켓|셔츠|팬츠|스커트|코트|fashion|apparel|clothing|dress|shirt|jacket|coat|pants|skirt|outfit|lookbook/.test(categoryText);
 return {id,title,tags,dataUrl,mimeType:match[1],base64:match[2],fashion};
}

const cleanAiProduct=(x:any)=>({name:String(x.name||'').slice(0,160),category_id:['cat-new','cat-women','cat-men','cat-acc'].includes(x.category_id)?x.category_id:'cat-women',price:Math.max(0,Math.round(Number(x.price)||0)),compare_at_price:x.compare_at_price==null?null:Math.max(0,Math.round(Number(x.compare_at_price)||0)),image_url:'',badge:String(x.badge||'NEW').slice(0,30),color:String(x.color||'').slice(0,80),sizes:Array.isArray(x.sizes)?x.sizes.map((v:any)=>String(v).slice(0,20)).slice(0,12):['S','M','L'],stock:Math.max(0,Math.round(Number(x.stock)||0)),description:String(x.description||'').slice(0,4000),marketing_copy:String(x.marketing_copy||'').slice(0,1000),featured:0});
function productInsert(env:Env,p:any){const id=uid();const slug=(String(p.name||"styleboss-item").toLowerCase().replace(/[^a-z0-9가-힣]+/g,"-").replace(/^-|-$/g,"").slice(0,100)||"styleboss-item")+"-"+id.slice(0,8);return {id,statement:env.DB.prepare("INSERT INTO products(id,category_id,name,slug,description,marketing_copy,price,compare_at_price,image_url,gallery_json,badge,color,sizes_json,stock,featured,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)").bind(id,p.category_id,p.name,slug,p.description,p.marketing_copy||"",p.price,p.compare_at_price,p.image_url||"",JSON.stringify(Array.isArray(p.gallery_images)?p.gallery_images:[]),p.badge||null,p.color||null,JSON.stringify(p.sizes||[]),Math.max(0,Number(p.stock)||0),p.featured?1:0)};}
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
 if(p==="/api/auth/login"&&m==="POST"){try{const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const email=String(d.email||"").trim().toLowerCase(),pw=String(d.password||"");let user:UserRow|null=null;try{user=await env.DB.prepare("SELECT id,email,name,role,password_hash FROM users WHERE email=? AND status='active'").bind(email).first<UserRow>();}catch{user=await env.DB.prepare("SELECT id,email,name,role,password_hash FROM users WHERE email=?").bind(email).first<UserRow>();}if(!user||!await verifyPassword(pw,user.password_hash))return json({error:"이메일 또는 비밀번호를 확인해 주세요."},401);const token=await newSession(user.id,env);return json({user:{id:user.id,email:user.email,name:user.name,role:user.role}},200,{"set-cookie":sessionCookie(token)});}catch(err){console.error("STYLEBOSS_LOGIN_ERROR",err);return json({error:"로그인 처리 중 서버 오류가 발생했습니다."},500);}}
 if(p==="/api/auth/logout"&&m==="POST"){const token=getCookie(req,"sb_session");if(token)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await tokenHash(token)).run();return json({ok:true},200,{"set-cookie":expiredCookie});}
 if(p==="/api/auth/me"&&m==="GET"){const user=await userFor(req,env);return user?json({user:{id:user.id,email:user.email,name:user.name,role:user.role}}):json({user:null});}
 if(p==="/api/admin/bootstrap"&&m==="POST"){const n=await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin'").first<{count:number}>();if((n?.count||0)>0)return json({error:"관리자 계정이 이미 생성되어 있습니다."},409);const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const email=String(d.email||"").trim().toLowerCase(),name=String(d.name||"").trim(),pw=String(d.password||"");if(!/^\S+@\S+\.\S+$/.test(email)||!name||pw.length<8||pw.length>128)return json({error:"관리자 이메일과 이름을 확인하고 비밀번호는 8자 이상 설정해 주세요."},400);const id=uid(),ph=await hashPassword(pw);await env.DB.prepare("INSERT INTO users(id,email,password_hash,name,role) VALUES(?,?,?,?,'admin')").bind(id,email,ph,name).run();const token=await newSession(id,env);return json({ok:true,user:{id,email,name,role:"admin"}},201,{"set-cookie":sessionCookie(token)});}

 if(p==="/api/categories"&&m==="GET"){const rows=await env.DB.prepare("SELECT id,name,slug,sort_order FROM categories WHERE active=1 ORDER BY sort_order").all();return json({categories:rows.results});}
 if(p==="/api/stylist/recommend"&&m==="POST"){
  try{
   const d=await readBody(req),request=String(d?.request||"").trim();if(!request||request.length>600)return json({error:"원하는 스타일을 600자 이내로 입력해 주세요."},400);
   const rows=await env.DB.prepare("SELECT id,name,category_id,price,compare_at_price,image_url,badge,color,sizes_json,description,stock FROM products WHERE active=1 AND stock>0 ORDER BY featured DESC,created_at DESC LIMIT 100").all<ProductRow>();
   if(!rows.results.length)return json({error:"현재 추천할 수 있는 판매 상품이 없습니다."},404);
   const catalog=rows.results.map((x:any)=>({id:x.id,name:x.name,category:x.category_id,price:x.price,color:x.color,sizes:x.sizes_json,description:String(x.description||"").slice(0,240)}));
   const prompt="너는 STYLEBOSS의 전문 패션 스타일리스트다. 고객의 자연어 요청을 분석해 제공된 실제 상품 카탈로그에서만 2~3개 상품을 골라 한 벌의 코디를 구성한다. 상품을 새로 만들거나 카탈로그에 없는 상품을 언급하지 않는다. 가격 합계가 고객 예산을 넘지 않도록 하고, 요청과 무관한 성별/장소/계절을 추정하지 않는다. JSON만 반환: {title:string,summary:string,styling_tip:string,recommendations:[{product_id:string,reason:string,role:string}],follow_up_question:string}. recommendations는 실제 카탈로그 id만 사용하고 2~3개로 한다. 고객 요청: "+request+"\n실제 상품 카탈로그: "+JSON.stringify(catalog);
   const raw=await geminiJson(env,prompt),valid=Array.isArray(raw.recommendations)?raw.recommendations.filter((x:any)=>rows.results.some((p:any)=>p.id===String(x.product_id))).slice(0,3):[];
   if(!valid.length)throw new Error("실제 상품과 연결된 추천 결과를 만들지 못했습니다. 요청을 조금 바꿔 다시 시도해 주세요.");
   const recommendations=valid.map((x:any)=>{const p=rows.results.find((v:any)=>v.id===String(x.product_id))!;return {...productOut(p),reason:String(x.reason||"요청하신 스타일에 어울리는 상품입니다.").slice(0,240),role:String(x.role||"코디 아이템").slice(0,40)};});
   return json({title:String(raw.title||"STYLEBOSS AI 코디"),summary:String(raw.summary||"요청하신 취향을 반영한 코디입니다.").slice(0,500),styling_tip:String(raw.styling_tip||"").slice(0,800),follow_up_question:String(raw.follow_up_question||"선호하는 색상이나 핏이 더 있나요?").slice(0,240),recommendations});
  }catch(err){console.error("STYLEBOSS_STYLIST_ERROR",err);return json({error:err instanceof Error?err.message:"AI 스타일 추천에 실패했습니다."},502);}
 }
 if(p==="/api/campaigns"&&m==="GET"){
  const rows=await env.DB.prepare("SELECT id,campaign_title,subtitle,editorial_intro,banner_headline,banner_copy,image_url,link_url,seo_title,seo_description,product_ids_json,published_at FROM campaigns WHERE status='published' ORDER BY is_featured DESC,sort_order ASC,published_at DESC LIMIT 12").all<any>();
  const campaigns=await Promise.all(rows.results.map(async(c:any)=>{let ids:string[]=[];try{ids=JSON.parse(c.product_ids_json||"[]")}catch{};const products=ids.length?await env.DB.prepare("SELECT id,name,category_id,price,compare_at_price,image_url,gallery_json,badge,color,sizes_json,description FROM products WHERE active=1 AND id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).all<ProductRow>():{results:[]};const byId=new Map((products.results||[]).map((x:any)=>[x.id,productOut(x)]));return {...c,products:ids.map(id=>byId.get(id)).filter(Boolean)};}));
  return json({campaigns});
 }
  if(p==="/api/products"&&m==="GET"){const cat=u.searchParams.get("category"),q=u.searchParams.get("q"),sort=u.searchParams.get("sort");let sql="SELECT id,name,category_id,price,compare_at_price,image_url,gallery_json,badge,color,sizes_json,description,slug,stock,featured FROM products WHERE active=1";const args:(string|number)[]=[];if(cat&&cat!=="ALL"){sql+=" AND category_id=?";args.push(cat.startsWith("cat-")?cat:"cat-"+cat.toLowerCase());}if(q){sql+=" AND (name LIKE ? OR description LIKE ?)";args.push("%"+q.slice(0,80)+"%","%"+q.slice(0,80)+"%");}sql+=" ORDER BY "+(sort==="price_asc"?"price ASC,":sort==="price_desc"?"price DESC,":"featured DESC,")+" created_at DESC LIMIT 100";const rows=await env.DB.prepare(sql).bind(...args).all<ProductRow>();return json({products:rows.results.map(productOut)});}
 if(p.startsWith("/api/products/")&&m==="GET"){const key=decodeURIComponent(p.slice(14));const item=await env.DB.prepare("SELECT p.id,p.name,p.category_id,p.price,p.compare_at_price,p.image_url,p.gallery_json,p.badge,p.color,p.sizes_json,p.description,p.slug,p.stock,p.featured,pp.content_json AS detail_content_json FROM products p LEFT JOIN product_pages pp ON pp.product_id=p.id AND pp.status='published' WHERE p.active=1 AND (p.id=? OR p.slug=?)").bind(key,key).first<ProductRow&{detail_content_json:string|null}>();if(!item)return json({error:"상품을 찾을 수 없습니다."},404);let product=productOut(item);let detail_page:any[]=[];try{detail_page=JSON.parse(item.detail_content_json||"[]")}catch{}detail_page=detail_page.map((section:any)=>{const ids=Array.isArray(section?.image_ids)?section.image_ids:[];const urls=Array.isArray(section?.image_urls)?section.image_urls:[];const normalized=[...urls,...ids].map(normalizeImageUrl).filter(Boolean);const single=normalizeImageUrl(section?.image_url);return {...section,image_urls:Array.from(new Set([...normalized,...(single?[single]:[])])).slice(0,4),image_url:single||undefined};});return json({product:{...product,detail_page}});}

 if(p==="/api/coupons/validate"&&m==="POST"){
  const d=await readBody(req),code=String(d?.code||"").trim().toUpperCase(),subtotal=Number(d?.subtotal||0);
  if(!code||!Number.isSafeInteger(subtotal)||subtotal<0)return json({error:"쿠폰 코드와 주문 금액을 확인해 주세요."},400);
  const c=await env.DB.prepare("SELECT id,code,discount_type,discount_value,min_order,expires_at,active,usage_limit,used_count FROM coupons WHERE code=?").bind(code).first<any>();
  if(!c||!c.active||(c.expires_at&&new Date(c.expires_at+"T23:59:59")<new Date())||(c.usage_limit!==null&&Number(c.used_count)>=Number(c.usage_limit)))return json({error:"사용할 수 없는 쿠폰입니다."},400);
  if(subtotal<Number(c.min_order||0))return json({error:"쿠폰 최소 주문 금액을 충족하지 못했습니다."},400);
  const discount=Math.min(subtotal,c.discount_type==="percent"?Math.floor(subtotal*Number(c.discount_value)/100):Number(c.discount_value));
  return json({ok:true,code:c.code,discount,discount_type:c.discount_type,discount_value:c.discount_value});
 }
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
   const couponCode=String(d.coupon_code||"").trim().toUpperCase();
   let discount=0,coupon:any=null;
   if(couponCode){
    coupon=await env.DB.prepare("SELECT id,discount_type,discount_value,min_order,expires_at,active,usage_limit,used_count FROM coupons WHERE code=?").bind(couponCode).first<any>();
    if(!coupon||!coupon.active||(coupon.expires_at&&new Date(coupon.expires_at+"T23:59:59")<new Date())||(coupon.usage_limit!==null&&Number(coupon.used_count)>=Number(coupon.usage_limit)))return json({error:"사용할 수 없는 쿠폰입니다."},400);
    if(subtotal<Number(coupon.min_order||0))return json({error:"쿠폰 최소 주문 금액을 충족하지 못했습니다."},400);
    discount=coupon.discount_type==="percent"?Math.floor(subtotal*Number(coupon.discount_value)/100):Number(coupon.discount_value);
    discount=Math.min(subtotal,Math.max(0,discount));
   }
   const shipping=subtotal>=70000?0:3000,total=subtotal-discount+shipping,id=uid(),orderNumber="SB"+new Date().toISOString().slice(0,10).replace(/-/g,"")+uid().slice(0,6).toUpperCase();
   const statements=[env.DB.prepare("INSERT INTO orders(id,user_id,order_number,status,subtotal,shipping_fee,discount,total,recipient,phone,postal_code,address1,address2,coupon_code) VALUES(?,?,?,'pending_payment',?,?,?,?,?,?,?,?,?,?)").bind(id,user.id,orderNumber,subtotal,shipping,discount,total,recipient,phone,postal,address1,address2,couponCode||null),...orderItems.map((x:any)=>env.DB.prepare("INSERT INTO order_items(id,order_id,product_id,product_name,image_url,size,color,quantity,unit_price) VALUES(?,?,?,?,?,?,?,?,?)").bind(x.id,id,x.product_id,x.product_name,x.image_url,x.size,x.color,x.quantity,x.unit_price))];
   if(coupon)statements.push(env.DB.prepare("INSERT INTO coupon_redemptions(id,coupon_id,order_id,user_id,discount_amount) VALUES(?,?,?,?,?)").bind(uid(),coupon.id,id,user.id,discount));
   await env.DB.batch(statements);
   return json({ok:true,order:{id,order_number:orderNumber,status:"pending_payment",subtotal,shipping_fee:shipping,discount,coupon_code:couponCode||null,total,items:orderItems}},201);
  }catch(err){console.error("STYLEBOSS_ORDER_CREATE_ERROR",err);const message=String(err);if(message.includes("INSUFFICIENT_STOCK"))return json({error:"재고가 부족합니다. 상품 수량을 다시 확인해 주세요."},409);if(message.includes("COUPON_UNAVAILABLE"))return json({error:"쿠폰 사용 조건이 변경되었습니다. 다시 확인해 주세요."},409);return json({error:"주문 저장 중 오류가 발생했습니다."},500);}
 }
 if(p==="/api/orders"&&m==="GET"){
  const user=await userFor(req,env);if(!user)return json({error:"로그인이 필요합니다."},401);
  const rows=await env.DB.prepare("SELECT id,order_number,status,subtotal,shipping_fee,discount,total,recipient,phone,postal_code,address1,address2,created_at,paid_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all<any>();
  const orders=await Promise.all(rows.results.map(async(o:any)=>{const it=await env.DB.prepare("SELECT product_id,product_name,image_url,size,color,quantity,unit_price FROM order_items WHERE order_id=?").bind(o.id).all<any>();return {...o,items:it.results};}));
  return json({orders});
 }


 if(p==="/api/admin/sales"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const from=u.searchParams.get("from")||new Date(Date.now()-29*86400000).toISOString().slice(0,10),to=u.searchParams.get("to")||new Date().toISOString().slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)return json({error:"조회 기간을 확인해 주세요."},400);
  try{
   const range="date(o.created_at) BETWEEN ? AND ?";
   const summary=await env.DB.prepare("SELECT COUNT(*) AS order_count,COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','refunded') THEN o.total ELSE 0 END),0) AS order_sales,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN o.total ELSE 0 END),0) AS confirmed_sales,COALESCE(SUM(CASE WHEN o.status='pending_payment' THEN o.total ELSE 0 END),0) AS pending_sales,COALESCE(SUM(CASE WHEN o.status IN ('cancelled','refunded') THEN o.total ELSE 0 END),0) AS cancelled_sales,COALESCE(SUM(CASE WHEN o.status='refunded' THEN o.total ELSE 0 END),0) AS refunded_sales FROM orders o WHERE "+range).bind(from,to).first<any>();
   const daily=await env.DB.prepare("SELECT date(o.created_at) AS day,COUNT(*) AS orders,COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','refunded') THEN o.total ELSE 0 END),0) AS order_sales,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN o.total ELSE 0 END),0) AS confirmed_sales FROM orders o WHERE "+range+" GROUP BY date(o.created_at) ORDER BY day").bind(from,to).all<any>();
   const products=await env.DB.prepare("SELECT oi.product_id,oi.product_name,SUM(oi.quantity) AS units,SUM(oi.quantity*oi.unit_price) AS sales FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE date(o.created_at) BETWEEN ? AND ? AND o.status NOT IN ('cancelled','refunded') GROUP BY oi.product_id,oi.product_name ORDER BY sales DESC LIMIT 100").bind(from,to).all<any>();
   const categories=await env.DB.prepare("SELECT p.category_id AS category,SUM(oi.quantity) AS units,SUM(oi.quantity*oi.unit_price) AS sales FROM order_items oi JOIN orders o ON o.id=oi.order_id LEFT JOIN products p ON p.id=oi.product_id WHERE date(o.created_at) BETWEEN ? AND ? AND o.status NOT IN ('cancelled','refunded') GROUP BY p.category_id ORDER BY sales DESC").bind(from,to).all<any>();
   const recent=await env.DB.prepare("SELECT o.id,o.order_number,o.status,o.total,o.created_at,u.name AS customer_name,u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id WHERE date(o.created_at) BETWEEN ? AND ? ORDER BY o.created_at DESC LIMIT 100").bind(from,to).all<any>();
   return json({from,to,summary,daily:daily.results,products:products.results,categories:categories.results,recent:recent.results});
  }catch(err){console.error("STYLEBOSS_SALES_ERROR",err);return json({error:"매출 데이터를 불러오지 못했습니다."},500);}
 }
 if(p==="/api/admin/inventory"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const rows=await env.DB.prepare("SELECT p.id,p.name,p.category_id,p.image_url,p.stock,p.price,COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=p.id AND o.status NOT IN ('cancelled','refunded')),0) AS ordered_units FROM products p WHERE p.active=1 ORDER BY p.stock ASC,p.name ASC").all<any>();
  const movements=await env.DB.prepare("SELECT im.id,im.product_id,p.name AS product_name,im.delta,im.reason,im.reference_id,im.created_at,u.name AS created_by_name FROM inventory_movements im JOIN products p ON p.id=im.product_id LEFT JOIN users u ON u.id=im.created_by ORDER BY im.created_at DESC LIMIT 100").all<any>();
  return json({products:rows.results,movements:movements.results});
 }
 if(p.startsWith("/api/admin/inventory/")&&m==="PATCH"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/inventory/".length)),d=await readBody(req),delta=Number(d?.delta),note=String(d?.note||"관리자 재고 조정").slice(0,200);
  if(!Number.isInteger(delta)||delta===0||Math.abs(delta)>100000)return json({error:"재고 변경 수량을 확인해 주세요."},400);
  const product=await env.DB.prepare("SELECT id,stock FROM products WHERE id=? AND active=1").bind(id).first<any>();
  if(!product)return json({error:"상품을 찾을 수 없습니다."},404);
  if(Number(product.stock)+delta<0)return json({error:"재고는 0개 미만이 될 수 없습니다."},400);
  await env.DB.batch([
   env.DB.prepare("UPDATE products SET stock=stock+?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(delta,id),
   env.DB.prepare("INSERT INTO inventory_movements(id,product_id,delta,reason,reference_id,created_by) VALUES(?,?,?,?,'manual',?)").bind(uid(),id,delta,note,actor.id)
  ]);
  return json({ok:true,stock:Number(product.stock)+delta});
 }
 if(p==="/api/admin/crm"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const rows=await env.DB.prepare("SELECT u.id,u.name,u.email,u.created_at,COUNT(o.id) AS order_count,COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','refunded') THEN o.total ELSE 0 END),0) AS order_value,MAX(o.created_at) AS last_order FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.status='active' OR u.status IS NULL GROUP BY u.id ORDER BY order_value DESC,u.created_at DESC LIMIT 500").all<any>();
  const summary=await env.DB.prepare("SELECT COUNT(*) AS active_members,SUM(CASE WHEN date(created_at)>=date('now','-29 days') THEN 1 ELSE 0 END) AS new_members FROM users WHERE status='active' OR status IS NULL").first<any>();
  return json({customers:rows.results,summary});
 }
 if(p==="/api/admin/coupons"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const rows=await env.DB.prepare("SELECT id,code,discount_type,discount_value,min_order,expires_at,active,usage_limit,used_count,created_at FROM coupons ORDER BY created_at DESC").all<any>();
  return json({coupons:rows.results});
 }
 if(p==="/api/admin/coupons"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const d=await readBody(req);if(!d)return json({error:"쿠폰 정보를 확인해 주세요."},400);
  const code=String(d.code||"").trim().toUpperCase().replace(/[^A-Z0-9_-]/g,"").slice(0,40),type=String(d.discount_type||"fixed"),value=Number(d.discount_value),minimum=Math.max(0,Number(d.min_order)||0),limit=d.usage_limit===""||d.usage_limit==null?null:Number(d.usage_limit),expiry=d.expires_at?String(d.expires_at):null;
  if(!code||!["fixed","percent"].includes(type)||!Number.isInteger(value)||value<1||(type==="percent"&&value>100)||!Number.isInteger(minimum)||minimum<0||(limit!==null&&(!Number.isInteger(limit)||limit<1)))return json({error:"쿠폰 코드, 할인 금액, 최소 주문 및 사용 한도를 확인해 주세요."},400);
  try{const id=uid();await env.DB.prepare("INSERT INTO coupons(id,code,discount_type,discount_value,min_order,expires_at,active,usage_limit,used_count) VALUES(?,?,?,?,?,?,1,?,0)").bind(id,code,type,value,minimum,expiry,limit).run();return json({ok:true,id},201);}catch{return json({error:"이미 사용 중인 쿠폰 코드입니다."},409);}
 }
 if(p.startsWith("/api/admin/coupons/")&&m==="PATCH"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/coupons/".length)),d=await readBody(req);
  const active=Number(d?.active)?1:0;const r=await env.DB.prepare("UPDATE coupons SET active=? WHERE id=?").bind(active,id).run();return r.meta.changes?json({ok:true}):json({error:"쿠폰을 찾을 수 없습니다."},404);
 }
 if(p.startsWith("/api/admin/coupons/")&&m==="DELETE"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/coupons/".length));const r=await env.DB.prepare("UPDATE coupons SET active=0 WHERE id=?").bind(id).run();return r.meta.changes?json({ok:true}):json({error:"쿠폰을 찾을 수 없습니다."},404);
 }

 if(p==="/api/admin/product-analysis/imports"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{
   const d=await readBody(req),source=String(d?.source||"").trim().toLowerCase(),category=String(d?.category||"").trim().slice(0,80),dataType=String(d?.data_type||"popular").trim(),collectedAt=String(d?.collected_at||new Date().toISOString()).slice(0,40),fileName=String(d?.file_name||"").slice(0,200),rows=Array.isArray(d?.rows)?d.rows:[];
   if(!["naver","musinsa","coupang","other"].includes(source))return json({error:"데이터 출처를 선택해 주세요."},400);
   if(!rows.length||rows.length>500)return json({error:"CSV 상품은 1~500개까지 업로드할 수 있습니다."},400);
   if(!["popular","search","price"].includes(dataType))return json({error:"데이터 유형을 확인해 주세요."},400);
   const uploadId=uid(),normalizedDate=/^\d{4}-\d{2}-\d{2}/.test(collectedAt)?collectedAt.slice(0,10):new Date().toISOString().slice(0,10);
   await env.DB.prepare("INSERT INTO market_uploads(id,source,category,data_type,collected_at,file_name,row_count) VALUES(?,?,?,?,?,?,?)").bind(uploadId,source,category,dataType,normalizedDate,fileName,rows.length).run();
   let imported=0,skipped=0;
   for(const row of rows){
    const name=String(row?.product_name||"").trim().slice(0,300),url=String(row?.product_url||"").trim().slice(0,1500),image=String(row?.image_url||"").trim().slice(0,1500),price=Math.round(Number(row?.price)||0),rank=Number.isFinite(Number(row?.rank))&&Number(row?.rank)>0?Math.floor(Number(row.rank)):null;
    if(!name||!url||!/^https:\/\//i.test(url)||!Number.isSafeInteger(price)||price<0){skipped++;continue;}
    const externalKey=String(row?.external_key||url).trim().slice(0,500),productId=uid(),brand=String(row?.brand||"").trim().slice(0,160),rowCategory=String(row?.category||category).trim().slice(0,80);
    await env.DB.prepare("INSERT INTO market_external_products(id,source,external_key,product_name,brand,category,product_url,image_url) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(source,external_key) DO UPDATE SET product_name=excluded.product_name,brand=CASE WHEN excluded.brand<>'' THEN excluded.brand ELSE market_external_products.brand END,category=CASE WHEN excluded.category<>'' THEN excluded.category ELSE market_external_products.category END,product_url=excluded.product_url,image_url=CASE WHEN excluded.image_url<>'' THEN excluded.image_url ELSE market_external_products.image_url END,updated_at=CURRENT_TIMESTAMP").bind(productId,source,externalKey,name,brand,rowCategory,url,image).run();
    const saved=await env.DB.prepare("SELECT id FROM market_external_products WHERE source=? AND external_key=?").bind(source,externalKey).first<any>();
    await env.DB.prepare("INSERT INTO market_product_snapshots(id,upload_id,product_id,collected_at,rank,price,original_price,review_count,rating,data_type,raw_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(uid(),uploadId,saved.id,normalizedDate,rank,price,Number.isFinite(Number(row?.original_price))&&Number(row.original_price)>0?Math.round(Number(row.original_price)):null,Number.isFinite(Number(row?.review_count))?Math.max(0,Math.floor(Number(row.review_count))):null,Number.isFinite(Number(row?.rating))?Math.max(0,Math.min(5,Number(row.rating))):null,dataType,JSON.stringify(row).slice(0,8000)).run();
    imported++;
   }
   await env.DB.prepare("UPDATE market_uploads SET row_count=? WHERE id=?").bind(imported,uploadId).run();
   return json({ok:true,upload_id:uploadId,imported,skipped,source,category,collected_at:normalizedDate},201);
  }catch(err){console.error("STYLEBOSS_MARKET_IMPORT_ERROR",err);return json({error:"CSV 데이터를 저장하지 못했습니다. 0006_external_market_data.sql 적용 여부를 확인해 주세요."},500);}
 }
 if(p==="/api/admin/product-analysis/external"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{
   const uploads=await env.DB.prepare("SELECT * FROM market_uploads ORDER BY created_at DESC LIMIT 50").all<any>();
   const products=await env.DB.prepare("SELECT p.id,p.source,p.external_key,p.product_name,p.brand,p.category,p.product_url,p.image_url,s.rank,s.price,s.original_price,s.review_count,s.rating,s.collected_at,s.data_type FROM market_external_products p JOIN market_product_snapshots s ON s.id=(SELECT ss.id FROM market_product_snapshots ss WHERE ss.product_id=p.id ORDER BY ss.collected_at DESC,ss.created_at DESC LIMIT 1) ORDER BY s.rank IS NULL,s.rank ASC LIMIT 500").all<any>();
   const summary=await env.DB.prepare("SELECT COUNT(*) AS products,COUNT(DISTINCT source) AS sources,(SELECT COUNT(*) FROM market_uploads) AS uploads,(SELECT MAX(collected_at) FROM market_uploads) AS latest_date,(SELECT MAX(collected_at) FROM market_uploads WHERE source='naver' AND data_type='popular') AS naver_latest_date,(SELECT row_count FROM market_uploads WHERE source='naver' AND data_type='popular' ORDER BY collected_at DESC,created_at DESC,id DESC LIMIT 1) AS naver_latest_count FROM market_external_products").first<any>();
   const changes=await env.DB.prepare("SELECT p.id,p.source,p.product_name,p.category,p.product_url,MIN(s.price) AS min_price,MAX(s.price) AS max_price,MIN(s.rank) AS best_rank,MAX(s.rank) AS worst_rank,COUNT(*) AS observations FROM market_external_products p JOIN market_product_snapshots s ON s.product_id=p.id GROUP BY p.id HAVING COUNT(*)>1 ORDER BY observations DESC LIMIT 100").all<any>();
   return json({summary,uploads:uploads.results,products:products.results,changes:changes.results});
  }catch(err){console.error("STYLEBOSS_MARKET_EXTERNAL_READ_ERROR",err);return json({error:"외부 시장 데이터를 불러오지 못했습니다. 0006_external_market_data.sql 적용 여부를 확인해 주세요."},500);}
 }
 if(p==="/api/admin/product-analysis"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{
   const products=await env.DB.prepare("SELECT p.id,p.name,p.category_id,p.price,p.compare_at_price,p.stock,p.color,p.image_url,p.created_at,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity ELSE 0 END),0) AS units_sold,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity*oi.unit_price ELSE 0 END),0) AS sales FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id LEFT JOIN orders o ON o.id=oi.order_id WHERE p.active=1 GROUP BY p.id ORDER BY units_sold DESC,sales DESC,p.created_at DESC LIMIT 100").all<any>();
   const categories=await env.DB.prepare("SELECT COALESCE(p.category_id,'미분류') AS category,COUNT(DISTINCT p.id) AS product_count,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity ELSE 0 END),0) AS units_sold,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity*oi.unit_price ELSE 0 END),0) AS sales,ROUND(AVG(p.price)) AS average_price FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id LEFT JOIN orders o ON o.id=oi.order_id WHERE p.active=1 GROUP BY p.category_id ORDER BY sales DESC").all<any>();
   const summary=await env.DB.prepare("SELECT COUNT(*) AS active_products,COALESCE(AVG(price),0) AS average_price,COALESCE(MIN(price),0) AS min_price,COALESCE(MAX(price),0) AS max_price,COALESCE(SUM(stock),0) AS stock_units FROM products WHERE active=1").first<any>();
   const sales30=await env.DB.prepare("SELECT COALESCE(SUM(oi.quantity),0) AS units,COALESCE(SUM(oi.quantity*oi.unit_price),0) AS revenue,COUNT(DISTINCT o.id) AS orders FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status IN ('paid','preparing','shipped','delivered') AND o.created_at>=datetime('now','-30 days')").first<any>();
   const competitors=await env.DB.prepare("SELECT * FROM market_competitor_observations ORDER BY observed_at DESC LIMIT 100").all<any>();
   const reports=await env.DB.prepare("SELECT id,title,category,keyword,season,target_customer,created_at,report_json FROM product_analysis_reports ORDER BY created_at DESC LIMIT 20").all<any>();
   return json({summary, sales30, products:products.results, categories:categories.results, competitors:competitors.results, reports:reports.results.map((x:any)=>{let report:any={};try{report=JSON.parse(x.report_json||'{}')}catch{}return {...x,report};})});
  }catch(err){console.error("STYLEBOSS_PRODUCT_ANALYSIS_READ_ERROR",err);return json({error:"상품분석 데이터를 불러오지 못했습니다. 0005_product_analysis.sql 적용 여부를 확인해 주세요."},500);}
 }
 if(p==="/api/admin/product-analysis/competitors"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const d=await readBody(req),category=String(d?.category||"").trim().slice(0,80),productName=String(d?.product_name||"").trim().slice(0,160),price=Number(d?.price);
  if(!category||!productName||!Number.isSafeInteger(price)||price<0)return json({error:"카테고리, 경쟁상품명, 판매가격을 정확히 입력해 주세요."},400);
  const id=uid();await env.DB.prepare("INSERT INTO market_competitor_observations(id,category,product_name,brand,seller,price,original_price,rating,review_count,product_url,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(id,category,productName,String(d?.brand||"").slice(0,120),String(d?.seller||"").slice(0,120),price,d?.original_price==null?null:Math.max(0,Number(d.original_price)||0),d?.rating==null?null:Math.max(0,Math.min(5,Number(d.rating)||0)),Math.max(0,Math.floor(Number(d?.review_count)||0)),/^https:\/\//i.test(String(d?.product_url||""))?String(d.product_url).slice(0,1000):"",String(d?.notes||"").slice(0,2000)).run();
  return json({ok:true,id},201);
 }
 if(p.startsWith("/api/admin/product-analysis/competitors/")&&m==="DELETE"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/product-analysis/competitors/".length));const r=await env.DB.prepare("DELETE FROM market_competitor_observations WHERE id=?").bind(id).run();return r.meta.changes?json({ok:true}):json({error:"경쟁상품 기록을 찾을 수 없습니다."},404);
 }
 if(p==="/api/admin/product-analysis/generate"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{
   const d=await readBody(req),category=String(d?.category||"전체").slice(0,80),keyword=String(d?.keyword||"").slice(0,120),season=String(d?.season||"현재 시즌").slice(0,80),target=String(d?.target_customer||"").slice(0,100);
   const [products,competitors,categories,sales,naverProducts,naverUploads]=await Promise.all([
    env.DB.prepare("SELECT p.id,p.name,p.category_id,p.price,p.compare_at_price,p.stock,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity ELSE 0 END),0) AS units_sold,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity*oi.unit_price ELSE 0 END),0) AS sales FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id LEFT JOIN orders o ON o.id=oi.order_id WHERE p.active=1 AND (?='전체' OR p.category_id=?) GROUP BY p.id ORDER BY units_sold DESC LIMIT 60").bind(category,category).all<any>(),
    env.DB.prepare("SELECT category,product_name,brand,seller,price,original_price,rating,review_count,product_url,notes,observed_at FROM market_competitor_observations WHERE category=? OR ?='전체' ORDER BY observed_at DESC LIMIT 80").bind(category==="cat-women"?"여성의류":category==="cat-men"?"남성의류":category==="cat-acc"?"액세서리":category,category).all<any>(),
    env.DB.prepare("SELECT COALESCE(p.category_id,'미분류') AS category,COUNT(DISTINCT p.id) AS product_count,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity ELSE 0 END),0) AS units_sold,COALESCE(SUM(CASE WHEN o.status IN ('paid','preparing','shipped','delivered') THEN oi.quantity*oi.unit_price ELSE 0 END),0) AS sales,ROUND(AVG(p.price)) AS average_price FROM products p LEFT JOIN order_items oi ON oi.product_id=p.id LEFT JOIN orders o ON o.id=oi.order_id WHERE p.active=1 GROUP BY p.category_id").all<any>(),
    env.DB.prepare("SELECT COALESCE(SUM(oi.quantity),0) AS units,COALESCE(SUM(oi.quantity*oi.unit_price),0) AS revenue,COUNT(DISTINCT o.id) AS orders FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status IN ('paid','preparing','shipped','delivered') AND o.created_at>=datetime('now','-30 days')").first<any>(),
    env.DB.prepare("SELECT p.id,p.product_name,p.brand,p.category,p.product_url,p.image_url,s.rank,s.price,s.original_price,s.review_count,s.rating,s.collected_at FROM market_product_snapshots s JOIN market_external_products p ON p.id=s.product_id WHERE s.upload_id=(SELECT id FROM market_uploads WHERE source='naver' AND data_type='popular' AND row_count>0 ORDER BY collected_at DESC,created_at DESC,id DESC LIMIT 1) ORDER BY s.rank IS NULL,s.rank ASC LIMIT 100").all<any>(),
    env.DB.prepare("SELECT COUNT(*) AS uploads,MAX(collected_at) AS latest_date,(SELECT row_count FROM market_uploads WHERE source='naver' AND data_type='popular' ORDER BY collected_at DESC,created_at DESC,id DESC LIMIT 1) AS latest_count FROM market_uploads WHERE source='naver' AND data_type='popular'").first<any>()
   ]);
   const naverRows=naverProducts.results||[];
   const naverPrices=naverRows.map((x:any)=>Number(x.price||0)).filter((x:number)=>x>0).sort((a:number,b:number)=>a-b);
   const medianPrice=naverPrices.length?(naverPrices.length%2?naverPrices[(naverPrices.length-1)/2]:Math.round((naverPrices[naverPrices.length/2-1]+naverPrices[naverPrices.length/2])/2)):0;
   const naverMarketSummary={source:"네이버 CSV 업로드 관측자료",product_count:naverRows.length,upload_count:Number(naverUploads?.uploads||0),latest_collected_at:naverUploads?.latest_date||null,latest_upload_count:Number(naverUploads?.latest_count||0),price_min:naverPrices[0]||0,price_max:naverPrices[naverPrices.length-1]||0,price_average:naverPrices.length?Math.round(naverPrices.reduce((a:number,b:number)=>a+b,0)/naverPrices.length):0,price_median:medianPrice,ranked_products:naverRows.map((x:any)=>({rank:x.rank,name:x.product_name,brand:x.brand||"",price:Number(x.price||0),category:x.category||"",review_count:x.review_count??null,rating:x.rating??null,observed_at:x.collected_at,url:x.product_url}))};
   const snapshot={as_of:new Date().toISOString(),category,keyword,season,target_customer:target,naver_market_summary:naverMarketSummary,naver_market_products:naverRows,store_products:products.results,category_performance:categories.results,competitor_observations:competitors.results,store_sales_last_30_days:sales};
   const prompt="당신은 한국 패션 리테일 전문 MD·시장분석가다. 이번 보고서의 핵심 근거는 NAVER CSV로 업로드된 외부 인기상품 관측자료다. 네이버 데이터가 존재하면 반드시 그 상품명·순위·가격과 가격 통계를 구체적으로 인용하여 분석한다. 100개 목록은 네이버에서 수집된 해당 시점의 표본이며 전체 시장이나 실제 판매량을 대표한다고 주장하지 않는다. 순위는 업로드 CSV의 관측 순위이지 판매량 순위라고 단정하지 않는다. 입력에 없는 판매량, 검색량, 시장 규모, 브랜드 사실, 색상·소재 속성을 지어내지 않는다. 상품명에 실제로 포함된 단어를 키워드 신호로 분석하고, 상품명에 없는 소재·색상은 확인 불가 또는 가설로 표시한다. 가격 통계는 제공된 수치만 사용한다. 내부 STYLEBOSS 판매 데이터와 네이버 관측자료는 엄격히 분리한다. 무신사 자료가 없으므로 무신사 비교를 하지 않는다. JSON만 반환한다. 형식: {\"title\":string,\"executive_summary\":string,\"market_read\":string,\"trend_signals\":[{\"name\":string,\"signal\":string,\"evidence_type\":\"네이버관측자료|내부판매데이터|분석가가설\",\"confidence\":\"높음|보통|낮음\"}],\"popular_products\":[{\"rank\":number,\"name\":string,\"price\":number,\"reason\":string}],\"pricing_strategy\":[{\"segment\":string,\"suggested_range\":string,\"basis\":string}],\"product_opportunities\":[{\"idea\":string,\"target\":string,\"design_direction\":string,\"price_positioning\":string,\"priority\":\"높음|보통|낮음\"}],\"action_plan\":[string],\"risks\":[string],\"data_limitations\":[string]}. 인기상품은 네이버 관측 순위 상위 상품에서만 선택하고 rank·name·price를 정확히 복사한다. 보고서는 한국어로 전문적이고 구체적으로 작성한다. 조사 조건: "+JSON.stringify({category,keyword,season,target_customer:target})+". 근거 데이터: "+JSON.stringify(snapshot);
   if(naverRows.length===0)throw new Error('최근 네이버 인기상품 CSV가 없습니다. 네이버 100개 데이터를 먼저 업로드해 주세요.');
   if(naverRows.length===0)throw new Error('최근 네이버 인기상품 CSV가 없습니다. 네이버 100개 데이터를 먼저 업로드해 주세요.');
   const report=await geminiJson(env,prompt),id=uid(),title=String(report.title||((keyword||category)+" 상품 시장·트렌드 분석")).slice(0,180);
   const normalized={executive_summary:String(report.executive_summary||""),market_read:String(report.market_read||""),trend_signals:Array.isArray(report.trend_signals)?report.trend_signals.slice(0,12):[],popular_products:(Array.isArray(report.popular_products)?report.popular_products:[]).slice(0,20).map((x:any)=>{const source=naverRows.find((n:any)=>Number(n.rank)===Number(x.rank)&&n.product_name===x.name)||naverRows.find((n:any)=>n.product_name===x.name);return source?{rank:source.rank,name:source.product_name,price:source.price,reason:String(x.reason||"네이버 CSV 관측 상품 기반 분석").slice(0,500)}:null;}).filter(Boolean).length?(Array.isArray(report.popular_products)?report.popular_products:[]).slice(0,20).map((x:any)=>{const source=naverRows.find((n:any)=>Number(n.rank)===Number(x.rank)&&n.product_name===x.name)||naverRows.find((n:any)=>n.product_name===x.name);return source?{rank:source.rank,name:source.product_name,price:source.price,reason:String(x.reason||"네이버 CSV 관측 상품 기반 분석").slice(0,500)}:null;}).filter(Boolean):naverRows.slice(0,20).map((x:any)=>({rank:x.rank,name:x.product_name,price:x.price,reason:"네이버 CSV 관측 상품"})),pricing_strategy:Array.isArray(report.pricing_strategy)?report.pricing_strategy.slice(0,10):[],product_opportunities:Array.isArray(report.product_opportunities)?report.product_opportunities.slice(0,12):[],action_plan:Array.isArray(report.action_plan)?report.action_plan.slice(0,12):[],risks:Array.isArray(report.risks)?report.risks.slice(0,12):[],data_limitations:Array.isArray(report.data_limitations)?report.data_limitations.slice(0,12):[],generated_at:new Date().toISOString(),source_summary:{naver_products:naverRows.length,naver_uploads:Number(naverUploads?.uploads||0),naver_latest_date:naverUploads?.latest_date||null,naver_price_min:naverMarketSummary.price_min,naver_price_max:naverMarketSummary.price_max,naver_price_average:naverMarketSummary.price_average,naver_price_median:naverMarketSummary.price_median,internal_products:products.results.length,competitor_observations:competitors.results.length,internal_sales_orders:Number(sales?.orders||0),competitor_data_is_manual:true}};
   await env.DB.prepare("INSERT INTO product_analysis_reports(id,title,category,keyword,season,target_customer,report_json,data_snapshot_json) VALUES(?,?,?,?,?,?,?,?)").bind(id,title,category,keyword,season,target,JSON.stringify(normalized),JSON.stringify(snapshot)).run();
   return json({ok:true,report:{id,title,category,keyword,season,target_customer:target,report:normalized,created_at:new Date().toISOString()}});
  }catch(err){console.error("STYLEBOSS_PRODUCT_ANALYSIS_GENERATE_ERROR",err);return json({error:err instanceof Error?err.message:"상품분석 리포트 생성에 실패했습니다."},502);}
 }
 if(p.startsWith("/api/admin/product-analysis/reports/")&&m==="DELETE"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/product-analysis/reports/".length));const r=await env.DB.prepare("DELETE FROM product_analysis_reports WHERE id=?").bind(id).run();return r.meta.changes?json({ok:true}):json({error:"분석 리포트를 찾을 수 없습니다."},404);
 }

 if(p==="/api/admin/analytics"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},401);
  try{
   const summary=await env.DB.prepare("SELECT COUNT(*) AS total_orders,COALESCE(SUM(CASE WHEN status IN ('paid','preparing','shipped','delivered') THEN total ELSE 0 END),0) AS confirmed_revenue,SUM(CASE WHEN status='pending_payment' THEN 1 ELSE 0 END) AS pending_orders,SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered_orders FROM orders").first<any>();
   const member=await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<any>();
   const product=await env.DB.prepare("SELECT COUNT(*) AS count FROM products WHERE active=1").first<any>();
   const stock=await env.DB.prepare("SELECT COALESCE(SUM(stock),0) AS total_stock_units,SUM(CASE WHEN stock<=5 THEN 1 ELSE 0 END) AS low_stock_count,SUM(CASE WHEN stock=0 THEN 1 ELSE 0 END) AS out_of_stock_count FROM products WHERE active=1").first<any>();
   const daily=await env.DB.prepare("SELECT date(created_at) AS day,COUNT(*) AS orders,COALESCE(SUM(CASE WHEN status IN ('paid','preparing','shipped','delivered') THEN total ELSE 0 END),0) AS revenue FROM orders WHERE created_at>=datetime('now','-6 days') GROUP BY date(created_at) ORDER BY day").all<any>();
   const best=await env.DB.prepare("SELECT product_id,product_name,SUM(quantity) AS units,SUM(quantity*unit_price) AS sales FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status IN ('paid','preparing','shipped','delivered') GROUP BY product_id,product_name ORDER BY units DESC LIMIT 5").all<any>();
   const low=await env.DB.prepare("SELECT id,name,stock,image_url FROM products WHERE active=1 AND stock<=5 ORDER BY stock ASC,created_at DESC LIMIT 10").all<any>();
   const inventory=await env.DB.prepare("SELECT id,name,stock,image_url,price FROM products WHERE active=1 ORDER BY stock ASC,created_at DESC LIMIT 20").all<any>();
   return json({summary:{...summary,member_count:member?.count||0,active_products:product?.count||0,total_stock_units:stock?.total_stock_units||0,low_stock_count:stock?.low_stock_count||0,out_of_stock_count:stock?.out_of_stock_count||0},daily:daily.results,best_sellers:best.results,low_stock:low.results,inventory:inventory.results});
  }catch(err){console.error("STYLEBOSS_ANALYTICS_ERROR",err);return json({error:"운영 통계를 불러오지 못했습니다."},500);}
 }
 if(p==="/api/admin/campaigns"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const rows=await env.DB.prepare("SELECT * FROM campaigns WHERE status<>'archived' ORDER BY is_featured DESC,sort_order ASC,created_at DESC").all<any>();
  return json({campaigns:rows.results.map((c:any)=>{let product_ids:string[]=[];try{product_ids=JSON.parse(c.product_ids_json||"[]")}catch{}return {...c,product_ids};})});
 }
 if(p==="/api/admin/campaigns"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const d=await readBody(req);if(!d)return json({error:"기획전 내용을 확인해 주세요."},400);
  const title=String(d.campaign_title||"").trim(),status=String(d.status||"draft"),ids=Array.isArray(d.product_ids)?d.product_ids.map(String).slice(0,8):[];
  if(!title||title.length>180||!["draft","published"].includes(status))return json({error:"기획전 제목 또는 공개 상태를 확인해 주세요."},400);
  const exists=ids.length?await env.DB.prepare("SELECT id FROM products WHERE active=1 AND id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).all<any>():{results:[]};const validIds=ids.filter(x=>exists.results.some((p:any)=>p.id===x));
  const id=uid();await env.DB.prepare("INSERT INTO campaigns(id,campaign_title,subtitle,editorial_intro,banner_headline,banner_copy,image_url,link_url,sns_caption,seo_title,seo_description,product_ids_json,status,is_featured,sort_order,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,title,String(d.subtitle||""),String(d.editorial_intro||""),String(d.banner_headline||""),String(d.banner_copy||""),String(d.image_url||""),String(d.link_url||"#shop"),String(d.sns_caption||""),String(d.seo_title||title),String(d.seo_description||""),JSON.stringify(validIds),status,Number(d.is_featured)?1:0,Math.max(0,Number(d.sort_order)||0),status==="published"?new Date().toISOString():null).run();
  return json({ok:true,id,status},201);
 }
 if(p.startsWith("/api/admin/campaigns/")&&m==="PUT"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/campaigns/".length)),d=await readBody(req);if(!d)return json({error:"기획전 내용을 확인해 주세요."},400);
  const current=await env.DB.prepare("SELECT id,status FROM campaigns WHERE id=? AND status<>'archived'").bind(id).first<any>();if(!current)return json({error:"기획전을 찾을 수 없습니다."},404);
  const title=String(d.campaign_title||"").trim(),status=String(d.status||current.status),ids=Array.isArray(d.product_ids)?d.product_ids.map(String).slice(0,8):[];
  if(!title||title.length>180||!["draft","published"].includes(status))return json({error:"기획전 제목 또는 공개 상태를 확인해 주세요."},400);
  const exists=ids.length?await env.DB.prepare("SELECT id FROM products WHERE active=1 AND id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).all<any>():{results:[]};const validIds=ids.filter(x=>exists.results.some((p:any)=>p.id===x));
  await env.DB.prepare("UPDATE campaigns SET campaign_title=?,subtitle=?,editorial_intro=?,banner_headline=?,banner_copy=?,image_url=?,link_url=?,sns_caption=?,seo_title=?,seo_description=?,product_ids_json=?,status=?,is_featured=?,sort_order=?,published_at=CASE WHEN ?='published' THEN COALESCE(published_at,?) ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(title,String(d.subtitle||""),String(d.editorial_intro||""),String(d.banner_headline||""),String(d.banner_copy||""),String(d.image_url||""),String(d.link_url||"#shop"),String(d.sns_caption||""),String(d.seo_title||title),String(d.seo_description||""),JSON.stringify(validIds),status,Number(d.is_featured)?1:0,Math.max(0,Number(d.sort_order)||0),status,new Date().toISOString(),id).run();
  return json({ok:true,id,status});
 }
 if(p.startsWith("/api/admin/campaigns/")&&m==="DELETE"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/campaigns/".length));const r=await env.DB.prepare("UPDATE campaigns SET status='archived',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();return r.meta.changes?json({ok:true}):json({error:"기획전을 찾을 수 없습니다."},404);
 }
  if(p==="/api/admin/ai/campaign"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const d=await readBody(req),theme=String(d?.theme||"").trim(),season=String(d?.season||"").trim(),category=String(d?.category||"ALL");if(!theme||theme.length>160)return json({error:"기획전 주제를 160자 이내로 입력해 주세요."},400);
   const rows=category!=="ALL"?await env.DB.prepare("SELECT id,name,category_id,price,color,description FROM products WHERE active=1 AND category_id=? ORDER BY featured DESC,created_at DESC LIMIT 60").bind(category).all<any>():await env.DB.prepare("SELECT id,name,category_id,price,color,description FROM products WHERE active=1 ORDER BY featured DESC,created_at DESC LIMIT 60").all<any>();
   const result=await geminiJson(env,"너는 프리미엄 패션 브랜드의 콘텐츠 디렉터다. 아래 실제 상품 정보와 요청을 바탕으로 기획전 콘텐츠를 한국어 JSON으로 작성한다. 허위 소재/기능/할인/재고를 만들지 않는다. 형식 {campaign_title,subtitle,editorial_intro,banner_headline,banner_copy,sns_caption,seo_title,seo_description,product_ids:[실제 상품 id 최대 8개]}. 요청: "+JSON.stringify({theme,season,category})+" 실제 상품: "+JSON.stringify(rows.results));
   const ids=Array.isArray(result.product_ids)?result.product_ids.filter((id:string)=>rows.results.some((p:any)=>p.id===id)).slice(0,8):[];
   return json({campaign:{...result,product_ids:ids,products:rows.results.filter((p:any)=>ids.includes(p.id))}});
  }catch(err){console.error("STYLEBOSS_CAMPAIGN_AI_ERROR",err);return json({error:err instanceof Error?err.message:"기획전 콘텐츠 생성에 실패했습니다."},502);}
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
  const allowed=["pending_payment","paid","preparing","shipped","delivered","cancelled","refunded"],status=String(d.status||"");
  if(!allowed.includes(status))return json({error:"허용되지 않은 주문 상태입니다."},400);
  try{const r=await env.DB.prepare("UPDATE orders SET status=? WHERE id=?").bind(status,id).run();return r.meta.changes?json({ok:true}):json({error:"주문을 찾을 수 없습니다."},404);}catch(err){const message=String(err);if(message.includes("INSUFFICIENT_STOCK"))return json({error:"취소된 주문을 다시 진행할 재고가 부족합니다."},409);return json({error:"주문 상태를 변경하지 못했습니다."},500);}
 }

 if(p==="/api/admin/users"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  let rows:any,totals:any;try{rows=await env.DB.prepare("SELECT id,email,name,role,status,created_at,updated_at FROM users WHERE status<>'deleted' ORDER BY created_at DESC LIMIT 1000").all<any>();totals=await env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN role='admin' THEN 1 ELSE 0 END) AS admins,SUM(CASE WHEN status='suspended' THEN 1 ELSE 0 END) AS suspended FROM users WHERE status<>'deleted'").first<any>();}catch{rows=await env.DB.prepare("SELECT id,email,name,role,'active' AS status,created_at,updated_at FROM users ORDER BY created_at DESC LIMIT 1000").all<any>();totals={total:rows.results.length,admins:rows.results.filter((x:any)=>x.role==='admin').length,suspended:0};}
  return json({users:rows.results,summary:{total:totals?.total||0,admins:totals?.admins||0,suspended:totals?.suspended||0}});
 }
 if(p.startsWith("/api/admin/users/")&&m==="PATCH"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/users/".length)),d=await readBody(req);if(!d)return json({error:"올바른 요청입니다."},400);
  const current=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=?").bind(id).first<any>();
  if(!current)return json({error:"회원을 찾을 수 없습니다."},404);
  const name=d.name===undefined?null:String(d.name).trim(),email=d.email===undefined?null:String(d.email).trim().toLowerCase(),role=d.role===undefined?current.role:String(d.role),status=d.status===undefined?current.status:String(d.status);
  if(name!==null&&(!name||name.length>60))return json({error:"이름은 1~60자로 입력해 주세요."},400);
  if(email!==null&&!/^\S+@\S+\.\S+$/.test(email))return json({error:"이메일 형식을 확인해 주세요."},400);
  if(!["customer","admin"].includes(role))return json({error:"올바르지 않은 권한입니다."},400);
  if(!["active","suspended"].includes(status))return json({error:"올바르지 않은 회원 상태입니다."},400);
  if(id===actor.id&&(role!=="admin"||status!=="active"))return json({error:"현재 로그인한 본인의 관리자 권한과 계정 상태는 변경할 수 없습니다."},400);
  if(current.role==="admin"&&role!=="admin"){
   const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin' AND status='active'").first<any>();
   if(Number(count?.count||0)<=1)return json({error:"마지막 활성 관리자 권한은 해제할 수 없습니다."},400);
  }
  try{
   const result=await env.DB.prepare("UPDATE users SET name=COALESCE(?,name),email=COALESCE(?,email),role=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(name,email,role,status,id).run();
   return result.meta.changes?json({ok:true}):json({error:"변경된 내용이 없습니다."},404);
  }catch(err){return json({error:"이메일이 이미 사용 중이거나 회원 정보를 저장하지 못했습니다."},409);}
 }
 if(p.startsWith("/api/admin/users/")&&m==="DELETE"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=decodeURIComponent(p.slice("/api/admin/users/".length));
  if(id===actor.id)return json({error:"현재 로그인한 관리자 계정은 삭제할 수 없습니다."},400);
  const target=await env.DB.prepare("SELECT id,role FROM users WHERE id=? AND status<>'deleted'").bind(id).first<any>();
  if(!target)return json({error:"회원을 찾을 수 없습니다."},404);
  if(target.role==="admin"){
   const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin' AND status='active'").first<any>();
   if(Number(count?.count||0)<=1)return json({error:"마지막 활성 관리자 계정은 삭제할 수 없습니다."},400);
  }
  await env.DB.batch([
   env.DB.prepare("UPDATE users SET status='deleted',email='deleted+'||id||'@invalid.styleboss',name='탈퇴 회원',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id),
   env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id)
  ]);
  return json({ok:true});
 }
 if(p==="/api/admin/ai/products/generate"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const d=await readBody(req);if(!d)return json({error:"요청 내용을 확인해 주세요."},400);
   const prompt="너는 전문 패션몰 MD다. 조건에 맞는 신상품 1개를 한국어로 기획해 JSON 객체만 반환한다. 필드 name,category_id(cat-new|cat-women|cat-men|cat-acc),price(정수 원),compare_at_price(정수 또는 null),badge,color,sizes(문자열 배열),stock(정수),description(500자 이내),marketing_copy(100자 이내). 실제 이미지 URL은 만들지 않는다. 조건: "+JSON.stringify(d);
   const product=cleanAiProduct(await geminiJson(env,prompt));if(!product.name||!product.price)throw new Error("AI 상품명 또는 가격이 올바르지 않습니다.");const saved=productInsert(env,product);await saved.statement.run();return json({ok:true,created:1,product:{...product,id:saved.id}},201);
  }catch(err){console.error("STYLEBOSS_AI_PRODUCT_GENERATE_ERROR",err);return json({error:err instanceof Error?err.message:"AI 상품 생성 실패"},502);}
 }
 if(p==="/api/admin/ai/products/bulk"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const d=await readBody(req);if(!d)return json({error:"요청 내용을 확인해 주세요."},400);
   const prompt="너는 전문 패션몰 MD다. 서로 다른 신상품 정확히 10개를 기획해 JSON {products:[...]}만 반환한다. 각 상품 필드 name,category_id(cat-new|cat-women|cat-men|cat-acc),price(정수 원),compare_at_price(정수 또는 null),badge,color,sizes(배열),stock(정수),description(500자 이내),marketing_copy(100자 이내). 조건: "+JSON.stringify(d);
   const raw=await geminiJson(env,prompt),list=Array.isArray(raw)?raw:raw.products;if(!Array.isArray(list)||list.length!==10)throw new Error("AI가 정확히 10개 상품을 만들지 못했습니다. 다시 시도해 주세요.");const products=list.map(cleanAiProduct);if(products.some((x:any)=>!x.name||!x.price))throw new Error("상품명 또는 가격이 누락된 상품이 있습니다.");const inserts=products.map((x:any)=>productInsert(env,x));await env.DB.batch(inserts.map((x:any)=>x.statement));return json({ok:true,created:inserts.length,products:products.map((x:any,i:number)=>({...x,id:inserts[i].id}))},201);
  }catch(err){console.error("STYLEBOSS_AI_BULK_ERROR",err);return json({error:err instanceof Error?err.message:"AI 대량 생성 실패"},502);}
 }
 if(p==="/api/admin/ai/products/rewrite"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const d=await readBody(req),pdt=await env.DB.prepare("SELECT id,name,category_id,price,color,sizes_json,description FROM products WHERE id=?").bind(String(d?.id||"")).first<any>();if(!pdt)return json({error:"상품을 찾을 수 없습니다."},404);
   const raw=await geminiJson(env,"상품 정보에 근거해 허위 사실 없이 한국어 상세 설명 300~600자와 마케팅 문구 1~2문장을 작성한다. JSON {description,marketing_copy}: "+JSON.stringify(pdt));
   const description=String(raw.description||"").slice(0,4000),marketing=String(raw.marketing_copy||"").slice(0,1000);await env.DB.prepare("UPDATE products SET description=?,marketing_copy=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(description,marketing,pdt.id).run();return json({ok:true,description,marketing_copy:marketing});
  }catch(err){console.error("STYLEBOSS_AI_REWRITE_ERROR",err);return json({error:err instanceof Error?err.message:"상품 설명 재작성 실패"},502);}
 }
 if(p==="/api/admin/ai/products/marketing"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const d=await readBody(req),pdt=await env.DB.prepare("SELECT id,name,description,price,color FROM products WHERE id=?").bind(String(d?.id||"")).first<any>();if(!pdt)return json({error:"상품을 찾을 수 없습니다."},404);
   const marketing=await geminiJson(env,"상품 정보를 바탕으로 광고 제목 3개, SNS 홍보 문구 2개, 핵심 판매 포인트 3개를 한국어 JSON {headline_options:[],social_copies:[],selling_points:[]}로 작성한다. 과장 광고 금지: "+JSON.stringify(pdt));const saved=[...(marketing.headline_options||[]),...(marketing.social_copies||[]),...(marketing.selling_points||[])].map((x:any)=>String(x)).join("\\n");await env.DB.prepare("UPDATE products SET marketing_copy=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(saved.slice(0,1000),pdt.id).run();return json({marketing,saved_copy:saved.slice(0,1000)});
  }catch(err){console.error("STYLEBOSS_AI_MARKETING_ERROR",err);return json({error:err instanceof Error?err.message:"마케팅 문구 생성 실패"},502);}
 }
 if(p==="/api/admin/ai/products/recommend"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const rows=await env.DB.prepare("SELECT id,name,description,price,featured FROM products WHERE active=1 ORDER BY created_at DESC LIMIT 100").all<any>();if(!rows.results.length)return json({error:"추천할 상품이 없습니다."},400);
   const raw=await geminiJson(env,"상품 목록에서 메인 추천 상품 최대 8개를 골라 JSON {recommended_ids:[id 문자열 배열],reason:string}로 반환한다. 상품 매력도와 가격대 다양성을 고려한다: "+JSON.stringify(rows.results));
   const ids=Array.isArray(raw.recommended_ids)?raw.recommended_ids.filter((id:string)=>rows.results.some((x:any)=>x.id===id)).slice(0,8):[];if(!ids.length)throw new Error("AI 추천 결과가 비어 있습니다.");
   await env.DB.prepare("UPDATE products SET featured=0 WHERE active=1").run();await env.DB.batch(ids.map((id:string)=>env.DB.prepare("UPDATE products SET featured=1,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id)));return json({ok:true,recommended_ids:ids,reason:String(raw.reason||"AI 추천")});
  }catch(err){console.error("STYLEBOSS_AI_RECOMMEND_ERROR",err);return json({error:err instanceof Error?err.message:"AI 추천 상품 선정 실패"},502);}
 }


 if(p==="/api/admin/milo/conversations"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{const rows=await env.DB.prepare("SELECT id,title,created_at,updated_at FROM milo_conversations WHERE user_id=? ORDER BY updated_at DESC LIMIT 30").bind(actor.id).all<any>();return json({conversations:rows.results});}
  catch(err){console.error("MILO_CONVERSATIONS_ERROR",err);return json({error:"마일로 기억 테이블이 없습니다. 0004_milo_agent.sql을 D1에 적용해 주세요."},503);}
 }
 if(p==="/api/admin/milo/messages"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const id=String(u.searchParams.get("conversation_id")||"");
  const owned=await env.DB.prepare("SELECT id FROM milo_conversations WHERE id=? AND user_id=?").bind(id,actor.id).first<any>();if(!owned)return json({error:"대화를 찾을 수 없습니다."},404);
  const rows=await env.DB.prepare("SELECT id,role,content,created_at FROM milo_messages WHERE conversation_id=? ORDER BY created_at ASC LIMIT 100").bind(id).all<any>();
  return json({messages:rows.results});
 }
 if(p==="/api/admin/milo/chat"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{
   const d=await readBody(req),message=String(d?.message||"").trim(),requestedId=String(d?.conversation_id||"");
   if(!message||message.length>4000)return json({error:"질문이나 작업 요청을 1~4,000자로 입력해 주세요."},400);
   let conversation:any=null;
   if(requestedId)conversation=await env.DB.prepare("SELECT id,title FROM milo_conversations WHERE id=? AND user_id=?").bind(requestedId,actor.id).first<any>();
   if(!conversation){const id=uid(),title=message.slice(0,48);await env.DB.prepare("INSERT INTO milo_conversations(id,user_id,title) VALUES(?,?,?)").bind(id,actor.id,title).run();conversation={id,title};}
   await env.DB.prepare("INSERT INTO milo_messages(id,conversation_id,role,content) VALUES(?,?,'user',?)").bind(uid(),conversation.id,message).run();
   const [history,products,orders,inventory,memberCount,campaigns,inquiries]=await Promise.all([
    env.DB.prepare("SELECT role,content FROM milo_messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 12").bind(conversation.id).all<any>(),
    env.DB.prepare("SELECT id,name,category_id,price,stock,active,featured,description FROM products ORDER BY created_at DESC LIMIT 40").all<any>(),
    env.DB.prepare("SELECT id,order_number,status,total,recipient,created_at FROM orders ORDER BY created_at DESC LIMIT 15").all<any>(),
    env.DB.prepare("SELECT COUNT(*) AS low_stock FROM products WHERE active=1 AND stock<=5").first<any>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE status='active' OR status IS NULL").first<any>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM campaigns WHERE status='published'").first<any>(),
    env.DB.prepare("SELECT id,email,subject,message,status,created_at FROM inquiries ORDER BY created_at DESC LIMIT 20").all<any>()
   ]);
   const transcript=history.results.reverse().map((x:any)=>({role:x.role,content:x.content}));
   const context={admin:{name:actor.name,email:actor.email},products:products.results,latest_orders:orders.results,low_stock_products:Number(inventory?.low_stock||0),member_count:Number(memberCount?.count||0),published_campaigns:Number(campaigns?.count||0),recent_customer_inquiries:inquiries.results};
   const prompt="너는 STYLEBOSS의 최고 운영 책임자이자 패션 MD, 고객경험 매니저인 MILO다. 한국어로 간결하고 정확하게 답한다. 제공된 실제 운영 데이터만 사실로 말하며 모르는 것은 모른다고 한다. 외부 결제는 연동되어 있다고 가정하지 않는다. 관리자에게 상품/주문/재고/회원/기획전/매출/고객 문의/스타일 콘텐츠 관련 운영 조언을 제공한다. 사용자가 단순 질문이면 reply로 답하고 action은 null. 실제 데이터 변경이나 상품 생성·수정·주문 상태 변경·재고 조정·추천상품 변경을 명시적으로 요청한 경우에만 실행 가능한 action 제안을 만든다. action은 즉시 실행하지 않으며 관리자가 승인해야 한다. action type은 create_product, rewrite_product, update_order_status, adjust_inventory, feature_products, reply_inquiry 중 하나만 가능. create_product payload는 상품 필드 name,category_id,price,compare_at_price,badge,color,sizes,stock,description,marketing_copy. rewrite_product payload는 product_id. update_order_status payload는 order_id,status. adjust_inventory payload는 product_id,delta,note. feature_products payload는 product_ids 배열. reply_inquiry payload는 inquiry_id, reply. ID는 반드시 제공된 데이터의 실제 ID만 사용한다. 데이터에 없는 주문·상품을 지어내지 않는다. 주문 취소·환불은 실제 결제/환불 API가 연결되어 있지 않으므로 상태만 임의 변경하도록 제안하지 말고 담당자 확인이 필요하다고 답한다. JSON 형식 {reply:string, action:null|{type:string,title:string,summary:string,payload:object}}만 반환한다. 대화 기록: "+JSON.stringify(transcript)+"\n현재 운영 데이터: "+JSON.stringify(context)+"\n관리자 요청: "+message;
   const raw=await geminiJson(env,prompt),reply=String(raw.reply||"요청을 확인했습니다. 필요한 내용을 조금 더 알려주세요.").slice(0,5000);
   let action:any=null,taskId:string|null=null;
   const allowed=["create_product","rewrite_product","update_order_status","adjust_inventory","feature_products","reply_inquiry"];
   if(raw.action&&allowed.includes(String(raw.action.type))){
    const payload=raw.action.payload&&typeof raw.action.payload==="object"?raw.action.payload:{};
    const type=String(raw.action.type);
    if(type==="rewrite_product"&&!products.results.some((x:any)=>x.id===String(payload.product_id||"")))action=null;
    else if(type==="update_order_status"&&!orders.results.some((x:any)=>x.id===String(payload.order_id||"")))action=null;
    else if(type==="adjust_inventory"&&!products.results.some((x:any)=>x.id===String(payload.product_id||"")))action=null;
    else if(type==="feature_products"&&(!Array.isArray(payload.product_ids)||payload.product_ids.some((id:string)=>!products.results.some((x:any)=>x.id===id))))action=null;
    else if(type==="reply_inquiry"&&(!inquiries.results.some((x:any)=>x.id===String(payload.inquiry_id||""))||!String(payload.reply||"").trim()))action=null;
    else action={type,title:String(raw.action.title||"마일로 작업 승인").slice(0,120),summary:String(raw.action.summary||"관리자 승인 후 실행합니다.").slice(0,500),payload};
    if(action){taskId=uid();await env.DB.prepare("INSERT INTO milo_tasks(id,user_id,conversation_id,action_type,summary,status,payload_json) VALUES(?,?,?,?,?,'awaiting_approval',?)").bind(taskId,actor.id,conversation.id,action.type,action.summary,JSON.stringify(action.payload)).run();}
   }
   await env.DB.prepare("INSERT INTO milo_messages(id,conversation_id,role,content) VALUES(?,?,'assistant',?)").bind(uid(),conversation.id,reply).run();
   await env.DB.prepare("UPDATE milo_conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(conversation.id).run();
   return json({conversation_id:conversation.id,reply,action:action?{...action,task_id:taskId}:null,context_summary:{products:products.results.length,orders:orders.results.length,low_stock:Number(inventory?.low_stock||0)}});
  }catch(err){console.error("MILO_CHAT_ERROR",err);return json({error:err instanceof Error?err.message:"마일로 응답을 생성하지 못했습니다. D1에 0004_milo_agent.sql이 적용되었는지 확인해 주세요."},502);}
 }
 if(p==="/api/admin/milo/execute"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  try{
   const d=await readBody(req),taskId=String(d?.task_id||"");
   const task=await env.DB.prepare("SELECT id,conversation_id,action_type,summary,payload_json,status FROM milo_tasks WHERE id=? AND user_id=?").bind(taskId,actor.id).first<any>();
   if(!task)return json({error:"승인 대기 작업을 찾을 수 없습니다."},404);
   if(task.status!=="awaiting_approval")return json({error:"이미 처리되었거나 취소된 작업입니다."},409);
   const payload=JSON.parse(task.payload_json||"{}");let result:any={ok:true};
   if(task.action_type==="create_product"){
    const product=cleanAiProduct(payload);if(!product.name||!product.price||!["cat-new","cat-women","cat-men","cat-acc"].includes(product.category_id))throw new Error("상품명, 카테고리, 가격을 확인해 주세요.");
    const saved=productInsert(env,product);await saved.statement.run();result={ok:true,product_id:saved.id,name:product.name};
   }else if(task.action_type==="rewrite_product"){
    const product=await env.DB.prepare("SELECT id,name,category_id,price,color,sizes_json,description FROM products WHERE id=? AND active=1").bind(String(payload.product_id||"")).first<any>();if(!product)throw new Error("상품을 찾을 수 없습니다.");
    const generated=await geminiJson(env,"상품 DB 사실만 사용해 과장 없이 한국어 상세 설명 300~600자와 마케팅 문구 1~2문장을 작성한다. JSON {description,marketing_copy}: "+JSON.stringify(product));
    const description=String(generated.description||"").slice(0,4000),marketing=String(generated.marketing_copy||"").slice(0,1000);
    await env.DB.prepare("UPDATE products SET description=?,marketing_copy=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(description,marketing,product.id).run();result={ok:true,product_id:product.id,description,marketing_copy:marketing};
   }else if(task.action_type==="update_order_status"){
    const status=String(payload.status||"");if(!["paid","preparing","shipped","delivered"].includes(status))throw new Error("마일로를 통한 주문 상태 변경은 결제 완료·상품 준비·배송 중·배송 완료만 허용합니다.");
    const id=String(payload.order_id||"");const updated=await env.DB.prepare("UPDATE orders SET status=? WHERE id=? AND status NOT IN ('cancelled','refunded')").bind(status,id).run();if(!updated.meta.changes)throw new Error("주문 상태를 변경하지 못했습니다.");result={ok:true,order_id:id,status};
   }else if(task.action_type==="adjust_inventory"){
    const id=String(payload.product_id||""),delta=Number(payload.delta);if(!Number.isInteger(delta)||delta===0||Math.abs(delta)>1000)throw new Error("재고 변경 수량은 ±1,000 이내의 정수여야 합니다.");
    const product=await env.DB.prepare("SELECT id,stock FROM products WHERE id=? AND active=1").bind(id).first<any>();if(!product||Number(product.stock)+delta<0)throw new Error("상품 재고를 확인해 주세요.");
    await env.DB.batch([env.DB.prepare("UPDATE products SET stock=stock+?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(delta,id),env.DB.prepare("INSERT INTO inventory_movements(id,product_id,delta,reason,reference_id,created_by) VALUES(?,?,?,'milo_admin_adjustment',?,?)").bind(uid(),id,delta,String(payload.note||"마일로 관리자 재고 조정").slice(0,200),actor.id)]);result={ok:true,product_id:id,stock:Number(product.stock)+delta};
   }else if(task.action_type==="reply_inquiry"){
    const inquiryId=String(payload.inquiry_id||""),reply=String(payload.reply||"").trim().slice(0,5000);if(!reply)throw new Error("고객 답변 내용을 확인해 주세요.");
    const updated=await env.DB.prepare("UPDATE inquiries SET admin_reply=?,status='answered',replied_at=CURRENT_TIMESTAMP,replied_by=? WHERE id=?").bind(reply,actor.id,inquiryId).run();if(!updated.meta.changes)throw new Error("고객 문의를 찾을 수 없습니다.");result={ok:true,inquiry_id:inquiryId,reply};
   }else if(task.action_type==="feature_products"){
    const ids=Array.isArray(payload.product_ids)?payload.product_ids.map(String).slice(0,8):[];if(!ids.length)throw new Error("추천 상품을 선택하지 않았습니다.");
    const valid=await env.DB.prepare("SELECT id FROM products WHERE active=1 AND id IN ("+ids.map(()=>"?").join(",")+")").bind(...ids).all<any>();if(valid.results.length!==ids.length)throw new Error("일부 상품이 판매 중이 아닙니다.");
    await env.DB.prepare("UPDATE products SET featured=0 WHERE active=1").run();await env.DB.batch(ids.map((id:string)=>env.DB.prepare("UPDATE products SET featured=1,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id)));result={ok:true,recommended_ids:ids};
   }else throw new Error("지원하지 않는 마일로 작업입니다.");
   await env.DB.prepare("UPDATE milo_tasks SET status='completed',result_json=?,completed_at=CURRENT_TIMESTAMP WHERE id=?").bind(JSON.stringify(result),task.id).run();
   await env.DB.prepare("INSERT INTO milo_messages(id,conversation_id,role,content) VALUES(?,?,'assistant',?)").bind(uid(),task.conversation_id,"작업 완료: "+task.summary+" / 결과: "+JSON.stringify(result)).run();
   return json({ok:true,result,summary:task.summary});
  }catch(err){console.error("MILO_EXECUTE_ERROR",err);return json({error:err instanceof Error?err.message:"마일로 작업 실행에 실패했습니다."},400);}
 }
 if(p.startsWith("/api/admin/milo/tasks")&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},403);
  const rows=await env.DB.prepare("SELECT id,action_type,summary,status,created_at,completed_at FROM milo_tasks WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(actor.id).all<any>();return json({tasks:rows.results});
 }

 if(p.startsWith("/api/hub/")&&m==="GET"){
  try{const id=decodeURIComponent(p.slice("/api/hub/".length));const image=await readPublicHubDocument(id);const bytes=Uint8Array.from(atob(image.base64),c=>c.charCodeAt(0));return new Response(bytes,{headers:{"content-type":image.mimeType,"cache-control":"public, max-age=3600, s-maxage=86400","x-content-type-options":"nosniff"}});}catch(err){return json({error:err instanceof Error?err.message:"이미지를 불러오지 못했습니다."},404);}
 }
 if(p==="/api/admin/fashion-gallery"&&m==="GET"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},401);
  try{
   const page=Math.max(1,Math.min(100,Number(u.searchParams.get("page")||1))),pageSize=15,q=String(u.searchParams.get("q")||"").trim().toLowerCase().slice(0,100);
   const base="https://firestore.googleapis.com/v1/projects/"+HUB_FIREBASE_PROJECT_ID+"/databases/(default)/documents";
   const response=await fetch(base+":runQuery?key="+HUB_FIREBASE_WEB_API_KEY,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({structuredQuery:{select:{fields:[{fieldPath:"title"},{fieldPath:"tags"},{fieldPath:"visibility"},{fieldPath:"thumbUrl"},{fieldPath:"thumbnailUrl"},{fieldPath:"previewUrl"},{fieldPath:"smallUrl"}]},from:[{collectionId:"images"}],where:{fieldFilter:{field:{fieldPath:"visibility"},op:"EQUAL",value:{stringValue:"public"}}},orderBy:[{field:{fieldPath:"__name__"},direction:"ASCENDING"}],limit:1000}}),signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw new Error("이미지허브 조회 오류 ("+response.status+")");
   const rows:any=await response.json(),all=rows.map((row:any)=>row.document).filter(Boolean).map((doc:any)=>{
    const f=doc.fields||{},id=String(doc.name||"").split("/").pop()||"",title=String(f.title?.stringValue||"이름 없는 이미지"),tags=(f.tags?.arrayValue?.values||[]).map((x:any)=>String(x.stringValue||"")).filter(Boolean);
    const text=(title+" "+tags.join(" ")).toLowerCase(),fashion=/패션|의류|옷|룩북|원피스|블라우스|재킷|자켓|셔츠|팬츠|스커트|코트|fashion|apparel|clothing|dress|shirt|jacket|coat|pants|skirt|outfit|lookbook/.test(text);
    if(!fashion||!id)return null;
    const candidate=f.thumbUrl?.stringValue||f.thumbnailUrl?.stringValue||f.previewUrl?.stringValue||f.smallUrl?.stringValue||"";
    const thumb=/^https:\/\//i.test(candidate)?candidate:"/api/hub/"+encodeURIComponent(id);
    return {id,title,tags,category:"패션",image_url:"/api/hub/"+encodeURIComponent(id),thumb_url:thumb};
   }).filter((x:any)=>x&&(!q||(x.title+" "+x.tags.join(" ")).toLowerCase().includes(q)));
   const total=all.length,pages=Math.max(1,Math.ceil(total/pageSize)),safePage=Math.min(page,pages),images=all.slice((safePage-1)*pageSize,safePage*pageSize);
   return json({images,source:"hub-public",count:images.length,total,page:safePage,page_size:pageSize,pages});
  }catch(err){console.error("STYLEBOSS_HUB_GALLERY_ERROR",err);return json({error:err instanceof Error?err.message:"이미지허브 갤러리를 불러오지 못했습니다."},502);}
 }


 if(p==="/api/admin/ai/product-page"&&m==="POST"){
  const actor=await userFor(req,env);if(actor?.role!=="admin")return json({error:"관리자 권한이 필요합니다."},401);
  try{
   const d=await readBody(req);if(!d)return json({error:"요청 내용을 확인해 주세요."},400);
   const productId=String(d.product_id||""),pageCount=Number(d.page_count),imageIds=Array.isArray(d.image_ids)?d.image_ids.map((x:any)=>String(x)):[];
   if(!productId||!Number.isInteger(pageCount)||pageCount<1||pageCount>6||imageIds.length<1||imageIds.length>8||new Set(imageIds).size!==imageIds.length)return json({error:"상품, 1~6페이지, 이미지 1~8장을 선택해 주세요."},400);
   const product=await env.DB.prepare("SELECT id,name,category_id,price,compare_at_price,image_url,gallery_json,color,sizes_json,description,marketing_copy,stock FROM products WHERE id=? AND active=1").bind(productId).first<any>();
   if(!product)return json({error:"선택한 판매 상품을 찾을 수 없습니다."},404);
   const hubImages=await Promise.all(imageIds.map(readPublicHubDocument));
   if(hubImages.some(x=>!x.fashion))return json({error:"선택한 이미지 중 패션 이미지로 확인되지 않는 항목이 있습니다."},400);
   const roles:Record<number,string[]>={1:["메인 비주얼과 핵심 구매 포인트"],2:["메인 비주얼","핏과 디자인 스토리"],3:["메인 비주얼","핏·디자인 디테일","옵션·구매 정보"],4:["메인 비주얼","핏과 실루엣","소재·디자인 디테일","옵션·구매 정보"],5:["메인 비주얼","핏과 실루엣","소재·디자인 디테일","컬러와 옵션","사이즈·구매 정보"],6:["메인 비주얼","핏과 실루엣","소재·디자인 디테일","컬러와 옵션","사이즈·구매 정보","스타일링·라이프스타일"]};
   const productFacts={name:product.name,category:product.category_id,price:product.price,compare_at_price:product.compare_at_price,color:product.color,sizes:product.sizes_json,description:product.description,marketing_copy:product.marketing_copy,stock:product.stock};
   const prompt="당신은 STYLEBOSS의 수석 패션 MD, 에디터, 상세페이지 아트디렉터다. 한국어로 실제 쇼핑몰에서 바로 쓸 수 있는 고급 패션 상세페이지 기획과 모든 카피를 작성한다. 상품 DB 정보와 첨부된 이미지의 실제 내용을 분석한다. 페이지 수는 정확히 "+pageCount+"개다. 각 페이지 역할은 순서대로 "+JSON.stringify(roles[pageCount])+" 이다. 각 페이지는 별도의 세로형 에디토리얼 페이지이며 페이지마다 서로 다른 레이아웃 리듬을 만든다. 이미지 ID는 다음 목록만 사용할 수 있다: "+JSON.stringify(hubImages.map(x=>({id:x.id,title:x.title,tags:x.tags})))+". 첨부 이미지의 ID 라벨과 실제 사진을 함께 확인해 해당 페이지에 가장 알맞은 사진을 1~3장씩 배치한다. 같은 사진 반복은 꼭 필요할 때만 허용한다. 사진은 연출·무드 참고일 수 있으므로 판매 상품과 동일하다고 단정하거나 다른 옷의 디테일을 해당 상품의 사실처럼 설명하지 않는다. 상품 DB에 없는 소재 혼용률, 원산지, 제조사, 치수, 기능, 인증, 세탁법은 만들지 않는다. 확인되지 않는 사실은 문구에서 제외하고 구매정보 페이지에 '상품 상세 정보 확인 필요'로 표시한다. 가격과 사이즈 등 상품 DB에 있는 사실은 정확히 반영한다. 각 페이지마다 짧고 세련된 eyebrow, 매력적인 제목, 구체적이고 과장 없는 본문을 작성한다. 허위 후기, 할인, 배송 약속을 만들지 않는다. JSON만 반환: {\"title\":\"전체 상세페이지 제목\",\"subtitle\":\"한 줄 설명\",\"sections\":[{\"id\":\"page-1\",\"type\":\"editorial\",\"eyebrow\":\"영문 2~4단어\",\"title\":\"페이지 제목\",\"body\":\"완성된 한국어 카피 2~4문장\",\"image_ids\":[\"선택 이미지 ID\"],\"layout\":\"hero|split|detail|collage|specs|lifestyle\",\"caption\":\"선택적 짧은 캡션\"}]}. sections는 정확히 "+pageCount+"개, image_ids는 제공된 ID만 사용한다. 상품 정보: "+JSON.stringify(productFacts);
   const parts:any[]=[{text:prompt}];
   for(const image of hubImages){parts.push({text:"참조 이미지 ID: "+image.id+" / 제목: "+image.title+" / 태그: "+image.tags.join(", ")});parts.push({inlineData:{mimeType:image.mimeType,data:image.base64}});}
   if(!env.GEMINI_API_KEY)throw new Error("Cloudflare Workers 변수 GEMINI_API_KEY를 확인해 주세요.");
   const model=env.GEMINI_MODEL||"gemini-3.8-flash",endpoint="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(env.GEMINI_API_KEY);
   const response=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts}],generationConfig:{responseMimeType:"application/json",temperature:0.7,maxOutputTokens:8192}}),signal:AbortSignal.timeout(90000)});
   const result:any=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result?.error?.message||"Gemini 상세페이지 생성 오류 ("+response.status+")");
   const output=result?.candidates?.[0]?.content?.parts?.map((x:any)=>x.text||"").join("")||"";if(!output)throw new Error("Gemini가 상세페이지 내용을 반환하지 않았습니다.");
   const raw=JSON.parse(output.replace(/^\s*[\x60]{3}(?:json)?\s*/i,"").replace(/\s*[\x60]{3}$/,"").trim()),source=Array.isArray(raw.sections)?raw.sections:[];
   if(source.length!==pageCount)throw new Error("AI가 요청한 페이지 수를 완성하지 못했습니다. 다시 생성해 주세요.");
   const allowed=new Set(imageIds);
   const sections=source.map((x:any,i:number)=>{
    let ids=Array.isArray(x.image_ids)?x.image_ids.map((v:any)=>String(v)).filter((v:string)=>allowed.has(v)).slice(0,3):[];
    if(!ids.length)ids=[imageIds[i%imageIds.length]];
    return {id:"page-"+(i+1),type:"editorial",eyebrow:String(x.eyebrow||roles[pageCount][i]).slice(0,80),title:String(x.title||roles[pageCount][i]).slice(0,180),body:String(x.body||"").slice(0,1800),image_ids:ids,image_urls:ids.map((id:string)=>"/api/hub/"+encodeURIComponent(id)),layout:["hero","split","detail","collage","specs","lifestyle"].includes(x.layout)?x.layout:(i===0?"hero":i===pageCount-1?"lifestyle":"split"),caption:String(x.caption||"").slice(0,240)};
   });
   return json({ok:true,title:String(raw.title||product.name).slice(0,180),subtitle:String(raw.subtitle||"").slice(0,300),sections,source:"gemini-image-analysis"});
  }catch(err){console.error("STYLEBOSS_AI_DETAIL_PAGE_ERROR",err);return json({error:err instanceof Error?err.message:"AI 상세페이지 제작에 실패했습니다."},502);}
 }

 if(p==="/api/admin/product-pages"&&m==="GET"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const rows=await env.DB.prepare("SELECT p.id,p.name,p.slug,p.image_url,p.active,pp.status,pp.content_json,pp.updated_at FROM products p LEFT JOIN product_pages pp ON pp.product_id=p.id ORDER BY p.created_at DESC LIMIT 300").all<any>();return json({pages:rows.results.map((x:any)=>{let content:any[]=[];try{content=JSON.parse(x.content_json||"[]")}catch{}return {...x,content};})});}
 if(p.startsWith("/api/admin/product-pages/")&&(m==="POST"||m==="PUT")){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const id=decodeURIComponent(p.slice("/api/admin/product-pages/".length)),d=await readBody(req);if(!id||!Array.isArray(d?.content)||d.content.length>40)return json({error:"상세페이지 내용을 확인해 주세요."},400);const product=await env.DB.prepare("SELECT id FROM products WHERE id=?").bind(id).first();if(!product)return json({error:"연결할 상품을 찾을 수 없습니다."},404);const content=d.content.map((x:any)=>{const ids=Array.isArray(x?.image_ids)?x.image_ids.map((v:any)=>String(v)).filter((v:string)=>/^[\w-]{1,150}$/.test(v)).slice(0,4):[];return {id:String(x?.id||""),type:["text","image","banner","feature","editorial"].includes(x?.type)?x.type:"editorial",layout:["hero","split","detail","collage","specs","lifestyle"].includes(x?.layout)?x.layout:"split",template:["minimal","luxury","office","casual","dress","outerwear","detail","lookbook","product-info","campaign"].includes(x?.template)?x.template:"minimal",eyebrow:String(x?.eyebrow||"").slice(0,80),title:String(x?.title||"").slice(0,180),body:String(x?.body||"").slice(0,8000),caption:String(x?.caption||"").slice(0,240),image_ids:ids,image_urls:ids.map((id:string)=>"/api/hub/"+encodeURIComponent(id)),image_url:/^https?:\/\//i.test(String(x?.image_url||""))?String(x.image_url).slice(0,2000):"",image_width:Math.max(20,Math.min(100,Number(x?.image_width)||100)),image_height:Math.max(120,Math.min(2400,Number(x?.image_height)||900)),image_fit:x?.image_fit==="contain"?"contain":"cover",image_position:["top","center","bottom","left","right"].includes(x?.image_position)?x.image_position:"center",background_color:/^#[0-9a-f]{6}$/i.test(String(x?.background_color||""))?String(x.background_color):""};});const status=d.status==="published"?"published":"draft";await env.DB.prepare("INSERT INTO product_pages(id,product_id,content_json,status,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(product_id) DO UPDATE SET content_json=excluded.content_json,status=excluded.status,updated_at=CURRENT_TIMESTAMP").bind(uid(),id,JSON.stringify(content),status).run();return json({ok:true,status});}
 if(p==="/api/admin/products"&&m==="GET"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const rows=await env.DB.prepare("SELECT id,name,category_id,price,compare_at_price,image_url,gallery_json,badge,color,sizes_json,description,marketing_copy,slug,stock,featured,active FROM products ORDER BY created_at DESC LIMIT 300").all<ProductRow>();return json({products:rows.results.map(productOut)});}
 if(p==="/api/admin/products"&&m==="POST"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const name=String(d.name||"").trim(),cat=String(d.category_id||""),price=Number(d.price),slug=String(d.slug||"").trim()||name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+uid().slice(0,6);if(!name||name.length>160||!["cat-new","cat-women","cat-men","cat-acc"].includes(cat)||!Number.isSafeInteger(price)||price<0)return json({error:"상품명, 카테고리, 가격을 확인해 주세요."},400);const id=uid();await env.DB.prepare("INSERT INTO products(id,category_id,name,slug,description,marketing_copy,price,compare_at_price,image_url,gallery_json,badge,color,sizes_json,stock,featured,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)").bind(id,cat,name,slug,String(d.description||""),String(d.marketing_copy||""),price,d.compare_at_price==null?null:Number(d.compare_at_price),normalizeImageUrl(d.image_url),JSON.stringify(Array.isArray(d.gallery_images)?d.gallery_images.map(normalizeImageUrl).filter(Boolean).slice(0,8):[]),d.badge?String(d.badge):null,d.color?String(d.color):null,JSON.stringify(Array.isArray(d.sizes)?d.sizes:[]),Math.max(0,Number(d.stock)||0),d.featured?1:0).run();return json({ok:true,id},201);}
 if(p.startsWith("/api/admin/products/")&&m==="PATCH"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const id=decodeURIComponent(p.slice("/api/admin/products/".length)),d=await readBody(req),active=Number(d?.active);if(![0,1].includes(active))return json({error:"상품 판매 상태가 올바르지 않습니다."},400);const r=await env.DB.prepare("UPDATE products SET active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(active,id).run();return r.meta.changes?json({ok:true,active}):json({error:"상품을 찾을 수 없습니다."},404);}
 if(p.startsWith("/api/admin/products/")&&m==="PUT"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const id=decodeURIComponent(p.slice("/api/admin/products/".length)),d=await readBody(req);if(!d)return json({error:"올바른 요청이 아닙니다."},400);const name=String(d.name||"").trim(),cat=String(d.category_id||""),price=Number(d.price);if(!name||!["cat-new","cat-women","cat-men","cat-acc"].includes(cat)||!Number.isSafeInteger(price)||price<0)return json({error:"상품명, 카테고리, 가격을 확인해 주세요."},400);const r=await env.DB.prepare("UPDATE products SET category_id=?,name=?,description=?,marketing_copy=?,price=?,compare_at_price=?,image_url=?,gallery_json=?,badge=?,color=?,sizes_json=?,stock=?,featured=?,active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(cat,name,String(d.description||""),String(d.marketing_copy||""),price,d.compare_at_price==null?null:Number(d.compare_at_price),normalizeImageUrl(d.image_url),JSON.stringify(Array.isArray(d.gallery_images)?d.gallery_images.map(normalizeImageUrl).filter(Boolean).slice(0,8):[]),d.badge?String(d.badge):null,d.color?String(d.color):null,JSON.stringify(Array.isArray(d.sizes)?d.sizes:[]),Math.max(0,Number(d.stock)||0),d.featured?1:0,d.active===false?0:1,id).run();return r.meta.changes?json({ok:true}):json({error:"상품을 찾을 수 없습니다."},404);}
 if(p.startsWith("/api/admin/products/")&&m==="DELETE"){const user=await userFor(req,env);if(user?.role!=="admin")return json({error:"관리자 로그인이 필요합니다."},401);const id=decodeURIComponent(p.slice("/api/admin/products/".length));const r=await env.DB.prepare("UPDATE products SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();return r.meta.changes?json({ok:true}):json({error:"상품을 찾을 수 없습니다."},404);}
 if(p==="/robots.txt"&&m==="GET"){
  return new Response("User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: "+u.origin+"/sitemap.xml\n",{headers:{"content-type":"text/plain; charset=utf-8","cache-control":"public, max-age=300"}});
 }
 if(p==="/sitemap.xml"&&m==="GET"){
  try{
   const rows=await env.DB.prepare("SELECT slug,updated_at FROM products WHERE active=1 AND slug IS NOT NULL AND slug<>'' ORDER BY updated_at DESC LIMIT 2000").all<any>();
   const esc=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
   const entries=[{loc:u.origin+"/",lastmod:new Date().toISOString().slice(0,10)},...rows.results.map((x:any)=>({loc:u.origin+"/products/"+encodeURIComponent(x.slug),lastmod:String(x.updated_at||"").slice(0,10)}))];
   const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+entries.map((x:any)=>'<url><loc>'+esc(x.loc)+'</loc>'+(x.lastmod?'<lastmod>'+esc(x.lastmod)+'</lastmod>':'')+'</url>').join('')+'</urlset>';
   return new Response(xml,{headers:{"content-type":"application/xml; charset=utf-8","cache-control":"public, max-age=300"}});
  }catch(err){console.error("STYLEBOSS_SITEMAP_ERROR",err);return new Response("Sitemap unavailable",{status:500});}
 }
 if(p.startsWith("/api/"))return json({error:"Not found"},404);
 return env.ASSETS.fetch(req);
}} satisfies ExportedHandler<Env>;
