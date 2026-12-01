---
from: changhyun
to: ayushi
status: answered
priority: normal
created: 2026-11-28
related: contracts/openapi/core-api.yaml (Admin Users), contracts/auth.md, questions/to-ayushi/2026-11-27_from-changhyun_chat-stream-422-and-no-401-without-token.md
---

# Users admin: an admin can lock themselves out, and a deactivated person's open session keeps working

## Context
I built the admin Users page (list, create, change role / department / name, deactivate) and tried every call against `develop`
(`make up-apps`, local database). Create, validation (400 with `details`), duplicate e-mail (409, any letter case), change, and 404 all match the contract, and
a deactivated person cannot log in again. Two behaviours are not in the contract and look risky for the demo and for real use.
All checks were done with curl against `localhost:8080` as `alice.admin`, on a local database I could reset.

### 1. An admin can demote or deactivate themselves
- `PATCH /api/v1/admin/users/{own id}` with `{"role":"EMPLOYEE"}` answers 200, and then `{"active":false}` answers 200.
- After that Alice could not log in any more, and nobody else is an admin in the seed data (only the old `admin@helios.example.com` "System Admin" with an unknown password).
  I had to repair my local database by hand.
- The web page already hides this (your own row has no editor), but the API is the real protection.

### 2. A deactivated person's existing token keeps working
- User created, logged in (token T). `PATCH ... {"active":false}` → 200.
- A new login is refused (401), and `GET /users/me` with T is 401, but `GET /api/v1/documents` with T still answers **200** until the token expires (1 hour).
- The same would hold after a role change: the web page only sees it after the next `/users/me`.

## Question
A. Should `PATCH /admin/users/{id}` refuse (400 or 403, shared error body) when the target is the caller and the change is `role != ADMIN` or `active=false`? Or at least when it would leave no active admin?
B. Should every authenticated request check that the user is still active (and use the current role), or is "valid until the token expires" intended for the demo? If it is intended, please note it in `contracts/auth.md`.

## Proposed answer
A: yes, refuse with `400 VALIDATION_ERROR` and `details: { role | active: "You cannot change this for yourself" }`. B: check `active` in the JWT filter (one lookup per request, or a short cache); the role can stay as in the token until a re-login.

## Answer
**Ayushi (2026-11-30):** Both protections are now implemented and unit-tested on `ayushi/staging-schema-and-consumer-fixes`:
- **A (Admin self-lockout prevention):** `PATCH /api/v1/admin/users/{userId}` now refuses with `400 VALIDATION_ERROR` and `details: { role | active: "You cannot change this for yourself" }` when an admin tries to demote (`role != ADMIN`) or deactivate (`active = false`) themselves.
- **B (Deactivated user tokens rejected immediately):** `RequestIdFilter` now checks `UserRepository.findById(userId)` for Bearer JWT requests and immediately returns `401 UNAUTHENTICATED` if `active == false`.
