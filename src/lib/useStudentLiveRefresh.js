import { useEffect, useRef } from "react";
import { supabase } from "./supabaseClient.js";
import { jitter, retryDelay } from "./resilience.js";

export function useStudentLiveRefresh(studentId, refresh) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (!studentId || !supabase) return;
    let active=true,timer,running=false,last=Date.now(),failures=0;
    function schedule(delay) {
      clearTimeout(timer);
      if (active && document.visibilityState === "visible") timer=setTimeout(run,delay);
    }
    async function run() {
      if (!active||document.visibilityState!=="visible") return;
      if(running){schedule(2000);return;}
      running=true;last=Date.now();
      try{await refreshRef.current?.({silent:true});failures=0;}catch{failures++;}
      finally{running=false;schedule(failures?retryDelay(failures,8000):jitter(60000,15000));}
    }
    const change=()=>schedule(jitter(Math.max(800, 5000-(Date.now()-last)),1200));
    const visible=()=>{clearTimeout(timer);if(document.visibilityState==="visible")schedule(jitter(Math.max(800,60000-(Date.now()-last)),5000));};
    const channel=supabase.channel(`student-live-${studentId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes",{event:"*",schema:"public",table:"presenze_corsi",filter:`tesseramento_id=eq.${studentId}`},change)
      .on("postgres_changes",{event:"*",schema:"public",table:"iscrizioni_corsi",filter:`tesseramento_id=eq.${studentId}`},change)
      .subscribe();
    schedule(jitter(60000,15000));
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("pageshow",visible);
    return()=>{active=false;clearTimeout(timer);document.removeEventListener("visibilitychange",visible);window.removeEventListener("pageshow",visible);supabase.removeChannel(channel);};
  },[studentId]);
}
