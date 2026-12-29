// Demo helper: approves the newest claim (the front end has no admin review screen yet)
import { db } from './db.js';
const claim = await db.claim.findFirst({ where: { status: 'UNDER_REVIEW' }, orderBy: { id: 'desc' } });
if (!claim) console.log('No claim is waiting');
else {
  const code = 'HX-' + Math.floor(1000 + Math.random() * 9000);
  await db.claim.update({ where: { id: claim.id }, data: { status: 'APPROVED', handover_code: code } });
  await db.notification.create({ data: { userId: claim.userId, title: 'Claim approved', body: 'Your handover code is ' + code, link: '/claims' } });
  console.log('Approved claim', claim.id);
}
