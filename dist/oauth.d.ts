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
    /**
     * Aborts a pending login (for example when the user closed the popup and
     * you detect it, or on your own timeout). The request is cancelled with
     * `pb.cancelRequest`, the popup is closed and the promise rejects with
     * `signal.reason`. The promise rejects even with
     * `pb.autoCancellation(false)`. An already aborted signal rejects at once
     * without opening a popup. A signal of a superseded attempt is ignored.
     */
    signal?: AbortSignal;
    /**
     * Rejects with a `TimeoutError` (`DOMException`) and cancels the login
     * after this many milliseconds. Same behaviour as `signal`.
     */
    timeoutMs?: number;
}
type AuthResult = RecordAuthResponse<RecordModel>;
/**
 * Sign in through an OAuth2 provider in a popup.
 *
 * Call this directly from the click handler, before any `await`: the popup is
 * opened synchronously here because Safari blocks popups opened later. The
 * provider URL is put into the popup once PocketBase has it. On failure the
 * popup is closed and the error is rethrown (a `PopupBlockedError` when the
 * browser allowed no window at all, a `PopupClosedError` when the user closed
 * the blank popup before the provider URL arrived).
 *
 * A new call supersedes a login that is still pending (double click, or the
 * user closed the popup and clicks again): the old request is cancelled with
 * `pb.cancelRequest`, a fresh login starts in the same named popup, and the
 * earlier call's promise follows the newer call's result instead of failing.
 * The old request is cancelled so the SDK drops its realtime subscription;
 * with `pb.autoCancellation(false)` that connection stays open until it ends
 * on its own, but the earlier promise still settles with the newer result.
 *
 * If the user closes the popup, the promise does NOT settle (the SDK gives no
 * signal for that); a new click supersedes it. To bound the wait pass
 * `timeoutMs` and/or an `AbortSignal` (`signal`): on timeout or abort the
 * request is cancelled, the popup closed and the promise rejects, even with
 * `pb.autoCancellation(false)`. Each call uses its own request key (or your
 * `requestKey`), so a login never auto-cancels unrelated requests such as
 * `fetchLoginOptions`.
 */
export declare function loginWithOAuth2Popup(pb: PocketBase, options?: OAuth2PopupOptions): Promise<AuthResult>;
export {};
