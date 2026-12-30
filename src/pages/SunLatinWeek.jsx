import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useOutletContext } from "react-router-dom";
import { supabase } from "../lib/supabaseClient.js";
import { jitter, retryDelay, timedQuery } from "../lib/resilience.js";
import "./SunLatinWeek.css";

const DAYS = ["Venerdì", "Sabato", "Domenica", "Lunedì"];
const THEMES = DAYS.slice(0, 3);
const PLACES = [
  [14,"Ingresso Sun Latin Week","Servizi",65.5,5.3],
  [1,"Ingresso secondario (dopo check-in)","Servizi",96.7,62.2],
  [2,"Residenza Torre","Camere",83.0,62.3],
  [3,"Reception · La Rotonda","Servizi",81.2,67.6],
  [4,"Residenza Alì · Sala Oasis","Camere",75.1,65.3],
  [5,"Chiringuito · Sala Road","Stage e serate",86.9,72.5],
  [6,"Ristorante La Veranda","Servizi",68.3,67.1],
  [7,"Spiaggia Sun Latin Week","Relax",80.5,77.4],
  [8,"Residenza Pineta","Camere",67.5,46.6],
  [9,"Residenza Mimosa","Camere",65.4,55.6],
  [10,"Residenza Terrazza","Camere",52.5,52.4],
  [11,"Residenza Tamerici","Camere",59.9,64.5],
  [12,"Disco · Sala Mirage","Stage e serate",91.7,38.0],
  [13,"Disco 2 · Sala Sahara","Stage e serate",58.1,21.5],
  [15,"Minigolf","Relax",49.7,19.8],
  [16,"Piscina","Relax",35.4,16.7],
  [17,"Campi Beach Volley","Relax",45.1,38.2],
  [18,"Beach bar","Relax",26.7,33.8],
  [19,"Parcheggio","Servizi",78.5,38.5],
].map(([id,name,category,x,y])=>({id,name,category,x,y}));
const CATEGORIES = ["Tutti","Camere","Stage e serate","Relax","Servizi"];

function iconPath(name) {
  switch(name) {
    case "sun": return <><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M19.1 4.9l-1.5 1.5M6.4 17.6l-1.5 1.5"/></>;
    case "room": return <><path d="M3 18V7m18 11v-7a2 2 0 0 0-2-2H8v6m-5 0h18m-18 3v2m18-2v2"/><path d="M3 12h5"/></>;
    case "calendar": return <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/></>;
    case "party": return <><path d="m12 2 2.8 7.2 7.2 2.8-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8L12 2Z"/><path d="M19 3v4m-2-2h4"/></>;
    case "pin": return <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>;
    case "chat": return <path d="M21 11.4a8.8 8.8 0 0 1-9 8.6 9.5 9.5 0 0 1-3.5-.7L3 21l1.7-5A8.4 8.4 0 0 1 3 11.4 8.8 8.8 0 0 1 12 3a8.8 8.8 0 0 1 9 8.4Z"/>;
    case "arrow": return <path d="M4 12h15m-6-6 6 6-6 6"/>;
    case "back": return <path d="M20 12H5m6-6-6 6 6 6"/>;
    case "send": return <><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></>;
    default: return <circle cx="12" cy="12" r="8"/>;
  }
}
function Icon({name,size=22}) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPath(name)}</svg>; }
async function request(op,payload={}) {
  const {data,error}=await timedQuery(supabase.rpc("orchidea_slw_experience",{p_op:op,p_payload:payload}),15000);
  if(error) throw error;
  return data;
}
const errText = (err, fallback="Connessione instabile. Riprova tra poco.") => err?.code==="42501" ? "Questa sezione non è disponibile per il tuo account." : fallback;
const roomLabel=r=>r?.beds===1?"Singola":r?.beds===2?("Doppia"+(r.room_type==="superior"?" Superior":r.room_type==="basic"?" Basic":"")):r?.beds===3?"Tripla":r?.beds===4?"Quadrupla":r?.beds+" posti";
const initials=name=>String(name||"").split(/\s+/).filter(Boolean).slice(0,2).map(s=>s[0].toUpperCase()).join("");
const dateLabel=date=>new Intl.DateTimeFormat("it-IT",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Rome"}).format(new Date(date));
const mapRoom = hotel => {
  const h=String(hotel||"").toLocaleLowerCase("it").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  if(/\bali\b|\balu\b/.test(h))return 4;
  for(const [name,id] of [["torre",2],["pineta",8],["mimosa",9],["terrazza",10],["tamerici",11]])if(h.includes(name))return id;
  return null;
};
function PanelTitle({icon,title,sub,children}) { return <div className="slw-panel-title"><span className="slw-icon"><Icon name={icon}/></span><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>{children}</div>; }
function ErrorLine({message,onRetry}) { return message?<div className="slw-error" role="alert">{message}{onRetry&&<button type="button" className="slw-text-button" onClick={onRetry}>Riprova</button>}</div>:null; }
function useDashboard() {
  const [data,setData]=useState(null), [error,setError]=useState(""), [loading,setLoading]=useState(true), [attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);setError("");request("dashboard").then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(errText(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[attempt]);
  return {data,error,loading,reload:()=>setAttempt(a=>a+1),setData};
}
function Intro({preview,admin}) {
  return <section className="slw-hero">
    <div className="slw-sunset" aria-hidden="true"/><div className="slw-horizon" aria-hidden="true"/>
    <div className="slw-hero-top"><span className="slw-year"><Icon name="sun" size={17}/> ORCHIDEA ON TOUR · 2027</span>{preview&&<span className="slw-preview">Anteprima solo per te</span>}</div>
    <div className="slw-hero-content"><p>IL TUO WEEKEND LATINO</p><h1><span>SUN LATIN</span><br/>WEEK<span className="slw-hero-dot">.</span></h1><p>Musica, ballo e amici. Tutto quello che ti serve, in un unico posto.</p></div>
    <div className="slw-hero-bottom"><span>VERVE TORRE MARINA</span>{admin&&<Link className="slw-manage" to="/admin/sun-latin-week">Gestione SLW <Icon name="arrow" size={15}/></Link>}</div>
  </section>;
}
function RoomCard({room,onChat,onMap}) {
  return <section className="slw-panel slw-room" id="slw-room">
    <PanelTitle icon="room" title="La tua camera" sub={room?"La tua squadra per il weekend":null}/>
    {room?<><div className="slw-hotel"><span>STRUTTURA</span><strong>{room.hotel||"Da assegnare"}</strong><small>{roomLabel(room)} · {room.members.length}/{room.beds} ospiti</small></div>
      <div className="slw-members">{room.members.map((m,i)=><div className="slw-member" key={i}><span className="slw-avatar" style={{"--avatar-hue":(i*53+280)%360}}>{initials(m.name)}</span><strong>{m.name}</strong>{m.mine&&<span className="slw-you">Tu</span>}</div>)}</div>
      <button className="slw-button slw-button-pink" onClick={onChat}><Icon name="chat"/> Chatta con la tua camera <Icon name="arrow" size={18}/></button>{mapRoom(room.hotel)&&<button className="slw-text-button" onClick={onMap}><Icon name="pin" size={18}/> Mostra la struttura sulla mappa</button>}
    </>:<div className="slw-empty"><Icon name="room" size={32}/><strong>La tua camera arriverà qui</strong><p>Non risulta ancora assegnata al tuo account.</p></div>}
  </section>
}
function ThemesCard({themes}) {
  const [open,setOpen]=useState(false);
  return <section className="slw-panel slw-themes" id="slw-themes"><PanelTitle icon="party" title="Temi delle serate" sub="Prepara il tuo outfit"/>
    {THEMES.map((day,i)=><div key={day} className={"slw-theme-row slw-theme-"+i}><span className="slw-theme-day">{day.slice(0,3).toUpperCase()}</span><div><span>{day}</span><strong>{themes?.[day]?.title||"Coming soon"}</strong></div><Icon name="party" size={19}/></div>)}
    <button className="slw-button slw-button-outline" onClick={()=>setOpen(!open)} aria-expanded={open}>{open?"Nascondi dettagli":"Scopri di più"} <Icon name="arrow" size={17}/></button>
    {open&&<div className="slw-theme-details">{THEMES.map(day=><div key={day}><strong>{day}</strong><p>{themes?.[day]?.detail||"Il dress code sarà annunciato appena disponibile."}</p></div>)}</div>}
  </section>
}
function ProgramCard({program,userId}) {
  const [day,setDay]=useState("Tutti"),[onlyFav,setOnlyFav]=useState(false);
  const favoriteKey="slw27-favorites-"+userId;
  const [favorites,setFavorites]=useState(()=>{try{return JSON.parse(localStorage.getItem(favoriteKey)||"[]")}catch{return []}});
  const toggle=id=>setFavorites(prev=>{const next=prev.includes(id)?prev.filter(x=>x!==id):[...prev,id];try{localStorage.setItem(favoriteKey,JSON.stringify(next))}catch{}return next});
  const sorted=useMemo(()=>program.map((p,i)=>({...p,key:p.id||[p.day,p.time,p.title,p.location,i].join("|")})).sort((a,b)=>DAYS.indexOf(a.day)-DAYS.indexOf(b.day)||a.time.localeCompare(b.time)),[program]);
  const filtered=sorted.filter(p=>(day==="Tutti"||p.day===day)&&(!onlyFav||favorites.includes(p.key)));
  return <section className="slw-panel slw-program" id="slw-program"><PanelTitle icon="calendar" title="Calendario stage" sub="Organizza le tue giornate"/>
    {!program.length?<div className="slw-coming"><span className="slw-coming-icon"><Icon name="calendar" size={30}/></span><div><span>COMING SOON</span><h3>Il programma sta arrivando</h3><p>Stage, insegnanti, orari e sale saranno disponibili qui appena confermati.</p></div></div>:
      <><div className="slw-chips" aria-label="Filtra gli stage">{["Tutti",...DAYS].filter(d=>d==="Tutti"||program.some(p=>p.day===d)).map(d=><button key={d} className={day===d?"active":""} onClick={()=>setDay(d)}>{d}</button>)}<button className={onlyFav?"active":""} onClick={()=>setOnlyFav(!onlyFav)}>♡ Preferiti</button></div>
      {filtered.length?filtered.map(p=><article className="slw-stage-item" key={p.key}><div className="slw-stage-time"><small>{p.day.slice(0,3)}</small><b>{p.time}</b></div><div><strong>{p.title}</strong><p>{[p.style,p.teacher,p.location].filter(Boolean).join(" · ")}</p></div><button className="slw-heart" aria-label={favorites.includes(p.key)?"Rimuovi dai preferiti":"Aggiungi ai preferiti"} aria-pressed={favorites.includes(p.key)} onClick={()=>toggle(p.key)}>{favorites.includes(p.key)?"♥":"♡"}</button></article>):<p className="slw-muted">Nessuno stage in questa selezione.</p>}</>}
  </section>;
}
function ResortMap({hotel,selected,setSelected}) {
  const [category,setCategory]=useState("Tutti"),[zoom,setZoom]=useState(false),[search,setSearch]=useState("");
  const focus=PLACES.find(p=>p.id===selected), own=mapRoom(hotel);
  const list=PLACES.filter(p=>(category==="Tutti"||category===p.category)&&p.name.toLowerCase().includes(search.toLowerCase().trim()));
  return <section className="slw-panel slw-map" id="slw-map"><PanelTitle icon="pin" title="Esplora il villaggio" sub="Tocca una zona della mappa per scoprirla"/>
    <div className="slw-map-toolbar"><button className="slw-text-button" onClick={()=>setZoom(!zoom)}>{zoom?"− Riduci mappa":"+ Ingrandisci mappa"}</button>{own&&<button className="slw-text-button" onClick={()=>{setCategory("Tutti");setSearch("");setSelected(own)}}><Icon name="room" size={16}/> La mia struttura</button>}</div>
    <div className={"slw-map-scroll "+(zoom?"zoom":"")}><div className="slw-map-image"><img src="/assets/slw27-map.webp" alt="Mappa illustrata Verve Torre Marina con numerazione dei 19 luoghi" loading="lazy" decoding="async" width="1578" height="996"/>{PLACES.map(p=><button key={p.id} style={{left:p.x+"%",top:p.y+"%"}} onClick={()=>setSelected(p.id)} className={"slw-pin "+(selected===p.id?"selected ":"")+(own===p.id?"own":"")} title={p.name} aria-label={p.name} aria-pressed={selected===p.id}>{p.id}</button>)}</div></div>
    {focus&&<div className="slw-map-selected" role="status"><span className="slw-map-number">{focus.id}</span><div><b>{focus.name}</b><p>{focus.category}{own===focus.id?" · La tua struttura":""}</p></div><button type="button" aria-label="Cancella selezione" onClick={()=>setSelected(null)}>×</button></div>}
    {hotel&&!own&&<p className="slw-muted">La tua struttura non è identificata in questa planimetria. Puoi comunque esplorare il villaggio.</p>}
    <div className="slw-chips">{CATEGORIES.map(c=><button key={c} className={category===c?"active":""} onClick={()=>setCategory(c)}>{c}</button>)}</div>
    <input className="slw-search" placeholder="Cerca piscina, sala, reception…" aria-label="Cerca un luogo della mappa" value={search} onChange={e=>setSearch(e.target.value)}/>
    <div className="slw-place-list">{list.map(p=><button key={p.id} onClick={()=>setSelected(p.id)} className={selected===p.id?"active":""}><span>{p.id}</span><strong>{p.name}</strong><Icon name="arrow" size={16}/></button>)}{!list.length&&<p className="slw-muted">Nessun luogo trovato.</p>}</div>
  </section>
}
function RoomChat({room,admin=false,onClose}) {
  const [messages,setMessages]=useState([]),[draft,setDraft]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(true),[sending,setSending]=useState(false),[older,setOlder]=useState(true),[loadingOlder,setLoadingOlder]=useState(false);
  const alive=useRef(true), busy=useRef(false), nonce=useRef(null), scroll=useRef(null), scrollNext=useRef(true), latest=useRef([]), writing=useRef(false);
  const op=admin?"admin_chat":"chat";
  const merge=useCallback(rows=>setMessages(prev=>{const map=new Map(prev.map(m=>[String(m.id),m]));for(const m of rows){const key=String(m.id);if(!map.get(key)?.removed||m.removed)map.set(key,m);}const next=[...map.values()].sort((a,b)=>Number(a.id)-Number(b.id));latest.current=next;return next}),[]);
  const refresh=useCallback(async()=>{if(busy.current||!alive.current)return;busy.current=true;try{const rows=await request(op,{room_id:room.id});if(!alive.current)return;const el=scroll.current;scrollNext.current=!latest.current.length||!el||el.scrollHeight-el.scrollTop-el.clientHeight<100;merge(rows);if(!latest.current.length||rows.length<60)setOlder(false);setError("");}catch(e){if(alive.current)setError(errText(e));throw e}finally{busy.current=false;if(alive.current)setLoading(false)}},[op,room.id,merge]);
  useEffect(()=>{alive.current=true;let timer,stopped=false,failures=0;async function run(){if(stopped||document.visibilityState!=="visible")return;try{await refresh();failures=0}catch{failures++}if(!stopped)timer=setTimeout(run,failures?retryDelay(failures,6000):jitter(15000,6000))}function visible(){clearTimeout(timer);if(document.visibilityState==="visible")timer=setTimeout(run,500)}run();document.addEventListener("visibilitychange",visible);return()=>{alive.current=false;stopped=true;clearTimeout(timer);document.removeEventListener("visibilitychange",visible)}},[refresh]);
  useEffect(()=>{if(scrollNext.current&&scroll.current){scroll.current.scrollTop=scroll.current.scrollHeight;scrollNext.current=false}},[messages]);
  async function send(e){e.preventDefault();const body=draft.trim();if(!body||writing.current)return;writing.current=true;setSending(true);setError("");if(!nonce.current||nonce.current.body!==body)nonce.current={body,value:crypto.randomUUID()};try{const row=await request("send",{room_id:room.id,body,nonce:nonce.current.value});if(!alive.current)return;scrollNext.current=true;merge([row]);setDraft("");nonce.current=null;}catch(e){if(alive.current)setError(errText(e,"Invio non confermato. Il messaggio resta qui: riprova."))}finally{writing.current=false;if(alive.current)setSending(false)}}
  async function earlier(){if(!messages.length||loadingOlder)return;setLoadingOlder(true);try{const rows=await request(op,{room_id:room.id,before:messages[0].id});if(!alive.current)return;merge(rows);setOlder(rows.length===60)}catch(e){if(alive.current)setError(errText(e))}finally{if(alive.current)setLoadingOlder(false)}}
  async function remove(m){if(!window.confirm("Rimuovere questo messaggio dalla conversazione?"))return;try{await request("moderate",{room_id:room.id,id:m.id});if(alive.current)merge([{...m,body:"",removed:true}])}catch(e){if(alive.current)setError(errText(e,"Impossibile rimuovere il messaggio."))}}
  return <section className="slw-panel slw-chat" id="slw-chat"><PanelTitle icon="chat" title={admin?"Conversazione camera":"Chat della camera"} sub={room.hotel}><button className="slw-close" onClick={onClose} aria-label="Chiudi chat">×</button></PanelTitle>
    <ErrorLine message={error} onRetry={()=>refresh().catch(()=>{})}/>
    <div className="slw-messages" ref={scroll} role="log" aria-label="Messaggi della camera">
      {older&&messages.length>0&&<button className="slw-text-button" onClick={earlier} disabled={loadingOlder}>{loadingOlder?"Caricamento…":"Carica messaggi precedenti"}</button>}
      {loading?<p className="slw-muted" role="status">Caricamento conversazione…</p>:!messages.length?<div className="slw-empty"><Icon name="chat" size={35}/><strong>{admin?"Nessun messaggio":"Inizia la conversazione!"}</strong><p>{admin?"La cronologia comparirà qui.":"Organizzatevi per il viaggio, gli outfit e gli stage."}</p></div>:messages.map(m=><article key={m.id} className={"slw-message "+(m.mine&&!admin?"mine":"")}><div><b>{m.mine&&!admin?"Tu":m.name}</b><time>{dateLabel(m.created_at)}</time></div><p>{m.removed?<em>Messaggio rimosso</em>:m.body}</p>{admin&&!m.removed&&<button className="slw-text-button slw-remove" onClick={()=>remove(m)}>Rimuovi</button>}</article>)}
    </div>
    {!admin&&<form className="slw-composer" onSubmit={send}><textarea aria-label="Scrivi un messaggio" placeholder="Scrivi un messaggio…" rows={2} maxLength={2000} value={draft} onChange={e=>{setDraft(e.target.value);if(nonce.current?.body!==e.target.value.trim())nonce.current=null}} disabled={sending}/><button type="submit" className="slw-send" aria-label="Invia messaggio" disabled={sending||!draft.trim()}><Icon name="send"/></button></form>}
  </section>
}
function Experience({access,userId}) {
  const {data,error,loading,reload}=useDashboard();
  const [selected,setSelected]=useState(null),[chat,setChat]=useState(false);
  const go=id=>setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"}),50);
  if(error&&!data)return <div className="slw"><Intro preview={access.preview} admin={false}/><ErrorLine message={error} onRetry={reload}/></div>;
  if(!data)return <div className="slw"><Intro preview={access.preview} admin={false}/><div className="slw-panel" role="status">{loading?"Prepariamo la tua esperienza…":"Nessun dato disponibile."}</div></div>;
  return <div className="slw"><Intro preview={data.access.preview} admin={data.access.admin}/>
    <div className="slw-shortcuts">{[["room","Camera","slw-room"],["calendar","Stage","slw-program"],["party","Serate","slw-themes"],["pin","Mappa","slw-map"]].map(([icon,label,id])=><button key={id} onClick={()=>go(id)}><span><Icon name={icon}/></span>{label}</button>)}</div>
    {data.announcement&&<div className="slw-announcement"><Icon name="sun"/><div><strong>Avviso Orchidea</strong><p>{data.announcement}</p></div></div>}
    <div className="slw-grid"><RoomCard room={data.room} onChat={()=>{setChat(true);go("slw-chat")}} onMap={()=>{setSelected(mapRoom(data.room?.hotel));go("slw-map")}}/><ThemesCard themes={data.themes}/></div>
    {chat&&data.room&&<RoomChat key={data.room.id} room={data.room} onClose={()=>{setChat(false);go("slw-room")}}/>}
    <ProgramCard key={userId} program={data.program||[]} userId={userId}/>
    <ResortMap hotel={data.room?.hotel} selected={selected} setSelected={setSelected}/>
  </div>
}
export default function SunLatinWeek() {
  const {slwAccess,sessionUser}=useOutletContext()||{};
  if(!slwAccess?.allowed)return <Navigate to="/" replace/>;
  return <Experience key={sessionUser?.id} access={slwAccess} userId={sessionUser?.id}/>;
}
function AdminEditor({data,onSaved}) {
  const [program,setProgram]=useState(data.program||[]),[themes,setThemes]=useState(data.themes||{}),[announcement,setAnnouncement]=useState(data.announcement||""),[revision,setRevision]=useState(data.revision),[saving,setSaving]=useState(false),[status,setStatus]=useState("");
  const patchStage=(i,k,v)=>setProgram(prev=>prev.map((p,j)=>j===i?{...p,[k]:v}:p));
  const patchTheme=(day,k,v)=>setThemes(prev=>({...prev,[day]:{...prev[day],[k]:v}}));
  async function save(e){e.preventDefault();setSaving(true);setStatus("");try{const result=await request("save_content",{program,themes,announcement,revision});setRevision(result.revision);setStatus("Modifiche salvate.");onSaved?.()}catch(e){setStatus(e?.message||"Salvataggio non riuscito.")}finally{setSaving(false)}}
  return <form className="slw-panel slw-admin-form" onSubmit={save}><PanelTitle icon="calendar" title="Contenuti del weekend" sub="Le sezioni non compilate restano Coming soon"/>
    <label>Avviso agli allievi<textarea maxLength={1500} placeholder="Informazioni importanti sul weekend (facoltativo)" value={announcement} onChange={e=>setAnnouncement(e.target.value)} rows={3}/></label>
    <h3>Temi delle serate</h3>{THEMES.map(day=><div className="slw-edit-block" key={day}><strong>{day}</strong><label>Tema<input maxLength={100} value={themes[day]?.title||""} placeholder="Coming soon" onChange={e=>patchTheme(day,"title",e.target.value)}/></label><label>Dettagli e dress code<textarea rows={2} maxLength={500} value={themes[day]?.detail||""} onChange={e=>patchTheme(day,"detail",e.target.value)}/></label></div>)}
    <h3>Calendario stage</h3>{program.map((p,i)=><div className="slw-edit-block" key={p.id||i}><div className="slw-edit-top"><strong>Stage {i+1}</strong><button type="button" className="slw-text-button" onClick={()=>setProgram(prev=>prev.filter((_,j)=>j!==i))}>Elimina</button></div><div className="slw-edit-grid"><label>Giorno<select value={p.day} onChange={e=>patchStage(i,"day",e.target.value)}>{DAYS.map(d=><option key={d}>{d}</option>)}</select></label><label>Ora<input type="time" required value={p.time} onChange={e=>patchStage(i,"time",e.target.value)}/></label></div><label>Titolo<input required maxLength={120} value={p.title} onChange={e=>patchStage(i,"title",e.target.value)}/></label><div className="slw-edit-grid"><label>Stile<input maxLength={50} value={p.style||""} onChange={e=>patchStage(i,"style",e.target.value)}/></label><label>Sala<input maxLength={100} value={p.location||""} onChange={e=>patchStage(i,"location",e.target.value)}/></label></div><label>Insegnanti<input maxLength={100} value={p.teacher||""} onChange={e=>patchStage(i,"teacher",e.target.value)}/></label></div>)}
    <button type="button" className="slw-button slw-button-outline" disabled={program.length>=200} onClick={()=>setProgram(p=>[...p,{id:crypto.randomUUID(),day:"Venerdì",time:"",title:"",style:"",location:"",teacher:""}])}>+ Aggiungi stage</button>
    <button className="slw-button slw-button-pink" type="submit" disabled={saving}>{saving?"Salvataggio…":"Salva contenuti"}</button>{status&&<p role="status" className="slw-muted">{status}</p>}
  </form>
}
function AdminExperience() {
  const {data,error,loading,reload}=useDashboard();
  const [tab,setTab]=useState("rooms"),[rooms,setRooms]=useState([]),[roomsError,setRoomsError]=useState(""),[roomsLoading,setRoomsLoading]=useState(false),[selected,setSelected]=useState(null),[filter,setFilter]=useState("");
  const reloadRooms=useCallback(()=>{setRoomsLoading(true);setRoomsError("");request("admin_rooms").then(setRooms).catch(e=>setRoomsError(errText(e))).finally(()=>setRoomsLoading(false))},[]);
  useEffect(()=>{if(data?.access?.admin&&tab==="rooms")reloadRooms()},[data?.access?.admin,tab,reloadRooms]);
  if(!data)return <div className="slw"><ErrorLine message={error} onRetry={reload}/>{loading&&<p role="status">Caricamento gestione…</p>}</div>;
  if(!data?.access?.admin)return <Navigate to="/" replace/>;
  const filtered=rooms.filter(r=>[r.hotel,...r.members].join(" ").toLowerCase().includes(filter.toLowerCase().trim()));
  const room=rooms.find(r=>r.id===selected);
  return <div className="slw slw-admin"><Link className="slw-text-button" to="/sun-latin-week"><Icon name="back" size={18}/> Torna all’anteprima</Link><section className="slw-panel"><PanelTitle icon="sun" title="Gestione Sun Latin Week" sub={data.access.preview?"Anteprima non pubblicata":"Area partecipanti attiva"}/><div className="slw-chips"><button className={tab==="rooms"?"active":""} onClick={()=>setTab("rooms")}>Chat camere</button><button className={tab==="content"?"active":""} onClick={()=>{setTab("content");reload()}}>Programma e serate</button></div></section>
    {tab==="rooms"?<><section className="slw-panel"><PanelTitle icon="chat" title="Conversazioni" sub={rooms.length+" camere"}><button type="button" className="slw-text-button" onClick={reloadRooms} disabled={roomsLoading}>Aggiorna</button></PanelTitle><input className="slw-search" value={filter} placeholder="Cerca camera o partecipante" onChange={e=>setFilter(e.target.value)}/><ErrorLine message={roomsError} onRetry={reloadRooms}/>{roomsLoading&&!rooms.length?<p role="status">Caricamento camere…</p>:<div className="slw-admin-rooms">{filtered.map(r=><button key={r.id} onClick={()=>setSelected(r.id)} className={r.id===selected?"active":""}><div><b>{r.hotel} · {roomLabel(r)}</b><p>{r.members.join(" · ")||"Nessun ospite"}</p><small>{r.message_count} messaggi</small></div><Icon name="arrow"/></button>)}</div>}</section>{room&&<RoomChat key={room.id} admin room={room} onClose={()=>setSelected(null)}/>}</>:loading?<div className="slw-panel" role="status">Caricamento contenuti…</div>:<AdminEditor key={data.revision} data={data}/>}
  </div>
}
export function AdminSunLatinWeek(){
  const {slwAccess,sessionUser}=useOutletContext()||{};
  if(!slwAccess?.allowed||!slwAccess.admin)return <Navigate to="/" replace/>;
  return <AdminExperience key={sessionUser?.id}/>;
}
