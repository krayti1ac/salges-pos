-- Move fridge number (EVR/UGUR prefix, case-insensitive) from client name to fridge_number column.
-- Applied once to existing clients where fridge_number is empty.

WITH to_move AS (
  SELECT
    id,
    substring(name FROM '(?i)(evr|ugur)[A-Za-z0-9]+') AS fridge,
    trim(regexp_replace(name, '(?i)(evr|ugur)[A-Za-z0-9]+', '', 'g')) AS new_name
  FROM public.clients
  WHERE name ~* '(evr|ugur)[A-Za-z0-9]+'
    AND (fridge_number IS NULL OR fridge_number = '')
)
UPDATE public.clients c
SET fridge_number = t.fridge,
    name = t.new_name
FROM to_move t
WHERE c.id = t.id;
