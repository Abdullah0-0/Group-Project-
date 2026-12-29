// Spec: 5 concurrent SSE connections per user, oldest dropped. Enforced in registerSSE(); this is the route hook point
// and keeps the proxy from buffering the stream.
export const sseLimiter = (_req, res, next) => {
  res.setHeader('X-Accel-Buffering', 'no');
  next();
};
