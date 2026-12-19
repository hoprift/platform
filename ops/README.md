# Hoprift Ops

Run the internal console from this directory with Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open [Hoprift Ops](http://127.0.0.1:5195/). The **Mock data** badge identifies the synthetic environment. The console uses its own Vite server and build. It needs no credentials, lobby, database or external services. Keep it on loopback. All tabs share one simulated staff identity and one in-memory dataset. Restarting the process resets moderation decisions and audit records.

- Open [Reports](http://127.0.0.1:5195/#reports), review the evidence and submit an action with a reason. Find that reason in **Audit log**. Open the target to reverse a sanction.
- Open [trace tr-84010](http://127.0.0.1:5195/#traces/tr-84010), expand the failed Forma call, then follow **View logs** to the stack trace. In **Token usage**, group by operation to see how much the retry consumed.
- Use the bell to investigate a degraded server. Switch between traffic, resource and gameplay readings. Overview trends compare the current value with the first reading in the selected window.

## Access and decisions

The server selects a mock identity at startup. Run `OPS_ROLE=viewer npm run dev` or `OPS_ROLE=moderator npm run dev` to change it. The default is `admin`. Other role names fail at startup.

| Role      | Access                                                                                                                                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Viewer    | Overview, games, servers and redacted logs. Cannot read player profiles, reports, audit records or generations.                                                                                                       |
| Moderator | Also reviews reports, profiles, usage, trace metadata and audit history. Can warn, suspend for 24 hours, restrict creation or publishing, add notes, disable or unpublish community games, and restore those actions. |
| Admin     | Also sees mock email addresses, prompts, responses and operation parameters and results. Can ban players, remove games and reverse those decisions.                                                                   |

Warnings and notes are recorded in history. Player restoration clears all account and capability restrictions. Game restoration returns to the preceding state, including draft or disabled. First-party deployments are read-only. Report resolution and its moderation action happen together. Use synthetic reasons only. The API rejects common credential assignments and email addresses, but cannot recognize every kind of sensitive text.

## API and telemetry

[contracts.ts](contracts.ts) defines the JSON messages, identifiers and units. Routes are relative to the Ops origin. Both Vite development and preview serve the API. A static copy of `dist` alone has no API.

| Request                 | Contract                                                                                                                                                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/ops`          | Returns a role-filtered `Snapshot`. The client polls every five seconds. The mock keeps 24 hours of five-minute aggregate samples plus a live reading, the latest 30 service events and the seeded generation spans.                                        |
| `POST /api/ops/actions` | Accepts JSON `ModerationRequest` with `targetType`, `targetId`, `targetRevision`, `action`, a 1–300 character `reason` and optional `reportId`. Returns the updated snapshot. The server checks [permitted actions](actions.ts) against the current target. |
| Errors                  | JSON `{ "error": "…" }`. Invalid input returns 400, denied actions 403, unknown resources 404 and stale revisions or unavailable reports 409.                                                                                                               |

When the operator selects an action, capture the player’s or game’s `revision` and send it as `targetRevision` on submission. Decisions and suspension expirations change that revision. After a 409, review the updated record and select an action again.

The mock audit is append-only for the process lifetime. It records the first privileged snapshot read for the mock session, each successful or rejected moderation request and suspension expirations. Failed entries use a safe rejection message. Times are Unix milliseconds, rendered in the browser's time zone. IDs are opaque, URL-safe strings. New games come from the API and use a generic icon by default.

AI usage sums input and output tokens across every attempt. Cached tokens are a subset of input and reasoning tokens a subset of output. Estimates use illustrative prices per million tokens of $2 for uncached input, $0.50 for cached input and $8 for output. Player charges belong to a generation and are never divided among services. Failed attempts can cost money even when a player pays nothing.

## Live integration work

Keep the mock server out of live deployments. Use a separate internal origin and have the authenticated API supply the environment label (`staging` or `production`). The following work belongs in the service repositories.

| Owner                                         | Required change                                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| hoprift/kern · platform/auth and platform/api | Verify the existing Better Auth session and short-lived token server-side. Resolve staff permissions for every request. Scope sensitive reads by resource, paginate large collections, enforce sanctions in the API and commit each decision and its audit event atomically. Store denied attempts separately. |
| hoprift/platform and hoprift/studio           | Propagate trace context on API and creation requests. Attach game, player, session, generation and resulting version IDs. Record actual model usage separately from the player's ledger entry.                                                                                                                 |
| hoprift/forma and hoprift/kern                | Emit child spans for each call and retry with parent ID, timings, status, model settings, allowlisted parameters and result summaries. Record asset changes and validation failures.                                                                                                                           |
| Game servers and hoprift/game-sdk             | Export instance, version, uptime, player and match counts, resource use, client frame rate, tick rate and transport quality. Join game sessions to traces without logging tickets or credentials.                                                                                                              |

Use W3C trace context across services. Capture sanitized structured logs at the source. Keep raw prompts and generation results out of operational logs. Send only authorized detail records to the console. Use server-side alert rules and notification delivery for production incidents. Admins can configure the server bell for outages, degraded health, high ping and abnormal disconnect counts. Each rule change requires a reason and is audited.

Proposed retention for live storage is 14 days for operational logs, 7 days for restricted prompts and responses, 30 days for sanitized traces, and 365 days for append-only audit records. Enforce expiry in the storage layer and audit sensitive reads and writes with actor, target, time, reason, outcome, request ID and relevant changes.

## Checks

```sh
npm run format
npm run lint
npm test
```

Tests build and typecheck the app, then run Node API and Playwright browser tests on temporary loopback ports. Set `BRAVE_PATH` to a Chromium executable or install the matching headless browser with `npx playwright-core install chromium --only-shell`. On macOS, the tests detect Brave in Applications.
