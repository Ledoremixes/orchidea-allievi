import test from "node:test";
import assert from "node:assert/strict";
import {gamePollDelay,mergeGameSnapshot,isTransient,timedQuery} from "../src/lib/resilience.js";
import {createRestScheduler} from "../src/lib/restScheduler.js";

test("light snapshot keeps only the current event's leaderboard",()=>{
 const old={event:{id:"a"},leaderboard:[{name:"A"}],tombola:{marked:[1]},round:{secret:"old"}};
 assert.deepEqual(mergeGameSnapshot(old,{event:{id:"a"},tombola:{marked:[1,2]}}),{event:{id:"a"},tombola:{marked:[1,2]},leaderboard:[{name:"A"}]});
 assert.deepEqual(mergeGameSnapshot(old,{event:{id:"b"}}).leaderboard,[]);
});
test("100 virtual game clients back off and polling is staggered",()=>{
 const delays=Array.from({length:100},()=>gamePollDelay({event:{status:"live"},tombola:{status:"live"}},0,Date.now()));
 assert.ok(delays.every(x=>x>=2500&&x<4500));
 assert.ok(new Set(delays.map(Math.floor)).size>70);
 assert.ok(gamePollDelay({},3,Date.now())>=16000);
 assert.ok(isTransient({code:"PGRST003",message:"Timed out acquiring connection"}));
 assert.ok(isTransient({message:"TypeError: Failed to fetch"}));
 assert.equal(isTransient({code:"42501",message:"Accesso non autorizzato"}),false);
});
test("timed query returns and aborts a hung request",async()=>{
 const query={abortSignal(signal){return new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));}};
 await assert.rejects(timedQuery(query,5),{name:"AbortError"});
});
test("100 virtual devices have bounded REST concurrency and queued priority; auth bypasses REST queue",async()=>{
 let peak=0; const devices=Array.from({length:100},()=>{
 let active=0,localPeak=0;
 const schedule=createRestScheduler(async(input)=>{active++;localPeak=Math.max(localPeak,active);await new Promise(r=>setTimeout(r,2));active--;return input;});
 return Promise.all(Array.from({length:10},(_,i)=>schedule("https://example.test/rest/v1/table?i="+i))).then(()=>{assert.equal(localPeak,3);peak=Math.max(peak,localPeak);});
 });
 await Promise.all(devices);assert.equal(peak,3);
 let order=[],releases=[];
 const schedule=createRestScheduler((input)=>{order.push(input);return new Promise(r=>releases.push(r));},1);
 const first=schedule("https://example.test/rest/v1/first");const background=schedule("https://example.test/rest/v1/background");const game=schedule("https://example.test/rest/v1/rpc/orchidea_game_state_fast");
 const auth=schedule("https://example.test/auth/v1/token");
 await new Promise(r=>setImmediate(r));assert.ok(order[0].includes("/auth/"));assert.ok(order[1].includes("/first"));
 releases.shift()();releases.shift()();await new Promise(r=>setImmediate(r));assert.ok(order[2].includes("game_state"));
 releases.shift()();await new Promise(r=>setImmediate(r));assert.ok(order[3].includes("background"));releases.shift()();
 await Promise.all([first,background,game,auth]);
});
test("aborted queued REST request never reaches backend",async()=>{
 let calls=0,release;
 const schedule=createRestScheduler(()=>{calls++;return new Promise(r=>release=r)},1);
 const first=schedule("https://example.test/rest/v1/first");
 const ctl=new AbortController();
 const second=schedule("https://example.test/rest/v1/second",{signal:ctl.signal});ctl.abort();
 await assert.rejects(second,{name:"AbortError"});await new Promise(r=>setImmediate(r));release();await first;assert.equal(calls,1);
});
