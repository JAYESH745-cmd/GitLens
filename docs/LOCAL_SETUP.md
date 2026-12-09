# GitLens setup

For local development, edit `.env.local` in the project root. Add `GEMINI_API_KEY` for free repository chat and `GITHUB_TOKEN` for higher GitHub limits and code search. Add `OPENAI_API_KEY` when you want GPT repository chat for paid users. You can leave other integration values blank until you need them. Run `npm run setup:local -- --check` to list missing settings without printing their values. Repository chat defaults to `gemini-3.1-flash-lite`; optionally set `GEMINI_CHAT_MODEL` to another model available to your key.

`AUTH_SECRET` is generated automatically by `npm run setup:local`. GitHub sign-in and paid plans also require GitHub OAuth credentials and PostgreSQL. Set `ADMIN_GITHUB_USERNAME` to your own GitHub username to enable admin access; there is no default administrator.

Set these variables in Vercel Project Settings for each environment you deploy:

```env
NEXT_PUBLIC_APP_URL=https://your-domain.example
AUTH_SECRET=<long-random-secret>
GEMINI_API_KEY=<google-gemini-key>
OPENAI_API_KEY=<openai-key>
GITHUB_TOKEN=<github-token>
AUTH_GITHUB_ID=<github-oauth-client-id>
AUTH_GITHUB_SECRET=<github-oauth-client-secret>
DATABASE_URL=<pooled-neon-connection-url>
DIRECT_URL=<direct-neon-connection-url>
UPSTASH_REDIS_REST_URL=<upstash-rest-url>
UPSTASH_REDIS_REST_TOKEN=<upstash-rest-token>
```

Use `DATABASE_URL` for runtime Prisma queries and the pooled Neon URL. Use
`DIRECT_URL` for `prisma migrate deploy` and the non-pooled Neon URL. The
normal Vercel build runs `prisma generate`, so it does not require
`DIRECT_URL`; migrations do.

GitHub OAuth must use `https://your-domain.example/api/auth/callback/github`
as its callback URL. `BLOB_READ_WRITE_TOKEN` is optional for blob artifacts,
and the Resend and admin variables in `.env.example` are optional integrations.

Public repository chat can run with `GEMINI_API_KEY` and `AUTH_SECRET`; the
database and Upstash values enable saved history, shared quotas, caching, and
authenticated features. `GEMINI_API_KEY` is also used by existing profile, diagram,
and security AI features; `OPENAI_API_KEY` is used for paid repository chat.
