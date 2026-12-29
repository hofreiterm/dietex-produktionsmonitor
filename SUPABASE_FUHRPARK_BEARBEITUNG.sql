-- Additive edit support and durable vehicle IDs, preserving the original data.
alter table public.fleet_vehicles
  add column id uuid not null default gen_random_uuid(),
  add column updated_at timestamptz not null default now(),
  add column archived_at timestamptz,
  add column insurer text,
  add column insurance_premium numeric(12,2) check (insurance_premium >= 0),
  add column insurance_product text,
  add column list_price numeric(12,2) check (list_price >= 0),
  add column extra_equipment numeric(12,2) check (extra_equipment >= 0),
  add column insured_value numeric(12,2) check (insured_value >= 0),
  add column gap text check (gap in ('ja','nein')),
  add column deductible numeric(12,2) check (deductible >= 0),
  add column kasko_premium numeric(12,2) check (kasko_premium >= 0),
  add column notes text,
  add constraint fleet_vehicles_id_unique unique (id),
  alter column source_date set default current_date;


create unique index fleet_vehicles_plate_normalized_unique on public.fleet_vehicles (regexp_replace(upper(registration_plate), '[[:space:]-]', '', 'g'));

create table public.fleet_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.fleet_editors enable row level security;
revoke all on table public.fleet_editors from public, anon, authenticated;
grant select on table public.fleet_editors to authenticated;
create policy "Read own fleet edit permission" on public.fleet_editors
  for select to authenticated using (user_id = (select auth.uid()));

create function public.fleet_touch_updated_at() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.fleet_touch_updated_at() from public, anon, authenticated;
create trigger fleet_touch_updated_at before update on public.fleet_vehicles
  for each row execute function public.fleet_touch_updated_at();

grant insert (registration_plate, company, assigned_to, make, model, vehicle_type, use_purpose, model_year, power_kw, payload_kg, financing_type, financing_label, contract_end_month, insurer, insurance_premium, insurance_product, list_price, extra_equipment, insured_value, gap, deductible, kasko_premium, notes)
on public.fleet_vehicles to authenticated;
grant update (registration_plate, company, assigned_to, make, model, vehicle_type, use_purpose, model_year, power_kw, payload_kg, financing_type, financing_label, contract_end_month, insurer, insurance_premium, insurance_product, list_price, extra_equipment, insured_value, gap, deductible, kasko_premium, notes, archived_at)
on public.fleet_vehicles to authenticated;

create policy "Allow fleet editors to insert vehicles" on public.fleet_vehicles
  for insert to authenticated with check (
    exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid()))
    and exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid()))
    and exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
  );
create policy "Allow fleet editors to update vehicles" on public.fleet_vehicles
  for update to authenticated using (
    exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid()))
    and exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid()))
    and exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.fleet_editors e where e.user_id = (select auth.uid()))
    and exists (select 1 from public.fleet_viewers v where v.user_id = (select auth.uid()))
    and exists (select 1 from public.warenverfolgung_viewers v where v.user_id = (select auth.uid()))
  );
-- No DELETE grant or policy; archive/restore protects future historical relations.
