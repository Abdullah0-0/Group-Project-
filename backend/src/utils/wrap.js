/** Express 4 does not forward rejected promises to the error handler; this does. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const wrapAll = (mod) =>
  Object.fromEntries(
    Object.entries(mod)
      .filter(([, v]) => typeof v === 'function')
      .map(([k, v]) => [k, wrap(v)]),
  );
