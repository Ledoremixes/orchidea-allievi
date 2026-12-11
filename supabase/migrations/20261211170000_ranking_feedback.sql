begin;
create table if not exists orchidea_social.ranking_feedback (
 ranking_id uuid not null references public.app_rankings(id) on delete cascade,
 tesseramento_id uuid not null references public.tesseramenti(id) on delete cascade,
 teacher_account_id uuid not null references public.app_teacher_accounts(id) on delete cascade,
 criteria text[] not null default '{}' check(criteria <@ array['tempo','tecnica','figura_completa','feeling']::text[] and array_position(criteria,null) is null),
 updated_at timestamptz not null default now(),primary key(ranking_id,tesseramento_id,teacher_account_id));
alter table orchidea_social.ranking_feedback enable row level security;
revoke all on orchidea_social.ranking_feedback from public,anon,authenticated;
create index if not exists ranking_feedback_student_idx on orchidea_social.ranking_feedback(tesseramento_id,ranking_id);
create or replace function public.orchidea_teacher_feedback(p_ranking_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare teacher_id uuid; result jsonb;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 select a.id into teacher_id from public.app_teacher_accounts a where a.auth_user_id=auth.uid() and a.access_enabled limit 1;
 if teacher_id is null then raise exception 'Accesso insegnante richiesto' using errcode='42501';end if;
 select coalesce(jsonb_object_agg(f.tesseramento_id::text,to_jsonb(f.criteria)),'{}'::jsonb) into result from orchidea_social.ranking_feedback f
 join public.get_teacher_ranking_candidates(p_ranking_id) c on c.tesseramento_id=f.tesseramento_id
 where f.ranking_id=p_ranking_id and f.teacher_account_id=teacher_id;
 return result;
end $$;
create or replace function public.orchidea_save_teacher_feedback(p_ranking_id uuid,p_tesseramento_id uuid,p_criteria text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare teacher_id uuid; selected text[];
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 select a.id into teacher_id from public.app_teacher_accounts a where a.auth_user_id=auth.uid() and a.access_enabled limit 1;
 if teacher_id is null or not exists(select 1 from public.get_teacher_ranking_candidates(p_ranking_id) c where c.tesseramento_id=p_tesseramento_id) then raise exception 'Non sei abilitato a valutare questo allievo' using errcode='42501';end if;
 if not exists(select 1 from public.app_rankings r where r.id=p_ranking_id and current_date between r.starts_on and r.ends_on and r.scoring_mode='teacher_scores') then raise exception 'La valutazione non è aperta';end if;
 if p_criteria is null or cardinality(p_criteria)>4 or array_position(p_criteria,null) is not null or not (p_criteria <@ array['tempo','tecnica','figura_completa','feeling']::text[]) then raise exception 'Categorie non valide';end if;
 select coalesce(array_agg(distinct v order by v),'{}') into selected from unnest(p_criteria) v;
 if cardinality(selected)=0 then delete from orchidea_social.ranking_feedback f where f.ranking_id=p_ranking_id and f.tesseramento_id=p_tesseramento_id and f.teacher_account_id=teacher_id;
 else insert into orchidea_social.ranking_feedback(ranking_id,tesseramento_id,teacher_account_id,criteria) values(p_ranking_id,p_tesseramento_id,teacher_id,selected)
 on conflict(ranking_id,tesseramento_id,teacher_account_id) do update set criteria=excluded.criteria,updated_at=now();
 end if;
 return jsonb_build_object('ok',true);
end $$;
create or replace function public.orchidea_my_ranking_feedback(p_ranking_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid; result jsonb;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 me:=orchidea_social.actor();
 if me is null then return '[]'::jsonb;end if;
 select coalesce(jsonb_agg(z order by z.updated_at desc),'[]') into result from (
 select f.teacher_account_id,concat_ws(' ',tp.nome,tp.cognome) as teacher_name,f.criteria,f.updated_at
 from orchidea_social.ranking_feedback f join public.app_teacher_accounts a on a.id=f.teacher_account_id join public.app_teacher_profiles tp on tp.id=a.profile_id join public.app_rankings r on r.id=f.ranking_id
 where f.ranking_id=p_ranking_id and f.tesseramento_id=me and r.visible and cardinality(f.criteria)>0
 ) z;
 return result;
end $$;
revoke all on function public.orchidea_teacher_feedback(uuid),public.orchidea_save_teacher_feedback(uuid,uuid,text[]),public.orchidea_my_ranking_feedback(uuid) from public,anon;
grant execute on function public.orchidea_teacher_feedback(uuid),public.orchidea_save_teacher_feedback(uuid,uuid,text[]),public.orchidea_my_ranking_feedback(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
