'use strict';
const API_BASE = 'https://v3.football.api-sports.io';
async function api(path) {
  const key = process.env.APISPORTS_KEY || process.env.API_FOOTBALL_KEY;
  const response = await fetch(API_BASE + path, { headers: { 'x-apisports-key': key } });
  const body = await response.json();
  if (!response.ok || (body.errors && Object.keys(body.errors).length)) {
    throw new Error(body.errors ? Object.values(body.errors).join('، ') : 'API-Football request failed');
  }
  return body.response || [];
}
const shortName = name => String(name || '').trim().split(/\s+/).slice(-1)[0];
function lineupFor(lineup) {
  if (!lineup) return null;
  const out = { gk: '', d: [], m: [], f: [], b: [] };
  const classify = player => {
    const pos = String(player.pos || '').toUpperCase();
    if (pos === 'G') return 'gk';
    if (pos === 'D') return 'd';
    if (pos === 'M') return 'm';
    if (pos === 'F') return 'f';
    const row = Number(String(player.grid || '').split(':')[0]);
    return row === 1 ? 'gk' : row === 2 ? 'd' : row === 3 ? 'm' : 'f';
  };
  (lineup.startXI || []).forEach(item => {
    const player = item.player || {};
    const group = classify(player);
    const name = shortName(player.name);
    if (group === 'gk') out.gk = name;
    else out[group].push(name);
  });
  (lineup.substitutes || []).forEach(item => out.b.push(shortName(item.player?.name)));
  return out.gk && out.d.length + out.m.length + out.f.length === 10 ? out : null;
}
function statValue(list, name) {
  const item = (list || []).find(x => x.type === name);
  if (item?.value == null) return 0;
  const n = Number(String(item.value).replace('%', ''));
  return Number.isFinite(n) ? n : 0;
}
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.APISPORTS_KEY && !process.env.API_FOOTBALL_KEY) {
    return res.status(503).json({ error: 'API-Football key is not configured.' });
  }
  const match = String(req.query.id || (req.url.match(/\/api\/match\/(\d+)/) || [])[1] || '');
  if (!/^\d+$/.test(match)) return res.status(400).json({ error: 'Invalid fixture id.' });
  try {
    const rows = await api('/fixtures?id=' + match);
    const fixture = rows[0];
    if (!fixture) return res.status(404).json({ error: 'المباراة غير موجودة.' });
    const homeId = fixture.teams?.home?.id;
    const events = (fixture.events || []).map(event => {
      const type = String(event.type || '').toLowerCase();
      const detail = String(event.detail || '').toLowerCase();
      let kind = null;
      if (type === 'goal' && !detail.includes('missed')) kind = 'g';
      else if (type === 'card') kind = detail.includes('red') ? 'r' : 'y';
      else if (type === 'subst') kind = 's';
      if (!kind) return null;
      return [
        Number(event.time?.elapsed || 0), kind,
        event.team?.id === homeId ? 'h' : 'a',
        event.player?.name ? shortName(event.player.name) : ''
      ];
    }).filter(Boolean).sort((a, b) => a[0] - b[0]);
    const lineups = fixture.lineups || [];
    const homeLineup = lineups.find(x => x.team?.id === homeId);
    const awayLineup = lineups.find(x => x.team?.id !== homeId);
    const lu = { h: lineupFor(homeLineup), a: lineupFor(awayLineup) };
    const stats = fixture.statistics || [];
    let st = null;
    if (stats.length >= 2) {
      const h = stats.find(x => x.team?.id === homeId)?.statistics || [];
      const a = stats.find(x => x.team?.id !== homeId)?.statistics || [];
      const fields = ['Ball Possession', 'Total Shots', 'Shots on Goal', 'Corner Kicks', 'Fouls', 'Yellow Cards', 'Offsides', 'Goalkeeper Saves', 'Red Cards'];
      st = [fields.map(name => statValue(h, name)), fields.map(name => statValue(a, name))];
    }
    const isLive = ['1H', '2H', 'ET', 'P', 'LIVE', 'HT', 'BT', 'INT'].includes(fixture.fixture?.status?.short);
    res.setHeader('Cache-Control', isLive ? 'public, s-maxage=300, stale-while-revalidate=120' : 'public, s-maxage=3600, stale-while-revalidate=600');
    return res.status(200).json({
      ev: events, st, lu, players: fixture.players || [],
      fixture: fixture.fixture, teams: fixture.teams
    });
  } catch (error) {
    return res.status(502).json({ error: error.message || 'تعذّر جلب تفاصيل المباراة.' });
  }
};
