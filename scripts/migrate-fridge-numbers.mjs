import fs from 'fs';
import path from 'path';

const root = path.resolve(process.cwd());
const files = ['shared-clients-data.json', 'lib/data/ms_access_clients.json'];

function transform(obj) {
  const nameKey = obj.nom !== undefined ? 'nom' : (obj.name !== undefined ? 'name' : null);
  if (!nameKey) return obj;
  const name = String(obj[nameKey] || '');
  if (!obj.fridge_number) {
    const m = name.match(/(evr|ugur)[A-Za-z0-9]+/i);
    if (m) {
      obj.fridge_number = m[0];
      obj[nameKey] = name.replace(m[0], '').replace(/[\s/]+$/, '').trim();
    }
  }
  return obj;
}

for (const f of files) {
  const full = path.join(root, f);
  if (!fs.existsSync(full)) continue;
  const data = JSON.parse(fs.readFileSync(full, 'utf8'));
  if (Array.isArray(data)) {
    data.forEach(transform);
  } else if (data && typeof data === 'object') {
    Object.keys(data).forEach(k => { if (data[k] && typeof data[k] === 'object') transform(data[k]); });
  }
  fs.writeFileSync(full, JSON.stringify(data, null, 2));
  console.log('migrated', f);
}
