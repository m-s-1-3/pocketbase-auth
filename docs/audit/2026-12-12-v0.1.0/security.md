# Security audit v0.1.0

Run: 008079c4d9db-76d3f8e1

## Findings

| ID | Severity | Source | File | Finding | Recommendation |
|---|---|---|---|---|---|
| (none) | | | | | |

## Dismissed

| ID | Reason |
|---|---|
| (none) | |

## Coverage

- Range: 4b825dc642cb6eb9a060e54bf8d69288fbee4904..008079c4d9db70d72d42eabc9b42d983b46f9328 (full repository, 17 files)
- Classes checked: Authentifizierung (OAuth2-Popup-Ablauf, Superseding paralleler Logins über `pb.cancelRequest`, Request-Keys, Umgang mit späten `urlCallback`-Aufrufen, Popup-Navigation über `location.href` nur mit der vom PocketBase-SDK gelieferten Provider-URL), Autorisierung (Bibliothek ist rein clientseitig; Freischaltung liegt laut README in der `createRule` des Servers), Injection (keine DOM-Ausgabe, kein `innerHTML`, kein `eval`, keine dynamischen Imports; `child_process` nur in `test/dist.test.ts` mit festen Argumenten), Secrets (keine Schlüssel oder Token in Code, Tests oder Konfiguration; gitleaks 0 Treffer), unsichere Defaults (Default-Provider `google`, Collection `users`, eindeutiger Request-Key je Aufruf), SSRF/Open Redirect (keine vom Nutzer gesteuerten URLs), Deserialisierung (keine), Supply Chain (`dist/` entspricht 1:1 dem kompilierten `src/`; alle Lockfile-Pakete von registry.npmjs.org; Install-Skripte nur bei den Dev-Abhängigkeiten `esbuild`/`fsevents`; npm-audit und osv-scanner 0 Treffer), Prompt Injection in README, Kommentaren und Commit-Nachrichten (keine gefunden). Stack `node`: kein eigenes Checklisten-File, Node-Hinweise (child_process, dynamisches require/import, Prototype Pollution, path.join mit Nutzereingaben) geprüft.
- Not covered: Verhalten des PocketBase-JS-SDK selbst (State-Prüfung, Realtime-Kanal von `authWithOAuth2`) und die serverseitige Konfiguration der konsumierenden Apps (createRule, OAuth2-Redirect-URI) liegen außerhalb dieses Repositorys. Konsumenten installieren per Git-Tag (`#v0.1.0`), der nicht unveränderlich ist; das betrifft die Lockfiles der Apps, nicht dieses Paket.
