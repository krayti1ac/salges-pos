-- ============================================================
-- Migration: seed_danone_data
-- Purpose: Seeds the database with real data for
--          Central Danone - Depositaire Rif (Agence 105)
--          including agency, sellers, sectors, clients,
--          products, and truck inventory per seller.
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Ensure necessary columns exist across different schema versions
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.agencies(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS agency_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS agency_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS seller_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.agencies(id) ON DELETE CASCADE;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS seller_id UUID;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS sector_id UUID REFERENCES public.sectors(id) ON DELETE SET NULL;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS ice TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS balance NUMERIC DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS prix_type TEXT DEFAULT 'detail';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS type TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS qr_code TEXT;

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS code TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS ref TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS pu NUMERIC(10,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unit_price NUMERIC(10,2) DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS packaging_qty INTEGER DEFAULT 1;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.agencies(id) ON DELETE CASCADE;

-- ============================================================
-- 1. Agency
-- ============================================================
INSERT INTO public.agencies (code, name, phone, address)
VALUES ('105', 'Central Danone *Depositaire Rif *', '0536 60 00 45', 'Quartier olad mimoun rue 8 n24 nador')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  phone = EXCLUDED.phone,
  address = EXCLUDED.address,
  updated_at = timezone('utc'::text, now());

-- ============================================================
-- 2. Sellers (auth.users and profiles)
-- ============================================================
DO $$
DECLARE
  _agency_id uuid;
BEGIN
  SELECT id INTO _agency_id FROM public.agencies WHERE code = '105';

  -- 2.1 Insert/Update auth.users
  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  VALUES
    (
      '11111111-1111-1111-1111-111111111105',
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'said.kenchour@salges.ma',
      crypt('pda105', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"SAID KENCHOUR"}'::jsonb,
      now(),
      now()
    ),
    (
      '11111111-1111-1111-1111-111111111117',
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'vendeur117@salges.ma',
      crypt('pda117', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Vendeur 117"}'::jsonb,
      now(),
      now()
    ),
    (
      '11111111-1111-1111-1111-111111111174',
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'moutia.mohamed@salges.ma',
      crypt('pda174', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"MOUTIA MOHAMED"}'::jsonb,
      now(),
      now()
    ),
    (
      '11111111-1111-1111-1111-111111111235',
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'bachaou.mohamed@salges.ma',
      crypt('pda235', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"BACHAOU MOHAMED"}'::jsonb,
      now(),
      now()
    ),
    (
      '11111111-1111-1111-1111-111111111262',
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'vendeur262@salges.ma',
      crypt('pda262', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Vendeur 262"}'::jsonb,
      now(),
      now()
    )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    encrypted_password = EXCLUDED.encrypted_password,
    raw_user_meta_data = EXCLUDED.raw_user_meta_data,
    updated_at = now();

  -- 2.2 Upsert profiles
  INSERT INTO public.profiles (id, agency_id, agency_code, agency_name, full_name, seller_code, phone)
  VALUES
    ('11111111-1111-1111-1111-111111111105', _agency_id, '105', 'Central Danone *Depositaire Rif *', 'SAID KENCHOUR', '105', '0536 60 00 45'),
    ('11111111-1111-1111-1111-111111111117', _agency_id, '105', 'Central Danone *Depositaire Rif *', 'Vendeur 117', '117', NULL),
    ('11111111-1111-1111-1111-111111111174', _agency_id, '105', 'Central Danone *Depositaire Rif *', 'MOUTIA MOHAMED', '174', NULL),
    ('11111111-1111-1111-1111-111111111235', _agency_id, '105', 'Central Danone *Depositaire Rif *', 'BACHAOU MOHAMED', '235', NULL),
    ('11111111-1111-1111-1111-111111111262', _agency_id, '105', 'Central Danone *Depositaire Rif *', 'Vendeur 262', '262', NULL)
  ON CONFLICT (id) DO UPDATE SET
    agency_id = EXCLUDED.agency_id,
    agency_code = EXCLUDED.agency_code,
    agency_name = EXCLUDED.agency_name,
    full_name = EXCLUDED.full_name,
    seller_code = EXCLUDED.seller_code,
    phone = EXCLUDED.phone;

  -- ============================================================
  -- 3. Sectors
  -- ============================================================
  INSERT INTO public.sectors (agency_id, code, name)
  SELECT _agency_id, s.code, s.name
  FROM (VALUES
    ('++2', '++2'),
    ('++3', '++3'),
    ('++4', '++4'),
    ('++5', '++5'),
    ('++7', '++7'),
    ('++8', '++8'),
    ('00.ARRID', '00.ARRID'),
    ('00.BENI ENSSAR.AIYT AARBI', '00.BENI ENSSAR.AIYT AARBI'),
    ('00.BENI ENSSAR.OLAD AISSA', '00.BENI ENSSAR.OLAD AISSA'),
    ('000AAB', '000AAB'),
    ('01.BENI ENSSAR CENTRE', '01.BENI ENSSAR CENTRE'),
    ('01.BENI ENSSAR BOGICHO', '01.BENI ENSSAR BOGICHO'),
    ('01.BENI ENSSAR PER A', '01.BENI ENSSAR PER A'),
    ('BACH: طريق ازغنغان', 'BACH: طريق ازغنغان'),
    ('BACH: الجوطية', 'BACH: الجوطية'),
    ('BACH: بوستة', 'BACH: بوستة')
  ) AS s(code, name)
  ON CONFLICT (agency_id, code) DO UPDATE SET
    name = EXCLUDED.name;

  -- ============================================================
  -- 4. Clients
  -- ============================================================
  DECLARE
    _sec_azg uuid;
    _sec_joutia uuid;
    _sec_bousta uuid;
  BEGIN
    SELECT id INTO _sec_azg FROM public.sectors WHERE agency_id = _agency_id AND code = 'BACH: طريق ازغنغان' LIMIT 1;
    SELECT id INTO _sec_joutia FROM public.sectors WHERE agency_id = _agency_id AND code = 'BACH: الجوطية' LIMIT 1;
    SELECT id INTO _sec_bousta FROM public.sectors WHERE agency_id = _agency_id AND code = 'BACH: بوستة' LIMIT 1;

    INSERT INTO public.clients (agency_id, seller_id, sector_id, code, name, phone, address, balance, prix_type, is_active)
    VALUES
      (_agency_id, '11111111-1111-1111-1111-111111111105', NULL, '999', '#clients divers', NULL, NULL, 0, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', _sec_azg, '111', '*** ABD EL RAZAK aznoun /EVR12001600701', '0622854615', '111', 2.60, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', _sec_joutia, 'MOHAMED LWADAFI', 'MOHAMED LWADAFI', '0666800632', 'لا يشتري فرماج', 0, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', NULL, '3612', 'BRAHIM BAKKAR /EVR06501600653', NULL, NULL, 0, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', NULL, 'KADOUR borbii', 'KADOUR borbii', NULL, 'Ben Taieb Driouch', 2.60, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', NULL, 'MOUSTAPHA TAHA', 'MOUSTAPHA TAHA', NULL, 'لم تزره منذ 14 يوم / RUE AGADIR', 0.90, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', NULL, 'mehamad taibi', 'mehamad taibi', NULL, 'Dar-El Kebdani Driouch', 3.47, 'detail', true),
      (_agency_id, '11111111-1111-1111-1111-111111111105', _sec_bousta, 'DRISS BEN LAMKADEM (bsn)/EVR06501600627', 'DRISS BEN LAMKADEM (bsn)/EVR06501600627', '0670 00 10 76', 'ثلاجة دانون JBAL WIKSAN', 0, 'detail', true)
    ON CONFLICT (code) DO UPDATE SET
      agency_id = EXCLUDED.agency_id,
      seller_id = EXCLUDED.seller_id,
      sector_id = EXCLUDED.sector_id,
      name = EXCLUDED.name,
      phone = EXCLUDED.phone,
      address = EXCLUDED.address,
      balance = EXCLUDED.balance,
      prix_type = EXCLUDED.prix_type,
      is_active = EXCLUDED.is_active;
  END;

  -- ============================================================
  -- 5. Products
  -- ============================================================
  INSERT INTO public.products (
    agency_id,
    code,
    designation,
    name,
    ref,
    pu,
    unit_price,
    stock,
    category,
    packaging_qty
  )
  SELECT
    _agency_id,
    p.code,
    p.designation,
    p.designation,
    p.ref,
    p.pu,
    p.pu,
    0,
    p.category,
    1
  FROM (VALUES
    ('1010', 'LP SALIM ELO 47CL', 'C1035', 3.70, 'LAIT'),
    ('1011', 'LAIT DEMI-ECREME 200ML', 'C1102', 2.25, 'LAIT'),
    ('1022', 'CENTRALE JIBI *24', 'C1180', 3.55, 'LAIT'),
    ('1030', 'LAIT DE CROISSANCE 200ML', 'C1005', 8.3572, 'LAIT'),
    ('1040', 'SALIM 1L ENTIER', 'C1187', 9.00, 'LAIT'),
    ('1050', 'SALIM 1/2L ENTIER', 'C1189', 5.1667, 'LAIT'),
    ('1070', 'DANONE MAX 250G', 'C1267', 3.469, 'YAOURT'),
    ('1080', 'DANONE A BOIRE 170 G', 'C1223', 3.05, 'YAOURT'),
    ('1090', 'P''TIT DANUP 130G', 'C1090', 2.20, 'YAOURT'),
    ('1111', 'DANAO 240ML', 'C1111', 3.05, 'BOISSON'),
    ('1120', 'DANAO 150ML', 'C1120', 2.20, 'BOISSON'),
    ('1131', 'DANONE ASSIRI PANACH SACHE 70G', 'C1131', 6.856, 'YAOURT'),
    ('1134', 'DANONE SACHET 200G', 'C1248', 2.20, 'YAOURT'),
    ('1141', 'DANONE ASSIRI FRAISE 440G', 'C1463', 5.20, 'YAOURT'),
    ('1150', 'DANONE RAIB A BOIRE 440G', 'C1150', 5.30, 'YAOURT'),
    ('1160', 'JAMILA GRENADINE 165G', 'C2001', 2.20, 'CONFITURE'),
    ('1161', 'JAMILA ELOPAK 440G', 'C2041', 5.196, 'CONFITURE'),
    ('1170', 'JAMILA CUP 220G', 'C1170', 3.468, 'CONFITURE'),
    ('1180', 'JAMILA MINI 75G', 'C1180', 1.30, 'CONFITURE'),
    ('1191', 'DANONE ASSIL 110G', 'C1191', 2.20, 'YAOURT'),
    ('1195', 'DANONE NATURE 110G', 'C1195', 2.20, 'YAOURT'),
    ('1200', 'DANONE 00% 105G', 'C1200', 2.60, 'YAOURT'),
    ('1220', 'MOUFID VIT,VANILLE 50G', 'C1220', 0.90, 'BISCUIT'),
    ('1230', 'ACTIVIA 110G', 'C1230', 2.60, 'YAOURT'),
    ('1251', 'ACTIVIA A BOIRE 240ML', 'C1251', 4.30, 'BOISSON'),
    ('1260', 'DANONE VELOUTE 110G', 'C1260', 2.20, 'YAOURT'),
    ('1270', 'BEURRE CL 2,5 Kg', 'C1270', 220.00, 'BEURRE'),
    ('1290', 'DANETTE CREME CHOC 80 G', 'C1290', 2.20, 'DESSERT'),
    ('1300', 'DANETTE FLAN CARA 80G', 'C1300', 2.20, 'DESSERT'),
    ('1310', 'DANETTE CREME DESS CARA', 'C1310', 2.20, 'DESSERT'),
    ('1320', 'DANETTE PANATCOTTA', 'C1320', 2.20, 'DESSERT'),
    ('1340', 'DANINO FRAISE 45G', 'C1340', 1.33, 'YAOURT'),
    ('1350', 'DANINO FRAISE 80 G', 'C1350', 2.604, 'YAOURT'),
    ('1360', 'DANINO A BOIRE FRAISE 130G', 'C1360', 2.60, 'BOISSON'),
    ('1380', 'SALIM LBEN SACHET 440G', 'C1380', 3.499, 'LAIT'),
    ('1390', 'GERVAIS FROMAGE 80 GR', 'C1390', 2.604, 'FROMAGE'),
    ('1401', 'CREMIO 96P', 'C1401', 48.00, 'CREME'),
    ('1420', 'JEBLI 190G 12', 'C1420', 13.00, 'BISCUIT')
  ) AS p(code, designation, ref, pu, category)
  ON CONFLICT (code) DO UPDATE SET
    agency_id = EXCLUDED.agency_id,
    designation = EXCLUDED.designation,
    name = EXCLUDED.name,
    ref = EXCLUDED.ref,
    pu = EXCLUDED.pu,
    unit_price = EXCLUDED.unit_price,
    category = EXCLUDED.category;

  -- ============================================================
  -- 6. Truck Inventory per seller
  -- ============================================================
  DECLARE
    _seller_105 uuid := '11111111-1111-1111-1111-111111111105';
    _seller_117 uuid := '11111111-1111-1111-1111-111111111117';
    _seller_174 uuid := '11111111-1111-1111-1111-111111111174';
    _seller_235 uuid := '11111111-1111-1111-1111-111111111235';
    _seller_262 uuid := '11111111-1111-1111-1111-111111111262';
  BEGIN
    INSERT INTO public.truck_inventory (seller_id, product_id, stock)
    SELECT _seller_105, p.id, v.stock
    FROM public.products p
    INNER JOIN (VALUES
      ('1010', 287), ('1011', 144), ('1022', 239), ('1030', 60), ('1040', 966),
      ('1050', 258), ('1070', 83),  ('1080', 143), ('1090', 224), ('1111', 96),
      ('1120', 48),  ('1131', 120), ('1134', 188), ('1141', 234), ('1150', 48),
      ('1160', 1364),('1161', 48),  ('1170', 96),  ('1180', 150), ('1191', 400),
      ('1195', 120), ('1200', 180), ('1220', 500), ('1230', 240), ('1251', 80),
      ('1260', 150), ('1270', 20),  ('1290', 300), ('1300', 250), ('1310', 180),
      ('1320', 150), ('1340', 320), ('1350', 280), ('1360', 190), ('1380', 200),
      ('1390', 160), ('1401', 30),  ('1420', 90)
    ) AS v(code, stock) ON v.code = p.code
    ON CONFLICT (seller_id, product_id) DO UPDATE SET stock = EXCLUDED.stock;

    INSERT INTO public.truck_inventory (seller_id, product_id, stock)
    SELECT _seller_117, p.id, v.stock
    FROM public.products p
    INNER JOIN (VALUES
      ('1010', 287), ('1011', 144), ('1022', 239), ('1030', 60), ('1040', 966),
      ('1050', 258), ('1070', 83),  ('1080', 143), ('1090', 224), ('1111', 96),
      ('1120', 48),  ('1131', 120), ('1134', 188), ('1141', 234), ('1150', 48),
      ('1160', 1364),('1161', 48),  ('1170', 96),  ('1180', 150), ('1191', 400),
      ('1195', 120), ('1200', 180), ('1220', 500), ('1230', 240), ('1251', 80),
      ('1260', 150), ('1270', 20),  ('1290', 300), ('1300', 250), ('1310', 180),
      ('1320', 150), ('1340', 320), ('1350', 280), ('1360', 190), ('1380', 200),
      ('1390', 160), ('1401', 30),  ('1420', 90)
    ) AS v(code, stock) ON v.code = p.code
    ON CONFLICT (seller_id, product_id) DO UPDATE SET stock = EXCLUDED.stock;

    INSERT INTO public.truck_inventory (seller_id, product_id, stock)
    SELECT _seller_174, p.id, v.stock
    FROM public.products p
    INNER JOIN (VALUES
      ('1010', 287), ('1011', 144), ('1022', 239), ('1030', 60), ('1040', 966),
      ('1050', 258), ('1070', 83),  ('1080', 143), ('1090', 224), ('1111', 96),
      ('1120', 48),  ('1131', 120), ('1134', 188), ('1141', 234), ('1150', 48),
      ('1160', 1364),('1161', 48),  ('1170', 96),  ('1180', 150), ('1191', 400),
      ('1195', 120), ('1200', 180), ('1220', 500), ('1230', 240), ('1251', 80),
      ('1260', 150), ('1270', 20),  ('1290', 300), ('1300', 250), ('1310', 180),
      ('1320', 150), ('1340', 320), ('1350', 280), ('1360', 190), ('1380', 200),
      ('1390', 160), ('1401', 30),  ('1420', 90)
    ) AS v(code, stock) ON v.code = p.code
    ON CONFLICT (seller_id, product_id) DO UPDATE SET stock = EXCLUDED.stock;

    INSERT INTO public.truck_inventory (seller_id, product_id, stock)
    SELECT _seller_235, p.id, v.stock
    FROM public.products p
    INNER JOIN (VALUES
      ('1010', 287), ('1011', 144), ('1022', 239), ('1030', 60), ('1040', 966),
      ('1050', 258), ('1070', 83),  ('1080', 143), ('1090', 224), ('1111', 96),
      ('1120', 48),  ('1131', 120), ('1134', 188), ('1141', 234), ('1150', 48),
      ('1160', 1364),('1161', 48),  ('1170', 96),  ('1180', 150), ('1191', 400),
      ('1195', 120), ('1200', 180), ('1220', 500), ('1230', 240), ('1251', 80),
      ('1260', 150), ('1270', 20),  ('1290', 300), ('1300', 250), ('1310', 180),
      ('1320', 150), ('1340', 320), ('1350', 280), ('1360', 190), ('1380', 200),
      ('1390', 160), ('1401', 30),  ('1420', 90)
    ) AS v(code, stock) ON v.code = p.code
    ON CONFLICT (seller_id, product_id) DO UPDATE SET stock = EXCLUDED.stock;

    INSERT INTO public.truck_inventory (seller_id, product_id, stock)
    SELECT _seller_262, p.id, v.stock
    FROM public.products p
    INNER JOIN (VALUES
      ('1010', 287), ('1011', 144), ('1022', 239), ('1030', 60), ('1040', 966),
      ('1050', 258), ('1070', 83),  ('1080', 143), ('1090', 224), ('1111', 96),
      ('1120', 48),  ('1131', 120), ('1134', 188), ('1141', 234), ('1150', 48),
      ('1160', 1364),('1161', 48),  ('1170', 96),  ('1180', 150), ('1191', 400),
      ('1195', 120), ('1200', 180), ('1220', 500), ('1230', 240), ('1251', 80),
      ('1260', 150), ('1270', 20),  ('1290', 300), ('1300', 250), ('1310', 180),
      ('1320', 150), ('1340', 320), ('1350', 280), ('1360', 190), ('1380', 200),
      ('1390', 160), ('1401', 30),  ('1420', 90)
    ) AS v(code, stock) ON v.code = p.code
    ON CONFLICT (seller_id, product_id) DO UPDATE SET stock = EXCLUDED.stock;
  END;
END $$;

