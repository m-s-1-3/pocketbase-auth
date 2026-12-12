import { PopupBlockedError } from './loginError.js';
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
 * browser allowed no window at all).
 *
 * A new call supersedes a login that is still pending (double click, or the
 * user closed the popup and clicks again): the old request is cancelled with
 * `pb.cancelRequest`, a fresh login starts in the same named popup, and the
 * earlier call's promise follows the newer call's result instead of failing.
 * Cancelling only works while the SDK's auto-cancellation is enabled (the
 * default), not after `pb.autoCancellation(false)`.
 *
 * If the user closes the popup, the promise does NOT settle (the SDK gives no
 * signal for that); a new click supersedes it, or call
 * `pb.cancelRequest(requestKey)` with your own `requestKey` (for example on a
 * timeout) to reject it. Each call uses its own request key, so a login never
 * auto-cancels unrelated requests such as `fetchLoginOptions`.
 */
export function loginWithOAuth2Popup(pb, options = {}) {
    const key = options.requestKey ?? `oauth2-popup-${++keySeq}`;
    const previous = current;
    const attempt = { key, pb, superseded: false, next: null, run: undefined };
    current = attempt;
    if (previous) {
        previous.superseded = true;
        previous.next = attempt;
        previous.pb.cancelRequest(previous.key);
    }
    attempt.run = login(pb, options, key, () => attempt.superseded)
        .catch((err) => {
        if (attempt.superseded && attempt.next)
            return attempt.next.run;
        throw err;
    })
        .finally(() => { if (current === attempt)
        current = null; });
    return attempt.run;
}
async function login(pb, options, requestKey, isSuperseded) {
    const { provider = 'google', collection = 'users', selectAccount = provider === 'google', popupName = 'oauth2-popup', popupFeatures = 'width=520,height=640', } = options;
    let popup = window.open('', popupName, popupFeatures);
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
                if (!popup)
                    throw new PopupBlockedError();
            },
        });
    }
    catch (err) {
        // A superseding attempt reuses the same named window; leave it open.
        if (!isSuperseded())
            popup?.close();
        // The SDK wraps whatever urlCallback throws in a ClientResponseError.
        const cause = err?.originalError;
        if (cause instanceof PopupBlockedError)
            throw cause;
        throw err;
    }
}
