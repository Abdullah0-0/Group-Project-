import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { imageUpload } from '../middleware/upload.js';
import { lostLimiter, foundLimiter, searchLimiter } from '../middleware/rateLimit.js';
import { lostSchema, foundSchema, lostPatchSchema, foundPatchSchema, reportSchema } from '../utils/schemas.js';
import { wrapAll } from '../utils/wrap.js';
import * as items from '../controllers/items.controller.js';
import * as searchCtl from '../controllers/search.controller.js';

const c = wrapAll(items),
  s = wrapAll(searchCtl);
const r = Router();
const asStudent = [requireAuth, requireRole('STUDENT_STAFF')];
const asReporter = [requireAuth, requireRole('STUDENT_STAFF', 'FINDER')];

r.get('/found', searchLimiter(), s.search); // public browse
r.get('/lost/mine', ...asStudent, c.listLostMine);
r.post('/lost', ...asStudent, lostLimiter(), imageUpload('photo', 1), validate(lostSchema), c.createLost);
r.patch('/lost/:id', ...asStudent, validate(lostPatchSchema), c.patchLost);

r.get('/found/mine', ...asReporter, c.listFoundMine);
r.post('/found', ...asReporter, foundLimiter(), imageUpload('photos', 5), validate(foundSchema), c.createFound);
r.patch('/found/:id', ...asReporter, validate(foundPatchSchema), c.patchFound);
r.post('/found/:id/extension', ...asReporter, c.extension);
r.post('/found/:id/report', ...asReporter, validate(reportSchema), c.reportListing);
export default r;
