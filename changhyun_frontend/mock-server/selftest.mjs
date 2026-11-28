// Checks the mock server itself against the contract's behavior. Run: node mock-server/selftest.mjs
import assert from 'node:assert/strict';

process.env.MOCK_QUEUED_MS ||= '300';
process.env.MOCK_TOKEN_MS ||= '0'; // chat streams without pauses
const { server } = await import('./server.mjs'); // after the env vars above: the server reads them when it loads
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; console.log('PASS', name); } catch (e) { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; } };
const call = async (path, { token, method = 'GET', json, form } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : form });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : undefined };
};
const login = async (email) => (await call('/api/v1/auth/login', { method: 'POST', json: { email, password: 'Password123!' } })).body;
const pdf = (name = 'a.pdf', size = 2000) => new File([new Uint8Array(size).fill(65)], name, { type: 'application/pdf' });
const upload = (token, over = {}, file = pdf()) => {
  const f = new FormData();
  f.set('file', file); f.set('title', over.title ?? 'T'); f.set('department', over.department ?? 'HR'); f.set('category', over.category ?? 'POLICY');
  if (over.tags) f.set('tags', over.tags);
  return call('/api/v1/documents', { token, method: 'POST', form: f });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const admin = (await login('alice.admin@helios.example.com')).accessToken;
const hrMgr = (await login('harper.hrmgr@helios.example.com')).accessToken;
const hrEmp = (await login('hannah.hr@helios.example.com')).accessToken;
const engMgr = (await login('ethan.engmgr@helios.example.com')).accessToken;

await t('login: wrong password -> 401 INVALID_CREDENTIALS with shared error body', async () => {
  const r = await call('/api/v1/auth/login', { method: 'POST', json: { email: 'alice.admin@helios.example.com', password: 'nope' } });
  assert.equal(r.status, 401); assert.equal(r.body.code, 'INVALID_CREDENTIALS'); assert.ok(r.body.traceId && r.body.timestamp);
});
await t('users/me returns role, allowedDepartments, permissions', async () => {
  const r = await call('/api/v1/users/me', { token: hrMgr });
  assert.equal(r.body.role, 'MANAGER'); assert.deepEqual(r.body.allowedDepartments, ['GENERAL', 'HR']); assert.ok(r.body.permissions.includes('DOCUMENT_WRITE'));
});
await t('no token -> 401', async () => assert.equal((await call('/api/v1/documents')).status, 401));
await t('list is paged and department-isolated', async () => {
  const a = await call('/api/v1/documents?size=100', { token: admin });
  const e = await call('/api/v1/documents?size=100', { token: hrEmp });
  assert.ok(a.body.totalItems > 20, 'admin has more than one page of documents');
  assert.ok(e.body.items.every((d) => ['GENERAL', 'HR'].includes(d.department)));
  assert.ok(e.body.totalItems < a.body.totalItems);
  const p2 = await call('/api/v1/documents?size=20&page=1', { token: admin });
  assert.equal(p2.body.page, 1); assert.equal(p2.body.totalPages, Math.ceil(a.body.totalItems / 20));
});
await t('list filters: department, category, text', async () => {
  const r = await call('/api/v1/documents?department=HR&category=POLICY&size=100', { token: admin });
  assert.ok(r.body.items.length > 0 && r.body.items.every((d) => d.department === 'HR' && d.category === 'POLICY'));
  const q = await call('/api/v1/documents?q=pto&size=100', { token: admin });
  assert.ok(q.body.items.some((d) => /pto/i.test(d.title)));
});
await t('EMPLOYEE cannot upload (403)', async () => assert.equal((await upload(hrEmp)).status, 403));
await t('MANAGER cannot upload to another department (403); ADMIN can', async () => {
  assert.equal((await upload(hrMgr, { department: 'FINANCE' })).status, 403);
  assert.equal((await upload(admin, { department: 'FINANCE' })).status, 202);
});
await t('upload validation: 400 missing title, 415 wrong type', async () => {
  const r = await upload(hrMgr, { title: ' ' }); assert.equal(r.status, 400); assert.equal(r.body.details.title, 'required');
  const x = await upload(hrMgr, {}, new File(['x'], 'notes.txt', { type: 'text/plain' })); assert.equal(x.status, 415);
});
await t('upload over the limit -> 413', async () => {
  const r = await upload(hrMgr, {}, pdf('big.pdf', 26 * 1024 * 1024)); assert.equal(r.status, 413);
});
let docId;
await t('upload accepted (202) as QUEUED, then PROCESSING, then INDEXED', async () => {
  const r = await upload(hrMgr, { title: 'Flow test', tags: 'a, b ,a' });
  assert.equal(r.status, 202); assert.equal(r.body.status, 'QUEUED'); assert.deepEqual(r.body.tags, ['a', 'b', 'a']); docId = r.body.id;
  const seen = new Set([r.body.status]);
  for (let i = 0; i < 60 && !seen.has('INDEXED'); i++) { await sleep(150); seen.add((await call(`/api/v1/documents/${docId}`, { token: hrMgr })).body.status); }
  assert.ok(seen.has('PROCESSING') && seen.has('INDEXED'), [...seen].join());
});
await t('a file named *fail* ends FAILED with an error message on the version', async () => {
  const r = await upload(hrMgr, { title: 'Bad' }, pdf('will-fail.pdf'));
  let d; for (let i = 0; i < 80; i++) { await sleep(150); d = (await call(`/api/v1/documents/${r.body.id}`, { token: hrMgr })).body; if (d.status === 'FAILED') break; }
  assert.equal(d.status, 'FAILED'); assert.match(d.versions[0].errorMessage, /Could not extract/);
});
await t('other departments get 404 (not 403) for a document', async () => {
  assert.equal((await call(`/api/v1/documents/${docId}`, { token: engMgr })).status, 404);
});
await t('new version: 202, version 2 appears, EMPLOYEE gets 403', async () => {
  const f = new FormData(); f.set('file', pdf('v2.pdf')); f.set('changeNote', 'fixed typos');
  const r = await call(`/api/v1/documents/${docId}/versions`, { token: hrMgr, method: 'POST', form: f });
  assert.equal(r.status, 202); assert.equal(r.body.version, 2); assert.equal(r.body.changeNote, 'fixed typos');
  const g = await call(`/api/v1/documents/${docId}`, { token: hrMgr }); assert.equal(g.body.versions.length, 2);
  const f2 = new FormData(); f2.set('file', pdf('v3.pdf'));
  assert.equal((await call(`/api/v1/documents/${docId}/versions`, { token: hrEmp, method: 'POST', form: f2 })).status, 403);
});
await t('download-url carries #page=N', async () => {
  const r = await call(`/api/v1/documents/${docId}/download-url?page=3`, { token: hrMgr });
  assert.match(r.body.url, /#page=3$/); assert.ok(r.body.expiresAt);
});
let hit;
await t('search HYBRID returns ranked, department-safe results from the corpus', async () => {
  const r = await call('/api/v1/search', { token: hrEmp, method: 'POST', json: { query: 'how many vacation days do I get?', mode: 'HYBRID' } });
  assert.equal(r.status, 200); assert.ok(r.body.results.length > 0, 'expected results');
  assert.ok(r.body.results.every((x) => ['GENERAL', 'HR'].includes(x.department)));
  assert.ok(r.body.results[0].score >= r.body.results.at(-1).score);
  assert.match(r.body.results[0].content, /PTO|paid time off/i, 'PTO accrual should rank first');
  assert.equal(r.body.results[0].department, 'HR'); hit = r.body.results[0];
});
await t('KEYWORD finds nothing for "vacation" (not in text) but SEMANTIC does', async () => {
  const k = await call('/api/v1/search', { token: hrEmp, method: 'POST', json: { query: 'vacation', mode: 'KEYWORD' } });
  const s = await call('/api/v1/search', { token: hrEmp, method: 'POST', json: { query: 'vacation', mode: 'SEMANTIC' } });
  assert.ok(s.body.results.length > 0); assert.ok(k.body.results.length <= s.body.results.length);
});
await t('client cannot widen access: sending departments of others is intersected away', async () => {
  const r = await call('/api/v1/search', { token: hrEmp, method: 'POST', json: { query: 'budget compensation salary', departments: ['FINANCE', 'LEGAL'], authorizedDepartments: ['FINANCE'] } });
  assert.equal(r.body.results.length, 0);
});
await t('search: 400 empty query, 502 on trigger502', async () => {
  assert.equal((await call('/api/v1/search', { token: hrEmp, method: 'POST', json: { query: ' ' } })).status, 400);
  assert.equal((await call('/api/v1/search', { token: hrEmp, method: 'POST', json: { query: 'trigger502' } })).status, 502);
});
await t('chunk fetch: full text with page number; 404 for another department', async () => {
  const r = await call(`/api/v1/documents/${hit.documentId}/chunks/${hit.chunkId}`, { token: hrEmp });
  assert.equal(r.status, 200); assert.equal(r.body.content, hit.content); assert.ok(r.body.pageNumber >= 1);
  assert.equal((await call(`/api/v1/documents/${hit.documentId}/chunks/${hit.chunkId}`, { token: engMgr })).status, 404);
});

// ---------- chat ----------
/** POST /chat/stream and split the body into events (contracts/streaming.md). */
const stream = async (token, json) => {
  const r = await fetch(`${base}/api/v1/chat/stream`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
  const text = await r.text();
  if (r.status !== 200) return { status: r.status, body: JSON.parse(text), events: [] };
  const events = []; let comments = 0;
  for (const block of text.split('\n\n')) {
    if (!block.trim()) continue;
    if (block.startsWith(':')) { comments++; continue; }
    events.push({ event: /^event: (.+)$/m.exec(block)[1], data: JSON.parse(/^data: (.+)$/m.exec(block)[1]) });
  }
  return { status: 200, type: r.headers.get('content-type'), events, comments };
};
const answerOf = (events) => events.filter((e) => e.event === 'token').map((e) => e.data.text).join('');
const PTO = 'How many unused PTO days can I carry over into next year?';
let conv, assistantId;

await t('chat/stream: event order meta, token*, citations, done; keep-alive comment; SSE content type', async () => {
  const r = await stream(hrEmp, { message: PTO });
  assert.equal(r.status, 200); assert.match(r.type, /text\/event-stream/);
  const names = r.events.map((e) => e.event);
  assert.equal(names[0], 'meta'); assert.equal(names.at(-1), 'done'); assert.equal(names.at(-2), 'citations');
  assert.ok(names.filter((n) => n === 'token').length > 5); assert.ok(r.comments >= 1);
  assert.ok(r.events[0].data.queryId && r.events[0].data.conversationId && r.events[0].data.messageId);
  conv = r.events[0].data.conversationId; assistantId = r.events[0].data.messageId;
  const done = r.events.at(-1).data; assert.equal(done.answered, true); assert.ok(done.confidence > 0 && done.latencyMs >= 0);
});
await t('chat/stream: every [n] marker has a citation with the contract fields', async () => {
  const r = await stream(hrEmp, { message: PTO });
  const text = answerOf(r.events); const cites = r.events.find((e) => e.event === 'citations').data.citations;
  const marks = [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  assert.ok(marks.length > 0 && marks.every((n) => cites.some((c) => c.citationNumber === n)), text);
  for (const c of cites) { assert.ok(c.documentId && c.chunkId && c.documentTitle && c.snippet.length <= 300 && c.score >= 0 && c.score <= 1 && c.version >= 1); }
  assert.ok(cites.every((c) => ['GENERAL', 'HR'].includes(c.department)));
});
await t('chat/stream: nothing relevant -> the exact not-found sentence, answered false, no citations', async () => {
  const r = await stream(hrEmp, { message: 'quantum teleportation zebra' });
  assert.equal(answerOf(r.events), "I couldn't find this in the documents you have access to.");
  assert.equal(r.events.find((e) => e.event === 'citations').data.citations.length, 0); assert.equal(r.events.at(-1).data.answered, false);
});
await t('chat: departments of others are intersected away (HR employee asking for FINANCE only)', async () => {
  const r = await stream(hrEmp, { message: 'budget compensation salary', departments: ['FINANCE'] });
  assert.equal(r.events.at(-1).data.answered, false);
});
await t('chat/stream: continuing a conversation keeps one thread; GET returns messages in order', async () => {
  const r = await stream(hrEmp, { message: 'And what about sick days?', conversationId: conv });
  assert.equal(r.events[0].data.conversationId, conv);
  const c = await call(`/api/v1/conversations/${conv}`, { token: hrEmp });
  assert.equal(c.status, 200); assert.equal(c.body.title, PTO.slice(0, 80));
  assert.deepEqual(c.body.messages.map((m) => m.role), ['USER', 'ASSISTANT', 'USER', 'ASSISTANT']);
  assert.ok(c.body.messages[1].citations.length > 0); assert.equal(c.body.messages[1].answered, true); assert.equal(c.body.messages[1].feedback, null);
});
await t('conversations: listed newest first for the owner only; others get 404', async () => {
  const mine = await call('/api/v1/conversations', { token: hrEmp });
  assert.equal(mine.body.items[0].id, conv); assert.ok(mine.body.totalItems >= 1);
  assert.equal((await call('/api/v1/conversations', { token: engMgr })).body.totalItems, 0);
  assert.equal((await call(`/api/v1/conversations/${conv}`, { token: engMgr })).status, 404);
  assert.equal((await stream(engMgr, { message: 'hello there', conversationId: conv })).status, 404);
});
await t('feedback: UP stored (204) and returned in the conversation; 404 unknown or foreign message; 400 bad rating', async () => {
  const post = (token, id, json) => call(`/api/v1/chat/messages/${id}/feedback`, { token, method: 'POST', json });
  assert.equal((await post(hrEmp, assistantId, { rating: 'UP' })).status, 204);
  const c = await call(`/api/v1/conversations/${conv}`, { token: hrEmp });
  assert.equal(c.body.messages.find((m) => m.id === assistantId).feedback, 'UP');
  assert.equal((await post(hrEmp, assistantId, { rating: 'DOWN', comment: 'not helpful' })).status, 204);
  assert.equal((await post(engMgr, assistantId, { rating: 'UP' })).status, 404);
  assert.equal((await post(hrEmp, c.body.messages[0].id, { rating: 'UP' })).status, 404, 'user messages cannot be rated');
  assert.equal((await post(hrEmp, assistantId, { rating: 'MEH' })).status, 400);
});
await t('chat: 400 empty or too long message, 502 trigger502, error event after a few tokens (nothing saved)', async () => {
  assert.equal((await stream(hrEmp, { message: '  ' })).status, 400);
  assert.equal((await stream(hrEmp, { message: 'x'.repeat(2001) })).status, 400);
  assert.equal((await stream(hrEmp, { message: 'trigger502' })).status, 502);
  const r = await stream(hrEmp, { message: `${PTO} triggererror` });
  const names = r.events.map((e) => e.event);
  assert.equal(names.at(-1), 'error'); assert.ok(!names.includes('done')); assert.ok(r.events.at(-1).data.code && r.events.at(-1).data.traceId);
  const c = await call(`/api/v1/conversations/${r.events[0].data.conversationId}`, { token: hrEmp });
  assert.deepEqual(c.body.messages.map((m) => m.role), ['USER']);
});
await t('chat (non-streaming) returns a ChatResponse', async () => {
  const r = await call('/api/v1/chat', { token: hrEmp, method: 'POST', json: { message: PTO } });
  assert.equal(r.status, 200); assert.equal(r.body.answered, true); assert.ok(r.body.answer.includes('[1]') && r.body.citations.length >= 1 && r.body.messageId);
});
await t('conversations: delete -> 204, then 404; unauthenticated chat -> 401', async () => {
  assert.equal((await call(`/api/v1/conversations/${conv}`, { token: hrEmp, method: 'DELETE' })).status, 204);
  assert.equal((await call(`/api/v1/conversations/${conv}`, { token: hrEmp })).status, 404);
  assert.equal((await call('/api/v1/conversations')).status, 401);
});

await t('admin analytics: 403 for MANAGER and EMPLOYEE, 401 without a token', async () => {
  for (const token of [hrMgr, hrEmp]) {
    const r = await call('/api/v1/admin/analytics/summary', { token });
    assert.equal(r.status, 403); assert.equal(r.body.code, 'FORBIDDEN'); assert.ok(r.body.traceId);
  }
  assert.equal((await call('/api/v1/admin/analytics/summary')).status, 401);
});
await t('admin analytics: summary has every required field and a department breakdown', async () => {
  const r = await call('/api/v1/admin/analytics/summary', { token: admin });
  assert.equal(r.status, 200);
  for (const k of ['totalQueries', 'answeredRate', 'avgLatencyMs', 'activeUsers', 'totalDocuments', 'indexedDocuments', 'openKnowledgeGaps', 'positiveFeedbackRate']) assert.ok(k in r.body, k);
  assert.ok(r.body.totalQueries > 0 && r.body.answeredRate > 0 && r.body.answeredRate <= 1);
  assert.equal(Object.values(r.body.queriesByDepartment).reduce((a, b) => a + b, 0), r.body.totalQueries);
});
await t('admin analytics: queries-over-time is one point per day, narrows with from/to and department', async () => {
  const day = 24 * 3600 * 1000;
  const iso = (ms) => new Date(ms).toISOString();
  const now = Date.now();
  const week = await call(`/api/v1/admin/analytics/queries-over-time?from=${iso(now - 7 * day)}&to=${iso(now)}`, { token: admin });
  assert.equal(week.status, 200); assert.ok(week.body.length >= 7 && week.body.length <= 8);
  assert.ok(week.body.every((p) => /^\d{4}-\d\d-\d\d$/.test(p.date) && p.queries >= p.unanswered && p.unanswered >= 0));
  assert.deepEqual(week.body.map((p) => p.date), [...week.body.map((p) => p.date)].sort());
  const hr = await call(`/api/v1/admin/analytics/queries-over-time?from=${iso(now - 7 * day)}&to=${iso(now)}&department=HR`, { token: admin });
  assert.ok(hr.body.reduce((n, p) => n + p.queries, 0) < week.body.reduce((n, p) => n + p.queries, 0));
  assert.equal((await call('/api/v1/admin/analytics/queries-over-time?department=NOPE', { token: admin })).status, 400);
  assert.equal((await call('/api/v1/admin/analytics/queries-over-time?from=yesterday', { token: admin })).status, 400);
});
await t('admin analytics: top-queries and top-documents are ranked and honour limit', async () => {
  const q = await call('/api/v1/admin/analytics/top-queries?limit=3', { token: admin });
  assert.equal(q.body.length, 3); assert.ok(q.body[0].count >= q.body[1].count && q.body[1].count >= q.body[2].count);
  assert.ok(q.body.every((x) => x.query === x.query.toLowerCase() && x.answeredRate >= 0 && x.answeredRate <= 1));
  const d = await call('/api/v1/admin/analytics/top-documents?limit=5', { token: admin });
  assert.ok(d.body.length >= 1 && d.body.length <= 5); assert.ok(d.body.every((x) => x.documentId && x.title && x.department && x.citationCount > 0));
});

await t('knowledge gaps: list is paged, ranked by how often asked, and filters by status and department', async () => {
  const all = await call('/api/v1/admin/knowledge-gaps?size=100', { token: admin });
  assert.equal(all.status, 200); assert.ok(all.body.totalItems >= 10);
  for (const k of ['id', 'sampleQuery', 'department', 'occurrences', 'status', 'firstSeenAt', 'lastSeenAt']) assert.ok(k in all.body.items[0], k);
  assert.ok(all.body.items.every((g, i, a) => i === 0 || a[i - 1].occurrences >= g.occurrences));
  assert.ok(all.body.items.some((g) => /pet insurance/i.test(g.sampleQuery) && g.status === 'OPEN'), 'the demo-script gap is there');
  const open = await call('/api/v1/admin/knowledge-gaps?status=OPEN&size=100', { token: admin });
  assert.ok(open.body.items.length > 0 && open.body.items.every((g) => g.status === 'OPEN'));
  const hr = await call('/api/v1/admin/knowledge-gaps?department=HR&size=100', { token: admin });
  assert.ok(hr.body.items.length > 0 && hr.body.items.every((g) => g.department === 'HR'));
  const p1 = await call('/api/v1/admin/knowledge-gaps?size=5&page=1', { token: admin });
  assert.equal(p1.body.page, 1); assert.equal(p1.body.items.length, 5); assert.equal(p1.body.totalPages, Math.ceil(all.body.totalItems / 5));
  assert.equal((await call('/api/v1/admin/knowledge-gaps?status=BOGUS', { token: admin })).status, 400);
  assert.equal((await call('/api/v1/admin/knowledge-gaps', { token: hrMgr })).status, 403);
});
await t('knowledge gaps: PATCH changes status and notes, the list and the summary follow', async () => {
  const before = (await call('/api/v1/admin/analytics/summary', { token: admin })).body.openKnowledgeGaps;
  const gap = (await call('/api/v1/admin/knowledge-gaps?status=OPEN&size=1', { token: admin })).body.items[0];
  const r = await call(`/api/v1/admin/knowledge-gaps/${gap.id}`, { token: admin, method: 'PATCH', json: { status: 'IN_PROGRESS', notes: 'HR is writing it' } });
  assert.equal(r.status, 200); assert.equal(r.body.status, 'IN_PROGRESS'); assert.equal(r.body.notes, 'HR is writing it'); assert.equal(r.body.id, gap.id);
  const kept = await call(`/api/v1/admin/knowledge-gaps/${gap.id}`, { token: admin, method: 'PATCH', json: { notes: '' } });
  assert.equal(kept.body.status, 'IN_PROGRESS'); assert.equal(kept.body.notes, null);
  assert.equal((await call('/api/v1/admin/analytics/summary', { token: admin })).body.openKnowledgeGaps, before - 1);
  const inProgress = await call('/api/v1/admin/knowledge-gaps?status=IN_PROGRESS&size=100', { token: admin });
  assert.ok(inProgress.body.items.some((g) => g.id === gap.id));
});
await t('knowledge gaps: PATCH validates the body, 404 for unknown ids, 403 for non-admins', async () => {
  const gap = (await call('/api/v1/admin/knowledge-gaps?size=1', { token: admin })).body.items[0];
  const url = `/api/v1/admin/knowledge-gaps/${gap.id}`;
  const badStatus = await call(url, { token: admin, method: 'PATCH', json: { status: 'DONE' } });
  assert.equal(badStatus.status, 400); assert.equal(badStatus.body.code, 'VALIDATION_ERROR'); assert.ok(badStatus.body.details.status);
  const longNotes = await call(url, { token: admin, method: 'PATCH', json: { notes: 'x'.repeat(2001) } });
  assert.equal(longNotes.status, 400); assert.ok(longNotes.body.details.notes);
  assert.equal((await call('/api/v1/admin/knowledge-gaps/00000000-0000-4000-8000-0000000000ff', { token: admin, method: 'PATCH', json: { status: 'OPEN' } })).status, 404);
  assert.equal((await call(url, { token: hrEmp, method: 'PATCH', json: { status: 'OPEN' } })).status, 403);
});

await t('audit log: newest first, paged, every item has the contract fields', async () => {
  const r = await call('/api/v1/admin/audit-logs?size=10', { token: admin });
  assert.equal(r.status, 200); assert.equal(r.body.size, 10); assert.equal(r.body.items.length, 10); assert.ok(r.body.totalItems > 50);
  assert.ok(r.body.items.every((e, i, a) => typeof e.id === 'number' && e.occurredAt && e.action && (i === 0 || a[i - 1].id > e.id)));
  assert.ok(r.body.items.every((e, i, a) => i === 0 || a[i - 1].occurredAt >= e.occurredAt));
  const p2 = await call('/api/v1/admin/audit-logs?size=10&page=1', { token: admin });
  assert.equal(p2.body.page, 1); assert.ok(p2.body.items[0].id < r.body.items[9].id);
  assert.equal((await call('/api/v1/admin/audit-logs', { token: hrMgr })).status, 403);
  assert.equal((await call('/api/v1/admin/audit-logs')).status, 401);
});
await t('audit log: filters by action, user and date, and rejects bad values with 400', async () => {
  const day = 24 * 3600 * 1000;
  const all = (await call('/api/v1/admin/audit-logs?size=100', { token: admin })).body;
  const queries = await call('/api/v1/admin/audit-logs?action=QUERY_ASKED&size=100', { token: admin });
  assert.ok(queries.body.items.length > 0 && queries.body.items.every((e) => e.action === 'QUERY_ASKED' && e.metadata.query));
  const someone = all.items.find((e) => e.actorUserId).actorUserId;
  const mine = await call(`/api/v1/admin/audit-logs?userId=${someone}&size=100`, { token: admin });
  assert.ok(mine.body.items.length > 0 && mine.body.items.every((e) => e.actorUserId === someone));
  const week = await call(`/api/v1/admin/audit-logs?from=${new Date(Date.now() - 7 * day).toISOString()}&to=${new Date().toISOString()}&size=100`, { token: admin });
  const quarter = await call(`/api/v1/admin/audit-logs?from=${new Date(Date.now() - 90 * day).toISOString()}&size=100`, { token: admin });
  assert.ok(week.body.totalItems < quarter.body.totalItems);
  for (const bad of ['action=NOPE', 'userId=not-a-uuid', 'from=yesterday']) assert.equal((await call(`/api/v1/admin/audit-logs?${bad}`, { token: admin })).status, 400, bad);
});
await t('audit log: logins, denied access and gap changes are recorded as they happen', async () => {
  await call('/api/v1/auth/login', { method: 'POST', json: { email: 'nobody@helios.example.com', password: 'x' } });
  await call('/api/v1/admin/analytics/summary', { token: hrEmp }); // 403
  const gap = (await call('/api/v1/admin/knowledge-gaps?size=1', { token: admin })).body.items[0];
  await call(`/api/v1/admin/knowledge-gaps/${gap.id}`, { token: admin, method: 'PATCH', json: { notes: 'audited' } });
  const latest = (await call('/api/v1/admin/audit-logs?size=20', { token: admin })).body.items;
  const failed = latest.find((e) => e.action === 'LOGIN_FAILED' && e.metadata.email === 'nobody@helios.example.com');
  assert.ok(failed && failed.actorUserId === null && failed.actorEmail === null, 'failed login has no actor');
  const denied = latest.find((e) => e.action === 'ACCESS_DENIED' && e.actorEmail === 'hannah.hr@helios.example.com');
  assert.ok(denied && denied.actorRole === 'EMPLOYEE' && denied.actorDepartment === 'HR');
  const changed = latest.find((e) => e.action === 'KNOWLEDGE_GAP_UPDATED' && e.resourceId === gap.id);
  assert.ok(changed && changed.actorEmail === 'alice.admin@helios.example.com' && changed.metadata.notesChanged === true);
  assert.ok(latest.some((e) => e.action === 'LOGIN_SUCCEEDED'));
});

await t('users: list is paged, ADMIN only, and never contains a password', async () => {
  const r = await call('/api/v1/admin/users?size=5', { token: admin });
  assert.equal(r.status, 200); assert.equal(r.body.items.length, 5); assert.ok(r.body.totalItems >= 12);
  for (const k of ['id', 'email', 'fullName', 'role', 'department', 'active', 'createdAt']) assert.ok(k in r.body.items[0], k);
  assert.ok(JSON.stringify(r.body).indexOf('password') === -1);
  assert.equal((await call('/api/v1/admin/users', { token: hrMgr })).status, 403);
  assert.equal((await call('/api/v1/admin/users')).status, 401);
});
await t('users: create -> 201, the new user can log in with their own password, and it is not returned', async () => {
  const made = await call('/api/v1/admin/users', { token: admin, method: 'POST', json: { email: 'new.person@helios.example.com', fullName: '  New Person ', password: 'a-long-password-1', role: 'MANAGER', department: 'FINANCE' } });
  assert.equal(made.status, 201); assert.equal(made.body.fullName, 'New Person'); assert.equal(made.body.active, true); assert.ok(!('password' in made.body));
  const ok = await call('/api/v1/auth/login', { method: 'POST', json: { email: 'new.person@helios.example.com', password: 'a-long-password-1' } });
  assert.equal(ok.status, 200); assert.deepEqual(ok.body.user.allowedDepartments, ['GENERAL', 'FINANCE']); assert.ok(ok.body.user.permissions.includes('DOCUMENT_WRITE'));
  assert.equal((await call('/api/v1/auth/login', { method: 'POST', json: { email: 'new.person@helios.example.com', password: 'Password123!' } })).status, 401, 'the shared seed password does not work for them');
  const listed = (await call('/api/v1/admin/users?size=100', { token: admin })).body.items;
  assert.ok(listed.some((u) => u.email === 'new.person@helios.example.com'));
});
await t('users: create validates every field (400 with details), and a duplicate e-mail is 409 whatever the case', async () => {
  const bad = await call('/api/v1/admin/users', { token: admin, method: 'POST', json: { email: 'nope', fullName: ' ', password: 'short', role: 'BOSS', department: 'MOON' } });
  assert.equal(bad.status, 400); assert.equal(bad.body.code, 'VALIDATION_ERROR');
  for (const f of ['email', 'fullName', 'password', 'role', 'department']) assert.ok(bad.body.details[f], f);
  const dup = await call('/api/v1/admin/users', { token: admin, method: 'POST', json: { email: 'NEW.PERSON@helios.example.com', fullName: 'Dup', password: 'a-long-password-1', role: 'EMPLOYEE', department: 'HR' } });
  assert.equal(dup.status, 409); assert.equal(dup.body.code, 'CONFLICT');
  assert.equal((await call('/api/v1/admin/users', { token: hrEmp, method: 'POST', json: {} })).status, 403);
});
await t('users: PATCH changes role/department/name, deactivating signs the person out, reactivating lets them back in', async () => {
  const id = (await call('/api/v1/admin/users?size=100', { token: admin })).body.items.find((u) => u.email === 'new.person@helios.example.com').id;
  const theirs = (await call('/api/v1/auth/login', { method: 'POST', json: { email: 'new.person@helios.example.com', password: 'a-long-password-1' } })).body.accessToken;
  const up = await call(`/api/v1/admin/users/${id}`, { token: admin, method: 'PATCH', json: { role: 'ADMIN', department: 'LEGAL', fullName: 'Renamed' } });
  assert.equal(up.status, 200); assert.equal(up.body.role, 'ADMIN'); assert.equal(up.body.department, 'LEGAL'); assert.equal(up.body.fullName, 'Renamed');
  assert.ok((await call('/api/v1/users/me', { token: theirs })).body.permissions.includes('USER_ADMIN'), 'new permissions apply to the same session');
  assert.equal((await call(`/api/v1/admin/users/${id}`, { token: admin, method: 'PATCH', json: {} })).status, 200, 'an empty change is allowed');
  assert.equal((await call(`/api/v1/admin/users/${id}`, { token: admin, method: 'PATCH', json: { active: false } })).body.active, false);
  assert.equal((await call('/api/v1/users/me', { token: theirs })).status, 401, 'their open session ends');
  assert.equal((await call('/api/v1/auth/login', { method: 'POST', json: { email: 'new.person@helios.example.com', password: 'a-long-password-1' } })).status, 401);
  await call(`/api/v1/admin/users/${id}`, { token: admin, method: 'PATCH', json: { active: true } });
  assert.equal((await call('/api/v1/auth/login', { method: 'POST', json: { email: 'new.person@helios.example.com', password: 'a-long-password-1' } })).status, 200);
});
await t('users: PATCH validates, 404 for unknown ids, 403 for non-admins; changes land in the audit log without the password', async () => {
  const id = (await call('/api/v1/admin/users?size=100', { token: admin })).body.items.find((u) => u.email === 'new.person@helios.example.com').id;
  const bad = await call(`/api/v1/admin/users/${id}`, { token: admin, method: 'PATCH', json: { role: 'BOSS', active: 'yes', fullName: '' } });
  assert.equal(bad.status, 400); for (const f of ['role', 'active', 'fullName']) assert.ok(bad.body.details[f], f);
  assert.equal((await call('/api/v1/admin/users/00000000-0000-4000-8000-0000000000ff', { token: admin, method: 'PATCH', json: { active: false } })).status, 404);
  assert.equal((await call(`/api/v1/admin/users/${id}`, { token: hrMgr, method: 'PATCH', json: { active: false } })).status, 403);
  const log = (await call('/api/v1/admin/audit-logs?size=100', { token: admin })).body.items;
  const created = log.find((e) => e.action === 'USER_CREATED' && e.metadata.email === 'new.person@helios.example.com');
  const updated = log.find((e) => e.action === 'USER_UPDATED' && e.resourceId === id && e.metadata.changes?.role);
  assert.ok(created && updated && updated.metadata.changes.role.to === 'ADMIN');
  assert.ok(!JSON.stringify(log).includes('a-long-password-1'), 'no password in the audit log');
});

await t('expire-tokens makes the next call 401', async () => {
  await fetch(`${base}/__mock/expire-tokens`, { method: 'POST' });
  assert.equal((await call('/api/v1/users/me', { token: hrMgr })).status, 401);
});
console.log(`\n${passed} checks passed`);
server.close();
