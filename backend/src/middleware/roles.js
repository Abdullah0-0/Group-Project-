// Role checks live in route middleware so a controller can never forget them.
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Please sign in to continue' });
    if (!roles.some((r) => req.user.roles.includes(r))) return res.status(403).json({ message: 'You do not have permission to do that' });
    next();
  };
export const requireAdmin = requireRole('ADMIN');
export const requireSuperAdmin = (req, res, next) =>
  req.user?.is_super_admin ? next() : res.status(403).json({ message: 'Only the super-admin can do that' });
