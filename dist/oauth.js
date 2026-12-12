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
/**
 * Sign in through an OAuth2 provider in a popup.
 *
 * Call this directly from the click handler, before any `await`: the popup is
 * opened synchronously here because Safari blocks popups opened later. The
 * provider URL is put into the popup once PocketBase has it. On failure the
 * popup is closed and the error is rethrown (a `PopupBlockedError` when the
 * browser allowed no window at all).
 */
export async function loginWithOAuth2Popup(pb, options = {}) {
    const { provider = 'google', collection = 'users', selectAccount = true, popupName = 'oauth2-popup', popupFeatures = 'width=520,height=640', } = options;
    const popup = window.open('', popupName, popupFeatures);
    try {
        return await pb.collection(collection).authWithOAuth2({
            provider,
            urlCallback: (url) => {
                const target = selectAccount ? withAccountChooser(url) : url;
                if (popup) {
                    popup.location.href = target;
                    return;
                }
                // The empty popup was blocked; try once more, now that the URL is known.
                if (!window.open(target, popupName, popupFeatures))
                    throw new PopupBlockedError();
            },
        });
    }
    catch (err) {
        popup?.close();
        // The SDK wraps whatever urlCallback throws in a ClientResponseError.
        const inner = err;
        const cause = inner?.originalError ?? inner?.cause;
        if (cause instanceof PopupBlockedError)
            throw cause;
        throw err;
    }
}
