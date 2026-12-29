// "O que falta": the honest list of what the XI Manager does NOT do yet (from docs/FEATURES.md and the write-body table).
// Short, with the reason. Texts are in both languages here (data, not UI chrome).
// Round 7e: round betting (Liga > Apostas) is DONE and no longer listed; the stake is fixed by the game (see docs/FEATURES.md).
// Round 7c: getting a team (play now in a public league, a private league of my own, joining a friend's league by name or ID) is DONE and no
// longer listed; what is still missing is asking for a team in an official league (type 1), which is not verified.
// Round 7: season dashboard, squad analyser, best-XI suggestion, watchlist, trends from the server's snapshots, CSV export and
// the share card are DONE and no longer listed (round 7b: best XI also suggests captain and set pieces); what is still missing about them is below.
// Round 7g (BRIEF 15, UX review part A): Jogos = my team's games, 4-tab strips, Home slimmed down and the review's quick wins are DONE.
// Still open from the review (part B): the "Pronto para o jogo?" checklist on Home, the compact player sheet, the Market tabs, the chart redraw.
// Round 6e: shield and kit editor, press writing, player renaming, tactics reports and evaluation are DONE (paid ones opt-in).
// Round 6d: collecting the sponsor money, marking alerts as read, the training camp, the team editor basics (name request,
// arena, fan club) and the substitution conditions are DONE and no longer listed.
export type TodoGroup = 'next' | 'gated' | 'never';
export interface TodoItem {
  id: string;
  group: TodoGroup;
  pt: { title: string; why: string };
  en: { title: string; why: string };
}

export const TODO: TodoItem[] = [
  {
    id: 'readyChecklist',
    group: 'next',
    pt: { title: 'Lista "Pronto para o jogo?" no Início', why: 'Onze válido, táticas, substituições e adversário numa só vista, cada linha a levar ao sítio onde se corrige. Está desenhada (revisão de UX), ainda não foi construída.' },
    en: { title: '"Ready for the match?" checklist on Home', why: 'Valid XI, tactics, substitutions and opponent in one glance, each line leading to where it is fixed. It is designed (UX review) but not built yet.' },
  },
  {
    id: 'leagueBoardNames',
    group: 'gated',
    pt: { title: 'Nomes dos quadros da liga (Estatísticas)', why: 'O jogo não diz o que cada quadro mede, por isso aparecem como "Quadro 1/2/3" e os que têm tudo a 0 ficam escondidos. Os marcadores têm o nome da app original: Golos, Assistências e X11.' },
    en: { title: 'Names of the league tables (Statistics)', why: 'The game does not say what each table measures, so they show as "Table 1/2/3" and tables with every value at 0 are hidden. The scorer boards use the names of the original app: Goals, Assists and X11.' },
  },
  {
    id: 'pushAlerts',
    group: 'next',
    pt: { title: 'Avisos com a app fechada (push) para leilões vigiados e jogos', why: 'Os lembretes só aparecem com a app aberta (sino e Início). Push exigiria um serviço no servidor, que ainda não existe.' },
    en: { title: 'Alerts with the app closed (push) for watched auctions and games', why: 'Reminders only show while the app is open (bell and Home). Push would need a service on the server, which does not exist yet.' },
  },
  {
    id: 'historyBefore',
    group: 'gated',
    pt: { title: 'Tendências antes de o servidor ter visto a equipa', why: 'O jogo só mostra o "agora": o histórico começa no primeiro instantâneo (um de 6 em 6 horas, com o servidor ligado) e não se pode reconstruir para trás.' },
    en: { title: 'Trends from before the server first saw the team', why: 'The game only shows "now": the history starts at the first snapshot (one every 6 hours while the server is on) and cannot be rebuilt backwards.' },
  },
  {
    id: 'officialLeague',
    group: 'gated',
    pt: { title: 'Pedir equipa numa liga oficial (1 jogo por semana)', why: 'O fluxo "Request a team" da liga oficial não foi verificado: não se sabe o que o jogo pede nem se gasta algo. Por isso o XI Manager não o oferece.' },
    en: { title: 'Request a team in an official league (1 match per week)', why: 'The official league "Request a team" flow is not verified: we do not know what the game asks for or whether it costs anything, so XI Manager does not offer it.' },
  },
  {
    id: 'directOffers',
    group: 'gated',
    pt: { title: 'Ofertas diretas: fazer e responder; aceitar licitações pelos teus jogadores', why: 'O jogo responde "DirectTransferNotActive": as ofertas diretas não estão ativas agora. As ofertas só se leem.' },
    en: { title: 'Direct offers: make and answer them, accept bids on your players', why: 'The game answers "DirectTransferNotActive": direct offers are not active right now. Offers are read only.' },
  },
  {
    id: 'faceAccessory',
    group: 'never',
    pt: { title: 'Acessório pago na cara dos jogadores', why: 'Custa 150 X-Coins por peça. O editor de caras só usa opções gratuitas.' },
    en: { title: 'Paid accessory on a player face', why: 'It costs 150 X-Coins per item. The face editor only uses free options.' },
  },
  {
    id: 'chat',
    group: 'never',
    pt: { title: 'Chat da liga', why: 'Usa um protocolo que ainda não conhecemos.' },
    en: { title: 'League chat', why: 'It uses a protocol we do not know yet.' },
  },
  {
    id: 'shop',
    group: 'never',
    pt: { title: 'Loja de X-Coins, anúncios e convites', why: 'O XI Manager nunca compra X-Coins nem gasta dinheiro real, e nunca mostra anúncios. As funções pagas só gastam X-Coins que já tens, com o interruptor ligado e o preço confirmado.' },
    en: { title: 'X-Coin shop, ads and invites', why: 'XI Manager never buys X-Coins or spends real money, and never shows ads. Paid features only spend X-Coins you already have, with the switch on and the price confirmed.' },
  },
];

export const todoByGroup = (g: TodoGroup): TodoItem[] => TODO.filter((x) => x.group === g);
