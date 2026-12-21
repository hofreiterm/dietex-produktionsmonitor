create view public.warenverfolgung_interne_verrechnung with (security_invoker = true) as
with scans as (
  select s.*, case when s.station in ('Bekleidung','Verpackungsware','Hemden') then 'Lafnitz'
    when s.station = 'Wiener Neustadt' or s.station like 'Wiener Neustadt:%' then 'Wiener Neustadt' end as produktionsort
  from public.warenverfolgung_scans s
  where s.erfasst_am >= timestamp '2026-12-21 00:00:00'
    and (s.station in ('Bekleidung','Verpackungsware','Hemden','Wiener Neustadt') or s.station like 'Wiener Neustadt:%')
), grouped as (
  select teile_id, count(*)::integer as scananzahl, max(erfasst_am) as letzter_scan,
    array_agg(distinct station order by station) as stationen,
    array_agg(distinct produktionsort order by produktionsort) as produktionsorte,
    count(distinct produktionsort) > 1 or count(distinct nullif(filiale,'')) > 1
      or count(distinct nullif(auftrag,'')) > 1 or count(distinct nullif(artikel_nr,'')) > 1 as mehrdeutig
  from scans group by teile_id
), first_scan as (
  select distinct on (teile_id) * from scans order by teile_id, erfasst_am, scan_id
)
select f.teile_id, f.erfasst_am as erster_scan, g.letzter_scan, g.scananzahl, g.stationen, g.produktionsorte,
  f.produktionsort, f.filiale, coalesce(b.name, 'Filiale ' || nullif(f.filiale,''), 'Unbekannt') as filialname,
  f.auftrag, f.artikel_nr, f.artikel, f.scan_id,
  g.mehrdeutig or nullif(f.filiale,'') is null or nullif(f.artikel_nr,'') is null as pruefen,
  case when f.produktionsort='Lafnitz' then f.filiale='812'
       when f.produktionsort='Wiener Neustadt' then f.filiale='813' else false end as eigenstandort
from first_scan f join grouped g using (teile_id)
left join public.warenverfolgung_filialen b on b.filiale=f.filiale
where coalesce(f.filiale,'') not in ('814','819','820','823');
revoke all on public.warenverfolgung_interne_verrechnung from public, anon, authenticated;
grant select on public.warenverfolgung_interne_verrechnung to authenticated;
