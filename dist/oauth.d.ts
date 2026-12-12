import type PocketBase from 'pocketbase';
import type { RecordAuthResponse, RecordModel } from 'pocketbase';
/** Google picks the browser's active account unless asked otherwise. */
export declare function withAccountChooser(authUrl: string): string;
/** The part of PocketBase's `listAuthMethods()` result this package reads. */
export interface AuthMethodsLike {
    password: {
        enabled: boolean;
    };
    oauth2: {
        enabled: boolean;
        providers: {
            name: string;
        }[];
    };
}
export interface AvailableLoginMethods {
    google: boolean;
    password: boolean;
}
/**
 * The server turns Google off without credentials and password login on only
 * for local development; the login page shows what actually works.
 */
export declare function loginOptions(methods: AuthMethodsLike): AvailableLoginMethods;
export declare function fetchLoginOptions(pb: PocketBase, collection?: string): Promise<AvailableLoginMethods>;
export interface OAuth2PopupOptions {
    /** OAuth2 provider name. Default `google`. */
    provider?: string;
    /** Auth collection. Default `users`. */
    collection?: string;
    /** Always show the account chooser. Default `true` for `google`, otherwise `false`. */
    selectAccount?: boolean;
    /** Popup window name. Default `oauth2-popup`. */
    popupName?: string;
    /** Popup window features. Default `width=520,height=640`. */
    popupFeatures?: string;
    /**
     * SDK request key of the login request. Default: a unique key per call, so
     * the login never auto-cancels unrelated requests. Pass your own to abort a
     * pending login with `pb.cancelRequest(key)` (the promise then rejects).
     */
    requestKey?: string;
}
/**
 * Sign in through an OAuth2 provider in a popup.
 *
 * Call this directly from the click handler, before any `await`: the popup is
 * opened synchronously here because Safari blocks popups opened later. The
 * provider URL is put into the popup once PocketBase has it. On failure the
 * popup is closed and the error is rethrown (a `PopupBlockedError` when the
 * browser allowed no window at all).
 *
 * Calling it again while a login is pending (double click) returns the same
 * promise and opens no second popup.
 *
 * If the user closes the popup, the promise does NOT settle (the SDK gives no
 * signal for that). Do not lock your button forever: pass a `requestKey` and
 * call `pb.cancelRequest(requestKey)` (for example on a timeout or when you
 * notice the popup is gone) to reject the promise and let the SDK clean up.
 */
export declare function loginWithOAuth2Popup(pb: PocketBase, options?: OAuth2PopupOptions): Promise<RecordAuthResponse<RecordModel>>;
