![Hoprift Platform](docs/images/platform.svg)

# Hoprift Platform

[Open Hoprift](https://hoprift.ahsmus.com/) · [Run locally](#run-locally) · [Test the platform](#test-the-platform) · [Studio bridge](#studio-bridge)

This repository powers the Hoprift landing page and multiplayer lobby. Try a prompt in Star Dash, shuffle ideas for a game, or browse the catalog and watch the Castaway survival preview. Sign in to launch Apex Rush or Riptide with friends, track your stats, and compare rankings. **Go to Studio** in your profile opens the [game editor](https://studio.hoprift.ahsmus.com/).

[![Hoprift home page with Hop the robot bunny, game search, Get Started and Explore games](docs/images/landing.png)](docs/images/landing.png)

## Project structure

- [src/main.ts](src/main.ts) loads [App.tsx](src/App.tsx) before binding game interactions. Navigation and layout live in [src/app](src/app).
- [src/pages](src/pages) contains route content. [src/features](src/features) groups account, game, home and Studio code with its styles.
- [src/lib](src/lib) holds shared clients and sound utilities. [src/styles](src/styles) contains shared CSS and [src/assets](src/assets) contains bundled media.
- [src/entries](src/entries) contains the game launcher, Social embed, game adapter and account bridge. The four HTML files at the root are Vite entry points.
- [tests](tests) contains the Playwright suites. Node runs the TypeScript files directly.

## Run locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open [the lobby](http://127.0.0.1:5189/). Vite uses a fixed port. Start the services below as needed for the features you want to test.

| Service | Local port | Purpose |
| --- | --- | --- |
| [Better Auth](https://github.com/hoprift/kern/tree/main/platform) | 5190 | Sign-in and sessions via `/api/auth/*` |
| [Hoprift API](https://github.com/hoprift/kern/tree/main/platform/api) | 5191 | Other `/api/*` routes, including profiles, parties, launch tickets and Studio projects |
| [Apex Rush](https://github.com/hoprift/game-apex) | 5192 | Protected racing server with private room invitations |
| [Riptide](https://github.com/hoprift/game-riptide) | 5193 | Protected shooter server |
| [Studio](https://github.com/hoprift/studio) | 5194 | Run `npm run dev` in the editor checkout |

## Test the platform

Run `npm run typecheck` to check the application and tests. `npm run build` also builds the production site with Vite. The browser tests use Microsoft Edge by default. For the landing, bridge and account tests, set `BRAVE_PATH` to use another Chromium executable.

| Command | What it checks | Prerequisites |
| --- | --- | --- |
| `npm run test:landing` | Responsive layouts, Star Dash, idea generator, game previews, Reflex Rush and catalog search | Built site, mocked API |
| `npm run test:bridge` | Studio messages, project requests and session changes | Built site, mocked API |
| `npm run test:account` | Sign-in, profile, friends and settings | Dev server, mocked API |
| `npm run test:game-state` | Game launch, pause, Social and resume | Sibling checkouts at `../racing` and `../shooter`, ports 5189, 5192 and 5193 free |
| `npm run test:social` | Party links across two browser sessions | Lobby, auth and API |
| `npm run test:browser` | Account and game integration | Lobby, auth, API and both games |
| `npm run test:party-games -- --match` | Start a live Riptide duel, switch the same party back to Apex Rush, verify both drivers and return together to the lobby | Lobby, auth, API and both built games |
| `npm run test:party-games` | Auto-join, player lists and switching from Apex Rush to Riptide | Lobby, auth, API and both games |

The last three tests create local accounts. For the bridge test, set `HOPRIFT_TEST_STUDIO=1` to exercise legacy imports with the client in `../Studio`. Set `LANDING_SHOTS` to a directory before running the landing test to capture screenshots.

## Friends and parties

1. Open **Friends** to see who's online, handle requests or search by name. Enter at least two characters to search by prefix.
2. Create a party and invite friends, or share a party link. Any signed-in player with the link can join. A party lasts up to 12 hours and holds six players.
3. As leader, choose a game and select **Play together**. Apex Rush supports six players. Riptide supports two to four, with duels for two players. Each player receives an individual launch ticket in the current tab. The leader's game creates a private room and shares the confirmed room code with the party. The games handle readiness and round start.
4. Open **Social** or press **F4** in a game menu. The leader can start a new room, switch games or return everyone to the lobby. **Rejoin room** reconnects a player to an existing room when available.

Under **Manage**, the leader can transfer leadership, remove someone from the party or block them. Blocking also ends the friendship. Unblocking leaves the current party exclusion in place. Leaving a party preserves friendships. If the leader leaves, the longest-standing member takes over. The party closes when the last player leaves.

The social panel polls every 2.5 seconds while open, in a party or embedded in a game, and every 15 seconds otherwise. During active play the SDK hides Social and disables F4. Opening the pause menu restores access while other players continue online.

### Connect a game

The [Hoprift Game SDK](https://github.com/hoprift/game-sdk) owns the social UI, game adapter and cloud storage client. Check [the vendored version](vendor/hoprift-sdk/VERSION) before updating. Make changes in the SDK repository and export them from there, adjusting the checkout paths as needed.

```sh
node export.mjs ../hoprift host
node export.mjs ../racing game
node export.mjs ../shooter game
```

When updating from an SDK export that still generates JavaScript, merge changes from `hosts.js` into [hosts.ts](vendor/hoprift-sdk/hosts.ts) and from `public/hoprift-social.js` into [the TypeScript adapter](src/entries/hoprift-social.ts). Remove the generated JavaScript copies before building.

Vite serves [the embedded menu](social.html) and compiles the adapter as a classic script in development and production. Load `/hoprift-social.js` from the platform origin and call `HopriftSocial.mount(gameId, adapter)` once after initialization.

- In `enter(match)`, hosts create a room and call `match.ready(code)`. Guests join `match.room`. Use `match.host`, `match.name` and `match.size` to determine the role, display name and party size.
- Implement `leave()` to disconnect. Call `match.end()` when the game ends the connection or the player quits.
- Optionally handle `resize(size)` to adapt the game mode and `socialReady(openSocial)` to wire a multiplayer button to the party menu.
- Keep `document.body.dataset.gameState` in sync with `menu`, `playing` and `paused`.

Register the game ID, origins and ports in the client, embed code and API. Update the frame ancestors in [vercel.json](vercel.json), room validation and capacity limits. Configure the game server's WebSocket routes, including `/party-ws` and, for Apex Rush, `/party-ticket`. The embedded menu checks the parent window and origin. Login tokens and chat messages stay outside the game.

## Studio bridge

The platform redirects legacy `/studio` URLs to Studio. The editor embeds [account-bridge.html](account-bridge.html) and sends `hoprift.profile`. The [bridge](account-bridge.ts) checks the parent window and [Studio origin](studio-origin.ts), then replies with `studioApi: 1`, the signed-in profile and any legacy projects stored locally for that account.

Studio sends `{type: 'hoprift.studio.request', requestId, action, payload}`. The [request validator](studio-request.ts) maps each action to a route under `/api/studio/projects` using the platform session.

| Action | Payload fields | Result key |
| --- | --- | --- |
| `list` | Empty object | `projects` |
| `get` | `id` | `project` |
| `versions` | `id` | `versions` |
| `create` | `project` with its own ID | `project` |
| `update` | `id`, `baseVersion`, `project` with matching ID | `project` |
| `delete` | `id`, `baseVersion` | `ok` |
| `duplicate` | `id`, `baseVersion`, a different `newId` | `project` |
| `restore` | `id`, `baseVersion`, `version` | `project` |

Responses use `{type: 'hoprift.studio.response', requestId, status, data}`. Reuse a request UUID only when retrying the same write. On failure, `data` is null. Status `0` indicates a transport failure, `400` invalid input, `401` a missing session, `409` a conflict and `502` a missing result key in a successful API response.

The bridge ignores unknown senders, message types and malformed UUIDs. It discards pending responses on sign-out or account changes. Studio should clear the corresponding requests as well.

## Operations

[Hoprift Ops](ops/README.md) runs separately from the lobby. Run `npm ci` and `npm run dev` in `ops/` for the synthetic console. The public Vercel build excludes the staff API and its server configuration.

Lobby requests carry W3C `traceparent` headers for correlation in Kern. The profile displays the date of the latest moderation warning when `GET /api/me` returns `moderationWarningAt` in Unix milliseconds. Staff notes and reasons stay in Ops.

## Deployment

Use the repository root as the Vercel project directory, select Vite, build with `npm run build` and serve `dist`. [Production rewrites](vercel.json) route `/api/auth/*` to Better Auth on Render before routing the rest of `/api/*` to the Hoprift API. After deploying, check that `/api/auth/providers` returns a JSON array and signed-out requests to `/api/me` return HTTP 401.

[Game launches](launch.ts) post a single-use ticket to `/hoprift/start` on the selected game origin. External links and sign-in redirects can use `/?play=apex` or `/?play=riptide`. The game middleware redeems the ticket server-side. Configure `APEX_KEY` and `RIPTIDE_KEY` in their respective game projects to match the API secrets. Keep both server-side, without a `VITE_` prefix. Production launch requests originate from `https://hoprift.ahsmus.com`.

### Local Castaway integration

Use the [local catalog](http://127.0.0.1:5189/games) or [launch Castaway](http://127.0.0.1:5189/?play=castaway) with auth, API and the ticket-aware Castaway host on `http://127.0.0.1:5195`. The catalog includes a Survival filter, an in-game screenshot and a video preview. In Social, invite friends to a party, select Castaway and choose **Play together** for up to six people. Each player receives an individual launch ticket. The Social panel passes the host's confirmed room to invited clients.

Run `node --test tests/castaway.test.mjs` for the local registry, catalog rendering and Social adapter checks. These tests use simulated messages and require no accounts. The public catalog and homepage offer the trailer only. Production launch remains disabled until a real game origin is registered in the SDK and service and the deployment's form and frame policies are updated.
