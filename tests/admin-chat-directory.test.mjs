import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("moderation loads directory before searching and offers all conversation pages",()=>{
 const page=read("src/pages/admin/AdminSocial.jsx");
 assert.match(page,/useEffect\(\(\)=>\{loadActive\(\)/);
 assert.match(page,/social\("admin_active_people",\{limit:PEOPLE_PAGE\+1,offset\}\)/);
 assert.match(page,/social\("admin_threads",\{person:person.id,limit:THREAD_PAGE\+1,offset\}\)/);
 assert.match(page,/Mostra altre conversazioni/);
 assert.match(page,/if\(!valid\|\|busy\)return;setThread/);
});
test("agenda and membership header controls retain navigation and use descriptive icons",()=>{
 const shell=read("src/components/AppShell.jsx");
 assert.match(shell,/<NavIcon name="agenda"\/>/);
 assert.match(shell,/<NavIcon name="membership"\/>/);
 assert.match(shell,/navigate\(teacherExperience \? "\/corsi" : "\/agenda"\)/);
 assert.match(shell,/setQuickQrOpen\(true\)/);
});
test("SLW stays stored but access is paused",()=>{
 const sql=read("supabase/slw27-pause-and-admin-chat-directory.sql");
 assert.match(sql,/set paused=true where singleton/);
 assert.match(sql,/if not found or cfg.paused or/);
 assert.match(sql,/if not public.is_admin\(\) then raise exception/);
 assert.match(sql,/if length\(reason_text\) not between 5 and 500/);
});
