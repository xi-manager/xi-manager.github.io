// GET bids (real, confirmed 2026-12-29):
//   { bidsList[], evaluatedPlayerList, directBidsList, directOffersList, playersForSaleList }
// Item fields: transferId, name{fullName}, price, bidLimit, deadline, skill, age, prefPlayPosition{shortName}.
// Pending bids are in `bidsList`, the user's own listings in `playersForSaleList`.
// The parser stays tolerant: unknown shapes give empty lists, never an exception.
export interface PendingBid {
  transferId?: number;
  name: string;
  /** Best single amount to show (first positive of bidAmount/amount/myBid/bid/maxBidPrice/price). */
  amount?: number;
  price?: number;
  bidLimit?: number;
  /** ISO string as sent by the API (carries +01:00); format it with the device's time zone. */
  deadline?: string;
  position?: string;
  skill?: number;
  age?: number;
}

export interface BidsModel {
  bids: PendingBid[];
  forSale: PendingBid[];
}

const BID_LIST_KEYS = ['bidsList', 'bidList', 'bids', 'playerList', 'transferList', 'list', 'items'];
const AMOUNT_KEYS = ['bidAmount', 'amount', 'myBid', 'bid', 'maxBidPrice', 'price'];

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';

function toItem(it: Record<string, unknown>): PendingBid {
  const nameObj = it.name as { fullName?: string } | string | undefined;
  const name = typeof nameObj === 'string' ? nameObj : (nameObj?.fullName ?? (it.playerName as string | undefined) ?? '—');
  let amount: number | undefined;
  for (const k of AMOUNT_KEYS) {
    amount = num(it[k]);
    if (amount !== undefined && amount > 0) break;
  }
  const pos = it.prefPlayPosition as { shortName?: string } | undefined;
  return {
    transferId: num(it.transferId),
    name,
    amount,
    price: num(it.price),
    bidLimit: num(it.bidLimit),
    deadline: typeof it.deadline === 'string' ? it.deadline : undefined,
    position: pos?.shortName,
    skill: num(it.skill),
    age: num(it.age),
  };
}

function listFrom(raw: unknown, keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (isObj(raw)) {
    for (const k of keys) {
      const v = raw[k];
      if (Array.isArray(v)) return v;
    }
  }
  return [];
}

export function parseBidsModel(raw: unknown): BidsModel {
  return {
    bids: listFrom(raw, BID_LIST_KEYS).filter(isObj).map(toItem),
    forSale: isObj(raw) && !Array.isArray(raw) ? listFrom(raw, ['playersForSaleList']).filter(isObj).map(toItem) : [],
  };
}

/** Pending bids only (kept for callers that do not need the for-sale list). */
export function parseBids(raw: unknown): PendingBid[] {
  return parseBidsModel(raw).bids;
}
