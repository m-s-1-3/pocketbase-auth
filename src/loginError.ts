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

/** Shown when the user closed the sign-in window before the provider page loaded. */
export const POPUP_CLOSED_MESSAGE = 'Das Anmeldefenster wurde geschlossen. Bitte erneut anmelden.';

/** Thrown by `loginWithOAuth2Popup` when the popup was closed before the provider URL arrived. */
export class PopupClosedError extends Error {
  constructor() {
    super('The sign-in popup was closed before the provider URL arrived.');
    this.name = 'PopupClosedError';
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
