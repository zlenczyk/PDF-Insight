/** Błąd aplikacji z kodem; treść dla użytkownika daje `errorMessage` (messages.ts). */
export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode) {
    super(code);
    this.name = 'AppError';
    this.code = code;
  }
}

export type AppErrorCode =
  | 'FILE_EMPTY'
  | 'FILE_TOO_LARGE'
  | 'FILE_NOT_PDF'
  | 'PDF_PASSWORD'
  | 'PDF_INVALID'
  | 'PDF_NO_TEXT'
  | 'DOC_TOO_LONG';
