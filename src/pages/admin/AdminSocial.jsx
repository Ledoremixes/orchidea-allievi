import {useCallback,useEffect,useRef,useState} from "react";
import {supabase} from "../../lib/supabaseClient.js";
import {social,socialDate} from "../../lib/communitySocial.js";
import "../../styles/communitySocial.css";
import "./AdminSocialDirectory.css";
import SocialModal from "../../components/SocialModal.jsx";
import {ChatMedia} from "../../components/ChatMedia.jsx";

const PEOPLE_PAGE=30;
const THREAD_PAGE=40;
const chatCount=n=>Number(n)===1?"1 chat":Number(n||0)+" chat";
const initials=name=>String(name||"").trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join("")||"•";
function ChatIcon(){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.8 8.8 0 0 1-9 8.5 9.5 9.5 0 0 1-3.5-.7L3 21l1.7-5A8.3 8.3 0 0 1 3 11.5 8.8 8.8 0 0 1 12 3a8.8 8.8 0 0 1 9 8.5Z"/><path d="M8 11.5h8"/></svg>}
function PeopleRow({person,selected,onClick}){
 return <button type="button" className={"os-admin-person-row "+(selected?"is-selected":"")} aria-pressed={selected} onClick={()=>onClick(person)}>
   <span className="os-admin-person-avatar" aria-hidden="true">{initials(person.name)}</span>
   <span className="os-admin-person-info"><strong>{person.name||"Allievo"}</strong><small>{person.last_at?"Ultima attività · "+socialDate(person.last_at):chatCount(person.chats)}</small></span>
   <span className="os-admin-person-action"><b>{chatCount(person.chats)}</b><span>Vedi tutte <span aria-hidden="true">›</span></span></span>
 </button>
}
export default function AdminSocial(){
 const [search,setSearch]=useState(""),[users,setUsers]=useState([]),[searchLoading,setSearchLoading]=useState(false),[searchError,setSearchError]=useState("");
 const [activePeople,setActivePeople]=useState([]),[activeLoading,setActiveLoading]=useState(true),[activeError,setActiveError]=useState(""),[activeMore,setActiveMore]=useState(false),[activeOffset,setActiveOffset]=useState(0);
 const [user,setUser]=useState(null),[threads,setThreads]=useState([]),[threadsLoading,setThreadsLoading]=useState(false),[threadsError,setThreadsError]=useState(""),[threadsMore,setThreadsMore]=useState(false),[threadsOffset,setThreadsOffset]=useState(0);
 const [thread,setThread]=useState(null),[messages,setMessages]=useState(null),[reason,setReason]=useState(""),[reports,setReports]=useState([]),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const activeRequest=useRef(0),threadRequest=useRef(0),selectedPerson=useRef(null),detailsRef=useRef(null);
 const cleanSearch=search.trim();
 useEffect(()=>{
   let alive=true;setSearchError("");
   if(cleanSearch.length<2){setUsers([]);setSearchLoading(false);return}
   setUsers([]);setSearchLoading(true);
   const timer=setTimeout(()=>social("admin_search",{search:cleanSearch}).then(r=>{if(alive)setUsers(r||[])}).catch(e=>{if(alive)setSearchError(e.message)}).finally(()=>{if(alive)setSearchLoading(false)}),300);
   return()=>{alive=false;clearTimeout(timer)}
 },[cleanSearch]);
 const loadActive=useCallback(async(offset=0)=>{
   const request=++activeRequest.current;setActiveLoading(true);setActiveError("");
   try{
     const rows=await social("admin_active_people",{limit:PEOPLE_PAGE+1,offset});
     if(request!==activeRequest.current)return;
     const page=(rows||[]).slice(0,PEOPLE_PAGE);
     setActivePeople(prev=>offset?[...new Map([...prev,...page].map(p=>[p.id,p])).values()]:page);
     setActiveOffset(offset+page.length);setActiveMore((rows||[]).length>PEOPLE_PAGE);
   }catch(e){if(request===activeRequest.current)setActiveError(e.message)}
   finally{if(request===activeRequest.current)setActiveLoading(false)}
 },[]);
 useEffect(()=>{loadActive();return()=>{activeRequest.current++;threadRequest.current++}},[loadActive]);
 async function loadThreads(person,offset=0){
   const request=++threadRequest.current;setThreadsLoading(true);setThreadsError("");
   try{
     const rows=await social("admin_threads",{person:person.id,limit:THREAD_PAGE+1,offset});
     if(request!==threadRequest.current||selectedPerson.current!==person.id)return;
     const page=(rows||[]).slice(0,THREAD_PAGE);
     setThreads(prev=>offset?[...new Map([...prev,...page].map(t=>[t.id,t])).values()]:page);
     setThreadsOffset(offset+page.length);setThreadsMore((rows||[]).length>THREAD_PAGE);
   }catch(e){if(request===threadRequest.current)setThreadsError(e.message)}
   finally{if(request===threadRequest.current)setThreadsLoading(false)}
 }
 function openPerson(person){
   if(busy)return;
   if(selectedPerson.current===person.id){detailsRef.current?.scrollIntoView({behavior:"smooth",block:"start"});return}
   selectedPerson.current=person.id;setUser(person);setThread(null);setMessages(null);setThreads([]);setThreadsMore(false);setThreadsOffset(0);loadThreads(person);
 }
 useEffect(()=>{if(user)detailsRef.current?.scrollIntoView({behavior:"smooth",block:"start"})},[user?.id]);
 async function loadReports(){setReports(await social("admin_reports"))}
 useEffect(()=>{loadReports().catch(e=>setError(e.message))},[]);
 async function run(action,data={},after){setError("");setNotice("");setBusy(true);try{const result=await social(action,data);await after?.(result)}catch(e){setError(e.message)}finally{setBusy(false)}}
 const valid=reason.trim().length>=5;
 function openThread(t){if(!valid||busy)return;setThread(t);setMessages(null);run("admin_read",{id:t.id,reason},setMessages)}
 function closeThread(){setThread(null);setMessages(null)}
 return <div className="os-feed os-admin">
   <div className="os-heading"><div><span className="os-kicker">AMMINISTRAZIONE</span><h2>Moderazione Community</h2><p>Accessi motivati e registrati. Consulta le chat soltanto per esigenze di sicurezza e moderazione.</p></div></div>
   {error&&<p className="os-error os-card os-pad" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   <div className="os-card os-pad os-stack"><h3>Motivazione della consultazione</h3><textarea value={reason} onChange={e=>{setReason(e.target.value);setMessages(null)}} maxLength={500} placeholder="Motivo specifico (minimo 5 caratteri)" aria-label="Motivo della consultazione"/><small>La motivazione, l'amministratore e la data vengono salvati nel registro.</small></div>
   <div className="os-card os-pad os-stack os-admin-directory">
     <h3>Cerca un allievo</h3>
     <div className="os-admin-search"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 4.5 4.5"/></svg><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome e cognome" aria-label="Cerca allievo"/>{search&&<button type="button" aria-label="Cancella ricerca" onClick={()=>setSearch("")}>×</button>}</div>
     {searchLoading&&<small role="status">Ricerca in corso…</small>}
     {searchError&&<p className="os-error" role="alert">{searchError}</p>}
     {users.map(u=><PeopleRow key={u.id} person={u} selected={user?.id===u.id} onClick={openPerson}/>)}
     {cleanSearch.length>=2&&!searchLoading&&!searchError&&!users.length&&<small>Nessun utente con conversazioni trovato.</small>}
     <div className="os-admin-directory-head"><div className="os-row"><span className="os-admin-directory-icon"><ChatIcon/></span><div><h3>Allievi con chat</h3><small>Ordinate per ultima attività</small></div></div><button type="button" className="os-admin-refresh" disabled={activeLoading} onClick={()=>loadActive()} aria-label="Aggiorna elenco allievi con chat">Aggiorna</button></div>
     {activeError&&<p className="os-error" role="alert">{activeError} <button type="button" onClick={()=>loadActive()}>Riprova</button></p>}
     {activeLoading&&!activePeople.length?<small role="status">Caricamento delle conversazioni…</small>:!activePeople.length&&!activeError?<div className="os-admin-empty"><ChatIcon/><strong>Nessuna conversazione presente</strong></div>:activePeople.map(u=><PeopleRow key={u.id} person={u} selected={user?.id===u.id} onClick={openPerson}/>)}
     {activeMore&&<button type="button" className="os-admin-show-more" disabled={activeLoading} onClick={()=>loadActive(activeOffset)}>{activeLoading?"Caricamento…":"Mostra altri allievi"}</button>}
   </div>
   {user&&<div className="os-card os-pad os-stack os-admin-conversations" ref={detailsRef}>
     <div className="os-admin-directory-head"><div className="os-row"><span className="os-admin-person-avatar">{initials(user.name)}</span><div><h3>Conversazioni di {user.name}</h3><small>{chatCount(user.chats)}</small></div></div><button type="button" className="os-admin-refresh" onClick={()=>loadThreads(user)} disabled={threadsLoading}>Aggiorna</button></div>
     {!valid&&<p className="os-admin-reason-hint">Inserisci una motivazione per leggere i messaggi.</p>}
     {threadsError&&<p className="os-error" role="alert">{threadsError}</p>}
     {threadsLoading&&!threads.length?<small role="status">Caricamento delle chat…</small>:!threads.length&&!threadsError?<small>Nessuna conversazione.</small>:threads.map(t=><button type="button" key={t.id} className={"os-admin-person-row os-admin-thread-row "+(thread?.id===t.id?"is-selected":"")} disabled={!valid||busy} onClick={()=>openThread(t)}><span className="os-admin-person-avatar">{initials(t.person?.name)}</span><span className="os-admin-person-info"><strong>{t.person?.name||"Utente"}</strong><small>{t.last_at?socialDate(t.last_at):"Nessun messaggio"}</small></span><span className="os-admin-person-action"><b className={t.locked?"os-admin-suspended":""}>{t.locked?"Sospesa":"Apri chat"}</b><span aria-hidden="true">›</span></span></button>)}
     {threadsMore&&<button type="button" className="os-admin-show-more" disabled={threadsLoading} onClick={()=>loadThreads(user,threadsOffset)}>{threadsLoading?"Caricamento…":"Mostra altre conversazioni"}</button>}
   </div>}
   {thread&&<SocialModal fullscreen label="Consultazione chat" onClose={closeThread} busy={busy}><section className="os-full-chat os-admin-chat"><header className="os-chat-top"><button type="button" aria-label="Torna alle conversazioni" onClick={closeThread} disabled={busy}>‹</button><div className="os-grow"><strong>{user?.name} · {thread.person?.name}</strong><small>Moderazione · accesso registrato</small></div></header><div className="os-chat-admin-tools os-row os-wrap"><button disabled={!valid||busy} onClick={()=>run("admin_read",{id:thread.id,reason},setMessages)}>Aggiorna</button><button disabled={!valid||busy} onClick={()=>run("admin_lock",{id:thread.id,reason,locked:!thread.locked},()=>{const updated={...thread,locked:!thread.locked};setThreads(rows=>rows.map(t=>t.id===updated.id?updated:t));setThread(updated);setNotice("Stato conversazione aggiornato.")})}>{thread.locked?"Riattiva":"Sospendi"} chat</button></div>{error&&<p className="os-error os-chat-status">{error}</p>}{notice&&<p className="os-chat-status">{notice}</p>}<div className="os-messages os-full-messages">{messages===null?<p>{busy?"Caricamento…":"Impossibile caricare i messaggi. Riprova con Aggiorna."}</p>:messages.length?messages.map(m=><article key={m.id} className={"os-bubble "+(m.sender===user?.id?"mine":"")}><strong>{m.person?.name}</strong>{m.media_path&&<ChatMedia message={m}/>}<p>{m.body}</p><small>{socialDate(m.created_at)}</small>{m.deleted_for_all_at&&<small>Eliminato per tutti dall'autore</small>}{m.hidden?<small>Rimosso dalla moderazione</small>:<button disabled={!valid||busy} onClick={()=>run("admin_hide_message",{id:m.id,reason},async()=>setMessages(await social("admin_read",{id:thread.id,reason})))}>Rimuovi messaggio</button>}</article>):<p>Nessun messaggio.</p>}</div></section></SocialModal>}
   <div className="os-card os-pad os-stack"><div className="os-row os-between"><h3>Segnalazioni aperte ({reports.length})</h3><button onClick={()=>loadReports().catch(e=>setError(e.message))}>Aggiorna</button></div>{reports.map(r=><article key={r.id} className="os-card os-pad os-stack"><strong>{r.reporter?.name} · {r.kind==="post"?"Post":r.kind==="comment"?"Commento":"Messaggio"}</strong><p>{r.reason}</p><small>{socialDate(r.created_at)}</small><div className="os-row os-wrap"><button disabled={!valid||busy} onClick={()=>run("admin_report_detail",{id:r.id,reason},async x=>{if(x.photo){const {data}=await supabase.storage.from("orchidea-social").createSignedUrl(x.photo,300);x.photo_url=data?.signedUrl}setReports(rows=>rows.map(y=>y.id===r.id?{...y,detail:x}:y))})}>Esamina contenuto</button><button disabled={!valid||busy||!r.detail} onClick={()=>run("admin_hide_"+r.kind,{id:r.target,reason},()=>setNotice("Contenuto rimosso."))}>Rimuovi contenuto</button><button disabled={!valid||busy} onClick={()=>run("admin_resolve_report",{id:r.id,reason},loadReports)}>Chiudi segnalazione</button></div>{r.detail&&<div className="os-card os-pad"><p>{r.detail.body||"Contenuto senza testo"}</p>{r.detail.media_path&&<ChatMedia message={r.detail}/>} {r.detail.photo_url&&<img className="os-photo" src={r.detail.photo_url} alt="Foto segnalata"/>}</div>}</article>)}{!reports.length&&<p className="os-muted">Nessuna segnalazione aperta.</p>}</div>
 </div>
}
