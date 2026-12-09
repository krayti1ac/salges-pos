-- Seed data for known clients (pages 4, 5, 6, 16 of pda2.pdf)
INSERT INTO public.clients (name, phone, sector, address, ice, email, type, prix_type, qr_code, balance)
VALUES
  ('ABD EL RAZAK aznoun', '0600000001', 'BACH: طريق ازغنغان', 'Adresse 1', 'ICE001', 'abd@example.com', 'Grossiste', 'Prix 1', null, 0),
  ('MOHAMED LWADAFI', '0600000002', 'Centre', 'Adresse 2', 'ICE002', 'mohamed@example.com', 'Détaillant', 'Prix 2', null, 0),
  ('DRISS ben mohmad', '0600000003', 'Quartier', 'Adresse 3', 'ICE003', 'driss@example.com', 'Client Final', 'Prix 3', null, 0);
