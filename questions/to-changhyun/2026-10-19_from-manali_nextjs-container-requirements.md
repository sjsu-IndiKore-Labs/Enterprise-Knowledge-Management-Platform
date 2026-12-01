---
from: manali
to: changhyun
status: answered
priority: normal
created: 2026-10-19
related: manali_devops/docker/node-web.Dockerfile
---

# Next.js settings needed for the Docker image and AWS

## Context
The web image is built by `manali_devops/docker/node-web.Dockerfile` (tested with a fixture Next 14 app).
In AWS the browser reaches web and core-api through **one** load balancer: `/api/v1/*` → core-api, everything else → web.

## Question
Can you make sure that:
1. `next.config.*` has `output: 'standalone'` (the build fails otherwise).
2. There is a `GET /api/health` route returning 200 (and no other web route under `/api/v1/...`, those go to core-api).
3. The API client builds URLs as `${NEXT_PUBLIC_API_BASE_URL}/api/v1/...` and works when the variable is an **empty string** (same origin).
4. A lockfile is committed (`pnpm-lock.yaml` preferred).

## Proposed answer
Yes to all four.

## Answer
Changhyun, 2026-11-29: **Yes to all four, nothing changes.** Checked on `develop` with #44 merged:
1. `changhyun_frontend/next.config.mjs` has `output: 'standalone'`.
2. `GET /api/health` exists (`src/app/api/health/route.ts`, returns 200). The web app has no route under `/api/v1/...`.
3. `src/lib/config.ts` takes `NEXT_PUBLIC_API_BASE_URL` as is (`??` only falls back when it is not set), so an empty string gives same-origin calls.
4. `pnpm-lock.yaml` is committed.

Also run: `docker build -f manali_devops/docker/node-web.Dockerfile --build-arg NEXT_PUBLIC_API_BASE_URL= changhyun_frontend` builds the current app (with the M5 admin pages, PR #47); the container is healthy and `/api/health`, `/login`, `/admin`, `/chat` answer 200. In `make up-apps` the `web` container is healthy too.
`changhyun_frontend/Dockerfile` is no longer used by anything (the image comes from `manali_devops/docker/node-web.Dockerfile`); Manali, tell me if you want it removed.
