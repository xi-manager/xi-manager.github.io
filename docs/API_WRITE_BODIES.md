# Write bodies still to verify (observed)

Pattern: GET model -> change fields -> POST the WHOLE model. Auth/headers as for all calls. Responses: StatusInfo {success, errorMessage, resultObjects}.

| Feature | Endpoint | Body | Cost | Status |
|---|---|---|---|---|
| Youth academy investment | POST saveYouthAcademy | the `youth` model from GET youth with `investmentId` and `talentTypeId` changed | in-game econ (levels: 0, 50 000, 100 000 ...) | VERIFIED 2026-12-29 |
| Promote youth player | POST promoteYouth | bare integer (the youth player id), JSON number | 30 000 econ (game text) | VERIFIED 2026-12-29 (body = youth playerId) |
| Sponsor activity | POST sponsorActivity | the SponsorInfo from GET checkSponsorActivity (`econ`, `token`, `type`, ...) with econ chosen; one per week | gives econ; original offers a video ad for a bigger pot: skip the ad | UNTESTED |
| Press article | POST press | {title, content} (content >= 250 chars gives a bonus of 250 000 econ the next Tuesday) | free | UNTESTED |
| Press comment | POST pressComment | {pressId, content?} (model `Comment`: check field names in models/press/Comment) | free | UNTESTED |
| Kudos | POST kudos?press_id=ID | bare id | free (kudosAvailable in pressList) | UNTESTED |
| Mark notifications read | POST readNotifications | bare integer (notification group: 500 squad, 700 press, 900 cup, 1400 ...) | free | UNTESTED |
| Settings (push) | POST updateSettings | the `settings` model with pushActive/pushSettings changed | free; not useful for a PWA | LOW |
| Shirt number | POST changeShirtNumber | the whole playerProfile model with `shirtNumber` changed | free | VERIFIED 2026-12-29 |
| Training camp | POST trainPlayer | edit model of the lineup screen (body UNKNOWN: read SquadLineupFragment) | costs `trainingCost` econ | NEEDS RESEARCH |
| Direct offers | POST placeDirectOffer {playerId, amount} / answerDirectOffer / acceptDirectOffer / declineDirectOffer / withdrawDirectOffer | BidInfo {playerId, amount} etc. | in-game econ | UNTESTED |
| Accept bid on my player | POST acceptBid | BidInfo | in-game econ | UNTESTED |

NOT allowed through the BFF: hireStaff, buyTacticsReport, evaluate/evaluatePlayer, saveCanvasObjectItems, updateTeam/editTeam, resign, sackPlayer, startSeason, placeBet, verifyGooglePurchase (X-Coins, purchases, destructive or unverified).
