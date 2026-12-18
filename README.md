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

Für Anmeldung und Spielstart müssen in Produktion die Pfade `/api/auth/*` an Better Auth und die übrigen `/api/*` an die Hoprift-API weitergeleitet werden. Der Vite-Proxy gilt nur lokal. Die Spielserver müssen POST-Anfragen an `/hoprift/start` für die Einlösung der Starttickets unterstützen. Die Dienste werden separat betrieben. Dienstschlüssel und Datenbankzugang gehören ausschließlich ins Backend.
