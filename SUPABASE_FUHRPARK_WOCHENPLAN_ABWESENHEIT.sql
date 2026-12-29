-- Persist the weekly plan and intentionally changed leave entries atomically.
-- All reads/writes execute under existing fleet RLS; no elevated service privileges.
create or replace function public.fleet_save_week_with_leave(p_week date,p_document jsonb,p_expected timestamptz,p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  change jsonb; driver_name text; target_day date; target_status text; old_status text; old_assigned boolean;
  found_row boolean; saved public.fleet_week_plans%rowtype;
begin
  if not exists(select 1 from public.fleet_editors where user_id=(select auth.uid())) or not exists(select 1 from public.fleet_viewers where user_id=(select auth.uid())) or not exists(select 1 from public.warenverfolgung_viewers where user_id=(select auth.uid())) then raise exception 'Kein Bearbeitungsrecht'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes)>480 then raise exception 'Ungültige Abwesenheiten'; end if;
  if p_expected is null then
    insert into public.fleet_week_plans(week_start,document) values(p_week,p_document) returning * into saved;
  else
    update public.fleet_week_plans set document=p_document where week_start=p_week and updated_at=p_expected returning * into saved;
    if not found then raise exception 'Woche wurde zwischenzeitlich geändert'; end if;
  end if;
  for change in select value from jsonb_array_elements(p_changes) loop
    select display_label into driver_name from public.fleet_drivers where id=(change->>'driver_id')::uuid;
    target_day=(change->>'day')::date;
    target_status=change->>'status';
    if driver_name is null or target_day is null or target_day<p_week or target_day>p_week+5 or (target_status is not null and target_status not in ('urlaub','za','krank')) then raise exception 'Ungültige Abwesenheit'; end if;
    select status,assigned_by_planning into old_status,old_assigned from public.fleet_driver_leave_days where day=target_day and department='fuhrpark' and employee_name=driver_name for update;
    found_row=found;
    if old_status is distinct from (change->>'expected_status') or old_assigned is distinct from (change->>'expected_assigned')::boolean then
      raise exception 'Urlaubsliste wurde zwischenzeitlich geändert';
    end if;
    if target_status is null then
      if found_row then delete from public.fleet_driver_leave_days where day=target_day and department='fuhrpark' and employee_name=driver_name; end if;
    elsif found_row then
      update public.fleet_driver_leave_days set status=target_status,assigned_by_planning=(target_status in ('urlaub','za')) where day=target_day and department='fuhrpark' and employee_name=driver_name;
    else
      insert into public.fleet_driver_leave_days(day,department,employee_name,status,assigned_by_planning) values(target_day,'fuhrpark',driver_name,target_status,target_status in ('urlaub','za'));
    end if;
  end loop;
  return to_jsonb(saved);
end $$;
revoke all on function public.fleet_save_week_with_leave(date,jsonb,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.fleet_save_week_with_leave(date,jsonb,timestamptz,jsonb) to authenticated;
