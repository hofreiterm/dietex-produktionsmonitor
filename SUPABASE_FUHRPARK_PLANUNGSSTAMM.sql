-- Additive planning master data. Requires the fleet editing and weekly plan migrations.
alter table public.fleet_drivers
  add column weekly_hours numeric(5,2) check (weekly_hours > 0 and weekly_hours <= 80),
  add column max_workdays integer check (max_workdays between 1 and 6),
  add column fixed_days integer[] not null default '{}' check (fixed_days <@ array[0,1,2,3,4,5]),
  add column license_classes text[] not null default '{}' check (license_classes <@ array['B','BE','C','CE','C1','C1E','E']),
  add column preferred_vehicle_ids uuid[] not null default '{}' check (cardinality(preferred_vehicle_ids)<=3),
  add column notes text,
  add constraint fleet_drivers_display_label_unique unique(display_label);
grant update (display_label,position,active,weekly_hours,max_workdays,fixed_days,license_classes,preferred_vehicle_ids,notes) on public.fleet_drivers to authenticated;
grant insert (weekly_hours,max_workdays,fixed_days,license_classes,preferred_vehicle_ids,notes,active) on public.fleet_drivers to authenticated;
create policy "Fleet editors update drivers" on public.fleet_drivers for update to authenticated using (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and
  exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
) with check (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and
  exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and
  exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);

alter table public.fleet_vehicles
  add column planning_category text check (planning_category in ('Bus','LKW','PKW','Anhänger LKW','Anhänger PKW')),
  add column tow_support text check (tow_support in ('Kein','LKW','PKW'));
grant insert (planning_category,tow_support), update (planning_category,tow_support) on public.fleet_vehicles to authenticated;

create table public.fleet_tours (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(btrim(code)) between 1 and 60),
  label text,
  active boolean not null default true,
  vehicle_class text check (vehicle_class in ('Bus','LKW','PKW')),
  trailer_requirement text check (trailer_requirement in ('Kein','LKW','PKW')),
  preferred_vehicle_ids uuid[] not null default '{}' check (cardinality(preferred_vehicle_ids)<=3),
  weekdays integer[] not null default '{}' check (weekdays <@ array[0,1,2,3,4,5]),
  planned_hours numeric(5,2) check (planned_hours > 0 and planned_hours <= 24),
  company_before_hours numeric(5,2) check (company_before_hours >= 0 and company_before_hours <= 24),
  company_after_hours numeric(5,2) check (company_after_hours >= 0 and company_after_hours <= 24),
  notes text
);
create unique index fleet_tours_code_normalized_unique on public.fleet_tours(lower(btrim(code)));
alter table public.fleet_tours enable row level security;
revoke all on public.fleet_tours from public,anon,authenticated;
grant select on public.fleet_tours to authenticated;
grant insert (code,label,active,vehicle_class,trailer_requirement,preferred_vehicle_ids,weekdays,planned_hours,company_before_hours,company_after_hours,notes),
  update (code,label,active,vehicle_class,trailer_requirement,preferred_vehicle_ids,weekdays,planned_hours,company_before_hours,company_after_hours,notes)
on public.fleet_tours to authenticated;
create policy "Fleet viewers read tours" on public.fleet_tours for select to authenticated using (
  exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors create tours" on public.fleet_tours for insert to authenticated with check (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors update tours" on public.fleet_tours for update to authenticated using (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
) with check (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);

-- Separate leave table; existing laundry/dry-cleaning calendar remains unchanged.
create table public.fleet_driver_leave_days (
  day date not null,
  department text not null default 'fuhrpark' check (department='fuhrpark'),
  employee_name text not null references public.fleet_drivers(display_label) on update cascade,
  status text not null check (status in ('urlaub','za','krank','sonstiges','angefragt')),
  assigned_by_planning boolean not null default false,
  primary key(day,department,employee_name)
);
alter table public.fleet_driver_leave_days enable row level security;
revoke all on public.fleet_driver_leave_days from public,anon,authenticated;
grant select,insert,update,delete on public.fleet_driver_leave_days to authenticated;
create policy "Fleet editors read driver leave" on public.fleet_driver_leave_days for select to authenticated using (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors insert driver leave" on public.fleet_driver_leave_days for insert to authenticated with check (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors update driver leave" on public.fleet_driver_leave_days for update to authenticated using (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
) with check (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
create policy "Fleet editors delete driver leave" on public.fleet_driver_leave_days for delete to authenticated using (
  exists (select 1 from public.fleet_editors e where e.user_id=(select auth.uid())) and exists (select 1 from public.fleet_viewers v where v.user_id=(select auth.uid())) and exists (select 1 from public.warenverfolgung_viewers v where v.user_id=(select auth.uid()))
);
