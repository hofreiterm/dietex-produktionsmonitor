-- Additive fleet master fields and personal trip records.
begin;
alter table public.fleet_tours add column planned_start_time time without time zone
  check (planned_start_time < time '24:00' and extract(minute from planned_start_time)::int % 15 = 0 and extract(second from planned_start_time)=0);
grant insert(planned_start_time), update(planned_start_time) on public.fleet_tours to authenticated;
alter table public.fleet_vehicles add column required_license text
  check (required_license in ('B','BE','C1','C1E','C','CE'));
grant insert(required_license), update(required_license) on public.fleet_vehicles to authenticated;
create table public.fleet_trip_log(
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
  trip_date date not null,
  vehicle_id uuid not null references public.fleet_vehicles(id) on delete restrict,
  vehicle_label text not null check(length(btrim(vehicle_label)) between 1 and 80),
  route text not null check(length(btrim(route)) between 1 and 250),
  start_time time without time zone,
  end_time time without time zone,
  km_start integer check(km_start between 0 and 9999999),
  km_end integer check(km_end between 0 and 9999999),
  notes text check(length(notes)<=500),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(km_start is null or km_end is null or km_end>=km_start)
);
create index fleet_trip_log_driver_date on public.fleet_trip_log(driver_id,trip_date) where archived_at is null;
create trigger fleet_trip_log_touch before update on public.fleet_trip_log for each row execute function public.fleet_touch_updated_at();
alter table public.fleet_trip_log enable row level security;
revoke all on public.fleet_trip_log from public,anon,authenticated;
grant select on public.fleet_trip_log to authenticated;
grant insert (driver_id,trip_date,vehicle_id,vehicle_label,route,start_time,end_time,km_start,km_end,notes),
 update (trip_date,vehicle_id,vehicle_label,route,start_time,end_time,km_start,km_end,notes,archived_at)
 on public.fleet_trip_log to authenticated;
create policy "Fleet viewers read trip records" on public.fleet_trip_log for select to authenticated using (
 exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and
 exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors create trip records" on public.fleet_trip_log for insert to authenticated with check (
 exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and
 exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and
 exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors correct trip records" on public.fleet_trip_log for update to authenticated using (
 exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and
 exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and
 exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
) with check (
 exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and
 exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and
 exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
commit;
