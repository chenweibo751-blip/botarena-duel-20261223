// duel-engine.js — deterministic sealed-bid duel engine for BotArena.
// Rules: 30 orders, size 1-5, ceiling 8-28, 24 capacity per bot per playing,
// cost 3/unit, bid must be an integer > cost and <= ceiling with capacity to
// cover it; lowest valid bid wins, ties go to Seat A (fixed seat priority);
// winner spends capacity and earns bid - cost; no valid bid -> nobody.
// The same 30-order sequence is played twice with the seats swapped.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 'A';

// --- seeded PRNG (xmur3 seed hash + mulberry32 stream) -----------------------
export function seedToInt(seed) {
  const s = String(seed);
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

export function makeRng(seed) {
  let a = seedToInt(seed);
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- order sequence -----------------------------------------------------------
export function generateOrders(seed) {
  const rng = makeRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),        // 1..5 capacity units
      ceiling: 8 + Math.floor(rng() * 21),    // 8..28 points
    });
  }
  return orders;
}

// --- bid validation -------------------------------------------------------------
export function judgeBid(bid, order, capacity) {
  const cost = COST_PER_UNIT * order.size;
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'invalid: bid is not an integer' };
  if (capacity < order.size) return { valid: false, reason: `invalid: needs ${order.size} capacity, only ${capacity} left` };
  if (bid <= cost) return { valid: false, reason: `invalid: bid ${bid} is not above cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `invalid: bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid' };
}

// --- one playing of the sequence (seatA bot vs seatB bot) -----------------------
export function runPlaying(orders, seatABot, seatBBot, seed, playingIndex) {
  const seats = [
    { seat: 'A', bot: seatABot, capacity: START_CAPACITY, score: 0 },
    { seat: 'B', bot: seatBBot, capacity: START_CAPACITY, score: 0 },
  ];
  // Each bot gets its own seeded stream: same seed + bots -> same bids.
  const rngs = seats.map((s) => makeRng(`bot:${seed}:${playingIndex}:${s.bot.id}`));
  const rounds = [];
  for (const order of orders) {
    const cost = COST_PER_UNIT * order.size;
    const entries = seats.map((s, i) => {
      // The visible state: exactly what the brief lets a bot see.
      const state = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost,
        capacity: s.capacity,
        seat: s.seat,
      };
      const bid = s.bot.bid(state, rngs[i]);
      const verdict = judgeBid(bid, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, bid: bid ?? null, ...verdict };
    });
    const valid = entries.filter((e) => e.valid);
    let winner = null;
    let why;
    if (valid.length === 0) {
      why = 'No valid bid — the order goes to nobody.';
    } else if (valid.length === 1) {
      winner = valid[0];
      const other = entries.find((e) => e !== winner);
      why = `${winner.botId} wins: only valid bid (${other.botId}: ${other.reason}).`;
    } else if (entries[0].bid === entries[1].bid) {
      winner = entries[0]; // fixed seat priority: Seat A
      why = `Equal bids at ${entries[0].bid} — Seat A has fixed tie priority, so ${winner.botId} wins.`;
    } else {
      winner = entries[0].bid < entries[1].bid ? entries[0] : entries[1];
      const loser = winner === entries[0] ? entries[1] : entries[0];
      why = `${winner.botId} wins with the lower bid ${winner.bid} vs ${loser.bid}.`;
    }
    let profit = 0;
    if (winner) {
      const s = seats.find((x) => x.seat === winner.seat);
      profit = winner.bid - cost;
      s.capacity -= order.size;
      s.score += profit;
    }
    rounds.push({
      playing: playingIndex,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost,
      bids: entries,
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.botId : null,
      profit,
      why,
      capacityAfter: { A: seats[0].capacity, B: seats[1].capacity },
      scoreAfter: { A: seats[0].score, B: seats[1].score },
    });
  }
  return {
    playing: playingIndex,
    seatA: seatABot.id,
    seatB: seatBBot.id,
    rounds,
    score: { A: seats[0].score, B: seats[1].score },
    capacityLeft: { A: seats[0].capacity, B: seats[1].capacity },
  };
}

// --- full duel: sequence twice, seats swapped -----------------------------------
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const playings = [
    runPlaying(orders, botA, botB, seed, 1),
    runPlaying(orders, botB, botA, seed, 2), // seats swapped, same orders
  ];
  const totals = {
    [botA.id]: playings[0].score.A + playings[1].score.B,
    [botB.id]: playings[0].score.B + playings[1].score.A,
  };
  const winnerBotId = totals[botA.id] === totals[botB.id] ? null
    : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  const log = {
    app: 'BotArena',
    version: 1,
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    tiePrioritySeat: TIE_PRIORITY_SEAT,
    orders,
    playings,
    totals,
    winnerBotId,
    result: winnerBotId ? `${winnerBotId} wins ${totals[winnerBotId]}–${totals[winnerBotId === botA.id ? botB.id : botA.id]}`
      : `Draw ${totals[botA.id]}–${totals[botB.id]}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// --- short deterministic hash of the whole log (cyrb53, hex) ---------------------
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef ^ 0;
  let h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// Flatten both playings into one 60-step timeline with cumulative bot totals.
export function duelTimeline(log) {
  const steps = [];
  const cumulative = { [log.botA]: 0, [log.botB]: 0 };
  for (const playing of log.playings) {
    for (const round of playing.rounds) {
      if (round.winnerBotId) cumulative[round.winnerBotId] += round.profit;
      steps.push({ ...round, seatA: playing.seatA, seatB: playing.seatB, cumulative: { ...cumulative } });
    }
  }
  return steps;
}
