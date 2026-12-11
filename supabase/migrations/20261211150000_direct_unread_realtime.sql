begin;
create table if not exists public.orchidea_direct_signals (
 person_id uuid primary key references public.tesseramenti(id) on delete cascade,
 revision bigint not null default 1
);
alter table public.orchidea_direct_signals enable row level security;
revoke all on public.orchidea_direct_signals from public,anon,authenticated;
grant select on public.orchidea_direct_signals to authenticated;
create or replace function public.orchidea_direct_signal_allowed(p_person uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(orchidea_social.actor()=p_person,false)
$$;
revoke all on function public.orchidea_direct_signal_allowed(uuid) from public,anon;
grant execute on function public.orchidea_direct_signal_allowed(uuid) to authenticated;
create policy direct_signal_own on public.orchidea_direct_signals for select to authenticated using(public.orchidea_direct_signal_allowed(person_id));
create or replace function public.orchidea_direct_unread() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid; total bigint;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 me:=orchidea_social.actor();
 if me is null then return jsonb_build_object('person_id',null,'unread',0);end if;
 select count(*) into total from orchidea_social.messages m join orchidea_social.threads t on t.id=m.thread_id
 where me in(t.a,t.b) and m.sender<>me and m.read_at is null and not m.hidden;
 return jsonb_build_object('person_id',me,'unread',total);
end $$;
revoke all on function public.orchidea_direct_unread() from public,anon;
grant execute on function public.orchidea_direct_unread() to authenticated;
create index if not exists social_messages_unread_idx on orchidea_social.messages(thread_id,sender) where read_at is null and not hidden;
create or replace function orchidea_social.signal_direct_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.read_at is not distinct from new.read_at and old.hidden is not distinct from new.hidden then return new;end if;
 end if;
 insert into public.orchidea_direct_signals(person_id)
 select x.person from orchidea_social.threads t cross join lateral (values(t.a),(t.b)) x(person)
 where t.id=case when tg_op='DELETE' then old.thread_id else new.thread_id end order by x.person
 on conflict(person_id) do update set revision=public.orchidea_direct_signals.revision+1;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function orchidea_social.signal_direct_change() from public,anon,authenticated;
drop trigger if exists orchidea_direct_message_signal on orchidea_social.messages;
create trigger orchidea_direct_message_signal after insert or update of read_at,hidden or delete on orchidea_social.messages for each row execute function orchidea_social.signal_direct_change();
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orchidea_direct_signals') then
 alter publication supabase_realtime add table public.orchidea_direct_signals;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
