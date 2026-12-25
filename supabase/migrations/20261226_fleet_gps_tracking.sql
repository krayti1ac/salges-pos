CREATE TABLE IF NOT EXISTS public.fleet_vehicles (
  id TEXT PRIMARY KEY,
  matricule TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT 'CAMION_FRIGO' CHECK (vehicle_type IN ('CAMION_FRIGO', 'FOURGON', 'MOTO', 'AUTRE')),
  seller_code TEXT,
  seller_name TEXT,
  agency_code TEXT,
  capacity_casiers INTEGER DEFAULT 0 CHECK (capacity_casiers >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'INACTIVE')),
  traccar_device_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_gps_pings (
  id TEXT PRIMARY KEY,
  seller_code TEXT NOT NULL,
  seller_name TEXT,
  vehicle_id TEXT REFERENCES public.fleet_vehicles(id) ON DELETE SET NULL,
  agency_code TEXT,
  event_type TEXT NOT NULL DEFAULT 'PING' CHECK (event_type IN ('PING', 'SALE', 'VISIT', 'PAYMENT', 'CLIENT_POINTAGE')),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m DOUBLE PRECISION,
  speed_kmh DOUBLE PRECISION,
  client_code TEXT,
  client_name TEXT,
  geofence_distance_m INTEGER,
  geofence_status TEXT DEFAULT 'UNKNOWN' CHECK (geofence_status IN ('INSIDE', 'OUTSIDE', 'UNKNOWN')),
  source TEXT NOT NULL DEFAULT 'PDA' CHECK (source IN ('PDA', 'TRACCAR')),
  is_offline BOOLEAN NOT NULL DEFAULT false,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_gps_pings_seller_recorded ON public.vehicle_gps_pings (seller_code, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_gps_pings_agency_recorded ON public.vehicle_gps_pings (agency_code, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_gps_pings_geofence_recorded ON public.vehicle_gps_pings (geofence_status, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_gps_pings_vehicle_recorded ON public.vehicle_gps_pings (vehicle_id, recorded_at DESC);

ALTER TABLE public.fleet_vehicles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vehicle_gps_pings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read fleet_vehicles" ON public.fleet_vehicles;
CREATE POLICY "Read fleet_vehicles"
  ON public.fleet_vehicles
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Insert fleet_vehicles" ON public.fleet_vehicles;
CREATE POLICY "Insert fleet_vehicles"
  ON public.fleet_vehicles
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (char_length(btrim(seller_code)) > 0);

DROP POLICY IF EXISTS "Update fleet_vehicles" ON public.fleet_vehicles;
CREATE POLICY "Update fleet_vehicles"
  ON public.fleet_vehicles
  FOR UPDATE
  TO anon, authenticated
  USING (char_length(btrim(seller_code)) > 0)
  WITH CHECK (char_length(btrim(seller_code)) > 0);

DROP POLICY IF EXISTS "Read vehicle_gps_pings" ON public.vehicle_gps_pings;
CREATE POLICY "Read vehicle_gps_pings"
  ON public.vehicle_gps_pings
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Insert vehicle_gps_pings" ON public.vehicle_gps_pings;
CREATE POLICY "Insert vehicle_gps_pings"
  ON public.vehicle_gps_pings
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(btrim(seller_code)) > 0 AND
    (vehicle_id IS NULL OR char_length(btrim(vehicle_id)) > 0)
  );

DROP POLICY IF EXISTS "Update vehicle_gps_pings" ON public.vehicle_gps_pings;
CREATE POLICY "Update vehicle_gps_pings"
  ON public.vehicle_gps_pings
  FOR UPDATE
  TO anon, authenticated
  USING (char_length(btrim(seller_code)) > 0)
  WITH CHECK (char_length(btrim(seller_code)) > 0);