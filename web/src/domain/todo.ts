// "O que falta": the honest list of what the XI Manager does NOT do yet (from docs/FEATURES.md and the write-body table).
// Short, with the reason. Texts are in both languages here (data, not UI chrome).
// Round 7e: round betting (Liga > Apostas) is DONE and no longer listed; the stake is fixed by the game (see docs/FEATURES.md).
// Round 7c: getting a team (play now in a public league, a private league of my own, joining a friend's league by name or ID) is DONE and no
// longer listed; what is still missing is asking for a team in an official league (type 1), which is not verified.
// Round 7: season dashboard, squad analyser, best-XI suggestion, watchlist, trends from the server's snapshots, CSV export and
// the share card are DONE and no longer listed (round 7b: best XI also suggests captain and set pieces); what is still missing about them is below.
// Round 7g (BRIEF 15, UX review part A): Jogos = my team's games, 4-tab strips, Home slimmed down and the review's quick wins are DONE.
// Still open from the review (part B): the compact player sheet, the Market tabs, the chart redraw.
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
    pt: { title: 'Nível e forma do plantel antes da primeira visita', why: 'O jogo só mostra o "agora". Os fundos reconstroem-se a partir dos movimentos que o jogo lista, mas o nível e a forma só começam a ser registados na primeira vez que abres a app (uma fotografia de 6 em 6 horas, quando a abres) e não se podem reconstruir para trás.' },
    en: { title: 'Squad skill and form from before the first visit', why: 'The game only shows "now". Funds are rebuilt from the movements the game lists, but skill and form only start being recorded the first time you open the app (one snapshot every 6 hours, when you open it) and cannot be rebuilt backwards.' },
  },
  {
    id: 'directOffers',
    group: 'gated',
    pt: { title: 'Ofertas diretas: fazer e responder; aceitar licitações pelos teus jogadores', why: 'Na liga onde testámos (Zupra League 71) o jogo responde "DirectTransferNotActive": as ofertas diretas estão desativadas; numa conta sem Economista a resposta é outra (exige o Economista). Só podemos oferecê-las quando o jogo as ativar numa liga; entretanto só se leem. Aceitar uma licitação só funciona quando o jogo a marca como aceitável.' },
    en: { title: 'Direct offers: make and answer them; accept bids on your players', why: 'In the league where we tested (Zupra League 71) the game answers "DirectTransferNotActive": direct offers are switched off; an account without the Economist gets a different answer (it requires the Economist). We can only offer them once the game turns them on in a league; until then they are read only. Accepting a bid only works when the game marks it acceptable.' },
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
