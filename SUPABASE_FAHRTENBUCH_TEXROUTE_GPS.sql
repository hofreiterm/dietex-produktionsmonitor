-- Preserve existing sources and allow provisional GPS-based estimates.
ALTER TABLE public.fleet_trip_log
 DROP CONSTRAINT fleet_trip_log_work_time_source_check,
 ADD CONSTRAINT fleet_trip_log_work_time_source_check CHECK (work_time_source IN ('excel_2026_12','manual','texroute_gps'));
