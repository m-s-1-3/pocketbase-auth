# Audit report branch-fix-review-findings - 2026-12-12

Generated: 2026-12-12T21:59:34Z
Gate: pass
Scope: branch - Range: a805e2333207..6d97962e77f5
Target: 6d97962e77f54ce0c1cc80b3b1187a5729f468b0
Baseline: none
## Dismissed high/secret findings

Dismissed or downgraded by the security-auditor. Each row blocks the gate until the user accepts it in docs/audit/accepted.md.

| ID | Source | Scanner severity | Reason |
|---|---|---|---|
| (none) | | | |

## Security findings

| ID | Severity | Status | Delta | File | Finding | Recommendation |
|---|---|---|---|---|---|---|
| (none) | | | | | | |

## Dismissed scanner findings

| ID | Reason |
|---|---|
| (none) | |

## Lead review

Recommendations, never blocking.

Run: 6d97962e77f5-361e369d

### Summary

Der Branch macht das Popup-Login robust gegen Doppelklicks und erneute Aufrufe. Jeder Aufruf bekommt einen eigenen `requestKey`, ein noch laufender Aufruf wird abgelöst, und `selectAccount` gilt nur für `google`. Alle heiklen Randfälle sind mit Tests abgedeckt (späte Callbacks, fester `requestKey`, wirkungsloses `cancelRequest`). Der Code in `src/` ist identisch mit dem Stand, der im v0.1.0-Review (008079c) geprüft wurde. Der letzte Commit fügt nur den Audit-Bericht hinzu, deshalb sind alle Empfehlungen von dort noch offen. Neu dazu kommt, dass ein abgelöster Aufruf das Ergebnis einer anderen `pb`-Instanz oder Collection übernimmt. Im Repo gibt es weder `AGENTS.md` noch `CLAUDE.md`, geprüft wurde deshalb gegen die globalen Regeln. Für den Stack `node` gibt es keine Checkliste. Als Erstes sollte `urlCallback` ein vom Nutzer geschlossenes Popup erkennen.

### Recommendations

| ID | Category | Priority | File | Recommendation |
|---|---|---|---|---|
| review-7067b99133 | implementation | should | src/oauth.ts:153 | **Wo:** `urlCallback`. **Was:** Der Callback prüft nur `if (attempt.popup)`, aber nicht `attempt.popup.closed`. Schließt der Nutzer das leere Popup, bevor PocketBase die Provider-URL liefert (langsames Netz, Realtime-Connect), geht `location.href = target` ins Leere. **Warum:** Das Promise bleibt dann ohne Fehler für immer offen. **Wie:** Die Bedingung auf `attempt.popup && !attempt.popup.closed` erweitern, sonst in den vorhandenen zweiten `window.open`-Zweig gehen (der wirft bei Blockade `PopupBlockedError`). Dazu einen Test schreiben, bei dem das Popup vor dem Callback `closed: true` hat. |
| review-416929af60 | implementation | should | src/oauth.ts:128 | **Wo:** `previous.supersede(run)`. **Was:** Ein abgelöster Aufruf löst mit dem Ergebnis des neuen Aufrufs auf, auch wenn der neue eine andere `pb`-Instanz, einen anderen Provider oder eine andere Collection nutzt. README und Test (`superseding works across different pb instances`) erklären das ausdrücklich zum Ziel. **Warum:** Der erste Handler bekommt dann ein „Erfolgreich“ mit einem Record, der nicht in seinem `pb.authStore` steckt oder aus einer fremden Collection kommt, etwa `users` statt `admins`. Daraus kann er falsch weiterleiten oder Rechte falsch ableiten. **Wie:** Nur übernehmen, wenn `pb`, `collection` und `provider` gleich sind. Sonst den alten Aufruf mit einem eigenen `LoginSupersededError` ablehnen, den die App stumm ignorieren kann. |
| review-d006320e15 | implementation | should | src/oauth.ts:89 | **Wo:** JSDoc und README zum geschlossenen Popup. **Was:** Ein Login, dessen Popup geschlossen wurde, endet nie. Den Abbruch (eigener `requestKey` plus `pb.cancelRequest` per Timer) muss jede App selbst bauen. **Warum:** Das widerspricht dem Zweck des Pakets: eine Implementierung statt mehrerer Kopien. **Wie:** Eine Option `timeoutMs` oder `signal?: AbortSignal` einführen, die intern `pb.cancelRequest(attempt.key)` auslöst. Den Timer bzw. Listener im `finally` von `run` aufräumen. |
| review-1f0d25d28d | hardcoded | could | src/loginError.ts:20 | **Wo:** `loginErrorMessage` und `POPUP_BLOCKED_MESSAGE`. **Was:** Die Texte sind fest auf Deutsch eingebaut. **Warum:** Eine App mit eigenem i18n-Katalog muss die Zuordnung nachbauen (403 / 400 nur bei Passwort / sonst generisch). **Wie:** Einen optionalen Parameter `texts` anbieten, mit den deutschen Texten als Default, oder zusätzlich einen Fehlerschlüssel exportieren (`'forbidden' \| 'credentials' \| 'generic'`). |
| review-be0e0ae606 | duplication | could | src/oauth.ts:138 | **Wo:** Defaults. **Was:** `'users'` steht in `fetchLoginOptions` (Z. 34) und in `login` (Z. 138), `'oauth2-popup'` in Z. 105, `'width=520,height=640'` in Z. 140, und alle noch einmal in JSDoc und README. **Warum:** Beim nächsten Ändern laufen Code und Doku auseinander. **Wie:** Ein gemeinsames `const DEFAULTS = { provider, collection, popupName, popupFeatures }` anlegen und überall nur daraus lesen. |
| review-e0f482c13f | maintainability | could | src/oauth.ts:29 | **Wo:** `loginOptions`. **Was:** Die Funktion kennt nur `google` und `password`. `loginWithOAuth2Popup` nimmt dagegen jeden `provider` an, und der Branch erweitert `selectAccount` ausdrücklich auf andere Provider. **Warum:** Eine App mit zweitem Provider kann nicht abfragen, ob er aktiv ist. **Wie:** Zusätzlich `oauth2Providers: string[]` zurückgeben. |
| review-29dfe8f83c | maintainability | could | test/auth.test.ts:14 | **Wo:** Test-Setup. **Was:** Die Tests überschreiben `globalThis.window` und hängen am modulweiten `current` (src/oauth.ts:69), ohne beides zurückzusetzen. **Warum:** Bricht ein Supersede-Test mittendrin ab, bleibt `current` gesetzt. Die folgenden Tests scheitern dann mit irreführenden Folgefehlern (unerwartetes `cancelled`, ein Popup, das nicht dazugehört). **Wie:** Ein internes `resetForTests()` exportieren und in `afterEach` aufrufen, `window` per `beforeEach` neu anlegen. |
| review-d4731730ab | maintainability | could | test/dist.test.ts:10 | **Wo:** dist-Check. **Was:** `mkdtempSync` legt bei jedem Lauf ein Temp-Verzeichnis an, das nie gelöscht wird. `readdirSync` vergleicht nur die oberste Ebene. **Warum:** Ein künftiges Unterverzeichnis in `src/` würde nicht verglichen, `dist/` könnte dort also unbemerkt veraltet sein. **Wie:** In `finally` `rmSync(out, { recursive: true, force: true })` aufrufen und `readdirSync(..., { recursive: true })` nutzen. |
| review-93f31bd0b6 | security-smell | could | src/oauth.ts:144 | **Wo:** `window.open('', popupName, popupFeatures)`. **Was:** Das Popup bleibt mit dem Opener verbunden, und alle Aufrufer nutzen denselben Fensternamen. **Warum:** Die Seite im Popup behält über `window.opener` einen Verweis auf die App. PocketBase braucht das nicht, weil das Ergebnis über Realtime kommt. Ausnutzbar ist das nicht belegt. **Wie:** Der Sicherheitsauditor sollte prüfen, ob direkt nach dem Öffnen `attempt.popup.opener = null` gesetzt werden kann. |
| review-f1dbe5167f | implementation | could | src/oauth.ts:8 | **Wo:** `withAccountChooser`. **Was:** Die Funktion überschreibt einen vorhandenen `prompt`-Wert, etwa `consent`. **Warum:** Ein Provider, der `consent` für Refresh-Tokens setzt, verliert diesen Wert. **Wie:** Den vorhandenen Wert um `select_account` ergänzen (durch Leerzeichen getrennt) und `none` gezielt entfernen. |

## Scanners

| Tool | Status | Findings | Note |
|---|---|---|---|
| gitleaks | ran | 0 |  |
| semgrep | ran | 0 |  |
| phpstan | skipped | 0 | not applicable: no phpstan.neon(.dist) |
| composer-audit | skipped | 0 | not applicable: no composer.lock |
| npm-audit | ran | 0 | lockfiles: package-lock.json; against https://registry.npmjs.org/, repository .npmrc ignored |
| osv-scanner | ran | 0 | lockfiles: package-lock.json; not covered: vendored C/C++ code, untracked files |
| dart-analyze | skipped | 0 | not applicable: no pubspec.yaml |
| mcp-pinning | ran | 0 |  |
