import { supabase } from "./supabaseClient.js";

export async function createProfilePhotoSignedUrl(path, expiresIn = 60 * 60) {
  const cleanPath = String(path || "").trim();
  if (!cleanPath || !supabase) return "";

  try {
    const { data, error } = await supabase.storage.from("profile-photos").createSignedUrl(cleanPath, expiresIn);
    return error ? "" : data?.signedUrl || "";
  } catch { return ""; }
}

export async function removeProfilePhoto(path) {
  const cleanPath = String(path || "").trim();
  if (!cleanPath || !supabase) return;
  await supabase.storage.from("profile-photos").remove([cleanPath]);
}

// Batch signing preserves private-bucket policies and avoids a request per avatar.
export async function createProfilePhotoBatch(rows, active=()=>true) {
  const result={}; if(!supabase||!active())return result;
  const paths=[...new Set(rows.map(row=>String(row.foto_profilo_path||"").trim()).filter(Boolean))];
  const urls=new Map();
  for(let i=0;i<paths.length&&active();i+=20){
    try{const {data,error}=await supabase.storage.from("profile-photos").createSignedUrls(paths.slice(i,i+20),3600);if(error)break;for(const item of data||[])if(item.path&&item.signedUrl&&!item.error)urls.set(item.path,item.signedUrl);}catch{break;}
  }
  for(const row of rows)if(urls.has(String(row.foto_profilo_path||"").trim()))result[row.tesseramento_id]=urls.get(String(row.foto_profilo_path||"").trim());
  return result;
}
