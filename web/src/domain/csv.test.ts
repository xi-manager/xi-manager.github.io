// Round 7: CSV export (pure text building; the download itself is a browser Blob).
import { describe, expect, it } from 'vitest';
import { BOM, csvCell, csvFileName, dateStamp, delimiterFor, historyCsv, squadCsv, toCsv, transfersCsv } from './csv';
import { mkPlayer, mkSquad } from './r11Fixtures';
import { parseHistoryPoints } from './trends';
import type { Deal } from './history';

const labels = { header: ['name', 'pos', 'slot', 'age', 'skill', 'form', 'shirt', 'skills', 'status'], pos: { 1: 'GK', 2: 'D', 3: 'MF', 4: 'F' }, slot: { 1: 'GK', 2: 'D', 3: 'MF', 4: 'F', 5: 'R', 10: 'O' }, lang: 'en' };

describe('cells', () => {
  it('quotes delimiter, quote and line breaks; numbers and booleans as they are', () => {
    expect(csvCell('plain', ';')).toBe('plain');
    expect(csvCell('a;b', ';')).toBe('"a;b"');
    expect(csvCell('a,b', ';')).toBe('a,b'); // a comma is only special when it is the delimiter
    expect(csvCell('say "hi"', ',')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines', ';')).toBe('"two\nlines"');
    expect(csvCell(12.5, ';')).toBe('12.5');
    expect(csvCell(Number.NaN, ';')).toBe('');
    expect(csvCell(true, ';')).toBe('1');
    expect(csvCell(null, ';')).toBe('');
    expect(csvCell(undefined, ';')).toBe('');
  });
  it('a text that a spreadsheet would run as a formula gets an apostrophe; a negative NUMBER is untouched', () => {
    for (const s of ['=SUM(A1)', '+1', '-2', '@x']) expect(csvCell(s, ';').startsWith("'")).toBe(true);
    expect(csvCell(-5, ';')).toBe('-5');
  });
});

describe('toCsv', () => {
  it('BOM first, CRLF between lines, final CRLF', () => {
    const text = toCsv(['a', 'b'], [[1, 'x'], [2, 'y']]);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.startsWith(BOM)).toBe(true);
    expect(text).toBe(`${BOM}a;b\r\n1;x\r\n2;y\r\n`);
  });
  it('delimiter by language: ; for Portuguese (Excel decimal comma), , for English', () => {
    expect(delimiterFor('pt')).toBe(';');
    expect(delimiterFor('en')).toBe(',');
    expect(toCsv(['a', 'b'], [['x,y', 1]], ',')).toBe(`${BOM}a,b\r\n"x,y",1\r\n`);
  });
});

describe('file names', () => {
  it('kind-YYYY-MM-DD.csv with the local date', () => {
    const d = new Date(2026, 11, 29, 23, 59);
    expect(dateStamp(d)).toBe('2026-12-29');
    expect(csvFileName('squad', d)).toBe('squad-2026-12-29.csv');
    expect(csvFileName('transfers', d)).toBe('transfers-2026-12-29.csv');
    expect(csvFileName('history', new Date(2027, 0, 5))).toBe('history-2027-01-05.csv');
  });
});

describe('squad, transfers and history files', () => {
  it('squad: header, one line per player (lineup order, then skill), status only when not fit, skill names in the language', () => {
    const squad = [...mkSquad().slice(0, 3), mkPlayer(99, 3, { slot: 3, skill: 9, status: 2, skills: [3] })];
    const csv = squadCsv(squad, labels);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('name,pos,slot,age,skill,form,shirt,skills,status');
    expect(lines).toHaveLength(1 + 4 + 1); // header + 4 players + the empty piece after the final CRLF
    expect(lines[1].startsWith('Player 1,GK,GK,28,6,6,1,')).toBe(true);
    const hurt = lines.find((l) => l.startsWith('Player 99'))!;
    expect(hurt.endsWith(',Injured')).toBe(true);
    expect(hurt).toContain('Free-kick specialist');
    expect(lines[1].endsWith(',')).toBe(true); // fit player: empty status
  });
  it('squad in Portuguese uses ; and the Portuguese skill name', () => {
    const csv = squadCsv([mkPlayer(1, 3, { slot: 3, skills: [3] })], { ...labels, lang: 'pt' });
    expect(csv.slice(1).split('\r\n')[0]).toBe('name;pos;slot;age;skill;form;shirt;skills;status');
    expect(csv).toContain('Especialista em livres');
  });
  it('transfers: direction word, date, price, newest first', () => {
    const deal = (n: number, date: string, direction: 'in' | 'out', price: number): Deal => ({ playerId: n, name: { fullName: `D${n}` }, age: 20 + n, skill: 5, prefPlayPosition: { id: 2 }, specialSkills: [], price, date, transferType: 1, direction });
    const csv = transfersCsv([deal(1, '2026-12-01T10:00:00+00:00', 'in', 0), deal(2, '2026-12-20T10:00:00+00:00', 'out', 4500)], { header: ['dir', 'date', 'name', 'age', 'skill', 'pos', 'price', 'type'], dir: { in: 'In', out: 'Out' }, pos: { 2: 'D' }, lang: 'en' });
    const lines = csv.slice(1).split('\r\n');
    expect(lines[1]).toMatch(/^Out,2026-12-\d\d,D2,22,5,D,4500,1$/);
    expect(lines[2]).toMatch(/^In,2026-12-\d\d,D1,21,5,D,0,1$/);
  });
  it('history series: one line per snapshot with the averages', () => {
    const points = parseHistoryPoints({
      series: [
        { at: '2026-12-28T10:00:00.000Z', day: '2026-12-28', funds: 1000, bids: 50, players: [{ id: 1, n: 'A', age: 20, skill: 4, form: 6, slot: 1, pos: 1 }, { id: 2, n: 'B', age: 21, skill: 6, form: 8, slot: 5, pos: 3 }] },
      ],
    });
    const csv = historyCsv(points, { header: ['at', 'day', 'funds', 'bids', 'players', 'skill', 'form', 'xi'], lang: 'en' });
    expect(csv.slice(1).split('\r\n')[1]).toBe('2026-12-28T10:00:00.000Z,2026-12-28,1000,50,2,5,7,4');
  });
  it('no secrets: the files only contain the columns above', () => {
    const csv = squadCsv(mkSquad(), labels);
    expect(csv.toLowerCase()).not.toMatch(/token|cookie|password|session/);
  });
});
