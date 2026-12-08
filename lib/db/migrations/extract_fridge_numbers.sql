-- Extract fridge numbers embedded in client names into fridge_number column
-- Pattern: EVR/UGUR followed by alphanumeric (case-insensitive)
UPDATE clients
SET
  fridge_number = (regexp_match(name, '(EVR|UGUR)[A-Za-z0-9]+', 'i'))[1],
  name = regexp_replace(name, '(EVR|UGUR)[A-Za-z0-9]+', '', 'gi')
WHERE
  name ~* '(EVR|UGUR)[A-Za-z0-9]+'
  AND (fridge_number IS NULL OR fridge_number = '');