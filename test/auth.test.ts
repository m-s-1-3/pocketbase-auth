import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClientResponseError } from 'pocketbase';
import {
  withAccountChooser, loginOptions, fetchLoginOptions, loginWithOAuth2Popup,
  loginErrorMessage, PopupBlockedError, POPUP_BLOCKED_MESSAGE, PopupClosedError, POPUP_CLOSED_MESSAGE,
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
function fakePb(opts: { fail?: unknown; log?: string[]; gates?: (Promise<void> | undefined)[] } = {}) {
  const seen: any = { authCalls: 0, keys: [], cancelled: [] };
  const aborts = new Map<string, (e: unknown) => void>();
  const pb = {
    cancelRequest: (key: string) => {
      seen.cancelled.push(key);
      aborts.get(key)?.(new ClientResponseError({ isAbort: true }));
    },
    collection: (name: string) => {
      seen.collection = name;
      return {
        listAuthMethods: async () => ({ password: { enabled: false }, oauth2: { enabled: true, providers: [{ name: 'google' }] } }),
        authWithOAuth2: async (cfg: any) => {
          opts.log?.push('auth');
          seen.provider = cfg.provider;
          seen.authCalls++;
          const aborted = new Promise<never>((_, rej) => aborts.set(cfg.requestKey, rej));
          aborted.catch(() => {});
          seen.keys.push(cfg.requestKey);
          try {
            await cfg.urlCallback('https://accounts.google.com/o/oauth2/auth?client_id=x');
          } catch (e) {
            // like the real SDK: wraps whatever urlCallback threw
            throw new ClientResponseError(e);
          }
          const gate = opts.gates?.shift();
          if (gate) {
            await Promise.race([gate, aborted]);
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
  fakeWindow([]);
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
  await assert.rejects(loginWithOAuth2Popup(fakePb().pb), (e) => e instanceof PopupBlockedError);
});

test('an SDK-wrapped non-popup error is rethrown as the wrapper, status preserved', async () => {
  fakeWindow([newPopup()]);
  const wrapped = new ClientResponseError({ status: 403, response: { message: 'nope' } });
  await assert.rejects(loginWithOAuth2Popup(fakePb({ fail: wrapped }).pb), (e) => {
    assert.equal(e, wrapped);
    assert.equal((e as ClientResponseError).status, 403);
    return true;
  });
});

test('the fallback window is closed on failure', async () => {
  const second = newPopup();
  fakeWindow([null, second]);
  await assert.rejects(loginWithOAuth2Popup(fakePb({ fail: new Error('x') }).pb));
  assert.equal(second.closed, true);
});

test('selectAccount defaults to false for providers other than google', async () => {
  const popup = newPopup();
  fakeWindow([popup]);
  await loginWithOAuth2Popup(fakePb().pb, { provider: 'github' });
  assert.equal(popup.location.href, 'https://accounts.google.com/o/oauth2/auth?client_id=x');
  const forced = newPopup();
  fakeWindow([forced]);
  await loginWithOAuth2Popup(fakePb().pb, { provider: 'github', selectAccount: true });
  assert.equal(new URL(forced.location.href).searchParams.get('prompt'), 'select_account');
});

test('a new call supersedes a pending login (closed popup) and both follow its result', async () => {
  const popup = newPopup();
  const calls = fakeWindow([popup, popup]);
  const never = new Promise<void>(() => {});
  const { pb, seen } = fakePb({ gates: [never, undefined] });
  const first = loginWithOAuth2Popup(pb);
  const second = loginWithOAuth2Popup(pb);
  const [r1, r2] = await Promise.all([first, second]);
  assert.equal(calls.length, 2);
  assert.equal(seen.authCalls, 2);
  assert.notEqual(seen.keys[0], seen.keys[1]);
  assert.deepEqual(seen.cancelled, [seen.keys[0]]);
  assert.equal(popup.closed, false);
  assert.equal(r1, r2);
  assert.equal(r2.token, 't');
});

test('a superseded attempt follows the newer failure and the newer one closes the popup', async () => {
  const popup = newPopup();
  fakeWindow([popup, popup]);
  const never = new Promise<void>(() => {});
  const boom = new Error('x');
  const { pb } = fakePb({ gates: [never, undefined], fail: boom });
  const first = loginWithOAuth2Popup(pb);
  const second = loginWithOAuth2Popup(pb);
  await assert.rejects(first, (e) => e === boom);
  await assert.rejects(second, (e) => e === boom);
  assert.equal(popup.closed, true);
});

test('superseding works across different pb instances and providers', async () => {
  fakeWindow([newPopup(), newPopup()]);
  const never = new Promise<void>(() => {});
  const a = fakePb({ gates: [never] });
  const b = fakePb();
  const first = loginWithOAuth2Popup(a.pb);
  const second = loginWithOAuth2Popup(b.pb, { provider: 'github' });
  await Promise.all([first, second]);
  assert.equal(a.seen.cancelled.length, 1);
  assert.equal(b.seen.cancelled.length, 0);
});

test('state is cleared after settling: a later call cancels nothing', async () => {
  fakeWindow([newPopup(), newPopup()]);
  const { pb, seen } = fakePb();
  await loginWithOAuth2Popup(pb);
  await loginWithOAuth2Popup(pb);
  assert.deepEqual(seen.cancelled, []);
});

test('the in-flight login is cleared after a failure', async () => {
  fakeWindow([newPopup(), newPopup()]);
  await assert.rejects(loginWithOAuth2Popup(fakePb({ fail: new Error('x') }).pb));
  await loginWithOAuth2Popup(fakePb().pb);
});

test('each call gets a unique requestKey; a custom one is passed through', async () => {
  fakeWindow([newPopup(), newPopup(), newPopup()]);
  const { pb, seen } = fakePb();
  await loginWithOAuth2Popup(pb);
  await loginWithOAuth2Popup(pb);
  await loginWithOAuth2Popup(pb, { requestKey: 'mine' });
  assert.equal(typeof seen.keys[0], 'string');
  assert.ok(seen.keys[0]);
  assert.notEqual(seen.keys[0], seen.keys[1]);
  assert.equal(seen.keys[2], 'mine');
});

test('error texts', () => {
  assert.equal(loginErrorMessage('google', 403), 'Diese Adresse ist nicht freigeschaltet.');
  assert.equal(loginErrorMessage('password', 403), 'Diese Adresse ist nicht freigeschaltet.');
  assert.equal(loginErrorMessage('password', 400), 'E-Mail oder Passwort ist falsch.');
  assert.equal(loginErrorMessage('google', 400), 'Anmeldung fehlgeschlagen.');
  assert.equal(loginErrorMessage('google'), 'Anmeldung fehlgeschlagen.');
  assert.match(POPUP_BLOCKED_MESSAGE, /blockiert/);
});

// pb stub whose login calls urlCallback only when `fire()` is called, and whose cancelRequest is configurable.
function manualPb(onCancel: () => void = () => {}) {
  const pending: { cfg: any; fire: () => void; resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
  const pb = {
    cancelRequest: onCancel,
    collection: () => ({
      authWithOAuth2: (cfg: any) => new Promise((resolve, reject) => {
        const idx = pending.length;
        pending.push({ cfg, resolve, reject, fire: () => cfg.urlCallback(`https://p.test/auth?state=${idx}`) });
      }),
    }),
  };
  return { pb: pb as any, pending };
}

test('a superseded attempt cannot navigate the shared popup late', async () => {
  const hrefs: string[] = [];
  const popup = { closed: false, close() { this.closed = true; }, location: { set href(v: string) { hrefs.push(v); } } };
  const calls: unknown[][] = [];
  (globalThis as any).window = { open: (...a: unknown[]) => { calls.push(a); return popup; } };
  const { pb, pending } = manualPb();
  const first = loginWithOAuth2Popup(pb);
  const second = loginWithOAuth2Popup(pb);
  pending[1].fire();
  pending[0].fire(); // late callback of the abandoned attempt
  assert.equal(hrefs.length, 1);
  assert.match(hrefs[0], /state=1&/);
  assert.equal(calls.length, 2);
  pending[1].resolve({ token: 'new' });
  assert.equal(((await second) as any).token, 'new');
  assert.equal(((await first) as any).token, 'new');
});

test('the superseded promise settles even when cancelRequest does nothing', async () => {
  fakeWindow([newPopup(), newPopup()]);
  const { pb, pending } = manualPb(); // no-op cancel: old login() never settles
  const first = loginWithOAuth2Popup(pb);
  const second = loginWithOAuth2Popup(pb);
  pending[1].resolve({ token: 'new' });
  assert.equal(((await first) as any).token, 'new');
  assert.equal(((await second) as any).token, 'new');
  // late rejection of the abandoned login() must not surface
  pending[0].reject(new Error('late abort'));
  await new Promise((r) => setTimeout(r, 5));
});

test('a different popupName closes the superseded popup, the same name keeps it', async () => {
  const a = newPopup();
  const b = newPopup();
  fakeWindow([a, b]);
  const m = manualPb();
  const first = loginWithOAuth2Popup(m.pb);
  const second = loginWithOAuth2Popup(m.pb, { popupName: 'other' });
  assert.equal(a.closed, true);
  assert.equal(b.closed, false);
  m.pending[1].resolve({ token: 't' });
  await Promise.all([first, second]);
  const c = newPopup();
  fakeWindow([c, c]);
  const m2 = manualPb();
  const third = loginWithOAuth2Popup(m2.pb);
  const fourth = loginWithOAuth2Popup(m2.pb);
  assert.equal(c.closed, false);
  m2.pending[1].resolve({ token: 't' });
  await Promise.all([third, fourth]);
});

test('a fixed requestKey works across a supersede (cancel happens before the new registration)', async () => {
  fakeWindow([newPopup(), newPopup()]);
  // like the SDK: controllers are keyed by requestKey; cancel aborts whatever is registered under it
  const controllers = new Map<string, (e: unknown) => void>();
  const pb = {
    cancelRequest: (key: string) => { controllers.get(key)?.(new ClientResponseError({ isAbort: true })); controllers.delete(key); },
    collection: () => ({
      authWithOAuth2: (cfg: any) => new Promise((resolve, reject) => {
        controllers.get(cfg.requestKey)?.(new ClientResponseError({ isAbort: true })); // SDK auto-cancels same key
        controllers.set(cfg.requestKey, reject);
        setTimeout(() => resolve({ token: 'ok' }), 5);
      }),
    }),
  } as any;
  const first = loginWithOAuth2Popup(pb, { requestKey: 'google-login' });
  const second = loginWithOAuth2Popup(pb, { requestKey: 'google-login' });
  assert.equal(((await second) as any).token, 'ok');
  assert.equal(((await first) as any).token, 'ok');
});

test('a popup closed before the provider URL arrives rejects with PopupClosedError, no second window', async () => {
  const closed = newPopup();
  const calls = fakeWindow([closed, newPopup()]);
  const { pb, pending } = manualPb();
  const cancelled: string[] = [];
  pb.cancelRequest = (k: string) => { cancelled.push(k); };
  const p = loginWithOAuth2Popup(pb, { requestKey: 'kc' });
  closed.closed = true;
  let thrown: unknown;
  try { pending[0].fire(); } catch (e) { thrown = e; }
  assert.ok(thrown instanceof PopupClosedError);
  pending[0].reject(new ClientResponseError(thrown));
  await assert.rejects(p, PopupClosedError);
  assert.equal(calls.length, 1);
  assert.deepEqual(cancelled, ['kc']);
});

test('late urlCallback after abort or timeout does not reopen or hijack a window', async () => {
  for (const mode of ['abort', 'timeout'] as const) {
    const popup = newPopup();
    const calls = fakeWindow([popup, newPopup()]);
    const { pb, pending } = manualPb();
    const ac = new AbortController();
    const p = loginWithOAuth2Popup(pb, mode === 'abort' ? { signal: ac.signal } : { timeoutMs: 5 });
    if (mode === 'abort') ac.abort();
    await assert.rejects(p);
    assert.equal(popup.closed, true);
    pending[0].fire(); // SDK still delivers the URL
    assert.equal(calls.length, 1);
    assert.equal(popup.location.href, '');
  }
});

test('late urlCallback of an aborted attempt does not touch a newer attempt owning the named window', async () => {
  const hrefs: string[] = [];
  const shared = { closed: false, close() { this.closed = true; }, location: { set href(v: string) { hrefs.push(v); } } };
  const calls: unknown[][] = [];
  (globalThis as any).window = { open: (...a: unknown[]) => { calls.push(a); return shared; } };
  const { pb, pending } = manualPb();
  const ac = new AbortController();
  const first = loginWithOAuth2Popup(pb, { signal: ac.signal });
  ac.abort();
  await assert.rejects(first);
  shared.closed = false; // the newer attempt reuses the named window
  const second = loginWithOAuth2Popup(pb);
  pending[0].fire(); // late URL of the aborted attempt
  assert.equal(calls.length, 2);
  assert.deepEqual(hrefs, []);
  pending[1].fire();
  assert.equal(hrefs.length, 1);
  assert.match(hrefs[0], /state=1&/);
  pending[1].resolve({ token: 't' });
  await second;
});

// --- signal / timeoutMs ---

test('an aborting signal cancels the request and rejects, even if cancelRequest does nothing', async () => {
  const popup = newPopup();
  fakeWindow([popup]);
  const cancelled: string[] = [];
  const { pb } = manualPb();
  pb.cancelRequest = (k: string) => { cancelled.push(k); };
  const ac = new AbortController();
  const p = loginWithOAuth2Popup(pb, { signal: ac.signal, requestKey: 'k1' });
  ac.abort();
  await assert.rejects(p, (e: any) => e.name === 'AbortError');
  assert.deepEqual(cancelled, ['k1']);
  assert.equal(popup.closed, true);
});

test('an already aborted signal rejects without opening a popup', async () => {
  const calls = fakeWindow([newPopup()]);
  const { pb } = manualPb();
  const ac = new AbortController();
  ac.abort(new Error('nope'));
  await assert.rejects(loginWithOAuth2Popup(pb, { signal: ac.signal }), /nope/);
  assert.equal(calls.length, 0);
});

test('timeoutMs rejects with a TimeoutError and cancels the request', async () => {
  const popup = newPopup();
  fakeWindow([popup]);
  const cancelled: string[] = [];
  const { pb } = manualPb();
  pb.cancelRequest = (k: string) => { cancelled.push(k); };
  const p = loginWithOAuth2Popup(pb, { timeoutMs: 10, requestKey: 'k2' });
  await assert.rejects(p, (e: any) => e.name === 'TimeoutError');
  assert.deepEqual(cancelled, ['k2']);
  assert.equal(popup.closed, true);
});

test('timer and listener are cleaned up after success', async () => {
  fakeWindow([newPopup()]);
  const { pb, pending } = manualPb();
  const cancelled: string[] = [];
  pb.cancelRequest = (k: string) => { cancelled.push(k); };
  const ac = new AbortController();
  const p = loginWithOAuth2Popup(pb, { signal: ac.signal, timeoutMs: 20 });
  pending[0].resolve({ token: 't' });
  await p;
  ac.abort();
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(cancelled, []);
});

test('aborting the signal of a superseded attempt does not cancel the newer one', async () => {
  fakeWindow([newPopup(), newPopup()]);
  const { pb, pending } = manualPb();
  const cancelled: string[] = [];
  pb.cancelRequest = (k: string) => { cancelled.push(k); };
  const ac = new AbortController();
  const first = loginWithOAuth2Popup(pb, { signal: ac.signal, timeoutMs: 15, requestKey: 'same' });
  const second = loginWithOAuth2Popup(pb, { requestKey: 'same' });
  assert.deepEqual(cancelled, ['same']); // only the supersede cancel
  ac.abort();
  await new Promise((r) => setTimeout(r, 30)); // also outlives the old timer
  assert.deepEqual(cancelled, ['same']);
  pending[1].resolve({ token: 'new' });
  assert.equal(((await second) as any).token, 'new');
  assert.equal(((await first) as any).token, 'new');
});

test('POPUP_CLOSED_MESSAGE is German', () => {
  assert.equal(POPUP_CLOSED_MESSAGE, 'Das Anmeldefenster wurde geschlossen. Bitte erneut anmelden.');
});
