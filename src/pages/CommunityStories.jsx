
import {useEffect,useRef,useState} from "react";
import SocialModal,{PhotoPicker} from "../components/SocialModal.jsx";
import {supabase} from "../lib/supabaseClient.js";
import {uploadSocialPhoto,socialDate} from "../lib/communitySocial.js";
import {createProfilePhotoSignedUrl} from "../lib/profilePhoto.js";

async function storyAction(action,data={}){
 const {data:result,error}=await supabase.rpc("orchidea_story_action",{p_action:action,p_data:data});
 if(error)throw new Error(error.message);return result;
}
function Avatar({person}){const [url,setUrl]=useState("");useEffect(()=>{let alive=true;setUrl("");if(person?.photo)createProfilePhotoSignedUrl(person.photo).then(u=>{if(alive)setUrl(u)});return()=>{alive=false}},[person?.photo]);return <span className="os-story-avatar">{url?<img src={url} alt=""/>:(person?.name||"O").slice(0,1).toUpperCase()}</span>}
export function StoryComposer({onClose,onPublished}){
 const inputRef=useRef(null);
 const [file,setFile]=useState(null),[caption,setCaption]=useState(""),[url,setUrl]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{if(!file){setUrl("");return}const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u)},[file]);
 async function publish(e){e.preventDefault();if(!file||busy)return;setBusy(true);setError("");let path;try{path=await uploadSocialPhoto(file,{story:true});await storyAction("publish",{photo:path,caption});path=null;onPublished()}catch(e){if(path)await supabase.storage.from("orchidea-social").remove([path]).catch(()=>{});setError(e.message)}finally{setBusy(false)}}
 return <SocialModal onClose={onClose} busy={busy} label="Nuova storia"><form className="os-sheet os-card os-pad os-stack os-composer" onSubmit={publish}><div className="os-row os-between"><h3>Nuova storia</h3><button type="button" disabled={busy} onClick={onClose}>×</button></div><div className="os-composer-scroll os-stack"><small>La tua foto sarà visibile per 24 ore.</small><PhotoPicker inputRef={inputRef} file={file} onChange={setFile} busy={busy} label="Aggiungi una foto"/>{url&&<img className="os-story-preview" src={url} alt="Anteprima storia"/>}<textarea value={caption} maxLength={300} onChange={e=>setCaption(e.target.value)} placeholder="Aggiungi una didascalia (facoltativa)"/>{error&&<p className="os-error">{error}</p>}</div><button className="os-primary os-publish-action" disabled={busy||!file}>{busy?"Pubblicazione…":"Condividi storia"}</button></form></SocialModal>
}
function Viewer({stories,index,setIndex,me,onClose,onRefresh,onCreate,onChat}){
 const story=stories[index], [url,setUrl]=useState(""),[error,setError]=useState(""),[views,setViews]=useState(null),[busy,setBusy]=useState(false);
 const own=story?.author===me.id;
 useEffect(()=>{let alive=true;setUrl("");setViews(null);setError("");if(!story)return;
 const expires=Date.parse(story.expires_at);if(expires<=Date.now()){onClose();return}const timer=setTimeout(onClose,Math.max(1,expires-Date.now()));
 async function load(){try{const {data,error}=await supabase.storage.from("orchidea-social").createSignedUrl(story.photo,Math.max(1,Math.min(60,Math.floor((expires-Date.now())/1000))));if(error)throw error;if(!alive)return;setUrl(data.signedUrl)}catch(e){if(alive)setError(e.message)}}load();return()=>{alive=false;clearTimeout(timer)}},[story?.id]);
 useEffect(()=>{function key(e){if(e.key==="Escape")onClose();if(e.key==="ArrowRight"&&index<stories.length-1)setIndex(index+1);if(e.key==="ArrowLeft"&&index>0)setIndex(index-1)}document.addEventListener("keydown",key);return()=>document.removeEventListener("keydown",key)},[index,stories.length]);
 if(!story)return null;
 async function seen(){try{await storyAction("view",{id:story.id});onRefresh()}catch(e){setError(e.message)}}
 async function showViews(){try{setViews(await storyAction("views",{id:story.id}))}catch(e){setError(e.message)}}
 async function remove(){if(busy||!window.confirm("Eliminare questa storia?"))return;setBusy(true);try{await storyAction("delete",{id:story.id});onClose();onRefresh()}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <SocialModal story onClose={onClose} label="Storia"><div className="os-story-viewer"><div className="os-story-progress">{stories.map((s,i)=><span key={s.id} className={i<=index?"seen":""}/>)}</div><header className="os-row"><Avatar person={story.person}/><div className="os-grow"><strong>{story.person?.name}</strong><small>{socialDate(story.created_at)}</small></div><button aria-label="Chiudi storia" onClick={onClose}>×</button></header><div className="os-story-media">{url?<img key={story.id} src={url} alt="Storia" onLoad={seen} onError={()=>setError("Immagine non disponibile")}/>:<p>{error||"Caricamento…"}</p>}{story.caption&&<p className="os-story-caption">{story.caption}</p>}<button className="os-story-prev" aria-label="Storia precedente" disabled={index===0} onClick={()=>setIndex(index-1)}>‹</button><button className="os-story-next" aria-label="Storia successiva" onClick={()=>index<stories.length-1?setIndex(index+1):onClose()}>›</button></div>{error&&<p role="alert" className="os-error">{error}</p>}{own?<div className="os-row os-wrap"><button onClick={showViews}>◉ Visualizzazioni {story.views??0}</button><button onClick={()=>{onClose();onCreate()}}>＋ Aggiungi</button><button onClick={remove} disabled={busy}>Elimina</button></div>:<button onClick={()=>{onClose();onChat?.(story.author)}}>✉ Scrivi a {story.person?.name?.split(" ")[0]||"questa persona"}</button>}{views!==null&&<div className="os-story-view-list"><div className="os-row os-between"><strong>{views.length} visualizzazioni</strong><button onClick={()=>setViews(null)}>×</button></div>{views.map(v=><div key={v.person?.id} className="os-row"><Avatar person={v.person}/><span className="os-grow">{v.person?.name}</span><small>{socialDate(v.viewed_at)}</small></div>)}{!views.length&&<p>Nessuna visualizzazione.</p>}</div>}</div></SocialModal>
}
export function StoryStrip({me,version,onCreate,onChat}){
 const [rows,setRows]=useState([]),[error,setError]=useState(""),[opened,setOpened]=useState(null),[index,setIndex]=useState(0);
 async function refresh(){try{setRows(await storyAction("list"));setError("")}catch(e){setError(e.message)}}
 useEffect(()=>{refresh();const id=setInterval(refresh,30000);return()=>clearInterval(id)},[version]);
 const groups=[...new Set(rows.map(s=>s.author))].map(id=>({id,stories:rows.filter(s=>s.author===id&&Date.parse(s.expires_at)>Date.now()).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))})).filter(g=>g.stories.length);
 const own=groups.find(g=>g.id===me.id),others=groups.filter(g=>g.id!==me.id).sort((a,b)=>Number(a.stories.every(s=>s.seen))-Number(b.stories.every(s=>s.seen)));
 function open(group){setOpened(group.stories);const first=group.stories.findIndex(s=>!s.seen);setIndex(first<0?0:first)}
 return <><div className="os-story-strip">{me.public&&<div className="os-story-item"><button className={"os-story-ring "+(own?"unseen":"own")} onClick={()=>own?open(own):onCreate()} aria-label="La tua storia"><Avatar person={own?.stories[0]?.person||me.person}/><span className="os-story-add" onClick={e=>{e.stopPropagation();onCreate()}}>+</span></button><span>La tua storia</span></div>}{others.map(g=><div className="os-story-item" key={g.id}><button className={"os-story-ring "+(g.stories.every(s=>s.seen)?"seen":"unseen")} onClick={()=>open(g)} aria-label={"Storia di "+g.stories[0].person?.name}><Avatar person={g.stories[0].person}/></button><span>{g.stories[0].person?.name}</span></div>)}{!me.public&&!others.length&&<small>Nessuna storia disponibile</small>}</div>{error&&<small className="os-error">{error}</small>}{opened&&<Viewer stories={opened} index={index} setIndex={setIndex} me={me} onClose={()=>setOpened(null)} onRefresh={refresh} onCreate={onCreate} onChat={onChat}/>}</>
}
