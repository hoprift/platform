# Hoprift

Webseite mit Spieleauswahl, Spielstatistiken, Profilen, Freunden und Ranglisten.

Angemeldete Spieler erreichen [Hoprift Studio](https://studio.hoprift.ahsmus.com/) im Profil über „Go to Studio“. Alte URLs unter `/studio` leiten auf die Subdomain weiter. Die Plattform prüft in `account-bridge.html` die Sitzung und gibt ausschließlich an Studio das Profil und die bisherigen lokalen Projekte dieses Kontos weiter. Für die lokale Entwicklung zusätzlich im [Studio-Repo](https://github.com/hoprift/studio) `npm run dev` auf Port 5194 starten.

### Studio-Bridge

Studio fordert mit `hoprift.profile` das Profil an. Die Antwort enthält `studioApi: 1` auf oberster Ebene. Nach erfolgreicher Anmeldung sendet das Studio-Elternfenster `{type: 'hoprift.studio.request', requestId, action, payload}` an das Plattform-iframe. Die Plattform ruft mit der eigenen Sitzung ausschließlich die vorgesehenen Routen unter `/api/studio/projects` auf.

| Aktion | Felder in `payload` |
| --- | --- |
| `list` | leeres Objekt |
| `get`, `versions` | `id` |
| `create` | `project` mit eigener ID |
| `update` | `id`, `baseVersion`, `project` mit derselben ID |
| `delete` | `id`, `baseVersion` |
| `duplicate` | `id`, `baseVersion`, `newId` |
| `restore` | `id`, `baseVersion`, `version` |

Die Antwort `{type: 'hoprift.studio.response', requestId, status, data}` trägt dieselbe UUID. Bei Schreibvorgängen dieselbe UUID nur für die Wiederholung derselben Anfrage verwenden. `data` enthält im Erfolgsfall das REST-Ergebnis, sonst `null`. Status `0` steht für einen Übertragungsfehler, `400` für ungültige Daten, `401` für eine fehlende Sitzung und `409` für einen Konflikt. Die Bridge ignoriert fremde Absender, unbekannte Nachrichtentypen und ungültige Anfrage-IDs. Bei Kontowechsel oder Logout verwirft sie ausstehende Antworten. Studio sollte dann auch die zugehörigen Anfragen lokal verwerfen.

`npm run test:bridge` prüft die gebaute Bridge in Edge mit simulierten API-Antworten. Mit `HOPRIFT_TEST_STUDIO=1` prüft der Test zusätzlich den Legacy-Import mit dem Client aus `../Studio`. Alternativ lässt sich über `BRAVE_PATH` eine lokale Browserdatei angeben.

## Entwicklung

Mit Node.js 24 und npm im Projektordner ausführen.

```sh
npm ci
npm run dev
```

Die Lobby läuft auf [127.0.0.1:5189](http://127.0.0.1:5189/). Der Vite-Proxy erwartet Better Auth auf Port 5190 und die Hoprift-API auf Port 5191. Für den Integrationstest mit `npm run test:browser` müssen außerdem die geschützten Spiele auf den Ports 5192 und 5193 sowie Microsoft Edge verfügbar sein. Der Test erzeugt ein Testkonto.

## UI-Tests

Nach `npm run build` prüft `npm run test:landing` die Navigation, den Katalog und Reflex Rush in Edge. Mit laufendem Entwicklungsserver testet `node account.test.cjs` die Anmeldung und die Profilseiten `#profile`, `#friends` und `#settings`. Beide Tests simulieren die API.

## Freunde und Partys

Die Social-Leiste nutzt die Hoprift-API aus `gameengine/platform/api` einschließlich `0005_party_controls.sql`. Die API führt Migrationen beim Start aus. Für den gemeinsamen Start müssen auch beide Spiele aktualisiert sein. Der Racing-Server braucht private Einladungen im Bridge-Betrieb.

Die Quellen der Social-Leiste, der Einbettung im Spiel und des Cloud-Speichers liegen im privaten [Hoprift SDK](https://github.com/mvriu5/hoprift-sdk). Die eingebundene Version steht in `vendor/hoprift-sdk/VERSION`. Änderungen im SDK vornehmen und aus dessen Verzeichnis mit `node export.mjs ../hoprift host`, `node export.mjs ../racing game` und `node export.mjs ../shooter game` übernehmen. Der Host stellt die Einbettungsseite und die Verbindung zur angemeldeten Sitzung bereit.

Über **Manage** kann der Leader seine Rolle übertragen, jemanden für die Party ausschließen oder zusätzlich dauerhaft blockieren. Eine Blockierung löst die Freundschaft auf. **Unblock** hebt die Blockierung auf, der Ausschluss aus der bisherigen Party bleibt bestehen. **Return party to lobby** bringt die Gruppe gemeinsam zurück. Im Spiel startet **Play together** das aktuelle Spiel. Die Spielauswahl befindet sich in der Lobby.

Die Namenssuche findet Präfixe ab zwei Zeichen. Freundschaften bleiben beim Verlassen einer Party bestehen. Eine Party läuft zwölf Stunden ab Erstellung und hat bis zu sechs Mitglieder. Jede angemeldete Person mit dem Partylink kann beitreten. Beim Austritt des Leaders übernimmt das am längsten anwesende Mitglied. Die letzte Person beendet die Party.

Unter **Friends** stehen Online-Freunde, Anfragen und die Spielersuche. Nach dem Erstellen oder Beitreten öffnet sich **Party**. In einer Party, im Spiel oder bei geöffnetem Menü aktualisiert sich die Leiste alle 2,5 Sekunden, sonst alle 15 Sekunden. Nach 90 Sekunden ohne Aktivität gilt ein Kontakt als offline.

Der Leader wählt das Spiel und klickt auf **Play together**. Die Mitglieder wechseln im aktuellen Tab über ein persönliches Startticket ins Spiel. Das automatische Öffnen gilt zwei Minuten. Das Spiel des Leaders erstellt einen privaten Raum, alle anderen treten über den bestätigten Raumcode bei. **Start a new room** vergibt eine neue Startkennung. Die Spiele verwalten weiterhin Bereitschaft und Rundenstart. Bei drei oder vier Personen verwendet Riptide zunächst Free-for-all. Größere Partys können Apex Rush wählen. Das Menü öffnet sich im Spiel über **Social** oder **F4**.

### Spielstart und Pause

Ein Klick im Katalog oder Profil fordert das Startticket direkt in der Lobby an und sendet es im aktuellen Tab an das Spiel. Gäste melden sich im Dialog an. Für externe Links und die Rückkehr vom Anmeldeanbieter bleibt `/?play=apex` bzw. `/?play=riptide` verfügbar.

Spiele setzen `document.body.dataset.gameState` beim Zustandswechsel auf `menu`, `playing` oder `paused`. Während `playing` blendet das SDK Social aus und deaktiviert F4. Ein modaler Spieldialog wie das lokale Pausenmenü im Online-Rennen erlaubt Social wieder. Die Verbindung zur Party bleibt bestehen. Online läuft die Partie für die anderen weiter.

Mit den Nachbarprojekten `../racing` und `../shooter` prüft `node game-state.test.mjs` den Wechsel von der Lobby ins Spiel, Escape, das Social-Menü und das Fortsetzen in Edge. Dafür müssen die lokalen Ports 5189, 5192 und 5193 frei sein. Die Anmeldedaten und die Freundesliste werden simuliert.

### Weitere Spiele anbinden

Hoprift liefert das gemeinsame Menü als `/social.html` und den Adapter als `/hoprift-social.js`. Die Spielseite lädt das Skript von der Hoprift-Domain und ruft nach der Initialisierung einmal `HopriftSocial.mount(gameId, adapter)` auf. Die Schnittstelle umfasst folgende Funktionen.

- `enter(match)` erstellt bei `match.host` einen Raum und meldet den bestätigten Code mit `match.ready(code)`. Andere Spieler treten mit `match.room` bei. Der Anzeigename steht in `match.name`, die Gruppengröße in `match.size`.
- `leave()` trennt die aktuelle Spielverbindung. Bei Abbruch oder manuellem Austritt meldet das Spiel `match.end()`.
- Das optionale `resize(size)` passt den Spielmodus an geänderte Gruppengrößen an.
- Partys werden ausschließlich über Hoprift verwaltet. Sobald das angemeldete Social-Menü bereit ist, kann das Spiel über `socialReady(openSocial)` eine Multiplayer-Aktion mit `openSocial()` verbinden. Es gibt keinen separaten Party-Button und keinen direkten Beitritt per Spiel-Link oder Code.

Für neue Spiele die ID, erlaubte Herkunft und lokale Ports im Client, im Einbettungscode und in der API ergänzen. Auch die erlaubten Elternseiten in `vercel.json`, die Raumvalidierung und die Kapazitätsgrenze müssen zum Spiel passen. Das Menü kommuniziert mit dem Elternfenster über geprüfte Fenster- und Herkunftsangaben. Das Spiel bekommt weder das Hoprift-Anmeldetoken noch die Chatnachrichten. Die Spielserver brauchen funktionierende WebSocket-Routen einschließlich `/party-ws` und für Racing `/party-ticket`.

Mit laufendem Vite-Server, lokaler API und Better Auth prüft `node social.test.mjs` den Ablauf in zwei getrennten Edge-Sitzungen. Der Test legt zwei lokale Konten an. Er prüft die Links in der Lobby, ohne Spielserver zu starten.

Mit beiden laufenden Spielservern prüft `node party-games.test.mjs` den automatischen Beitritt, die Spielerlisten, die Social-Tabs und den Wechsel von Apex Rush zu Riptide mit zwei weiteren lokalen Testkonten.

## Vercel

Im Repository-Stamm das Framework Vite wählen. Der Build-Befehl ist `npm run build`, das Ausgabeverzeichnis ist `dist`.

`vercel.json` leitet zuerst `/api/auth/*` an Better Auth (Render-Dienst `kern`) und danach die übrigen `/api/*` an `hoprift-api` weiter. Der Vite-Proxy gilt nur lokal. Nach einem Deployment sollte `/api/auth/providers` ein JSON-Array liefern und `/api/me` ohne Anmeldung mit HTTP 401 antworten.

Die Lobby sendet das einmalige Startticket per POST an `/hoprift/start` auf der jeweiligen Spiel-Domain. Die Middleware von `racing.ahsmus.com` und `shooter.ahsmus.com` löst es serverseitig ein und prüft die Spielsitzung bei jedem Zugriff gegen die API. Die Spiele prüfen zusätzlich alle 30 Sekunden, ob die Sitzung noch gültig ist. Spielstände der öffentlichen Versionen bleiben lokal.

Die Produktionsvariable `APEX_KEY` im Racing-Projekt bzw. `RIPTIDE_KEY` im Shooter-Projekt muss zum jeweiligen Schlüssel der Render-API passen. Diese Werte dürfen kein `VITE_`-Präfix haben. Die Startanfrage muss von `https://hoprift.ahsmus.com` kommen.
