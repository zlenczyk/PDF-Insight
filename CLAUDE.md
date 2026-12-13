# PDF Insight: notes for Claude Code

## Commands

- `npm run dev`: frontend (Vite, http://localhost:5173/PDF-Insight/)
- `npm run worker:dev`: local Worker (http://localhost:8787); needs `npx wrangler login` and `worker/.dev.vars`
- `npm run lint`: ESLint + Prettier (check)
- `npm run typecheck`: TypeScript strict (app, config, Worker)
- `npm test`: Vitest
- `npm run build`: build to `dist/` (needs `VITE_API_URL`)
- `npm run worker:deploy`: deploy the Worker (by hand, not in CI)

## Rules

- **No secrets in the repo or in frontend code.** Workers AI runs through a binding, with no key. `.env*` and `.dev.vars*` are git-ignored (except `*.example`). Anything prefixed `VITE_` ends up in the bundle.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:`, `style:`, `refactor:`), small logical commits.
- `docs/` holds local working notes (excluded via `.git/info/exclude`). Never commit it; describe decisions in README.md or SECURITY.md.
- No `any`, `console.log` or `dangerouslySetInnerHTML`. Code, comments, names, tests and documentation in English; UI text in Polish. Comments only explain "why".
- Structure: `src/components/`, `src/lib/`, `src/api/`, `worker/`. The Zod schema lives only in `src/lib/schema.ts` (the Worker uses it too).
- Deploy the Worker before pushing the frontend when the API contract changes.
