# PDF Insight

Aplikacja webowa, która wczytuje plik PDF, tworzy krótkie podsumowanie i zamienia treść w uporządkowane dane JSON.

**Demo:** https://zlenczyk.github.io/PDF-Insight/

> README jest uzupełniane po każdym etapie. Pełna wersja (zrzut ekranu, uruchomienie lokalne, znane ograniczenia) pojawi się na końcu.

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

- **Workers AI przez binding zamiast zewnętrznego API.** Nie ma klucza API, który mógłby trafić do frontendu albo historii gita. Cloudflare nie używa danych do trenowania modeli. Darmowy przydział (10 000 neuronów dziennie) wystarcza na ok. 90 analiz 12-stronicowej umowy, a po wyczerpaniu API zwraca błąd, nie rachunek.
- **Model `@cf/google/gemma-4-26b-a4b-it`** wybrany po pomiarach (Gemma vs Llama 3.3 70B, po 3 powtórzenia na plik): Gemma przeszła wszystkie sprawdzenia, Llama pomijała większość kwot i dat z dłuższego dokumentu. Rozumowanie modelu jest wyłączone (`enable_thinking: false`), bo z nim analiza trwała ponad 90 s.
- **Jeden schemat Zod** (`src/lib/schema.ts`) jest źródłem typów, walidacji i JSON Schema przekazywanego modelowi (`response_format: json_schema`, dekodowanie ograniczone schematem). Z JSON Schema usuwane jest `format` obok `pattern`, bo silnik Workers AI nie przyjmuje obu naraz.
- **Walidacja przed wyświetleniem i 1 ponowna próba.** Gdy odpowiedź nie przechodzi walidacji, aplikacja raz ponawia zapytanie, podając ścieżki błędnych pól (np. `dates.3.date`), potem pokazuje komunikat błędu. Pola `fileName`, `pages` i `pagesWithoutText` uzupełnia przeglądarka, nie model.
- **Ochrona publicznego Workera.** Klucza nie ma, ale endpoint jest publiczny, więc Worker:
  - przyjmuje tylko origin z listy (`ALLOWED_ORIGINS`, CORS także przy błędach);
  - ma limity żądań: 6 na minutę z jednego IP i 30 na minutę łącznie (binding Rate Limiting);
  - wymaga `application/json`, sprawdza rozmiar i body (Zod, nieznane pola odrzucane);
  - ma timeout wywołania modelu (40 s).

  Wyczerpany dzienny limit neuronów zwraca osobny kod `DAILY_LIMIT`. Przy ponownej próbie z przeglądarki przychodzą tylko ścieżki pól sprawdzane wyrażeniem regularnym; wiadomość dla modelu składa Worker, więc do promptu nie trafia swobodny tekst spoza dokumentu.

- **PDF czytany w przeglądarce (pdf.js, ładowany dopiero przy pierwszym pliku).** Plik nie opuszcza przeglądarki, do API trafia tylko tekst. Przed odczytem aplikacja sprawdza rozszerzenie, typ MIME, rozmiar (maks. 10 MB) i nagłówek `%PDF-x.y`. Strony z mniej niż 20 znakami tekstu są oznaczane jako „bez warstwy tekstowej”. Skan bez tekstu nie jest wysyłany do AI. Powtarzane nagłówki i stopki stron (np. „Strona 3 z 12”) zostają tylko przy pierwszym wystąpieniu: mniej tokenów, a tytuł i data z nagłówka nie giną.
- **Długie dokumenty.** Pomiar pokazał, że czas zależy od długości odpowiedzi, a nie wejścia (60 tys. znaków: 23 s, 190 tys.: 27 s). Dlatego tekst do 180 tys. znaków idzie w jednym wywołaniu. Dłuższy jest dzielony po granicach stron na maks. 3 części po 100 tys. znaków, analizowane równolegle. Listy są scalane w kodzie (bez duplikatów), a podsumowanie całości daje krótkie wywołanie na streszczeniach części. Równoległe wywołania Workers AI są częściowo kolejkowane, więc taka analiza trwa ok. 40–50 s. Dokument powyżej ok. 300 tys. znaków jest odrzucany z komunikatem.
- **OCR skanów (tesseract.js, w przeglądarce).** PDF w całości bez warstwy tekstowej jest rozpoznawany automatycznie; gdy tekstu brakuje tylko na części stron, wynik ma przycisk „Rozpoznaj tekst ze skanu (OCR)”, który powtarza analizę z rozpoznanym tekstem (maks. 10 stron). tesseract.js jest ładowany dynamicznie dopiero przy OCR, a silnik WASM i dane języków (`pol`, `eng`, ok. 10 MB przy pierwszym użyciu) pobiera z CDN jsDelivr w wersjach przypiętych do pakietu. Strony z OCR mają w tekście znacznik `[page N - OCR]`, a prompt każe brać z nich tylko czytelne wartości. Pomiar: ok. 1,5 s na stronę; skan faktury z analizą 10,5 s.
- **Pola dodatkowe** (brief pozwala dodawać pola): `warnings` (fragmenty dokumentu wyglądające na instrukcje dla AI) i `document.pagesWithoutText` (strony bez warstwy tekstowej).
- **Czas odpowiedzi.** Czas zależy głównie od długości odpowiedzi modelu. Dlatego model zwraca zwarty JSON, listy mają górne limity (np. maks. 15 kwot i 12 dat, wybierane według ważności), a konteksty są krótkie. Nadmiarowe pozycje kod przycina przed walidacją, więc nie powodują odrzucenia odpowiedzi. Na 12-stronicowej umowie skróciło to czas z 26–49 s do 11–29 s.
