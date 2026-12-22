import {useEffect,useState} from "react";
import {supabase} from "./supabaseClient.js";
import {timedQuery} from "./resilience.js";
export const DIRECT_READ_EVENT="orchidea-direct-read";
export const DIRECT_UPDATE_EVENT="orchidea-direct-update";
export default function useDirectUnread(userId,enabled){
 const [state,setState]=useState({user:null,count:0});
 useEffect(()=>{
  if(!userId||!enabled){setState({user:null,count:0});return}
  let alive=true,channel=null,person=null,inflight=false,again=false,timer=null;
  setState({user:userId,count:0});
  function schedule(){if(!alive||document.visibilityState!=="visible")return;clearTimeout(timer);timer=setTimeout(refresh,250+Math.random()*800)}
  function changed(){if(!alive)return;schedule();window.dispatchEvent(new Event(DIRECT_UPDATE_EVENT))}
  async function refresh(){
   if(!alive||document.visibilityState!=="visible")return;if(inflight){again=true;return}inflight=true;
   try{
    const {data,error}=await timedQuery(supabase.rpc("orchidea_direct_unread"),8000);
    if(!alive||error)return;
    setState({user:userId,count:Math.max(0,Number(data?.unread)||0)});
    if(data?.person_id!==person){
     if(channel)supabase.removeChannel(channel);channel=null;person=data?.person_id||null;
     if(person){const filter={schema:"public",table:"orchidea_direct_signals",filter:"person_id=eq."+person};
      channel=supabase.channel("orchidea-direct-"+userId+"-"+person).on("postgres_changes",{...filter,event:"INSERT"},changed).on("postgres_changes",{...filter,event:"UPDATE"},changed).subscribe(status=>{if(status==="SUBSCRIBED")schedule()});
     }
    }
   }catch{}finally{inflight=false;if(again&&alive){again=false;schedule()}}
  }
  function focus(){if(document.visibilityState==="visible")schedule()}
  timer=setTimeout(refresh,5000+Math.random()*10000);
  const interval=setInterval(focus,60000+Math.random()*15000);
  window.addEventListener(DIRECT_READ_EVENT,schedule);window.addEventListener("focus",focus);document.addEventListener("visibilitychange",focus);
  return()=>{alive=false;clearInterval(interval);clearTimeout(timer);window.removeEventListener(DIRECT_READ_EVENT,schedule);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus);if(channel)supabase.removeChannel(channel)};
 },[userId,enabled]);
 return enabled&&state.user===userId?state.count:0;
}
