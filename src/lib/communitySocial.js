
import { supabase } from "./supabaseClient.js";
export async function social(action, data = {}) {
  const { data: result, error } = await supabase.rpc("orchidea_social_action", {p_action:action,p_data:data});
  if(error) throw new Error(error.message);
  if(result?.ok===false) throw new Error("Operazione non consentita.");
  if(result?.notification_id) supabase.functions.invoke("send-push",{body:{notification_id:result.notification_id}}).catch(()=>{});
  return result;
}
export async function uploadSocialPhoto(file) {
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Scegli una foto JPG, PNG o WebP.");
  if(file.size>5*1024*1024) throw new Error("La foto non può superare 5 MB.");
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||!user) throw new Error("Accedi nuovamente.");
  const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type];
  const path=user.id+"/"+crypto.randomUUID()+"."+ext;
  const {error:uploadError}=await supabase.storage.from("orchidea-social").upload(path,file,{contentType:file.type,upsert:false});
  if(uploadError) throw uploadError;
  return path;
}
export const socialDate=value=>value?new Date(value).toLocaleString("it-IT",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"";
