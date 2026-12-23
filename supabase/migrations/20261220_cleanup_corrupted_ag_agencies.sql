-- Safe cleanup for unreferenced corrupted agency rows where code = name = 'ag-<n>'
DELETE FROM public.agencies a
WHERE a.code ~ '^ag-[0-9]+$'
  AND a.name = a.code
  AND NOT EXISTS (SELECT 1 FROM public.clients c WHERE c.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.sellers s WHERE s.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.sectors sc WHERE sc.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.purchases pu WHERE pu.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.client_visits cv WHERE cv.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.stock_movements sm WHERE sm.agency_id = a.id)
  AND NOT EXISTS (SELECT 1 FROM public.truck_inventory ti WHERE ti.agency_id = a.id);
