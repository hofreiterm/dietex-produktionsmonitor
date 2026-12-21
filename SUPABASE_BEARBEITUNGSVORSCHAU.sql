-- Bearbeitungsvorschau Lafnitz: read-only for approved production-monitor viewers.
-- No assumed ID for PlusCity; Winklermarkt and PlusCity lack branch data at launch.
CREATE TABLE public.warenverfolgung_tourplan (
  pos integer PRIMARY KEY,
  filiale text UNIQUE,
  name text NOT NULL UNIQUE,
  abholzeiten time[] NOT NULL CHECK (cardinality(abholzeiten)=5),
  direkt boolean NOT NULL DEFAULT false,
  CHECK (filiale IS NULL OR filiale ~ '^[0-9]{3}$')
);
ALTER TABLE public.warenverfolgung_tourplan ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.warenverfolgung_tourplan FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.warenverfolgung_tourplan TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warenverfolgung_tourplan TO service_role;
CREATE POLICY "Approved viewers read production tour plan" ON public.warenverfolgung_tourplan
FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.warenverfolgung_viewers v WHERE v.user_id=(SELECT auth.uid())));
INSERT INTO public.warenverfolgung_tourplan(pos,filiale,name,abholzeiten,direkt) VALUES
(1,'807'::text,'Murpark',ARRAY['14:00','14:00','12:00','15:00','13:00']::time[],false),
(2,'809'::text,'Citypark',ARRAY['15:00','14:30','14:00','14:30','11:30']::time[],false),
(3,'808'::text,'Center West',ARRAY['15:00','15:00','13:00','15:30','14:00']::time[],false),
(4,'810'::text,'Weiz',ARRAY['10:30',NULL,'12:00',NULL,'14:00']::time[],false),
(5,'816'::text,'Hartberg',ARRAY['10:00','10:00','10:00',NULL,'07:00']::time[],false),
(6,'811'::text,'Fürstenfeld',ARRAY['09:00',NULL,'08:00','14:00','12:00']::time[],false),
(7,'818'::text,'Feldbach',ARRAY['09:00','09:00','11:00','09:00','09:00']::time[],false),
(8,'815'::text,'Oberwart',ARRAY['14:00','15:00','15:00','15:00','15:00']::time[],false),
(9,'104'::text,'Leonding',ARRAY['07:00','07:00','07:00',NULL,'07:00']::time[],false),
(10,'105'::text,'Bindermichl',ARRAY['07:00','07:00','07:00',NULL,'07:00']::time[],false),
(11,'111'::text,'Wels',ARRAY['08:00','08:00','08:00',NULL,'08:00']::time[],false),
(12,'110'::text,'Lentia',ARRAY['07:00','07:00','07:00',NULL,'07:00']::time[],false),
(13,'102'::text,'Zeppelin',ARRAY['06:00','06:00','06:00',NULL,'06:00']::time[],false),
(14,'107'::text,'Winklermarkt',ARRAY['07:00','07:00','07:00',NULL,'07:00']::time[],false),
(15,NULL::text,'PlusCity',ARRAY['07:00','07:00','07:00',NULL,'07:00']::time[],false),
(16,'812'::text,'Lafnitz',ARRAY[NULL,NULL,NULL,NULL,NULL]::time[],true);
CREATE FUNCTION public.warenverfolgung_bearbeitungsvorschau()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
WITH
  uhr AS (SELECT now() AT TIME ZONE 'Europe/Vienna' AS jetzt),
  params AS (SELECT jetzt, jetzt::date AS heute FROM uhr),
  touren AS (
    SELECT t.*, s.last_success_at FROM public.warenverfolgung_tourplan t
    LEFT JOIN public.warenverfolgung_filial_status s ON s.filiale = t.filiale
  ),
  zugeordnet AS (
    SELECT v.teil_key, v.filiale, v.artikel_nr, v.artikel,
      CASE WHEN t.direkt THEN v.angenommen_am::date ELSE abholung.am::date END AS anlieferung,
      CASE WHEN v.zentral_am IS NOT NULL AND v.zentral_station IN ('Bekleidung','Hemden','Verpackungsware') THEN 'zentral'
           WHEN v.abgeholt OR v.rueck_am IS NOT NULL THEN 'filialabschluss'
           ELSE 'offen' END AS status
    FROM public.warenverfolgung_filialverlauf v
    JOIN touren t ON t.filiale = v.filiale
    CROSS JOIN params p
    LEFT JOIN LATERAL (
      SELECT min((v.angenommen_am::date + g.n) + t.abholzeiten[extract(isodow from v.angenommen_am::date + g.n)::int]) AS am
      FROM generate_series(0,7) g(n)
      WHERE NOT t.direkt
        AND (v.angenommen_am::date + g.n) + t.abholzeiten[extract(isodow from v.angenommen_am::date + g.n)::int] >= v.angenommen_am
    ) abholung ON true
    WHERE NOT v.storniert AND v.angenommen_am >= timestamp '2026-12-18 00:00:00' AND v.angenommen_am <= p.jetzt
  ),
  geplant AS (
    SELECT z.*, b.datum
    FROM zugeordnet z
    CROSS JOIN LATERAL (
      SELECT min(z.anlieferung + g.n) AS datum
      FROM generate_series(1,7) g(n)
      WHERE extract(isodow from z.anlieferung + g.n) BETWEEN 1 AND 4
    ) b
    WHERE z.anlieferung IS NOT NULL
  ),
  gruppen AS (
    SELECT CASE WHEN g.datum < p.heute THEN NULL::date ELSE g.datum END AS datum,
      g.filiale, g.artikel_nr, g.artikel,
      count(*) FILTER (WHERE g.status = 'offen')::integer AS offen,
      count(*) FILTER (WHERE g.status = 'zentral')::integer AS zentral,
      count(*) FILTER (WHERE g.status = 'filialabschluss')::integer AS filialabschluss
    FROM geplant g CROSS JOIN params p
    WHERE (g.datum >= p.heute OR g.status='offen') AND g.datum <= p.heute+14
    GROUP BY 1,2,3,4
  )
SELECT jsonb_build_object(
  'heute', (SELECT heute FROM params),
  'stand', now(),
  'tage', coalesce((SELECT jsonb_agg(p.heute+g.n ORDER BY g.n) FROM params p CROSS JOIN generate_series(0,14) g(n)
                   WHERE extract(isodow from p.heute+g.n) BETWEEN 1 AND 4),'[]'::jsonb),
  'touren', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.pos) FROM touren t),'[]'::jsonb),
  'gruppen', coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.datum NULLS FIRST,g.filiale,g.artikel_nr,g.artikel) FROM gruppen g),'[]'::jsonb)
);
$$;
REVOKE ALL ON FUNCTION public.warenverfolgung_bearbeitungsvorschau() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.warenverfolgung_bearbeitungsvorschau() TO authenticated, service_role;
