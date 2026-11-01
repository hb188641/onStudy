# OnStudy on Cloudflare Workers

The production service at `study.yun11.dev` runs on this Worker (as of 2026-10-24). It is a TypeScript port of `app.py` that keeps the API paths and responses unchanged, so the React frontend (`../static/react`) is served as-is.

| Flask version | Worker version |
|---|---|
| Flask + Gunicorn | Hono (`src/index.ts`) |
| SQLite `data.db` | D1 `onstudy` (`migrations/0001_init.sql`, same schema) |
| `BEGIN IMMEDIATE` transactions | Atomic conditional single statements (`INSERT ... SELECT ... WHERE`) and `batch()` |
| ThreadPoolExecutor background jobs | Durable Object `JobRunner` alarms, with results stored in the D1 `jobs` table |
| Flask signed-cookie session | HMAC-signed `session` cookie (30 days) |
| werkzeug password hashes | Same format verified/generated via `node:crypto` (`src/passwords.ts`) |
| `.env` | Worker secrets (`OPENAI_API_KEY`, `APP_USERS`, `SECRET_KEY`, etc.) |

## Commands

```sh
cd worker
npm install
npm test            # wrangler dev + local D1 + fake OpenAI server; integration tests
npm run typecheck
npx wrangler deploy # production deploy (study.yun11.dev custom domain)
```

For frontend changes, run `npm run build` in `frontend/`, then `npx wrangler deploy`.

## Operations

- Change a secret: `npx wrangler secret put OPENAI_API_KEY`
- Backup: `npx wrangler d1 export onstudy --remote --output backup.sql` (D1 Time Travel can also restore any point in the last 30 days)
- Logs: Cloudflare dashboard → Workers → onstudy → Logs, or `npx wrangler tail`
- Rollback: `npx wrangler rollback`. To return to the old server, remove the route (`routes`) and redeploy; requests then go back to the origin (Nginx) of the existing proxied DNS record

## Differences from the Flask version

- OCR upload cap defaults to 30MB (Flask: 80MB). The isolate memory limit is 128MB.
- Existing Flask login sessions are not carried over, so everyone logs in once more.
- A job interrupted mid-run is not re-run automatically; after 20 minutes it is marked 503 "작업이 중단되었습니다" (the job was interrupted).
