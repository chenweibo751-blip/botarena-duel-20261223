// log-export.js — JSON export / import of a full duel log (developer page).
// exportDuelLogJson(log) -> pretty JSON string; downloadDuelLog(log) saves it;
// importDuelLogJson(text) validates and returns a log the replay can step.

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-${log.seed}-${log.hash}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function importDuelLogJson(text) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('Not valid JSON.'); }
  if (!log || log.app !== 'BotArena') throw new Error('Not a BotArena duel log (missing app: "BotArena").');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('Log must contain exactly 30 orders.');
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('Log must contain 2 playings (seats swapped).');
  for (const p of log.playings) {
    if (!Array.isArray(p.rounds) || p.rounds.length !== 30) throw new Error('Each playing must contain 30 rounds.');
  }
  if (typeof log.seed !== 'string' || typeof log.hash !== 'string') throw new Error('Log is missing its seed or hash.');
  return log;
}
