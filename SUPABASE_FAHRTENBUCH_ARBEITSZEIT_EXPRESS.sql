-- Additive, nullable work-time fields; existing RLS and permissions remain unchanged.
ALTER TABLE public.fleet_trip_log
 ADD COLUMN IF NOT EXISTS company_before_hours numeric CHECK (company_before_hours BETWEEN 0 AND 24),
 ADD COLUMN IF NOT EXISTS company_after_hours numeric CHECK (company_after_hours BETWEEN 0 AND 24),
 ADD COLUMN IF NOT EXISTS pause_hours numeric CHECK (pause_hours BETWEEN 0 AND 24),
 ADD COLUMN IF NOT EXISTS work_time_source text CHECK (work_time_source IN ('excel_2026_12','manual'));
-- Express at order level: active matching articles only; credits and refunds excluded.
CREATE OR REPLACE VIEW public.warenverfolgung_auftraege WITH (security_invoker=true) AS
 WITH gruppen AS (
         SELECT t.filiale,
            t.auftrag,
            t.angenommen_am::date AS auftragstag,
            min(t.angenommen_am) AS angenommen_am,
            count(*)::integer AS teile_gesamt,
            count(*) FILTER (WHERE NOT t.storniert)::integer AS teile_aktiv,
            count(*) FILTER (WHERE t.storniert)::integer AS teile_storniert,
            count(*) FILTER (WHERE NOT t.storniert AND t.abgeholt)::integer AS teile_ausgegeben,
            count(*) FILTER (WHERE NOT t.storniert AND t.abgeholt AND t.abgeholt_am >= t.angenommen_am)::integer AS teile_ausgabe_mit_zeit,
            max(t.abgeholt_am) FILTER (WHERE NOT t.storniert AND t.abgeholt AND t.abgeholt_am >= t.angenommen_am) AS letzte_ausgabe,
            min(t.angenommen_am) FILTER (WHERE NOT t.storniert) AS erste_aktive_annahme,
            string_agg(DISTINCT concat_ws(' '::text, t.teile_id, t.artikel_nr, t.artikel), ' '::text) AS suchtext,
            count(*) FILTER (WHERE NOT t.storniert AND t.rueck_am IS NOT NULL)::integer AS teile_rueckgemeldet,
            count(*) FILTER (WHERE NOT t.storniert AND (t.rueck_am IS NOT NULL OR t.abgeholt))::integer AS teile_rueckbelegt,
            max(t.rueck_am) FILTER (WHERE NOT t.storniert) AS letzte_rueckmeldung,
            count(*) FILTER (WHERE NOT t.storniert AND t.zentral_am IS NOT NULL)::integer AS teile_zentralgescannt,
            coalesce(bool_or(NOT t.storniert AND coalesce(t.artikel,'') ~* '(^|[^[:alnum:]])express([^[:alnum:]]|$)' AND coalesce(t.artikel,'') !~* '(retour|gutschrift|storn|zu[[:space:]]*viel|rückerstatt|rueckerstatt)'),false) AS express
           FROM warenverfolgung_filialverlauf t
          WHERE t.angenommen_am >= '2026-12-18 00:00:00'::timestamp without time zone
          GROUP BY t.filiale, t.auftrag, (t.angenommen_am::date)
        ), zeiten AS (
         SELECT g.filiale,
            g.auftrag,
            g.auftragstag,
            g.angenommen_am,
            g.teile_gesamt,
            g.teile_aktiv,
            g.teile_storniert,
            g.teile_ausgegeben,
            g.teile_ausgabe_mit_zeit,
            g.letzte_ausgabe,
            g.erste_aktive_annahme,
            g.suchtext,
            g.teile_rueckgemeldet,
            g.teile_rueckbelegt,
            g.letzte_rueckmeldung,
            g.teile_zentralgescannt,
            g.express,
            f.name AS filialname,
            f.ruecklieferung_noetig,
            s.last_success_at,
                CASE
                    WHEN g.teile_aktiv > 0 THEN GREATEST(0::numeric, EXTRACT(epoch FROM (now() AT TIME ZONE 'Europe/Vienna'::text) - g.erste_aktive_annahme) / 3600::numeric)
                    ELSE NULL::numeric
                END AS alter_stunden,
                CASE
                    WHEN g.teile_aktiv > 0 AND g.teile_ausgabe_mit_zeit = g.teile_aktiv THEN EXTRACT(epoch FROM g.letzte_ausgabe - g.erste_aktive_annahme) / 3600::numeric
                    ELSE NULL::numeric
                END AS ausgabe_stunden,
                CASE
                    WHEN g.filiale <> '823'::text AND g.teile_aktiv > 0 AND g.teile_rueckgemeldet = g.teile_aktiv THEN EXTRACT(epoch FROM g.letzte_rueckmeldung - g.erste_aktive_annahme) / 3600::numeric
                    ELSE NULL::numeric
                END AS rueck_stunden,
            (EXISTS ( SELECT 1
                   FROM warenverfolgung_fertigmeldungen e
                  WHERE e.filiale = g.filiale)) AS rueck_scan_angebunden
           FROM gruppen g
             JOIN warenverfolgung_filialen f ON f.filiale = g.filiale
             LEFT JOIN warenverfolgung_filial_status s ON s.filiale = g.filiale
        )
 SELECT filiale,
    auftrag,
    auftragstag,
    angenommen_am,
    teile_gesamt,
    teile_aktiv,
    teile_storniert,
    teile_ausgegeben,
    teile_ausgabe_mit_zeit,
    letzte_ausgabe,
    erste_aktive_annahme,
    suchtext,
    filialname,
    ruecklieferung_noetig,
    last_success_at,
    alter_stunden,
    ausgabe_stunden,
        CASE
            WHEN teile_aktiv = 0 THEN 'storniert'::text
            WHEN filiale = '823'::text AND teile_ausgegeben = teile_aktiv THEN 'gruen'::text
            WHEN filiale = '823'::text THEN 'ausgabe_offen'::text
            WHEN teile_rueckbelegt = teile_aktiv THEN 'gruen'::text
            WHEN NOT ruecklieferung_noetig THEN 'eigenproduktion'::text
            WHEN alter_stunden >= 192::numeric THEN 'rot'::text
            WHEN alter_stunden >= 144::numeric THEN 'orange'::text
            ELSE 'offen'::text
        END AS ampel,
    auftragstag < ((now() AT TIME ZONE 'Europe/Vienna'::text)::date - 30) AS altdaten,
    teile_rueckgemeldet,
    teile_rueckbelegt,
    letzte_rueckmeldung,
    rueck_stunden,
    rueck_scan_angebunden,
    teile_zentralgescannt,
    express
   FROM zeiten;
CREATE OR REPLACE VIEW public.warenverfolgung_auftraege_status WITH (security_invoker=true) AS
 SELECT filiale,
    auftrag,
    auftragstag,
    angenommen_am,
    teile_gesamt,
    teile_aktiv,
    teile_storniert,
    teile_ausgegeben,
    teile_ausgabe_mit_zeit,
    letzte_ausgabe,
    erste_aktive_annahme,
    suchtext,
    filialname,
    ruecklieferung_noetig,
    last_success_at,
    alter_stunden,
    ausgabe_stunden,
    ampel,
    altdaten,
    teile_rueckgemeldet,
    teile_rueckbelegt,
    letzte_rueckmeldung,
    rueck_stunden,
    rueck_scan_angebunden,
    teile_zentralgescannt,
        CASE
            WHEN ampel = 'gruen'::text AND teile_aktiv > 0 THEN
            CASE
                WHEN teile_ausgegeben = teile_aktiv THEN 'ausgegeben'::text
                WHEN teile_ausgegeben > 0 THEN 'teilweise_abgeholt'::text
                ELSE 'abholbereit'::text
            END
            ELSE ampel
        END AS status_detail,
        CASE
            WHEN teile_aktiv = 0 THEN 'storniert'::text
            WHEN filiale = '823'::text THEN 'nicht_vorgesehen'::text
            WHEN teile_zentralgescannt = 0 THEN 'kein'::text
            WHEN teile_zentralgescannt = teile_aktiv THEN 'voll'::text
            ELSE 'teil'::text
        END AS zentral_filter,
        CASE
            WHEN teile_aktiv = 0 THEN 'storniert'::text
            WHEN filiale = '823'::text THEN 'nicht_vorgesehen'::text
            WHEN teile_rueckgemeldet = 0 AND NOT rueck_scan_angebunden THEN 'unbekannt'::text
            WHEN teile_rueckgemeldet = 0 THEN 'kein'::text
            WHEN teile_rueckgemeldet = teile_aktiv THEN 'voll'::text
            ELSE 'teil'::text
        END AS rueck_filter,
        CASE
            WHEN teile_aktiv = 0 THEN 'storniert'::text
            WHEN teile_ausgegeben = 0 THEN 'kein'::text
            WHEN teile_ausgegeben = teile_aktiv THEN 'voll'::text
            ELSE 'teil'::text
        END AS ausgabe_filter,
    express
   FROM warenverfolgung_auftraege a;
NOTIFY pgrst, 'reload schema';
