# Notes on the game's web API (as used by XI Manager)

These notes describe how this client behaves towards the game's HTTP API. They are observations of the client's own traffic, not an official specification, and they can go out of date at any time.

## Base and identity
- Base URL: `https://api.xperteleven.com/api/`. JSON in and out.
- The client sends `Api-Protocol: 3`, `App-Version: <semver>`, `Platform: Web` and `X-Client: <name>/<version> (unofficial client; <repository>)`. The game does not check these.
- The game has no tokens: every authenticated call carries `User-Id`, `Password` and `User-Type` (2 = regular account, 1 = guest account) in request headers; team-scoped calls also carry `Team-Id`.
- `POST login {username, password}` returns the account (`username`, `userType`, `teams`, ...). Wrong credentials answer 401.

## Browser access (CORS)
- The API answers preflights with `Access-Control-Allow-Origin: *` and echoes the requested request headers. Real responses expose `X-Coins`, `Team-Econ`, `Team-Id`, `New-Game`, `Api-Protocol` and a few more.
- There is no `Access-Control-Max-Age`, so a browser repeats the preflight for almost every call.
- This is what lets XI Manager run without a server. If it changes, the daily `cors-watch` workflow opens an issue.

## Conventions
- Writes follow "GET the model, change it, POST the whole model back" (`updateSquad`, `updateTactics`, `updateSubstitutions`, `saveYouthAcademy`, ...).
- Write results are `{success, errorMessage, infoMessage, resultObjects, errorCode}`. **A non-empty `errorMessage` means failure even when `success` is `true`** (seen on `placeBid` under the minimum).
- Calls the account may not make answer `401 {"Message":"An error has occurred."}` (for example `leagueAdmin` of a league you do not administer). That is not a logout.
- Without a team, team-scoped reads answer 401.
- `X-Coins` (response header) is the account's X-Coin balance; `Team-Econ` is the team's funds.

## Reads the client uses
`betRound`, `bids`, `checkSponsorActivity`, `compareTeams`, `cup`, `economy`, `editTeam`, `fixture`, `gameFull`, `gameLineups`, `lastBetRound`, `lastFive`, `leagueAdmin`, `leagueLog`, `leaguePlayerStats`, `leagueStandings`, `leagueStats`, `listLeagues`, `myLastGames`, `newGames`, `playerForm`, `playerLeagueStats`, `playerProfile`, `pressList`, `shirtNumbers`, `squad`, `staffList`, `staffProfile`, `substitutions`, `tactics`, `teamLog`, `teamMenuItems`, `teamSquad`, `teamStats`, `transfer`, `transferHistory`, `youth`, plus `teams`, `settings` and `canvasObject` inside the editors.

## Writes the client may do
`updateTactics`, `updateSquad`, `updateSubstitutions`, `placeBid`, `sellPlayer`, `changeShirtNumber`, `promoteYouth`, `saveYouthAcademy`, `sponsorActivity`, `trainPlayer`, `readNotifications`, `buyTacticsReport`, `evaluate`, `updateTeam`, `answerTeamNameChange`, `press`, `pressComment`, `kudos`, `applyTeam`, `createLeague`, `checkLeagueName`, `searchLeague`, `hireStaff` (free periods only), `placeBet`, `saveCanvasObjectItems` and `changePlayerName` (only through guarded routes). Body shapes and limits are in [API_WRITE_BODIES.md](API_WRITE_BODIES.md) and in the validators of `web/src/direct/core.mjs`.

## Rules of the game that the client respects
- A squad may not go below 13 players.
- Transfer listings have a price range and a deadline; a bid under the current minimum fails with a message.
- The transfer market is closed in a private league that has not started its first season and has fewer than 6 active teams.
- Betting uses team funds, needs a choice for every match of the round and works once per round.
- Staff trials are free for a few days; longer periods cost X-Coins and the days add up.
- An account holds at most 3 teams.
- Commentary texts are English templates with placeholders (`[PLAYER]`, `[TEAM]`, `[ASSIST]`, `[SCORER]`, `[PLAYEROUT]`, `[PLAYERIN]`), whatever the account language.
- **Official league**: `applyTeam {name, leagueType: 1}` with NO `leagueId` returns `{success:true, resultObjects:{teamId}}` and places a free team at once in an official league (a division of a real league with human managers, 1 match a week). It counts toward the 3-team limit and cannot be undone through the API.
