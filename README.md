# @ms/pocketbase-auth

Google (OAuth2) login against PocketBase. **One** framework-agnostic
implementation for every app (Nuxt/Vue, Angular, ...), instead of copies that
drift apart. The only dependency is the `pocketbase` JS SDK (peer dependency,
`>=0.25 <1`); the package ships compiled ESM JavaScript plus `.d.ts` files, so no
build step is needed in the consumer.

## Installation

```json
"@ms/pocketbase-auth": "git+https://github.com/m-s-1-3/pocketbase-auth.git#v0.1.1"
```

## API

All exports come from `@ms/pocketbase-auth`.

| Export | Purpose |
|---|---|
| `withAccountChooser(authUrl: string): string` | sets `prompt=select_account` so Google always shows the account chooser |
| `loginOptions(methods): AvailableLoginMethods` (`{ google: boolean; password: boolean }`) | maps the result of `listAuthMethods()`: Google is on when the OAuth2 provider `google` is enabled, password when password login is enabled |
| `fetchLoginOptions(pb, collection = 'users')` | calls `listAuthMethods()` and maps it with `loginOptions` |
| `loginWithOAuth2Popup(pb, options?)` | popup login, returns PocketBase's auth result; on error closes the popup and rethrows |
| `loginErrorMessage(method: 'google' \| 'password', status?: number): string` | German user-facing text for a failed login (403, 400 with password, otherwise generic) |
| `POPUP_BLOCKED_MESSAGE`, `PopupBlockedError` | German text and error class for a browser that allows no popup at all |
| `POPUP_CLOSED_MESSAGE`, `PopupClosedError` | German text and error class for a popup the user closed before the provider page loaded |

`loginWithOAuth2Popup` options: `provider` (`'google'`), `collection`
(`'users'`), `selectAccount` (`true`), `popupName` (`'oauth2-popup'`),
`popupFeatures` (`'width=520,height=640'`), `requestKey` (unique per call),
`signal` (`AbortSignal`), `timeoutMs`.
`selectAccount` defaults to `true` only for the `google` provider.

A new call supersedes a login that is still pending (double click, or the
user closed the popup and clicks again): the old request is cancelled via
`pb.cancelRequest`, a fresh login starts in the same named popup, and the
earlier call's promise follows the newer call's result (no error shown for the
first handler). This works across `pb` instances, providers and collections.
With `pb.autoCancellation(false)` the old realtime connection stays open
until it ends on its own, but the earlier promise still settles. If the new
call uses a different `popupName`, the old popup is closed.

**Call `loginWithOAuth2Popup` directly from the click handler, before any
`await`.** The popup is opened synchronously because Safari blocks popups
opened after an await. The provider URL is put into the popup as soon as
PocketBase has it. If the empty popup was blocked, a second `window.open` is
tried; if that fails too, a `PopupBlockedError` is thrown.

**If the user closes the popup, the promise does not settle by itself** (the
SDK gives no signal for that), so do not lock the button forever. Clicking
again supersedes it. To bound the wait, pass `timeoutMs` and/or an
`AbortSignal`:

```ts
await loginWithOAuth2Popup(pb, { timeoutMs: 120_000 });       // rejects with a TimeoutError
await loginWithOAuth2Popup(pb, { signal: controller.signal }); // rejects with signal.reason
```

On timeout or abort the request is cancelled with `pb.cancelRequest`, the
popup is closed and the promise rejects, also with
`pb.autoCancellation(false)` (the rejection does not depend on the SDK).
An already aborted signal rejects immediately without opening a popup. The
signal or timer of a superseded attempt is ignored, so it never cancels the
newer login, even when both share a fixed `requestKey`. If the user closes
the still blank popup before PocketBase delivers the provider URL, the
attempt is cancelled and rejects with `PopupClosedError` (show
`POPUP_CLOSED_MESSAGE`); no second window is opened, because that would
happen outside the click and be blocked. Only when the very first
`window.open` returned nothing is a second one tried (`PopupBlockedError` if
that fails too). A late provider URL after an abort, timeout or supersede is
ignored and never opens or navigates a window.

Each call uses its own unique request key (or your `requestKey`, which you can
still pass to `pb.cancelRequest` yourself), so a login never auto-cancels
unrelated requests such as `fetchLoginOptions`.

## Usage

Vue / Nuxt:

```vue
<script setup lang="ts">
import {
  loginWithOAuth2Popup, loginErrorMessage,
  PopupBlockedError, POPUP_BLOCKED_MESSAGE, PopupClosedError, POPUP_CLOSED_MESSAGE,
} from '@ms/pocketbase-auth';

const { $pb } = useNuxtApp();
const error = ref('');

async function loginWithGoogle() {
  error.value = '';
  try {
    await loginWithOAuth2Popup($pb); // first statement of the click handler
    await navigateTo('/');
  } catch (err) {
    error.value = err instanceof PopupBlockedError
      ? POPUP_BLOCKED_MESSAGE
      : err instanceof PopupClosedError
        ? POPUP_CLOSED_MESSAGE
        : loginErrorMessage('google', (err as { status?: number }).status);
  }
}
</script>
```

Angular:

```ts
import {
  loginWithOAuth2Popup, loginErrorMessage,
  PopupBlockedError, POPUP_BLOCKED_MESSAGE, PopupClosedError, POPUP_CLOSED_MESSAGE,
} from '@ms/pocketbase-auth';

async loginWithGoogle() {                 // bound to (click)
  this.error.set('');
  try {
    await loginWithOAuth2Popup(this.pb);  // no await before this line
    await this.router.navigateByUrl('/');
  } catch (err) {
    this.error.set(err instanceof PopupBlockedError
      ? POPUP_BLOCKED_MESSAGE
      : err instanceof PopupClosedError
        ? POPUP_CLOSED_MESSAGE
        : loginErrorMessage('google', (err as { status?: number }).status));
  }
}
```

Show the Google button only when `(await fetchLoginOptions(pb)).google` is true.

## PocketBase server setup

- Enable the Google provider on the auth collection (Collection > Options >
  OAuth2) with the client ID and secret from the Google Cloud console.
- In Google Cloud, add the authorized redirect URI
  `<APP_URL>/api/oauth2-redirect` (the PocketBase base URL).
- Restrict who may sign up through the collection's **createRule**; a new
  Google user is created through that rule, so a rule that matches only
  allowed e-mail addresses answers everyone else with 403, which
  `loginErrorMessage` turns into "Diese Adresse ist nicht freigeschaltet."

## Development

Node commands run in Docker only:

```
docker run --rm -v "$PWD":/app -w /app node:22-alpine sh -c "npm install && npm test && npm run compile"
```

`dist/` is committed so consumers installing from git need no build. After
changing `src/`, run `npm run compile` and commit `dist/`; the test
`test/dist.test.ts` (`npm run check:dist`) fails when `dist/` is stale.

## License

MIT
