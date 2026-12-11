begin;
create or replace function public.orchidea_community_profile(p_person uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid; target uuid; result jsonb;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 me:=orchidea_social.actor();
 if me is null then raise exception 'Accesso Community richiesto' using errcode='42501';end if;
 target:=public.community_current_tesseramento_id(p_person);
 if target is null or not orchidea_social.is_public(target) then return null;end if;
 select jsonb_build_object(
 'tesseramento_id',t.id,'nome',t.nome,'cognome',t.cognome,'bio_ballerino',t.bio_ballerino,
 'balli_preferiti',coalesce(t.balli_preferiti,'{}'::text[]),'foto_profilo_path',t.foto_profilo_path,
 'likes_count',(select count(*) from public.student_profile_likes l where l.liked_tesseramento_id=t.id),
 'liked_by_me',exists(select 1 from public.student_profile_likes l where l.liked_tesseramento_id=t.id and l.liker_tesseramento_id=me),
 'followers_count',(select count(*) from public.student_profile_follows f where f.followed_tesseramento_id=t.id),
 'following_count',(select count(*) from public.student_profile_follows f where f.follower_tesseramento_id=t.id),
 'followed_by_me',exists(select 1 from public.student_profile_follows f where f.followed_tesseramento_id=t.id and f.follower_tesseramento_id=me),
 'follows_me',exists(select 1 from public.student_profile_follows f where f.followed_tesseramento_id=me and f.follower_tesseramento_id=t.id),
 'is_teacher',tl.id is not null,'teacher_profile_id',tl.id,'is_me',t.id=me)
 into result from public.tesseramenti t
 left join lateral (select tp.id from public.app_teacher_profiles tp join public.app_teacher_accounts ta on ta.profile_id=tp.id and ta.access_enabled=true where public.community_current_tesseramento_id(tp.tesseramento_id)=t.id order by tp.id limit 1) tl on true
 where t.id=target;
 return result;
end $$;
revoke all on function public.orchidea_community_profile(uuid) from public,anon;
grant execute on function public.orchidea_community_profile(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
