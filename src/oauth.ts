import type PocketBase from 'pocketbase';
import type { RecordAuthResponse, RecordModel } from 'pocketbase';
import { PopupBlockedError, PopupClosedError } from './loginError.js';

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

interface Attempt {
  key: string;
  pb: PocketBase;
  popupName: string;
  popup: Window | null;
  superseded: boolean;
  /** Set when the attempt was aborted or timed out; late SDK callbacks are ignored. */
  done: boolean;
  /** Settles this attempt's outer promise with the newer attempt's result. */
  supersede: (newer: Promise<AuthResult>) => void;
  /** Rejects this attempt's outer promise (abort / timeout). */
  fail: (reason: unknown) => void;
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
export function loginWithOAuth2Popup(
  pb: PocketBase,
  options: OAuth2PopupOptions = {},
): Promise<AuthResult> {
  const { signal, timeoutMs } = options;
  if (signal?.aborted) return Promise.reject(signal.reason);
  const previous = current;
  let supersede!: Attempt['supersede'];
  let fail!: Attempt['fail'];
  const supersededBy = new Promise<AuthResult>((resolve) => { supersede = resolve; });
  const failed = new Promise<never>((_, reject) => { fail = reject; });
  const attempt: Attempt = {
    key: options.requestKey ?? `oauth2-popup-${++keySeq}`,
    pb,
    popupName: options.popupName ?? 'oauth2-popup',
    popup: null,
    superseded: false,
    done: false,
    supersede,
    fail,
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
  let timer: ReturnType<typeof setTimeout> | undefined;
  // An abort of a superseded attempt must not touch the newer one, which may
  // share the same requestKey.
  const abort = (reason: unknown) => {
    if (attempt.superseded || attempt.done) return;
    attempt.done = true;
    fail(reason);
    attempt.popup?.close();
    pb.cancelRequest(attempt.key);
  };
  const onAbort = () => abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  if (timeoutMs !== undefined) {
    timer = setTimeout(
      () => abort(new DOMException(`OAuth2 login timed out after ${timeoutMs} ms`, 'TimeoutError')),
      timeoutMs,
    );
  }
  const run = Promise.race([ownLogin, supersededBy, failed])
    .finally(() => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (current === attempt) current = null;
    });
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
        // An abandoned, aborted or settled attempt must not steer the window
        // a newer one uses (the SDK may still call this after a cancel).
        if (attempt.superseded || attempt.done || current !== attempt) return;
        const target = selectAccount ? withAccountChooser(url) : url;
        if (attempt.popup) {
          // `closed` is reliable here: the popup is still the same-origin blank
          // window. A second window.open would run outside the click and be
          // blocked, so a closed popup ends the attempt.
          if (attempt.popup.closed) throw new PopupClosedError();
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
    if (cause instanceof PopupClosedError && !attempt.superseded) pb.cancelRequest(requestKey);
    if (cause instanceof PopupBlockedError || cause instanceof PopupClosedError) throw cause;
    throw err;
  }
}
