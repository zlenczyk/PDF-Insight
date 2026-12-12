import { ApiError } from '../api/client';
import { InvalidAiResponseError } from './analyze';
import { AppError } from './errors';
import { MAX_FILE_BYTES } from './validateFile';

const MESSAGES: Record<string, string> = {
  FILE_NOT_PDF: 'To nie jest plik PDF. Wybierz plik z rozszerzeniem .pdf.',
  FILE_EMPTY: 'Plik jest pusty.',
  FILE_TOO_LARGE: `Plik jest za duży. Maksymalny rozmiar to ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
  PDF_PASSWORD: 'Plik jest zabezpieczony hasłem. Usuń hasło i spróbuj ponownie.',
  PDF_INVALID: 'Nie udało się odczytać pliku. Plik PDF może być uszkodzony.',
  PDF_NO_TEXT:
    'Plik nie zawiera warstwy tekstowej (to prawdopodobnie skan), więc nie ma czego analizować.',
  DOC_TOO_LONG:
    'Dokument jest za długi do analizy (maks. ok. 300 tys. znaków tekstu, czyli ok. 150 stron).',
  TIMEOUT: 'Analiza trwała zbyt długo. Spróbuj ponownie.',
  NETWORK: 'Brak połączenia z serwerem analizy. Sprawdź internet i spróbuj ponownie.',
  CONFIG: 'Aplikacja nie ma skonfigurowanego adresu API.',
  RATE_LIMITED: 'Zbyt wiele analiz w krótkim czasie. Odczekaj minutę i spróbuj ponownie.',
  DAILY_LIMIT: 'Wyczerpano dzienny limit analiz w darmowym planie. Spróbuj jutro.',
  PAYLOAD_TOO_LARGE: 'Dokument zawiera za dużo tekstu do analizy.',
  AI_TIMEOUT: 'Model AI nie odpowiedział na czas. Spróbuj ponownie.',
  AI_ERROR: 'Usługa AI zwróciła błąd. Spróbuj ponownie za chwilę.',
  INVALID_AI_RESPONSE:
    'Model AI zwrócił niepoprawną odpowiedź także przy drugiej próbie. Spróbuj ponownie.',
};

const FALLBACK = 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie.';

/** Zamienia błąd na komunikat po polsku. Nie pokazuje surowych treści błędów użytkownikowi. */
export function errorMessage(e: unknown): string {
  if (e instanceof AppError || e instanceof ApiError) return MESSAGES[e.code] ?? FALLBACK;
  if (e instanceof InvalidAiResponseError) return MESSAGES.INVALID_AI_RESPONSE ?? FALLBACK;
  return FALLBACK;
}

/** Czy ponowienie tego samego pliku ma sens (błędy sieci/AI tak, zły plik nie). */
export function isRetryable(e: unknown): boolean {
  if (e instanceof AppError) return false;
  if (e instanceof ApiError)
    return !['CONFIG', 'PAYLOAD_TOO_LARGE', 'DAILY_LIMIT'].includes(e.code);
  return true;
}
