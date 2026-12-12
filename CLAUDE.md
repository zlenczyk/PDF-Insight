# PDF Insight — notatki dla Claude Code

## Komendy

- `npm run dev`: frontend (Vite, http://localhost:5173/PDF-Insight/)
- `npm run worker:dev`: Worker lokalnie (http://localhost:8787); wymaga `npx wrangler login` i `worker/.dev.vars`
- `npm run lint`: ESLint + Prettier (check)
- `npm run typecheck`: TypeScript strict (app, config, worker)
- `npm test`: Vitest
- `npm run build`: build do `dist/` (wymaga `VITE_API_URL`)
- `npm run worker:deploy`: deploy Workera (ręcznie, nie w CI)

## Zasady

- **Żadnych sekretów w repo ani w kodzie frontendu.** Workers AI działa przez binding, bez klucza. `.env*` i `.dev.vars*` są w `.gitignore` (oprócz `*.example`). Wszystko z prefiksem `VITE_` trafia do bundla.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:`, `style:`, `refactor:`), małe logiczne commity.
- `docs/` to lokalne pliki robocze (wykluczone przez `.git/info/exclude`). Nie commitować; decyzje opisywać w README.
- Brak `any`, `console.log` i `dangerouslySetInnerHTML`. Kod, komentarze, nazwy i testy po angielsku; teksty UI po polsku. Komentarze tylko wyjaśniające „dlaczego”.
- Struktura: `src/components/`, `src/lib/`, `src/api/`, `worker/`. Schemat Zod tylko w `src/lib/schema.ts` (używa go też Worker).
