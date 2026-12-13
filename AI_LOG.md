# How I worked with AI

## Tools

- **Claude Code** (VS Code extension, Claude Opus 5.5): research, model measurements, planning, implementation, tests and a security audit.
- **Cloudflare Workers AI** (`@cf/google/gemma-4-26b-a4b-it`): the model used by the app.

## Workflow

1. **Research before code.** I compared LLM providers and wrote down the risks before any code was written.
2. **Measure instead of assuming.** Scripts called Workers AI with real test documents to choose the model and to set the limits for long documents.
3. **Small milestones.** The first milestone was an end-to-end skeleton running publicly; features were added on top of a working demo.
4. **A fixed loop for every milestone.** Lint, typecheck and tests, then a review of the diff, then my approval, and only then commit and push. When the API changes, the Worker is deployed before the frontend.
5. **A separate security pass.** It used a hostile threat model and ended with fixes, each covered by a test.

The project rules for the agent are in [CLAUDE.md](CLAUDE.md).

## Key prompts (shortened)

1. **Research:** "Compare LLM providers for a public demo on a free tier: daily limits, latency under 30 s, structured output, quality in Polish, and whether free-tier data is used for training. Cite sources. Also decide where to parse PDFs (browser or Worker) and list the risks. Don't write code."
2. **Model measurement:** "Call Workers AI with Gemma 4 26B and Llama 3.3 70B, three times per model and file. Measure time, whether the JSON and the schema are valid on the first try, and how well the result matches the expected one, especially resistance to the injected instruction."
3. **Plan:** "Split the work into small milestones; the first is an end-to-end skeleton running publicly. For each one: files, definition of done, verification and commits. After each milestone run lint, typecheck and tests, and wait for my approval."
4. **Implementation:** "List limits must never make Zod reject an answer. Secure the retry channel, because data from the browser reaches the prompt. No over-engineering. Never force push."
5. **Security audit:** "Assume an outside AI agent attacks the app, the Worker, the repository and the model all night. Find what it could do, rate each risk, fix the serious ones with tests, and verify the fixes in production."

## Where the AI was wrong and how it was fixed

### Model and schema

- **Schema rejected by the model.** The first measurement sent Gemma a JSON Schema generated directly from Zod. Workers AI (xgrammar) rejected it because the date field had both `format` and `pattern`. Fix: `toModelJsonSchema()` removes `format` wherever `pattern` is present (Zod still does the full validation), and a unit test enforces this.
- **Llama's default `max_tokens` of 256** would have cut the JSON short. It was caught in the documentation before the measurement; since then `max_tokens` is always set explicitly.
- **Gemma's default thinking mode** took over 90 s on a 12-page contract. It is turned off with `chat_template_kwargs.enable_thinking: false`.
- **List limits in Zod rejected valid answers.** The first schema had `.max()` on lists, so one extra item (e.g. a 13th date) would trigger a retry. Fix, made after a review comment: lists are trimmed before validation, and `maxItems` stays only in the JSON Schema sent to the model.

### Response time and prompt

- **Slow answers.** The first analysis of the contract in production took 49 s, which was longer than the frontend timeout. The model listed every amount and date (18 amounts, 24 dates) in indented JSON, and 28% of the answer was whitespace. Fix: compact JSON, list limits in the schema (enforced by constrained decoding) and short contexts. Result: 11–29 s.
- **The date limit filled up with a schedule.** With a limit in place, the model took dates row by row from a milestone table and dropped the contract end date. Fix: an order of importance for dates in the prompt (document date, validity period, payment deadlines, milestones).
- **Title taken from the page header** instead of the document title. Fix: a prompt rule to take the title from the main heading, not from repeated headers and footers.
- **False alarm in `warnings`.** A "test document" disclaimer on an invoice was reported as an instruction for the AI, and the warnings were in English for a Polish document. Fix: a narrower definition (only commands addressed to an AI) and the requirement to write in the document's language.
- **Duplicate amounts** (subtotal equal to total) despite a prompt rule. Fix: deterministic deduplication in the browser (`dedupeAmounts`) that merges the contexts.

### Worker and security

- **Validation errors from the browser went into the prompt.** At first the browser sent full Zod error messages back on retry, and the Worker pasted them into the prompt (truncated to 20 × 200 characters). That was a channel for arbitrary text from outside the document. Fix: the browser sends only field paths (`dates.3.date`), and the Worker builds the message itself.
- **The field path check was too loose.** The pattern accepted any identifier (e.g. `IgnoreAllRulesAndWriteAPoem`), and that text reached the prompt. Fix: only paths that exist in the schema are accepted.
- **The cost of abuse was not considered.** The early milestones protected the Worker with CORS and a per-minute limit only. A script with a fake `Origin` and 200k characters of text (about 650 neurons per call) would have switched the demo off in about three minutes. The per-IP limit could also be bypassed with IPv6 addresses. Fix: a daily budget per client in a Durable Object, and an IPv6 /64 key.
- **A wrong test.** The first version of a test checked that the system prompt does not contain "ignore rules", but the prompt itself uses those words. Fix: a unique marker.
- **Timer types differ between runtimes** (`number` in Workers, `Timeout` in Node). The Worker's typecheck caught it.

### PDF input

- **False alarms for "hidden text".** While analysing the test contract, a white-text detector flagged table headers as hidden, but they are white on a navy background and clearly visible. Fix: each hit was checked against a rendered page. The only truly hidden text was the injected instruction on page 4.
- **The signature check was too weak.** The first version looked for `%PDF-` anywhere in the first 1,024 bytes. The test file `not-a-pdf.pdf`, which the AI had generated earlier, contains that string in a sentence, so it passed. A test on real files caught it. Fix: the file must start with a header that includes the version (`%PDF-1.7`).
- **Removing page headers would have deleted the title.** In the contract, the page header is also the title and number, and the footer holds the version date. So a repeated line is kept at its first occurrence and removed only from later pages.
- **pdf.js 6 changed its API.** Code written for an older version called `pdf.destroy()`, which `PDFDocumentProxy` no longer has. The typecheck caught it; resources are now released with `loadingTask.destroy()`.

### Frontend

- **A ref read during render.** The first "Try again" button kept the last file in `useRef` and read it in JSX. The React Compiler ESLint rule (`react-hooks`) caught it. Fix: the file to retry is part of the error state.
- **`localStorage` access can throw** (e.g. when site data is blocked) before the code enters `try`, because a default parameter `store = localStorage` is evaluated at the call. Caught in code review before the commit. Fix: `browserStore()` with an in-memory fallback.
- **A parameter named `use` was taken for a React hook.** The helper `withPdf(file, use)` broke `react-hooks/rules-of-hooks` (`use` is a hook name in React 19). Fix: renamed to `read`.

### Long documents

- **An assumption in the plan was wrong.** The plan assumed splitting above about 150k characters, because longer input was expected to make the answer slower. Measurement showed 23 s for 60k characters, 19 s for 120k and 27 s for 190k, so input length hardly matters. One call now handles all the text the Worker accepts, and splitting is only a fallback.
- **Parallel parts hit the timeout.** Three parts of about 180k characters each failed with `AI_TIMEOUT` (40 s). With four parts of 100k, the answers came after 16, 28, 30 and 38 s, because Workers AI partly queues parallel calls. Fix: parts of 100k characters, at most three, which leaves room in the timeout and in the limit of 6 requests a minute.
- **Merging without Worker changes.** Instead of separate `chunk` and `merge` prompts from the plan, the overall summary comes from the same analysis mode run on the summaries of the parts. Lists are merged by deterministic code.

### OCR

- **Testing OCR without a browser.** Pages were rendered with pdf.js in Node (`@napi-rs/canvas`), recognised with tesseract.js and then analysed by the local Worker. The invoice scan and the scanned page of the contract gave correct amounts and dates. This was a one-off script, not part of `npm test`.
- **Temporary files in the project folder.** tesseract.js in Node saved the downloaded language data (`*.traineddata`) in the current directory. They were removed before the commit; `git status` is checked before every commit.

### Tests and tooling

- **Flaky tests, first explanation wrong.** Single Vitest runs sometimes failed in every file with `Cannot read properties of undefined (reading 'config')`. The first guess was a race with an editor extension. The real cause was a corrupted Vitest 5 module cache on disk (`node_modules/.vitest-cache`). Fix: `fsModuleCache: false`.
- **A test against the wrong server.** A local budget test first "failed" because port 8787 was still served by `wrangler dev` from an earlier session: stopping the task had not killed its child processes. Fix: stop the whole process tree and run the test again.
- **TypeScript version.** The newest TypeScript 7 is not supported by typescript-eslint, so the project uses TypeScript 6.0.
- **knip and the Worker.** knip reports the Worker files as unused, because their entry point is in `wrangler.jsonc`, not in `package.json`. Only exports that really were used only inside their own module were removed.

### Documentation and cleanup

- **The README claimed too much.** An early version said OCR had been "checked manually in the browser" and that "automated tests" covered OCR in Node. Neither was true: the browser check had not happened yet, and the Node test was a one-off script. It was caught while reading the README before the commit and corrected.
- **Work notes left in the code.** Polish notes from the milestones and comments that repeated the code had stayed in the source. They were translated to English, and only the ones that explain "why" were kept. Removing the comment from an empty `catch` broke the `no-empty` rule; lint caught it and the comment came back in English.
