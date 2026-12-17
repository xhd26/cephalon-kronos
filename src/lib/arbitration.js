// arbys.txt helpers, shared by the Dashboard and the shell's world panel.
//
// Each line of arbys.txt is "<unix seconds>,<node key>". ERg maps node keys to
// region entries (mission name / type).

export function parseArbyLine(line, ERg) {
  const parts = line.split(',');
  if (parts.length < 2) return null;
  const tsSec = parseInt(parts[0], 10);
  const nodeKey = parts[1].trim();
  const entry = ERg?.[nodeKey];

  return {
    ts: tsSec * 1000,
    node: nodeKey,
    type: entry?.missionName || entry?.missionType || 'Unknown Mission'
  };
}

export function getCurrentArby(arbys, ERg) {
  if (!arbys) return null;
  const now = Date.now();
  const lines = arbys.split('\n').map((l) => l.trim()).filter(Boolean);
  let best = null;
  for (const line of lines) {
    const entry = parseArbyLine(line, ERg);
    if (!entry || isNaN(entry.ts)) continue;
    const GRACE_PERIOD = 300000; // 5 minutes
    if (entry.ts <= now + GRACE_PERIOD) best = entry; else
      break;
  }
  return best;
}

export function getUpcomingArbies(arbys, ERg, arbyTiers, count = 5) {
  if (!arbys) return [];
  const now = Date.now();
  const lines = arbys.split('\n').map((l) => l.trim()).filter(Boolean);
  const results = [];
  for (const line of lines) {
    const entry = parseArbyLine(line, ERg);
    if (entry && !isNaN(entry.ts) && entry.ts > now) {
      entry.grade = arbyTiers?.[entry.node] || 'F';
      results.push(entry);
      if (results.length >= count) break;
    }
  }
  return results;
}
