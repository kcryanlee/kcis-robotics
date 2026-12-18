// Pulls team 14683B's current event standings and matches from the official
// VEX Events API and writes data.json for the website.
// Needs the VEX_API_TOKEN environment variable (a key from
// https://events.vex.com/api/v2 → Request Access). Node 20+.
import { readFile, writeFile } from 'node:fs/promises';

const TEAM = process.env.TEAM || '14683B';
const PROGRAM = 'V5RC';
const API = 'https://events.vex.com/api/v2';
const OUT = new URL('../data.json', import.meta.url);
const TOKEN = process.env.VEX_API_TOKEN;

if (!TOKEN) {
  console.log('::warning::VEX_API_TOKEN secret is not set yet, so data.json was not updated. Add it under Settings → Secrets and variables → Actions.');
  process.exit(0);
}

const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(path) {
  for (let i = 0; i < 8; i++) {
    const res = await fetch(API + path, { headers: { Accept: 'application/json', Authorization: `Bearer ${TOKEN}` } });
    if (res.ok) return res.json();
    if (res.status === 429) {
      const s = Math.min(Math.max(parseInt(res.headers.get('retry-after') || '5', 10), 1), 60);
      await wait((s + Math.random()) * 1000);
      continue;
    }
    throw new Error(`${path} -> HTTP ${res.status}`);
  }
  throw new Error(`${path} -> still rate limited`);
}
async function all(path) {
  let out = [], page = 1;
  for (;;) {
    const j = await get(`${path}${path.includes('?') ? '&' : '?'}per_page=250&page=${page}`);
    out = out.concat(j.data);
    if (!j.meta?.next_page_url) return out;
    page++;
  }
}

const team = (await get(`/teams?number[]=${encodeURIComponent(TEAM)}&program[]=1`)).data
  .find(t => t.number === TEAM && (t.program?.code === PROGRAM || t.program?.id === 1));
if (!team) throw new Error(`team ${TEAM} not found`);

const events = await all(`/events?team[]=${team.id}`);
const now = Date.now();
const cur = events.find(e => e.ongoing) ||
  events.filter(e => new Date(e.end).getTime() + 86400000 > now).sort((a, b) => a.start.localeCompare(b.start))[0];
if (!cur) { console.log('No current or upcoming event; leaving data.json as is.'); process.exit(0); }

let div = cur.divisions[0].id, ranks = [];
for (const d of cur.divisions) {
  const rk = await all(`/events/${cur.id}/divisions/${d.id}/rankings`);
  if (cur.divisions.length === 1 || rk.some(x => x.team.name === TEAM)) { div = d.id; ranks = rk; break; }
}
const matches = await all(`/events/${cur.id}/divisions/${div}/matches`);
const skillRuns = await all(`/events/${cur.id}/skills`);

const R = ranks
  .map(x => [x.rank, x.team.name, x.wins, x.losses, x.ties, x.wp, x.ap, x.sp, x.average_points, x.high_score])
  .sort((a, b) => a[0] - b[0]);
const M = matches
  .filter(x => x.round >= 2 && x.alliances.some(a => a.teams.some(t => t.team.name === TEAM)))
  .sort((a, b) => (a.scheduled || '').localeCompare(b.scheduled || ''))
  .map(x => {
    const my = x.alliances.find(a => a.teams.some(t => t.team.name === TEAM));
    const op = x.alliances.find(a => a !== my);
    const played = !!x.started && (my.score > 0 || op.score > 0 || !!x.scored);
    return [x.name, x.scheduled, x.field, my.color, my.teams.filter(t => t.team.name !== TEAM).map(t => t.team.name),
      op.teams.map(t => t.team.name), my.score, op.score, played];
  });

const S = buildSkills(skillRuns);

if (!R.length && !S.length) { console.log('Rankings not posted yet; leaving data.json as is.'); process.exit(0); }

let old = {};
try { old = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
if (old.event === cur.id && same(old.ranks, R) && same(old.matches, M) && same(old.skills, S)) {
  console.log('No change.');
  process.exit(0);
}
const eventName = cur.id === 64562 ? 'PAS-VEX V5RC High School Signature Event · Dec 17–19' : cur.name;
const data = { snap: new Date().toISOString(), team: TEAM, event: cur.id, eventName, ranks: R, matches: M, skills: S };
await writeFile(OUT, JSON.stringify(data) + '\n');
const me = R.find(r => r[1] === TEAM), sk = S.find(s => s[1] === TEAM);
console.log(`Updated: ${TEAM} ${me ? `#${me[0]} ${me[2]}-${me[3]}-${me[4]}` : 'unranked'}, skills ${sk ? `#${sk[0]} (${sk[2]})` : 'none'}, ${M.filter(m => !m[8]).length} matches left.`);

// Skills runs come as one row per team and type (driver / programming), each carrying
// the team's best score, attempts and overall skills rank.
// Output rows: [rank, team, combined, driver, driverAttempts, auton, autonAttempts]
function buildSkills(runs) {
  const by = {};
  for (const r of runs) {
    const n = r.team?.name; if (!n) continue;
    const t = by[n] ||= { rank: r.rank, d: 0, da: 0, p: 0, pa: 0 };
    if (r.type === 'driver') { t.d = r.score || 0; t.da = r.attempts || 0; }
    if (r.type === 'programming') { t.p = r.score || 0; t.pa = r.attempts || 0; }
    if (r.rank) t.rank = r.rank;
  }
  return Object.entries(by)
    .map(([n, t]) => [t.rank, n, t.d + t.p, t.d, t.da, t.p, t.pa])
    .sort((a, b) => (a[0] || 1e9) - (b[0] || 1e9) || b[2] - a[2] || b[5] - a[5]);
}
