begin;
alter table orchidea_social.stories add column if not exists media_type text not null default 'photo' check(media_type in ('photo','video'));
create index if not exists social_posts_author_date_idx on orchidea_social.posts(author,created_at desc,id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('orchidea-story-videos','orchidea-story-videos',false,52428800,array['video/mp4','video/webm']) on conflict(id) do nothing;
create or replace function public.orchidea_story_video_access(p_name text,p_write boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and orchidea_social.actor() is not null and
 (split_part(p_name,'/',1)=auth.uid()::text or (not p_write and exists(select 1 from orchidea_social.stories s where s.media_type='video' and s.photo=p_name and orchidea_social.story_visible(s.id))))
$$;
revoke all on function public.orchidea_story_video_access(text,boolean) from public,anon;
grant execute on function public.orchidea_story_video_access(text,boolean) to authenticated;
create policy orchidea_story_video_upload on storage.objects for insert to authenticated with check(bucket_id='orchidea-story-videos' and public.orchidea_story_video_access(name,true));
create policy orchidea_story_video_read on storage.objects for select to authenticated using(bucket_id='orchidea-story-videos' and public.orchidea_story_video_access(name,false));
create policy orchidea_story_video_delete on storage.objects for delete to authenticated using(bucket_id='orchidea-story-videos' and public.orchidea_story_video_access(name,true));
create or replace function public.orchidea_story_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid; sid uuid; result jsonb; path text; media text; story orchidea_social.stories%rowtype;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 me:=orchidea_social.actor();
 if me is null then raise exception 'Accesso Community richiesto' using errcode='42501';end if;
 if p_action='list' then
  select coalesce(jsonb_agg(z order by z.created_at desc),'[]') into result from (
   select s.id,s.author,orchidea_social.person(s.author) as person,s.photo,s.media_type,s.caption,s.created_at,s.expires_at,
    exists(select 1 from orchidea_social.story_views v where v.story_id=s.id and v.viewer=me) as seen,
    case when s.author=me then (select count(*) from orchidea_social.story_views v where v.story_id=s.id) else null end as views
   from orchidea_social.stories s where not s.hidden and s.expires_at>now() and orchidea_social.is_public(s.author)
   order by s.created_at desc limit 200
  ) z;return result;
 elsif p_action='publish' then
  if not orchidea_social.is_public(me) then raise exception 'Rendi visibile il profilo prima di pubblicare';end if;
  path:=p_data->>'photo';
  media:=coalesce(p_data->>'media_type','photo');
  if media not in ('photo','video') then raise exception 'Formato non valido'; end if;
  if path is null or split_part(path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects o where o.bucket_id=case when media='video' then 'orchidea-story-videos' else 'orchidea-social' end and o.name=path) then raise exception 'Foto non valida';end if;
  insert into orchidea_social.stories(author,photo,caption,media_type) values(me,path,coalesce(p_data->>'caption',''),media) returning id into sid;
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

create or replace function public.orchidea_profile_posts(p_person uuid default null,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid; target uuid; result jsonb;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 me:=orchidea_social.actor();
 if me is null then raise exception 'Accesso Community richiesto' using errcode='42501';end if;
 target:=case when p_person is null then me else public.community_current_tesseramento_id(p_person) end;
 if target is null or (target<>me and not orchidea_social.is_public(target)) then return '[]'::jsonb;end if;
  select coalesce(jsonb_agg(z order by z.created_at desc,z.id desc),'[]') into result from (
   select p.id,p.author,orchidea_social.person(p.author) as person,p.body,p.photo,p.event_key,p.event_title,p.event_date,p.created_at,
   (select count(*) from orchidea_social.likes l where l.post_id=p.id) as likes,
   exists(select 1 from orchidea_social.likes l where l.post_id=p.id and l.person=me) as liked,
   (select count(*) from orchidea_social.comments c where c.post_id=p.id and not c.hidden and orchidea_social.is_public(c.person)) as comments,
   (select count(*) from orchidea_social.votes v where v.post_id=p.id and v.answer) as yes,
   (select count(*) from orchidea_social.votes v where v.post_id=p.id and not v.answer) as no,
   (select v.answer from orchidea_social.votes v where v.post_id=p.id and v.person=me) as my_vote
   from orchidea_social.posts p where not p.hidden and p.author=target and (p.author=me or orchidea_social.is_public(p.author))
   order by p.created_at desc,p.id desc limit 24 offset greatest(0,least(10000,coalesce(p_offset,0)))
  ) z; return result;
end $$;
revoke all on function public.orchidea_profile_posts(uuid,integer) from public,anon;
grant execute on function public.orchidea_profile_posts(uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
