// Admin endpoints of the mock core-api (contracts/openapi/core-api.yaml, tag "Admin Analytics").
// Data is generated once from a fixed seed so charts look the same on every start.
// Everything here is ADMIN only: other roles get the 403 body from the contract.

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
  const to = q.get('to') ? Date.parse(q.get('to')) : now;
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
  if (!p.startsWith('/api/v1/admin/')) return false;
  if (user.role !== 'ADMIN') {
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
    send(res, 200, gap);
    return true;
  }

  return false;
}

/** Called by POST /__mock/reset so the dates move with the clock again. */
export function resetAdmin() {
  daily = buildDaily(Date.now());
  gaps = buildGaps(Date.now());
}
