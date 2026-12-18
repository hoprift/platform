# Hoprift im Überblick

Stand 18.12.2026 laut lokalem Quellcode und Deployment-Konfiguration. Der Live-Betrieb wurde nicht geprüft.

Hoprift verbindet Spieler und Spiele über ein gemeinsames Konto. Das Game SDK bindet die Spiele an die Plattform an. Kern simuliert die Spielwelt, Forma liefert die 3D-Inhalte und Three.js zeichnet die Szene im Browser.

## Aufbau

```mermaid
flowchart TD
    H["Hoprift · Lobby auf Vercel"] -->|/api/auth/*| A["Better Auth · Node.js auf Render"]
    H -->|/api/*| P["Hoprift-API · Rust auf Render"]
    A --> DB[(PostgreSQL)]
    P --> DB
    H -->|Startticket| R["Apex Rush · Racing"]
    H -->|Startticket| S["Riptide · Shooter"]
    R <-->|WebSocket| G["Racing-Gateway · Node.js"]
    G <-->|WebSocket| N["Rennserver · Rust"]
    S <-->|WebSocket| U["Arenaserver · Rust"]
    R & S -->|Sitzung und Spielstand über Middleware| P
    SDK["Hoprift Game SDK"] -.-> H & R & S
    K["Kern · Simulation"] -.-> R & S
    K -.-> N & U
    M["Kern Multiplayer · Rust"] -.-> N & U
    F["Forma · 3D-Inhalte"] -.-> R & S
```

Durchgezogene Pfeile zeigen die Kommunikation im Betrieb. Gestrichelte Pfeile zeigen, welche Bausteine die Projekte einbinden.

## Wo liegt was?

| Projektordner | Aufgabe |
|---|---|
| `hoprift` | Website mit Spielekatalog, Profilen, Freunden, Partys, Chat und Ranglisten. Stellt auch das Social-Menü für beide Spiele bereit. |
| `hoprift-sdk` | Gemeinsamer Code für Social-Menü, Spielerinfos, Party-Beitritt und Cloud-Speicher. Versionierte Kopien liegen in den drei Webprojekten unter `vendor/hoprift-sdk`. |
| `gameengine` | Kern rechnet Bewegung, Fahrzeuge und Kollisionen in festen Zeitschritten. Im Browser läuft der Rust-Code über WebAssembly. |
| `agent-threejs-os` | Forma Studio erstellt Modelle und Welten. Die Spiele enthalten exportierte Inhalte und können ohne laufenden Editor starten. |
| `racing` | Apex Rush mit Fahrzeugen, Strecken, KI und privaten Rennen für 2–6 Fahrer. Der Rust-Prozess `apex-party` simuliert die Rennen. |
| `shooter` | Riptide mit Training, Waffen und Arenen für bis zu 4 Spieler im privaten Match. Der Rust-Server verwaltet Runde und Punktestand. |

## Multiplayer

Beide Spielserver binden Kern nativ ein. Im Browser läuft Kern weiterhin über WebAssembly. Das gemeinsame Rust-Paket `gameengine/platform/kern-multiplayer` stellt WebSocket-Limits, Nachrichtenbudgets, Versand mit Zeitlimit und Timer bereit. In beiden Backends liegen versionierte Kopien unter `backend/vendor`.

- **Apex Rush** – Das Node.js-Gateway prüft Tickets und Zugriffsrechte, liefert Dateien aus und speichert Ergebnisse. Der Rust-Prozess terminiert die WebSockets und steuert pro Rennen einen eigenen Thread mit 120 Simulationsschritten pro Sekunde. QuickJS führt darin die bestehenden JavaScript-Spielregeln aus. Fahrphysik und Rennwertung laufen nativ in Kern.
- **Riptide** – Der Rust-Prozess `riptide-party` verwaltet die Räume und führt die Arena- und Waffenlogik mit Kern aus.

Die beiden Spiele behalten eigene Raumprotokolle, Spielregeln und getrennte Prozesse. Eine Hoprift-Party kann zwischen den Spielen wechseln.

## Anmeldung, API und Datenbank

Beide Plattformdienste liegen im Repository `gameengine` unter `platform/`. Sie laufen unabhängig von der Spielsimulation. Der Render-Dienst namens **kern** führt den Auth-Server aus.

| Dienst | Zuständigkeit |
|---|---|
| `platform/auth.ts` · Better Auth | Registrierung, Login, Konten und Sitzungen. Stellt kurzlebige JWTs für die API aus. Google, GitHub und Discord sind bei entsprechender Konfiguration möglich. |
| `platform/api` · Rust, Axum und SQLx | Profile, Freunde, Partys, Chat, Spielstarts, Speicherstände und Ranglisten. Interne Endpunkte erlauben den Spielservern und der Middleware, Tickets einzulösen, Fortschritt zu speichern und Ergebnisse zu melden. |
| PostgreSQL | Gemeinsame Datenbank. Better Auth verwaltet Konten und Anmeldesitzungen. Die API verknüpft damit Profile, Spielstände, Ergebnisse, Belohnungen, Freunde, Partys, Nachrichten, Guthaben und Abos. Die Ranglisten entstehen aus den Ergebnissen. |

## Vom Login ins gemeinsame Spiel

1. Der Spieler meldet sich bei Hoprift an. Die Lobby lädt Profil und Freunde über die API.
2. Der Gruppenleiter wählt ein Spiel. Jedes Mitglied erhält ein eigenes, einmalig verwendbares Startticket. Es gilt 60 Sekunden.
3. Die Lobby sendet das Ticket an `/hoprift/start` auf der Spieldomain. Die Middleware löst es bei der API gegen eine Spielsitzung ein. Das Hoprift-Anmeldetoken bleibt bei der Plattform.
4. Das Spiel des Gruppenleiters erstellt einen privaten Raum. Über das SDK erhalten die anderen den bestätigten Raumcode und treten bei.
5. Der jeweilige Spielserver steuert Bereitschaft, Rundenstart und Live-Spiel über WebSockets. Die Hoprift-Party samt Chat bleibt beim Wechsel zurück in die Lobby bestehen.
6. Das SDK speichert Fortschritt über die Middleware. Für gewertete Ergebnisse gibt es einen getrennten serverseitigen Meldeweg. Lokal übernimmt `platform/games.mjs` die Weiterleitung an die API.

## Lokal starten

Die lokale Integration verwendet die Ports 5189 für Hoprift, 5190 für Auth, 5191 für die API, 5192 für Racing und 5193 für Shooter. Die Startanleitung liegt in `gameengine/platform/README.md`. Die Weiterleitungen für das Hosting stehen in [vercel.json](vercel.json).
