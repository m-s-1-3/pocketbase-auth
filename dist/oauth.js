import { PopupBlockedError, PopupClosedError } from './loginError.js';
/** Google picks the browser's active account unless asked otherwise. */
export function withAccountChooser(authUrl) {
    const url = new URL(authUrl);
    url.searchParams.set('prompt', 'select_account');
    return url.toString();
}
/**
 * The server turns Google off without credentials and password login on only
 * for local development; the login page shows what actually works.
 */
export function loginOptions(methods) {
    return {
        google: methods.oauth2.enabled && methods.oauth2.providers.some((p) => p.name === 'google'),
        password: methods.password.enabled,
    };
}
export async function fetchLoginOptions(pb, collection = 'users') {
    return loginOptions(await pb.collection(collection).listAuthMethods());
}
let current = null;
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
export function loginWithOAuth2Popup(pb, options = {}) {
    const { signal, timeoutMs } = options;
    if (signal?.aborted)
        return Promise.reject(signal.reason);
    const previous = current;
    let supersede;
    let fail;
    const supersededBy = new Promise((resolve) => { supersede = resolve; });
    const failed = new Promise((_, reject) => { fail = reject; });
    const attempt = {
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
        if (attempt.superseded)
            return supersededBy;
        throw err;
    });
    let timer;
    // An abort of a superseded attempt must not touch the newer one, which may
    // share the same requestKey.
    const abort = (reason) => {
        if (attempt.superseded || attempt.done)
            return;
        attempt.done = true;
        fail(reason);
        attempt.popup?.close();
        pb.cancelRequest(attempt.key);
    };
    const onAbort = () => abort(signal?.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (timeoutMs !== undefined) {
        timer = setTimeout(() => abort(new DOMException(`OAuth2 login timed out after ${timeoutMs} ms`, 'TimeoutError')), timeoutMs);
    }
    const run = Promise.race([ownLogin, supersededBy, failed])
        .finally(() => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (current === attempt)
            current = null;
    });
    if (previous) {
        previous.supersede(run);
        // Same-named windows are reused by the new attempt; others would be orphaned.
        if (previous.popupName !== attempt.popupName)
            previous.popup?.close();
    }
    return run;
}
async function login(pb, options, attempt) {
    const { provider = 'google', collection = 'users', selectAccount = provider === 'google', popupFeatures = 'width=520,height=640', } = options;
    const { key: requestKey, popupName } = attempt;
    attempt.popup = window.open('', popupName, popupFeatures);
    try {
        return await pb.collection(collection).authWithOAuth2({
            provider,
            requestKey,
            urlCallback: (url) => {
                // An abandoned, aborted or settled attempt must not steer the window
                // a newer one uses (the SDK may still call this after a cancel).
                if (attempt.superseded || attempt.done || current !== attempt)
                    return;
                const target = selectAccount ? withAccountChooser(url) : url;
                if (attempt.popup) {
                    // `closed` is reliable here: the popup is still the same-origin blank
                    // window. A second window.open would run outside the click and be
                    // blocked, so a closed popup ends the attempt.
                    if (attempt.popup.closed)
                        throw new PopupClosedError();
                    attempt.popup.location.href = target;
                    return;
                }
                // The empty popup was blocked; try once more, now that the URL is known.
                attempt.popup = window.open(target, popupName, popupFeatures);
                if (!attempt.popup)
                    throw new PopupBlockedError();
            },
        });
    }
    catch (err) {
        // A superseding attempt reuses the same named window; leave it open.
        if (!attempt.superseded)
            attempt.popup?.close();
        // The SDK wraps whatever urlCallback throws in a ClientResponseError.
        const cause = err?.originalError;
        if (cause instanceof PopupClosedError && !attempt.superseded)
            pb.cancelRequest(requestKey);
        if (cause instanceof PopupBlockedError || cause instanceof PopupClosedError)
            throw cause;
        throw err;
    }
}
