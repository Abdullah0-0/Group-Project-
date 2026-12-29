import { ZONE_BY_LOCATION } from './locations.js';

// Gives a score from 0 to 1 showing how well a found item matches a lost item
const words = (s) => new Set((s || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []);

function overlap(a, b) {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size);
}

function parseColors(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function match(lost, found) {
  let score = 0;
  const explanation = [];
  const add = (points, text) => {
    if (points > 0) {
      score += points;
      explanation.push(text);
    }
  };
  add(lost.category === found.category ? 25 : 0, 'Category matches');
  add(25 * overlap(lost.description, found.description), 'Description is similar');
  add(20 * overlap(`${lost.name} ${lost.brand || ''}`, `${found.name} ${found.brand || ''}`), 'Name or brand is similar');

  if (lost.location === found.location) {
    add(15, 'Same location');
  } else {
    const lostZone = ZONE_BY_LOCATION[lost.location];
    const foundZone = ZONE_BY_LOCATION[found.location];
    if (lostZone && foundZone && lostZone === foundZone) {
      add(8, 'Same campus zone');
    }
  }

  add(Math.abs(new Date(found.date) - new Date(lost.date)) <= 7 * 864e5 ? 10 : 0, 'Dates are close');
  const lostColors = parseColors(lost.colors);
  const foundColors = parseColors(found.colors);
  add(lostColors.some((c) => foundColors.includes(c)) ? 5 : 0, 'Color matches');
  return { score: score / 100, explanation };
}
