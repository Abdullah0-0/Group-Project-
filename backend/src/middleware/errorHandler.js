import multer from 'multer';

export function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    const map = {
      LIMIT_FILE_SIZE: 'A file is too large',
      LIMIT_FILE_COUNT: 'Too many files',
      LIMIT_UNEXPECTED_FILE: 'Unexpected file field',
    };
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ message: map[err.code] || 'Upload failed' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON body' });
  if (err.code === 'P2025') return res.status(404).json({ message: 'Not found' });
  if (err.code === 'P2002') return res.status(409).json({ message: 'That record already exists' });
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[error]', req.method, req.originalUrl, err);
  res.status(status).json({
    message: status >= 500 ? 'Something went wrong on our side' : err.message,
  });
}
export const httpError = (status, message) => Object.assign(new Error(message), { status });
