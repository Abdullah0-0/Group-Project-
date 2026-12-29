// Sample data used only when VITE_USE_MOCKS=true, so the UI can be reviewed before the backend exists.
const day = 864e5;
const ago = (n) => new Date(Date.now() - n * day).toISOString();
const ahead = (n) => new Date(Date.now() + n * day).toISOString();
let user = { id: 'u1', name: 'Zalandii Khan', email: 'zalandii@uop.edu.pk', avatar_url: null, roles: ['STUDENT_STAFF', 'FINDER'], is_super_admin: false };
export const setMockUser = (email) => { user = { ...user, email, roles: email.includes('admin') ? ['ADMIN'] : ['STUDENT_STAFF', 'FINDER'] }; };
const LOCS = [
  ['Central Library', 'UoP — Landmarks & Facilities'],
  ['Main Gate (University of Peshawar)', 'UoP — Landmarks & Facilities'],
  ['Student Cafeteria (Main)', 'UoP — Landmarks & Facilities'],
  ['Department of Computer Science', 'UoP — Departments & Institutes'],
  ['KMC — Main Building', 'KMC, KCD & KTH'],
  ['KCD — Main Building', 'KMC, KCD & KTH'],
  ['Islamia College — Main Gate', 'Islamia College Peshawar'],
  ['UET Peshawar — Main Gate', 'UET Peshawar'],
  ['Agriculture University — Main Gate', 'University of Agriculture Peshawar'],
  ['BRT — KTH / University of Peshawar Station', 'BRT & Nearby Campus Areas'],
].map(([name, zone], i) => ({ id: 'l' + i, name, zone }));
const recs = [
  { id: 'r1', foundItemId: 'f1', name: 'Black Wallet', category: 'WALLET', location: 'Library', found_at: ago(2), score: 0.95, explanation: ['Category matches exactly', 'Description very similar (0.91)', 'Same location', 'Color matches'] },
  { id: 'r2', foundItemId: 'f2', name: 'Leather Wallet', category: 'WALLET', location: 'Main Building', found_at: ago(3), score: 0.88, explanation: ['Category matches exactly', 'Name similar (0.74)', 'Same campus zone'] },
  { id: 'r3', foundItemId: 'f3', name: 'Brown Card Holder', category: 'WALLET', location: 'Cafeteria', found_at: ago(5), score: 0.61, explanation: ['Category matches exactly', 'Description somewhat similar (0.58)'] },
];
const found = [...recs.map((r) => ({ id: r.foundItemId, name: r.name, category: r.category, location: r.location, found_at: r.found_at, public_description: 'Found near the main entrance. Contact admin to claim.', colors: ['Black'], status: 'ACTIVE' })),
  { id: 'f4', name: 'Blue Backpack', category: 'BAGS', location: 'CS Department', found_at: ago(6), public_description: 'Blue backpack with a laptop compartment.', colors: ['Blue'], status: 'ACTIVE' },
  { id: 'f5', name: 'Casio Calculator', category: 'STATIONERY', location: 'Library', found_at: ago(1), public_description: 'Scientific calculator, silver case.', colors: ['Silver'], status: 'ACTIVE' },
  { id: 'f6', name: 'Car Keys (Toyota)', category: 'KEYS', location: 'Sports Ground', found_at: ago(4), public_description: 'Toyota key fob with a red tag.', colors: ['Black', 'Red'], status: 'ACTIVE' }];
const notes = Array.from({ length: 14 }, (_, i) => ({ id: 'n' + i, type: i % 3 ? 'MATCH' : 'CLAIM', title: i % 3 ? 'New match found' : 'Claim update', body: i % 3 ? 'Black Wallet matches your lost report (95%).' : 'Your claim moved to under review.', link: i % 3 ? '/recommendations' : '/claims', is_read: i > 1, created_at: ago(i) }));
const claims = [{ id: 'c1', item: 'Black Wallet', status: 'UNDER_REVIEW', created_at: ago(1), handover_code: null, thread_locked: false }, { id: 'c2', item: 'Blue Backpack', status: 'APPROVED', created_at: ago(3), handover_code: 'HX-4821', thread_locked: false }];
const msgs = [{ id: 'm1', sender_id: 'other', body: 'Hi, I can meet at the library at 2pm.', sent_at: ago(0.2) }];
export const mockRoutes = (method, path, body) => {
  if (path === '/auth/me') { if (!sessionStorage.getItem('clf-mock-in')) { const e = new Error('Unauthenticated'); e.status = 401; throw e; } return user; }
  if (path === '/auth/logout' || path === '/account') return { ok: true };
  if (path === '/locations') return LOCS;
  if (path.startsWith('/dashboard/student')) return { lostReports: 2, foundReports: 1, activeClaims: 1, recommendationsCount: 3, unread: 2, recommendations: recs.slice(0, 2), deadlines: [{ id: 'd1', name: 'Blue Backpack', found_on: ago(5), custody_deadline: ahead(2) }], recentListings: found.slice(0, 4) };
  if (path.startsWith('/dashboard/finder')) return { items: found.slice(3, 5).map((f, i) => ({ ...f, custody_deadline: ahead(i + 2) })), claimsOnMyItems: 1, deadlineAlerts: 1, transferred: 0, completedHandovers: 3 };
  if (path.startsWith('/dashboard/admin')) return { users: 128, lost: 74, found: 51, returnedThisMonth: 9, pendingClaims: 4, disputedClaims: 1, awaitingTransfer: 2, inCustody: 6, flagged: 1, recovery: [38, 42, 35, 50, 47, 55, 60, 52, 58, 61, 57, 64], audit: [{ id: 'a1', action: 'CLAIM_APPROVED', entity_type: 'OwnershipClaim', created_at: ago(0) }, { id: 'a2', action: 'ITEM_TRANSFERRED', entity_type: 'FoundItem', created_at: ago(1) }] };
  if (path.startsWith('/recommendations')) return recs;
  if (path.startsWith('/search')) return found;
  if (/^\/items\/[^/]+$/.test(path) && method === 'GET') return found.find((f) => f.id === path.split('/')[2]) || found[0];
  if (path.startsWith('/items/lost/mine')) return [{ id: 'L1', name: 'Wallet (Black)', category: 'WALLET', status: 'ACTIVE', created_at: ago(3), expires_at: ahead(87) }, { id: 'L2', name: 'Casio FX-991', category: 'STATIONERY', status: 'ACTIVE', created_at: ago(9), expires_at: ahead(81) }];
  if (path.startsWith('/items/found/mine')) return [{ id: 'F1', name: 'Blue Backpack', category: 'BAGS', status: 'ACTIVE', created_at: ago(5), custody_deadline: ahead(2), reference_code: 'CLF-7Q2' }];
  if (path.startsWith('/items')) return { id: 'new', ok: true };
  if (path === '/claims/mine') return claims;
  if (path.startsWith('/claims') && path.endsWith('/messages')) return method === 'POST' ? { ...msgs[0], id: 'mx', sender_id: user.id, body: body?.body || '', sent_at: new Date().toISOString() } : { locked: false, messages: msgs, me: user.id };
  if (path.startsWith('/claims') && path.endsWith('/questions')) return ['What specific item was inside the wallet?', 'What distinguishing mark or damage does it have?', 'What other belongings were attached to it?'];
  if (path.startsWith('/claims')) return { id: 'c-new', ok: true };
  if (path.startsWith('/notifications')) return { items: notes, nextCursor: null, unread: notes.filter((n) => !n.is_read).length };
  return { ok: true };
};
