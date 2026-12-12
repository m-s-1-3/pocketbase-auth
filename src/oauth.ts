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

type AuthResult = RecordAuthResponse<RecordModel>;

interface Attempt {
  key: string;
  pb: PocketBase;
  popupName: string;
  popup: Window | null;
  superseded: boolean;
  /** Settles this attempt's outer promise with the newer attempt's result. */
  supersede: (newer: Promise<AuthResult>) => void;
}

let current: Attempt | null = null;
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
 * A new call supersedes a login that is still pending (double click, or the
 * user closed the popup and clicks again): the old request is cancelled with
 * `pb.cancelRequest`, a fresh login starts in the same named popup, and the
 * earlier call's promise follows the newer call's result instead of failing.
 * The old request is cancelled so the SDK drops its realtime subscription;
 * with `pb.autoCancellation(false)` that connection stays open until it ends
 * on its own, but the earlier promise still settles with the newer result.
 *
 * If the user closes the popup, the promise does NOT settle (the SDK gives no
 * signal for that); a new click supersedes it, or call
 * `pb.cancelRequest(requestKey)` with your own `requestKey` (for example on a
 * timeout) to reject it. Each call uses its own request key, so a login never
 * auto-cancels unrelated requests such as `fetchLoginOptions`.
 */
export function loginWithOAuth2Popup(
  pb: PocketBase,
  options: OAuth2PopupOptions = {},
): Promise<AuthResult> {
  const previous = current;
  let supersede!: Attempt['supersede'];
  const supersededBy = new Promise<AuthResult>((resolve) => { supersede = resolve; });
  const attempt: Attempt = {
    key: options.requestKey ?? `oauth2-popup-${++keySeq}`,
    pb,
    popupName: options.popupName ?? 'oauth2-popup',
    popup: null,
    superseded: false,
    supersede,
  };
  current = attempt;
  if (previous) {
    // Cancel before the new login registers its request: with a fixed
    // requestKey the SDK keys its abort controllers by that key, so a later
    // cancel would abort the new request instead of the old one.
    previous.superseded = true;
    previous.pb.cancelRequest(previous.key);
  }
  // login() opens the popup synchronously; a late rejection of an abandoned
  // login() is handled by the race, so it never goes unhandled.
  const ownLogin = login(pb, options, attempt).catch((err) => {
    // The SDK abort caused by superseding must not beat the newer result.
    if (attempt.superseded) return supersededBy;
    throw err;
  });
  const run = Promise.race([ownLogin, supersededBy])
    .finally(() => { if (current === attempt) current = null; });
  if (previous) {
    previous.supersede(run);
    // Same-named windows are reused by the new attempt; others would be orphaned.
    if (previous.popupName !== attempt.popupName) previous.popup?.close();
  }
  return run;
}

async function login(pb: PocketBase, options: OAuth2PopupOptions, attempt: Attempt): Promise<AuthResult> {
  const {
    provider = 'google',
    collection = 'users',
    selectAccount = provider === 'google',
    popupFeatures = 'width=520,height=640',
  } = options;
  const { key: requestKey, popupName } = attempt;

  attempt.popup = window.open('', popupName, popupFeatures);
  try {
    return await pb.collection(collection).authWithOAuth2({
      provider,
      requestKey,
      urlCallback: (url) => {
        // An abandoned attempt must not steer the window a newer one uses.
        if (attempt.superseded) return;
        const target = selectAccount ? withAccountChooser(url) : url;
        if (attempt.popup) {
          attempt.popup.location.href = target;
          return;
        }
        // The empty popup was blocked; try once more, now that the URL is known.
        attempt.popup = window.open(target, popupName, popupFeatures);
        if (!attempt.popup) throw new PopupBlockedError();
      },
    });
  } catch (err) {
    // A superseding attempt reuses the same named window; leave it open.
    if (!attempt.superseded) attempt.popup?.close();
    // The SDK wraps whatever urlCallback throws in a ClientResponseError.
    const cause = (err as { originalError?: unknown } | null)?.originalError;
    if (cause instanceof PopupBlockedError) throw cause;
    throw err;
  }
}
