# Ops telemetry for service producers

Use [`batchSchema` and `TelemetryBatch`](server/schema.ts) for writes. [`contracts.ts`](contracts.ts) defines the shared entities and the staff-facing `Snapshot`. A snapshot includes fields that producers cannot write, including revisions, player sanctions, report status and audit entries.

## Submit a batch

Send `POST /api/ops/ingest` with `Content-Type: application/json` and `Authorization: Bearer <OPS_INGEST_TOKEN>`. Use the destination environment’s private service endpoint. Ingestion and policy lookup require distinct server-only tokens of at least 32 characters. Keep both out of clients and logs. Both routes reject requests carrying a browser `Origin`.

Send one JSON object of at most 2,000,000 UTF-16 code units. Include at least one nonempty array or an `api` object. Unknown fields or a single invalid entry reject the entire batch. Success returns `202 {"accepted":true}`. Check credentials and origin on `401`, correct invalid batches on `400`, and handle service unavailability on `503`.

| Field                                  | Maximum per batch | Source                                                                             |
| -------------------------------------- | ----------------: | ---------------------------------------------------------------------------------- |
| `games`, `players`, `reports`          |          500 each | Catalog, account and report records                                                |
| `deployments`, `generations`           |          500 each | Release events and generation attempts                                             |
| `servers`, `frames`, `logs`, `history` |        1,000 each | Heartbeats, frame readings, structured events and complete `Sample` records        |
| `api`                                  |          1 object | `Sample` without `players` or `matches`. Ops derives both from current heartbeats. |

Use integer Unix milliseconds for timestamps. Substitute real event times and IDs in the examples below. Omit unknown optional measurements. Use zero only for measured zero and defer records missing required values. Strip credentials and private content before sending.

### Game server heartbeat

Send a complete reading per stable instance ID more often than every 30 seconds. Ops uses receipt time and marks stale instances offline. Optional `cpu`, `memory` and `lossPct` are percentages from 0 to 100.

```json
{
    "servers": [
        {
            "id": "arena-eu-1",
            "gameId": "arena",
            "region": "eu-central",
            "status": "healthy",
            "uptimeSeconds": 870,
            "players": 12,
            "matches": 2,
            "sessions": 12
        }
    ]
}
```

For client performance, the authenticated game middleware can submit `{"frames":[{"serverId":"arena-eu-1","at":1797609600000,"fps":59.5}]}`. Use the server's own clock and instance ID. Ops averages readings from 0 to 1,000 FPS over the last 30 seconds. A frame sample cannot start a server or keep its heartbeat alive.

### Deployment

Send a release once it goes live. Ops deduplicates by game, version and timestamp, even if the catalog record arrives later. Saved project versions belong in `games[].versions`.

```json
{
    "deployments": [{ "gameId": "arena", "version": "1.4.0", "at": 1797609600000 }]
}
```

### Generation

Use a unique `traceId` per attempt. Link the originating request with `requestTraceId` when available. Record player tokens debited in `charged` and provider costs in each operation’s `costUsd`. Only successful attempts may include a resulting `version`. This cancellation occurred before any operation began.

```json
{
    "generations": [
        {
            "traceId": "attempt-42",
            "sessionId": "studio-8",
            "gameId": "arena",
            "playerId": "p-7",
            "at": 1797609660000,
            "model": "model-a",
            "config": "{}",
            "durationMs": 35,
            "status": "cancelled",
            "charged": 0,
            "operations": []
        }
    ]
}
```

### Structured log

Use a stable event name in `message`. Propagate the request trace across services with [the emitter](integrations/emitter.mjs). Include `spanId` when available. Retries with the same trace, span and timestamp replace the prior log, while logs without spans can duplicate. Keep prompts and generated content out of logs.

```json
{
    "logs": [
        {
            "at": 1797609660035,
            "service": "Studio",
            "level": "info",
            "message": "generation.cancelled",
            "traceId": "attempt-42"
        }
    ]
}
```

### Tool spans in generation traces

For Forma and Kern events named `http.*`, `function.*` or `mcp.*`, send the completion time in `at` and include `durationMs` and a distinct `spanId`. Ops adds these spans to generation timelines and operation rankings while the logs are retained (14 days). The trace must identify a single generation through `traceId` or `requestTraceId`. The calculated start must fall within that generation and any game, player or session IDs must agree. Untimed feature markers remain in logs.

Use the same operation ID and span ID when reporting a call through both channels. The generation supplies billing and usage. Log spans supply timing and parent span IDs, which indicate nesting and may refer to a service outside the generation.

## Look up moderation policy

Send `GET /api/ops/policy?playerId=p-7&gameId=arena` with `Authorization: Bearer <OPS_POLICY_TOKEN>`. URL-encode each ID. Only `playerId` is required. A `200` response includes `blocked` for bans or active suspensions, `restrictions` as a string array and `gameBlocked` for unpublished, disabled or removed games. Optional `warningAt` gives the latest successful warning time. Unknown records yield no corresponding blocks. Continue checking identity, ownership and access in the calling service.
