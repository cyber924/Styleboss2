import {useEffect,useState} from 'react';
import {Bot,CheckCircle2,ChevronDown,Clock3,LoaderCircle,MessageSquare,Plus,Send,ShieldCheck,Sparkles,Trash2} from 'lucide-react';

type Conversation={id:string;title:string;updated_at:string};
type Message={id:string;role:'user'|'assistant';content:string;created_at?:string};
type Action={task_id:string;type:string;title:string;summary:string;payload:Record<string,unknown>};
async function request(url:string,init:RequestInit={}){const r=await fetch(url,{...init,credentials:'include',headers:{'content-type':'application/json',...(init.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'요청을 처리하지 못했습니다.');return d;}
export default function MiloAgent(){
 const [conversations,setConversations]=useState<Conversation[]>([]),[conversationId,setConversationId]=useState(''),[messages,setMessages]=useState<Message[]>([]),[message,setMessage]=useState(''),[pending,setPending]=useState<Action|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[tasks,setTasks]=useState<any[]>([]);
 const loadConversations=async()=>{const d=await request('/api/admin/milo/conversations');setConversations(d.conversations||[]);};
 const loadTasks=async()=>{const d=await request('/api/admin/milo/tasks');setTasks(d.tasks||[]);};
 const openConversation=async(id:string)=>{setConversationId(id);setPending(null);const d=await request('/api/admin/milo/messages?conversation_id='+encodeURIComponent(id));setMessages(d.messages||[]);};
 useEffect(()=>{Promise.all([loadConversations(),loadTasks()]).catch(e=>setNotice(e.message));},[]);
 const fresh=()=>{setConversationId('');setMessages([]);setPending(null);setNotice('새 대화를 시작합니다.');};
 const send=async(text=message)=>{const value=text.trim();if(!value||busy)return;setBusy(true);setNotice('');setMessages(old=>[...old,{id:'local-'+Date.now(),role:'user',content:value}]);setMessage('');try{const d=await request('/api/admin/milo/chat',{method:'POST',body:JSON.stringify({message:value,conversation_id:conversationId||undefined})});setConversationId(d.conversation_id);setMessages(old=>[...old,{id:'reply-'+Date.now(),role:'assistant',content:d.reply}]);setPending(d.action||null);await Promise.all([loadConversations(),loadTasks()]);}catch(e){setNotice((e as Error).message);}finally{setBusy(false);}};
 const approve=async()=>{if(!pending)return;setBusy(true);setNotice('');try{const d=await request('/api/admin/milo/execute',{method:'POST',body:JSON.stringify({task_id:pending.task_id})});setMessages(old=>[...old,{id:'done-'+Date.now(),role:'assistant',content:'승인한 작업을 완료했습니다. '+d.summary}]);setPending(null);await Promise.all([loadTasks(),loadConversations()]);}catch(e){setNotice((e as Error).message);}finally{setBusy(false);}};
 return <div className="milo-workspace">
  <aside className="milo-history"><div className="milo-history-head"><div><p className="eyebrow">MILO MEMORY</p><h3>대화 기록</h3></div><button className="admin-secondary" onClick={fresh}><Plus size={14}/> 새 대화</button></div>
   <div className="milo-conversation-list">{conversations.map(c=><button key={c.id} className={conversationId===c.id?'active':''} onClick={()=>openConversation(c.id)}><MessageSquare size={14}/><span>{c.title}</span></button>)}</div>
   <div className="milo-task-history"><p className="eyebrow">RECENT TASKS</p>{tasks.slice(0,8).map(t=><div key={t.id}><Clock3 size={12}/><span>{t.summary}</span><small>{t.status==='completed'?'완료':t.status==='awaiting_approval'?'승인 대기':t.status}</small></div>)}</div>
  </aside>
  <section className="milo-chat">
   <header className="milo-chat-head"><div className="milo-avatar"><Bot size={22}/></div><div><p className="eyebrow">STYLEBOSS INTELLIGENT OPERATIONS</p><h2>마일로 <span>통합 운영 에이전트</span></h2><p>관리·운영·콘텐츠 제작·고객 응대를 하나의 대화에서 처리합니다.</p></div><span className="milo-secure"><ShieldCheck size={14}/> ADMIN ONLY</span></header>
   <div className="milo-capabilities"><span><CheckCircle2 size={13}/> 상품·콘텐츠</span><span><CheckCircle2 size={13}/> 주문·재고</span><span><CheckCircle2 size={13}/> 회원·매출</span><span><CheckCircle2 size={13}/> 고객 응대</span></div>
   <div className="milo-messages">{messages.length===0?<div className="milo-welcome"><Sparkles size={25}/><h3>대표님, 무엇을 도와드릴까요?</h3><p>STYLEBOSS 운영 데이터를 확인하고 실제 작업을 도와드리겠습니다.</p><div>{['오늘 운영 현황을 요약해 줘','재고가 5개 이하인 상품을 알려줘','상품 설명이 부족한 상품을 찾아줘','신규 여성 미니멀 상품 1개를 기획해 줘'].map(x=><button key={x} onClick={()=>send(x)}>{x}<ChevronDown size={12}/></button>)}</div></div>:messages.map(m=><article className={'milo-message '+m.role} key={m.id}><span className="milo-message-icon">{m.role==='assistant'?<Bot size={15}/>:<span>나</span>}</span><div><b>{m.role==='assistant'?'MILO':'관리자'}</b><p>{m.content}</p></div></article>)}
    {busy&&<div className="milo-thinking"><LoaderCircle size={15} className="spin"/> 마일로가 운영 정보를 분석하고 있습니다.</div>}
    {pending&&<div className="milo-approval"><div><p className="eyebrow">ACTION REQUIRES APPROVAL</p><h3>{pending.title}</h3><p>{pending.summary}</p><small>실행 전 관리자 승인 필요 · {pending.type}</small></div><div><button className="admin-secondary" onClick={()=>setPending(null)} disabled={busy}>거절</button><button className="admin-primary" onClick={approve} disabled={busy}><CheckCircle2 size={14}/> 승인하고 실행</button></div></div>}
   </div>
   {notice&&<p className="milo-notice">{notice}</p>}
   <form className="milo-composer" onSubmit={e=>{e.preventDefault();send();}}><textarea value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}}} placeholder="마일로에게 운영 지시나 질문을 입력하세요. (Enter 전송 · Shift+Enter 줄바꿈)" rows={3}/><button className="admin-primary" disabled={busy||!message.trim()}><Send size={15}/> 전송</button></form>
   <p className="milo-footnote">상품·주문·재고 등 데이터 변경은 실행 전에 승인받습니다. 결제·환불 등 외부 시스템 작업은 연결 여부를 확인한 뒤 처리합니다.</p>
  </section>
 </div>;
}
