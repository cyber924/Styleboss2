export interface Env { DB: D1Database; ASSETS: Fetcher; MEDIA: R2Bucket; APP_ENV?: string; }
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export default {
 async fetch(request:Request,env:Env):Promise<Response>{
  const url=new URL(request.url);
  if(url.pathname==='/api/health')return json({ok:true,service:'styleboss2',environment:env.APP_ENV||'development'});
  if(url.pathname==='/api/products'&&request.method==='GET'){
   try{
    const category=url.searchParams.get('category');
    const q=url.searchParams.get('q');
    let sql='SELECT p.id,p.name,p.category_id,p.price,p.compare_at_price,p.image_url,p.badge,p.color,p.sizes_json FROM products p WHERE p.active=1';
    const values:(string|number)[]=[];
    if(category&&category!=='ALL'){sql+=' AND p.category_id=?';values.push(category);}
    if(q){sql+=' AND p.name LIKE ?';values.push('%'+q.slice(0,80)+'%');}
    sql+=' ORDER BY p.featured DESC,p.created_at DESC LIMIT 100';
    const rows=await env.DB.prepare(sql).bind(...values).all<Record<string,unknown>>();
    const products=rows.results.map(p=>({id:p.id,name:p.name,category:String(p.category_id||'').replace('cat-','').toUpperCase(),price:p.price,compare_at_price:p.compare_at_price,image_url:p.image_url,badge:p.badge,color:p.color,sizes:JSON.parse(String(p.sizes_json||'[]'))}));
    return json({products});
   }catch(e){return json({error:'상품 목록을 불러오지 못했습니다.'},500);}
  }
  if(url.pathname.startsWith('/api/'))return json({error:'Not found'},404);
  return env.ASSETS.fetch(request);
 }
} as ExportedHandler<Env>;
