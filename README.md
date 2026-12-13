# PDF Insight

[![CI & Deploy](https://github.com/zlenczyk/PDF-Insight/actions/workflows/deploy.yml/badge.svg)](https://github.com/zlenczyk/PDF-Insight/actions/workflows/deploy.yml)

Upload a PDF and get a short summary plus structured data: document type, key points, organisations and people, amounts, dates and keywords. The model's answer is validated against a schema before it is shown, and it can be downloaded as JSON.

**Live demo:** https://zlenczyk.github.io/PDF-Insight/ (the interface is in Polish)

The PDF is read in the browser, and only the extracted text is sent to a Cloudflare Worker, which calls an LLM on Workers AI. The project has no API key at all: the Worker reaches the model through a platform binding.

## Features

- Drag and drop or file picker. File type, PDF signature and size (max. 10 MB) are checked before anything is read.
- Result view with summary, key points, entities, amounts and dates, plus a JSON preview and download.
- Flags fragments of the document that try to instruct an AI (prompt injection) and does not follow them.
- OCR for scanned pages, in the browser. It runs automatically for fully scanned files and on request when only some pages are scans.
- Long documents are split by pages, analysed in parallel and merged.
- The last 10 analyses are kept in `localStorage` and validated again when read.
- Loading, error (with retry) and empty states. Works with the keyboard; the layout works from 360 px wide.

## How it works

```mermaid
flowchart LR
  subgraph Browser["Browser (GitHub Pages)"]
    PDF[PDF] --> Extract["pdf.js, OCR if needed"]
    Validate["Zod validation, 1 retry"] --> View[Result and JSON]
  end
  subgraph Cloudflare
    Worker["Worker: CORS, limits, prompt"] --> AI["Workers AI: Gemma 4 26B"]
  end
  Extract -- "text with page markers" --> Worker
  AI -- "JSON constrained by the schema" --> Worker
  Worker -- "raw model output" --> Validate
```

## Key decisions

- **Workers AI through a binding instead of an external API.** There is no key that could leak into the bundle or the git history. Cloudflare does not train models on this data. When the free allocation (10,000 neurons a day, about 90 analyses of a 12-page contract) runs out, the API returns an error rather than a bill.
- **Model chosen by measurement.** I compared Gemma 4 26B and Llama 3.3 70B, with three runs per test file. Gemma passed every check, while Llama missed most amounts and dates in the longer document. Thinking mode is off because with it one analysis took over 90 s.
- **One Zod schema** ([`src/lib/schema.ts`](src/lib/schema.ts)) is the source of the TypeScript types, the result validation, the Worker's request validation and the JSON Schema for constrained decoding (`response_format: json_schema`).
- **Validate before showing, retry once.** If the answer fails validation, the browser retries once and sends only the paths of the failing fields (e.g. `dates.3.date`). The Worker writes the correction message itself, so no free text from the client reaches the prompt. `fileName`, `pages` and `pagesWithoutText` come from the browser, not from the model.
- **Response time depends on output length, not input length.** 60k characters took 23 s and 190k took 27 s. So the model returns compact JSON, lists have upper limits chosen by importance (e.g. 15 amounts, 12 dates), and extra items are trimmed in code instead of causing a retry. This cut a 12-page contract from 26–49 s to 11–29 s.
- **PDF parsing in the browser.** The file never leaves the device, and the Worker's free plan only has 10 ms of CPU per request. Scans are detected before any API call. Repeated headers and footers are kept only at their first occurrence, so the title in a header is not lost.
- **Long documents.** Up to 180k characters go in a single call. Longer text is split at page boundaries into at most 3 parts of 100k, analysed in parallel; lists are merged and deduplicated in code, and a short extra call writes the overall summary.
- **Everything served from our own origin.** pdf.js, the OCR engine and its language data come from pinned npm packages. They are bundled, or copied in at build time, so the Content Security Policy allows only `'self'` scripts and no CDN.

## Security

The Worker is a public endpoint without authentication, so it relies on several layers of protection:

- an exact origin allow-list;
- rate limits per client and in total;
- a daily cost budget per client, kept in a Durable Object;
- strict request validation;
- a fixed prompt with schema-constrained output.

The browser validates every result and renders it only as text, and the page has a CSP. Four prompt injection documents were tested against production, and the model followed none of them. The threat model, the mitigations and the remaining risks are described in [SECURITY.md](SECURITY.md).

## Known limitations

- **Distributed abuse:** many addresses together could still use up the daily allocation and switch the demo off until 00:00 UTC. Each client can spend at most 1,500 estimated neurons a day, so this needs at least 7 addresses. Human verification (e.g. Turnstile) would close the gap.
- **Response time:** usually 10–30 s. A retry, or a document long enough to be split (40–50 s), can take longer. Documents over about 300k characters are rejected.
- **Truncated lists:** list limits mean that a very long document may not have every value in the result.
- **Prompt injection:** the model can still be influenced in what it writes, and `warnings` reflects the model's own judgement.
- **OCR:** downloads about 10 MB on first use, covers at most 10 pages and can misread characters. It was checked with a one-off Node script; `npm test` does not cover it.
- **Heuristics:** header and footer removal and the summary sentence count are approximate.

## Running locally

Requirements: Node.js 22.19+ and a free Cloudflare account (the local Worker calls the real model and uses the account's free allocation).

```bash
npm ci
cp .env.example .env.local                    # VITE_API_URL=http://localhost:8787
cp worker/.dev.vars.example worker/.dev.vars  # ALLOWED_ORIGINS for localhost
npx wrangler login                            # once
npm run worker:dev                            # Worker: http://localhost:8787
npm run dev                                   # app: http://localhost:5173/PDF-Insight/
```

`npm run lint`, `npm run typecheck` and `npm test` (Vitest, 150 tests) run the same checks as CI. `npm run build` requires `VITE_API_URL`.

**Deploy:** GitHub Actions builds the frontend on every push to `main` (lint → typecheck → tests → build → GitHub Pages). The Worker is deployed by hand with `npm run worker:deploy`, before the frontend whenever the API contract changes.

## Configuration

| Name                       | Where                                               | Purpose                                                     |
| -------------------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| `VITE_API_URL`             | `.env.local`; a repository variable in CI           | Worker URL. It ends up in the bundle, so it is not a secret |
| `MODEL`                    | `worker/wrangler.jsonc`                             | `@cf/google/gemma-4-26b-a4b-it`                             |
| `MAX_TOKENS`               | `worker/wrangler.jsonc`                             | Maximum length of the model's answer (2500)                 |
| `MAX_TEXT_CHARS`           | `worker/wrangler.jsonc`                             | Maximum text length per request (200,000)                   |
| `DAILY_CLIENT_BUDGET`      | `worker/wrangler.jsonc`                             | Estimated neurons per client per UTC day (1500)             |
| `ALLOWED_ORIGINS`          | `worker/wrangler.jsonc`; locally `worker/.dev.vars` | Comma-separated origins allowed by CORS                     |
| `AI`, `RL_IP`, `RL_GLOBAL` | `worker/wrangler.jsonc`                             | Bindings: Workers AI and two rate limits                    |

There are no secrets in the repository. `.env*` and `.dev.vars*` are git-ignored, except the `*.example` files.

## Project structure

```
src/components/   UI: file picker, result view, JSON preview, page notice, history
src/lib/          schema, PDF reading and OCR, analysis with retry and chunking, history, messages
src/api/          HTTP client for the Worker
worker/src/       Worker: CORS, limits, daily budget, request validation, prompt, model call
```

## Built with AI

I built this with Claude Code. [AI_LOG.md](AI_LOG.md) describes how I worked with it and where it got things wrong.
