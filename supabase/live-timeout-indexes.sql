-- Match the existing normalized-email lookups without changing authorization semantics.
set local lock_timeout='1500ms';
set local statement_timeout='10000ms';
create index if not exists tesseramenti_game_email_lookup_idx on public.tesseramenti (lower(btrim(coalesce(email,''))));
create index if not exists profiles_game_email_lookup_idx on public.profiles (lower(btrim(email)));
