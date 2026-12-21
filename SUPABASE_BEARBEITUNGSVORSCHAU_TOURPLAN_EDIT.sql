-- Migration: permission grant, recurring pickup schedule validation, safe optimistic update.
create table public.warenverfolgung_tourplan_bearbeiter (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.warenverfolgung_tourplan_bearbeiter enable row level security;
revoke all on public.warenverfolgung_tourplan_bearbeiter from anon, authenticated, public;
grant select on public.warenverfolgung_tourplan_bearbeiter to authenticated;
create policy "Own tour plan edit permission" on public.warenverfolgung_tourplan_bearbeiter for select to authenticated using (user_id=(select auth.uid()));
-- Assign editors separately in the database, after verifying their identity and viewer membership.
-- No account identifiers are stored in the repository.

create function public.warenverfolgung_tourplan_editierbar() returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.warenverfolgung_tourplan_bearbeiter where user_id=(select auth.uid())) and exists(select 1 from public.warenverfolgung_viewers where user_id=(select auth.uid()));
$$;
revoke all on function public.warenverfolgung_tourplan_editierbar() from public, anon, authenticated;
grant execute on function public.warenverfolgung_tourplan_editierbar() to authenticated;
grant update(abholzeiten) on public.warenverfolgung_tourplan to authenticated;
create policy "Authorized editors change pickup hours" on public.warenverfolgung_tourplan for update to authenticated using (not direkt and (select public.warenverfolgung_tourplan_editierbar())) with check (not direkt and (select public.warenverfolgung_tourplan_editierbar()));
alter table public.warenverfolgung_tourplan add constraint tourplan_mindestens_eine_abholung check (direkt or cardinality(array_remove(abholzeiten,null)) >= 1);
alter table public.warenverfolgung_tourplan add constraint tourplan_eindimensional check (array_ndims(abholzeiten)=1 and array_lower(abholzeiten,1)=1);

create function public.warenverfolgung_tourplan_speichern(p_pos integer,p_bisher text[],p_neu text[]) returns boolean language plpgsql security invoker set search_path='' as $$
declare vorher time[]; nachher time[]; n integer;
begin
 if not public.warenverfolgung_tourplan_editierbar() then raise exception 'Keine Bearbeitungsberechtigung' using errcode='42501'; end if;
 if coalesce(cardinality(p_bisher),0)<>5 or coalesce(cardinality(p_neu),0)<>5 or exists(select 1 from unnest(p_neu) x where x is not null and x !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'Ungueltige Abholzeiten'; end if;
 select array(select x::time from unnest(p_bisher) x) into vorher;
 select array(select x::time from unnest(p_neu) x) into nachher;
 if cardinality(array_remove(nachher,null))=0 then raise exception 'Mindestens eine Abholung pro Woche erforderlich'; end if;
 update public.warenverfolgung_tourplan set abholzeiten=nachher where pos=p_pos and not direkt and abholzeiten=vorher;
 get diagnostics n = row_count;
 return n=1;
end;
$$;
revoke all on function public.warenverfolgung_tourplan_speichern(integer,text[],text[]) from public, anon, authenticated;
grant execute on function public.warenverfolgung_tourplan_speichern(integer,text[],text[]) to authenticated;
