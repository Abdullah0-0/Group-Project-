// Local development seed:  npx prisma db seed   (runs via tsx; see "prisma.seed" in package.json)
// Requires DATABASE_URL, ENCRYPTION_KEY, SEED_ADMIN_EMAIL (and ALLOWED_DOMAIN for the demo users).
import { encrypt } from '../src/utils/crypto.js';
import { generateQuestions } from '../src/services/verification.service.js';
import { placeholderEmbedding } from '../src/utils/placeholderEmbedding.js';

const DAY = 86_400_000;
const CATEGORIES = [
  'WALLET',
  'MOBILE_PHONE',
  'LAPTOP',
  'BOOKS',
  'DOCUMENTS',
  'ID_CARD',
  'KEYS',
  'MONEY',
  'STATIONERY',
  'BAGS',
  'ACCESSORIES',
  'OTHER',
];

const LOCATIONS = [
  { name: 'Main Library', zone: 'Academic', building: 'Library Block' },
  { name: 'Science Block', zone: 'Academic', building: 'Science Block' },
  {
    name: 'CS Department',
    zone: 'Academic',
    building: 'Science Block',
    floor: '2',
  },
  { name: 'Lecture Hall 3', zone: 'Academic', building: 'Main Block' },
  { name: 'Cafeteria', zone: 'Common' },
  { name: 'Sports Ground', zone: 'Common' },
  { name: 'Mosque', zone: 'Common' },
  { name: 'Admin Block', zone: 'Admin', building: 'Admin Block' },
  { name: 'Main Gate', zone: 'Entrance' },
];

type Db = any;
export type SeedOptions = {
  embeddings?: boolean;
  recompute?: boolean;
  now?: Date;
};

export async function seed(db: Db, { embeddings = false, recompute = false, now = new Date() }: SeedOptions = {}) {
  const domain = process.env.ALLOWED_DOMAIN || 'uop.edu.pk';
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  if (!adminEmail) throw new Error('SEED_ADMIN_EMAIL is required (it becomes the super-admin account)');
  const ago = (d: number, h = 0) => new Date(now.getTime() - d * DAY - h * 3_600_000);
  const ahead = (d: number) => new Date(now.getTime() + d * DAY);

  const loc: Record<string, any> = {};
  for (const l of LOCATIONS)
    loc[l.name] = await db.campusLocation.upsert({
      where: { name: l.name },
      create: l,
      update: l,
    });

  // Seeded accounts are linked to their Supabase Auth identity by verified email on first sign-in.
  const user = (email: string, name: string, roles: string[], extra = {}) =>
    db.user.upsert({
      where: { email },
      create: { email, name, roles, ...extra },
      update: { roles, ...extra },
    });
  const admin = await user(adminEmail, 'Super Admin', ['ADMIN'], {
    is_super_admin: true,
  });
  const students = [];
  for (const [n, name] of [
    ['ayesha.khan', 'Ayesha Khan'],
    ['bilal.ahmad', 'Bilal Ahmad'],
    ['hina.shah', 'Hina Shah'],
    ['usman.ali', 'Usman Ali'],
    ['sara.gul', 'Sara Gul'],
  ])
    students.push(await user(`${n}@${domain}`, name, ['STUDENT_STAFF']));
  const finders = [];
  for (const [n, name] of [
    ['finder.one', 'Imran Finder'],
    ['finder.two', 'Nadia Finder'],
    ['finder.three', 'Zubair Finder'],
  ])
    finders.push(await user(`${n}@${domain}`, name, ['STUDENT_STAFF', 'FINDER']));

  if ((await db.foundItem.count()) > 0) {
    console.log('Items already seeded; users and locations refreshed only.');
    return { skipped: true };
  }

  // ---- lost reports (5 students, varied categories; several deliberately match found items below) ----
  const L = (
    u: any,
    name: string,
    category: string,
    colors: string[],
    brand: string | null,
    description: string,
    place: string,
    daysAgo: number,
    priv: string,
  ) =>
    db.lostItem.create({
      data: {
        user_id: u.id,
        name,
        category,
        colors,
        brand,
        description,
        location_id: loc[place].id,
        lost_at: ago(daysAgo),
        expires_at: ahead(90 - daysAgo),
        private_details: encrypt(priv),
      },
      include: { location: true },
    });
  const lost = [
    await L(
      students[0],
      'Black leather wallet',
      'WALLET',
      ['Black'],
      null,
      'Slim black leather wallet with my university ID card and two bank cards, lost near the library.',
      'Main Library',
      3,
      'Gym card inside, scratch on the back',
    ),
    await L(
      students[1],
      'Samsung Galaxy phone',
      'MOBILE_PHONE',
      ['Blue'],
      'Samsung',
      'Blue Samsung mobile phone in a navy silicone case with a cracked screen protector, left in the cafeteria.',
      'Cafeteria',
      2,
      'Lock screen shows a mountain photo',
    ),
    await L(
      students[2],
      'Dell laptop in black bag',
      'LAPTOP',
      ['Black', 'Grey'],
      'Dell',
      'Dell 15 inch laptop with charger inside a black backpack, has final year project files on it.',
      'Lecture Hall 3',
      1,
      'Sticker of a cat on the lid',
    ),
    await L(
      students[3],
      'Casio scientific calculator',
      'STATIONERY',
      ['Black'],
      'Casio',
      'Casio fx-991ES scientific calculator, black with a few stickers on the back cover.',
      'CS Department',
      5,
      'Initials UA written inside the cover',
    ),
    await L(
      students[4],
      'University ID card',
      'ID_CARD',
      ['White', 'Blue'],
      null,
      'University student ID card with photo, white and blue, needed for the exams next week.',
      'Admin Block',
      4,
      'Photo shows glasses, third year student',
    ),
  ];

  // ---- found items: one per category (all 12), plus 2 with expired deadlines for the transfer job ----
  const F = (
    u: any,
    name: string,
    category: string,
    colors: string[],
    brand: string | null,
    pub: string,
    priv: string,
    place: string,
    daysAgo: number,
    deadlineIn: number,
    extra = {},
  ) =>
    db.foundItem.create({
      data: {
        user_id: u.id,
        name,
        category,
        colors,
        brand,
        public_description: pub,
        private_details: encrypt(priv),
        location_id: loc[place].id,
        found_at: ago(daysAgo),
        photo_keys: [],
        custody_deadline: ahead(deadlineIn),
        ...extra,
      },
      include: { location: true },
    });
  const found = [
    await F(
      finders[0],
      'Black wallet',
      'WALLET',
      ['Black'],
      null,
      'Black leather wallet found on a study table near the library entrance.',
      'Contains a blue Meezan bank card and a gym membership card',
      'Main Library',
      2,
      5,
    ),
    await F(
      finders[0],
      'Blue Samsung phone',
      'MOBILE_PHONE',
      ['Blue'],
      'Samsung',
      'Blue Samsung smartphone with a navy case found on a cafeteria table.',
      'Lock screen is a mountain photo; case has a small tear at the corner',
      'Cafeteria',
      1,
      6,
    ),
    await F(
      finders[1],
      'Dell laptop bag',
      'LAPTOP',
      ['Black'],
      'Dell',
      'Black Dell laptop with a charger found in a backpack in lecture hall 3.',
      'A cat sticker on the lid and a project folder on the desktop',
      'Lecture Hall 3',
      1,
      6,
    ),
    await F(
      finders[1],
      'Textbooks bundle',
      'BOOKS',
      ['White', 'Green'],
      null,
      'Three textbooks tied together with a rubber band, found in the science block corridor.',
      'Name written on the first page, physics and chemistry, with notes',
      'Science Block',
      6,
      1,
    ),
    await F(
      finders[2],
      'Passport-size document folder',
      'DOCUMENTS',
      ['Brown'],
      null,
      'Brown plastic document folder with several papers inside, found at the main gate.',
      'Contains a fee challan and a admission letter',
      'Main Gate',
      3,
      4,
    ),
    await F(
      finders[2],
      'Student ID card',
      'ID_CARD',
      ['White', 'Blue'],
      null,
      'University student ID card found near the admin block.',
      'Photo with glasses, third year computer science',
      'Admin Block',
      3,
      4,
    ),
    await F(
      finders[0],
      'Toyota car keys',
      'KEYS',
      ['Black', 'Silver'],
      'Toyota',
      'Toyota key fob with two keys on a ring, found at the sports ground.',
      'Keyring has a red dealership tag attached',
      'Sports Ground',
      3,
      4,
    ),
    await F(
      finders[1],
      'Folded cash',
      'MONEY',
      ['Brown'],
      null,
      'Some folded banknotes found near the mosque entrance, handed over for safekeeping.',
      'Three 1000 rupee notes and two 500 rupee notes, no card',
      'Mosque',
      2,
      5,
      { in_possession: false, handover_preference: 'ADMIN_OFFICE' },
    ),
    await F(
      finders[2],
      'Casio calculator',
      'STATIONERY',
      ['Black', 'Silver'],
      'Casio',
      'Black Casio scientific calculator found on a desk in the CS department.',
      'Initials UA written inside the battery cover',
      'CS Department',
      4,
      3,
    ),
    await F(
      finders[0],
      'Blue backpack',
      'BAGS',
      ['Blue'],
      null,
      'Blue fabric backpack with notebooks and pens inside, found in the cafeteria.',
      'Small teddy bear keychain on the zip and a prayer timetable in the front pocket',
      'Cafeteria',
      2,
      5,
    ),
    await F(
      finders[1],
      'Prescription glasses',
      'ACCESSORIES',
      ['Black'],
      null,
      'Black framed glasses in a soft blue case found in the main building hallway.',
      'Case lining has a Peshawar optician stamp',
      'Main Library',
      5,
      2,
    ),
    await F(
      finders[2],
      'Steel water bottle',
      'OTHER',
      ['Silver'],
      null,
      'Silver steel water bottle with a dent near the bottom.',
      'Sticker of a football club under the handle',
      'Sports Ground',
      2,
      5,
    ),
  ];
  const expired = [
    await F(
      finders[0],
      'Old umbrella',
      'OTHER',
      ['Black'],
      null,
      'Black folding umbrella with a bent rib, found at the cafeteria.',
      'Handle has initials MK',
      'Cafeteria',
      10,
      -2,
    ),
    await F(
      finders[1],
      'Grey scarf',
      'ACCESSORIES',
      ['Grey'],
      null,
      'Grey wool scarf found in the library reading room.',
      'Tag with the name Hira sewn inside',
      'Main Library',
      12,
      -4,
    ),
  ];

  // ---- 5 ownership claims in 5 different statuses ----
  const qa = (item: any, answers: string[]) => {
    const qs = generateQuestions({
      category: item.category,
      privateDetails: '',
    });
    return {
      submitted_at: now.toISOString(),
      qa: qs.map((q: string, i: number) => ({
        question: q,
        answer: encrypt(answers[i] ?? 'Not sure'),
      })),
    };
  };
  const claim = async (item: any, claimant: any, status: string, extra = {}) => {
    const submitted = status !== 'PENDING';
    const c = await db.ownershipClaim.create({
      data: {
        found_item_id: item.id,
        claimant_id: claimant.id,
        status,
        ...(submitted && {
          verification_answers: qa(item, ['two bank cards and a gym card', 'a scratch on the back', 'a keychain']),
          answers_submitted_at: ago(1),
        }),
        ...extra,
      },
    });
    if (['UNDER_REVIEW', 'APPROVED', 'DISPUTED'].includes(status))
      await db.foundItem.update({
        where: { id: item.id },
        data: { status: 'PENDING_CLAIM' },
      });
    return c;
  };
  // Claims sit on items that no seeded lost report is waiting for, so the five matching items stay ACTIVE
  // (the matching engine only considers ACTIVE found items) and the student dashboard shows recommendations.
  const claims = [
    await claim(found[3], students[0], 'PENDING'),
    await claim(found[9], students[0], 'UNDER_REVIEW'),
    await claim(found[10], students[1], 'APPROVED', {
      handover_code: 'HX-SEED22',
      handover_location: 'Main Library',
      reviewed_by: admin.id,
      reviewed_at: ago(0, 6),
    }),
    await claim(found[4], students[4], 'REJECTED', {
      admin_notes: 'Answers did not match',
      reviewed_by: admin.id,
      reviewed_at: ago(1),
    }),
    await claim(found[6], students[3], 'DISPUTED', {
      admin_notes: 'Two people claim these keys',
      reviewed_by: admin.id,
      reviewed_at: ago(0, 3),
    }),
  ];

  await db.auditLog.createMany({
    data: [
      {
        actor_id: admin.id,
        action: 'CLAIM_APPROVED',
        entity_type: 'OwnershipClaim',
        entity_id: claims[2].id,
        claim_id: claims[2].id,
      },
      {
        actor_id: admin.id,
        action: 'CLAIM_REJECTED',
        entity_type: 'OwnershipClaim',
        entity_id: claims[3].id,
        claim_id: claims[3].id,
      },
      {
        actor_id: finders[0].id,
        action: 'FOUND_ITEM_CREATED',
        entity_type: 'FoundItem',
        entity_id: found[0].id,
      },
      {
        actor_id: students[0].id,
        action: 'LOST_ITEM_CREATED',
        entity_type: 'LostItem',
        entity_id: lost[0].id,
      },
    ],
  });

  // ---- pre-generated embeddings (placeholder feature-hash vectors; see src/utils/placeholderEmbedding.js) ----
  if (embeddings) {
    for (const l of lost)
      await db.$executeRaw`UPDATE "LostItem" SET embedding = ${`[${placeholderEmbedding(`${l.name}. ${l.brand ?? ''}. ${l.description}`).join(',')}]`}::vector WHERE id = ${l.id}`;
    for (const f of [...found, ...expired])
      await db.$executeRaw`UPDATE "FoundItem" SET embedding = ${`[${placeholderEmbedding(`${f.name}. ${f.brand ?? ''}. ${f.public_description}`).join(',')}]`}::vector WHERE id = ${f.id}`;
  }
  if (recompute) {
    const { recalcForLost } = await import('../src/services/matching.service.js');
    for (const l of lost) await recalcForLost(l.id);
  }

  return {
    users: 1 + students.length + finders.length,
    lost: lost.length,
    found: found.length,
    expired: expired.length,
    claims: claims.length,
    categories: new Set(found.map((f: any) => f.category)).size,
    allCategories: CATEGORIES.length,
  };
}

// ---- CLI entry ----
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop() as string);
if (isMain) {
  (async () => {
    await import('dotenv/config');
    const { db } = await import('../src/lib/db.js');
    console.log('Seeding...');
    const out = await seed(db);
    console.log('Seed complete:', out);
    console.log('Sign in with the seeded accounts through Google: the placeholder id is linked on first sign-in (email must match).');
    await db.$disconnect();
  })().catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  });
}
