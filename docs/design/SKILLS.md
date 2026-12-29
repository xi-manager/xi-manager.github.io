# Special skills (specialSkills[] ids) - source: the game's own texts, re-written in our words

Players carry `specialSkills: number[]` (squad, tactics opponentPlayers, market, profile). Draw OUR OWN icons (SVG, no original assets). pt-PT label + short description + the tactic setting it relates to. "tactic" = field of the tactics model; "role" = squad `roles` field. Confidence H = description found verbatim in the game text; M = matched by name/semantics.

| id | Name (enum) | pt-PT label | What the game says (EN, summarised) | Relates to | Conf |
|---|---|---|---|---|---|
| 1 | Heart | Coração | Deep feelings for the club (needs 14 competitive games or 3 months at the club). Performs ~5% better; when struggling +3% more (8% total) | - | H |
| 24 | GoldHeart | Coração de ouro | Club legend (100 competitive matches). Performs ~5% better; when struggling +6% more (11% total) | - | H |
| 2 | Allround | Polivalente | Can play any position with a small loss: outfield players at 85% (instead of 60%) elsewhere; goalkeepers 60% outfield | lineup | H |
| 3 | Freekick | Especialista em livres | Twice as good on free kicks as an equal-skill player | role freeKicker | H |
| 4 | Cool | Sangue-frio | Handles pressure; better at penalties (goalkeepers better at saving them); somewhat better late in matches and extra time | role penaltyTaker | H |
| 5 | Intelligent | Inteligente | Reads the game; useful in defence and attack; defenders/GK ward off chances by reading opponents; better as playmaker | role playMaker | H |
| 6 | Stamina | Resistência | Gets tired less; the advantage depends on how the team plays; pressure and aggression tire players more | tactic pressure, aggression | H |
| 7 | Fragile | Frágil | (no game text found) name only: probably injury-prone. Show name, no description | injurySubs | M |
| 8 | Trainer | Gosta de treinar | Enjoys training: form increases +25%, form drops -25% | - | M |
| 9 | MoneyMan | Mercenário | Performs considerably better WITH a win bonus, below capacity without | tactic winMoney | H |
| 10 | Leader | Líder | Perfect as captain; if one of the better players, inspires the team (especially when struggling); dislikes competing leaders | role captain | H |
| 11 | Cheater | Batoteiro | Actor that often gains advantages; more yellow/red cards (especially vs a skilled referee); performs better with cheating tactics | tactic cheat | H |
| 12 | Tough | Duro | Tackles hard; more yellow/red cards; performs worse when the team plays careful, better when it plays hard ("bruise") | tactic aggression | H |
| 13 | Talker | Refilão | Complains a lot to the referee; more yellow/red cards | - | H |
| 14 | Moody | Temperamental | Performance varies with mood, from 30% below to 30% above normal | - | H |
| 15 | Diva | Diva | Thinks he is better, fits in worse with others, adapts slower; wants his favourite shirt number and plays a bit worse without it | shirt number (`favoriteNumber`) | H |
| 16 | Shooter | Remate de longe | Excellent from outside the box; performs best shooting from distance; fairly good on free kicks | role freeKicker | H |
| 17 | Header | Cabeceador | Dominant in the air; more efficient on headers | longball | M |
| 18 | Quick | Rápido | Very fast; more efficient one-on-one vs the goalkeeper; defenders can catch attackers on the break | - | H |
| 19 | GoalInstinct | Faro de golo | Good sense of where the goal is; performs best in the penalty area | - | H |
| 20 | GoodPostion | Bom posicionamento (GR) | Positions himself well; better at saving long shots | goalkeeper | H |
| 21 | AirKing | Rei dos ares (GR) | Good at defending against crosses | goalkeeper | M |
| 22 | OneOnOne | Um-contra-um (GR) | Better than other goalkeepers at stopping breakaways | goalkeeper | H |
| 23 | Reflexes | Reflexos (GR) | Quick reactions; good at saving shots inside the penalty area | goalkeeper | H |
| 0 / unknown | - | - | Ignore 0. Unknown ids: show "Especialidade #n" | - | - |

Rules for the UI: show the original game's effects as TEXT of the game, do not invent numbers or claim a tactic "will win". Use the label "Segundo o jogo".
