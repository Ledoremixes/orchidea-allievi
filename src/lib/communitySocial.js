
import { supabase } from "./supabaseClient.js";
import { compressImageToWebP } from "./imageCompression.js";
export async function social(action, data = {}) {
  const { data: result, error } = await supabase.rpc("orchidea_social_action", {p_action:action,p_data:data});
  if(error) throw new Error(error.message);
  if(result?.ok===false) throw new Error("Operazione non consentita.");
  if(action==="messages") window.dispatchEvent(new Event("orchidea-direct-read"));
  if(result?.notification_id) supabase.functions.invoke("send-push",{body:{notification_id:result.notification_id}}).catch(()=>{});
  return result;
}
export async function uploadSocialPhoto(file, {story=false} = {}) {
  if(!file?.type?.startsWith("image/")) throw new Error("Scegli una foto valida.");
  if(file.size>40*1024*1024) throw new Error("La foto è troppo grande. Scegline un'altra.");
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||!user) throw new Error("Accedi nuovamente.");
  const {blob}=await compressImageToWebP(file,{maxWidth:story?1080:1440,maxHeight:story?1920:1440,quality:0.80,targetBytes:story?220*1024:240*1024});
  if(blob.type!=="image/webp"||blob.size>300*1024) throw new Error("Impossibile elaborare questa foto. Scegline un'altra.");
  const path=user.id+"/"+crypto.randomUUID()+".webp";
  const {error:uploadError}=await supabase.storage.from("orchidea-social").upload(path,blob,{contentType:"image/webp",cacheControl:"3600",upsert:false});
  if(uploadError) throw uploadError;
  return path;
}
export const socialDate=value=>value?new Date(value).toLocaleString("it-IT",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"";
