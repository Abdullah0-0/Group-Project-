import { describe, it, expect, beforeEach } from 'vitest';
import { makeApp, seedBase, makeFound, db, fakePdf, DAY } from '../helpers/app.js';
import { keyFromFileId } from '../../src/services/uploads.service.js';

let req, base;
beforeEach(async () => {
  req = makeApp();
  base = await seedBase();
});
const as = (r, u) => r.set('x-test-user', u.id);
const ANSWERS = ['two cards and some cash', 'a scratch on the back', 'a red keychain'];

async function startClaim(user, item) {
  return await as(req.post('/api/v1/claims').send({ found_item_id: item.id }), user);
}
async function submit(user, claimId, { answers = ANSWERS, evidence = true } = {}) {
  let r = as(req.post(`/api/v1/claims/${claimId}/submit`), user).field('answers', JSON.stringify(answers));
  if (evidence)
    r = r.attach('evidence', fakePdf(), {
      filename: 'receipt.pdf',
      contentType: 'application/pdf',
    });
  return r;
}
async function claimUnderReview(item, user = base.student) {
  const { body } = await startClaim(user, item);
  const qs = (await as(req.get(`/api/v1/claims/${body.id}/questions`), user)).body;
  const r = await submit(user, body.id, {
    answers: qs.map((_, i) => `answer ${i + 1}`),
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return body.id;
}
const decide = (u, id, body) => as(req.post(`/api/v1/admin/claims/${id}/decision`).send(body), u);

describe('ownership claim: the full acceptance flow', () => {
  it('claim -> questions -> answers + evidence -> admin review -> approve -> messaging -> both confirm -> RETURNED', async () => {
    const item = await makeFound(base);
    const lost = await db.lostItem.create({
      data: {
        user_id: base.student.id,
        name: 'My wallet',
        category: 'WALLET',
        colors: ['Black'],
        description: 'd'.repeat(25),
        location_id: base.lib.id,
        lost_at: new Date(),
        expires_at: new Date(Date.now() + 80 * DAY),
      },
    });
    await db.recommendation.create({
      data: {
        lost_item_id: lost.id,
        found_item_id: item.id,
        score: 0.9,
        score_breakdown: {},
      },
    });

    // 1. initiation, resumable
    const start = await startClaim(base.student, item);
    expect(start.status).toBe(201);
    expect((await startClaim(base.student, item)).body).toMatchObject({
      id: start.body.id,
      resumed: true,
    });
    const id = start.body.id;

    // 2. questions are generated server-side and never reveal the private note
    const qs = (await as(req.get(`/api/v1/claims/${id}/questions`), base.student)).body;
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs.length).toBeLessThanOrEqual(4);
    expect(JSON.stringify(qs)).not.toMatch(/Meezan|gym card|scratch on the back/i);
    expect((await as(req.get(`/api/v1/claims/${id}/questions`), base.student2)).status).toBe(404); // someone else's claim

    // wrong number of answers is refused and does not use up the attempt
    expect((await submit(base.student, id, { answers: ['only one'] })).status).toBe(400);
    expect(db._t.ownershipClaim[0].answers_submitted_at).toBeNull();

    // 3. answers + evidence -> UNDER_REVIEW
    const answers = qs.map((_, i) => ANSWERS[i] ?? `answer ${i}`);
    const sub = await submit(base.student, id, { answers });
    expect(sub.status).toBe(200);
    expect(sub.body.status).toBe('UNDER_REVIEW');
    const row = db._t.ownershipClaim[0];
    expect(row.status).toBe('UNDER_REVIEW');
    expect(row.evidence_keys).toHaveLength(1);
    expect(row.verification_answers.qa.every((x) => x.answer.startsWith('v1:'))).toBe(true); // answers encrypted at rest
    expect(JSON.stringify(row.verification_answers)).not.toContain('scratch on the back');
    expect(db._t.foundItem[0].status).toBe('PENDING_CLAIM');
    expect(db._t.notification.some((n) => n.user_id === base.finder.id && n.type === 'CLAIM_SUBMITTED')).toBe(true);
    expect(db._t.notification.filter((n) => n.type === 'CLAIM_UNDER_REVIEW').map((n) => n.user_id)).toEqual([
      base.admin.id,
      base.superAdmin.id,
    ]);

    // one attempt only
    expect((await submit(base.student, id)).status).toBe(409);
    expect((await as(req.get(`/api/v1/claims/${id}/questions`), base.student)).status).toBe(409);

    // 4. admin review: private details + answers visible to admins only
    expect((await as(req.get(`/api/v1/admin/claims/${id}`), base.student)).status).toBe(403);
    expect((await as(req.get(`/api/v1/admin/claims/${id}`), base.finder)).status).toBe(403);
    const review = (await as(req.get(`/api/v1/admin/claims/${id}`), base.admin)).body;
    expect(review.found_item.private_details).toBe('Contains a blue Meezan card and a gym card; scratch on the back');
    expect(review.answers.map((a) => a.answer)).toEqual(answers);
    expect(review.claimant).toMatchObject({ email: 'student@uop.edu.pk' });
    expect(review.evidence).toHaveLength(1);
    expect(db._t.auditLog.some((a) => a.action === 'CLAIM_REVIEW_VIEWED' && a.actor_id === base.admin.id)).toBe(true);

    // evidence files: admin only (not even the claimant or finder)
    const fileId = review.evidence[0].file_id;
    expect(keyFromFileId(fileId)).toMatch(/^uploads\//);
    expect((await as(req.get(`/api/v1/files/${fileId}/url`), base.admin)).body.url).toMatch(/^https:\/\//);
    expect((await as(req.get(`/api/v1/files/${fileId}/url`), base.student)).status).toBe(403);
    expect((await as(req.get(`/api/v1/files/${fileId}/url`), base.finder)).status).toBe(403);
    expect(db._t.auditLog.some((a) => a.action === 'EVIDENCE_ACCESSED')).toBe(true);

    // finder and claimant views never contain answers, private details, evidence or the code (not yet approved)
    const fm = (await as(req.get('/api/v1/claims/mine'), base.finder)).body,
      cm = (await as(req.get('/api/v1/claims/mine'), base.student)).body;
    expect(fm[0].item).toMatch(/claim on your found item/);
    expect(cm[0].handover_code).toBeNull();
    expect(JSON.stringify([fm, cm])).not.toMatch(/verification|evidence|Meezan|admin_notes|v1:/);

    // messaging: participants only; admin can read but not write
    const say = (u, body) => as(req.post(`/api/v1/claims/${id}/messages`).send({ body }), u);
    expect((await say(base.student, 'Hi, I think this is my wallet <script>x</script>')).status).toBe(201);
    expect(db._t.message[0].body).toBe('Hi, I think this is my wallet'); // tags AND script contents removed; plain text only
    expect(db._t.notification.some((n) => n.user_id === base.finder.id && n.type === 'NEW_MESSAGE')).toBe(true); // pushed to the other participant
    expect((await say(base.finder, 'Where did you lose it?')).status).toBe(201);
    expect((await say(base.student2, 'hello')).status).toBe(403);
    expect((await say(base.admin, 'hello')).status).toBe(403);
    expect((await say(base.student, 'x'.repeat(501))).status).toBe(400);
    expect((await say(base.student, 'my card is 4111 1111 1111 1111')).status).toBe(422);
    const thread = (await as(req.get(`/api/v1/claims/${id}/messages`), base.admin)).body;
    expect(thread).toMatchObject({ locked: false, me: base.admin.id });
    expect(thread.messages).toHaveLength(2);
    expect((await as(req.get(`/api/v1/claims/${id}/messages`), base.student2)).status).toBe(403);

    // 5. decision: rejecting needs a reason; approving mints a handover code and tells both parties
    expect((await decide(base.admin, id, { decision: 'REJECTED' })).status).toBe(400);
    const ok = await decide(base.admin, id, {
      decision: 'APPROVED',
      notes: 'Answers match',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.handover_code).toMatch(/^HX-[A-Z2-9]{6}$/);
    expect(db._t.ownershipClaim[0]).toMatchObject({
      status: 'APPROVED',
      reviewed_by: base.admin.id,
      handover_location: 'Main Library',
    });
    for (const u of [base.student, base.finder])
      expect(
        db._t.notification.some((n) => n.user_id === u.id && n.type === 'CLAIM_APPROVED' && n.body.includes(ok.body.handover_code)),
      ).toBe(true);
    expect((await as(req.get('/api/v1/claims/mine'), base.student)).body[0].handover_code).toBe(ok.body.handover_code);
    expect((await decide(base.admin, id, { decision: 'APPROVED' })).status).toBe(409); // status only moves forward

    // 6/7. both parties confirm; a stranger cannot
    const confirm = (u) => as(req.post(`/api/v1/claims/${id}/confirm-handover`), u);
    expect((await confirm(base.student2)).status).toBe(403);
    expect((await confirm(base.student)).body).toMatchObject({
      ok: true,
      completed: false,
    });
    expect(db._t.ownershipClaim[0].status).toBe('APPROVED');
    expect(db._t.notification.some((n) => n.user_id === base.finder.id && n.type === 'HANDOVER_CONFIRM_REQUESTED')).toBe(true);
    expect((await confirm(base.finder)).body).toMatchObject({
      completed: true,
    });
    expect(db._t.ownershipClaim[0]).toMatchObject({ status: 'COMPLETED' });
    expect(db._t.ownershipClaim[0].handover_confirmed_at).toBeInstanceOf(Date);
    expect(db._t.foundItem[0].status).toBe('RETURNED');
    expect(db._t.lostItem[0]).toMatchObject({
      status: 'RECOVERED',
      recovery_method: 'RETURNED_VIA_PLATFORM',
    });
    expect(db._t.notification.filter((n) => n.type === 'HANDOVER_CONFIRMED')).toHaveLength(2);

    // thread is now read-only
    expect((await say(base.student, 'thanks!')).status).toBe(409);
    expect((await as(req.get(`/api/v1/claims/${id}/messages`), base.student)).body.locked).toBe(true);
    const actions = db._t.auditLog.map((a) => a.action);
    for (const a of ['CLAIM_STARTED', 'CLAIM_UNDER_REVIEW', 'CLAIM_APPROVED', 'CLAIM_COMPLETED', 'HANDOVER_CONFIRMED_BY_ONE_PARTY'])
      expect(actions, a).toContain(a);
  });

  it('an admin can confirm the handover on behalf of both parties', async () => {
    const id = await claimUnderReview(await makeFound(base));
    await decide(base.admin, id, { decision: 'APPROVED' });
    expect((await as(req.post(`/api/v1/claims/${id}/confirm-handover`), base.admin)).body.completed).toBe(true);
    expect(db._t.foundItem[0].status).toBe('RETURNED');
  });
  it('handover cannot be confirmed before approval', async () => {
    const id = await claimUnderReview(await makeFound(base));
    expect((await as(req.post(`/api/v1/claims/${id}/confirm-handover`), base.student)).status).toBe(409);
  });
});

describe('claim rules', () => {
  it('cannot claim your own found item, an unavailable item, or exceed 3 active claims', async () => {
    const own = await makeFound(base);
    expect((await startClaim(base.finder, own)).status).toBe(403);
    const gone = await makeFound(base, { status: 'RETURNED' });
    expect((await startClaim(base.student, gone)).status).toBe(404);
    // (the 3-per-hour request limiter would trip first over HTTP, so seed three open claims directly)
    for (const status of ['PENDING', 'UNDER_REVIEW', 'APPROVED'])
      await db.ownershipClaim.create({
        data: {
          found_item_id: (await makeFound(base)).id,
          claimant_id: base.student.id,
          status,
        },
      });
    const fourth = await startClaim(base.student, await makeFound(base));
    expect(fourth.status).toBe(409);
    expect(fourth.body.message).toMatch(/3 active claims/);
    await db.ownershipClaim.updateMany({
      where: { status: 'PENDING' },
      data: { status: 'REJECTED' },
    }); // a finished claim frees a slot
    expect((await startClaim(base.student, await makeFound(base))).status).toBe(201);
    expect((await startClaim(base.student, await makeFound(base))).status).toBe(429); // 4th request this hour: spec rate limit is 3/hour/user
  });
  it('items already in admin custody can still be claimed (admin office is the handover point)', async () => {
    const item = await makeFound(base, { status: 'TRANSFERRED_TO_ADMIN' });
    await db.administrationCustody.create({ data: { found_item_id: item.id } });
    const id = await claimUnderReview(item);
    expect(db._t.foundItem[0].status).toBe('TRANSFERRED_TO_ADMIN'); // not downgraded to PENDING_CLAIM
    await decide(base.admin, id, { decision: 'APPROVED' });
    expect(db._t.ownershipClaim[0].handover_location).toBe('Admin Block');
    await as(req.post(`/api/v1/claims/${id}/confirm-handover`), base.admin);
    expect(db._t.administrationCustody[0].status).toBe('RETURNED');
  });
  it('a rejected claim notifies the claimant with the reason, reopens the item and locks the thread', async () => {
    const item = await makeFound(base);
    const id = await claimUnderReview(item);
    expect(
      (
        await decide(base.admin, id, {
          decision: 'REJECTED',
          reason: 'Answers did not match',
        })
      ).status,
    ).toBe(200);
    expect(db._t.notification.find((n) => n.type === 'CLAIM_REJECTED' && n.user_id === base.student.id).body).toMatch(
      /Answers did not match/,
    );
    expect(db._t.foundItem[0].status).toBe('ACTIVE');
    expect((await as(req.post(`/api/v1/claims/${id}/messages`).send({ body: 'please?' }), base.student)).status).toBe(409);
    expect((await startClaim(base.student, item)).status).toBe(409); // one claim per user per item
  });
  it('a disputed claim notifies everyone and can later be approved', async () => {
    const id = await claimUnderReview(await makeFound(base));
    expect((await decide(base.admin, id, { decision: 'DISPUTED' })).status).toBe(200);
    const to = db._t.notification.filter((n) => n.type === 'CLAIM_DISPUTED').map((n) => n.user_id);
    expect(to).toEqual(expect.arrayContaining([base.student.id, base.finder.id, base.admin.id]));
    expect((await decide(base.admin, id, { decision: 'APPROVED' })).status).toBe(200);
  });
  it('a claim that was never submitted cannot be decided', async () => {
    const { body } = await startClaim(base.student, await makeFound(base));
    expect((await decide(base.admin, body.id, { decision: 'APPROVED' })).status).toBe(409);
  });
  it('two admins deciding at the same instant: exactly one wins', async () => {
    const id = await claimUnderReview(await makeFound(base));
    const [a, b] = await Promise.all([
      decide(base.admin, id, { decision: 'APPROVED' }),
      decide(base.superAdmin, id, { decision: 'REJECTED', reason: 'no' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
  it('when one claimant gets the item, other open claims on it are closed', async () => {
    const item = await makeFound(base);
    const winner = await claimUnderReview(item, base.student);
    const loser = await claimUnderReview(item, base.student2);
    await decide(base.admin, winner, { decision: 'APPROVED' });
    await as(req.post(`/api/v1/claims/${winner}/confirm-handover`), base.admin);
    expect(db._t.ownershipClaim.find((c) => c.id === loser)).toMatchObject({
      status: 'REJECTED',
    });
  });
  it('evidence must be a real image/PDF, max 3 files', async () => {
    const { body } = await startClaim(base.student, await makeFound(base));
    const qs = (await as(req.get(`/api/v1/claims/${body.id}/questions`), base.student)).body;
    const send = (n, buf, name, type) => {
      let r = as(req.post(`/api/v1/claims/${body.id}/submit`), base.student).field('answers', JSON.stringify(qs.map(() => 'a')));
      for (let i = 0; i < n; i++) r = r.attach('evidence', buf, { filename: name, contentType: type });
      return r;
    };
    expect((await send(1, Buffer.from('MZ\x90 fake exe'), 'r.pdf', 'application/pdf')).status).toBe(400);
    expect((await send(4, fakePdf(), 'r.pdf', 'application/pdf')).status).toBe(400);
    expect(db._t.ownershipClaim[0].answers_submitted_at).toBeNull(); // failed uploads do not burn the single attempt
    expect(globalThis.__objects.size).toBe(0);
  });
});

describe('messaging controls', () => {
  it('report flags the message for admins; block stops the other party and alerts admins', async () => {
    const id = await claimUnderReview(await makeFound(base));
    const m = (await as(req.post(`/api/v1/claims/${id}/messages`).send({ body: 'send me money' }), base.finder)).body;
    expect(
      (await as(req.post(`/api/v1/claims/${id}/messages/report`).send({ message_id: m.id, reason: 'Asks for money' }), base.student))
        .status,
    ).toBe(200);
    expect(db._t.message[0]).toMatchObject({
      is_flagged: true,
      flagged_reason: 'Asks for money',
    });
    expect(db._t.notification.some((n) => n.user_id === base.admin.id && n.type === 'MESSAGE_FLAGGED')).toBe(true);
    expect((await as(req.get('/api/v1/admin/flagged'), base.admin)).body.messages).toHaveLength(1);
    expect((await as(req.post(`/api/v1/claims/${id}/messages/block`), base.student)).status).toBe(200);
    expect((await as(req.post(`/api/v1/claims/${id}/messages`).send({ body: 'hello?' }), base.finder)).status).toBe(403);
    expect((await as(req.post(`/api/v1/claims/${id}/messages`).send({ body: 'ok' }), base.student)).status).toBe(201);
  });
  it('limits a participant to 10 messages per hour per thread', async () => {
    const id = await claimUnderReview(await makeFound(base));
    const s = [];
    for (let i = 0; i < 11; i++) s.push((await as(req.post(`/api/v1/claims/${id}/messages`).send({ body: `m${i}` }), base.student)).status);
    expect(s.slice(0, 10).every((x) => x === 201)).toBe(true);
    expect(s[10]).toBe(429);
  });
  it('messaging is closed until the claim is under review', async () => {
    const { body } = await startClaim(base.student, await makeFound(base));
    expect((await as(req.post(`/api/v1/claims/${body.id}/messages`).send({ body: 'hi' }), base.student)).status).toBe(409);
  });
});
