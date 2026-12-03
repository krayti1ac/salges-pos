-- ============================================================================
-- Migration: 20261101_ms_access_t32_receptions.sql
-- Purpose: 100% Schema, Queries & Action Procedures parity with MS Access
--          (appCom2032.mdb / BDCOM.mdb - T32 Receptions Entetes & Détails)
-- ============================================================================

-- 1. جدول الأغلفة الرسمي [T02 Emballages]
CREATE TABLE IF NOT EXISTS public.t02_emballages (
  code_emballage VARCHAR(3) PRIMARY KEY,
  emballage TEXT NOT NULL,
  prix_emballage NUMERIC(10, 2) NOT NULL DEFAULT 0,
  slot_index INTEGER
);

INSERT INTO public.t02_emballages (code_emballage, emballage, prix_emballage, slot_index)
VALUES
  ('100', 'CASIER 24', 24.00, 1),
  ('200', 'D40 HAUT', 48.00, 2),
  ('600', 'D40 HAUT', 48.00, 2),
  ('250', 'C.PLF', 32.00, 3),
  ('251', 'Casier Tetra', 24.00, 4),
  ('252', 'PALETTE EN BOIS', 200.00, 5),
  ('253', 'AUTRE', 0.00, 6),
  ('335', 'C. A LAIT', 27.00, 7)
ON CONFLICT (code_emballage) DO UPDATE SET
  emballage = EXCLUDED.emballage,
  prix_emballage = EXCLUDED.prix_emballage,
  slot_index = EXCLUDED.slot_index;

-- 2. جدول الرأس [T32 Receptions Entetes] (53 عموداً)
CREATE TABLE IF NOT EXISTS public.t32_receptions_entetes (
  n_commande VARCHAR(10) PRIMARY KEY,
  type_commande VARCHAR(1) NOT NULL DEFAULT 'R' CHECK (type_commande = 'R'),
  code_fournisseur VARCHAR(6) NOT NULL,
  date_commande TIMESTAMPTZ NOT NULL DEFAULT now(),
  code_chauffeur VARCHAR(6),
  code_vehicule VARCHAR(4),

  code_emballage1 VARCHAR(3) DEFAULT '100',
  prix_emballage1 NUMERIC(12, 2) DEFAULT 24.00,
  qte_emballage1 SMALLINT DEFAULT 0,

  code_emballage2 VARCHAR(3) DEFAULT '200',
  prix_emballage2 NUMERIC(12, 2) DEFAULT 48.00,
  qte_emballage2 SMALLINT DEFAULT 0,

  code_emballage3 VARCHAR(3) DEFAULT '250',
  prix_emballage3 NUMERIC(12, 2) DEFAULT 32.00,
  qte_emballage3 SMALLINT DEFAULT 0,

  code_emballage4 VARCHAR(3) DEFAULT '251',
  prix_emballage4 NUMERIC(12, 2) DEFAULT 24.00,
  qte_emballage4 SMALLINT DEFAULT 0,

  code_emballage5 VARCHAR(3) DEFAULT '252',
  prix_emballage5 NUMERIC(12, 2) DEFAULT 200.00,
  qte_emballage5 SMALLINT DEFAULT 0,

  code_emballage6 VARCHAR(3) DEFAULT '253',
  prix_emballage6 NUMERIC(12, 2) DEFAULT 0.00,
  qte_emballage6 SMALLINT DEFAULT 0,

  code_emballage7 VARCHAR(3) DEFAULT '335',
  prix_emballage7 NUMERIC(12, 2) DEFAULT 27.00,
  qte_emballage7 SMALLINT DEFAULT 0,

  qte_emballage_r1 SMALLINT DEFAULT 0,
  qte_emballage_r2 SMALLINT DEFAULT 0,
  qte_emballage_r3 SMALLINT DEFAULT 0,
  qte_emballage_r4 SMALLINT DEFAULT 0,
  qte_emballage_r5 SMALLINT DEFAULT 0,
  qte_emballage_r6 SMALLINT DEFAULT 0,
  qte_emballage_r7 SMALLINT DEFAULT 0,

  qte_emballage_m1 SMALLINT DEFAULT 0,
  qte_emballage_m2 SMALLINT DEFAULT 0,
  qte_emballage_m3 SMALLINT DEFAULT 0,
  qte_emballage_m4 SMALLINT DEFAULT 0,
  qte_emballage_m5 SMALLINT DEFAULT 0,
  qte_emballage_m6 SMALLINT DEFAULT 0,
  qte_emballage_m7 SMALLINT DEFAULT 0,

  mnt_facture NUMERIC(14, 4) DEFAULT 0,
  valider BOOLEAN DEFAULT FALSE,
  mnt_remise NUMERIC(14, 4) DEFAULT 0,
  tvaa INTEGER DEFAULT 0,
  taux_remise_t INTEGER DEFAULT 0,
  taux_remise_ht INTEGER DEFAULT 0,
  taux_remise_tva INTEGER DEFAULT 0,
  total_net DOUBLE PRECISION DEFAULT 0,
  remise DOUBLE PRECISION DEFAULT 0,
  total_valeur DOUBLE PRECISION DEFAULT 0,
  n_facture VARCHAR(10),
  promos_t DOUBLE PRECISION DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_t32_entetes_date ON public.t32_receptions_entetes(date_commande DESC);
CREATE INDEX IF NOT EXISTS idx_t32_entetes_fournisseur ON public.t32_receptions_entetes(code_fournisseur);
CREATE INDEX IF NOT EXISTS idx_t32_entetes_chauffeur ON public.t32_receptions_entetes(code_chauffeur);
CREATE INDEX IF NOT EXISTS idx_t32_entetes_nfacture ON public.t32_receptions_entetes(n_facture);

-- 3. جدول التفاصيل [T32 Receptions Détails] (16 عموداً)
CREATE TABLE IF NOT EXISTS public.t32_receptions_details (
  n_commande VARCHAR(10) NOT NULL REFERENCES public.t32_receptions_entetes(n_commande) ON DELETE CASCADE,
  code_article VARCHAR(5) NOT NULL CHECK (code_article <> ''),
  qte_commandee INTEGER DEFAULT 0,
  prix_unitaire_c NUMERIC(14, 4) DEFAULT 0,
  taux_remise NUMERIC(14, 4) DEFAULT 0,
  tva NUMERIC(14, 4) DEFAULT 0,
  code_emballage VARCHAR(3) REFERENCES public.t02_emballages(code_emballage),
  unite_emballage SMALLINT DEFAULT 1,
  qte_total INTEGER DEFAULT 0,
  qtesupp INTEGER DEFAULT 0,
  r_recup INTEGER DEFAULT 0,
  r_comer INTEGER DEFAULT 0,
  r_teche INTEGER DEFAULT 0,
  tot_rend INTEGER DEFAULT 0,
  v_tot_rend NUMERIC(14, 4) DEFAULT 0,
  prix_unitaire_vente NUMERIC(14, 4) DEFAULT 0,
  PRIMARY KEY (n_commande, code_article)
);

CREATE INDEX IF NOT EXISTS idx_t32_details_ncommande ON public.t32_receptions_details(n_commande);
CREATE INDEX IF NOT EXISTS idx_t32_details_article ON public.t32_receptions_details(code_article);

-- 4. استعلام [R32 Liste details Commande Agence par article] (صفحة 52)
CREATE OR REPLACE VIEW public.r32_liste_details_commande_agence_par_article AS
SELECT
  d.*,
  (COALESCE(d.taux_remise, 0) * (COALESCE(d.qte_total, 0) - COALESCE(d.tot_rend, 0)) / (1 + COALESCE(d.tva, 0))) AS remise_ht,
  ((COALESCE(d.qte_total, 0) - COALESCE(d.tot_rend, 0)) * (COALESCE(d.prix_unitaire_c, 0) - COALESCE(d.taux_remise, 0)) / (1 + COALESCE(d.tva, 0))) AS mnt_ht
FROM public.t32_receptions_details d
ORDER BY d.n_commande, d.code_article;

-- 5. استعلام [R32 Liste details Commande Agence par article2] (صفحة 60)
CREATE OR REPLACE VIEW public.r32_liste_details_commande_agence_par_article2 AS
SELECT
  base.*,
  (base.mnt_ht * COALESCE(base.tva, 0)) AS tva_val,
  CASE WHEN COALESCE(base.tva, 0) = 0 THEN (COALESCE(base.qte_total, 0) - COALESCE(base.tot_rend, 0)) * base.punet ELSE 0 END AS tva0,
  CASE WHEN COALESCE(base.tva, 0) = 0.14 THEN (COALESCE(base.qte_total, 0) - COALESCE(base.tot_rend, 0)) * base.punet ELSE 0 END AS tva14,
  CASE WHEN COALESCE(base.tva, 0) = 0.20 THEN (COALESCE(base.qte_total, 0) - COALESCE(base.tot_rend, 0)) * base.punet ELSE 0 END AS tva20,
  ((COALESCE(base.qte_total, 0) - COALESCE(base.tot_rend, 0)) * base.punet) AS total_net_ht,
  ((COALESCE(base.qte_total, 0) - COALESCE(base.tot_rend, 0)) * base.pu) AS total_brut_ht,
  (COALESCE(base.remise_ht, 0) - base.r3) AS remise_ht_new,
  (base.remise_ht - (COALESCE(base.remise_ht, 0) - base.r3) - base.r3) AS r_promos,
  (base.remise_ht - (COALESCE(base.remise_ht, 0) - base.r3)) AS rt,
  (COALESCE(base.remisettc, 0) - COALESCE(base.r95ttc, 0)) AS promosttc
FROM (
  SELECT
    d.*,
    ((COALESCE(d.qte_total, 0) - COALESCE(d.tot_rend, 0)) * (COALESCE(d.prix_unitaire_c, 0) - COALESCE(d.taux_remise, 0)) / (1 + COALESCE(d.tva, 0))) AS mnt_ht,
    ((COALESCE(d.prix_unitaire_c, 0) - COALESCE(d.taux_remise, 0)) / (1 + COALESCE(d.tva, 0))) AS punet,
    (COALESCE(d.prix_unitaire_c, 0) / (1 + COALESCE(d.tva, 0))) AS pu,
    (COALESCE(d.taux_remise, 0) * (COALESCE(d.qte_total, 0) - COALESCE(d.tot_rend, 0)) / (1 + COALESCE(d.tva, 0))) AS remise_ht,
    (COALESCE(d.prix_unitaire_c, 0) * (COALESCE(d.qte_total, 0) - COALESCE(d.tot_rend, 0)) / (1 + COALESCE(d.tva, 0)) * 3.0 / 100.0) AS r3,
    (COALESCE(d.prix_unitaire_c, 0) * COALESCE(d.qte_total, 0) * 9.5 / 100.0) AS r95ttc,
    (COALESCE(d.taux_remise, 0) * COALESCE(d.qte_total, 0)) AS remisettc,
    (COALESCE(d.qte_total, 0) * COALESCE(d.prix_unitaire_c, 0)) AS c_achat,
    (COALESCE(d.qte_total, 0) * COALESCE(d.prix_unitaire_vente, 0)) AS c_vent
  FROM public.t32_receptions_details d
) base
ORDER BY base.n_commande, base.code_article;

-- 6. استعلام [R32 Liste des Réceptions Detatils] (صفحة 42)
CREATE OR REPLACE VIEW public.r32_liste_receptions_details AS
SELECT
  e.n_commande,
  e.date_commande,
  e.code_emballage1,
  SUM(COALESCE(e.qte_emballage_r1, 0)) AS somme_de_qte_emballage_r1,
  SUM(COALESCE(e.qte_emballage_r2, 0)) AS somme_de_qte_emballage_r2,
  SUM(COALESCE(e.qte_emballage_r3, 0)) AS somme_de_qte_emballage_r3,
  SUM(COALESCE(e.qte_emballage_r4, 0)) AS somme_de_qte_emballage_r4,
  SUM(COALESCE(e.qte_emballage_r5, 0)) AS somme_de_qte_emballage_r5,
  SUM(COALESCE(e.qte_emballage_r6, 0)) AS somme_de_qte_emballage_r6,
  SUM(COALESCE(e.qte_emballage1, 0) - COALESCE(e.qte_emballage_r1, 0)) AS qte1,
  SUM((COALESCE(e.qte_emballage1, 0) - COALESCE(e.qte_emballage_r1, 0)) * COALESCE(e.prix_emballage1, 0)) AS v1,
  e.code_emballage2,
  SUM(COALESCE(e.qte_emballage2, 0) - COALESCE(e.qte_emballage_r2, 0)) AS qte2,
  SUM((COALESCE(e.qte_emballage2, 0) - COALESCE(e.qte_emballage_r2, 0)) * COALESCE(e.prix_emballage2, 0)) AS v2,
  e.code_emballage3,
  SUM(COALESCE(e.qte_emballage3, 0) - COALESCE(e.qte_emballage_r3, 0)) AS qte3,
  SUM((COALESCE(e.qte_emballage3, 0) - COALESCE(e.qte_emballage_r3, 0)) * COALESCE(e.prix_emballage3, 0)) AS v3,
  e.code_emballage4,
  SUM(COALESCE(e.qte_emballage4, 0) - COALESCE(e.qte_emballage_r4, 0)) AS qte4,
  SUM((COALESCE(e.qte_emballage4, 0) - COALESCE(e.qte_emballage_r4, 0)) * COALESCE(e.prix_emballage4, 0)) AS v4,
  e.code_emballage5,
  SUM(COALESCE(e.qte_emballage5, 0) - COALESCE(e.qte_emballage_r5, 0)) AS qte5,
  SUM((COALESCE(e.qte_emballage5, 0) - COALESCE(e.qte_emballage_r5, 0)) * COALESCE(e.prix_emballage5, 0)) AS v5,
  e.code_emballage6,
  SUM(COALESCE(e.qte_emballage6, 0) - COALESCE(e.qte_emballage_r6, 0)) AS qte6,
  SUM((COALESCE(e.qte_emballage6, 0) - COALESCE(e.qte_emballage_r3, 0)) * COALESCE(e.prix_emballage6, 0)) AS v6
FROM public.t32_receptions_entetes e
GROUP BY
  e.n_commande,
  e.date_commande,
  e.code_emballage1,
  e.code_emballage2,
  e.code_emballage3,
  e.code_emballage4,
  e.code_emballage5,
  e.code_emballage6;

-- 7. استعلام [r32 Receptions total] (صفحة 91)
CREATE OR REPLACE VIEW public.r32_receptions_total AS
SELECT
  e.date_commande,
  e.n_commande,
  (COALESCE(e.mnt_facture, 0) - COALESCE(e.mnt_remise, 0)) AS total
FROM public.t32_receptions_entetes e
ORDER BY e.date_commande, e.n_commande;

-- 8. دالة الإدراج التلقائي للمواد [add_produits_reception] (صفحة 29)
CREATE OR REPLACE FUNCTION public.add_produits_reception(p_n_commande VARCHAR(10))
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.t32_receptions_details (
    n_commande,
    code_article,
    prix_unitaire_c,
    prix_unitaire_vente,
    tva,
    taux_remise,
    code_emballage,
    unite_emballage
  )
  SELECT
    p_n_commande,
    LEFT(p.code, 5),
    COALESCE(p.pu, 0),
    COALESCE(p.unit_price, p.pu, 0),
    0,
    0,
    '100',
    COALESCE(p.packaging_qty, 1)
  FROM public.products p
  WHERE COALESCE(p.is_active, TRUE) = TRUE
  ORDER BY p.code
  ON CONFLICT (n_commande, code_article) DO NOTHING;
END;
$$;

-- 9. دالة تنظيف الأسطر الصفرية [del_produits_reception] (صفحة 30)
CREATE OR REPLACE FUNCTION public.del_produits_reception(p_n_commande VARCHAR(10) DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM public.t32_receptions_details
  WHERE COALESCE(qte_total, 0) = 0
    AND COALESCE(tot_rend, 0) = 0
    AND (p_n_commande IS NULL OR n_commande = p_n_commande);
END;
$$;

-- تفعيل سياسات RLS
ALTER TABLE public.t02_emballages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.t32_receptions_entetes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.t32_receptions_details ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all for authenticated on t02_emballages" ON public.t02_emballages FOR ALL USING (true);
CREATE POLICY "Allow all for authenticated on t32_receptions_entetes" ON public.t32_receptions_entetes FOR ALL USING (true);
CREATE POLICY "Allow all for authenticated on t32_receptions_details" ON public.t32_receptions_details FOR ALL USING (true);
