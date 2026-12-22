// reference-bots.js — six deterministic built-in bots + parameterised variants.
// Bot interface: bid(visibleState, rng) -> integer bid, or null to pass.
// visibleState = { orderIndex, ordersLeft, size, ceiling, cost, capacity, seat }
// rng is a seeded stream supplied by the engine (never Math.random), so the
// same seed and the same two bots always produce the identical duel log.

function clampBid(state, bid) {
  if (state.capacity < state.size) return null;
  if (state.ceiling <= state.cost) return null; // no bid can be valid
  return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(bid)));
}

// Sprint — volume bidder: bids the minimum (cost + 1) to win almost everything
// until its 24 capacity runs dry.
export const sprintBot = {
  id: 'Sprint', name: 'Sprint', tag: 'volume / low bidder', color: '#ffb454',
  blurb: 'Bids cost+1 on everything it can carry. Wins volume, thin margin, capacity burns fast.',
  bid(state) { return clampBid(state, state.cost + 1); },
};

// Marge — margin bidder: bids high, keeping most of the ceiling as profit,
// and only passes when there is no room above cost.
export const margeBot = {
  id: 'Marge', name: 'Marge', tag: 'margin bidder', color: '#7ee2a8',
  blurb: 'Bids cost + 70% of the headroom. Loses cheap orders, banks fat margins on the rest.',
  bid(state) { return clampBid(state, state.cost + Math.ceil(0.7 * (state.ceiling - state.cost))); },
};

// Taktik — adaptive, capacity-aware: margin rises when capacity is scarce
// relative to the orders left, falls when capacity would otherwise go to waste.
export const taktikBot = {
  id: 'Taktik', name: 'Taktik', tag: 'adaptive / capacity-aware', color: '#6ec3ff',
  blurb: 'Prices scarcity: capacity per remaining order sets the margin; dumps capacity late.',
  bid(state) {
    const perOrder = state.capacity / Math.max(1, state.ordersLeft);
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0) return null;
    let share;
    if (perOrder < 0.5) share = 0.75;       // scarce: only win at a price
    else if (perOrder < 1) share = 0.45;
    else if (perOrder < 2) share = 0.25;
    else share = 0.08;                      // plentiful: grab it cheap
    if (state.ordersLeft <= 4) share = Math.min(share, 0.1); // endgame dump
    return clampBid(state, state.cost + Math.max(1, Math.round(share * headroom)));
  },
};

// Zufall-fix — seeded pseudo-random: margin drawn from the engine's seeded
// stream, so it looks random but replays identically for a given seed.
export const zufallBot = {
  id: 'Zufall-fix', name: 'Zufall-fix', tag: 'seeded pseudo-random', color: '#e58cff',
  blurb: 'Uniform random margin from the seeded stream. Unpredictable, perfectly replayable.',
  bid(state, rng) {
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0 || state.capacity < state.size) return null;
    if (rng() < 0.12) return null; // occasional random pass
    return clampBid(state, state.cost + 1 + Math.floor(rng() * headroom));
  },
};

// Sniper — late-game hunter: passes early unless the margin is huge, then
// bids cost+1 through the final third with a full capacity bar.
export const sniperBot = {
  id: 'Sniper', name: 'Sniper', tag: 'late-game sniper', color: '#ff7a7a',
  blurb: 'Sits out the first 20 orders unless headroom is huge, then sweeps the endgame cheap.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0 || state.capacity < state.size) return null;
    if (state.orderIndex < 20 && headroom < 11) return null;
    return clampBid(state, state.cost + (state.orderIndex < 20 ? 3 : 1));
  },
};

// Prudence — conservative passer: only small orders with fat headroom,
// bid high; passes everything else and often ends with capacity unspent.
export const prudenceBot = {
  id: 'Prudence', name: 'Prudence', tag: 'conservative passer', color: '#ffd97a',
  blurb: 'Only size ≤ 3 with headroom ≥ 8, bid at 66% of headroom. Passes the rest.',
  bid(state) {
    const headroom = state.ceiling - state.cost;
    if (state.size > 3 || headroom < 8 || state.capacity < state.size) return null;
    return clampBid(state, state.cost + Math.ceil(0.66 * headroom));
  },
};

export const REFERENCE_BOTS = [sprintBot, margeBot, taktikBot, zufallBot, sniperBot, prudenceBot];
export const botById = (id) => REFERENCE_BOTS.find((b) => b.id === id) || REFERENCE_BOTS[0];

// --- parameterised variant factory (version comparison screen) ----------------
// makeVariantBot builds a Taktik-family bot from explicit parameters so two
// versions can be compared on identical opponents and seeds.
export function makeVariantBot(label, params) {
  const { aggression, reserve, minHeadroom } = params; // 0..1, units, points
  return {
    id: label, name: label, tag: `variant agg=${aggression} res=${reserve} min=${minHeadroom}`,
    color: '#9be7ff',
    blurb: `Parameter variant: aggression ${aggression}, reserve ${reserve}, min headroom ${minHeadroom}.`,
    bid(state) {
      const headroom = state.ceiling - state.cost;
      if (headroom < minHeadroom || state.capacity < state.size) return null;
      // Keep `reserve` capacity for later unless the endgame is near.
      if (state.ordersLeft > 6 && state.capacity - state.size < reserve && headroom < 10) return null;
      const perOrder = state.capacity / Math.max(1, state.ordersLeft);
      const scarcity = Math.max(0, 1 - perOrder / 2);
      const share = Math.max(0.03, Math.min(0.9, (1 - aggression) * 0.75 + scarcity * 0.3 - (state.ordersLeft <= 4 ? 0.25 : 0)));
      return clampBid(state, state.cost + Math.max(1, Math.round(share * headroom)));
    },
  };
}

export const VARIANT_PRESETS = {
  'v1.0 cautious': { aggression: 0.3, reserve: 6, minHeadroom: 4 },
  'v1.1 balanced': { aggression: 0.55, reserve: 3, minHeadroom: 2 },
  'v1.2 aggressive': { aggression: 0.85, reserve: 0, minHeadroom: 1 },
  'v2.0 sniper-hybrid': { aggression: 0.7, reserve: 9, minHeadroom: 6 },
};
