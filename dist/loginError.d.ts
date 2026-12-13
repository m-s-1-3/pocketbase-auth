export type LoginMethod = 'google' | 'password';
/** Shown when the browser refuses to open the sign-in window. */
export declare const POPUP_BLOCKED_MESSAGE = "Das Anmeldefenster wurde blockiert. Bitte Pop-ups f\u00FCr diese Seite erlauben.";
/** Thrown by `loginWithOAuth2Popup` when no popup could be opened at all. */
export declare class PopupBlockedError extends Error {
    constructor();
}
/** Shown when the user closed the sign-in window before the provider page loaded. */
export declare const POPUP_CLOSED_MESSAGE = "Das Anmeldefenster wurde geschlossen. Bitte erneut anmelden.";
/** Thrown by `loginWithOAuth2Popup` when the popup was closed before the provider URL arrived. */
export declare class PopupClosedError extends Error {
    constructor();
}
/**
 * The German text for a failed login. 400 means wrong credentials only when
 * the user typed some. For a `PopupBlockedError` use `POPUP_BLOCKED_MESSAGE`.
 */
export declare function loginErrorMessage(method: LoginMethod, status?: number): string;
