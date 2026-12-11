import {supabase} from "./supabaseClient.js";
const cache=new Map(),pending=new Map(),queues=new Map(),warm=new Map();
const TTL=600,MAX=250,MAX_WARM=16;
let generation=0,uid=null;
function reset(){generation++;cache.clear();pending.clear();queues.clear();warm.clear()}
supabase.auth.onAuthStateChange((event,session)=>{const next=session?.user?.id||null;if(event==="SIGNED_OUT"||next!==uid){uid=next;reset()}});
const key=(bucket,path)=>bucket+"\n"+path;
export function cachedMedia(bucket,path){const k=key(bucket,path),item=cache.get(k);if(!item||item.until<=Date.now()){cache.delete(k);return null}return item}
function put(k,value){cache.delete(k);cache.set(k,value);while(cache.size>MAX)cache.delete(cache.keys().next().value)}
async function flush(bucket,group){
 if(queues.get(bucket)===group)queues.delete(bucket);
 const entries=[...group.entries],epoch=group.epoch;
 for(let i=0;i<entries.length;i+=40){
  const batch=entries.slice(i,i+40), paths=batch.map(([path])=>path);
  let rows=[];try{const {data,error}=await supabase.storage.from(bucket).createSignedUrls(paths,TTL);if(!error)rows=data||[]}catch{}
  const urls=new Map(rows.filter(r=>r.path&&r.signedUrl&&!r.error).map(r=>[r.path,r.signedUrl]));
  for(const [path,job] of batch){const k=key(bucket,path),url=epoch===generation?urls.get(path)||"":"";if(url)put(k,{url,until:Date.now()+(TTL-60)*1000});if(pending.get(k)===job.promise)pending.delete(k);job.resolve(url)}
 }
}
export function mediaUrl(bucket,path){
 if(!path)return Promise.resolve("");
 const k=key(bucket,path),existing=cachedMedia(bucket,path);if(existing)return Promise.resolve(existing.url);
 if(pending.has(k))return pending.get(k);
 let resolve;const promise=new Promise(r=>resolve=r);pending.set(k,promise);
 let group=queues.get(bucket);
 if(!group){group={entries:new Map(),epoch:generation};queues.set(bucket,group);queueMicrotask(()=>flush(bucket,group))}
 group.entries.set(path,{resolve,promise});return promise;
}
export function rememberDimensions(bucket,path,img){const item=cachedMedia(bucket,path);if(item&&img.naturalWidth&&img.naturalHeight){item.width=img.naturalWidth;item.height=img.naturalHeight}}
export function warmMedia(bucket,path){
 if(!path||typeof Image==="undefined")return;
 const k=key(bucket,path);
 if(warm.has(k))return;
 const epoch=generation,entry={image:null};warm.set(k,entry);
 while(warm.size>MAX_WARM)warm.delete(warm.keys().next().value);
 mediaUrl(bucket,path).then(url=>{if(!url||epoch!==generation||warm.get(k)!==entry){if(warm.get(k)===entry)warm.delete(k);return}const img=new Image();entry.image=img;img.onload=()=>{rememberDimensions(bucket,path,img);img.decode?.().catch(()=>{})};img.onerror=()=>{if(warm.get(k)===entry)warm.delete(k)};img.src=url});
}
export function preparePosts(posts,preload=6){
 for(const p of posts||[]){if(p.photo)mediaUrl("orchidea-social",p.photo);if(p.person?.photo)mediaUrl("profile-photos",p.person.photo)}
 for(const p of (posts||[]).slice(0,preload)){if(p.photo)warmMedia("orchidea-social",p.photo);if(p.person?.photo)warmMedia("profile-photos",p.person.photo)}
}
