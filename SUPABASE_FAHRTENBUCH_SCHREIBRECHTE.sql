-- Only the new work-time fields; existing RLS requires fleet editor, fleet viewer and monitor viewer.
GRANT INSERT (company_before_hours, company_after_hours, pause_hours, work_time_source),
      UPDATE (company_before_hours, company_after_hours, pause_hours, work_time_source)
ON public.fleet_trip_log TO authenticated;
