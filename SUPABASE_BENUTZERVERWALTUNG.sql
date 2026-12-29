-- Additive permission management for the existing Auth/allowlist model.
-- Bootstrap an existing, verified owner separately in monitor_user_admins.
begin;
create table if not exists public.monitor_user_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.monitor_user_admins enable row level security;
revoke all on public.monitor_user_admins from public, anon, authenticated;
grant select on public.monitor_user_admins to authenticated, service_role;
grant insert, delete on public.monitor_user_admins to service_role;
create policy "Read own monitor admin permission" on public.monitor_user_admins
  for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.monitor_user_access_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid not null,
  target_id uuid not null,
  action text not null check (action in ('permissions','invite_link','reset_link')),
  details jsonb
);
alter table public.monitor_user_access_log enable row level security;
revoke all on public.monitor_user_access_log from public, anon, authenticated;
grant select,insert on public.monitor_user_access_log to service_role;

-- Callable only by the authenticated administrative Edge Function's service role.
-- No SECURITY DEFINER and no application-supplied actor identity.
create or replace function public.monitor_admin_set_roles(
  p_actor uuid, p_target uuid, p_monitor boolean, p_fleet text,
  p_leave boolean, p_tourplan boolean
) returns void language plpgsql security invoker
set search_path = ''
as $$
declare previous jsonb;
begin
  if p_actor is null or not exists(select 1 from public.monitor_user_admins where user_id=p_actor)
      or not exists(select 1 from public.warenverfolgung_viewers where user_id=p_actor) then
    raise exception 'Administrator permission required' using errcode='42501';
  end if;
  if p_target is null or p_target=p_actor or exists(select 1 from public.monitor_user_admins where user_id=p_target) then
    raise exception 'Protected administrator account' using errcode='42501';
  end if;
  if p_monitor is null or p_fleet is null or p_leave is null or p_tourplan is null or p_fleet not in ('none','read','edit') then
    raise exception 'Invalid permissions' using errcode='22023';
  end if;
  if not p_monitor then p_fleet:='none'; p_leave:=false; p_tourplan:=false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_target::text,0));
  previous:=jsonb_build_object(
    'monitor',exists(select 1 from public.warenverfolgung_viewers where user_id=p_target),
    'fleet',case when exists(select 1 from public.fleet_editors where user_id=p_target) then 'edit' when exists(select 1 from public.fleet_viewers where user_id=p_target) then 'read' else 'none' end,
    'leave',exists(select 1 from public.personnel_leave_editors where user_id=p_target),
    'tourplan',exists(select 1 from public.warenverfolgung_tourplan_bearbeiter where user_id=p_target)
  );
  if p_monitor then insert into public.warenverfolgung_viewers(user_id) values(p_target) on conflict do nothing;
  else delete from public.warenverfolgung_viewers where user_id=p_target; end if;
  if p_fleet in ('read','edit') then insert into public.fleet_viewers(user_id) values(p_target) on conflict do nothing;
  else delete from public.fleet_viewers where user_id=p_target; end if;
  if p_fleet='edit' then insert into public.fleet_editors(user_id) values(p_target) on conflict do nothing;
  else delete from public.fleet_editors where user_id=p_target; end if;
  if p_leave then insert into public.personnel_leave_editors(user_id) values(p_target) on conflict do nothing;
  else delete from public.personnel_leave_editors where user_id=p_target; end if;
  if p_tourplan then insert into public.warenverfolgung_tourplan_bearbeiter(user_id) values(p_target) on conflict do nothing;
  else delete from public.warenverfolgung_tourplan_bearbeiter where user_id=p_target; end if;
  insert into public.monitor_user_access_log(actor_id,target_id,action,details)
    values(p_actor,p_target,'permissions',jsonb_build_object('before',previous,'after',jsonb_build_object('monitor',p_monitor,'fleet',p_fleet,'leave',p_leave,'tourplan',p_tourplan)));
end;
$$;
revoke all on function public.monitor_admin_set_roles(uuid,uuid,boolean,text,boolean,boolean) from public, anon, authenticated;
grant execute on function public.monitor_admin_set_roles(uuid,uuid,boolean,text,boolean,boolean) to service_role;
commit;
