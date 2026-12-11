
import {useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import {social,uploadSocialPhoto,socialDate} from "../lib/communitySocial.js";
import {supabase} from "../lib/supabaseClient.js";
import {useSocialMedia} from "../lib/useSocialMedia.js";
import {preparePosts,rememberDimensions,warmMedia} from "../lib/socialMediaCache.js";
import {loadUpcomingEvents,formatEventDate} from "../lib/events.js";
import "../styles/communitySocial.css";
import {StoryStrip,StoryComposer} from "./CommunityStories.jsx";
import SocialModal,{PhotoPicker} from "../components/SocialModal.jsx";
import {ChatMedia,uploadChatMedia,CHAT_BUCKET} from "../components/ChatMedia.jsx";
import {DIRECT_UPDATE_EVENT} from "../lib/useDirectUnread.js";

export function SocialAvatar({person}) {
 const {url}=useSocialMedia("profile-photos",person?.photo);
 return <span className="os-avatar">{url?<img src={url} alt="" decoding="async"/>:(person?.name||"O").split(" ").slice(0,2).map(x=>x[0]).join("").toUpperCase()}</span>
}
function Photo({path,eager=false}) {
 const {url,failed,dimensions}=useSocialMedia("orchidea-social",path);
 return url?<img className="os-photo" src={url} alt="Foto condivisa nella community" loading={eager?"eager":"lazy"} fetchPriority={eager?"high":"auto"} decoding="async" width={dimensions?.width} height={dimensions?.height} onLoad={e=>rememberDimensions("orchidea-social",path,e.currentTarget)}/>:<div className="os-photo-placeholder" aria-busy={!failed} style={{aspectRatio:dimensions?dimensions.width+"/"+dimensions.height:"4/3"}}>{failed?"Foto non disponibile":""}</div>;
}
export function SocialReport({kind,id,onClose}) {
 const [reason,setReason]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 return <form className="os-card os-pad os-stack" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await social("report",{kind,id,reason});onClose(true)}catch(x){setError(x.message)}finally{setBusy(false)}}}>
 <strong>Segnala contenuto</strong><textarea aria-label="Motivo della segnalazione" placeholder="Spiega il motivo..." value={reason} onChange={e=>setReason(e.target.value)} required maxLength={500}/>{error&&<p role="alert" className="os-error">{error}</p>}<div className="os-row"><button className="os-primary" disabled={busy||!reason.trim()}>Invia segnalazione</button><button type="button" onClick={()=>onClose(false)}>Annulla</button></div></form>
}
export function Post({post,me,refresh,onPerson,eager=false}) {
 const [comments,setComments]=useState(null),[voters,setVoters]=useState(null),[body,setBody]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[report,setReport]=useState(null),[notice,setNotice]=useState("");
 async function act(action,data={},after){if(busy)return;setBusy(true);setError("");try{await social(action,{post:post.id,...data});await after?.();await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function openComments(){try{setComments(comments===null?await social("comments",{post:post.id}):null)}catch(e){setError(e.message)}}
 async function openVoters(){try{setVoters(voters===null?await social("voters",{post:post.id}):null)}catch(e){setError(e.message)}}
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const expired=post.event_date&&new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(post.event_date))<today;
 return <article className="os-card os-post" id={"post-"+post.id}>
 <header className="os-row os-pad">{onPerson?<button type="button" className="os-author-avatar" aria-label={"Apri profilo di "+(post.person?.name||"Orchidea")} onClick={()=>onPerson({...post.person,id:post.author})}><SocialAvatar person={post.person}/></button>:<SocialAvatar person={post.person}/>}<div className="os-grow">{onPerson?<button type="button" className="os-link" onClick={()=>onPerson({...post.person,id:post.author})}>{post.person?.name||"Orchidea"}</button>:<strong>{post.person?.name||"Orchidea"}</strong>}<small>{socialDate(post.created_at)} · {post.event_key?"Invito":"Community"}</small></div>
 <details className="os-menu"><summary aria-label="Azioni post">•••</summary><div>{post.author===me.id?<button onClick={()=>{if(window.confirm("Eliminare questo post?"))act("delete_post")}}>Elimina post</button>:<button onClick={()=>setReport({kind:"post",id:post.id})}>Segnala</button>}</div></details></header>
 {post.body&&<p className="os-body">{post.body}</p>}
 {post.photo&&<Photo path={post.photo} eager={eager}/>}
 {post.event_key&&<div className="os-invite"><span className="os-kicker">USCIAMO INSIEME</span><h3>{post.event_title}</h3><p>{formatEventDate(post.event_date,{withYear:true})}</p><div className="os-row os-votes"><button disabled={busy||expired||!me.public} className={post.my_vote===true?"os-selected":""} onClick={()=>act("vote",{answer:true},async()=>{if(voters!==null)setVoters(await social("voters",{post:post.id}))})}>✓ Ci sono</button><button disabled={busy||expired||!me.public} className={post.my_vote===false?"os-selected":""} onClick={()=>act("vote",{answer:false},async()=>{if(voters!==null)setVoters(await social("voters",{post:post.id}))})}>Non ci sono</button></div><div className="os-row os-between os-vote-summary"><button className="os-link" onClick={openVoters}>{post.yes} ci sono · {post.no} non ci sono</button>{expired&&<small>Concluso</small>}</div>{voters!==null&&<div className="os-list">{voters.length?voters.map(v=><div className="os-row" key={v.person?.id}><span className="os-grow">{v.person?.name}</span><small>{v.answer?"Ci sono":"Non ci sono"}</small></div>):<small>Nessuna risposta.</small>}</div>}</div>}
 <div className="os-actions"><button disabled={busy||!me.public} aria-pressed={post.liked} className={post.liked?"os-liked":""} onClick={()=>act("like")}>{post.liked?"♥":"♡"} {post.likes} <span>Mi piace</span></button><button onClick={openComments}>▤ {post.comments} <span>Commenti</span></button></div>
 {comments!==null&&<div className="os-pad os-stack os-comments">{comments.map(c=><div className="os-row os-comment" key={c.id}><SocialAvatar person={c.person}/><div className="os-grow"><strong>{c.person?.name}</strong><p>{c.body}</p><small>{socialDate(c.created_at)}</small></div><button aria-label={c.author===me.id?"Elimina commento":"Segnala commento"} onClick={()=>c.author===me.id?act("delete_comment",{id:c.id},async()=>setComments(await social("comments",{post:post.id}))):setReport({kind:"comment",id:c.id})}>{c.author===me.id?"×":"⚑"}</button></div>)}{!comments.length&&<small>Scrivi il primo commento.</small>}{me.public&&<form className="os-row" onSubmit={e=>{e.preventDefault();act("comment",{body},async()=>{setBody("");setComments(await social("comments",{post:post.id}))})}}><input aria-label="Commento" value={body} onChange={e=>setBody(e.target.value)} maxLength={1000} placeholder="Scrivi un commento..."/><button className="os-primary" disabled={busy||!body.trim()}>Invia</button></form>}</div>}
 {report&&<SocialReport {...report} onClose={sent=>{setReport(null);if(sent)setNotice("Segnalazione inviata.")}}/>}
 {error&&<p className="os-error os-pad" role="alert">{error}</p>}{notice&&<p className="os-pad" role="status">{notice}</p>}
 </article>
}
export function SocialFeed({onSearch,onMessages,onPerson,onChat}) {
 const [me,setMe]=useState(null),[posts,setPosts]=useState([]),[filter,setFilter]=useState("all"),[limit,setLimit]=useState(25),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[body,setBody]=useState(""),[file,setFile]=useState(null),[preview,setPreview]=useState(""),[eventMode,setEventMode]=useState(false),[events,setEvents]=useState([]),[event,setEvent]=useState(""),[eventError,setEventError]=useState("");
 const [composer,setComposer]=useState(null),[storyVersion,setStoryVersion]=useState(0);
 const fileInput=useRef(null),request=useRef(0);
 function closeComposer(){if(busy)return;setComposer(null);setBody("");setFile(null);setEvent("");setEventMode(false)}
 async function refresh(){const id=++request.current;const pages=await Promise.all(Array.from({length:Math.ceil(limit/25)},(_,i)=>social("feed",{filter,offset:i*25})));if(id===request.current){const next=[...new Map(pages.flat().map(x=>[x.id,x])).values()];preparePosts(next);setPosts(next)}}
 useEffect(()=>{let alive=true;social("me").then(x=>{if(alive)setMe(x)}).catch(e=>{if(alive)setError(e.message)});return()=>{alive=false}},[]);
 useEffect(()=>{setLoading(true);refresh().catch(e=>setError(e.message)).finally(()=>setLoading(false));return()=>{request.current++}},[filter,limit]);
 useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 useEffect(()=>{if(!eventMode)return;let alive=true;loadUpcomingEvents().then(({events,error})=>{if(alive){setEvents(events);setEventError(error?.message||"")}}).catch(e=>{if(alive)setEventError(e.message)});return()=>{alive=false}},[eventMode]);
 async function publish(e){e.preventDefault();if(busy)return;setBusy(true);setError("");let path=null;try{if(file)path=await uploadSocialPhoto(file);await social("publish",{body,photo:path,event:eventMode?event:null});path=null;setBody("");setFile(null);setEvent("");setEventMode(false);setComposer(null);await refresh()}catch(e){if(path)await supabase.storage.from("orchidea-social").remove([path]).catch(()=>{});setError(e.message)}finally{setBusy(false)}}
 return <div className="os-feed">
 <div className="os-story-toolbar"><strong>Storie</strong>{me?.public&&<button className="os-create-button" aria-label="Crea contenuto" onClick={()=>setComposer("menu")}>＋</button>}</div>
 {me&&<StoryStrip me={me} version={storyVersion} onCreate={()=>setComposer("story")} onChat={onChat}/>}
 {composer==="menu"&&<SocialModal onClose={closeComposer} label="Crea contenuto"><div className="os-sheet os-card os-pad os-stack os-create-menu"><div className="os-row os-between"><h3>Crea</h3><button aria-label="Chiudi" onClick={closeComposer}>×</button></div><button onClick={()=>{setEventMode(false);setComposer("post")}}>▧ Nuovo post</button><button onClick={()=>{setEventMode(true);setComposer("invite")}}>▦ Nuovo invito</button><button onClick={()=>setComposer("story")}>◉ Nuova storia</button></div></SocialModal>}
 {composer==="story"&&<StoryComposer onClose={()=>setComposer(null)} onPublished={()=>{setComposer(null);setStoryVersion(v=>v+1)}}/>}
 {me&&!me.public&&<div className="os-card os-pad"><strong>Il tuo profilo è privato</strong><p>Puoi leggere la bacheca. Per pubblicare, votare e commentare rendi visibile il profilo.</p><Link to="/profilo">Impostazioni profilo →</Link></div>}
 {me?.public&&(composer==="post"||composer==="invite")&&<SocialModal onClose={closeComposer} busy={busy} label={eventMode?"Nuovo invito":"Nuovo post"}><form className="os-sheet os-card os-pad os-stack os-composer" onSubmit={publish}><div className="os-row os-between"><h3>{eventMode?"Nuovo invito":"Nuovo post"}</h3><button type="button" disabled={busy} onClick={closeComposer} aria-label="Chiudi">×</button></div><div className="os-composer-scroll os-stack">{error&&<p className="os-error" role="alert">{error}</p>}<textarea aria-label="Testo del post" placeholder="Cosa succede sulla pista?" value={body} maxLength={2000} onChange={e=>setBody(e.target.value)}/><PhotoPicker inputRef={fileInput} file={file} onChange={setFile} busy={busy}/>{preview&&<div className="os-preview"><img src={preview} alt="Anteprima foto"/><button type="button" onClick={()=>setFile(null)}>Rimuovi foto</button></div>}{eventMode&&<div className="os-invite os-stack"><label htmlFor="os-event">Scegli una serata Orchidea</label><select id="os-event" required value={event} onChange={e=>setEvent(e.target.value)}><option value="">Seleziona evento</option>{events.map(x=><option key={x.id} value={x.id}>{formatEventDate(x.date)} · {x.title}</option>)}</select>{eventError&&<small className="os-error">{eventError}</small>}<small>L'invito sarà visibile a tutta la Community.</small></div>}</div><button className="os-primary os-publish-action" disabled={busy||(!body.trim()&&!file&&!eventMode)||(eventMode&&!event)}>{busy?"Pubblicazione…":eventMode?"Pubblica invito":"Pubblica"}</button></form></SocialModal>}
 <div className="os-filter">{[["all","Per te"],["following","Seguiti"],["invites","Inviti"]].map(([key,label])=><button key={key} className={filter===key?"os-selected":""} onClick={()=>{setLimit(25);setFilter(key)}}>{label}</button>)}<button onClick={()=>refresh().catch(e=>setError(e.message))} aria-label="Aggiorna bacheca">↻</button></div>
 {error&&<p className="os-error os-card os-pad" role="alert">{error}</p>}
 {loading&&!posts.length?<div className="os-card os-pad">Caricamento…</div>:me&&posts.map((p,i)=><Post key={p.id} post={p} me={me} refresh={refresh} onPerson={onPerson} eager={i<2}/>)}
 {!loading&&!posts.filter(p=>filter!=="invites"||p.event_key).length&&<div className="os-card os-empty"><span>✦</span><h3>La Community inizia da te</h3><p>Condividi un momento della tua vita in pista.</p>{me?.public&&<button className="os-primary" onClick={()=>setComposer("menu")}>＋ Crea contenuto</button>}</div>}
 {posts.length>=limit&&<button onClick={()=>setLimit(x=>x+25)}>Carica altri post</button>}
 </div>
}
export function SocialMessages({target,onClearTarget,onSearch}) {
 const [me,setMe]=useState(null),[threads,setThreads]=useState([]),[active,setActive]=useState(null),[messages,setMessages]=useState([]),[body,setBody]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[report,setReport]=useState(null),[notice,setNotice]=useState("");
 const bottom=useRef(null),version=useRef(0),mediaInput=useRef(null);
 const [file,setFile]=useState(null),[preview,setPreview]=useState(""),[menu,setMenu]=useState(null);
 useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 function closeChat(){if(busy)return;setActive(null);setFile(null);setBody("");setMenu(null);setReport(null);setError("");setNotice("")}
 async function sendMessage(e){e.preventDefault();if(busy||(!body.trim()&&!file))return;setBusy(true);setError("");let attachment=null;try{if(file)attachment=await uploadChatMedia(file);await social("send",{thread:active,body,...attachment});attachment=null;setFile(null);setBody("");setMessages(await social("messages",{thread:active}));await refreshThreads()}catch(e){if(attachment)await supabase.storage.from(CHAT_BUCKET).remove([attachment.media_path]).catch(()=>{});setError(e.message)}finally{setBusy(false)}}
 async function refreshThreads(){const rows=await social("threads");setThreads(rows);return rows}
 useEffect(()=>{let alive=true;Promise.all([social("me"),social("threads")]).then(([a,b])=>{if(alive){setMe(a);setThreads(b)}}).catch(e=>{if(alive)setError(e.message)});return()=>{alive=false}},[]);
 useEffect(()=>{if(!target||!me?.chat)return;let alive=true;social("start_chat",{person:target}).then(async x=>{if(!alive)return;await refreshThreads();if(alive){setActive(x.id);onClearTarget?.()}}).catch(e=>{if(alive){setError(e.message);onClearTarget?.()}});return()=>{alive=false}},[target,me?.chat]);
 useEffect(()=>{
  let alive=true,running=false,queued=false,debounce;const id=++version.current;setMessages([]);
  async function load(){
   if(!alive||document.visibilityState==="hidden")return;
   if(running){queued=true;return}running=true;
   try{
    if(active){const rows=await social("messages",{thread:active});if(!alive||id!==version.current)return;setMessages(rows)}
    const rows=await social("threads");if(alive&&id===version.current)setThreads(rows);
   }catch(e){if(alive)setError(e.message)}finally{running=false;if(queued&&alive){queued=false;schedule()}}
  }
  function schedule(){if(!alive)return;clearTimeout(debounce);debounce=setTimeout(load,100)}
  load();const timer=setInterval(load,5000);
  window.addEventListener(DIRECT_UPDATE_EVENT,schedule);window.addEventListener("focus",schedule);document.addEventListener("visibilitychange",schedule);
  return()=>{alive=false;clearInterval(timer);clearTimeout(debounce);window.removeEventListener(DIRECT_UPDATE_EVENT,schedule);window.removeEventListener("focus",schedule);document.removeEventListener("visibilitychange",schedule)}
 },[active]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:"nearest"})},[messages.length,active]);
 async function act(action,data={},after){if(busy)return;setBusy(true);setError("");try{await social(action,data);await after?.()}catch(e){setError(e.message)}finally{setBusy(false)}}
 const current=threads.find(t=>t.id===active);
 return <div className="os-feed"><div className="os-heading"><div><span className="os-kicker">MESSAGGI</span><h2>Le tue chat</h2></div><button onClick={onSearch}>＋ Cerca persona</button></div>
 {error&&<p className="os-error os-card os-pad" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {me&&!me.public&&<div className="os-card os-pad"><small>Rendi visibile il profilo per usare la chat.</small><Link to="/profilo">Impostazioni profilo</Link></div>}
 {me&&<details className="os-card os-chat-settings"><summary>Impostazioni messaggi</summary>{me.public&&<button onClick={()=>act(me.chat?"chat_disable":"chat_accept",{},async()=>setMe(await social("me")))}>{me.chat?"Disattiva nuovi messaggi":"Riattiva messaggi"}</button>}</details>}
 <div className={"os-chat-layout"+(active?" os-chat-active":"")}><div className="os-card os-stack os-pad os-thread-list">{threads.map(t=><button key={t.id} className={"os-thread "+(active===t.id?"os-selected":"")+(t.unread>0?" os-thread-unread":"")} onClick={()=>setActive(t.id)}><SocialAvatar person={t.person}/><span className="os-grow"><strong>{t.person?.name}</strong><small>{t.preview||"Nuova conversazione"}</small></span><small>{t.last_at?socialDate(t.last_at):""}</small>{t.unread>0&&<b className="os-count" aria-label={t.unread+" non letti"}>{t.unread>9?"9+":t.unread}</b>}</button>)}{!threads.length&&<p className="os-muted">Nessuna conversazione. Cerca un compagno per iniziare.</p>}</div>
 {active&&current&&<SocialModal fullscreen label={"Chat con "+current.person?.name} onClose={closeChat} busy={busy}><section className="os-full-chat"><header className="os-chat-top"><button type="button" className="os-chat-back" aria-label="Torna alle chat" onClick={closeChat} disabled={busy}>‹</button><SocialAvatar person={current.person}/><div className="os-grow"><strong>{current.person?.name}</strong><small>Direct Orchidea</small></div><details className="os-menu"><summary aria-label="Opzioni chat">•••</summary><div><button onClick={()=>act("block",{thread:active},()=>setNotice("Utente bloccato."))}>Blocca utente</button><button onClick={()=>act("unblock",{thread:active},()=>setNotice("Utente sbloccato."))}>Sblocca utente</button></div></details></header>
 <div className="os-messages os-full-messages">{messages.map(m=><div key={m.id} className={"os-bubble "+(m.sender===me?.id?"mine":"")} >{m.deleted_for_all_at?<p className="os-deleted-message">Messaggio eliminato</p>:<>{m.media_path&&<ChatMedia message={m}/>} {m.body&&<p>{m.body}</p>}</>}<div className="os-message-meta"><small>{socialDate(m.created_at)} {m.sender===me?.id&&m.read_at?"✓✓":""}</small><button type="button" aria-label="Azioni messaggio" onClick={()=>setMenu(menu===m.id?null:m.id)}>•••</button></div>{menu===m.id&&<div className="os-message-actions"><button disabled={busy} onClick={()=>act("delete_message_self",{thread:active,id:m.id},async()=>{setMenu(null);setMessages(await social("messages",{thread:active}));await refreshThreads()})}>Elimina per me</button>{m.sender===me?.id&&!m.deleted_for_all_at&&<button disabled={busy} onClick={()=>{if(window.confirm("Eliminare per entrambi? Il contenuto resta consultabile dagli amministratori autorizzati per moderazione."))act("delete_message_all",{thread:active,id:m.id},async()=>{setMenu(null);setMessages(await social("messages",{thread:active}));await refreshThreads()})}}>Elimina per tutti</button>}{m.sender!==me?.id&&!m.deleted_for_all_at&&<button onClick={()=>{setMenu(null);setReport({kind:"message",id:m.id})}}>Segnala</button>}</div>}</div>)}<div ref={bottom}/></div>
 {error&&<p className="os-error os-chat-status" role="alert">{error}</p>}{notice&&<p className="os-chat-status" role="status">{notice}</p>}
 {report&&<SocialReport {...report} onClose={sent=>{setReport(null);if(sent)setNotice("Segnalazione inviata.")}}/>}
 {current.locked?<p className="os-pad">Conversazione sospesa dalla moderazione.</p>:me?.chat&&<form className="os-chat-compose" onSubmit={sendMessage}>{preview&&<div className="os-chat-attachment">{file?.type.startsWith("video/")?<video src={preview} controls playsInline/>:<img src={preview} alt="Anteprima foto"/>}<button type="button" onClick={()=>setFile(null)} disabled={busy} aria-label="Rimuovi allegato">×</button></div>}<div className="os-row"><input ref={mediaInput} type="file" accept="image/*,video/mp4,video/webm" hidden onChange={e=>{setFile(e.target.files?.[0]||null);e.target.value=""}}/><button type="button" className="os-chat-attach" aria-label="Allega foto o video" disabled={busy} onClick={()=>mediaInput.current?.click()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg></button><input value={body} onChange={e=>setBody(e.target.value)} aria-label="Messaggio" placeholder="Messaggio…" maxLength={2000}/><button className="os-primary os-chat-send" disabled={busy||(!body.trim()&&!file)} aria-label="Invia messaggio">{busy?"…":"➤"}</button></div></form>}</section></SocialModal>}
 </div></div>
}
