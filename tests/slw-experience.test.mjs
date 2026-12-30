import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("SLW uses the existing context and preview-gated navigation",()=>{
  const shell=read("src/components/AppShell.jsx");
  assert.match(shell,/contextOwner===authUserId && slwAccess\?\.allowed === true/);
  assert.match(shell,/showSlw\?sunItem:navItems\.find/);
  assert.match(shell,/navItems\.filter\(x=>!primaryItems\.some/);
  assert.match(shell,/slwAccess: showSlw \? slwAccess : null/);
  assert.doesNotMatch(shell,/rpc\("orchidea_slw_experience"/);
});
test("route screens are lazy and fail closed",()=>{
  const app=read("src/App.jsx"),page=read("src/pages/SunLatinWeek.jsx");
  assert.match(app,/lazy\(\(\) => import\("\.\/pages\/SunLatinWeek\.jsx"\)\)/);
  assert.match(page,/if\(!slwAccess\?\.allowed\)return <Navigate/);
  assert.match(page,/if\(!slwAccess\?\.allowed\|\|!slwAccess\.admin\)return <Navigate/);
  assert.match(read("src/components/AdminRoute.jsx"),/Outlet context=\{parentContext\}/);
});
test("SQL defaults to unpublished, performs server checks and restricts direct table access",()=>{
  const sql=read("supabase/slw27-experience.sql");
  assert.match(sql,/published boolean not null default false/);
  assert.match(sql,/not cfg\.published and uid<>cfg\.preview_owner/);
  assert.match(sql,/revoke all on slw_experience\.messages from public,anon,authenticated/);
  assert.match(sql,/membership\.guest_ref=any\(m\.audience\)/);
  assert.match(sql,/unique\(sender_user_id,nonce\)/);
  assert.match(sql,/p_op='chat' and \(membership\.room_id is null or rid<>membership\.room_id\)/);
});
