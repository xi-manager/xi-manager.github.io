// BRIEF 15: the new stylesheet uses tokens only (no colour literals) and carries the layout fixes of the review.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/theme/r16.css'), 'utf8');
const rules = css.replace(/\/\*[\s\S]*?\*\//g, ''); // comments may talk about colours

describe('r16.css', () => {
  it('has no colour literals', () => {
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(rules).not.toMatch(/\brgba?\(|\bhsla?\(/);
  });

  it('L1: pitch rows are a grid that shrinks the tokens instead of wrapping them', () => {
    expect(rules).toMatch(/\.pitchboard \.pitch-row\s*{[^}]*grid-auto-flow:\s*column/);
    expect(rules).toMatch(/grid-auto-columns:\s*minmax\(0,\s*76px\)/);
    expect(rules).toMatch(/\.pitchboard \.token\s*{[^}]*width:\s*100%/);
  });

  it('L2: with the detail pane on, the squad pitch and list stack', () => {
    expect(rules).toMatch(/\.app\.has-pane \.two\s*{[^}]*grid-template-columns:\s*1fr;/);
  });

  it('L5: the league table drops V, E, D and goals below 480 px', () => {
    expect(rules).toMatch(/@media \(max-width: 479px\)\s*{\s*table\.league \.col-opt\s*{\s*display:\s*none/);
  });

  it('a hidden replay bar really is hidden (the author rule would otherwise beat the attribute)', () => {
    expect(rules).toMatch(/\.replaybar\[hidden\]\s*{\s*display:\s*none/);
  });
});
