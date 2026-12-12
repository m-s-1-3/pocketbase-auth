import type PocketBase from 'pocketbase';
import type { RecordAuthResponse, RecordModel } from 'pocketbase';
import { PopupBlockedError } from './loginError.js';

/** Google picks the browser's active account unless asked otherwise. */
export function withAccountChooser(authUrl: string): string {
  const url = new URL(authUrl);
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

/** The part of PocketBase's `listAuthMethods()` result this package reads. */
export interface AuthMethodsLike {
  password: { enabled: boolean };
  oauth2: { enabled: boolean; providers: { name: string }[] };
}

export interface AvailableLoginMethods {
  google: boolean;
  password: boolean;
}

/**
 * The server turns Google off without credentials and password login on only
 * for local development; the login page shows what actually works.
 */
export function loginOptions(methods: AuthMethodsLike): AvailableLoginMethods {
  return {
    google: methods.oauth2.enabled && methods.oauth2.providers.some((p) => p.name === 'google'),
    password: methods.password.enabled,
  };
}

export async function fetchLoginOptions(pb: PocketBase, collection = 'users'): Promise<AvailableLoginMethods> {
  return loginOptions(await pb.collection(collection).listAuthMethods());
}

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

let inFlight: Promise<RecordAuthResponse<RecordModel>> | null = null;
let keySeq = 0;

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
export function loginWithOAuth2Popup(
  pb: PocketBase,
  options: OAuth2PopupOptions = {},
): Promise<RecordAuthResponse<RecordModel>> {
  if (inFlight) return inFlight;
  const run = login(pb, options).finally(() => { inFlight = null; });
  inFlight = run;
  return run;
}

async function login(pb: PocketBase, options: OAuth2PopupOptions): Promise<RecordAuthResponse<RecordModel>> {
  const {
    provider = 'google',
    collection = 'users',
    selectAccount = provider === 'google',
    popupName = 'oauth2-popup',
    popupFeatures = 'width=520,height=640',
    requestKey = `oauth2-popup-${++keySeq}`,
  } = options;

  let popup: Window | null = window.open('', popupName, popupFeatures);
  try {
    return await pb.collection(collection).authWithOAuth2({
      provider,
      requestKey,
      urlCallback: (url) => {
        const target = selectAccount ? withAccountChooser(url) : url;
        if (popup) {
          popup.location.href = target;
          return;
        }
        // The empty popup was blocked; try once more, now that the URL is known.
        popup = window.open(target, popupName, popupFeatures);
        if (!popup) throw new PopupBlockedError();
      },
    });
  } catch (err) {
    popup?.close();
    // The SDK wraps whatever urlCallback throws in a ClientResponseError.
    const cause = (err as { originalError?: unknown } | null)?.originalError;
    if (cause instanceof PopupBlockedError) throw cause;
    throw err;
  }
}
