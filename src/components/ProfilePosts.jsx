import {useEffect,useRef,useState} from "react";
import {supabase} from "../lib/supabaseClient.js";
import {social} from "../lib/communitySocial.js";
import {Post} from "../pages/CommunitySocial.jsx";
import SocialModal from "./SocialModal.jsx";
import "../styles/communitySocial.css";
import {useSocialMedia} from "../lib/useSocialMedia.js";
import {preparePosts,warmMedia,rememberDimensions} from "../lib/socialMediaCache.js";

function Tile({post,onClick}) {
 const {url}=useSocialMedia("orchidea-social",post.photo);
 return <button className="os-profile-tile" onPointerEnter={()=>warmMedia("orchidea-social",post.photo)} onPointerDown={()=>warmMedia("orchidea-social",post.photo)} onFocus={()=>warmMedia("orchidea-social",post.photo)} onClick={onClick} aria-label={post.event_title||post.body?.slice(0,80)||"Apri pubblicazione"}>{url?<img src={url} loading="lazy" decoding="async" alt="" onLoad={e=>rememberDimensions("orchidea-social",post.photo,e.currentTarget)}/>:<span className="os-profile-tile-text">{post.event_key?<><small>INVITO</small>{post.event_title}</>:post.photo?"▧":post.body}</span>}{post.event_key&&url&&<span className="os-profile-invite-badge">▦</span>}<span className="os-profile-tile-stats">♡ {post.likes} · ▤ {post.comments}</span></button>
}
export default function ProfilePosts({personId=null,own=false}){
 const [rows,setRows]=useState([]),[me,setMe]=useState(null),[selected,setSelected]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[more,setMore]=useState(false);
 const limit=useRef(24),version=useRef(0);
 async function refresh(){const id=++version.current;const pages=await Promise.all(Array.from({length:Math.ceil(limit.current/24)},(_,i)=>supabase.rpc("orchidea_profile_posts",{p_person:personId,p_offset:i*24})));if(id!==version.current)return;for(const p of pages)if(p.error)throw new Error(p.error.message);const all=pages.flatMap(p=>p.data||[]);const next=[...new Map(all.map(p=>[p.id,p])).values()];preparePosts(next,9);setRows(next);setMore((pages.at(-1)?.data||[]).length===24)}
 useEffect(()=>{let alive=true;limit.current=24;setRows([]);setSelected(null);setError("");setLoading(true);Promise.all([social("me"),refresh()]).then(([a])=>{if(alive)setMe(a)}).catch(e=>{if(alive)setError(e.message)}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false;version.current++}},[personId]);
 const post=rows.find(p=>p.id===selected);
 return <section className="os-feed os-profile-posts"><div className="os-profile-posts-head"><h3>▦ {own?"Le tue pubblicazioni":"Pubblicazioni"}</h3>{rows.length>0&&<small>{rows.length}{more?"+":""} post</small>}</div>{error&&<p className="os-error">{error}</p>}{loading?<small>Caricamento…</small>:!rows.length&&!error?<div className="os-profile-empty">Nessuna pubblicazione.</div>:<div className="os-profile-grid">{rows.map(p=><Tile key={p.id} post={p} onClick={()=>setSelected(p.id)}/>)}</div>}{more&&<button onClick={()=>{limit.current+=24;refresh().catch(e=>setError(e.message))}}>Mostra altri</button>}{post&&me&&<SocialModal label="Pubblicazione" onClose={()=>setSelected(null)}><div className="os-sheet os-card os-stack os-post-detail"><div className="os-row os-between"><h3>Pubblicazione</h3><button onClick={()=>setSelected(null)} aria-label="Chiudi">×</button></div><div className="os-post-detail-scroll"><Post post={post} me={me} refresh={refresh} eager/></div></div></SocialModal>}</section>
}
