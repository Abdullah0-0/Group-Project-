// Spec: private fields are stripped at the serialization layer, never in ad hoc controller logic.
// Every response that carries an item goes through one of these WHITELIST functions, so a new column
// added to the model is private by default.

export const locationName = (i) => i.location?.name ?? i.location ?? null;

export function publicFoundItem(i, { photoUrl = null } = {}) {
  return {
    id: i.id,
    name: i.name,
    category: i.category,
    colors: i.colors,
    brand: i.brand ?? null,
    public_description: i.public_description,
    location: locationName(i),
    found_at: i.found_at,
    status: i.status,
    photo_url: photoUrl,
    created_at: i.created_at,
  };
}

export function ownFoundItem(i) {
  return {
    ...publicFoundItem(i),
    reference_code: i.reference_code,
    custody_deadline: i.custody_deadline,
    extension_status: i.extension_status,
    in_possession: i.in_possession,
    handover_preference: i.handover_preference ?? null,
    photo_count: i.photo_keys?.length ?? 0,
  };
}

export function ownLostItem(i) {
  return {
    id: i.id,
    name: i.name,
    category: i.category,
    colors: i.colors,
    brand: i.brand ?? null,
    description: i.description,
    location: locationName(i),
    lost_at: i.lost_at,
    status: i.status,
    expires_at: i.expires_at,
    created_at: i.created_at,
    has_photo: Boolean(i.photo_key),
    has_private_detail: Boolean(i.private_details),
  };
}

export const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  avatar_url: u.avatar_url ?? null,
  roles: u.roles,
  is_super_admin: u.is_super_admin,
});

export const serializeNotification = (n) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  link: n.link,
  is_read: n.is_read,
  created_at: n.created_at,
  read_at: n.read_at,
});

export const serializeMessage = (m) => ({
  id: m.id,
  claim_id: m.claim_id,
  sender_id: m.sender_id,
  body: m.body,
  sent_at: m.sent_at,
});

/** Claim as seen by the claimant or the finder. Never includes answers, evidence keys or admin notes. */
export function participantClaim(c, viewerId) {
  const asFinder = c.found_item?.user_id === viewerId;
  return {
    id: c.id,
    status: c.status,
    created_at: c.created_at,
    item: c.found_item?.name ?? null,
    found_item_id: c.found_item_id,
    role: asFinder ? 'FINDER' : 'CLAIMANT',
    handover_code: c.status === 'APPROVED' || c.status === 'COMPLETED' ? c.handover_code : null,
    handover_location: c.status === 'APPROVED' ? c.handover_location : null,
    confirmed_by_me: asFinder ? Boolean(c.finder_confirmed_at) : Boolean(c.claimant_confirmed_at),
    thread_locked: ['REJECTED', 'COMPLETED'].includes(c.status),
  };
}
