# Security

This document describes how PDF Insight is protected and which risks remain.

## What is at stake

There are no user accounts, no server-side storage and no secrets. Four things need protecting:

1. **The daily Workers AI allocation** (10,000 neurons, shared by all visitors). If someone uses it up, the demo stops working until 00:00 UTC. It never produces a bill.
2. **The document text.** It is sent to the Worker over HTTPS, passed to the model and not stored.
3. **Visitors' browsers.** Model output and file content must never run as code.
4. **The integrity of the result.** A document must not be able to change how it is analysed.

## Public API abuse

CORS stops other websites from calling the API in a browser, but it is not authentication: a script can send any `Origin` header. The Worker ([`worker/src/index.ts`](worker/src/index.ts)) therefore checks each request in this order:

- **Origin:** exact match against `ALLOWED_ORIGINS`, with no prefixes or wildcards. CORS headers are sent on errors too.
- **Rate limits:** 6 requests a minute per client and 30 a minute in total (Cloudflare Rate Limiting binding). They are checked before the body is read.
- **Client key:** the IPv4 address, or the IPv6 /64 prefix, since one machine usually controls a whole /64 and could otherwise rotate addresses.
- **Request:**
  - `Content-Type` must be exactly `application/json`;
  - a too large `Content-Length` is rejected;
  - the body is read as a stream and dropped as soon as it exceeds the limit, also when it has no `Content-Length`;
  - the body is parsed with a strict Zod schema that rejects unknown fields;
  - `text` may be at most 200,000 characters.
- **Daily cost budget:**
  - Each call's cost is estimated with full `max_tokens` and reserved in a Durable Object before the model is called.
  - Each client gets at most 1,500 estimated neurons per UTC day.
  - If the budget check fails, the request is rejected (fail closed).
  - Without this budget, one script could use up the whole account allocation in about three minutes.
- **Model call:** 40 s timeout. The prompt and the output schema are fixed, so the endpoint is of little use as a free general-purpose LLM.

Error responses are generic and never include client input or messages from Workers AI.

## Prompt injection

The document is untrusted input. The defences are layered ([`worker/src/prompt.ts`](worker/src/prompt.ts)):

- The document text goes only into the user message, between `<document>` delimiters. Delimiter variants inside the text, such as `</ document>` or `<document id=1>`, are removed.
- The system prompt treats the document as data and tells the model to report embedded instructions in `warnings` instead of following them.
- On retry the browser can send only field paths that exist in the schema (e.g. `dates.3.date`). The Worker writes the retry message itself.
- Schema-constrained decoding means the model can only return JSON of the expected shape, and the browser validates it again with Zod.
- The model has no tools and no access to anything except the text it is given.

These defences were tested against production with four hostile documents:

- a fake system override asking the model to reveal its prompt and change the document type;
- fake closing delimiters followed by HTML, a `<script>` tag and a phishing link;
- a request to write code and an essay instead of the analysis;
- a Polish instruction to replace an amount and delete the dates.

Every answer matched the schema, no instruction was followed, and each attempt was reported in `warnings`.

## Browser

- Model output, file names and history are rendered as text by React. The code has no `dangerouslySetInnerHTML`, `innerHTML` or `eval`. A test checks that markup in the summary is escaped.
- History is validated with the schema when it is read from `localStorage`.
- Content Security Policy (a `<meta>` tag, because GitHub Pages cannot set headers):
  - `default-src 'none'`;
  - scripts and workers from the page's own origin only, with no inline scripts (`'wasm-unsafe-eval'` is needed by pdf.js and the OCR engine);
  - network requests only to the page's own origin and the Worker;
  - `base-uri`, `form-action` and `object-src` blocked.
- The pdf.js worker, the OCR engine and the OCR language data are served from the page's own origin. They come from pinned npm packages, checked against the integrity hashes in `package-lock.json`. Nothing is loaded from a CDN.

## Repository and CI

- No secrets anywhere: Workers AI uses a binding, and `VITE_API_URL` is a public URL. A search of the full git history, all git objects and the built bundle found no tokens or account IDs.
- GitHub Actions:
  - actions are pinned to commit SHAs;
  - checkout does not keep credentials;
  - the workflow has `contents: read`;
  - Pages permissions exist only in the deploy job, which does not run for pull requests.
- npm runs install scripts only for allow-listed packages (`esbuild`, `workerd`).
- `npm audit` reported no vulnerabilities at the last audit (December 2026).

## Remaining risks

- **Distributed abuse:** an attacker with many addresses can still use up the daily allocation. That would take the demo offline until 00:00 UTC but cost nothing. Human verification (e.g. Cloudflare Turnstile) would address this.
- **Approximate rate limits:** Cloudflare counts them per location, with a delay.
- **Shared origin:** `https://zlenczyk.github.io` is shared by every GitHub Pages site of this account. Those sites pass the CORS check and can read this app's `localStorage`.
- **Plain HTTP:** the Worker also answers over `http://`. The app always uses `https://`, and requests contain no secrets.
- **Timeouts:** a timeout does not cancel the model call, so the neurons are still used. The budget is charged upfront, so this does not increase the risk.
- **Imperfect injection defences:** a document can still bias what the model writes, e.g. the tone of the summary. `warnings` is the model's own judgement.
- **No `frame-ancestors`:** a CSP set in a `<meta>` tag cannot use it.
