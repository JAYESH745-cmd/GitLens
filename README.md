# GitLens

GitLens is a GitHub repository analysis workspace for developers. Explore a repository, ask questions about its code, generate a summary, and look for potentially similar public repositories.

## Features

- **Repository chat:** Ask questions about selected files in a GitHub repository. Free chat uses Google Gemini; users with an active paid plan use OpenAI GPT.
- **Repository summaries:** Get a guided overview of a repository's purpose, main components, technologies, and setup, based on sampled files.
- **Find similar repositories:** Search a limited selection of public GitHub repositories and compare file content hashes. Results are leads, not proof of copying or an exhaustive search.
- **Repository intelligence:** Explore supported code structure, dependency relationships, architecture diagrams, and security analysis.
- **GitHub sign-in and saved history:** Sign in to access account features and persist chat history.

Answers are based on selected repository files and may be incomplete. Verify important details against the source code. Repository chat sends selected source files to the AI provider for the user's plan.

## Getting started

Requirements: Node.js, npm, a Gemini API key, and PostgreSQL for account and saved-history features. A GitHub token increases API limits and enables additional search capabilities.

```bash
npm install
npm run setup:local
```

Add credentials to `.env.local` in the project root. At minimum, set `GEMINI_API_KEY` for free repository chat and `AUTH_SECRET` for authentication. Configure `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `DATABASE_URL`, and `DIRECT_URL` for GitHub sign-in and saved history. Use a pooled PostgreSQL URL for `DATABASE_URL` and a direct URL for `DIRECT_URL`.

```bash
npm run setup:local -- --check
npm run prisma:deploy
npm run dev
```

Open [http://gitlens-six.vercel.app](http://gitlens-six.vercel.app). The setup check reports missing settings without printing their values. See [local setup](docs/LOCAL_SETUP.md) for more details.

## AI providers

- Set `GEMINI_API_KEY` for free repository chat. The default model is `gemini-3.1-flash-lite`; `GEMINI_CHAT_MODEL` can override it.
- Set `OPENAI_API_KEY` for paid repository chat. `OPENAI_CHAT_MODEL` can override its default model.
- Similar-repository search uses GitHub search and content hashes; it does not require an AI provider key.

## Deploying on Vercel

Import the repository into Vercel and add your production environment variables in the project settings. Set `NEXT_PUBLIC_APP_URL` to the deployed URL and configure the GitHub OAuth callback as `https://your-domain/api/auth/callback/github`. Configure both database URLs; the build runs database migrations. Add any optional integration keys only when their features are needed. Redeploy after changing environment variables.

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
