# Security audit branch-fix-review-findings

Run: 6d97962e77f5-361e369d

## Findings

| ID | Severity | Source | File | Finding | Recommendation |
|---|---|---|---|---|---|
| (none) | | | | | |

## Dismissed

| ID | Reason |
|---|---|
| (none) | |

## Coverage

- Range: a805e233320732b8f0f483ef47de9e45806f1d75..6d97962e77f54ce0c1cc80b3b1187a5729f468b0 (15 files)
- Classes checked: Authentifizierung (Superseding laufender Popup-Logins in `src/oauth.ts`/`dist/oauth.js`: `pb.cancelRequest` vor dem Registrieren des neuen Requests, eindeutiger `requestKey` je Aufruf, Ignorieren später `urlCallback`-Aufrufe abgelöster Versuche, damit kein alter Versuch das Fenster des neuen umlenkt; Weitergabe des neueren Ergebnisses an den älteren Promise auch über `pb`-Instanzen und Collections hinweg, rein clientseitig, die Freischaltung bleibt serverseitig in der PocketBase-Regel, daher keine Rechteausweitung), Open Redirect/SSRF (Popup navigiert nur zur vom PocketBase-SDK gelieferten Provider-URL; `withAccountChooser` setzt nur `prompt`), `window.opener` im Popup (Hinweis des Lead-Reviews review-93f31bd0b6 geprüft: im Popup laufen nur Google und die PocketBase-Redirect-Seite, keine angreiferkontrollierte Seite, Reverse Tabnabbing damit nicht ausnutzbar; kein Befund), unsichere Defaults (`selectAccount` jetzt nur für `google` aktiv, kein Sicherheitsbezug), Injection (kein DOM-Schreiben, kein `eval`, keine dynamischen Imports; `execFileSync` nur in `test/dist.test.ts` mit festen Argumenten), Secrets (keine im Diff; gitleaks 0 Treffer), Deserialisierung (keine), Supply Chain (`package.json`: Peer-Range auf `>=0.25 <1` eingeengt, `sideEffects: false`, Skript `build` in `compile` umbenannt, damit Git-Installationen keinen Dev-Build starten; Lockfile im Bereich unverändert; npm-audit und osv-scanner 0 Treffer), `dist/` entspricht laut Diff dem geänderten `src/`, Prompt Injection in README, Kommentaren, Commit-Nachrichten und den mitcommitteten Audit-Berichten unter `docs/audit/2026-12-12-v0.1.0*` (keine gefunden). Stack `node`: keine Checkliste vorgesehen, Node-Hinweise geprüft (child_process, dynamisches require/import, Prototype Pollution, path.join mit Nutzereingaben).
- Not covered: Verhalten des PocketBase-JS-SDK selbst (State-Prüfung, Realtime-Kanal, Abort-Controller je `requestKey`) und die serverseitige Konfiguration der konsumierenden Apps (createRule, OAuth2-Redirect-URI) liegen außerhalb dieses Repositorys. Projektcode und Tests wurden nicht ausgeführt.
