-- Sun Latin Week 2027: independent private experience, using existing slw27.rooms/guests.
-- The launch switch is intentionally not exposed to the client. Never enable without approval.
create schema if not exists slw_experience;
revoke all on schema slw_experience from public, anon, authenticated;
grant usage on schema slw_experience to authenticated;

create table slw_experience.settings (
  singleton boolean primary key default true check (singleton),
  preview_owner uuid not null,
  published boolean not null default false,
  revision integer not null default 0,
  program jsonb not null default '[]'::jsonb check (jsonb_typeof(program)='array'),
  themes jsonb not null default '{}'::jsonb check (jsonb_typeof(themes)='object'),
  announcement text not null default ''
);
alter table slw_experience.settings enable row level security;
revoke all on slw_experience.settings from public,anon,authenticated;
insert into slw_experience.settings(preview_owner)
select p.user_id from public.profiles p
where lower(p.email)='manuelmia01385@gmail.com' and p.role='admin' and p.is_active
and exists (select 1 from public.tesseramenti t where t.auth_user_id=p.user_id
            and lower(t.nome)='manuel' and lower(t.cognome)='ledo');
do $$ begin
  if (select count(*) from slw_experience.settings) <> 1 then raise exception 'SLW preview owner not uniquely verified'; end if;
end $$;

create table slw_experience.messages (
  id bigint generated always as identity primary key,
  room_id bigint not null references slw27.rooms(id) on delete cascade,
  sender_user_id uuid not null,
  sender_ref text not null,
  sender_name text not null,
  audience text[] not null,
  nonce uuid not null,
  body text not null check (char_length(body)<=2000),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid,
  unique(sender_user_id,nonce)
);
alter table slw_experience.messages enable row level security;
revoke all on slw_experience.messages from public,anon,authenticated;
create index slw_experience_messages_room_id_idx on slw_experience.messages(room_id,id desc);
create index slw_experience_messages_sender_at_idx on slw_experience.messages(sender_user_id,created_at desc);

-- No email/name matching for room membership. The booking's exact tesseramento ref
-- must match an account-linked tesseramento. Ambiguous assignments fail closed.
create function slw_experience.my_guest()
returns table(room_id bigint, guest_ref text, guest_name text)
language sql stable security definer set search_path='' as $$
  with matches as (
    select distinct g.room, g.ref, g.label
    from slw27.guests g join public.tesseramenti t on g.ref='t'||t.id::text
    where auth.uid() is not null
      and (t.auth_user_id=auth.uid() or (t.auth_user_id is null and t.user_id=auth.uid()))
  )
  select room,ref,label from matches
  where (select count(*) from matches)=1
$$;
revoke all on function slw_experience.my_guest() from public,anon,authenticated;

create function slw_experience.access()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cfg slw_experience.settings%rowtype;
        admin_ok boolean:=false; allowed boolean:=false;
begin
  if uid is null then return jsonb_build_object('allowed',false); end if;
  select * into cfg from slw_experience.settings where singleton;
  if not found or (not cfg.published and uid<>cfg.preview_owner) then
    return jsonb_build_object('allowed',false);
  end if;
  select exists(select 1 from public.profiles p where p.user_id=uid and p.role='admin' and p.is_active) into admin_ok;
  allowed := (uid=cfg.preview_owner and admin_ok)
             or (cfg.published and (admin_ok or exists(select 1 from slw_experience.my_guest())));
  return jsonb_build_object('allowed',allowed,'admin',allowed and admin_ok,'preview',allowed and not cfg.published);
end $$;
revoke all on function slw_experience.access() from public,anon,authenticated;
grant execute on function slw_experience.access() to authenticated;

create function slw_experience.operate(p_op text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); access_info jsonb:=slw_experience.access();
        cfg slw_experience.settings%rowtype; membership record; rid bigint;
        before_id bigint; new_id bigint; msg_body text; msg_nonce uuid; result jsonb;
        admin_ok boolean:=coalesce((access_info->>'admin')::boolean,false);
        item jsonb; theme_key text; theme_value jsonb;
begin
  if uid is null or not coalesce((access_info->>'allowed')::boolean,false) then raise insufficient_privilege using message='SLW non disponibile'; end if;
  select * into cfg from slw_experience.settings where singleton;
  select * into membership from slw_experience.my_guest();
  if p_op='dashboard' then
    return jsonb_build_object('access',access_info,'program',cfg.program,'themes',cfg.themes,
      'announcement',cfg.announcement,'revision',cfg.revision,
      'room',(select jsonb_build_object('id',r.id,'hotel',r.hotel,'beds',r.beds,'room_type',r.room_type,
        'members',(select coalesce(jsonb_agg(jsonb_build_object('name',g.label,'mine',g.ref=membership.guest_ref) order by g.pos),'[]'::jsonb) from slw27.guests g where g.room=r.id))
        from slw27.rooms r where r.id=membership.room_id));
  elsif p_op in ('admin_rooms','admin_chat','moderate','save_content') and not admin_ok then
    raise insufficient_privilege using message='Operazione non consentita';
  elsif p_op='admin_rooms' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'hotel',r.hotel,'beds',r.beds,'room_type',r.room_type,
      'members',(select coalesce(jsonb_agg(g.label order by g.pos),'[]'::jsonb) from slw27.guests g where g.room=r.id),
      'message_count',(select count(*) from slw_experience.messages m where m.room_id=r.id and m.removed_at is null)) order by r.id),'[]'::jsonb)
      from slw27.rooms r);
  elsif p_op in ('chat','admin_chat') then
    rid:=(p_payload->>'room_id')::bigint; before_id:=nullif(p_payload->>'before','')::bigint;
    if rid is null or not exists(select 1 from slw27.rooms where id=rid) then raise insufficient_privilege; end if;
    if p_op='chat' and (membership.room_id is null or rid<>membership.room_id) then raise insufficient_privilege; end if;
    return (select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb) from (
      select m.id,m.sender_name as name,m.sender_user_id=uid as mine,
        case when m.removed_at is not null then '' else m.body end as body,m.created_at,
        m.removed_at is not null as removed
      from slw_experience.messages m
      where m.room_id=rid and (before_id is null or m.id<before_id)
        and (p_op='admin_chat' or membership.guest_ref=any(m.audience))
      order by m.id desc limit 60) s);
  elsif p_op='send' then
    rid:=(p_payload->>'room_id')::bigint;
    if membership.room_id is null or rid is distinct from membership.room_id then raise insufficient_privilege; end if;
    msg_body:=btrim(coalesce(p_payload->>'body','')); msg_nonce:=(p_payload->>'nonce')::uuid;
    if char_length(msg_body) not between 1 and 2000 or msg_nonce is null then raise exception 'Messaggio non valido'; end if;
    -- Serialize only sends by this account, not the room or event.
    perform pg_advisory_xact_lock(hashtextextended('slw27-send:'||uid::text,0));
    select id into new_id from slw_experience.messages where sender_user_id=uid and nonce=msg_nonce and room_id=rid;
    if not found then
      if (select count(*) from slw_experience.messages where sender_user_id=uid and created_at>now()-interval '10 seconds')>=5 then
        raise exception 'Troppi messaggi, riprova tra qualche secondo';
      end if;
      insert into slw_experience.messages(room_id,sender_user_id,sender_ref,sender_name,audience,nonce,body)
      select rid,uid,membership.guest_ref,membership.guest_name,
        array(select g.ref from slw27.guests g where g.room=rid),msg_nonce,msg_body
      returning id into new_id;
    end if;
    return (select jsonb_build_object('id',id,'name',sender_name,'mine',true,'body',case when removed_at is null then body else '' end,'created_at',created_at,'removed',removed_at is not null)
      from slw_experience.messages where id=new_id);
  elsif p_op='moderate' then
    rid:=(p_payload->>'room_id')::bigint;
    update slw_experience.messages set body='',removed_at=now(),removed_by=uid
      where id=(p_payload->>'id')::bigint and room_id=rid and removed_at is null;
    return jsonb_build_object('ok',true);
  elsif p_op='save_content' then
    if jsonb_typeof(p_payload->'program') is distinct from 'array' or jsonb_array_length(p_payload->'program')>200
       or jsonb_typeof(p_payload->'themes') is distinct from 'object' or length(coalesce(p_payload->>'announcement',''))>1500 then raise exception 'Contenuti non validi'; end if;
    for item in select value from jsonb_array_elements(p_payload->'program') loop
      if jsonb_typeof(item)<>'object' or length(btrim(coalesce(item->>'title',''))) not between 1 and 120
         or coalesce(item->>'day','') not in ('Venerdì','Sabato','Domenica','Lunedì')
         or coalesce(item->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or length(coalesce(item->>'style',''))>50 or length(coalesce(item->>'location',''))>100
         or length(coalesce(item->>'teacher',''))>100 then raise exception 'Stage non valido'; end if;
    end loop;
    for theme_key,theme_value in select key,value from jsonb_each(p_payload->'themes') loop
      if theme_key not in ('Venerdì','Sabato','Domenica') or jsonb_typeof(theme_value)<>'object'
         or length(coalesce(theme_value->>'title',''))>100 or length(coalesce(theme_value->>'detail',''))>500 then
        raise exception 'Tema non valido';
      end if;
    end loop;
    update slw_experience.settings set program=p_payload->'program',themes=p_payload->'themes',
      announcement=coalesce(p_payload->>'announcement',''),revision=revision+1
      where singleton and revision=(p_payload->>'revision')::int;
    if not found then raise exception 'Contenuti aggiornati altrove: ricarica prima di salvare'; end if;
    return jsonb_build_object('revision',cfg.revision+1);
  else raise exception 'Operazione non valida';
  end if;
end $$;
revoke all on function slw_experience.operate(text,jsonb) from public,anon,authenticated;
grant execute on function slw_experience.operate(text,jsonb) to authenticated;

-- Public invoker functions only; private functions check authorization for every call.
create function public.orchidea_slw_experience(p_op text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select slw_experience.operate(p_op,p_payload)
$$;
revoke all on function public.orchidea_slw_experience(text,jsonb) from public,anon,authenticated;
grant execute on function public.orchidea_slw_experience(text,jsonb) to authenticated;

-- No extra startup request: extend the existing context with an access flag only.
create or replace function public.orchidea_app_context() returns jsonb
language sql stable security invoker set search_path='' as $$
 select case when auth.uid() is null then null else jsonb_build_object(
 'student',(select to_jsonb(t) from public.get_my_tesseramento() t limit 1),
 'teacher',(select to_jsonb(t) from public.get_my_teacher_account() t limit 1),
 'admin',public.is_admin(),
 'slw',slw_experience.access()) end
$$;
revoke all on function public.orchidea_app_context() from public,anon,authenticated;
grant execute on function public.orchidea_app_context() to authenticated;
