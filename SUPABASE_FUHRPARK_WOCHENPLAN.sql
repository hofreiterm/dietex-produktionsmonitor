-- Additive, separate weekly planning module. Apply only after approval.
-- Actual schedule and employee data are imported privately, never committed to Git.
create table public.fleet_drivers (
  id uuid primary key default gen_random_uuid(),
  display_label text not null check (length(btrim(display_label)) between 1 and 150),
  position integer not null default 1000 check (position >= 0),
  active boolean not null default true
);
create unique index fleet_drivers_label_unique on public.fleet_drivers (lower(btrim(display_label)));

create table public.fleet_week_plans (
  week_start date primary key check (extract(isodow from week_start) = 1),
  document jsonb not null check (
    jsonb_typeof(document) = 'object'
    and document->>'version' = '1'
    and case when jsonb_typeof(document->'columns') = 'array'
      then jsonb_array_length(document->'columns') <= 80 else false end
  ),
  updated_at timestamptz not null default now()
);
create trigger fleet_week_plan_touch before update on public.fleet_week_plans
  for each row execute function public.fleet_touch_updated_at();

alter table public.fleet_drivers enable row level security;
alter table public.fleet_week_plans enable row level security;
revoke all on public.fleet_drivers, public.fleet_week_plans from public, anon, authenticated;
grant select on public.fleet_drivers, public.fleet_week_plans to authenticated;
grant insert (display_label, position) on public.fleet_drivers to authenticated;
grant insert (week_start, document), update (document) on public.fleet_week_plans to authenticated;

create policy "Read own fleet driver directory" on public.fleet_drivers for select to authenticated using (
  exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
);
create policy "Fleet editors add drivers" on public.fleet_drivers for insert to authenticated with check (
  exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid())) and
  exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
);
create policy "Read fleet weekly plans" on public.fleet_week_plans for select to authenticated using (
  exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
);
create policy "Fleet editors create weekly plans" on public.fleet_week_plans for insert to authenticated with check (
  exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid())) and
  exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
);
create policy "Fleet editors update weekly plans" on public.fleet_week_plans for update to authenticated using (
  exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid())) and
  exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
) with check (
  exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid())) and
  exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
);
