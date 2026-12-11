begin;
alter table public.app_rankings drop constraint app_rankings_scoring_mode_check;
alter table public.app_rankings add constraint app_rankings_scoring_mode_check check(scoring_mode in ('likes','teacher_scores','manual_points','teacher_feedback'));
alter table public.app_rankings add constraint app_rankings_feedback_no_rewards check(scoring_mode <> 'teacher_feedback' or (not show_scores_to_students and first_place_reward_points=0 and second_place_reward_points=0 and third_place_reward_points=0));
CREATE OR REPLACE FUNCTION public.admin_grant_ranking_rewards(p_ranking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ranking public.app_rankings%rowtype;
  v_row record;
  v_points integer;
  v_result jsonb;
  v_awarded integer := 0;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'message', 'Operazione non consentita.'); end if;

  select * into v_ranking from public.app_rankings where id = p_ranking_id for update;
  if v_ranking.id is null then return jsonb_build_object('ok', false, 'message', 'Classifica non trovata.'); end if;
  if v_ranking.scoring_mode = 'teacher_feedback' then return jsonb_build_object('ok',false,'message','I suggerimenti non prevedono premi.'); end if;
  if v_ranking.awards_granted_at is not null then return jsonb_build_object('ok', false, 'message', 'I premi di questa classifica sono già stati assegnati.'); end if;
  if current_date <= v_ranking.ends_on then return jsonb_build_object('ok', false, 'message', 'Puoi assegnare i premi solo dopo la fine della classifica.'); end if;
  for v_row in
    select * from public.get_ranking_leaderboard(p_ranking_id, 3) order by "position"
  loop
    v_points := case v_row."position"
      when 1 then v_ranking.first_place_reward_points
      when 2 then v_ranking.second_place_reward_points
      when 3 then v_ranking.third_place_reward_points
      else 0 end;

    if coalesce(v_points,0) > 0 then
      execute 'select public.admin_adjust_reward_points($1,$2,$3)'
        into v_result
        using v_row.tesseramento_id, v_points, 'Premio classifica: ' || v_ranking.title || ' · ' || v_row."position" || '° posto';
      if coalesce((v_result ->> 'ok')::boolean, true) = false then
        raise exception 'Impossibile assegnare il premio al %° classificato: %', v_row."position", coalesce(v_result ->> 'message', 'errore sconosciuto');
      end if;
      v_awarded := v_awarded + 1;
    end if;
  end loop;

  update public.app_rankings set awards_granted_at = now(), updated_at = now() where id = p_ranking_id;
  return jsonb_build_object('ok', true, 'awarded', v_awarded, 'message', 'Premi classifica assegnati.');
end;
$function$;
CREATE OR REPLACE FUNCTION public.get_app_rankings()
 RETURNS TABLE(id uuid, title text, description text, scoring_mode text, course_id uuid, course_name text, starts_on date, ends_on date, visible boolean, show_scores_to_students boolean, first_place_reward_points integer, second_place_reward_points integer, third_place_reward_points integer, awards_granted_at timestamp with time zone, status text, can_teacher_vote boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with my_teacher as (
    select a.id as teacher_account_id, a.profile_id
    from public.app_teacher_accounts a
    where a.auth_user_id = auth.uid() and a.access_enabled = true
    limit 1
  )
  select
    r.id,
    r.title,
    r.description,
    r.scoring_mode,
    r.course_id,
    c.nome as course_name,
    r.starts_on,
    r.ends_on,
    r.visible,
    r.show_scores_to_students,
    r.first_place_reward_points,
    r.second_place_reward_points,
    r.third_place_reward_points,
    r.awards_granted_at,
    case when current_date < r.starts_on then 'upcoming'
         when current_date > r.ends_on then 'ended'
         else 'active' end as status,
    case when r.scoring_mode in ('teacher_scores','teacher_feedback') and r.course_id is not null and exists (
      select 1
      from my_teacher mt
      join public.app_teacher_profile_courses pc on pc.profile_id = mt.profile_id
      where pc.corso_id = r.course_id
    ) then true else false end as can_teacher_vote
  from public.app_rankings r
  left join public.corsi c on c.id = r.course_id
  where r.visible = true
     or public.is_admin()
     or (
       r.scoring_mode in ('teacher_scores','teacher_feedback')
       and r.course_id is not null
       and exists (
         select 1
         from my_teacher mt
         join public.app_teacher_profile_courses pc on pc.profile_id = mt.profile_id
         where pc.corso_id = r.course_id
       )
     )
  order by
    case when current_date between r.starts_on and r.ends_on then 0 when current_date < r.starts_on then 1 else 2 end,
    r.starts_on desc,
    r.created_at desc;
$function$;
CREATE OR REPLACE FUNCTION public.get_ranking_leaderboard(p_ranking_id uuid, p_limit integer DEFAULT 100)
 RETURNS TABLE("position" integer, tesseramento_id uuid, nome text, cognome text, foto_profilo_path text, balli_preferiti text[], score numeric, votes_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ranking public.app_rankings%rowtype;
  v_can_teacher boolean := false;
  v_is_admin boolean := false;
  v_show_score boolean := false;
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 250));
begin
  select *
    into v_ranking
  from public.app_rankings
  where id = p_ranking_id;

  if v_ranking.id is null or v_ranking.scoring_mode = 'teacher_feedback' then
    return;
  end if;

  v_is_admin := public.is_admin();

  if v_ranking.scoring_mode = 'teacher_scores'
     and v_ranking.course_id is not null then
    select exists (
      select 1
      from public.app_teacher_accounts a
      join public.app_teacher_profile_courses pc
        on pc.profile_id = a.profile_id
      where a.auth_user_id = auth.uid()
        and a.access_enabled = true
        and pc.corso_id = v_ranking.course_id
    )
    into v_can_teacher;
  end if;

  if not v_ranking.visible
     and not v_is_admin
     and not v_can_teacher then
    return;
  end if;

  v_show_score :=
    v_ranking.show_scores_to_students
    or v_is_admin
    or v_can_teacher;

  -- =======================================================
  -- 1) CLASSIFICA MI PIACE
  -- Parte DAI LIKE, non da tutti i tesserati.
  -- Gli insegnanti restano fuori dalla classifica generale.
  -- =======================================================
  if v_ranking.scoring_mode = 'likes' then
    return query
    with scores as (
      select
        l.liked_tesseramento_id as id,
        count(*)::numeric as raw_score
      from public.student_profile_likes l
      where l.created_at >= v_ranking.starts_on::timestamp
        and l.created_at < (v_ranking.ends_on + 1)::timestamp
      group by l.liked_tesseramento_id
    ),
    eligible as (
      select
        t.id,
        t.nome,
        t.cognome,
        t.foto_profilo_path,
        coalesce(t.balli_preferiti, '{}'::text[]) as balli_preferiti,
        s.raw_score
      from scores s
      join public.tesseramenti t
        on t.id = s.id
      where t.is_corsista = true
        and t.tessera_attiva is distinct from false

        -- Privacy: per gli allievi normali il profilo deve essere pubblico.
        and (
          t.profilo_community_pubblico = true
          or v_is_admin
          or v_can_teacher
        )

        -- La classifica generale Like è solo allievi.
        and not exists (
          select 1
          from public.app_teacher_profiles tp
          where tp.tesseramento_id = t.id
        )

        -- Se in futuro la classifica Like è limitata a un corso.
        and (
          v_ranking.course_id is null
          or exists (
            select 1
            from public.iscrizioni_corsi ic
            where ic.tesseramento_id = t.id
              and ic.corso_id = v_ranking.course_id
              and lower(coalesce(ic.stato, 'attivo'))
                    not in ('annullato','cancellato','rimosso','inactive','non_attivo')
              and coalesce(ic.rinnovo_attivo, true) = true
          )
        )
    ),
    ordered as (
      select
        e.*,
        row_number() over (
          order by
            e.raw_score desc,
            e.cognome nulls last,
            e.nome nulls last,
            e.id
        )::integer as pos
      from eligible e
      where e.raw_score > 0
    )
    select
      o.pos,
      o.id,
      o.nome,
      o.cognome,
      o.foto_profilo_path,
      o.balli_preferiti,
      case when v_show_score then o.raw_score else null end,
      0::integer
    from ordered o
    order by o.pos
    limit v_limit;

    return;
  end if;

  -- =======================================================
  -- 2) CLASSIFICA VOTI INSEGNANTI
  -- Parte direttamente dai voti di QUELLA classifica.
  -- =======================================================
  if v_ranking.scoring_mode = 'teacher_scores' then
    return query
    with scores as (
      select
        v.tesseramento_id as id,
        round(
          avg(
            (v.tempo + v.tecnica + v.figura_completa + v.feeling)::numeric / 4.0
          ),
          2
        ) as raw_score,
        count(*)::integer as vote_count
      from public.ranking_teacher_votes v
      where v.ranking_id = v_ranking.id
      group by v.tesseramento_id
    ),
    eligible as (
      select
        t.id,
        t.nome,
        t.cognome,
        t.foto_profilo_path,
        coalesce(t.balli_preferiti, '{}'::text[]) as balli_preferiti,
        s.raw_score,
        s.vote_count
      from scores s
      join public.tesseramenti t
        on t.id = s.id
      where t.tessera_attiva is distinct from false
        and (
          t.profilo_community_pubblico = true
          or v_is_admin
          or v_can_teacher
        )
    ),
    ordered as (
      select
        e.*,
        row_number() over (
          order by
            e.raw_score desc,
            e.cognome nulls last,
            e.nome nulls last,
            e.id
        )::integer as pos
      from eligible e
    )
    select
      o.pos,
      o.id,
      o.nome,
      o.cognome,
      o.foto_profilo_path,
      o.balli_preferiti,
      case when v_show_score then o.raw_score else null end,
      o.vote_count
    from ordered o
    order by o.pos
    limit v_limit;

    return;
  end if;

  -- =======================================================
  -- 3) CLASSIFICA PUNTI MANUALI
  -- Parte direttamente dai movimenti della classifica.
  -- =======================================================
  return query
  with scores as (
    select
      mp.tesseramento_id as id,
      sum(mp.points)::numeric as raw_score
    from public.ranking_manual_points mp
    where mp.ranking_id = v_ranking.id
    group by mp.tesseramento_id
  ),
  eligible as (
    select
      t.id,
      t.nome,
      t.cognome,
      t.foto_profilo_path,
      coalesce(t.balli_preferiti, '{}'::text[]) as balli_preferiti,
      s.raw_score
    from scores s
    join public.tesseramenti t
      on t.id = s.id
    where t.tessera_attiva is distinct from false
      and (
        t.profilo_community_pubblico = true
        or v_is_admin
        or v_can_teacher
      )
      and (
        v_ranking.course_id is null
        or exists (
          select 1
          from public.iscrizioni_corsi ic
          where ic.tesseramento_id = t.id
            and ic.corso_id = v_ranking.course_id
            and lower(coalesce(ic.stato, 'attivo'))
                  not in ('annullato','cancellato','rimosso','inactive','non_attivo')
            and coalesce(ic.rinnovo_attivo, true) = true
        )
      )
  ),
  ordered as (
    select
      e.*,
      row_number() over (
        order by
          e.raw_score desc,
          e.cognome nulls last,
          e.nome nulls last,
          e.id
      )::integer as pos
    from eligible e
  )
  select
    o.pos,
    o.id,
    o.nome,
    o.cognome,
    o.foto_profilo_path,
    o.balli_preferiti,
    case when v_show_score then o.raw_score else null end,
    0::integer
  from ordered o
  order by o.pos
  limit v_limit;
end;
$function$;
CREATE OR REPLACE FUNCTION public.get_teacher_ranking_candidates(p_ranking_id uuid)
 RETURNS TABLE(tesseramento_id uuid, nome text, cognome text, foto_profilo_path text, tempo integer, tecnica integer, figura_completa integer, feeling integer, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ranking public.app_rankings%rowtype;
  v_teacher_account_id uuid;
  v_profile_id uuid;
begin
  select * into v_ranking from public.app_rankings where id = p_ranking_id;
  if v_ranking.id is null or v_ranking.scoring_mode not in ('teacher_scores','teacher_feedback') or v_ranking.course_id is null then return; end if;

  select a.id, a.profile_id into v_teacher_account_id, v_profile_id
  from public.app_teacher_accounts a
  where a.auth_user_id = auth.uid() and a.access_enabled = true
  limit 1;

  if v_teacher_account_id is null or not exists (
    select 1 from public.app_teacher_profile_courses pc
    where pc.profile_id = v_profile_id and pc.corso_id = v_ranking.course_id
  ) then
    return;
  end if;

  return query
  select distinct
    t.id,
    t.nome,
    t.cognome,
    t.foto_profilo_path,
    v.tempo::integer,
    v.tecnica::integer,
    v.figura_completa::integer,
    v.feeling::integer,
    v.updated_at
  from public.iscrizioni_corsi ic
  join public.tesseramenti t on t.id = ic.tesseramento_id
  left join public.ranking_teacher_votes v
    on v.ranking_id = v_ranking.id
   and v.tesseramento_id = t.id
   and v.teacher_account_id = v_teacher_account_id
  where ic.corso_id = v_ranking.course_id
    and lower(coalesce(ic.stato,'attivo')) not in ('annullato','cancellato','rimosso','inactive','non_attivo')
    and coalesce(ic.rinnovo_attivo, true) = true
  order by t.cognome nulls last, t.nome nulls last;
end;
$function$;
CREATE OR REPLACE FUNCTION public.orchidea_save_teacher_feedback(p_ranking_id uuid, p_tesseramento_id uuid, p_criteria text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare teacher_id uuid; selected text[];
begin
 if auth.uid() is null then raise exception 'Accesso richiesto' using errcode='42501';end if;
 select a.id into teacher_id from public.app_teacher_accounts a where a.auth_user_id=auth.uid() and a.access_enabled limit 1;
 if teacher_id is null or not exists(select 1 from public.get_teacher_ranking_candidates(p_ranking_id) c where c.tesseramento_id=p_tesseramento_id) then raise exception 'Non sei abilitato a valutare questo allievo' using errcode='42501';end if;
 if not exists(select 1 from public.app_rankings r where r.id=p_ranking_id and current_date between r.starts_on and r.ends_on and r.scoring_mode in ('teacher_scores','teacher_feedback')) then raise exception 'La valutazione non è aperta';end if;
 if p_criteria is null or cardinality(p_criteria)>4 or array_position(p_criteria,null) is not null or not (p_criteria <@ array['tempo','tecnica','figura_completa','feeling']::text[]) then raise exception 'Categorie non valide';end if;
 select coalesce(array_agg(distinct v order by v),'{}') into selected from unnest(p_criteria) v;
 if cardinality(selected)=0 then delete from orchidea_social.ranking_feedback f where f.ranking_id=p_ranking_id and f.tesseramento_id=p_tesseramento_id and f.teacher_account_id=teacher_id;
 else insert into orchidea_social.ranking_feedback(ranking_id,tesseramento_id,teacher_account_id,criteria) values(p_ranking_id,p_tesseramento_id,teacher_id,selected)
 on conflict(ranking_id,tesseramento_id,teacher_account_id) do update set criteria=excluded.criteria,updated_at=now();
 end if;
 return jsonb_build_object('ok',true);
end $function$;
notify pgrst,'reload schema';
commit;
