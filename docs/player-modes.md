# Player modes on the platform

The landing page opens Studio with a URL-encoded prompt draft. Studio owns mode selection and submission. The draft is visible in the URL and browser history. No game ID, capacity, party or mode is inferred from the text.

The account bridge requires playerMode for create. Singleplayer creation uses maxPlayers 1. Legacy updates without a mode remain compatible with the solo default. Studio multiplayer projects store intent only. Studio and the project API own persistence, legacy reads, duplication and restore. The platform currently has no trusted Studio room adapter or published project launch endpoint.

The lobby checks registered game IDs and the SDK room capacities. Apex and Riptide keep their existing launch flow. Castaway is local only. The classic script in src/entries/hoprift-social.ts mirrors SDK limits because it runs without module imports. Keep these synchronized when registering a new runtime. Missing adapter options are supported only for registered legacy game clients. An explicit solo or mismatched configuration disables room entry and automatic navigation.

The local Star Dash and Reflex Rush demos do not change party membership. During active play the platform ignores automatic launch callbacks and rejects party invitations, joins and shared starts while leaving friend and message requests available. A shared group URL identifies a social party only. The SDK asks before joining it. The API must validate membership, game and capacity atomically when accepting a link, issuing a ticket or adding a player. The client cannot inspect another party by link before joining or prevent races between a roster check and a write.

Run npm run build, npm run test:bridge, npm run test:landing and node --test tests/player-mode.test.mjs. Live multi-account tests additionally require the local auth service, party API and running game servers.
