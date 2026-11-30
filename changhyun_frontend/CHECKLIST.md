# Manual check list

Tick the boxes while you click through. **Part A** is the web portal on the stateful mock server (everything should pass).
**Part B** is the real, merged backend (core-api, ai-service, infra); some lines are expected to fail today and say who owns the fix.
**Part C** walks the demo script of 2026-12-02.

Last verified: 2026-11-28, `develop` at `14025fa` + branch `changhyun/frontend-m5` (dashboard, gaps, audit log, users). Manali's PR #44 was still open. Re-run Part B after every merge.

## Setup

### A. Mock server (data for every screen)

```bash
cd changhyun_frontend
pnpm install
pnpm mock                                                     # terminal 1: http://localhost:4010
NEXT_PUBLIC_API_BASE_URL=http://localhost:4010 pnpm dev       # terminal 2: http://localhost:3000
```

Back to the seed data at any time: `curl -X POST localhost:4010/__mock/reset`.
Make the next request return 401: `curl -X POST localhost:4010/__mock/expire-tokens`.

| Account (password `Password123!`) | Role | Department |
|---|---|---|
| `alice.admin@helios.example.com` | ADMIN | General (sees everything, Admin menu) |
| `harper.hrmgr@helios.example.com` | MANAGER | HR (can upload to HR) |
| `hannah.hr@helios.example.com` | EMPLOYEE | HR |
| `eric.eng@helios.example.com` | EMPLOYEE | Engineering |
| `ivan.inactive@helios.example.com` | EMPLOYEE | Marketing, **deactivated** (cannot log in) |

Mock tricks: a file name containing `fail` ends in FAILED; a chat/search text containing `trigger502` returns 502;
a chat text containing `triggererror` breaks the stream after a few words.

### B. Real stack (backend, AI, database, queues)

```bash
make reset && make up-apps          # repo root; AI_PROVIDER=fake in .env if you have no OpenAI key
# the web container wants port 3000: stop `pnpm dev` first, or run the web yourself:
cd changhyun_frontend && NEXT_PUBLIC_API_BASE_URL=http://localhost:8080 pnpm dev
```

Same accounts as above. Staging (Manali, AWS): <http://ekm-staging-800774594.us-west-2.elb.amazonaws.com>, same accounts.

---

## Part A. Web portal (mock server)

### A1. Sign in and session
- [ ] Wrong password → red message, you stay on the login page
- [ ] `ivan.inactive` cannot log in
- [ ] `hannah.hr` logs in and lands on the assistant (`/chat`)
- [ ] Reload the page → still signed in
- [ ] Open `/documents` in a private window → sent to `/login`, and after login you come back to `/documents`
- [ ] Run the `expire-tokens` command, then click anything → back at `/login` saying "Your session expired. Please sign in again.", and after login you return to where you were
- [ ] Sign out (icon top right) → `/login`

### A2. Layout and look
- [ ] Sidebar shows Search / Ask, Documents, Chats, Departments (only yours); Admin (Dashboard, Knowledge gaps, Audit log, Users) only for Alice; Upload only for Harper and Alice
- [ ] Dark/Light button switches the theme and keeps it after reload
- [ ] Browser narrower than 400 px: menu moves to the top, no sideways scrolling on any page

### A3. Documents (log in as `hannah.hr`, then `eric.eng`)
- [ ] Status tiles (All / Indexed / Processing / Failed) show numbers; clicking one filters the table
- [ ] Filters: text, department, category, status; "Clear filters" resets; 20 per page, pager works
- [ ] Hannah only sees General + HR documents; Eric only General + Engineering (no HR salary documents)
- [ ] Sidebar "Departments" links filter the list
- [ ] Open a document → metadata, versions list, Download opens the file
- [ ] Open a document of another department by its URL (copy one from Alice's list while logged in as Eric) → "Document not found", not the content

### A4. Upload (log in as `harper.hrmgr`)
- [ ] Hannah has no Upload link
- [ ] Drop a PDF (try `resources/corpus/files/HR-001_PTO_and_Leave_Policy.pdf`) → title prefilled, department is HR only
- [ ] Submit → progress, then QUEUED → PROCESSING → INDEXED changes by itself, no reload
- [ ] A file named `x-fail.pdf` ends in FAILED and shows the reason
- [ ] A `.txt` file and a file over 25 MB are refused before sending, with a clear message
- [ ] On a document page "Upload new version" → version 2 appears, current version is 2

### A5. Search
- [ ] Search "remote work" → result cards with department, page, score, highlighted words
- [ ] Switch Hybrid / Semantic / Keyword → results re-run
- [ ] Click a result → side panel with the passage and "Open at page N" (DOCX shows the section instead)
- [ ] Search for `trigger502` → "Search is temporarily unavailable. Please try again in a moment." (search again to retry)

### A6. Assistant (chat)
- [ ] Empty state shows suggested questions; clicking one sends it
- [ ] Answer streams word by word; `[1]` markers become clickable badges; a Sources list appears
- [ ] Click a badge → side panel with the passage and "Open at page N"; Esc closes it
- [ ] Stop button while it streams → "Stopped"; "Ask again" asks the same question again
- [ ] Follow-up question stays in the same conversation (sidebar list does not get a second entry)
- [ ] "New chat" clears the thread; the old chat stays in the sidebar and reopens with its answers
- [ ] Delete on a chat asks "Delete this chat?" first
- [ ] Ask "quantum teleportation zebra" → the exact sentence "I couldn't find this in the documents you have access to." plus Search / Browse documents buttons
- [ ] Thumbs up/down: pressed state stays after reopening the chat; switching moves the selection
- [ ] Enter sends, Shift+Enter makes a new line
- [ ] Message with `triggererror` → red message with "Try again"; `trigger502` → "unavailable" message
- [ ] Log in as Harper → Hannah's chat history is not visible

### A7. Admin dashboard (log in as `alice.admin`, open Admin → Dashboard)
- [ ] 8 number tiles; the two "attention" tiles (failed documents, open gaps) say why in words
- [ ] Range buttons 7 / 30 / 90 days change every card together (same dates shown next to the buttons)
- [ ] Hover the line chart → one tooltip with both numbers for that day; Chart/Table switch shows one row per day
- [ ] "Questions by department", "Most cited documents", "Top questions" fill; low answered % shows in red with the number
- [ ] "Open knowledge gaps" tile opens the gaps page
- [ ] Refresh button reloads; dark mode and a narrow window both look right

### A8. Knowledge gaps (Admin → Knowledge gaps)
- [ ] Starts on **Open**; tabs show counts; the "pet insurance" gap is first (most asked)
- [ ] Change its status to **In progress** → shows at once, a message appears, tab counts move (Open −1, In progress +1)
- [ ] "Add note" → type text → counter counts; Save is disabled until the text changes; Esc closes without saving
- [ ] Save the note → it shows under the question; switch to the "In progress" tab → it is there with the note
- [ ] Department filter narrows the list; "All" tab shows every status
- [ ] Reload the page → your changes are still there (until you reset the mock)

### A9. Audit log (Admin → Audit log)
- [ ] Newest first, 25 per page, total count shown; range buttons change the total
- [ ] Do something in another window (log in with a wrong password, change a gap) → Refresh shows it at the top
- [ ] Failed login row says "Not signed in", the e-mail that was tried, and a red **Security** tag
- [ ] Action filter ("Query asked") shows only that action, rows show the question text
- [ ] "Only this user" shows a chip; the × removes it; "Clear filters" resets everything
- [ ] "Details" opens event number, UTC time and the raw metadata

### A10. Users (Admin → Users, as `alice.admin`)
- [ ] List of 12 users with role, department and Active / Deactivated; `ivan.inactive` says Deactivated
- [ ] Your own row says "(you)", has no Edit button and explains why (you cannot lock yourself out)
- [ ] "Add user" with an empty form → errors under name, e-mail and password; a 9 character password is refused
- [ ] "Generate" fills a 16 character password and shows it; "Hide" masks it again
- [ ] Create "Jun Park", Manager, Finance → toast, he appears in the list; log out and log in as him with the generated password → works, and Finance is among his departments
- [ ] Add the same e-mail again in capital letters → "A user with this e-mail already exists." under the field, form stays open
- [ ] Edit Hannah → role Manager → Save: saves at once; log in as Hannah → she now has the Upload link
- [ ] Edit Jun → role Admin → Save: **"Are you sure?"** says he will become an admin; changing the role again takes the question away; confirm ("Yes, save it") → saved
- [ ] Edit Jun → untick Active → Save: asks first ("no longer be able to log in"); confirm → Deactivated, and he cannot log in; tick Active again → works again without a question
- [ ] Save stays disabled until something changed; an empty name disables it
- [ ] Audit log → action "User created" / "User updated": rows are there, Details show e-mail and changes, **no password anywhere**
- [ ] Employees and managers have no Users link; `/admin/users` shows the no-access panel

### A11. Permissions (log in as `hannah.hr`)
- [ ] No Admin menu; typing `/admin`, `/admin/gaps`, `/admin/audit` or `/admin/users` shows "You don't have access to this page"
- [ ] Harper (manager) also has no Admin menu

---

## Part B. Real merged backend (Ayushi, Vedanti, Manali)

"Today" is what I saw on 2026-11-27/28 with `develop` (PRs #35 #36 #37 #39 #41 merged; Manali's #44 and my #45 #46 not yet).
A ✅ line should pass; an ❌ line is a known problem, owner in brackets. When a fix is merged, an ❌ should turn into a pass.

### B1. Build and start (Manali)
- [ ] ✅ `make reset && make up-apps` starts postgres, localstack, core-api, ai-service, audit-service
- [ ] ❌ the `web` container builds — fails on pnpm 12 with the Dockerfile that is on `develop`. **Manali's PR #44** replaces it with `manali_devops/docker/node-web.Dockerfile` (pnpm 12 with `--allow-build=esbuild`), which builds. **Do not merge my PR #45 together with #44**: it pins pnpm 9, which does not know that flag. Port 3000 must be free
- [ ] ✅ `curl localhost:8000/health` → `{"status":"UP","provider":"fake","database":"UP",...}` (Vedanti)
- [ ] ✅ `curl localhost:8080/actuator/health` → UP; `docker ps` shows all services healthy

### B2. Auth and users (Ayushi)
- [ ] ✅ Real login with `hannah.hr` works; `/users/me` returns `allowedDepartments` (HR, General) and `permissions` (DOCUMENT_READ)
- [ ] ✅ Alice has all four permissions; Harper has DOCUMENT_READ + DOCUMENT_WRITE; Eric only DOCUMENT_READ (allowed: Engineering + General)
- [ ] ✅ Documents list for Hannah only has HR + General (8 of the 15 corpus files); for Alice all
- [ ] ❌ `curl localhost:8080/api/v1/documents` **without** a token should be 401, today it returns every document [Ayushi, question 2026-11-27]
- [ ] ✅ `?status=BOGUS` answers 400 with the shared error body

### B3. Upload and indexing (Ayushi + Vedanti)
- [ ] ✅ Upload a PDF as Harper → 202 and QUEUED
- [ ] ❌ it reaches INDEXED — fails: `document_chunks` has no `embedding` / `content_tsv` column, and the INDEXED event is lost (`@Transactional` self-call) [Ayushi]
- [ ] ❌ upload a DOCX → 500 (`file_type` is 64 characters, the DOCX type is 71) [Ayushi]
- [ ] ✅ ai-service unit tests: `cd vedanti_ai && pip install -e ".[dev]" && pytest -q` (Python 3.11+, run inside the repo: the tests read `contracts/` and `resources/`) → 21 passed

### B4. Search and chat (Ayushi + Vedanti)
- [ ] ❌ `POST /api/v1/search` returns results — 400/502 (HTTP/2 upgrade rejected by uvicorn); Manali fixed it in **PR #44** [merge it]
- [ ] ❌ `POST /api/v1/chat` returns an answer — same cause
- [ ] ❌ `POST /api/v1/chat/stream` streams `meta, token, citations, done` — ends in `error` (ai-service answers 422) [Ayushi, question 2026-11-27]
- [ ] With `AI_PROVIDER=fake`, even a working chat says "couldn't find" for most questions (fake embeddings). A real answer needs the OpenAI key [Vedanti / Manali]

### B5. Admin APIs (Ayushi) — the new screens on real data
- [ ] ✅ Point the portal at the real API, log in as Alice → Dashboard, Knowledge gaps, Audit log all load without errors
- [ ] ✅ Dashboard and gaps are empty (no questions yet) and say so; the "Answered" and "Response time" tiles show `–`, not 0
- [ ] ✅ Audit log shows real events (logins, document uploads, access denied) with their JSON details
- [ ] ✅ As Hannah the admin API answers 403 (`curl` with her token); the portal never asks
- [ ] ❌ change a gap status on real data — cannot be tried until a question went unanswered [needs B4 first]
- [ ] ✅ Users page on the real API: create (201), same e-mail again (409), change department, deactivate (login refused), reactivate (login works), all shown in the real audit log without the password
- [ ] ❌ an admin can demote or deactivate **themselves** through the API (the page hides it) [Ayushi, question 2026-11-28]
- [ ] ❌ a deactivated person's open session still gets `200` from `/documents` until the token expires (`/users/me` is 401) [Ayushi, question 2026-11-28]

### B6. Staging on AWS (Manali)
- [ ] ✅ Open the staging URL → login page; Hannah can log in; `/api/health` → `{"status":"ok"}`
- [ ] ❌ chat on staging → 502 until the OpenAI key is in Secrets Manager [Manali, her note of 2026-11-27; not tried by me because it would write to the shared staging]
- [ ] After PR #44 is merged: `python manali_devops/tests/smoke/demo_check.py --api http://localhost:8080` (or the staging URL) walks the demo script and lists what still fails

---

## Part C. Demo script of 2026-12-02 (`docs/demo-script.md`)

Works today with the mock (A) / with the real stack (B). Every line should pass on the real stack before the demo.

| Step | Mock | Real stack |
|---|---|---|
| 2. Harper uploads `HR-001` → QUEUED → PROCESSING → INDEXED | ☐ | ☐ (needs B3 fixes) |
| 3. Hannah asks "How many PTO days can I carry over?" → streamed answer, `[1]`, click → page preview | ☐ | ☐ (needs B4 + OpenAI key) |
| 4. Alice uploads `GEN-003_Remote_Work_Policy_v2.pdf` as a new version of the Remote Work Policy → answer changes from 2 to 3 days with a v2 citation | – (the mock does not read the uploaded file) | ☐ (needs B3, B4) |
| 5. Eric asks for the E3 salary range → "not found"; Audit log shows the query / `ACCESS_DENIED` | ☐ (not found only; the mock does not record new chat questions in the audit log) | ☐ |
| 6. Alice: dashboard, "pet insurance" gap → In progress | ☐ | ☐ (needs a real unanswered question) |
| 7. Ops: CI/CD run, ECS, CloudWatch (Manali) | – | ☐ |
| 8. RAG evaluation table (Vedanti) | – | ☐ |

Step 5 on the mock: Eric's document list and search never include HR documents. Step 6 on the mock: use the seeded "pet insurance" gap.
