import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClientResponseError } from 'pocketbase';
import {
  withAccountChooser, loginOptions, fetchLoginOptions, loginWithOAuth2Popup,
  loginErrorMessage, PopupBlockedError, POPUP_BLOCKED_MESSAGE,
} from '../src/index';

type Popup = { location: { href: string }; closed: boolean; close(): void };
const newPopup = (): Popup => ({ location: { href: '' }, closed: false, close() { this.closed = true; } });

function fakeWindow(results: (Popup | null)[]) {
  const calls: unknown[][] = [];
  (globalThis as any).window = {
    open: (...args: unknown[]) => { calls.push(args); return results.shift() ?? null; },
  };
  return calls;
}

// pb whose authWithOAuth2 hands out a URL, then resolves or rejects.
function fakePb(opts: { fail?: unknown; log?: string[] } = {}) {
  const seen: any = {};
  const pb = {
    collection: (name: string) => {
      seen.collection = name;
      return {
        listAuthMethods: async () => ({ password: { enabled: false }, oauth2: { enabled: true, providers: [{ name: 'google' }] } }),
        authWithOAuth2: async (cfg: any) => {
          opts.log?.push('auth');
          seen.provider = cfg.provider;
          try {
            await cfg.urlCallback('https://accounts.google.com/o/oauth2/auth?client_id=x');
          } catch (e) {
            // like the real SDK: wraps whatever urlCallback threw
            throw new ClientResponseError({ status: 0, originalError: e });
          }
          if (opts.fail) throw opts.fail;
          return { token: 't', record: { id: 'r' } };
        },
      };
    },
  };
  return { pb: pb as any, seen };
}

test('withAccountChooser sets prompt=select_account and keeps other params', () => {
  const url = new URL(withAccountChooser('https://a.test/auth?client_id=x&prompt=none'));
  assert.equal(url.searchParams.get('prompt'), 'select_account');
  assert.equal(url.searchParams.get('client_id'), 'x');
});

test('loginOptions maps auth methods', () => {
  const m = (g: boolean, p: boolean, name = 'google') =>
    ({ password: { enabled: p }, oauth2: { enabled: g, providers: [{ name }] } });
  assert.deepEqual(loginOptions(m(true, false)), { google: true, password: false });
  assert.deepEqual(loginOptions(m(true, true)), { google: true, password: true });
  assert.deepEqual(loginOptions(m(false, false)), { google: false, password: false });
  assert.deepEqual(loginOptions(m(true, false, 'github')), { google: false, password: false });
});

test('fetchLoginOptions reads the given collection', async () => {
  const { pb, seen } = fakePb();
  assert.deepEqual(await fetchLoginOptions(pb, 'drivers'), { google: true, password: false });
  assert.equal(seen.collection, 'drivers');
});

test('popup is opened synchronously, before pb is touched', async () => {
  const log: string[] = [];
  fakeWindow([newPopup()]);
  (globalThis as any).window.open = () => { log.push('open'); return newPopup(); };
  const { pb } = fakePb({ log });
  const p = loginWithOAuth2Popup(pb);
  // still in the same tick as the call: no await has happened before open
  assert.equal(log[0], 'open');
  await p;
  assert.deepEqual(log, ['open', 'auth']);
});

test('url is set in the popup with prompt=select_account and defaults apply', async () => {
  const popup = newPopup();
  const calls = fakeWindow([popup]);
  const { pb, seen } = fakePb();
  const res = await loginWithOAuth2Popup(pb);
  assert.deepEqual(calls[0], ['', 'oauth2-popup', 'width=520,height=640']);
  assert.equal(new URL(popup.location.href).searchParams.get('prompt'), 'select_account');
  assert.equal(seen.provider, 'google');
  assert.equal(seen.collection, 'users');
  assert.equal(res.token, 't');
  assert.equal(popup.closed, false);
});

test('selectAccount=false leaves the url alone; custom options are used', async () => {
  const popup = newPopup();
  const calls = fakeWindow([popup]);
  const { pb, seen } = fakePb();
  await loginWithOAuth2Popup(pb, { selectAccount: false, provider: 'github', collection: 'staff', popupName: 'x', popupFeatures: 'width=1' });
  assert.equal(popup.location.href, 'https://accounts.google.com/o/oauth2/auth?client_id=x');
  assert.deepEqual(calls[0], ['', 'x', 'width=1']);
  assert.equal(seen.provider, 'github');
  assert.equal(seen.collection, 'staff');
});

test('popup is closed and the error rethrown on failure', async () => {
  const popup = newPopup();
  fakeWindow([popup]);
  const boom = Object.assign(new Error('x'), { status: 403 });
  await assert.rejects(loginWithOAuth2Popup(fakePb({ fail: boom }).pb), (e) => e === boom);
  assert.equal(popup.closed, true);
});

test('falls back to a second window.open when the empty popup was blocked', async () => {
  const second = newPopup();
  const calls = fakeWindow([null, second]);
  await loginWithOAuth2Popup(fakePb().pb);
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[1][0] as string).searchParams.get('prompt'), 'select_account');
});

test('throws PopupBlockedError when no window can be opened', async () => {
  fakeWindow([null, null]);
  await assert.rejects(loginWithOAuth2Popup(fakePb().pb), PopupBlockedError);
  fakeWindow([null, null]);
  await assert.rejects(loginWithOAuth2Popup(fakePb().pb), (e) => e instanceof PopupBlockedError);
});

test('error texts', () => {
  assert.equal(loginErrorMessage('google', 403), 'Diese Adresse ist nicht freigeschaltet.');
  assert.equal(loginErrorMessage('password', 403), 'Diese Adresse ist nicht freigeschaltet.');
  assert.equal(loginErrorMessage('password', 400), 'E-Mail oder Passwort ist falsch.');
  assert.equal(loginErrorMessage('google', 400), 'Anmeldung fehlgeschlagen.');
  assert.equal(loginErrorMessage('google'), 'Anmeldung fehlgeschlagen.');
  assert.match(POPUP_BLOCKED_MESSAGE, /blockiert/);
});
