// Round 8: no-server mode texts (login choice, where the data lives).
export const pt17 = {
  d_remember: 'Lembrar neste dispositivo',
  d_rememberOn: 'O teu login fica guardado só neste browser, para não teres de entrar sempre. Quem usar este aparelho consegue vê-lo: em computadores partilhados, desmarca.',
  d_rememberOff: 'Sem lembrar: o login fica só enquanto este separador estiver aberto.',
  d_localNote: 'Esta app não tem servidor: fala diretamente com o jogo a partir do teu browser. O login nunca sai daqui, exceto para o próprio jogo.',
};
export const en17: Record<keyof typeof pt17, string> = {
  d_remember: 'Remember on this device',
  d_rememberOn: 'Your login is kept in this browser only, so you do not have to sign in every time. Anyone using this device can see it: untick it on shared computers.',
  d_rememberOff: 'Not remembered: the login only lasts while this tab is open.',
  d_localNote: 'This app has no server: it talks to the game straight from your browser. Your login never leaves it, except to the game itself.',
};
