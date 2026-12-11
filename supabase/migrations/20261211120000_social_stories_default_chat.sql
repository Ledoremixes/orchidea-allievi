begin;
create table if not exists orchidea_social.chat_opt_out(person uuid primary key references public.tesseramenti(id) on delete cascade, disabled_at timestamptz not null default now());
alter table orchidea_social.chat_opt_out enable row level security;
revoke all on orchidea_social.chat_opt_out from public,anon,authenticated;
create or replace function orchidea_social.chat_enabled(p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select orchidea_social.is_public(p) and not exists(select 1 from orchidea_social.chat_opt_out c where c.person=p)
$$;
create table if not exists orchidea_social.stories(
 id uuid primary key default gen_random_uuid(), author uuid not null references public.tesseramenti(id) on delete cascade,
 photo text not null, caption text not null default '' check(char_length(caption)<=300),
 created_at timestamptz not null default now(), expires_at timestamptz not null default (now()+interval '24 hours'),
 hidden boolean not null default false
);
create table if not exists orchidea_social.story_views(
 story_id uuid references orchidea_social.stories(id) on delete cascade, viewer uuid references public.tesseramenti(id) on delete cascade,
 viewed_at timestamptz not null default now(), primary key(story_id,viewer)
);
create index if not exists social_story_expiry_idx on orchidea_social.stories(expires_at);
create index if not exists social_story_author_idx on orchidea_social.stories(author,created_at desc);
alter table orchidea_social.stories enable row level security;
alter table orchidea_social.story_views enable row level security;
revoke all on orchidea_social.stories,orchidea_social.story_views from public,anon,authenticated;
create or replace function orchidea_social.story_visible(p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from orchidea_social.stories s where s.id=p and not s.hidden and s.expires_at>now() and orchidea_social.is_public(s.author))
$$;
create or replace function public.orchidea_story_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; sid uuid; result jsonb; path text; story orchidea_social.stories%rowtype;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 me:=orchidea_social.actor();
 if me is null then raise exception 'Accesso Community richiesto' using errcode='42501';end if;
 if p_action='list' then
  select coalesce(jsonb_agg(z order by z.created_at desc),'[]') into result from (
   select s.id,s.author,orchidea_social.person(s.author) as person,s.photo,s.caption,s.created_at,s.expires_at,
    exists(select 1 from orchidea_social.story_views v where v.story_id=s.id and v.viewer=me) as seen,
    case when s.author=me then (select count(*) from orchidea_social.story_views v where v.story_id=s.id) else null end as views
   from orchidea_social.stories s where not s.hidden and s.expires_at>now() and orchidea_social.is_public(s.author)
   order by s.created_at desc limit 200
  ) z;return result;
 elsif p_action='publish' then
  if not orchidea_social.is_public(me) then raise exception 'Rendi visibile il profilo prima di pubblicare';end if;
  path:=p_data->>'photo';
  if path is null or split_part(path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects o where o.bucket_id='orchidea-social' and o.name=path) then raise exception 'Foto non valida';end if;
  insert into orchidea_social.stories(author,photo,caption) values(me,path,coalesce(p_data->>'caption','')) returning id into sid;
  return jsonb_build_object('id',sid);
 end if;
 sid:=(p_data->>'id')::uuid;
 select * into story from orchidea_social.stories s where s.id=sid;
 if not found then raise exception 'Storia non disponibile';end if;
 if p_action='delete' then
  if story.author<>me then raise exception 'Accesso negato' using errcode='42501';end if;
  update orchidea_social.stories set hidden=true where id=sid;return jsonb_build_object('ok',true);
 elsif p_action='views' then
  if story.author<>me then raise exception 'Accesso negato' using errcode='42501';end if;
  select coalesce(jsonb_agg(jsonb_build_object('person',orchidea_social.person(v.viewer),'viewed_at',v.viewed_at) order by v.viewed_at desc),'[]') into result from orchidea_social.story_views v where v.story_id=sid;
  return result;
 elsif p_action='view' then
  if not orchidea_social.story_visible(sid) then raise exception 'Storia scaduta o non disponibile';end if;
  if story.author<>me then insert into orchidea_social.story_views(story_id,viewer) values(sid,me) on conflict do nothing;end if;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Azione non riconosciuta';
end $$;
revoke all on function public.orchidea_story_action(text,jsonb) from public,anon;
grant execute on function public.orchidea_story_action(text,jsonb) to authenticated;
create or replace function public.orchidea_social_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare me uuid; target uuid; pid uuid; tid uuid; other uuid; author_id uuid; n uuid; result jsonb;
 body_text text:=btrim(coalesce(p_data->>'body','')); reason_text text:=btrim(coalesce(p_data->>'reason',''));
 event_id text; event_title text; event_date timestamptz; photo_path text; vote boolean; old_vote boolean; chat orchidea_social.threads%rowtype;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501'; end if;
 if p_action like 'admin_%' then
  if not public.is_admin() then raise exception 'Accesso amministrativo richiesto' using errcode='42501'; end if;
  if p_action='admin_search' then
   if length(btrim(coalesce(p_data->>'search','')))<2 then return '[]'::jsonb; end if;
   select coalesce(jsonb_agg(z),'[]') into result from (
    select t.id,concat_ws(' ',t.nome,t.cognome) as name,
    (select count(*) from orchidea_social.threads c where t.id in(c.a,c.b)) as chats
    from public.tesseramenti t where concat_ws(' ',t.nome,t.cognome) ilike '%'||btrim(p_data->>'search')||'%'
    and exists(select 1 from orchidea_social.threads c where t.id in(c.a,c.b)) order by t.cognome,t.nome limit 50
   ) z; return result;
  elsif p_action='admin_threads' then
   target:=(p_data->>'person')::uuid;
   select coalesce(jsonb_agg(z),'[]') into result from (
    select c.id,c.locked,orchidea_social.person(case when c.a=target then c.b else c.a end) as person,
    (select max(m.created_at) from orchidea_social.messages m where m.thread_id=c.id) as last_at
    from orchidea_social.threads c where target in(c.a,c.b) order by last_at desc nulls last limit 100
   ) z; return result;
  elsif p_action='admin_reports' then
   select coalesce(jsonb_agg(z),'[]') into result from (select r.id,r.kind,r.target,r.reason,r.created_at,orchidea_social.person(r.reporter) as reporter from orchidea_social.reports r where r.resolved_at is null order by r.created_at desc limit 100) z; return result;
  end if;
  if length(reason_text) not between 5 and 500 then raise exception 'Indica il motivo della moderazione (5–500 caratteri)'; end if;
  target:=(p_data->>'id')::uuid;
  insert into orchidea_social.admin_audit(admin_uid,action,target,reason) values(auth.uid(),p_action,target,reason_text);
  if p_action='admin_read' then
   select coalesce(jsonb_agg(z order by z.created_at),'[]') into result from (
    select m.id,m.body,m.created_at,m.hidden,m.sender,orchidea_social.person(m.sender) as person
    from orchidea_social.messages m where m.thread_id=target order by m.created_at desc,m.id desc limit 200
   ) z; return result;
  elsif p_action='admin_report_detail' then
   select case r.kind
    when 'post' then (select jsonb_build_object('body',p.body,'photo',p.photo,'event_title',p.event_title) from orchidea_social.posts p where p.id=r.target)
    when 'comment' then (select jsonb_build_object('body',c.body) from orchidea_social.comments c where c.id=r.target)
    when 'message' then (select jsonb_build_object('body',m.body) from orchidea_social.messages m where m.id=r.target)
   end into result from orchidea_social.reports r where r.id=target;
   return coalesce(result,'{}'::jsonb);
  elsif p_action='admin_lock' then update orchidea_social.threads set locked=coalesce((p_data->>'locked')::boolean,true) where id=target;
  elsif p_action='admin_hide_message' then update orchidea_social.messages set hidden=true where id=target;
  elsif p_action='admin_hide_post' then update orchidea_social.posts set hidden=true where id=target;
  elsif p_action='admin_hide_comment' then update orchidea_social.comments set hidden=true where id=target;
  elsif p_action='admin_resolve_report' then update orchidea_social.reports set resolved_at=now() where id=target;
  else raise exception 'Azione non riconosciuta'; end if;
  return jsonb_build_object('ok',true);
 end if;
 me:=orchidea_social.actor();
 if me is null then raise exception 'Community disponibile ai corsisti e insegnanti abilitati' using errcode='42501'; end if;
 if p_action='me' then return jsonb_build_object('id',me,'person',orchidea_social.person(me),'public',orchidea_social.is_public(me),'chat',orchidea_social.chat_enabled(me));
 elsif p_action='notifications' then
  select coalesce(jsonb_agg(z order by z.created_at desc),'[]') into result from (
   select n.id,n.title,n.body,n.category,n.link,n.starts_at,n.created_at from public.app_notifications n
   where n.audience='student' and n.notification_kind in ('social_post_like','social_comment','social_event_vote','social_message')
   and public.community_current_tesseramento_id(n.target_tesseramento_id)=me and n.starts_at<=now() and (n.expires_at is null or n.expires_at>now())
   order by n.created_at desc limit 60
  ) z; return result;
 elsif p_action='feed' then
  select coalesce(jsonb_agg(z order by z.created_at desc,z.id desc),'[]') into result from (
   select p.id,p.author,orchidea_social.person(p.author) as person,p.body,p.photo,p.event_key,p.event_title,p.event_date,p.created_at,
   (select count(*) from orchidea_social.likes l where l.post_id=p.id) as likes,
   exists(select 1 from orchidea_social.likes l where l.post_id=p.id and l.person=me) as liked,
   (select count(*) from orchidea_social.comments c where c.post_id=p.id and not c.hidden and orchidea_social.is_public(c.person)) as comments,
   (select count(*) from orchidea_social.votes v where v.post_id=p.id and v.answer) as yes,
   (select count(*) from orchidea_social.votes v where v.post_id=p.id and not v.answer) as no,
   (select v.answer from orchidea_social.votes v where v.post_id=p.id and v.person=me) as my_vote
   from orchidea_social.posts p where not p.hidden and orchidea_social.is_public(p.author)
   and (coalesce(p_data->>'filter','all')<>'invites' or p.event_key is not null)
   and (coalesce(p_data->>'filter','all')<>'following' or p.event_key is not null or p.author=me or exists(select 1 from public.student_profile_follows f where public.community_current_tesseramento_id(f.follower_tesseramento_id)=me and public.community_current_tesseramento_id(f.followed_tesseramento_id)=p.author))
   order by p.created_at desc,p.id desc limit 25 offset greatest(0,least(10000,coalesce((p_data->>'offset')::int,0)))
  ) z; return result;
 elsif p_action='comments' then
  pid:=(p_data->>'post')::uuid;
  if not orchidea_social.visible_post(pid) then raise exception 'Post non disponibile'; end if;
  select coalesce(jsonb_agg(z order by z.created_at),'[]') into result from (
   select c.id,c.person as author,orchidea_social.person(c.person) as person,c.body,c.created_at from orchidea_social.comments c where c.post_id=pid and not c.hidden and orchidea_social.is_public(c.person) order by c.created_at desc limit 100
  ) z; return result;
 elsif p_action='voters' then
  pid:=(p_data->>'post')::uuid;
  if not orchidea_social.visible_post(pid) then raise exception 'Invito non disponibile'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('person',orchidea_social.person(v.person),'answer',v.answer)),'[]') into result from orchidea_social.votes v where v.post_id=pid and orchidea_social.is_public(v.person); return result;
 elsif p_action='publish' then
  if not orchidea_social.is_public(me) then raise exception 'Rendi visibile il profilo Community prima di pubblicare'; end if;
  photo_path:=nullif(p_data->>'photo','');
  if photo_path is not null and (split_part(photo_path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects o where o.bucket_id='orchidea-social' and o.name=photo_path)) then raise exception 'Foto non valida'; end if;
  event_id:=nullif(p_data->>'event','');
  if event_id is not null then
   if split_part(event_id,'-',1)='event' then
    select e.title,e.starts_at into event_title,event_date from public.events e where e.id=substring(event_id from 7)::uuid and e.is_published=true;
   elsif split_part(event_id,'-',1)='poster' then
    select e.title,(e.event_date+time '12:00') at time zone 'Europe/Rome' into event_title,event_date from public.posters e where e.id=substring(event_id from 8)::uuid and e.is_published=true;
   end if;
   if event_title is null or event_date is null or (event_date at time zone 'Europe/Rome')::date < (now() at time zone 'Europe/Rome')::date then raise exception 'Seleziona un evento Orchidea futuro o di oggi'; end if;
  end if;
  insert into orchidea_social.posts(author,body,photo,event_key,event_title,event_date) values(me,body_text,photo_path,event_id,event_title,event_date) returning id into pid;
  return jsonb_build_object('id',pid);
 elsif p_action in ('like','comment','vote','delete_post','delete_comment','report') then
  pid:=nullif(p_data->>'post','')::uuid;
  if p_action='delete_post' then
   update orchidea_social.posts set hidden=true where id=pid and author=me; return jsonb_build_object('ok',found);
  elsif p_action='delete_comment' then
   update orchidea_social.comments set hidden=true where id=(p_data->>'id')::uuid and person=me; return jsonb_build_object('ok',found);
  elsif p_action='report' then
   target:=(p_data->>'id')::uuid;
   if not ( (p_data->>'kind'='post' and orchidea_social.visible_post(target))
    or (p_data->>'kind'='comment' and exists(select 1 from orchidea_social.comments c where c.id=target and not c.hidden and orchidea_social.visible_post(c.post_id)))
    or (p_data->>'kind'='message' and exists(select 1 from orchidea_social.messages m join orchidea_social.threads t on t.id=m.thread_id where m.id=target and me in(t.a,t.b)))) then raise exception 'Contenuto non disponibile'; end if;
   insert into orchidea_social.reports(reporter,kind,target,reason) values(me,p_data->>'kind',target,reason_text);
   return jsonb_build_object('ok',true);
  end if;
  if not orchidea_social.is_public(me) then raise exception 'Rendi visibile il profilo Community per interagire'; end if;
  if not orchidea_social.visible_post(pid) then raise exception 'Post non disponibile'; end if;
  select p.author into author_id from orchidea_social.posts p where p.id=pid for update;
  if p_action='like' then
   delete from orchidea_social.likes where post_id=pid and person=me;
   if not found then
    insert into orchidea_social.likes values(pid,me);
    n:=orchidea_social.notify_person(author_id,me,'Nuovo Mi piace',(orchidea_social.person(me)->>'name')||' ha messo Mi piace al tuo post.','social_post_like','/community');
   end if;
  elsif p_action='comment' then
   insert into orchidea_social.comments(post_id,person,body) values(pid,me,body_text);
   n:=orchidea_social.notify_person(author_id,me,'Nuovo commento',(orchidea_social.person(me)->>'name')||' ha commentato il tuo post.','social_comment','/community');
  elsif p_action='vote' then
   if not exists(select 1 from orchidea_social.posts p where p.id=pid and p.event_key is not null and (p.event_date at time zone 'Europe/Rome')::date >= (now() at time zone 'Europe/Rome')::date) then raise exception 'Invito terminato'; end if;
   vote:=(p_data->>'answer')::boolean; if vote is null then raise exception 'Risposta non valida'; end if;
   select v.answer into old_vote from orchidea_social.votes v where v.post_id=pid and v.person=me;
   if old_vote is distinct from vote then
    insert into orchidea_social.votes(post_id,person,answer) values(pid,me,vote) on conflict(post_id,person) do update set answer=excluded.answer,updated_at=now();
    n:=orchidea_social.notify_person(author_id,me,'Risposta al tuo invito',(orchidea_social.person(me)->>'name')||case when vote then ' ci sarà!' else ' non ci sarà.' end,'social_event_vote','/community');
   end if;
  end if;
  return jsonb_build_object('ok',true,'notification_id',n);
 elsif p_action='chat_accept' then
  if not orchidea_social.is_public(me) then raise exception 'Rendi visibile il profilo Community prima di attivare i messaggi'; end if;
  delete from orchidea_social.chat_opt_out where person=me;
  return jsonb_build_object('ok',true);
 elsif p_action='chat_disable' then
  insert into orchidea_social.chat_opt_out(person) values(me) on conflict do nothing; return jsonb_build_object('ok',true);
 elsif p_action='threads' then
  select coalesce(jsonb_agg(z order by z.last_at desc nulls last),'[]') into result from (
   select c.id,c.locked,orchidea_social.person(case when c.a=me then c.b else c.a end) as person,
   (select max(m.created_at) from orchidea_social.messages m where m.thread_id=c.id and not m.hidden) as last_at,
   (select m.body from orchidea_social.messages m where m.thread_id=c.id and not m.hidden order by m.created_at desc limit 1) as preview,
   (select count(*) from orchidea_social.messages m where m.thread_id=c.id and m.sender<>me and m.read_at is null and not m.hidden) as unread
   from orchidea_social.threads c where me in(c.a,c.b) order by last_at desc nulls last limit 100
  ) z; return result;
 elsif p_action='start_chat' then
  target:=public.community_current_tesseramento_id((p_data->>'person')::uuid);
  if target=me or not orchidea_social.is_public(me) or not orchidea_social.is_public(target)
   or not orchidea_social.chat_enabled(me)
   or not orchidea_social.chat_enabled(target)
   or exists(select 1 from orchidea_social.blocks b where (b.person=me and b.blocked=target) or (b.person=target and b.blocked=me)) then raise exception 'Conversazione non disponibile. Entrambi devono aver attivato i messaggi.'; end if;
  insert into orchidea_social.threads(a,b) values(least(me,target),greatest(me,target)) on conflict(a,b) do nothing;
  select t.id into tid from orchidea_social.threads t where t.a=least(me,target) and t.b=greatest(me,target);
  return jsonb_build_object('id',tid);
 elsif p_action in ('messages','send','block','unblock') then
  tid:=(p_data->>'thread')::uuid;
  select * into chat from orchidea_social.threads t where t.id=tid and me in(t.a,t.b);
  if not found then raise exception 'Conversazione non disponibile' using errcode='42501'; end if;
  other:=case when chat.a=me then chat.b else chat.a end;
  if p_action='messages' then
   update orchidea_social.messages set read_at=now() where thread_id=tid and sender<>me and read_at is null and not hidden;
   select coalesce(jsonb_agg(z order by z.created_at),'[]') into result from (
    select m.id,m.sender,m.body,m.created_at,m.read_at from orchidea_social.messages m where m.thread_id=tid and not m.hidden order by m.created_at desc,m.id desc limit 100
   ) z; return result;
  elsif p_action='block' then insert into orchidea_social.blocks values(me,other) on conflict do nothing;
  elsif p_action='unblock' then delete from orchidea_social.blocks where person=me and blocked=other;
  else
   if chat.locked or not orchidea_social.is_public(me) or not orchidea_social.is_public(other)
    or not orchidea_social.chat_enabled(me)
    or not orchidea_social.chat_enabled(other)
    or exists(select 1 from orchidea_social.blocks b where (b.person=me and b.blocked=other) or (b.person=other and b.blocked=me)) then raise exception 'Invio non disponibile'; end if;
   insert into orchidea_social.messages(thread_id,sender,body) values(tid,me,body_text);
   n:=orchidea_social.notify_person(other,me,'Nuovo messaggio',(orchidea_social.person(me)->>'name')||' ti ha scritto.','social_message','/community?tab=messages');
  end if;
  return jsonb_build_object('ok',true,'notification_id',n);
 end if;
 raise exception 'Azione non riconosciuta';
end $$;

create or replace function public.orchidea_social_photo_access(p_name text,p_write boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (
  (not p_write and public.is_admin() and exists(
    select 1 from orchidea_social.admin_audit a join orchidea_social.reports r on r.id=a.target join orchidea_social.posts p on r.kind='post' and p.id=r.target
    where a.admin_uid=auth.uid() and a.action='admin_report_detail' and a.created_at>now()-interval '10 minutes' and p.photo=p_name
  ))
  or (orchidea_social.actor() is not null and (
    split_part(p_name,'/',1)=auth.uid()::text
    or (not p_write and exists(select 1 from orchidea_social.posts p where p.photo=p_name and orchidea_social.visible_post(p.id)))
    or (not p_write and exists(select 1 from orchidea_social.stories s where s.photo=p_name and orchidea_social.story_visible(s.id)))
  ))
 )
$$;

revoke all on all functions in schema orchidea_social from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
