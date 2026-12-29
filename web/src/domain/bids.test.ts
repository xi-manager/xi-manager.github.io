import { describe, expect, it } from 'vitest';
import bidsFixture from '../../fixtures/bids.json';
import { parseBids, parseBidsModel } from './bids';

describe('parseBidsModel (real GET bids shape)', () => {
  const model = parseBidsModel(bidsFixture);

  it('reads the pending bids from bidsList with every field the UI shows', () => {
    expect(model.bids).toHaveLength(2);
    expect(model.bids[0]).toEqual({
      transferId: 14270101,
      name: 'Rui Valente',
      amount: 56200,
      price: 56200,
      bidLimit: 61900,
      deadline: '2026-12-29T22:15:00+01:00',
      position: 'MF',
      skill: 41,
      age: 24,
    });
    expect(model.bids[1].name).toBe('Ivo Sampaio');
    expect(model.bids[1].bidLimit).toBe(0);
    expect(model.bids[1].position).toBe('D');
  });

  it('reads the own listings from playersForSaleList', () => {
    expect(model.forSale).toHaveLength(1);
    expect(model.forSale[0]).toMatchObject({ transferId: 14270201, name: 'Nuno Beirao', price: 250000, position: 'F', skill: 47, age: 31 });
  });

  it('keeps the API timestamp (+01:00) as the same instant, whatever the device zone', () => {
    const d = model.bids[0].deadline as string;
    expect(new Date(d).toISOString()).toBe('2026-12-29T21:15:00.000Z');
  });

  it('parseBids returns only the pending bids', () => {
    expect(parseBids(bidsFixture)).toEqual(model.bids);
  });

  it('empty lists in the real shape give empty results', () => {
    const empty = parseBidsModel({ bidsList: [], evaluatedPlayerList: [], directBidsList: [], directOffersList: [], playersForSaleList: [] });
    expect(empty).toEqual({ bids: [], forSale: [] });
  });
});

describe('parseBidsModel tolerance', () => {
  it('unknown or broken payloads never throw and give empty lists', () => {
    for (const raw of [undefined, null, 42, 'x', {}, { bidsList: 'nope' }, { playersForSaleList: {} }]) {
      expect(parseBidsModel(raw)).toEqual({ bids: [], forSale: [] });
    }
  });

  it('skips list entries that are not objects', () => {
    const m = parseBidsModel({ bidsList: [null, 3, 'a', { transferId: 1, name: { fullName: 'Ok' }, price: 10 }] });
    expect(m.bids.map((b) => b.name)).toEqual(['Ok']);
  });

  it('accepts the older guessed shapes (bare array, bidList + bidAmount, plain string name)', () => {
    expect(parseBids([{ transferId: 7, name: 'Plain Name', bidAmount: 900 }])).toEqual([expect.objectContaining({ transferId: 7, name: 'Plain Name', amount: 900 })]);
    expect(parseBids({ bidList: [{ transferId: 8, name: { fullName: 'Old Shape' }, bidAmount: 5, price: 9 }] })[0]).toMatchObject({ name: 'Old Shape', amount: 5, price: 9 });
  });

  it('falls back to a dash when an item has no name, and ignores non-numeric amounts', () => {
    const b = parseBids({ bidsList: [{ transferId: 3, price: '100' }] })[0];
    expect(b.name).toBe('—');
    expect(b.amount).toBeUndefined();
    expect(b.price).toBeUndefined();
  });

  it('does not mistake the bids list for the for-sale list', () => {
    expect(parseBidsModel([{ transferId: 1, name: 'A', price: 1 }]).forSale).toEqual([]);
  });
});
