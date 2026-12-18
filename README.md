# Hoprift

Webseite mit Spieleauswahl, Profilen, Favoriten, Freunden und Ranglisten.

## Entwicklung

Mit Node.js 24 und npm im Projektordner ausführen.

```sh
npm ci
npm run dev
```

Die Lobby läuft auf [127.0.0.1:5189](http://127.0.0.1:5189/). Der Vite-Proxy erwartet Better Auth auf Port 5190 und die Hoprift-API auf Port 5191. Für den Integrationstest mit `npm run test:browser` müssen außerdem die geschützten Spiele auf den Ports 5192 und 5193 sowie Microsoft Edge verfügbar sein. Der Test erzeugt ein Testkonto.

## Vercel

Im Repository-Stamm das Framework Vite wählen. Der Build-Befehl ist `npm run build`, das Ausgabeverzeichnis ist `dist`.

`vercel.json` leitet zuerst `/api/auth/*` an Better Auth (Render-Dienst `kern`) und danach die übrigen `/api/*` an `hoprift-api` weiter. Der Vite-Proxy gilt nur lokal. Nach einem Deployment sollte `/api/auth/providers` ein JSON-Array liefern und `/api/me` ohne Anmeldung mit HTTP 401 antworten.

Nach erfolgreicher Startfreigabe öffnet die Lobby Apex Rush auf `https://racing.ahsmus.com/` und Riptide auf `https://shooter.ahsmus.com/` direkt. Diese eigenständigen Versionen erhalten kein Ticket und synchronisieren keine Hoprift-Spielstände. Sobald eine davon den geschützten Spielserver nutzt, den zugehörigen Eintrag in `standaloneOrigins` entfernen.

Andere Spielserver lösen Starttickets per POST an `/hoprift/start` ein. Dienstschlüssel und Datenbankzugang gehören ausschließlich ins Backend.
