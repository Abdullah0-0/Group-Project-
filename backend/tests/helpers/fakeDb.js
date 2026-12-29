// In-memory stand-in for the subset of the Prisma client the app uses. It exists because Prisma's engine can't be
// downloaded in every environment; it lets the REAL controllers/services run end to end. It is NOT a substitute for
// running against PostgreSQL (see tests/db/ for that).
import { randomUUID } from 'node:crypto';

const REL = {
  lostItem: {
    location: ['campusLocation', 'location_id'],
    user: ['user', 'user_id'],
    recommendations: ['recommendation', 'lost_item_id', 'many'],
  },
  foundItem: {
    location: ['campusLocation', 'location_id'],
    user: ['user', 'user_id'],
    claims: ['ownershipClaim', 'found_item_id', 'many'],
    custody_record: ['administrationCustody', 'found_item_id', 'one'],
  },
  ownershipClaim: {
    found_item: ['foundItem', 'found_item_id'],
    claimant: ['user', 'claimant_id'],
    messages: ['message', 'claim_id', 'many'],
  },
  recommendation: {
    found_item: ['foundItem', 'found_item_id'],
    lost_item: ['lostItem', 'lost_item_id'],
  },
  administrationCustody: { found_item: ['foundItem', 'found_item_id'] },
  auditLog: { actor: ['user', 'actor_id'] },
  notification: { user: ['user', 'user_id'] },
  message: { claim: ['ownershipClaim', 'claim_id'] },
};
const UNIQUE = {
  user: [['email'], ['google_id'], ['auth_user_id']],
  ownershipClaim: [['found_item_id', 'claimant_id']],
  administrationCustody: [['found_item_id']],
  recommendation: [['lost_item_id', 'found_item_id']],
  foundItem: [['reference_code']],
  campusLocation: [['name']],
};
const DEFAULTS = {
  user: () => ({
    roles: ['STUDENT_STAFF'],
    is_super_admin: false,
    is_active: true,
    avatar_url: null,
  }),
  lostItem: () => ({
    status: 'ACTIVE',
    brand: null,
    photo_key: null,
    private_details: null,
    recovery_method: null,
  }),
  foundItem: () => ({
    status: 'ACTIVE',
    brand: null,
    extension_status: 'NONE',
    in_possession: true,
    handover_preference: null,
    is_flagged: false,
    flagged_reason: null,
    deadline_warning_sent_at: null,
    photo_keys: [],
    reference_code: 'c' + randomUUID().replace(/-/g, '').slice(0, 24),
    private_details: null,
  }),
  ownershipClaim: () => ({
    status: 'PENDING',
    verification_answers: {},
    evidence_keys: [],
    answers_submitted_at: null,
    admin_notes: null,
    reviewed_by: null,
    reviewed_at: null,
    handover_code: null,
    handover_location: null,
    claimant_confirmed_at: null,
    finder_confirmed_at: null,
    handover_confirmed_at: null,
    handover_alert_sent_at: null,
    message_blocked_user: null,
  }),
  notification: () => ({ is_read: false, read_at: null, link: null }),
  message: () => ({ is_flagged: false, flagged_reason: null }),
  administrationCustody: () => ({
    status: 'HELD',
    received_by: null,
    custody_location: null,
    custody_notes: null,
    transferred_at: new Date(),
  }),
  campusLocation: () => ({ building: null, floor: null }),
  auditLog: () => ({
    old_value: null,
    new_value: null,
    ip_address: null,
    user_agent: null,
    claim_id: null,
    actor_id: null,
  }),
  recommendation: () => ({}),
};
const OPS = new Set(['equals', 'in', 'notIn', 'not', 'gt', 'gte', 'lt', 'lte', 'contains', 'mode', 'has', 'startsWith']);
const isPlain = (v) => v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v);
const cmp = (a, b) => (a instanceof Date || b instanceof Date ? new Date(a) - new Date(b) : a < b ? -1 : a > b ? 1 : 0);

export function createFakeDb({ raw } = {}) {
  const t = {};
  const reset = () => {
    Object.keys(REL)
      .concat(['user', 'campusLocation'])
      .forEach((m) => (t[m] = []));
  };
  reset();

  const related = (model, name, row) => {
    const [m, fk, kind] = REL[model][name];
    if (kind === 'many') return t[m].filter((r) => r[fk] === row.id);
    if (kind === 'one') return t[m].find((r) => r[fk] === row.id) ?? null;
    return t[m].find((r) => r.id === row[fk]) ?? null;
  };
  const scalarMatch = (v, cond) => {
    if (!isPlain(cond)) return v === cond || (v instanceof Date && cond instanceof Date && +v === +cond);
    return Object.entries(cond).every(([op, x]) => {
      if (x === undefined) return true;
      switch (op) {
        case 'equals':
          return isPlain(x) ? JSON.stringify(v) === JSON.stringify(x) : v === x;
        case 'in':
          return x.includes(v);
        case 'notIn':
          return !x.includes(v);
        case 'not':
          return isPlain(x) ? !scalarMatch(v, x) : v !== x;
        case 'gt':
          return v !== null && v !== undefined && cmp(v, x) > 0;
        case 'gte':
          return v !== null && v !== undefined && cmp(v, x) >= 0;
        case 'lt':
          return v !== null && v !== undefined && cmp(v, x) < 0;
        case 'lte':
          return v !== null && v !== undefined && cmp(v, x) <= 0;
        case 'contains':
          return typeof v === 'string' && v.toLowerCase().includes(String(x).toLowerCase());
        case 'startsWith':
          return typeof v === 'string' && v.startsWith(x);
        case 'has':
          return Array.isArray(v) && v.includes(x);
        case 'mode':
          return true;
        default:
          throw new Error(`fakeDb: unsupported operator ${op}`);
      }
    });
  };
  const match = (model, row, where = {}) =>
    Object.entries(where).every(([k, cond]) => {
      if (cond === undefined) return true;
      if (k === 'AND') return [].concat(cond).every((w) => match(model, row, w));
      if (k === 'OR') return cond.some((w) => match(model, row, w));
      if (k === 'NOT') return ![].concat(cond).some((w) => match(model, row, w));
      if (REL[model]?.[k]) {
        const rel = related(model, k, row);
        const [m] = REL[model][k];
        if (Array.isArray(rel)) return rel.some((r) => match(m, r, cond));
        return rel ? match(m, rel, cond) : false;
      }
      return scalarMatch(row[k], cond);
    });
  const flatten = (model, where = {}) => {
    // compound unique keys: { found_item_id_claimant_id: { a, b } }
    const out = {};
    for (const [k, v] of Object.entries(where)) {
      if (isPlain(v) && !REL[model]?.[k] && !['AND', 'OR', 'NOT'].includes(k) && Object.keys(v).every((x) => !OPS.has(x)))
        Object.assign(out, v);
      else out[k] = v;
    }
    return out;
  };
  const shape = (model, row, args = {}) => {
    const spec = args.select ?? args.include;
    const out = args.select ? {} : { ...row };
    if (args.select) for (const [k, v] of Object.entries(args.select)) if (v === true && !REL[model]?.[k]) out[k] = row[k];
    for (const [k, v] of Object.entries(spec ?? {})) {
      if (!REL[model]?.[k] || !v) continue;
      const [m] = REL[model][k];
      let rel = related(model, k, row);
      const sub = isPlain(v) ? v : {};
      if (Array.isArray(rel)) {
        if (sub.where) rel = rel.filter((r) => match(m, r, sub.where));
        out[k] = rel.map((r) => shape(m, r, sub));
      } else out[k] = rel ? shape(m, rel, sub) : null;
    }
    return structuredClone(out);
  };
  const sort = (rows, orderBy) => {
    const list = [].concat(orderBy ?? []);
    return [...rows].sort((a, b) => {
      for (const o of list) {
        const [[f, d]] = Object.entries(o);
        const c = cmp(a[f], b[f]);
        if (c) return d === 'desc' ? -c : c;
      }
      return 0;
    });
  };
  const uniqueCheck = (model, row, ignoreId) => {
    for (const cols of UNIQUE[model] ?? [])
      if (
        cols.every((c) => row[c] !== null && row[c] !== undefined) &&
        t[model].some((r) => r.id !== ignoreId && cols.every((c) => r[c] === row[c]))
      )
        throw Object.assign(new Error(`Unique constraint failed on ${cols}`), {
          code: 'P2002',
        });
  };
  const applyData = (row, data) => {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (isPlain(v) && 'push' in v) row[k] = [...(row[k] ?? []), ...[].concat(v.push)];
      else row[k] = v;
    }
    row.updated_at = new Date();
  };

  const model = (name) => ({
    async findUnique(a) {
      const w = flatten(name, a.where);
      const r = t[name].find((x) => match(name, x, w));
      return r ? shape(name, r, a) : null;
    },
    async findFirst(a = {}) {
      const r = sort(
        t[name].filter((x) => match(name, x, a.where)),
        a.orderBy,
      )[0];
      return r ? shape(name, r, a) : null;
    },
    async findMany(a = {}) {
      let rows = sort(
        t[name].filter((x) => match(name, x, a.where)),
        a.orderBy,
      );
      if (a.distinct) {
        const seen = new Set();
        rows = rows.filter((r) => {
          const k = a.distinct.map((d) => r[d]).join('|');
          return seen.has(k) ? false : seen.add(k);
        });
      }
      if (a.cursor) {
        const i = rows.findIndex((r) => r.id === a.cursor.id);
        rows = i < 0 ? [] : rows.slice(i);
      }
      if (a.skip) rows = rows.slice(a.skip);
      if (a.take !== undefined) rows = rows.slice(0, a.take);
      return rows.map((r) => shape(name, r, a));
    },
    async count(a = {}) {
      return t[name].filter((x) => match(name, x, a.where)).length;
    },
    async create(a) {
      const row = {
        id: randomUUID(),
        created_at: new Date(),
        updated_at: new Date(),
        ...DEFAULTS[name]?.(),
        ...a.data,
      };
      for (const k of Object.keys(row)) if (row[k] === undefined) delete row[k];
      uniqueCheck(name, row);
      t[name].push(row);
      return shape(name, row, a);
    },
    async createMany(a) {
      let count = 0;
      for (const d of a.data) {
        try {
          await this.create({ data: d });
          count++;
        } catch (e) {
          if (!(a.skipDuplicates && e.code === 'P2002')) throw e;
        }
      }
      return { count };
    },
    async update(a) {
      const row = t[name].find((x) => match(name, x, flatten(name, a.where)));
      if (!row) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      const next = { ...row };
      applyData(next, a.data);
      uniqueCheck(name, next, row.id);
      Object.assign(row, next);
      return shape(name, row, a);
    },
    async updateMany(a) {
      const rows = t[name].filter((x) => match(name, x, a.where));
      rows.forEach((r) => applyData(r, a.data));
      return { count: rows.length };
    },
    async upsert(a) {
      const ex = await this.findUnique({ where: a.where });
      return ex
        ? this.update({
            where: { id: ex.id },
            data: a.update,
            include: a.include,
          })
        : this.create({ data: a.create, include: a.include });
    },
    async deleteMany(a = {}) {
      const keep = t[name].filter((x) => !match(name, x, a.where));
      const count = t[name].length - keep.length;
      t[name] = keep;
      return { count };
    },
  });

  const db = {
    _t: t,
    reset,
    async $transaction(arg) {
      return typeof arg === 'function' ? arg(db) : Promise.all(arg);
    },
    async $queryRaw(...args) {
      if (!raw) throw new Error('fakeDb: raw SQL not available (set TEST_PG_URL for the SQL tests)');
      return raw.query(...args);
    },
    async $executeRaw(...args) {
      if (!raw) throw new Error('fakeDb: raw SQL not available');
      return raw.execute(...args);
    },
  };
  for (const m of [...Object.keys(REL), 'user', 'campusLocation']) db[m] = model(m);
  return db;
}
