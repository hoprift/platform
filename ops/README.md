# Hoprift Ops

Run this package independently of the public lobby. Use Node.js 24 and npm.

## Explore the mock console

```sh
npm ci
npm run dev
```

Open [Hoprift Ops](http://127.0.0.1:5195/). Vite development and preview always serve synthetic data and display **Mock data**. Keep the server on loopback. All tabs share one simulated staff identity. Restarting clears decisions, alerts and history. Set `OPS_ROLE` to `viewer`, `moderator` or `admin` before starting. The default is `admin`.

- Review [report evidence](http://127.0.0.1:5195/#reports), submit a reason and find the decision in [Audit log](http://127.0.0.1:5195/#audit).
- Expand the failed Forma call in [trace tr-84010](http://127.0.0.1:5195/#traces/tr-84010). Follow **View logs** to the exception or compare retries across models in [Insights](http://127.0.0.1:5195/#insights).
- Open the bell to inspect an incident or configure outage, degradation, ping and disconnect thresholds. Alerts appear in the console.

## Connect a Hoprift environment

Run `npm ci` and `npm run build`. Supply the following settings to `npm start` through the server environment. The Node process serves both the build and its API. It binds to `127.0.0.1` on `PORT` (default 5196).

| Setting                                | Value                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `OPS_ENVIRONMENT`                      | `staging` or `production`. Each uses a separate database.                                                              |
| `OPS_ORIGIN`                           | Exact staff-facing HTTPS origin without a trailing slash. Local staging also accepts loopback HTTP.                    |
| `OPS_AUTH_ORIGIN`                      | Trusted HTTPS or loopback origin serving Hoprift Better Auth at `/api/auth/get-session`.                               |
| `OPS_STAFF`                            | JSON map of Hoprift account IDs to roles, for example `{"staff-example":"viewer"}`. Restart after changing grants.     |
| `OPS_STORE`                            | Absolute SQLite path outside the served build in an existing, private directory on persistent storage. Use one writer. |
| `OPS_INGEST_TOKEN`, `OPS_POLICY_TOKEN` | Two distinct server-only credentials of at least 32 characters each. Use a secret manager.                             |

Put the console behind an internal proxy. Sign staff in with Hoprift on a host that receives its session cookie. A separate hostname does not receive a host-only cookie. Preserve the browser origin, forward the session cookie and disable buffering for `/api/ops/stream`. Keep ingestion and policy routes private to the services that need them. Do not expose service credentials to the browser or use a `VITE_` prefix for them.

The server checks session expiry, account ID and staff role on requests and rechecks access during streaming. Connected environments start empty. Follow the [telemetry contract](TELEMETRY.md) to connect Kern, Studio, Forma, game servers and release jobs. Configure the consumers of moderation policy before relying on enforcement. A missing measurement stays unavailable. Producers with bounded queues can lose events during outages.

## Staff permissions

| Role      | Access                                                                                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Viewer    | Overview, games, servers and redacted logs.                                                                                                                                                                            |
| Moderator | Also reviews profiles, reports, usage, trace metadata and audit history. Can warn, suspend for 24 hours, restrict creation or publishing, add notes, disable or unpublish community games and reverse those decisions. |
| Admin     | Also sees email addresses, prompts, responses and operation inputs and outputs. Can configure alerts, ban players, remove games and reverse those decisions.                                                           |

Warnings and notes stay in history. Restore a player’s account or a specific capability independently, or lift all restrictions together. Restoring a moderated game returns it to its preceding state. First-party deployments are read-only.

## API and storage

[contracts.ts](contracts.ts) defines the staff API. Times are Unix milliseconds, displayed in the browser’s time zone. The browser refreshes `GET /api/ops` every five seconds. It sends the route in `X-Ops-Scope` and a view UUID in `X-Ops-View` to limit details and group refreshes into a single audit entry for up to five minutes. Omitting both headers requests a role-filtered bulk snapshot. The server audits each privileged bulk read.

- `POST /api/ops/actions` accepts a `ModerationRequest`. Send the revision captured when the operator selected the action. On 409, review the updated target before resubmitting. The server checks [permitted actions](actions.ts) and commits the decision, report resolution and audit entry together.
- `PUT /api/ops/alerts` saves admin alert rules. Both writes require a reason of 1–300 characters. Keep credentials and personal information out of reasons and diagnostic data.
- `GET /api/ops/stream` streams logs. In connected mode, follow the returned cursor with `/api/ops/logs?before=…` for older events or `/api/ops/audit?before=…` for older console entries. Search covers loaded pages.

The connected store keeps operational logs and aggregate samples for 14 days. The dashboard shows the latest 24 hours. Generation inputs and results expire after seven days and sanitized traces after 30 days. Console audit entries expire after 365 days. Player and game decision history is append-only and retained indefinitely. Account, catalog and report records persist until managed by the operator. Apply the same retention requirements to backups.

Token usage counts input and output across attempts, including retries. Cached and reasoning tokens are subsets of input and output respectively. Operation costs come from the producer. Player charges belong to the generation. See [usage normalization](integrations/usage.ts) for provider-specific fields and cost calculation.

## Checks

```sh
npm run format
npm run lint
npm test
```

Tests build and typecheck the app, then run Node API and browser tests on temporary loopback ports. Set `BRAVE_PATH` to a Chromium executable or install the matching headless browser with `npx playwright-core install chromium --only-shell`. On macOS, the tests detect Brave in Applications.

### Test with Kern and PostgreSQL

The optional integration test runs Better Auth, Kern and Ops against new local databases. It signs up a test account, saves a Studio project, files a report and checks moderation enforcement, trace correlation and database latency. It needs ports 5190 and 5191 free. Run it as a non-root user with the PostgreSQL server tools on `PATH` or set `PG_BIN` to their directory.

Use the Kern checkout containing the Ops integration. These commands assume that checkout is next to Ops.

```sh
npm ci --prefix ../kern/platform
cargo build --locked --manifest-path ../kern/platform/api/Cargo.toml
KERN_ROOT=../kern npm run test:connected
```
