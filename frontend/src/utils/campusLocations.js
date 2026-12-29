// Shared helpers for grouping & displaying Peshawar Campus locations cleanly in the UI.
export const CAMPUS_ZONES = [
  'UoP — Landmarks & Facilities',
  'UoP — Departments & Institutes',
  'UoP — Hostels',
  'KMC, KCD & KTH',
  'Islamia College Peshawar',
  'UET Peshawar',
  'University of Agriculture Peshawar',
  'BRT & Nearby Campus Areas',
];

export const ZONE_SHORT_LABEL = {
  'UoP — Landmarks & Facilities': 'UoP Landmarks',
  'UoP — Departments & Institutes': 'UoP Departments',
  'UoP — Hostels': 'UoP Hostels',
  'KMC, KCD & KTH': 'KMC / KCD / KTH',
  'Islamia College Peshawar': 'Islamia College',
  'UET Peshawar': 'UET Peshawar',
  'University of Agriculture Peshawar': 'Agriculture Univ',
  'BRT & Nearby Campus Areas': 'BRT & Nearby',
};

export const POPULAR_LOCATION_NAMES = [
  'Central Library',
  'Main Gate (University of Peshawar)',
  'Student Cafeteria (Main)',
  'Department of Computer Science',
  'KMC — Main Building',
  'KCD — Main Building',
  'Islamia College — Main Gate',
  'UET Peshawar — Main Gate',
  'BRT — KTH / University of Peshawar Station',
];

export function inferZone(name = '') {
  if (/^KMC|^KCD|^KTH/.test(name)) return 'KMC, KCD & KTH';
  if (/^Islamia College/.test(name)) return 'Islamia College Peshawar';
  if (/^UET/.test(name)) return 'UET Peshawar';
  if (/^Agriculture University/.test(name)) return 'University of Agriculture Peshawar';
  if (/^BRT|University Town|Board Bazar|University Road|Jamrud/.test(name)) return 'BRT & Nearby Campus Areas';
  if (/Hostel/.test(name)) return 'UoP — Hostels';
  if (/Department|Institute|College of|Academy|Centre of/.test(name)) return 'UoP — Departments & Institutes';
  return 'UoP — Landmarks & Facilities';
}

export function groupLocations(locations = []) {
  const map = new Map();
  for (const loc of locations) {
    const zone = loc.zone || inferZone(loc.name);
    if (!map.has(zone)) map.set(zone, []);
    map.get(zone).push({ ...loc, zone });
  }
  const ordered = [];
  for (const z of CAMPUS_ZONES) {
    if (map.has(z)) ordered.push([z, map.get(z)]);
    map.delete(z);
  }
  for (const [z, items] of map.entries()) ordered.push([z, items]);
  return ordered;
}
