// CSV export (round 7). Client side only: the text is built here and handed to a Blob (domain/download.ts); nothing is sent anywhere.
// - UTF-8 BOM first, so Excel opens accents correctly.
// - Delimiter: ';' for pt-PT (Excel there uses the comma as the decimal mark), ',' for English.
// - CRLF line ends; every cell that could be read as a formula by a spreadsheet (starts with = + - @ TAB CR) gets a leading apostrophe.
// - Only game data about the owner's own team goes in: no cookies, no tokens, no ids of the account.
import type { Player } from '../api/types';
import type { Deal } from './history';
import { skillName } from './skills';
import type { HistoryPoint } from './trends';

export const BOM = '﻿';
export type Cell = string | number | boolean | null | undefined;

export const delimiterFor = (lang: string): string => (lang === 'en' ? ',' : ';');

/** Quotes a cell when needed and neutralises spreadsheet formulas in text cells. Numbers are written as they are. */
export function csvCell(v: Cell, delimiter: string): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s.includes(delimiter) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The whole file text: BOM + header + rows, CRLF separated. */
export function toCsv(header: string[], rows: Cell[][], delimiter: string = ';'): string {
  const line = (cells: Cell[]) => cells.map((c) => csvCell(c, delimiter)).join(delimiter);
  return `${BOM}${[line(header), ...rows.map(line)].join('\r\n')}\r\n`;
}

const p2 = (n: number): string => String(n).padStart(2, '0');
/** Local date YYYY-MM-DD. */
export const dateStamp = (d: Date): string => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

export type CsvKind = 'squad' | 'transfers' | 'history';
/** `squad-2026-12-29.csv`, `transfers-2026-12-29.csv`, `history-2026-12-29.csv`. */
export const csvFileName = (kind: CsvKind, d: Date = new Date()): string => `${kind}-${dateStamp(d)}.csv`;

/** Texts of the header row and of the position / slot words (pt or en, supplied by the screen). */
export interface SquadCsvLabels {
  header: string[]; // 9 columns: name, preferred position, lineup slot, age, skill, form, shirt, special skills, status
  pos: Record<number, string>;
  slot: Record<number, string>;
  lang: string;
}

export function squadCsv(players: Player[], l: SquadCsvLabels): string {
  const rows = [...players]
    .sort((a, b) => a.lineupPosition.id - b.lineupPosition.id || b.skill - a.skill || a.name.fullName.localeCompare(b.name.fullName))
    .map<Cell[]>((p) => [
      p.name.fullName,
      l.pos[p.prefPlayPosition.id] ?? '',
      l.slot[p.lineupPosition.id] ?? '',
      p.age,
      p.skill,
      p.form,
      p.shirtNumber > 0 ? p.shirtNumber : '',
      p.specialSkills.map((id) => skillName(id, l.lang === 'en' ? 'en' : 'pt')).join(' / '),
      p.status.type === 10 ? '' : (p.status.text ?? ''),
    ]);
  return toCsv(l.header, rows, delimiterFor(l.lang));
}

export interface TransfersCsvLabels {
  header: string[]; // direction, date, name, age, skill, position, price, type
  dir: { in: string; out: string };
  pos: Record<number, string>;
  lang: string;
}

export function transfersCsv(deals: Deal[], l: TransfersCsvLabels): string {
  const rows = [...deals]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map<Cell[]>((d) => [l.dir[d.direction], d.date ? dateStamp(new Date(d.date)) : '', d.name.fullName, d.age, d.skill, l.pos[d.prefPlayPosition.id] ?? '', d.price, d.transferType]);
  return toCsv(l.header, rows, delimiterFor(l.lang));
}

export interface HistoryCsvLabels {
  header: string[]; // moment, day, funds, bids, players, average skill, average form, average skill of the XI
  lang: string;
}

export function historyCsv(points: HistoryPoint[], l: HistoryCsvLabels): string {
  const rows = points.map<Cell[]>((p) => [p.at, p.day, p.funds, p.bids, p.count, p.avgSkill, p.avgForm, p.xiAvgSkill]);
  return toCsv(l.header, rows, delimiterFor(l.lang));
}
