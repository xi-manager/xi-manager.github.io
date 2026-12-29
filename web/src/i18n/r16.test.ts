// BRIEF 15: the new table overrides older keys, has an English text for every Portuguese one, and results are V/E/D in pt (a draw must never read as "D" = Derrota).
import { describe, expect, it } from 'vitest';
import { translate } from './index';
import { en16, pt16 } from './r16';

const PT_ONLY = new Set(['x_tqBuy', 'x_tqConfirmTitle']); // spelling fix of "táctico" -> "tático": no English counterpart

describe('r16 strings', () => {
  it('every pt key has an en text (except the spelling-only ones), with the same {variables}', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const [k, v] of Object.entries(pt16)) {
      if (PT_ONLY.has(k)) continue;
      expect(en16[k], k).toBeTruthy();
      // kickoffIn / spCountdown style texts may differ in wording but must use the same placeholders
      expect(vars(en16[k]), k).toBe(vars(v));
    }
  });

  it('results use V / E / D in Portuguese and W / D / L in English', () => {
    expect([translate('pt', 'wdlW'), translate('pt', 'wdlD'), translate('pt', 'wdlL')]).toEqual(['V', 'E', 'D']);
    expect([translate('en', 'wdlW'), translate('en', 'wdlD'), translate('en', 'wdlL')]).toEqual(['W', 'D', 'L']);
  });

  it('later table wins: the stale developer / "not verified" texts are gone', () => {
    expect(translate('pt', 'bellSoon')).toBe('Os avisos vêm do jogo, em inglês.');
    expect(translate('en', 'x_wlForced')).toBe('On this server paid features are always on.');
    expect(translate('pt', 'staffFreeOnly')).toContain('Não custa nada');
    expect(translate('pt', 'switchShort')).toBe('Mudar');
    expect(translate('pt', 'x_tqBuy')).toBe('Comprar relatório tático');
    expect(translate('pt', 'goalOpp')).toBe('Baliza do adversário ↑');
  });

  it('kick-off countdown has no seconds above one hour; the last-hour text has them', () => {
    expect(translate('en', 'kickoffIn', { d: 1, h: 2, m: 3 })).toBe('Kick-off in 1 d 2 h 3 min');
    expect(translate('pt', 'kickoffInSoon', { m: 4, s: 5 })).toBe('Começa dentro de 4 min 5 s');
  });

  it('English possessives of the review (C14)', () => {
    expect(translate('en', 'unlockSpy')).toBe("Unlocks the opponent's last five games.");
    expect(translate('en', 'descOpponent')).toContain("opponent's last five games");
  });
});
