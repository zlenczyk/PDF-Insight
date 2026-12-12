# PDF Insight

Aplikacja webowa, która wczytuje plik PDF, tworzy krótkie podsumowanie i zamienia treść w uporządkowane dane JSON.

**Demo:** https://zlenczyk.github.io/PDF-Insight/

## Jak to działa

```
Przeglądarka (React, GitHub Pages)            Cloudflare Worker                 Workers AI
PDF → pdf.js → tekst ze znacznikami stron ──▶  CORS, limity, prompt, schemat ──▶  Gemma 4 26B
wynik ◀── walidacja Zod (+1 ponowna próba) ◀── surowa odpowiedź modelu      ◀──  JSON wg schematu
```

## Funkcje

- Wybór pliku przyciskiem albo przeciągnięciem; walidacja przed wysłaniem czegokolwiek.
- Widok wyniku: podsumowanie, punkty, organizacje i osoby, tabela kwot, daty, słowa kluczowe, ostrzeżenia o instrukcjach dla AI ukrytych w dokumencie, informacja o stronach bez tekstu.
- Podgląd JSON i pobranie pliku `<nazwa>.insight.json`.
- Stany: postęp (z informacją o ponownej próbie), błąd z przyciskiem „Spróbuj ponownie” bez ponownego wyboru pliku, stan pusty. Komunikaty po polsku.
- Historia 10 ostatnich analiz w `localStorage` (tylko w tej przeglądarce): otwieranie, usuwanie wpisu, czyszczenie. Przy odczycie każdy wpis jest walidowany schematem; uszkodzone są pomijane, a przy braku miejsca usuwane są najstarsze.
- Układ od 360 px, obsługa klawiaturą, widoczny focus. Treść z modelu jest renderowana jako tekst (bez `dangerouslySetInnerHTML`).

## Decyzje

- **Workers AI przez binding zamiast zewnętrznego API.** Brief zakłada klucz API w sekretach backendu; tutaj klucza w ogóle nie ma, bo Worker woła model przez binding `AI` na koncie Cloudflare. Nie ma więc klucza, który mógłby trafić do frontendu albo historii gita. Cloudflare nie używa danych do trenowania modeli. Darmowy przydział (10 000 neuronów dziennie) wystarcza na ok. 90 analiz 12-stronicowej umowy, a po wyczerpaniu API zwraca błąd, nie rachunek.
- **Model `@cf/google/gemma-4-26b-a4b-it`** wybrany po pomiarach (Gemma vs Llama 3.3 70B, po 3 powtórzenia na plik): Gemma przeszła wszystkie sprawdzenia, Llama pomijała większość kwot i dat z dłuższego dokumentu. Rozumowanie modelu jest wyłączone (`enable_thinking: false`), bo z nim analiza trwała ponad 90 s.
- **Jeden schemat Zod** (`src/lib/schema.ts`) jest źródłem typów, walidacji i JSON Schema przekazywanego modelowi (`response_format: json_schema`, dekodowanie ograniczone schematem). Z JSON Schema usuwane jest `format` obok `pattern`, bo silnik Workers AI nie przyjmuje obu naraz.
- **Walidacja przed wyświetleniem i 1 ponowna próba.** Gdy odpowiedź nie przechodzi walidacji, aplikacja raz ponawia zapytanie, podając ścieżki błędnych pól (np. `dates.3.date`), potem pokazuje komunikat błędu. Pola `fileName`, `pages` i `pagesWithoutText` uzupełnia przeglądarka, nie model.
- **Ochrona publicznego Workera.** Klucza nie ma, ale endpoint jest publiczny, więc Worker:
  - przyjmuje tylko origin z listy (`ALLOWED_ORIGINS`, CORS także przy błędach);
  - ma limity żądań: 6 na minutę z jednego klienta i 30 na minutę łącznie (binding Rate Limiting); klientem jest adres IPv4 albo pula IPv6 /64, żeby nie dało się obejść limitu zmianą adresu;
  - ma dzienny budżet na klienta (Durable Object `UsageBudget`): szacowany koszt każdego wywołania (ok. 70–670 neuronów) jest rezerwowany przed wywołaniem modelu, maks. 2 500 neuronów dziennie, czyli ok. 15–20 analiz umowy. Bez tego jeden skrypt z podrobionym nagłówkiem `Origin` wyczerpałby dzienny przydział konta (10 000) w ok. 3 minuty;
  - wymaga `application/json`, przerywa odczyt za dużego body (także bez `Content-Length`), sprawdza body (Zod, nieznane pola odrzucane);
  - ma timeout wywołania modelu (40 s).

  Wyczerpany dzienny limit neuronów zwraca osobny kod `DAILY_LIMIT`. Przy ponownej próbie z przeglądarki przychodzą tylko ścieżki pól istniejących w schemacie (np. `dates.3.date`); wiadomość dla modelu składa Worker, więc do promptu nie trafia swobodny tekst spoza dokumentu.

- **PDF czytany w przeglądarce (pdf.js, ładowany dopiero przy pierwszym pliku).** Plik nie opuszcza przeglądarki, do API trafia tylko tekst. Przed odczytem aplikacja sprawdza rozszerzenie, typ MIME, rozmiar (maks. 10 MB) i nagłówek `%PDF-x.y`. Strony z mniej niż 20 znakami tekstu są oznaczane jako „bez warstwy tekstowej”. Skan bez tekstu nie jest wysyłany do AI. Powtarzane nagłówki i stopki stron (np. „Strona 3 z 12”) zostają tylko przy pierwszym wystąpieniu: mniej tokenów, a tytuł i data z nagłówka nie giną.
- **Długie dokumenty.** Pomiar pokazał, że czas zależy od długości odpowiedzi, a nie wejścia (60 tys. znaków: 23 s, 190 tys.: 27 s). Dlatego tekst do 180 tys. znaków idzie w jednym wywołaniu. Dłuższy jest dzielony po granicach stron na maks. 3 części po 100 tys. znaków, analizowane równolegle. Listy są scalane w kodzie (bez duplikatów), a podsumowanie całości daje krótkie wywołanie na streszczeniach części. Równoległe wywołania Workers AI są częściowo kolejkowane, więc taka analiza trwa ok. 40–50 s. Dokument powyżej ok. 300 tys. znaków jest odrzucany z komunikatem.
- **OCR skanów (tesseract.js, w przeglądarce).** PDF w całości bez warstwy tekstowej jest rozpoznawany automatycznie; gdy tekstu brakuje tylko na części stron, wynik ma przycisk „Rozpoznaj tekst ze skanu (OCR)”, który powtarza analizę z rozpoznanym tekstem (maks. 10 stron). tesseract.js jest ładowany dynamicznie dopiero przy OCR, a silnik WASM i dane języków (`pol`, `eng`, ok. 10 MB przy pierwszym użyciu) pobiera z CDN jsDelivr w wersjach przypiętych do pakietu. Strony z OCR mają w tekście znacznik `[page N - OCR]`, a prompt każe brać z nich tylko czytelne wartości. Pomiar: ok. 1,5 s na stronę; skan faktury z analizą 10,5 s.
- **Pola dodatkowe** (brief pozwala dodawać pola): `warnings` (fragmenty dokumentu wyglądające na instrukcje dla AI) i `document.pagesWithoutText` (strony bez warstwy tekstowej).
- **Czas odpowiedzi.** Czas zależy głównie od długości odpowiedzi modelu. Dlatego model zwraca zwarty JSON, listy mają górne limity (np. maks. 15 kwot i 12 dat, wybierane według ważności), a konteksty są krótkie. Nadmiarowe pozycje kod przycina przed walidacją, więc nie powodują odrzucenia odpowiedzi. Na 12-stronicowej umowie skróciło to czas z 26–49 s do 11–29 s.

## Uruchomienie lokalne

Wymagania: Node.js 22.19+ (CI używa Node 24), konto Cloudflare (darmowe) do uruchomienia Workera z modelem.

```bash
npm ci
cp .env.example .env.local                      # VITE_API_URL=http://localhost:8787
cp worker/.dev.vars.example worker/.dev.vars    # ALLOWED_ORIGINS dla localhost
npx wrangler login                              # jednorazowo, logowanie w przeglądarce
npm run worker:dev                              # Worker: http://localhost:8787
npm run dev                                     # aplikacja: http://localhost:5173/PDF-Insight/
```

Lokalny Worker korzysta z prawdziwego modelu w Workers AI (zużywa darmowy przydział neuronów konta).

| Polecenie           | Co robi                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`      | ESLint + Prettier (check)                                                                                                                                                    |
| `npm run typecheck` | TypeScript strict: aplikacja, konfiguracja, Worker                                                                                                                           |
| `npm test`          | Vitest: schemat, liczenie zdań, parsowanie i ponowna próba, walidacja pliku, nagłówki stron, chunking, historia, komunikaty, widok wyniku, walidacja żądań i CORS w Workerze |
| `npm run build`     | build do `dist/` (wymaga `VITE_API_URL`)                                                                                                                                     |

## Zmienne środowiskowe i konfiguracja

| Nazwa                      | Gdzie                                                | Opis                                                |
| -------------------------- | ---------------------------------------------------- | --------------------------------------------------- |
| `VITE_API_URL`             | frontend (`.env.local`, w CI zmienna repozytorium)   | adres Workera; trafia do bundla, więc to nie sekret |
| `MODEL`                    | `worker/wrangler.jsonc`                              | `@cf/google/gemma-4-26b-a4b-it`                     |
| `MAX_TOKENS`               | `worker/wrangler.jsonc`                              | limit długości odpowiedzi modelu (2500)             |
| `MAX_TEXT_CHARS`           | `worker/wrangler.jsonc`                              | maks. długość tekstu w jednym żądaniu (200 000)     |
| `ALLOWED_ORIGINS`          | `worker/wrangler.jsonc`, lokalnie `worker/.dev.vars` | originy dopuszczone przez CORS, po przecinku        |
| `AI`, `RL_IP`, `RL_GLOBAL` | `worker/wrangler.jsonc`                              | bindingi: Workers AI i dwa limity żądań             |

W repozytorium nie ma sekretów; `.env*` i `.dev.vars*` są w `.gitignore` (poza plikami `*.example`).

## Deploy

- **Frontend:** GitHub Actions (`.github/workflows/deploy.yml`) przy każdym pushu do `main`: lint → typecheck → testy → build → GitHub Pages. Wymaga zmiennej repozytorium `VITE_API_URL` i źródła Pages ustawionego na „GitHub Actions”.
- **Worker:** ręcznie, `npm run worker:deploy` (po `wrangler login`). Gdy zmienia się kontrakt API, Worker jest wdrażany przed frontendem.

## Struktura

```
src/components/   widoki: wybór pliku, wynik, JSON, informacja o stronach, historia
src/lib/          schemat Zod, odczyt PDF i OCR, analiza z ponowną próbą i chunkingiem, historia, komunikaty
src/api/          klient HTTP Workera
worker/src/       Worker: CORS, limity, walidacja żądania, prompt, wywołanie modelu
```

## Znane ograniczenia

- **CORS nie chroni przed klientami spoza przeglądarki.** Ktoś może wysłać żądanie z podrobionym nagłówkiem `Origin` (np. curlem). Przed nadużyciem chronią wtedy limity żądań i twardy dzienny limit darmowych neuronów, który nie generuje kosztów. Dozwolony origin `https://zlenczyk.github.io` jest wspólny dla wszystkich stron GitHub Pages tego konta.
- **Limity żądań są przybliżone:** Cloudflare liczy je osobno w każdej lokalizacji i z opóźnieniem. Budżet dzienny na klienta chroni przed jednym atakującym, ale nie przed wieloma adresami naraz (np. botnet); pełną ochronę dałaby dopiero weryfikacja człowieka (Cloudflare Turnstile), czego demo nie ma.
- **Dzienny limit:** 10 000 neuronów to ok. 90 analiz 12-stronicowej umowy dziennie. Jeden klient (IP albo pula IPv6 /64) może zużyć maks. 2 500 szacowanych neuronów dziennie (ok. 15–20 analiz umowy, 2 bardzo długie dokumenty). Po wyczerpaniu aplikacja pokazuje komunikat, a limit odnawia się o 00:00 UTC.
- **Czas odpowiedzi:** typowo 10–30 s, ale czas Workers AI się waha. Ponowna próba po błędnej odpowiedzi albo dokument dłuższy niż 180 tys. znaków (analiza w częściach, ok. 40–50 s) mogą przekroczyć 30 s. Dokumenty powyżej ok. 300 tys. znaków są odrzucane.
- **Prompt injection:** treść dokumentu jest oddzielona od instrukcji, model ma zakaz wykonywania poleceń z dokumentu, wynik przechodzi walidację schematem, a UI pokazuje go jako tekst. Model może jednak ulec dobrze ukrytej instrukcji, a `warnings` to ocena modelu, nie gwarancja.
- **Listy mają limity** (np. 15 kwot, 12 dat, 10 słów kluczowych). W bardzo długich dokumentach nie wszystkie wartości trafią do wyniku.
- **Liczba zdań podsumowania** jest liczona heurystycznie. Prompt wymaga 3–5 zdań, a walidacja odrzuca dopiero wynik poza zakresem 2–7, żeby błędne liczenie skrótów (np. „sp. z o.o.”) nie wywoływało ponownych prób.
- **OCR:** wymaga pobrania ok. 10 MB z CDN jsDelivr przy pierwszym użyciu, obejmuje maks. 10 stron i może mylić znaki (wynik ma ostrzeżenie). OCR nie ma testów w `npm test`; rozpoznawanie i analiza zostały sprawdzone jednorazowym skryptem w Node (render pdf.js, tesseract.js, Worker).
- **Usuwanie nagłówków i stopek** to heurystyka (linie powtarzające się na brzegach co najmniej połowy stron), więc w nietypowych dokumentach może zostawić albo usunąć za dużo.
