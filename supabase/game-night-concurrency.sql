-- Reduce simultaneous Game Night queries and eliminate exclusive locks for joining.
CREATE OR REPLACE FUNCTION orchidea_games.snapshot(p_include_board boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e orchidea_games.events; r orchidea_games.rounds; p orchidea_games.players; myrow orchidea_games.responses; admin boolean; live boolean; opts jsonb; secret text; reveal text; board jsonb; teams jsonb; pending jsonb; counts jsonb; my_response jsonb; total integer; t orchidea_games.tombola_sessions; card int[]; marks int[]; winners jsonb; n int; tombola jsonb; q orchidea_games.quiz_queue; idx int; already boolean; answered_count int; eligible_count int; impostor_info jsonb; extras jsonb:='{}'; result jsonb;
begin
 if not orchidea_games.allowed() then raise exception 'Accesso riservato ai corsisti e allo staff'; end if;
 admin:=public.is_admin();
 select * into e from orchidea_games.events order by created_at desc limit 1;
 if e.id is null then return jsonb_build_object('admin',admin,'joined',false,'event',null); end if;
 select * into p from orchidea_games.players where event_id=e.id and user_id=auth.uid();
 if p.id is not null or admin then
 if p_include_board then
 select coalesce(jsonb_agg(to_jsonb(b) order by b.xp desc,b.name),'[]') into board from (select pl.id,pl.name,coalesce(sum(case when rr.kind in ('quiz','impostor') and rr.status='live' and rr.ends_at>now() and e.status='live' then 0 else s.points end),0) as xp from orchidea_games.players pl left join orchidea_games.responses s on s.player_id=pl.id left join orchidea_games.rounds rr on rr.id=s.round_id where pl.event_id=e.id group by pl.id order by xp desc,pl.name limit 100) b;
 select coalesce(jsonb_agg(to_jsonb(b) order by b.xp desc,b.name),'[]') into teams from (select min(pl.team) name, sum(s.points) xp from orchidea_games.players pl join orchidea_games.responses s on s.player_id=pl.id where pl.event_id=e.id and s.team_key is not null group by s.team_key order by xp desc limit 100) b;
 end if;
 select coalesce(sum(case when rr.kind in ('quiz','impostor') and rr.status='live' and rr.ends_at>now() and e.status='live' then 0 else s.points end),0) into total from orchidea_games.responses s join orchidea_games.rounds rr on rr.id=s.round_id where s.player_id=p.id;
 end if;
 if admin and p_include_board then select coalesce(jsonb_agg(to_jsonb(b)),'[]') into pending from (select s.id,pl.name,pl.team,rr.kind,rr.prompt,s.created_at from orchidea_games.responses s join orchidea_games.players pl on pl.id=s.player_id join orchidea_games.rounds rr on rr.id=s.round_id where pl.event_id=e.id and s.pending order by s.created_at limit 100) b; end if;
 select * into r from orchidea_games.rounds where event_id=e.id order by starts_at desc limit 1;
 if r.id is not null and (p.id is not null or admin) then
 live:=e.status='live' and r.status='live' and r.ends_at>now();
 opts:=r.options;
 if r.kind='mission' then opts:='[]'; if p.id is not null then secret:=r.options->>((hashtextextended(p.id::text||r.id::text,0)&9223372036854775807)%jsonb_array_length(r.options))::int; end if;
 elsif r.kind='impostor' then
  opts:=coalesce((select jsonb_agg(x->>'name' order by i) from jsonb_array_elements(r.roster) with ordinality q(x,i)),'[]');
  if p.id is not null and exists(select 1 from jsonb_array_elements(r.roster) x where x->>'id'=p.id::text) then secret:=case when p.id=r.impostor_id then case when nullif(r.options->>1,'') is not null then 'Sei l’impostore! La tua parola: '||(r.options->>1) else 'Sei l’impostore! Non conosci la parola.' end else 'Parola segreta: '||(r.options->>0) end; elsif live and not admin then opts:='[]'; end if;
  if not live then reveal:='L’impostore era: '||(select name from orchidea_games.players where id=r.impostor_id); end if;
 elsif r.kind='quiz' and not live then reveal:='Risposta corretta: '||(r.options->>r.answer);
 end if;
 select * into myrow from orchidea_games.responses where round_id=r.id and player_id=p.id;
 if myrow.id is not null then my_response:=jsonb_build_object('result',case when live and r.kind in ('quiz','impostor') then 'Risposta registrata!' else myrow.result end,'points',case when live and r.kind in ('quiz','impostor') then 0 else myrow.points end,'pending',myrow.pending); end if;
 if not live and r.kind in ('awards','impostor') then
 select coalesce(jsonb_agg(jsonb_build_object('name',opts->>b.idx,'votes',b.votes) order by b.votes desc,b.idx),'[]') into counts from (select value::int idx,count(*) votes from orchidea_games.responses where round_id=r.id group by value) b;
 end if;
 end if;
 -- Tombola: same visibility checks as tombola_state(), without a second profile lookup.
 select * into t from orchidea_games.tombola_sessions where event_id=e.id order by created_at desc limit 1;
 if t.id is not null and not (t.status='closed' and coalesce(r.starts_at>t.created_at,false)) and (p.id is not null or admin) then
  select c.cells,c.marked into card,marks from orchidea_games.tombola_cards c where c.session_id=t.id and c.player_id=p.id;
  select count(*) into n from orchidea_games.tombola_cards c where c.session_id=t.id;
  select coalesce(jsonb_agg(jsonb_build_object('prize',w.prize,'name',pl.name,'number',w.draw_number,'mine',w.player_id=p.id) order by w.prize,pl.name),'[]') into winners from orchidea_games.tombola_winners w join orchidea_games.players pl on pl.id=w.player_id where w.session_id=t.id;
  tombola:=jsonb_build_object('id',t.id,'status',case when e.status='closed' then 'closed' else t.status end,'drawn',t.drawn,'card',card,'marked',coalesce(marks,'{}'::int[]),'winners',winners,'card_count',n);
 end if;
 if r.kind='wheel' and (p.id is not null or admin) then
  select s.value::int into idx from orchidea_games.responses s where s.round_id=r.id and s.player_id=p.id;
  select exists(select 1 from orchidea_games.responses s join orchidea_games.rounds rr on rr.id=s.round_id where rr.event_id=e.id and rr.kind='wheel' and s.player_id=p.id) into already;
  extras:=jsonb_build_object('wheel',jsonb_build_object('index',idx,'programmed',r.wheel_rules<>'{}'::jsonb,'used',already,'count',case when admin then r.wheel_count end));
 end if;
 if r.kind='impostor' and admin then
  select jsonb_build_object('round_id',r.id,'index',(ord-1)::int,'name',entry->>'name','common_word',r.options->>0,'impostor_word',r.options->>1) into impostor_info from jsonb_array_elements(r.roster) with ordinality as roster(entry,ord) where entry->>'id'=r.impostor_id::text limit 1;
  if impostor_info is not null then extras:=extras||jsonb_build_object('impostor_admin',impostor_info); end if;
 end if;
 select * into q from orchidea_games.quiz_queue where event_id=e.id and round_id=r.id;
 if q.event_id is not null then
  select count(*) into eligible_count from orchidea_games.players pl where pl.event_id=e.id;
  select count(*) into answered_count from orchidea_games.responses s where s.round_id=r.id;
  extras:=extras||jsonb_build_object('quiz',jsonb_build_object('position',q.position+1,'total',jsonb_array_length(q.questions),'answered',answered_count,'eligible',eligible_count));
 end if;
 result:=jsonb_build_object('admin',admin,'joined',p.id is not null,'team',p.team,'event',jsonb_build_object('id',e.id,'title',e.title,'status',e.status),'round',case when r.id is not null and (p.id is not null or admin) then jsonb_build_object('id',r.id,'kind',r.kind,'prompt',r.prompt,'options',opts,'secret',secret,'reveal',reveal,'status',case when live then 'live' else 'closed' end,'ends_at',r.ends_at,'seconds',r.seconds,'counts',counts) end,'response',my_response,'leaderboard',coalesce(board,'[]'),'teams',coalesce(teams,'[]'),'pending',coalesce(pending,'[]'),'xp',coalesce(total,0),'server_time',now(),'player_count',(select count(*) from orchidea_games.players where event_id=e.id));
 if not p_include_board then result:=result - 'leaderboard' - 'teams' - 'pending'; end if;
 return result||jsonb_build_object('tombola',tombola)||extras;
end $function$;

revoke all on function orchidea_games.snapshot(boolean) from public, anon;
grant execute on function orchidea_games.snapshot(boolean) to authenticated;
create or replace function public.orchidea_game_state() returns jsonb language sql stable set search_path='' as $$ select orchidea_games.snapshot(true) $$;
create or replace function public.orchidea_game_state_fast(p_include_board boolean default false) returns jsonb language sql stable set search_path='' as $$ select orchidea_games.snapshot(coalesce(p_include_board,false)) $$;
revoke all on function public.orchidea_game_state_fast(boolean) from public, anon;
grant execute on function public.orchidea_game_state_fast(boolean) to authenticated;
CREATE OR REPLACE FUNCTION orchidea_games.join_event(p_team text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e orchidea_games.events; n text; u uuid:=auth.uid();
begin
 if not orchidea_games.allowed() then raise exception 'Accesso riservato ai corsisti e allo staff'; end if;
 select * into e from orchidea_games.events where status='live' for share;
 if e.id is null then raise exception 'Nessun evento aperto'; end if;
 select nullif(trim(concat_ws(' ',t.nome,t.cognome)),'') into n from public.get_my_tesseramento() t where t.is_corsista is true;
 if n is null then select nullif(trim(concat_ws(' ',t.nome,t.cognome)),'') into n from public.get_my_teacher_account() t; end if;
 if n is null and public.is_admin() then n:='Staff Orchidea'; end if;
 if n is null then raise exception 'Profilo non disponibile'; end if;
 insert into orchidea_games.players(event_id,user_id,name,team) values(e.id,u,left(n,100),left(trim(coalesce(p_team,'')),40)) on conflict(event_id,user_id) do nothing;
 return jsonb_build_object('ok',true);
end $function$;
CREATE OR REPLACE FUNCTION orchidea_games.tombola_action(p_action text, p_session uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e orchidea_games.events; t orchidea_games.tombola_sessions; p orchidea_games.players; num int; tier int; is_admin boolean;
begin
 if not orchidea_games.allowed() then raise exception 'Accesso non autorizzato'; end if;
 is_admin:=public.is_admin();
 if p_action is distinct from 'join' and not is_admin then raise exception 'Solo amministratori'; end if;
 -- Joining a lobby only needs shared locks: joins can run together, draws/closure still wait.
 if p_action='join' then
  select * into e from orchidea_games.events where status='live' for share;
  if e.id is null then raise exception 'Apri prima la Game Night'; end if;
  select * into t from orchidea_games.tombola_sessions where id=p_session and event_id=e.id for share;
  if t.id is null or t.status='closed' then raise exception 'Tombola non attiva'; end if;
 
 if t.status<>'waiting' then raise exception 'Cartelle chiuse: attendi la prossima partita'; end if;
 select * into p from orchidea_games.players where event_id=e.id and user_id=auth.uid();
 if p.id is null then raise exception 'Partecipa prima alla Game Night'; end if;
 insert into orchidea_games.tombola_cards(session_id,player_id,cells) values(t.id,p.id,orchidea_games.tombola_card()) on conflict do nothing;

  return orchidea_games.tombola_state();
 end if;
 perform pg_advisory_xact_lock(27111926);
 select * into e from orchidea_games.events where status='live' for update;
 if e.id is null then raise exception 'Apri prima la Game Night'; end if;
 if p_action='start' then
 if exists(select 1 from orchidea_games.rounds r where r.event_id=e.id and r.status='live' and r.ends_at>clock_timestamp()) then raise exception 'Chiudi prima il round in corso'; end if;
 if exists(select 1 from orchidea_games.tombola_sessions s where s.event_id=e.id and s.status in ('waiting','live')) then raise exception 'Tombola già aperta'; end if;
 insert into orchidea_games.tombola_sessions(event_id) values(e.id);
 else
 select * into t from orchidea_games.tombola_sessions where id=p_session and event_id=e.id for update;
 if t.id is null or t.status='closed' then raise exception 'Tombola non attiva'; end if;
 if p_action='draw' then
 if not exists(select 1 from orchidea_games.tombola_cards c where c.session_id=t.id) then raise exception 'Serve almeno una cartella'; end if;
 select x into num from generate_series(1,90) x where not(x=any(t.drawn)) order by random() limit 1;
 if num is null then raise exception 'Tutti i numeri sono stati estratti'; end if;
 t.drawn:=array_append(t.drawn,num);
 update orchidea_games.tombola_sessions set drawn=t.drawn,status='live' where id=t.id;
 -- Prizes are awarded only by explicit player marks; final draw remains open for marking.
 elsif p_action='close' then update orchidea_games.tombola_sessions set status='closed' where id=t.id;
 else raise exception 'Azione non valida'; end if;
 end if;
 return orchidea_games.tombola_state();
end $function$;
create or replace function public.orchidea_app_context() returns jsonb language sql stable set search_path='' as $$
 select case when auth.uid() is null then null else jsonb_build_object(
 'student',(select to_jsonb(t) from public.get_my_tesseramento() t limit 1),
 'teacher',(select to_jsonb(t) from public.get_my_teacher_account() t limit 1),
 'admin',public.is_admin()) end
$$;
revoke all on function public.orchidea_app_context() from public, anon;
grant execute on function public.orchidea_app_context() to authenticated;
create index if not exists gn_tombola_session_event_created_idx on orchidea_games.tombola_sessions(event_id,created_at desc);
create index if not exists gn_event_created_idx on orchidea_games.events(created_at desc);
create index if not exists gn_tombola_cards_player_idx on orchidea_games.tombola_cards(player_id);
create index if not exists gn_tombola_winners_player_idx on orchidea_games.tombola_winners(player_id);

create unique index if not exists gn_tombola_one_winner_per_prize on orchidea_games.tombola_winners(session_id,prize);
CREATE OR REPLACE FUNCTION orchidea_games.tombola_mark(p_session uuid, p_number integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e orchidea_games.events; t orchidea_games.tombola_sessions; p orchidea_games.players; c orchidea_games.tombola_cards; tier int;
begin
 if not orchidea_games.allowed() then raise exception 'Accesso non autorizzato'; end if;
 -- Shared draw lock permits simultaneous marks; prize uniqueness arbitrates competing claims.
 perform pg_advisory_xact_lock_shared(27111926);
 select * into e from orchidea_games.events where status='live' for share;
 select * into t from orchidea_games.tombola_sessions where id=p_session and event_id=e.id;
 if t.id is null or t.status<>'live' then raise exception 'Tombola non attiva'; end if;
 select * into p from orchidea_games.players where event_id=e.id and user_id=auth.uid();
 select * into c from orchidea_games.tombola_cards where session_id=t.id and player_id=p.id for update;
 if c.player_id is null or p_number is null or p_number<1 or not(p_number=any(c.cells)) or not(p_number=any(t.drawn)) then raise exception 'Numero non valido'; end if;
 if not(p_number=any(c.marked)) then
 c.marked:=array_append(c.marked,p_number);
 update orchidea_games.tombola_cards set marked=c.marked where session_id=t.id and player_id=p.id;
 foreach tier in array array[2,3,4,5,15] loop
 if not exists(select 1 from orchidea_games.tombola_winners w where w.session_id=t.id and w.prize=tier) and
 (case when tier=15 then cardinality(c.marked)>=15 else exists(select 1 from generate_series(0,2) rowidx where (select count(*) from unnest(c.cells[rowidx*9+1:rowidx*9+9]) v where v=any(c.marked))>=tier) end)
 then
 insert into orchidea_games.tombola_winners(session_id,prize,player_id,draw_number) values(t.id,tier,p.id,t.drawn[cardinality(t.drawn)]) on conflict(session_id,prize) do nothing;
 if found and tier=15 then update orchidea_games.tombola_sessions set status='closed' where id=t.id; end if;
 end if;
 end loop;

 end if;
 return orchidea_games.tombola_state();
end $function$;
