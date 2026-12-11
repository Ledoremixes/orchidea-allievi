begin;
create or replace function public.orchidea_post_likes(p_post uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or orchidea_social.actor() is null then raise exception 'Accesso Community richiesto' using errcode='42501';end if;
 if not orchidea_social.visible_post(p_post) then raise exception 'Post non disponibile' using errcode='42501';end if;
 select coalesce(jsonb_agg(orchidea_social.person(l.person) order by t.cognome,t.nome,t.id),'[]'::jsonb) into result
 from orchidea_social.likes l join public.tesseramenti t on t.id=l.person
 where l.post_id=p_post and orchidea_social.is_public(l.person);
 return result;
end $$;
revoke all on function public.orchidea_post_likes(uuid) from public,anon;
grant execute on function public.orchidea_post_likes(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
