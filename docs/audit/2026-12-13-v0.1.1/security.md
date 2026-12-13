# Security audit v0.1.1

Run: 2dd642671929-8ab025a4

## Findings

| ID | Severity | Source | File | Finding | Recommendation |
|---|---|---|---|---|---|
| (none) | | | | | |

## Dismissed

| ID | Reason |
|---|---|
| (none) | |

## Coverage

- Range: b6e79224af9bc13e4649e7a844864af8b538c500..2dd642671929d09ba2832ada3cd7b8aec540db1d (13 files)
- Scanner-Befunde: `findings.json` ist leer (gitleaks, semgrep, npm-audit, osv-scanner liefen ohne Treffer); nichts zu bestätigen oder zu verwerfen.
- Geprüfte Klassen: Authentifizierung (OAuth2-Popup-Ablauf: Abbruch per `AbortSignal`/`timeoutMs`, `PopupClosedError`, Supersede-Logik), Übernahme fremder Fenster durch verspätete `urlCallback`-Aufrufe (Guard `attempt.superseded || attempt.done || current !== attempt` verhindert, dass ein abgebrochener Versuch das benannte Popup eines neueren Versuchs umlenkt), Open Redirect (Popup-Ziel stammt ausschließlich aus der PocketBase-SDK-Antwort, nicht aus Nutzereingaben), Injection (keine DOM-/HTML-Ausgabe, kein `eval`, keine dynamischen Importe, kein `child_process`), Secrets (keine Schlüssel oder Token in Code, README, Tests oder `dist/`), unsichere Defaults (keine neuen Defaults mit Sicherheitsbezug; `timeoutMs` und `signal` sind optional), Abhängigkeiten (`package-lock.json` ändert nur die eigene Versionsnummer, keine neuen Pakete, keine Install-Skripte), Lieferkette (`dist/*.js` und `dist/*.d.ts` entsprechen inhaltlich den Änderungen in `src/`, also kein abweichender ausgelieferter Code), Prompt-Injection in README, Kommentaren und Commit-Nachrichten (keine gefunden).
- Nicht abgedeckt: Laufzeitverhalten des PocketBase-SDK nach `cancelRequest` (die Realtime-Subscription `@oauth2` bleibt eventuell bestehen; betrifft nur den eigenen Login des Nutzers, kein Sicherheitsbefund), nicht getestet, weil kein Code ausgeführt wird. Die Server-Seite (PocketBase-Regeln, OAuth2-Redirect-Konfiguration) liegt außerhalb dieses Repos. Für den Stack `node` gibt es keine Checkliste; geprüft wurde nach den Stack-Hinweisen.
