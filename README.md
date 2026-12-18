# Hoprift

Webseite mit Spieleauswahl, Spielstatistiken, Profilen, Freunden und Ranglisten.

## Entwicklung

Mit Node.js 24 und npm im Projektordner ausführen.

```sh
npm ci
npm run dev
```

Die Lobby läuft auf [127.0.0.1:5189](http://127.0.0.1:5189/). Der Vite-Proxy erwartet Better Auth auf Port 5190 und die Hoprift-API auf Port 5191. Für den Integrationstest mit `npm run test:browser` müssen außerdem die geschützten Spiele auf den Ports 5192 und 5193 sowie Microsoft Edge verfügbar sein. Der Test erzeugt ein Testkonto.

## UI-Tests

Nach `npm run build` prüft `npm run test:landing` die Navigation, den Katalog und Reflex Rush in Edge. Mit laufendem Entwicklungsserver testet `node account.test.cjs` die Anmeldung und die Profilseiten `#profile`, `#friends` und `#settings`. Beide Tests simulieren die API.

## Vercel

Im Repository-Stamm das Framework Vite wählen. Der Build-Befehl ist `npm run build`, das Ausgabeverzeichnis ist `dist`.

`vercel.json` leitet zuerst `/api/auth/*` an Better Auth (Render-Dienst `kern`) und danach die übrigen `/api/*` an `hoprift-api` weiter. Der Vite-Proxy gilt nur lokal. Nach einem Deployment sollte `/api/auth/providers` ein JSON-Array liefern und `/api/me` ohne Anmeldung mit HTTP 401 antworten.

Die Lobby sendet das einmalige Startticket per POST an `/hoprift/start` auf der jeweiligen Spiel-Domain. Die Middleware von `racing.ahsmus.com` und `shooter.ahsmus.com` löst es serverseitig ein und prüft die Spielsitzung bei jedem Zugriff gegen die API. Die Spiele prüfen zusätzlich alle 30 Sekunden, ob die Sitzung noch gültig ist. Spielstände der öffentlichen Versionen bleiben lokal.

Die Produktionsvariable `APEX_KEY` im Racing-Projekt bzw. `RIPTIDE_KEY` im Shooter-Projekt muss zum jeweiligen Schlüssel der Render-API passen. Diese Werte dürfen kein `VITE_`-Präfix haben. Die Startanfrage muss von `https://hoprift.ahsmus.com` kommen.
