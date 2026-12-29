// Round 7g-A (BRIEF 15, UX review part A, docs/ux/REVIEW.md). Merged LAST in i18n/index.tsx: a key defined here overrides the older tables.
// pt-PT is the source of truth. Texts of the review's "Quick wins" are used verbatim.
export const pt16 = {
  // C1: results as V/E/D (the class names stay W/D/L)
  wdlW: 'V',
  wdlD: 'E',
  wdlL: 'D',

  // C5: next-match card
  kickoffIn: 'Começa dentro de {d} d {h} h {m} min',
  kickoffInSoon: 'Começa dentro de {m} min {s} s',
  notifEnable: 'Avisar quando acabar',
  notifNote: 'Só funciona com a app aberta.',

  // C2: staff
  staffIntro: 'O pessoal desbloqueia dados do jogo. O período de teste é grátis; mais dias custam X-Coins e pedem sempre confirmação.',
  staffPaid: '{n} dias: {cost} X-Coins',
  staffPaidUnknown: '{n} dias: o jogo não indica o preço',
  staffFreeOnly: 'Não custa nada. Quando acabar, podes comprar mais dias com X-Coins.',

  // C3: texts that were stale
  bellSoon: 'Os avisos vêm do jogo, em inglês.',
  teNoShield: 'O escudo e o equipamento editam-se em Escritório › Identidade.',
  spNoAds: 'O XI Manager nunca mostra anúncios: recolhes o montante normal.',

  // C4: no developer voice
  tacticsHelp: 'Os níveis são os números do próprio jogo.',
  trDuration: 'Duração indicada pelo jogo: {n}.',
  x_wlForced: 'Neste servidor as funções pagas estão sempre ligadas.',
  leagueBoardNote: 'O jogo não diz o que cada quadro mede.',
  scorersNote: 'O jogo não diz o que cada quadro mede.',

  // C8, C7, C6, C15
  switchShort: 'Mudar',
  tapPlayerHelp: 'Toca num jogador para o mover ou trocar.',
  x_tqBuy: 'Comprar relatório tático',
  x_tqConfirmTitle: 'Comprar relatório tático',
  errorNetwork: 'Sem ligação ao XI Manager. Verifica a internet e tenta outra vez.',

  // C9: busy labels that say what is happening
  r16_bidding: 'A licitar…',
  r16_listing: 'A pôr à venda…',
  r16_paying: 'A pagar…',
  r16_hiring: 'A contratar…',
  r16_marking: 'A marcar…',

  // C11, U5: no duplicated words
  subsAutoSwitch: 'Deixar o adjunto fazer trocas',
  showRatings: 'Mostrar notas',
  subsApply: 'Adicionar à lista',
  r16_subsUpdate: 'Atualizar a troca',

  // L10, L25: the arrow is part of the top goal label
  goalOpp: 'Baliza do adversário ↑',

  // L3: short tab label (the strip must fit one row at 360 px)
  r16_tabTable: 'Tabela',

  // IA1: Jogos = my team's games
  r16_gamesUpcoming: 'Próximos jogos',
  r16_gamesResults: 'Resultados',
  r16_gamesShowAll: 'Ver todos ({n})',
  r16_gamesLeagueLink: 'Tabela e calendário da liga',

  // C4 / owner decision 3: scorer boards named like the original app; league boards hidden when everything is 0
  r16_boardGoals: 'Golos',
  r16_boardAssists: 'Assistências',
  r16_boardX11: 'X11',
  r16_boardsAllZero: 'Ainda não há dados nos quadros da liga.',

  // U1: youth investment confirmation
  r16_yConfirmTitle: 'Confirmar investimento',
  r16_yConfirmBody: 'Investimento: {n} por período (cobrado pelo jogo).',
  r16_yConfirmGo: 'Guardar e investir {n}',

  // V5: countdown without seconds above one hour
  r16_spCountdownLong: 'Faltam {d} d {h} h {m} min',
};

/**
 * English. NOT typed against pt16 on purpose: it also carries the grammar fixes (C14) of keys whose Portuguese text did not change.
 * Every key of pt16 must be here too, EXCEPT x_tqBuy / x_tqConfirmTitle (the Portuguese spelling "táctico" -> "tático" has no English counterpart).
 */
export const en16: Record<string, string> = {
  wdlW: 'W',
  wdlD: 'D',
  wdlL: 'L',

  kickoffIn: 'Kick-off in {d} d {h} h {m} min',
  kickoffInSoon: 'Kick-off in {m} min {s} s',
  notifEnable: 'Notify me when it ends',
  notifNote: 'Only while the app is open.',

  staffIntro: 'Staff unlock game data. The trial is free; extra days cost X-Coins and always ask you to confirm.',
  staffPaid: '{n} days: {cost} X-Coins',
  staffPaidUnknown: '{n} days: the game gives no price',
  staffFreeOnly: 'It costs nothing. When it ends, you can buy more days with X-Coins.',

  bellSoon: 'Alerts come from the game, in English.',
  teNoShield: 'Edit the shield and kit in Office › Identity.',
  spNoAds: 'XI Manager never shows ads: you collect the normal amount.',

  tacticsHelp: "Levels are the game's own numbers.",
  trDuration: 'Duration given by the game: {n}.',
  x_wlForced: 'On this server paid features are always on.',
  leagueBoardNote: 'The game does not say what each table measures.',
  scorersNote: 'The game does not say what each table measures.',

  switchShort: 'Switch',
  tapPlayerHelp: 'Tap a player to move or swap them.',
  errorNetwork: "Can't reach XI Manager. Check your connection and try again.",

  r16_bidding: 'Bidding…',
  r16_listing: 'Listing…',
  r16_paying: 'Paying…',
  r16_hiring: 'Hiring…',
  r16_marking: 'Marking…',

  subsAutoSwitch: 'Let the assistant make changes',
  showRatings: 'Show ratings',
  subsApply: 'Add to the list',
  r16_subsUpdate: 'Update the change',

  goalOpp: "Opponent's goal ↑",

  r16_tabTable: 'Table',

  r16_gamesUpcoming: 'Upcoming games',
  r16_gamesResults: 'Results',
  r16_gamesShowAll: 'Show all ({n})',
  r16_gamesLeagueLink: 'League table and fixtures',

  r16_boardGoals: 'Goals',
  r16_boardAssists: 'Assists',
  r16_boardX11: 'X11',
  r16_boardsAllZero: 'The league tables have no data yet.',

  r16_yConfirmTitle: 'Confirm investment',
  r16_yConfirmBody: 'Investment: {n} per period (charged by the game).',
  r16_yConfirmGo: 'Save and invest {n}',

  r16_spCountdownLong: '{d} d {h} h {m} min left',

  // C14: English possessives (the Portuguese texts are unchanged)
  descOpponent: "Head to head, comparison, expected XI and the opponent's last five games.",
  unlockSpy: "Unlocks the opponent's last five games.",
  mpShotsDesc: "Each team's chances and how they ended: saved, off target, goal.",
  newsNote: "The texts are the game's own (in English), with the names filled in. Teams open their page.",
  nfIntro: "The game's alerts in plain language. The texts are the game's own (in English).",
};
