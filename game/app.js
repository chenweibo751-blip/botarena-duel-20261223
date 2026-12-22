// app.js — BotArena screens: Arena, Replay, Leaderboard, Version compare,
// Developer. Every number on every screen is computed live by duel-engine.js
// from the reference bots; nothing is hard-coded or fetched.
import { runDuel, duelTimeline, START_CAPACITY } from './duel-engine.js';
import { REFERENCE_BOTS, botById, makeVariantBot, VARIANT_PRESETS } from './reference-bots.js';
import { exportDuelLogJson, downloadDuelLog, importDuelLogJson } from './log-export.js';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const state = {
  screen: params.get('screen') || 'arena',
  arena: { a: params.get('a') || 'Taktik', b: params.get('b') || 'Marge', seed: params.get('seed') || '12345', step: Number(params.get('step') || 42), playing: false, timer: null, log: null },
  replay: { a: params.get('a') || 'Taktik', b: params.get('b') || 'Marge', seed: params.get('seed') || '12345', step: Number(params.get('step') || 16), log: null, imported: false },
  board: { seed: params.get('seed') || '20261223' },
  compare: { x: 'v1.0 cautious', y: 'v1.2 aggressive', seed: params.get('seed') || '20261223', result: null },
  dev: { message: '' },
};

function botOptions(selected) {
  return REFERENCE_BOTS.map((b) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${b.name} — ${b.tag}</option>`).join('');
}
function seedStrip(log, resultText) {
  return `<div class="seedstrip"><span class="k">Seed</span><span class="v">${esc(log.seed)}</span>
    <span class="k">Log hash</span><span class="v hash">#${esc(log.hash.slice(0, 12))}</span>
    <span class="result">${esc(resultText)}</span></div>`;
}
function sparkline(steps, log, upto) {
  const W = 640, H = 150, pad = 26;
  const max = Math.max(20, ...steps.slice(0, upto).map((s) => Math.max(s.cumulative[log.botA], s.cumulative[log.botB]))) * 1.12;
  const pts = (id) => steps.slice(0, upto).map((s, i) =>
    `${(pad + (i / 59) * (W - pad * 2)).toFixed(1)},${(H - pad - (s.cumulative[id] / max) * (H - pad * 2)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="score progression">
    <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="#2a3554"/>
    <line x1="${pad + (29 / 59) * (W - pad * 2)}" y1="8" x2="${pad + (29 / 59) * (W - pad * 2)}" y2="${H - pad}" stroke="#2a3554" stroke-dasharray="4 4"/>
    <text x="${pad}" y="16" fill="#9aa7c7" font-size="13" font-weight="700">PLAYING 1</text>
    <text x="${W - pad - 150}" y="16" fill="#9aa7c7" font-size="13" font-weight="700">PLAYING 2 · SWAPPED</text>
    <polyline points="${pts(log.botA)}" fill="none" stroke="${botById(log.botA).color}" stroke-width="3.5"/>
    <polyline points="${pts(log.botB)}" fill="none" stroke="${botById(log.botB).color}" stroke-width="3.5"/></svg>`;
}

// Shared duel stage (arena + replay): both bot cards, order card, why, table.
function duelStage(log, step) {
  const steps = duelTimeline(log);
  const cur = steps[Math.max(0, Math.min(59, step - 1))];
  const botCard = (seat) => {
    const id = seat === 'A' ? cur.seatA : cur.seatB;
    const bot = botById(id);
    const entry = cur.bids.find((e) => e.seat === seat);
    const cap = cur.capacityAfter[seat];
    const won = cur.winnerSeat === seat;
    const chip = entry.bid === null ? 'PASS' : `bid ${entry.bid}`;
    const chipCls = won ? 'win' : (entry.valid ? '' : (entry.bid === null ? 'pass' : 'invalid'));
    return `<section class="botcard ${won ? 'winner' : ''}">
      <span class="seatbadge">SEAT ${seat}${seat === 'A' ? ' · tie priority' : ''}</span>
      <div class="botname" style="color:${bot.color}">${esc(bot.name)}</div>
      <div class="bottag">${esc(bot.tag)}</div>
      <div class="bidchip ${chipCls}">${chip}</div>
      <div class="verdict">${won ? `★ wins order · profit +${cur.profit}` : esc(entry.reason)}</div>
      <div class="statrow"><span class="muted">Capacity left</span><span>${cap} / ${START_CAPACITY}</span></div>
      <div class="capbar"><div class="capfill" style="width:${(cap / START_CAPACITY) * 100}%;background:${bot.color}"></div></div>
      <div class="statrow"><span class="muted">Playing score</span><span>${cur.scoreAfter[seat]}</span></div>
      <div class="statrow"><span class="muted">Duel total so far</span><span class="scorebig">${cur.cumulative[id]}</span></div>
    </section>`;
  };
  const rows = steps.map((s, i) => `<tr class="clickable ${i === step - 1 ? 'current' : ''}" data-step="${i + 1}">
    <td>${s.playing}.${s.index + 1}</td><td>${s.size}▦</td><td>≤${s.ceiling}</td>
    <td>${esc(s.seatA)} ${s.bids[0].bid ?? 'pass'}</td><td>${esc(s.seatB)} ${s.bids[1].bid ?? 'pass'}</td>
    <td>${s.winnerBotId ? `<span class="dot" style="background:${botById(s.winnerBotId).color}"></span>${esc(s.winnerBotId)} +${s.profit}` : '— nobody'}</td>
    <td>${s.cumulative[log.botA]}–${s.cumulative[log.botB]}</td></tr>`).join('');
  return `<div class="duelgrid">${botCard('A')}
    <section class="ordercard">
      <div class="ordno">Playing ${cur.playing} of 2 · Order ${cur.index + 1} / 30</div>
      <div class="crates">${'▦'.repeat(cur.size)}</div>
      <div class="ordmain">${cur.size} units · ceiling ${cur.ceiling}</div>
      <div class="ordsub">cost ${cur.cost} (3/unit) · valid bid ${cur.cost + 1}–${cur.ceiling}<br>
      lowest valid bid wins · equal bids → Seat A<br>
      ${cur.playing === 1 ? 'then the same 30 orders, seats swapped' : 'seats swapped — same 30 orders'}</div>
      <div class="why">${esc(cur.why)}</div>
    </section>${botCard('B')}</div>
    <div class="lowergrid">
      <section class="panel"><h3>Score progression — both playings</h3>${sparkline(steps, log, step)}
        <div class="legend"><span><span class="dot" style="background:${botById(log.botA).color}"></span>${esc(log.botA)} ${cur.cumulative[log.botA]}</span>
        <span><span class="dot" style="background:${botById(log.botB).color}"></span>${esc(log.botB)} ${cur.cumulative[log.botB]}</span>
        <span style="color:var(--muted)">final: ${esc(log.result)}</span></div></section>
      <section class="panel"><h3>Every order — click a row to jump</h3>
        <div class="rounds"><table><thead><tr><th>#</th><th>size</th><th>ceil</th><th>Seat A bid</th><th>Seat B bid</th><th>winner</th><th>total</th></tr></thead>
        <tbody>${rows}</tbody></table></div></section>
    </div>`;
}
function transport(step, idPrefix) {
  return `<div class="transport">
    <button class="btn" id="${idPrefix}-back">⏮ Step back</button>
    <button class="btn primary" id="${idPrefix}-play">▶ Play</button>
    <button class="btn" id="${idPrefix}-fwd">Step forward ⏭</button>
    <input type="range" id="${idPrefix}-range" min="1" max="60" value="${step}">
    <span class="stepcount">order ${step} / 60</span></div>`;
}
function wireTransport(prefix, holder, rerender) {
  const set = (v) => { holder.step = Math.max(1, Math.min(60, v)); rerender(); };
  document.getElementById(`${prefix}-back`).onclick = () => { stopPlay(holder); set(holder.step - 1); };
  document.getElementById(`${prefix}-fwd`).onclick = () => { stopPlay(holder); set(holder.step + 1); };
  document.getElementById(`${prefix}-range`).oninput = (e) => set(Number(e.target.value));
  document.getElementById(`${prefix}-play`).onclick = (e) => {
    if (holder.playing) { stopPlay(holder); e.target.textContent = '▶ Play'; return; }
    if (holder.step >= 60) holder.step = 1;
    holder.playing = true; e.target.textContent = '⏸ Pause';
    holder.timer = setInterval(() => {
      if (holder.step >= 60) { stopPlay(holder); rerender(); return; }
      holder.step++; rerender();
      const btn = document.getElementById(`${prefix}-play`);
      if (btn && holder.playing) btn.textContent = '⏸ Pause';
    }, 650);
  };
  app.querySelectorAll('tr[data-step]').forEach((tr) => { tr.onclick = () => { stopPlay(holder); set(Number(tr.dataset.step)); }; });
  const cur = app.querySelector('tr.current');
  const box = app.querySelector('.rounds');
  if (cur && box) box.scrollTop = Math.max(0, cur.offsetTop - box.clientHeight / 2); // scroll the table only, never the page
}
function stopPlay(holder) { holder.playing = false; if (holder.timer) clearInterval(holder.timer); holder.timer = null; }

// --- Screen 1: Arena ---------------------------------------------------------
function renderArena() {
  const s = state.arena;
  s.log = runDuel(botById(s.a), botById(s.b), s.seed);
  app.innerHTML = `<div class="controls">
      <label>Bot A (Seat A first)<select id="arena-a">${botOptions(s.a)}</select></label>
      <label>Bot B<select id="arena-b">${botOptions(s.b)}</select></label>
      <label>Seed<input type="text" id="arena-seed" value="${esc(s.seed)}" size="12"></label>
      <button class="btn primary" id="arena-run">Run duel</button>
      <button class="btn" id="arena-random">Random seed</button></div>
    ${seedStrip(s.log, s.step >= 60 ? `Final · ${s.log.result}` : `Live · order ${s.step}/60`)}
    ${transport(s.step, 'arena')}
    ${duelStage(s.log, s.step)}`;
  document.getElementById('arena-run').onclick = () => {
    s.a = document.getElementById('arena-a').value; s.b = document.getElementById('arena-b').value;
    s.seed = document.getElementById('arena-seed').value.trim() || '1'; s.step = 1; stopPlay(s); renderArena();
  };
  document.getElementById('arena-random').onclick = () => {
    s.seed = String(Math.floor(Math.random() * 90000000) + 10000000); s.step = 1; renderArena();
  };
  wireTransport('arena', s, renderArena);
}

// --- Screen 2: Replay ---------------------------------------------------------
function renderReplay() {
  const s = state.replay;
  if (!s.log) s.log = runDuel(botById(s.a), botById(s.b), s.seed);
  app.innerHTML = `<h2 class="screen">Replay — reopen any finished duel from its seed, step every order, see why it was won or lost</h2>
    <div class="controls">
      <label>Bot A<select id="replay-a">${botOptions(s.a)}</select></label>
      <label>Bot B<select id="replay-b">${botOptions(s.b)}</select></label>
      <label>Seed<input type="text" id="replay-seed" value="${esc(s.seed)}" size="12"></label>
      <button class="btn primary" id="replay-open">Open replay</button>
      ${s.imported ? '<span class="note">Showing an imported duel log (Developer page).</span>' : ''}</div>
    ${seedStrip(s.log, `Final · ${s.log.result}`)}
    ${transport(s.step, 'replay')}
    ${duelStage(s.log, s.step)}`;
  document.getElementById('replay-open').onclick = () => {
    s.a = document.getElementById('replay-a').value; s.b = document.getElementById('replay-b').value;
    s.seed = document.getElementById('replay-seed').value.trim() || '1';
    s.log = runDuel(botById(s.a), botById(s.b), s.seed); s.imported = false; s.step = 1; renderReplay();
  };
  wireTransport('replay', s, renderReplay);
}

// --- Screen 3: Leaderboard ------------------------------------------------------
export function computeLeaderboard(seed) {
  const table = new Map(REFERENCE_BOTS.map((b) => [b.id, { bot: b, w: 0, d: 0, l: 0, pts: 0, score: 0, duels: 0 }]));
  const matrix = {};
  let n = 0;
  for (let i = 0; i < REFERENCE_BOTS.length; i++) for (let j = i + 1; j < REFERENCE_BOTS.length; j++) {
    // Each pair, both seat orders: A-first duel and B-first duel, same seed.
    for (const [x, y] of [[REFERENCE_BOTS[i], REFERENCE_BOTS[j]], [REFERENCE_BOTS[j], REFERENCE_BOTS[i]]]) {
      const log = runDuel(x, y, `${seed}-${n}`);
      for (const id of [x.id, y.id]) { const t = table.get(id); t.score += log.totals[id]; t.duels++; }
      if (!log.winnerBotId) { for (const id of [x.id, y.id]) { const t = table.get(id); t.d++; t.pts += 1; } }
      else {
        const loser = log.winnerBotId === x.id ? y.id : x.id;
        table.get(log.winnerBotId).w++; table.get(log.winnerBotId).pts += 3; table.get(loser).l++;
      }
      matrix[`${x.id}|${y.id}`] = log;
    }
    n++;
  }
  return { rows: [...table.values()].sort((p, q) => q.pts - p.pts || q.score - p.score), matrix };
}
function renderLeaderboard() {
  const { rows, matrix } = computeLeaderboard(state.board.seed);
  const head = REFERENCE_BOTS.map((b) => `<th>${esc(b.name)}</th>`).join('');
  const matrixRows = REFERENCE_BOTS.map((x) => `<tr><td><span class="dot" style="background:${x.color}"></span>${esc(x.name)}</td>${
    REFERENCE_BOTS.map((y) => {
      if (x.id === y.id) return '<td style="color:var(--muted)">—</td>';
      const log = matrix[`${x.id}|${y.id}`] || matrix[`${y.id}|${x.id}`];
      const mine = log.totals[x.id], theirs = log.totals[y.id];
      const cls = mine > theirs ? 'diffpos' : mine < theirs ? 'diffneg' : '';
      return `<td class="${cls}">${mine}–${theirs}</td>`;
    }).join('')}</tr>`).join('');
  app.innerHTML = `<h2 class="screen">Leaderboard — round-robin, every pair in both seat orders (30 duels, computed live)</h2>
    <div class="controls"><label>League seed<input type="text" id="board-seed" value="${esc(state.board.seed)}" size="12"></label>
    <button class="btn primary" id="board-run">Recompute league</button>
    <span class="note">League points: 3 win · 1 draw · 0 loss. Each duel = 30 orders played twice, seats swapped.</span></div>
    <div class="lowergrid">
      <section class="panel"><h3>Standings</h3><table><thead><tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Avg score</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td><span class="dot" style="background:${r.bot.color}"></span><b>${esc(r.bot.name)}</b> <span style="color:var(--muted)">${esc(r.bot.tag)}</span></td>
        <td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td><b>${r.pts}</b></td><td>${(r.score / r.duels).toFixed(1)}</td></tr>`).join('')}</tbody></table>
        <p class="note">${rows.map((r) => `<b>${esc(r.bot.name)}</b> — ${esc(r.bot.blurb)}`).join('<br>')}</p></section>
      <section class="panel"><h3>Head-to-head totals (row bot vs column bot)</h3>
        <table><thead><tr><th></th>${head}</tr></thead><tbody>${matrixRows}</tbody></table>
        <p class="note">Green = row bot outscored column bot in their seat-order duel. Change the league seed and the whole table recomputes from the engine — no stored results.</p></section>
    </div>`;
  document.getElementById('board-run').onclick = () => {
    state.board.seed = document.getElementById('board-seed').value.trim() || '1'; renderLeaderboard();
  };
}

// --- Screen 4: Version comparison ----------------------------------------------
export function computeComparison(xLabel, yLabel, seed) {
  const opponents = [botById('Sprint'), botById('Marge'), botById('Sniper')];
  const rows = [], changed = [];
  let xTotal = 0, yTotal = 0;
  opponents.forEach((opp, i) => {
    const duelSeed = `${seed}-cmp${i}`;
    const lx = runDuel(makeVariantBot(xLabel, VARIANT_PRESETS[xLabel]), opp, duelSeed);
    const ly = runDuel(makeVariantBot(yLabel, VARIANT_PRESETS[yLabel]), opp, duelSeed);
    xTotal += lx.totals[xLabel]; yTotal += ly.totals[yLabel];
    rows.push({ opp: opp.id, seed: duelSeed, x: lx.totals[xLabel], y: ly.totals[yLabel], oppX: lx.totals[opp.id], oppY: ly.totals[opp.id] });
    const sx = duelTimeline(lx), sy = duelTimeline(ly);
    sx.forEach((rx, k) => {
      const ry = sy[k];
      const wx = rx.winnerBotId === xLabel ? 'version' : rx.winnerBotId;
      const wy = ry.winnerBotId === yLabel ? 'version' : ry.winnerBotId;
      if (wx !== wy || rx.profit !== ry.profit) {
        changed.push({ opp: opp.id, playing: rx.playing, index: rx.index + 1, size: rx.size, ceiling: rx.ceiling,
          xBid: rx.bids.find((e) => e.botId === xLabel).bid, yBid: ry.bids.find((e) => e.botId === yLabel).bid,
          xOut: rx.winnerBotId === xLabel ? `won +${rx.profit}` : rx.winnerBotId ? 'lost' : 'nobody',
          yOut: ry.winnerBotId === yLabel ? `won +${ry.profit}` : ry.winnerBotId ? 'lost' : 'nobody' });
      }
    });
  });
  return { rows, changed, xTotal, yTotal };
}
function renderCompare() {
  const c = state.compare;
  if (!c.result) c.result = computeComparison(c.x, c.y, c.seed);
  const r = c.result;
  const presetOptions = (sel) => Object.entries(VARIANT_PRESETS).map(([k, v]) =>
    `<option value="${k}" ${k === sel ? 'selected' : ''}>${k} (agg ${v.aggression}, reserve ${v.reserve}, min headroom ${v.minHeadroom})</option>`).join('');
  const diff = r.yTotal - r.xTotal;
  app.innerHTML = `<h2 class="screen">Version comparison — same 3 opponents, same seeds, only the parameters change</h2>
    <div class="controls">
      <label>Version X<select id="cmp-x">${presetOptions(c.x)}</select></label>
      <label>Version Y<select id="cmp-y">${presetOptions(c.y)}</select></label>
      <label>Seed<input type="text" id="cmp-seed" value="${esc(c.seed)}" size="12"></label>
      <button class="btn primary" id="cmp-run">Run comparison</button></div>
    <div class="seedstrip"><span class="k">${esc(c.x)}</span><span class="v">${r.xTotal}</span>
      <span class="k">${esc(c.y)}</span><span class="v">${r.yTotal}</span>
      <span class="result">${diff === 0 ? 'Dead even' : `${diff > 0 ? esc(c.y) : esc(c.x)} +${Math.abs(diff)} points`}</span></div>
    <div class="lowergrid">
      <section class="panel"><h3>Per-opponent totals (identical seeds)</h3>
        <table><thead><tr><th>Opponent</th><th>Seed</th><th>X score</th><th>Y score</th><th>Diff Y−X</th></tr></thead>
        <tbody>${r.rows.map((row) => `<tr><td><b>${esc(row.opp)}</b></td><td>${esc(row.seed)}</td><td>${row.x} <span style="color:var(--muted)">(opp ${row.oppX})</span></td>
          <td>${row.y} <span style="color:var(--muted)">(opp ${row.oppY})</span></td>
          <td class="${row.y - row.x >= 0 ? 'diffpos' : 'diffneg'}">${row.y - row.x >= 0 ? '+' : ''}${row.y - row.x}</td></tr>`).join('')}</tbody></table>
        <p class="note">Both versions are parameter variants of one adaptive strategy (aggression / capacity reserve / minimum headroom). Opponents, order sequences and seeds are identical, so every point of difference is the parameter change.</p></section>
      <section class="panel"><h3>Orders where the result changed (${r.changed.length})</h3>
        <div class="rounds"><table><thead><tr><th>vs</th><th>order</th><th>size/ceil</th><th>X bid → out</th><th>Y bid → out</th></tr></thead>
        <tbody>${r.changed.map((ch) => `<tr><td>${esc(ch.opp)}</td><td>${ch.playing}.${ch.index}</td><td>${ch.size}▦ ≤${ch.ceiling}</td>
          <td>${ch.xBid ?? 'pass'} → ${ch.xOut}</td><td>${ch.yBid ?? 'pass'} → ${ch.yOut}</td></tr>`).join('') || '<tr><td colspan="5">No order changed.</td></tr>'}</tbody></table></div></section>
    </div>`;
  document.getElementById('cmp-run').onclick = () => {
    c.x = document.getElementById('cmp-x').value; c.y = document.getElementById('cmp-y').value;
    c.seed = document.getElementById('cmp-seed').value.trim() || '1';
    c.result = computeComparison(c.x, c.y, c.seed); renderCompare();
  };
}

// --- Screen 5: Developer ---------------------------------------------------------
const BOT_INTERFACE_EXAMPLE = `// A bot is a plain object with a bid(state, rng) function.
// state = the visible state only (what the brief lets a bot see):
//   { orderIndex, ordersLeft, size, ceiling, cost, capacity, seat }
// rng   = seeded stream from the engine — use it, never Math.random,
//         so the same seed always replays the identical duel.
// Return an integer bid, or null to pass. A bid is valid only if
// cost < bid <= ceiling and capacity >= size; lowest valid bid wins,
// equal bids go to Seat A.
export const myBot = {
  id: 'MyBot', name: 'MyBot', tag: 'my strategy', color: '#9be7ff',
  bid(state, rng) {
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0 || state.capacity < state.size) return null; // pass
    const share = state.capacity / state.ordersLeft < 1 ? 0.6 : 0.2;
    return state.cost + Math.max(1, Math.round(share * headroom));
  },
};
// Register it in reference-bots.js REFERENCE_BOTS and it appears in the
// Arena pickers, the round-robin leaderboard and version comparisons.`;

function renderDeveloper() {
  const s = state.arena;
  if (!s.log) s.log = runDuel(botById(s.a), botById(s.b), s.seed);
  app.innerHTML = `<h2 class="screen">Developer — bot interface, duel-log export &amp; import</h2>
    <div class="lowergrid">
      <section class="panel"><h3>Bot interface</h3><pre class="code">${esc(BOT_INTERFACE_EXAMPLE)}</pre>
        <p class="note">Built-in bots live in <b>reference-bots.js</b> (Sprint, Marge, Taktik, Zufall-fix, Sniper, Prudence);
        the engine is <b>duel-engine.js</b> (<i>runDuel(botA, botB, seed)</i> → full log with hash);
        export/import is <b>log-export.js</b>. Determinism: order sequence and every bot's random stream derive
        from the seed, so seed + bots ⇒ identical log, identical hash.</p></section>
      <section class="panel"><h3>Export current arena duel (${esc(s.log.botA)} vs ${esc(s.log.botB)}, seed ${esc(s.log.seed)}, #${esc(s.log.hash.slice(0, 12))})</h3>
        <div class="controls"><button class="btn primary" id="dev-download">Download JSON</button>
        <button class="btn" id="dev-copy">Copy JSON</button></div>
        <textarea class="logbox" id="dev-export" readonly>${esc(exportDuelLogJson(s.log).slice(0, 4000))}…</textarea>
        <h3 style="margin-top:18px">Import a duel log and replay it</h3>
        <textarea class="logbox" id="dev-import" placeholder="Paste a full BotArena duel-log JSON here…"></textarea>
        <div class="controls" style="margin-top:10px"><button class="btn primary" id="dev-import-btn">Import &amp; open in Replay</button>
        <span id="dev-msg" class="note">${esc(state.dev.message)}</span></div></section>
    </div>`;
  document.getElementById('dev-download').onclick = () => downloadDuelLog(s.log);
  document.getElementById('dev-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(exportDuelLogJson(s.log)); state.dev.message = 'Copied full duel log JSON.'; }
    catch { state.dev.message = 'Clipboard unavailable — use Download JSON.'; }
    renderDeveloper();
  };
  document.getElementById('dev-import-btn').onclick = () => {
    try {
      const log = importDuelLogJson(document.getElementById('dev-import').value);
      state.replay.log = log; state.replay.imported = true; state.replay.step = 1;
      state.dev.message = ''; show('replay');
    } catch (err) {
      state.dev.message = err.message; renderDeveloper();
      document.getElementById('dev-msg').classList.add('err');
    }
  };
}

const RENDER = { arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, developer: renderDeveloper };
function show(screen) {
  stopPlay(state.arena); stopPlay(state.replay);
  state.screen = screen;
  document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === screen));
  RENDER[screen]();
}
document.querySelectorAll('#tabs .tab').forEach((t) => { t.onclick = () => show(t.dataset.screen); });
show(state.screen in RENDER ? state.screen : 'arena');
