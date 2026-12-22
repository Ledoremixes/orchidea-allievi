// Bound burst traffic on each device. Authentication and storage use the original fetch.
export function createRestScheduler(fetcher, limit=3) {
  let active=0, queue=[];
  function drain(){
    while(active<limit&&queue.length){
      const job=queue.shift();
      if(job.signal?.aborted){job.reject(job.signal.reason||new DOMException("Aborted","AbortError"));continue;}
      job.signal?.removeEventListener("abort",job.abort);
      active++;
      Promise.resolve().then(()=>{
        // Cap background GETs so a slow request cannot occupy a slot indefinitely.
        const method=String(job.init?.method||job.input?.method||"GET").toUpperCase();
        if(method!=="GET")return fetcher(job.input,job.init);
        const controller=new AbortController();
        const abort=()=>controller.abort(job.signal?.reason);
        if(job.signal?.aborted)abort();else job.signal?.addEventListener("abort",abort,{once:true});
        const timer=setTimeout(()=>controller.abort(),30000);
        return Promise.resolve(fetcher(job.input,{...job.init,signal:controller.signal})).finally(()=>{clearTimeout(timer);job.signal?.removeEventListener("abort",abort);});
      }).then(job.resolve,job.reject).finally(()=>{active--;drain();});
    }
  }
  return (input,init)=>{
    const address=typeof input==="string"?input:input?.url||String(input);
    if(!address.includes("/rest/v1/"))return fetcher(input,init);
    const signal=init?.signal||input?.signal;
    return new Promise((resolve,reject)=>{
      const job={input,init,resolve,reject,signal};
      job.abort=()=>{queue=queue.filter(x=>x!==job);reject(signal.reason||new DOMException("Aborted","AbortError"));};
      if(signal?.aborted){job.abort();return;}
      signal?.addEventListener("abort",job.abort,{once:true});
      // User actions and identity/game requests get precedence over queued background reads.
      if(/\/rpc\/(orchidea_game_|orchidea_tombola_|orchidea_app_context)/.test(address))queue.unshift(job);else queue.push(job);
      drain();
    });
  };
}
