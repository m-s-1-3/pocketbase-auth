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
export interface LoginOptions {
    google: boolean;
    password: boolean;
}
/**
 * The server turns Google off without credentials and password login on only
 * for local development; the login page shows what actually works.
 */
export declare function loginOptions(methods: AuthMethodsLike): LoginOptions;
export declare function fetchLoginOptions(pb: PocketBase, collection?: string): Promise<LoginOptions>;
export interface OAuth2PopupOptions {
    /** OAuth2 provider name. Default `google`. */
    provider?: string;
    /** Auth collection. Default `users`. */
    collection?: string;
    /** Always show Google's account chooser. Default `true`. */
    selectAccount?: boolean;
    /** Popup window name. Default `oauth2-popup`. */
    popupName?: string;
    /** Popup window features. Default `width=520,height=640`. */
    popupFeatures?: string;
}
/**
 * Sign in through an OAuth2 provider in a popup.
 *
 * Call this directly from the click handler, before any `await`: the popup is
 * opened synchronously here because Safari blocks popups opened later. The
 * provider URL is put into the popup once PocketBase has it. On failure the
 * popup is closed and the error is rethrown (a `PopupBlockedError` when the
 * browser allowed no window at all).
 */
export declare function loginWithOAuth2Popup(pb: PocketBase, options?: OAuth2PopupOptions): Promise<RecordAuthResponse<RecordModel>>;
