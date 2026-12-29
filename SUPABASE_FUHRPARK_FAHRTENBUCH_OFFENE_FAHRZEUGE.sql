-- Historical Excel rows have actual times but no vehicle data.
-- Store an unknown vehicle as NULL, never invent a plate.
begin;
alter table public.fleet_trip_log alter column vehicle_id drop not null, alter column vehicle_label drop not null;
alter table public.fleet_trip_log add constraint fleet_trip_log_vehicle_pair check ((vehicle_id is null)=(vehicle_label is null));
commit;
