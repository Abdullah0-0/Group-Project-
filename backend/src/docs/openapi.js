const op = (summary, auth = 'session', extra = {}) => ({
  summary,
  ...(auth && { security: [{ cookieAuth: [] }] }),
  responses: {
    200: { description: 'OK' },
    401: { description: 'Not signed in' },
    403: { description: 'Forbidden' },
  },
  ...extra,
});
export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Campus Lost & Found API',
    version: '1.0.0',
    description: 'All endpoints are under /api/v1 except the browser sign-in redirect (/auth/google). Auth is an HTTP-only session cookie.',
  },
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'clf.sid' },
    },
  },
  paths: {
    '/auth/google': {
      get: op('Start Google sign-in (browser redirect)', null),
    },
    '/api/v1/auth/me': { get: op('Current user', null) },
    '/api/v1/auth/logout': { post: op('Sign out and destroy the session') },
    '/api/v1/locations': { get: op('Campus locations', null) },
    '/api/v1/search': {
      get: op('Public browse of found items (category, location, q)', null),
    },
    '/api/v1/recommendations': {
      get: op('Match recommendations for my active lost reports'),
    },
    '/api/v1/items/lost': {
      post: op('Submit a lost report (multipart: photo)'),
    },
    '/api/v1/items/lost/mine': { get: op('My lost reports') },
    '/api/v1/items/lost/{id}': {
      patch: op('Edit, close, recover or renew a lost report'),
    },
    '/api/v1/items/found': {
      get: op('Public found listings', null),
      post: op('Submit a found report (multipart: photos)'),
    },
    '/api/v1/items/found/mine': { get: op('My found reports') },
    '/api/v1/items/found/{id}': { patch: op('Edit my found report') },
    '/api/v1/items/found/{id}/extension': {
      post: op('Request the one 48-hour extension'),
    },
    '/api/v1/items/found/{id}/report': {
      post: op('Report a suspicious listing'),
    },
    '/api/v1/claims': { post: op('Start (or resume) a claim') },
    '/api/v1/claims/mine': {
      get: op('My claims, and claims on my found items'),
    },
    '/api/v1/claims/{claimId}/questions': {
      get: op('Verification questions (one attempt)'),
    },
    '/api/v1/claims/{claimId}/submit': {
      post: op('Submit answers + optional evidence (multipart)'),
    },
    '/api/v1/claims/{claimId}/confirm-handover': {
      post: op('Confirm the handover'),
    },
    '/api/v1/claims/{claimId}/messages': {
      get: op('List thread messages'),
      post: op('Send a message (max 500 chars)'),
    },
    '/api/v1/claims/{claimId}/messages/report': {
      post: op('Report a message'),
    },
    '/api/v1/claims/{claimId}/messages/block': {
      post: op('Block further messages from the other party'),
    },
    '/api/v1/notifications': {
      get: op('List notifications (cursor, unread=true)'),
    },
    '/api/v1/notifications/stream': { get: op('Server-Sent Events stream') },
    '/api/v1/notifications/read-all': { post: op('Mark all read') },
    '/api/v1/notifications/{id}': { patch: op('Mark one read') },
    '/api/v1/dashboard/{kind}': {
      get: op('student | finder | admin dashboard'),
    },
    '/api/v1/files/{fileId}/url': {
      get: op('15-minute signed URL (re-checks authorization)'),
    },
    '/api/v1/account': { delete: op('Delete (anonymize) my account') },
    '/api/v1/admin/users': { get: op('List users') },
    '/api/v1/admin/users/{userId}': { patch: op('Change roles / active flag') },
    '/api/v1/admin/claims': { get: op('List claims') },
    '/api/v1/admin/claims/{claimId}': {
      get: op('Review a claim (private details + answers)'),
    },
    '/api/v1/admin/claims/{claimId}/decision': {
      post: op('Approve, reject (reason required) or dispute'),
    },
    '/api/v1/admin/audit': { get: op('Audit log') },
    '/api/v1/admin/custody': { get: op('Custody list') },
    '/api/v1/admin/custody/{custodyId}': {
      patch: op('Update a custody record'),
    },
    '/api/v1/admin/extensions': { get: op('Pending extension requests') },
    '/api/v1/admin/extensions/{itemId}': {
      post: op('Approve / deny an extension'),
    },
    '/api/v1/admin/flagged': { get: op('Flagged listings and messages') },
    '/api/v1/admin/jobs/custody': { post: op('Run the custody job now') },
    '/api/v1/admin/export': {
      get: op('CSV/JSON export (type=found|lost|claims|audit)'),
    },
  },
};
