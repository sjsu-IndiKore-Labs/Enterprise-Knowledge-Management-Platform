// Admin endpoints of the mock core-api (contracts/openapi/core-api.yaml, tag "Admin Analytics").
// Data is generated once from a fixed seed so charts look the same on every start.
// Everything here is ADMIN only: other roles get the 403 body from the contract.

import crypto from 'node:crypto';

const DAY_MS = 24 * 3600 * 1000;
const HISTORY_DAYS = 90;

// Share of all questions asked per department (GENERAL is the "all staff" corner of the company).
const DEPT_WEIGHT = { HR: 28, ENGINEERING: 24, GENERAL: 20, FINANCE: 12, LEGAL: 8, MARKETING: 8 };

const QUESTIONS = [
  ['how many unused pto days can i carry over into next year', 0.93],
  ['what is the minimum password length', 0.97],
  ['how many days per week can i work remotely', 0.95],
  ['what is the expense reimbursement limit for meals when traveling', 0.9],
  ['who approves purchases above 10000 dollars', 0.88],
  ['what is the on-call escalation process for a sev1 incident', 0.86],
  ['how do i request parental leave', 0.78],
  ['what is the data retention period for customer records', 0.84],
  ['can i use my personal laptop for work', 0.62],
  ['what is the dress code for client meetings', 0.35],
  ['how do i book a conference room in the berlin office', 0.12],
  ['what is the policy on side projects and moonlighting', 0.48],
];

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const startOfUtcDay = (ms) => ms - (ms % DAY_MS);
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

/** One row per day and department: { date, department, queries, unanswered }. Today is partial. */
function buildDaily(now) {
  const rand = mulberry32(20261202);
  const today = startOfUtcDay(now);
  const rows = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    const day = today - i * DAY_MS;
    const weekday = new Date(day).getUTCDay(); // 0 = Sunday
    const weekend = weekday === 0 || weekday === 6;
    // Usage grows a little over the period, like a tool that just launched.
    const growth = 0.6 + 0.4 * ((HISTORY_DAYS - i) / HISTORY_DAYS);
    for (const [department, weight] of Object.entries(DEPT_WEIGHT)) {
      const base = weight * 0.9 * growth * (weekend ? 0.2 : 1);
      const queries = Math.max(0, Math.round(base * (0.7 + rand() * 0.6)));
      const unansweredShare = department === 'LEGAL' || department === 'MARKETING' ? 0.2 : 0.1;
      const unanswered = Math.min(queries, Math.round(queries * unansweredShare * (0.5 + rand())));
      rows.push({ date: dayKey(day), department, queries, unanswered });
    }
  }
  return rows;
}

let daily = buildDaily(Date.now());
const KNOWN_DEPTS = Object.keys(DEPT_WEIGHT);

// ---------- users ----------
const ROLES = ['ADMIN', 'MANAGER', 'EMPLOYEE'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUser = (u) => ({ id: u.id, email: u.email, fullName: u.fullName, role: u.role, department: u.department, active: u.active, createdAt: u.createdAt });

// ---------- audit log ----------
const AUDIT_ACTIONS = [
  'LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'DOCUMENT_UPLOADED', 'DOCUMENT_VERSION_UPLOADED', 'DOCUMENT_UPDATED',
  'DOCUMENT_DELETED', 'DOCUMENT_VIEWED', 'DOCUMENT_INDEXED', 'DOCUMENT_FAILED', 'QUERY_ASKED', 'SEARCH_PERFORMED',
  'ACCESS_DENIED', 'USER_CREATED', 'USER_UPDATED', 'KNOWLEDGE_GAP_UPDATED', 'FEEDBACK_SUBMITTED',
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// How often each action shows up in the generated history.
const AUDIT_WEIGHTS = [
  ['QUERY_ASKED', 36], ['SEARCH_PERFORMED', 20], ['DOCUMENT_VIEWED', 15], ['LOGIN_SUCCEEDED', 12], ['FEEDBACK_SUBMITTED', 6],
  ['DOCUMENT_UPLOADED', 3], ['DOCUMENT_INDEXED', 3], ['LOGIN_FAILED', 2], ['ACCESS_DENIED', 2], ['DOCUMENT_UPDATED', 1],
];
const SAMPLE_QUERIES = QUESTIONS.map(([text]) => text);

let audit = null; // built on first use, newest last; ids grow with time like a database sequence
let auditSeq = 0;
let pendingAudit = []; // events that happen before the history is built (for example the first logins)

const actorFields = (u) => ({
  actorUserId: u ? u.id : null,
  actorEmail: u ? u.email : null,
  actorRole: u ? u.role : undefined,
  actorDepartment: u ? u.department : undefined,
});

function metadataFor(action, rand, ctx, u) {
  const docs = ctx.publicDocs();
  const doc = docs[Math.floor(rand() * Math.max(1, docs.length))];
  switch (action) {
    case 'QUERY_ASKED': {
      const answered = rand() > 0.12;
      return { resourceType: 'QUERY', resourceId: null, metadata: { query: SAMPLE_QUERIES[Math.floor(rand() * SAMPLE_QUERIES.length)], answered, confidence: Number((answered ? 0.55 + rand() * 0.4 : 0.05 + rand() * 0.2).toFixed(2)), latencyMs: 900 + Math.floor(rand() * 2600) } };
    }
    case 'SEARCH_PERFORMED':
      return { resourceType: 'SEARCH', resourceId: null, metadata: { query: SAMPLE_QUERIES[Math.floor(rand() * SAMPLE_QUERIES.length)], mode: 'HYBRID', results: Math.floor(rand() * 10) } };
    case 'DOCUMENT_VIEWED':
    case 'DOCUMENT_UPDATED':
    case 'DOCUMENT_INDEXED':
    case 'DOCUMENT_UPLOADED':
      return { resourceType: 'DOCUMENT', resourceId: doc?.id ?? null, metadata: { title: doc?.title ?? 'Unknown', ...(action === 'DOCUMENT_INDEXED' ? { chunkCount: 3 + Math.floor(rand() * 40) } : {}) } };
    case 'FEEDBACK_SUBMITTED':
      return { resourceType: 'MESSAGE', resourceId: null, metadata: { rating: rand() > 0.2 ? 'UP' : 'DOWN' } };
    case 'ACCESS_DENIED':
      return { resourceType: rand() > 0.5 ? 'ANALYTICS_READ' : 'DOCUMENT', resourceId: null, metadata: { requiredRole: 'ADMIN', actualRole: u?.role ?? 'EMPLOYEE' } };
    case 'LOGIN_FAILED':
      return { resourceType: 'USER', resourceId: null, metadata: { email: u?.email ?? 'unknown@example.com', reason: 'INVALID_CREDENTIALS' } };
    default:
      return { resourceType: 'USER', resourceId: u?.id ?? null, metadata: { email: u?.email } };
  }
}

function buildAudit(now, ctx) {
  const rand = mulberry32(777);
  const users = ctx.users.filter((u) => u.active);
  const pool = AUDIT_WEIGHTS.flatMap(([a, w]) => Array(w).fill(a));
  const rows = [];
  for (let i = HISTORY_DAYS * 6; i > 0; i--) {
    // Spread over the last 90 days, getting denser towards today like a tool that just launched; quiet weekends.
    const at = now - Math.floor(rand() * HISTORY_DAYS * DAY_MS * (i / (HISTORY_DAYS * 6)));
    const weekday = new Date(at).getUTCDay();
    if ((weekday === 0 || weekday === 6) && rand() > 0.25) continue;
    const action = pool[Math.floor(rand() * pool.length)];
    const u = users[Math.floor(rand() * users.length)];
    const failedLogin = action === 'LOGIN_FAILED';
    rows.push({ at, action, u, failedLogin, ...metadataFor(action, rand, ctx, u) });
  }
  rows.sort((a, b) => a.at - b.at);
  const history = rows.map((r) => ({
    id: ++auditSeq,
    occurredAt: new Date(r.at).toISOString(),
    action: r.action,
    ...actorFields(r.failedLogin ? null : r.u),
    resourceType: r.resourceType,
    resourceId: r.resourceId,
    metadata: r.metadata,
    ipAddress: r.failedLogin ? '203.0.113.' + (10 + Math.floor(rand() * 200)) : null,
  }));
  const early = pendingAudit.map((e) => ({ ...e, id: ++auditSeq }));
  pendingAudit = [];
  return [...history, ...early];
}

/** Appends an event as it happens (login, access denied, gap change...), so the log is not only history. */
export function recordAudit(user, action, resourceType, resourceId, metadata) {
  const event = {
    occurredAt: new Date().toISOString(),
    action,
    ...actorFields(user),
    resourceType,
    resourceId,
    metadata: metadata ?? {},
    ipAddress: null,
  };
  if (audit) audit.push({ id: ++auditSeq, ...event });
  else pendingAudit.push(event); // the history is built on the first read; these follow it
}

// ---------- knowledge gaps ----------
const GAP_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED'];
const HOUR_MS = 3600 * 1000;

// [question as asked, department, times asked, hours since last asked, days since first asked, status, notes]
const GAP_SEED = [
  ['Does the company cover pet insurance?', 'HR', 23, 2, 19, 'OPEN', null],
  ['How do I book a conference room in the Berlin office?', 'GENERAL', 17, 5, 26, 'OPEN', null],
  ['What is the dress code for client meetings?', 'GENERAL', 14, 20, 30, 'IN_PROGRESS', 'Facilities will send the updated dress code PDF.'],
  ['Can I expense a standing desk?', 'FINANCE', 12, 31, 12, 'OPEN', null],
  ['What is the policy on side projects and moonlighting?', 'LEGAL', 11, 48, 40, 'OPEN', 'Legal is reviewing the draft policy.'],
  ['Which VPN client should I install on a Linux laptop?', 'ENGINEERING', 9, 7, 8, 'OPEN', null],
  ['How are stock options taxed when I leave the company?', 'FINANCE', 8, 75, 33, 'IN_PROGRESS', null],
  ['What is the process for a sabbatical?', 'HR', 7, 100, 45, 'OPEN', null],
  ['Who approves influencer marketing contracts?', 'MARKETING', 6, 130, 21, 'OPEN', null],
  ['Is there a bike-to-work subsidy?', 'HR', 5, 200, 52, 'RESOLVED', 'Added to the Benefits Guide v3 (page 9).'],
  ['What is the retention period for Slack messages?', 'LEGAL', 5, 260, 38, 'RESOLVED', 'Covered in the Data Retention Policy, section 4.'],
  ['What is our brand colour hex code?', 'MARKETING', 4, 300, 60, 'DISMISSED', 'Out of scope: lives in the design system, not in documents.'],
  ['Where can I find last year’s offsite photos?', 'GENERAL', 3, 410, 70, 'DISMISSED', 'Not a document question.'],
  ['How do I rotate production database credentials?', 'ENGINEERING', 3, 12, 6, 'OPEN', null],
  ['Does the on-call stipend apply on public holidays?', 'ENGINEERING', 2, 160, 14, 'OPEN', null],
];

const gapId = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function buildGaps(now) {
  return GAP_SEED.map(([sampleQuery, department, occurrences, lastHoursAgo, firstDaysAgo, status, notes], i) => ({
    id: gapId(i + 1),
    sampleQuery,
    normalizedQuery: sampleQuery.toLowerCase().replace(/[?.!]+$/, '').trim(),
    department,
    occurrences,
    status,
    notes,
    firstSeenAt: new Date(now - firstDaysAgo * DAY_MS).toISOString(),
    lastSeenAt: new Date(now - lastHoursAgo * HOUR_MS).toISOString(),
  }));
}
let gaps = buildGaps(Date.now());

function parseWindow(q) {
  const now = Date.now();
  // Default end = now. "To" is exclusive, so an event recorded in this very millisecond would drop out of the
  // list it was just added to; a second of slack keeps "do something, then look at the log" reliable.
  const to = q.get('to') ? Date.parse(q.get('to')) : now + 1000;
  const from = q.get('from') ? Date.parse(q.get('from')) : to - 30 * DAY_MS;
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return { from, to };
}

// A day counts when it starts inside [from, to). The window is in UTC days, like the real backend buckets.
const inWindow = (row, { from, to }) => {
  const dayStart = Date.parse(`${row.date}T00:00:00Z`);
  return dayStart + DAY_MS > from && dayStart < to;
};

const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

/** @returns {boolean} true when the request was handled */
export async function handleAdmin(ctx) {
  const { req, res, p, q, user, send, fail, readJson, publicDocs } = ctx;
  if (!audit && ctx.users) audit = buildAudit(Date.now(), ctx);
  if (!p.startsWith('/api/v1/admin/')) return false;
  if (user.role !== 'ADMIN') {
    recordAudit(user, 'ACCESS_DENIED', 'ANALYTICS_READ', null, { requiredRole: 'ADMIN', actualRole: user.role });
    fail(res, 403, 'FORBIDDEN', 'You do not have permission to do that.');
    return true;
  }

  if (req.method === 'GET' && p.startsWith('/api/v1/admin/analytics/')) {
    const win = parseWindow(q);
    if (!win) {
      fail(res, 400, 'VALIDATION_ERROR', 'from and to must be ISO date-times.');
      return true;
    }
    const rows = daily.filter((r) => inWindow(r, win));
    const limit = Math.min(100, Math.max(1, Number(q.get('limit') || 10)));

    if (p === '/api/v1/admin/analytics/summary') {
      const total = sum(rows, 'queries');
      const unanswered = sum(rows, 'unanswered');
      const queriesByDepartment = {};
      for (const r of rows) queriesByDepartment[r.department] = (queriesByDepartment[r.department] || 0) + r.queries;
      const docs = publicDocs();
      send(res, 200, {
        totalQueries: total,
        answeredRate: total ? Number(((total - unanswered) / total).toFixed(3)) : 0,
        avgLatencyMs: total ? 1840 : 0,
        p95LatencyMs: total ? 4120 : 0,
        activeUsers: total ? Math.min(11, Math.max(1, Math.round(total / 40))) : 0,
        totalDocuments: docs.length,
        indexedDocuments: docs.filter((d) => d.status === 'INDEXED').length,
        failedDocuments: docs.filter((d) => d.status === 'FAILED').length,
        openKnowledgeGaps: gaps.filter((g) => g.status === 'OPEN').length,
        positiveFeedbackRate: total ? 0.82 : null,
        queriesByDepartment,
      });
      return true;
    }

    if (p === '/api/v1/admin/analytics/queries-over-time') {
      const dept = q.get('department');
      if (dept && !KNOWN_DEPTS.includes(dept)) {
        fail(res, 400, 'VALIDATION_ERROR', 'Unknown department.', { department: 'invalid' });
        return true;
      }
      const byDay = new Map();
      for (const r of rows) {
        if (dept && r.department !== dept) continue;
        const cur = byDay.get(r.date) || { date: r.date, queries: 0, unanswered: 0 };
        cur.queries += r.queries;
        cur.unanswered += r.unanswered;
        byDay.set(r.date, cur);
      }
      send(res, 200, [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1)));
      return true;
    }

    if (p === '/api/v1/admin/analytics/top-queries') {
      const total = sum(rows, 'queries');
      const weights = QUESTIONS.map((_, i) => 1 / (i + 1.4));
      const norm = weights.reduce((a, b) => a + b, 0);
      const list = QUESTIONS.map(([query, answeredRate], i) => ({
        query,
        count: Math.round((total * 0.6 * weights[i]) / norm),
        answeredRate,
      }))
        .filter((x) => x.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, limit);
      send(res, 200, list);
      return true;
    }

    if (p === '/api/v1/admin/analytics/top-documents') {
      const total = sum(rows, 'queries');
      const docs = publicDocs().filter((d) => d.status === 'INDEXED' || d.status === 'PROCESSING');
      const weights = docs.map((_, i) => 1 / (i + 1.2));
      const norm = weights.reduce((a, b) => a + b, 0) || 1;
      const list = docs
        .map((d, i) => ({ documentId: d.id, title: d.title, department: d.department, citationCount: Math.round((total * 0.45 * weights[i]) / norm) }))
        .filter((x) => x.citationCount > 0)
        .sort((a, b) => b.citationCount - a.citationCount)
        .slice(0, limit);
      send(res, 200, list);
      return true;
    }
  }

  if (p === '/api/v1/admin/users' && req.method === 'GET') {
    const page = Math.max(0, Number(q.get('page') || 0));
    const size = Math.min(100, Math.max(1, Number(q.get('size') || 20)));
    const list = ctx.users.map(publicUser);
    send(res, 200, { page, size, totalItems: list.length, totalPages: Math.ceil(list.length / size), items: list.slice(page * size, page * size + size) });
    return true;
  }

  if (p === '/api/v1/admin/users' && req.method === 'POST') {
    const body = await readJson(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Expected a JSON object.');
      return true;
    }
    const bad = {};
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!EMAIL_RE.test(email)) bad.email = 'Invalid email format';
    if (typeof body.fullName !== 'string' || !body.fullName.trim()) bad.fullName = 'Full name is required';
    if (typeof body.password !== 'string' || body.password.length < 10) bad.password = 'Password must be at least 10 characters';
    if (!ROLES.includes(body.role)) bad.role = 'Invalid role';
    if (!KNOWN_DEPTS.includes(body.department)) bad.department = 'Invalid department';
    if (Object.keys(bad).length) {
      fail(res, 400, 'VALIDATION_ERROR', 'Request validation failed', bad);
      return true;
    }
    if (ctx.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      fail(res, 409, 'CONFLICT', `A user with email '${email}' already exists`);
      return true;
    }
    const created = { id: crypto.randomUUID(), email, fullName: body.fullName.trim(), role: body.role, department: body.department, active: true, createdAt: new Date().toISOString() };
    ctx.users.push(created);
    ctx.passwords.set(created.id, body.password); // never returned, never written to the audit log
    recordAudit(user, 'USER_CREATED', 'USER', created.id, { email, role: created.role, department: created.department });
    send(res, 201, publicUser(created));
    return true;
  }

  const userMatch = /^\/api\/v1\/admin\/users\/([^/]+)$/.exec(p);
  if (userMatch && req.method === 'PATCH') {
    const body = await readJson(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Expected a JSON object.');
      return true;
    }
    const target = ctx.users.find((u) => u.id === userMatch[1]);
    if (!target) {
      fail(res, 404, 'USER_NOT_FOUND', `User not found with ID: ${userMatch[1]}`);
      return true;
    }
    const bad = {};
    if ('fullName' in body && (typeof body.fullName !== 'string' || !body.fullName.trim())) bad.fullName = 'Full name is required';
    if ('role' in body && !ROLES.includes(body.role)) bad.role = 'Invalid role';
    if ('department' in body && !KNOWN_DEPTS.includes(body.department)) bad.department = 'Invalid department';
    if ('active' in body && typeof body.active !== 'boolean') bad.active = 'Must be true or false';
    if (Object.keys(bad).length) {
      fail(res, 400, 'VALIDATION_ERROR', 'Request validation failed', bad);
      return true;
    }
    const changes = {};
    for (const f of ['fullName', 'role', 'department', 'active']) {
      if (f in body && body[f] !== target[f]) {
        changes[f] = { from: target[f], to: f === 'fullName' ? body[f].trim() : body[f] };
        target[f] = f === 'fullName' ? body[f].trim() : body[f];
      }
    }
    if (Object.keys(changes).length) recordAudit(user, 'USER_UPDATED', 'USER', target.id, { email: target.email, changes });
    send(res, 200, publicUser(target));
    return true;
  }

  if (p === '/api/v1/admin/audit-logs' && req.method === 'GET') {
    const win = parseWindow(q);
    const action = q.get('action');
    const userId = q.get('userId');
    const bad = {};
    if (!win) bad.from = 'must be an ISO date-time';
    if (action && !AUDIT_ACTIONS.includes(action)) bad.action = 'invalid';
    if (userId && !UUID_RE.test(userId)) bad.userId = 'must be a UUID';
    if (Object.keys(bad).length) {
      fail(res, 400, 'VALIDATION_ERROR', 'Some parameters are invalid.', bad);
      return true;
    }
    const page = Math.max(0, Number(q.get('page') || 0));
    const size = Math.min(100, Math.max(1, Number(q.get('size') || 20)));
    const list = audit
      .filter((e) => {
        const at = Date.parse(e.occurredAt);
        return at >= win.from && at < win.to && (!action || e.action === action) && (!userId || e.actorUserId === userId);
      })
      .sort((a, b) => b.id - a.id);
    send(res, 200, {
      page,
      size,
      totalItems: list.length,
      totalPages: Math.ceil(list.length / size),
      items: list.slice(page * size, page * size + size),
    });
    return true;
  }

  if (p === '/api/v1/admin/knowledge-gaps' && req.method === 'GET') {
    const page = Math.max(0, Number(q.get('page') || 0));
    const size = Math.min(100, Math.max(1, Number(q.get('size') || 20)));
    const status = q.get('status');
    const dept = q.get('department');
    if (status && !GAP_STATUSES.includes(status)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Unknown status.', { status: 'invalid' });
      return true;
    }
    if (dept && !KNOWN_DEPTS.includes(dept)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Unknown department.', { department: 'invalid' });
      return true;
    }
    const list = gaps
      .filter((g) => (!status || g.status === status) && (!dept || g.department === dept))
      .sort((a, b) => b.occurrences - a.occurrences || (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
    send(res, 200, {
      page,
      size,
      totalItems: list.length,
      totalPages: Math.ceil(list.length / size),
      items: list.slice(page * size, page * size + size),
    });
    return true;
  }

  const gapMatch = /^\/api\/v1\/admin\/knowledge-gaps\/([^/]+)$/.exec(p);
  if (gapMatch && req.method === 'PATCH') {
    const body = await readJson(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Expected a JSON object.');
      return true;
    }
    const bad = {};
    if ('status' in body && !GAP_STATUSES.includes(body.status)) bad.status = 'invalid';
    if ('notes' in body && (typeof body.notes !== 'string' || body.notes.length > 2000)) bad.notes = 'max 2000 characters';
    if (Object.keys(bad).length) {
      fail(res, 400, 'VALIDATION_ERROR', 'Some fields are invalid.', bad);
      return true;
    }
    const gap = gaps.find((g) => g.id === gapMatch[1]);
    if (!gap) {
      fail(res, 404, 'NOT_FOUND', 'Knowledge gap not found.');
      return true;
    }
    if ('status' in body) gap.status = body.status;
    if ('notes' in body) gap.notes = body.notes.trim() === '' ? null : body.notes;
    recordAudit(user, 'KNOWLEDGE_GAP_UPDATED', 'KNOWLEDGE_GAP', gap.id, { ...('status' in body ? { status: body.status } : {}), ...('notes' in body ? { notesChanged: true } : {}) });
    send(res, 200, gap);
    return true;
  }

  return false;
}

/** Called by POST /__mock/reset so the dates move with the clock again. */
export function resetAdmin() {
  daily = buildDaily(Date.now());
  gaps = buildGaps(Date.now());
  audit = null;
  auditSeq = 0;
  pendingAudit = [];
}
