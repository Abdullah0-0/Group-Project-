import rateLimit from 'express-rate-limit';

// Concrete limits from spec section 15. In-memory store: per process. Use rate-limit-redis if you run several replicas.
const make = (windowMs, max, keyGenerator) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    handler: (_req, res) =>
      res.status(429).json({
        message: 'Too many requests. Please wait a bit and try again.',
      }),
  });
const user = (req) => req.user?.id || req.ip;
const HOUR = 3_600_000,
  MIN = 60_000;

export const authLimiter = () => make(MIN, 10);
export const lostLimiter = () => make(HOUR, 5, user);
export const foundLimiter = () => make(HOUR, 5, user);
export const claimLimiter = () => make(HOUR, 3, user);
export const messageLimiter = () => make(HOUR, 10, (req) => `${user(req)}:${req.params.claimId}`);
export const searchLimiter = () => make(MIN, 60, user);
export const fileLimiter = () => make(MIN, 30, user);
