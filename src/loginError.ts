export type LoginMethod = 'google' | 'password';

/** Shown when the browser refuses to open the sign-in window. */
export const POPUP_BLOCKED_MESSAGE =
  'Das Anmeldefenster wurde blockiert. Bitte Pop-ups für diese Seite erlauben.';

/** Thrown by `loginWithOAuth2Popup` when no popup could be opened at all. */
export class PopupBlockedError extends Error {
  constructor() {
    super('The sign-in popup was blocked by the browser.');
    this.name = 'PopupBlockedError';
  }
}

/**
 * The German text for a failed login. 400 means wrong credentials only when
 * the user typed some. For a `PopupBlockedError` use `POPUP_BLOCKED_MESSAGE`.
 */
export function loginErrorMessage(method: LoginMethod, status?: number): string {
  if (status === 403) return 'Diese Adresse ist nicht freigeschaltet.';
  if (status === 400 && method === 'password') return 'E-Mail oder Passwort ist falsch.';
  return 'Anmeldung fehlgeschlagen.';
}
