import { db } from '../lib/db.js';
const supabaseUrl = () => process.env.SUPABASE_URL;
const publishableKey = () => process.env.SUPABASE_PUBLISHABLE_KEY;

async function getVerifiedAuthUser(accessToken) {
  if (!supabaseUrl() || !publishableKey()) throw new Error('Supabase Auth is not configured');
  const response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: {
      apikey: publishableKey(),
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`Supabase Auth verification failed (${response.status})`);
  return response.json();
}

async function getOrCreateProfile(authUser) {
  const email = String(authUser.email || '').trim().toLowerCase();
  if (!email || authUser.email_confirmed_at == null) return null;

  const enforceDomain = process.env.ENFORCE_UNIVERSITY_DOMAIN === 'true';
  const allowedDomain = String(process.env.ALLOWED_DOMAIN || '').trim().toLowerCase();
  const domain = email.split('@')[1] || '';
  if (enforceDomain && (!allowedDomain || domain !== allowedDomain)) return null;

  let user = await db.user.findUnique({ where: { auth_user_id: authUser.id } });
  if (user) {
    if (!user.is_active) return null;
    if (user.email !== email) {
      const conflict = await db.user.findUnique({ where: { email } });
      if (conflict && conflict.id !== user.id) return null;
      user = await db.user.update({
        where: { id: user.id },
        data: { email, name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || user.name,
          avatar_url: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || user.avatar_url },
      });
    }
    return user;
  }

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.auth_user_id && existing.auth_user_id !== authUser.id) return null;
    user = await db.user.update({
      where: { id: existing.id },
      data: {
        auth_user_id: authUser.id,
        name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || existing.name,
        avatar_url: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || existing.avatar_url,
      },
    });
    return user.is_active ? user : null;
  }

  const superAdminEmail = String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const isBootstrapAdmin = Boolean(superAdminEmail && email === superAdminEmail);
  return db.user.create({
    data: {
      auth_user_id: authUser.id,
      google_id: null,
      email,
      name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || email.split('@')[0],
      avatar_url: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null,
      roles: isBootstrapAdmin ? ['ADMIN'] : ['STUDENT_STAFF'],
      is_super_admin: isBootstrapAdmin,
    },
  });
}

export async function requireAuth(req, res, next) {
  // Test-only injection seam; production always validates the Supabase access token.
  if (process.env.NODE_ENV === 'test' && req.user) {
    if (!req.user.is_active) return res.status(403).json({ message: 'This account is deactivated' });
    return next();
  }
  try {
    const header = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) return res.status(401).json({ message: 'Please sign in to continue' });

    const authUser = await getVerifiedAuthUser(match[1]);
    if (!authUser) return res.status(401).json({ message: 'Your session is invalid or expired. Please sign in again.' });

    if (!authUser.email || authUser.email_confirmed_at == null) {
      return res.status(403).json({ message: 'Please verify your email address before signing in.' });
    }

    const user = await getOrCreateProfile(authUser);
    if (!user) return res.status(403).json({ message: 'This account is not permitted to access this platform.' });
    if (!user.is_active) return res.status(403).json({ message: 'This account is deactivated' });

    req.authUser = authUser;
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
