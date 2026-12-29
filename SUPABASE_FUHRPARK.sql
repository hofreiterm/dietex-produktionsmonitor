-- Fuhrpark: separate read-only module. No personal data or seed data in Git.
-- Grant specific individual accounts separately via trusted administration.
create table public.fleet_viewers (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.fleet_vehicles (
  registration_plate text primary key check (length(btrim(registration_plate)) > 0),
  company text not null,
  assigned_to text,
  make text,
  model text,
  vehicle_type text,
  use_purpose text,
  model_year integer check (model_year between 1900 and 2100),
  power_kw integer check (power_kw >= 0),
  payload_kg integer check (payload_kg >= 0),
  financing_type text not null check (financing_type in ('Eigentum','Leasing','Finanzierung','Leihauto','Nicht geklärt')),
  financing_label text not null,
  contract_end_month date check (extract(day from contract_end_month) = 1),
  source_date date not null
);

alter table public.fleet_viewers enable row level security;
alter table public.fleet_vehicles enable row level security;
revoke all on table public.fleet_viewers, public.fleet_vehicles from public, anon, authenticated;
grant select on table public.fleet_viewers, public.fleet_vehicles to authenticated;

create policy "Read own fleet permission" on public.fleet_viewers
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Read fleet only with explicit permission" on public.fleet_vehicles
  for select to authenticated
  using (
    exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid()))
    and exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
  );
