import {useEffect,useMemo,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Image as ImageIcon,RefreshCw,Search} from 'lucide-react';

export type HubImage={id:string;title:string;tags:string[];category:string;image_url:string;thumb_url:string};
type Props={selectedIds:string[];onSelectionChange:(ids:string[],images:HubImage[])=>void;maxSelection?:number;title?:string;description?:string};

export default function ImageHubPicker({selectedIds,onSelectionChange,maxSelection=8,title='이미지 허브',description='공개 패션 이미지를 선택하세요.'}:Props){
 const [items,setItems]=useState<HubImage[]>([]);
 const [page,setPage]=useState(1);
 const [pages,setPages]=useState(1);
 const [total,setTotal]=useState(0);
 const [query,setQuery]=useState('');
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [selectedCache,setSelectedCache]=useState<Record<string,HubImage>>({});
 const selectedSet=useMemo(()=>new Set(selectedIds),[selectedIds]);
 const load=async(nextPage=page,search=query)=>{
  setLoading(true);setError('');
  try{
   const params=new URLSearchParams({page:String(nextPage),page_size:'15',q:search});
   const response=await fetch('/api/admin/fashion-gallery?'+params.toString()+'&_refresh='+Date.now(),{credentials:'include',cache:'no-store'});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||'이미지 허브를 불러오지 못했습니다.');
   const list:Array<HubImage>=Array.isArray(data.images)?data.images:[];
   setItems(list);setPage(Number(data.page||nextPage));setPages(Math.max(1,Number(data.pages||1)));setTotal(Number(data.total??list.length));
   setSelectedCache(old=>{const next={...old};for(const image of list)next[image.id]=image;return next;});
  }catch(e){setError((e as Error).message);}finally{setLoading(false);}
 };
 useEffect(()=>{load(1,query);},[query]);
 const toggle=(image:HubImage)=>{
  const next=selectedSet.has(image.id)?selectedIds.filter(id=>id!==image.id):selectedIds.length<maxSelection?[...selectedIds,image.id]:selectedIds;
  if(next.length===selectedIds.length&&next.every((id,i)=>id===selectedIds[i]))return;
  const cache={...selectedCache,[image.id]:image};setSelectedCache(cache);
  onSelectionChange(next,next.map(id=>cache[id]).filter(Boolean));
 };
 return <section className="hub-picker">
  <div className="hub-picker-head">
   <div><p className="eyebrow">PUBLIC IMAGE HUB</p><h3>{title} <span>{total.toLocaleString('ko-KR')}</span></h3><p>{description} 한 페이지 15개씩 표시합니다.</p></div>
   <div className="hub-picker-actions"><label className="hub-picker-search"><Search size={14}/><input value={query} onChange={e=>{setPage(1);setQuery(e.target.value);}} placeholder="이미지 제목·태그 검색"/></label><button type="button" className="hub-picker-refresh" disabled={loading} onClick={()=>load(1,query)}><RefreshCw size={14} className={loading?"spin":""}/> 최신 이미지 불러오기</button></div>
  </div>
  {error&&<div className="hub-picker-error">{error}<button type="button" onClick={()=>load(1,query)}>다시 시도</button></div>}
  {loading?<div className="hub-picker-loading"><RefreshCw size={16} className="spin"/> 이미지 15개를 불러오는 중입니다.</div>:items.length===0?<p className="admin-muted">조건에 맞는 공개 패션 이미지가 없습니다.</p>:
   <div className="hub-picker-grid">{items.map(image=><button type="button" key={image.id} className={selectedSet.has(image.id)?'selected':''} onClick={()=>toggle(image)} aria-pressed={selectedSet.has(image.id)}>
    <span className="hub-picker-thumb"><img src={image.thumb_url||image.image_url} loading="lazy" alt={image.title}/><i>{selectedSet.has(image.id)?<Check size={15}/>:<ImageIcon size={14}/>}</i></span>
    <b title={image.title}>{image.title}</b><small>{image.tags.slice(0,2).join(' · ')||'FASHION'}</small>
   </button>)}</div>}
  <div className="hub-picker-footer"><span>선택 <b>{selectedIds.length}</b> / {maxSelection}</span><div><button type="button" disabled={loading||page<=1} onClick={()=>load(page-1,query)}><ChevronLeft size={15}/> 이전</button><span>{page} / {pages}</span><button type="button" disabled={loading||page>=pages} onClick={()=>load(page+1,query)}>다음 <ChevronRight size={15}/></button><button type="button" disabled={!selectedIds.length} onClick={()=>onSelectionChange([],[])}>선택 해제</button></div></div>
 </section>;
}
