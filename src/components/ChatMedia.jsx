import {useEffect,useState} from "react";
import {supabase} from "../lib/supabaseClient.js";
import {compressImageToWebP} from "../lib/imageCompression.js";
export const CHAT_BUCKET="orchidea-chat-media";
export async function uploadChatMedia(file){
 const video=["video/mp4","video/webm"].includes(file.type);
 if(!video&&!file.type.startsWith("image/"))throw Error("Scegli una foto o un video MP4/WebM.");
 if(file.size>50*1024*1024)throw Error("File troppo grande (massimo 50 MB).");
 const {data:{user},error}=await supabase.auth.getUser();if(error||!user)throw Error("Accedi nuovamente.");
 const blob=video?file:(await compressImageToWebP(file,{maxWidth:1440,maxHeight:1440,quality:.8,targetBytes:240*1024})).blob;
 if(!video&&(blob.type!=="image/webp"||blob.size>300*1024))throw Error("Impossibile elaborare questa foto.");
 const path=user.id+"/"+crypto.randomUUID()+(video?(file.type==="video/mp4"?".mp4":".webm"):".webp");
 const result=await supabase.storage.from(CHAT_BUCKET).upload(path,blob,{contentType:blob.type,upsert:false});if(result.error)throw result.error;
 return {media_path:path,media_kind:video?"video":"photo"};
}
export function ChatMedia({message}){
 const path=message.media_path,kind=message.media_kind;
 const [url,setUrl]=useState(""),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let alive=true;setUrl("");setFailed(false);if(path)supabase.storage.from(CHAT_BUCKET).createSignedUrl(path,300).then(({data,error})=>{if(alive){setUrl(data?.signedUrl||"");setFailed(Boolean(error)||!data?.signedUrl)}}).catch(()=>{if(alive)setFailed(true)});return()=>{alive=false}},[path,retry]);
 if(!path)return null;
 return url?(kind==="video"?<video className="os-chat-media" src={url} controls playsInline preload="metadata"/>:<a href={url} target="_blank" rel="noopener noreferrer"><img className="os-chat-media" src={url} alt="Foto allegata" loading="lazy"/></a>):failed?<button type="button" onClick={()=>setRetry(x=>x+1)}>Ricarica allegato</button>:<small>Caricamento allegato…</small>;
}
