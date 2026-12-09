# GitLens

GitLens is a GitHub repository analysis workspace for developers. Explore a repository, ask questions about its code, generate a summary, and look for potentially similar public repositories.

**Live app:** [gitlens-six.vercel.app](https://gitlens-six.vercel.app)

**Repository:** [github.com/JAYESH745-cmd/GitLens](https://github.com/JAYESH745-cmd/GitLens)

## Features

- **Repository chat:** Ask questions about selected files in a GitHub repository. Free chat uses Google Gemini; users with an active paid plan use OpenAI GPT.
- **Repository summaries:** Get a guided overview of a repository's purpose, main components, technologies, and setup, based on sampled files.
- **Find similar repositories:** Search a limited selection of public GitHub repositories and compare file content hashes. Results are leads, not proof of copying or an exhaustive search.
- **Repository intelligence:** Explore supported code structure, dependency relationships, architecture diagrams, and security analysis.
- **GitHub sign-in and saved history:** Sign in to access account features and persist chat history.

Answers are based on selected repository files and may be incomplete. Verify important details against the source code. Repository chat sends selected source files to the AI provider for the user's plan.

## Getting started

Requirements: Node.js 22, npm, a Gemini API key, and PostgreSQL for account and saved-history features. A GitHub token increases API limits and enables additional search capabilities.

```bash
git clone https://github.com/JAYESH745-cmd/GitLens.git
cd GitLens
npm install
npm run setup:local
```

Add credentials to `.env.local` in the project root. At minimum, set `GEMINI_API_KEY` for free repository chat and `AUTH_SECRET` for authentication. Configure `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `DATABASE_URL`, and `DIRECT_URL` for GitHub sign-in and saved history. Use a pooled PostgreSQL URL for `DATABASE_URL` and a direct URL for `DIRECT_URL`.

```bash
npm run setup:local -- --check
npm run prisma:deploy
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The setup check reports missing settings without printing their values. See [local setup](docs/LOCAL_SETUP.md) for more details.

## AI providers

- Set `GEMINI_API_KEY` for free repository chat. The default model is `gemini-3.1-flash-lite`; `GEMINI_CHAT_MODEL` can override it.
- Set `OPENAI_API_KEY` for paid repository chat. `OPENAI_CHAT_MODEL` can override its default model.
- Similar-repository search uses GitHub search and content hashes; it does not require an AI provider key.

## Deploying on Vercel

1. Import this repository into Vercel.
2. In **Project Settings → Environment Variables**, add the production values for `GEMINI_API_KEY`, `GITHUB_TOKEN`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `AUTH_SECRET`, `DATABASE_URL`, and `DIRECT_URL`. Set `AUTH_TRUST_HOST=true`.
3. Set `NEXT_PUBLIC_APP_URL` to your deployed HTTPS URL. Configure the GitHub OAuth callback as `https://your-domain/api/auth/callback/github`.
4. Deploy the project. The build runs database migrations, so the direct database connection must be reachable. Redeploy after changing environment variables.

For paid GPT chat, add `OPENAI_API_KEY` and configure the payment integration. Add Upstash, email, and other integration credentials when you need those features.

Never commit real credentials. Keep your local values in `.env.local` and configure production secrets in Vercel.

## Development

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## License

This project is licensed under the [MIT License](LICENSE). Original copyright and attribution notices are retained; GitLens modifications are credited separately. See [third-party notices](THIRD_PARTY_NOTICES.md) for additional information.
