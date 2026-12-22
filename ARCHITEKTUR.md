# Hoprift im Überblick

Stand 22.12.2026 laut Quellcode und Deployment-Konfiguration. Der Live-Betrieb wurde nicht geprüft.

Hoprift verbindet Spieler und Spiele über ein gemeinsames Konto. Das Game SDK bindet die Spiele an die Plattform an. Kern simuliert die Spielwelt, Forma liefert die 3D-Inhalte und Three.js zeichnet die Szene im Browser. Alles läuft mit Docker Compose auf einem VPS. Fremde Skripte laufen auf einem getrennten Docker-Host.

## Betrieb

```mermaid
flowchart TD
    B["Browser"] -->|HTTPS| C["proxy · Caddy"]
    C --> W["web · Lobby"]
    C -->|/api/auth| A["auth · Better Auth"]
    C -->|/api| P["api · Rust"]
    C -->|/hosting| M["manager · Hosting-Räume"]
    C -->|/ops| O["ops · Betrieb"]
    C -->|studio.hoprift.com| SA["studio-admin · Zugang für Admins"]
    C -->|Spieldomains| G["games · Gateway mit drei Spielservern"]
    SA --> S["studio · Studio und Player"]
    SA --> A & P
    A & P & M --> DB[("db · PostgreSQL")]
    G -->|Tickets, Spielstand, Ergebnis| P
    SB["sandbox · Skriptprüfung"] --> DB
    M --> SB
    SB <-->|Queue| R["Runner auf eigenem Docker-Host"]
    B <-->|Sprache| T["coturn · STUN und TURN"]
    C -->|TURN über TLS| T
```

| Dienst | Quelle | Aufgabe |
|---|---|---|
| `proxy` | `hoprift-infra/config/Caddyfile`, `edge.conf` | TLS, Routen, Sicherheits-Header. Leitet TURN über Port 443 an coturn weiter. |
| `web` | `hoprift` | Lobby, Profile, Social-Menü und Account-Bridge für Studio |
| `auth` | `gameengine/platform/auth.ts` | Registrierung, Login, Sitzungen und kurzlebige JWTs |
| `api` | `gameengine/platform/api` | Profile, Freunde, Partys, Sprache, Spielstarts, Spielstände, Ranglisten und Studio-Projekte |
| `games` | `gameengine/platform/games.mjs` | Prüft Sitzungen und liefert die Spiele aus. Startet Apex, Riptide und Castaway als eigene Prozesse und einzeln neu. |
| `studio` | `Studio` | Studio (8080) und Vorschau-Player (8081) auf getrennten Domains |
| `studio-admin` | `Sandbox/live` | Zugangsprüfung vor Studio, strukturierte Pläne und private Testräume |
| `sandbox` | `Sandbox` | Nimmt Skriptprüfungen an und legt sie in die Queue |
| `manager` | `hoprift-infra/manager` | Ordnet Projekte Besitzern zu und startet Mehrspielerräume bei Bedarf |
| `ops`, `ops-feed` | `ops`, `hoprift-infra/manager` | Betriebsansicht und Messwerte |
| `coturn` | `hoprift-infra/config/turn.yaml` | Relay für Sprachverbindungen, eigenes Compose-Projekt |

Jeder Dienst hat in PostgreSQL eine eigene Rolle. Auth und API teilen sich `platform`, weil sie dieselbe Datenbank verwalten.

## Abhängigkeiten zwischen den Repos

```mermaid
flowchart LR
    SDK["hoprift-sdk"] -->|host| H["hoprift"]
    SDK -->|game| R["racing"] & Sh["shooter"] & Ca["castaway"]
    SDK -->|studio| St["Studio"]
    K["gameengine · Kern"] -->|WASM-Archiv| R & Sh & Ca & St & F["agent-threejs-os · Forma"]
    K -->|Rust-Kopien| R & Sh
    F -->|Welten und Modelle| R & Sh & Ca
    F -->|Modellkatalog| Sb["Sandbox"] & K
    St -->|SDK, Kern, three| Sb
    C["Components"] -->|Archiv| H & St
    H & St & R & Sh & Ca & K & Sb & O["ops"] --> I["hoprift-infra"]
```

Jeder Abnehmer enthält eine feste, geprüfte Kopie. Die Versionen stehen nur beim Abnehmer. `node hoprift-infra/scripts/doctor.mjs` liest sie dort aus und zeigt, was zusammenpasst. Eine zweite Versionsliste gibt es bewusst nicht.

| Was ändert sich? | Betroffen | Vorgehen |
|---|---|---|
| Ein Spiel | nur das Spiel | Tests im Repo, dann ein Release |
| SDK `host` | Lobby | Mit `export.mjs ../hoprift host` übernehmen. Die Lobby muss mindestens so neu sein wie das SDK jedes Spiels. |
| SDK `game` | gewählte Spiele | Erst die Lobby anheben und testen. Danach jedes Spiel exportieren und den Pin in `prebuild` ändern. |
| Kern | gewählte Spiele, Studio, Forma | `npm run kern:status` und `kern:update` in `gameengine`. Archivierte Studio-Player behalten ihre Version. |
| Forma-Welt | ein Spiel | `game_diff`, dann `game_sync` mit `expectedPinned`. Exportierte Dateien nie von Hand ändern. |
| Studio, Sandbox oder Forma-Katalog | Studio, API, Sandbox, `studio-admin` | Gemeinsam mit `ship.mjs --sandbox --studio-admin` ausliefern. Der Build vergleicht die Katalog-IDs. |

Einige Werkzeuge greifen auf installierte Pakete der Nachbarn zu. Sandbox nutzt `node_modules` von Studio und Forma, `Studio/scripts/course.ts` den `tsx`-Loader von Forma und mehrere Browsertests in `gameengine/tools` das Playwright aus `shooter`. Diese Schritte brauchen daher alle Checkouts nebeneinander.

## Vom Login ins gemeinsame Spiel

1. Der Spieler meldet sich bei Hoprift an. Die Lobby lädt Profil und Freunde über die API.
2. Der Gruppenleiter wählt ein Spiel. Jedes Mitglied erhält ein eigenes, einmalig verwendbares Startticket. Es gilt 60 Sekunden.
3. Die Lobby sendet das Ticket an `/hoprift/start` auf der Spieldomain. Das Gateway löst es bei der API gegen eine Spielsitzung ein. Das Anmeldetoken bleibt bei der Plattform.
4. Das Spiel des Gruppenleiters erstellt einen privaten Raum. Über das SDK erhalten die anderen den bestätigten Raumcode und treten bei.
5. Der Spielserver steuert Bereitschaft, Rundenstart und Spiel über WebSockets. Party und Chat bleiben beim Wechsel zurück in die Lobby bestehen.
6. Das SDK speichert Fortschritt über das Gateway. Gewertete Ergebnisse meldet nur der Spielserver.

## Spielserver

- **Apex Rush** – Der Rust-Prozess `apex-party` steuert pro Rennen einen Thread mit 120 Simulationsschritten pro Sekunde. QuickJS führt die JavaScript-Spielregeln aus, Fahrphysik und Wertung laufen nativ in Kern.
- **Riptide** – Der Rust-Prozess `riptide-party` verwaltet Räume und führt Arena- und Waffenlogik mit Kern aus.
- **Castaway** – Ein Node.js-Prozess simuliert die Insel mit Kern über WebAssembly.

`gameengine/platform/kern-multiplayer` stellt WebSocket-Limits, Nachrichtenbudgets, Versand mit Zeitlimit und Timer bereit. Apex und Riptide enthalten versionierte Kopien unter `backend/vendor`. Raumprotokolle und Spielregeln bleiben je Spiel getrennt.

Die API nimmt je Spieler höchstens 240 Schreibanfragen pro Minute an und antwortet danach mit 429. Voice ist ausgenommen, weil es regulär bis zu 200-mal pro Minute sendet.

Party-Räume, Sprachkanäle, die Warteschlange und die Zählung der Schreibanfragen liegen im Arbeitsspeicher ihres Prozesses. Ein Neustart beendet laufende Runden. Von API und Spielservern darf deshalb nur je eine Instanz laufen.

## Auslieferung und Rückweg

`hoprift-infra/scripts/ship.mjs` baut aus sauberen Commits, prüft SDK, Kern und Kataloge und versieht jedes Image mit der Release-ID. Der Server behält jedes Release unter `releases/<id>`. Von dort lässt sich ein älteres wieder aktivieren. Details stehen in [hoprift-infra/docs/OPERATIONS.md](https://github.com/hoprift/infra/blob/main/docs/OPERATIONS.md).

## Lokal starten

Mit Docker nach der README von `hoprift-infra`, ohne Docker nach `gameengine/platform/README.md`. Ports: 5189 Lobby, 5190 Auth, 5191 API, 5192 Apex, 5193 Riptide, 5194 Studio, 5195 Castaway, 5197 Vorschau.
