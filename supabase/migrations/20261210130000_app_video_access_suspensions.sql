-- Orchidea Allievi: accesso ai video gestito separatamente dalle iscrizioni Nova.
-- Sospendere un video NON modifica stato, rinnovo_attivo, date o quote in iscrizioni_corsi.
create table if not exists public.app_video_access_suspensions (
  enrollment_id uuid primary key references public.iscrizioni_corsi(id) on delete cascade,
  suspended_at timestamptz not null default now(),
  suspended_by uuid default auth.uid()
);

alter table public.app_video_access_suspensions enable row level security;

grant select, insert, delete on public.app_video_access_suspensions to authenticated;
revoke all on public.app_video_access_suspensions from anon;

drop policy if exists "Admin gestisce blocchi video" on public.app_video_access_suspensions;
create policy "Admin gestisce blocchi video"
on public.app_video_access_suspensions for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Allievo legge propri blocchi video" on public.app_video_access_suspensions;
create policy "Allievo legge propri blocchi video"
on public.app_video_access_suspensions for select to authenticated
using (
  exists (
    select 1
    from public.iscrizioni_corsi ic
    join public.tesseramenti t on t.id = ic.tesseramento_id
    where ic.id = app_video_access_suspensions.enrollment_id
      and (
        t.auth_user_id = (select auth.uid())
        or lower(trim(coalesce(t.email,''))) = lower(trim(coalesce((select auth.jwt()) ->> 'email','')))
      )
  )
);

-- Apply the independent block to BOTH metadata and private Storage files:
-- hiding a card alone would not block direct attempts to get a new signed URL.
drop policy if exists "Utente vede video dei propri corsi" on public.video_corsi;
create policy "Utente vede video dei propri corsi"
on public.video_corsi for select to authenticated
using (
  pubblicato = true
  and exists (
    select 1
    from public.iscrizioni_corsi ic
    join public.tesseramenti t on t.id = ic.tesseramento_id
    where ic.corso_id = video_corsi.corso_id
      and ic.stato = 'attivo'
      and coalesce(ic.rinnovo_attivo, true) = true
      and not exists (
        select 1 from public.app_video_access_suspensions s
        where s.enrollment_id = ic.id
      )
      and (
        t.auth_user_id = (select auth.uid())
        or lower(trim(coalesce(t.email,''))) = lower(trim(coalesce((select auth.jwt()) ->> 'email','')))
      )
  )
);

drop policy if exists "Allievo legge storage video propri corsi" on storage.objects;
create policy "Allievo legge storage video propri corsi"
on storage.objects for select to authenticated
using (
  bucket_id = 'course-videos'
  and exists (
    select 1
    from public.video_corsi v
    join public.iscrizioni_corsi ic on ic.corso_id = v.corso_id
    join public.tesseramenti t on t.id = ic.tesseramento_id
    where v.storage_path = objects.name
      and v.pubblicato = true
      and ic.stato = 'attivo'
      and coalesce(ic.rinnovo_attivo, true) = true
      and not exists (
        select 1 from public.app_video_access_suspensions s
        where s.enrollment_id = ic.id
      )
      and (
        t.auth_user_id = (select auth.uid())
        or lower(trim(coalesce(t.email,''))) = lower(trim(coalesce((select auth.jwt()) ->> 'email','')))
      )
  )
);

notify pgrst, 'reload schema';