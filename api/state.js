'use strict';
const API_BASE = 'https://v3.football.api-sports.io';
const LEAGUES = [
  { id: 39, name: 'الدوري الإنجليزي', icon: '🏴' },
  { id: 140, name: 'الدوري الإسباني', icon: '🇪🇸' },
  { id: 135, name: 'الدوري الإيطالي', icon: '🇮🇹' },
  { id: 78, name: 'الدوري الألماني', icon: '🇩🇪' },
  { id: 61, name: 'الدوري الفرنسي', icon: '🇫🇷' },
  { id: 307, name: 'الدوري السعودي', icon: '🇸🇦' },
  { id: 203, name: 'الدوري التركي', icon: '🇹🇷' }
];
const byLeague = new Map(LEAGUES.map(x => [x.id, x]));
function baghdadDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function shiftDate(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
async function api(path) {
  const key = process.env.APISPORTS_KEY || process.env.API_FOOTBALL_KEY;
  if (!key) throw new Error('لم تتم إضافة مفتاح API-Football إلى إعدادات Vercel.');
  const response = await fetch(API_BASE + path, { headers: { 'x-apisports-key': key } });
  const body = await response.json();
  if (!response.ok || (body.errors && Object.keys(body.errors).length)) {
    throw new Error(body.errors ? Object.values(body.errors).join('، ') : 'تعذّر جلب البيانات من المزوّد.');
  }
  return body.response || [];
}
function matchStatus(short) {
  if (['1H', '2H', 'ET', 'P', 'LIVE', 'HT', 'BT', 'INT'].includes(short)) return 'live';
  if (['FT', 'AET', 'PEN'].includes(short)) return 'ft';
  if (['PST', 'SUSP', 'ABD', 'AWD', 'WO'].includes(short)) return 'pp';
  if (short === 'CANC') return 'cn';
  return 'ns';
}
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.APISPORTS_KEY && !process.env.API_FOOTBALL_KEY) {
    return res.status(503).json({ error: 'أضف مفتاح API-Football الجديد في إعدادات Vercel باسم APISPORTS_KEY.' });
  }
  // حد الخطة المجانية 100 طلب يومياً؛ التخزين المؤقت 30 دقيقة.
  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=300');
  try {
    const today = baghdadDate();
    const fixtures = await api('/fixtures?from=' + shiftDate(today, -6) + '&to=' + shiftDate(today, 7) + '&timezone=Asia%2FBaghdad');
    const teams = {};
    const matches = fixtures.filter(f => byLeague.has(Number(f.league && f.league.id))).map(f => {
      const leagueId = Number(f.league.id);
      const home = f.teams.home, away = f.teams.away;
      teams[String(home.id)] = { ar: home.name, c: '#555', logo: home.logo || '' };
      teams[String(away.id)] = { ar: away.name, c: '#555', logo: away.logo || '' };
      const s = matchStatus(f.fixture.status.short);
      const elapsed = f.fixture.status.short === 'HT' ? 'استراحة' :
        (f.fixture.status.elapsed == null ? '' : String(f.fixture.status.elapsed) + '′');
      return {
        id: f.fixture.id, lg: leagueId, h: String(home.id), a: String(away.id),
        s, hs: f.goals.home == null ? 0 : f.goals.home,
        as: f.goals.away == null ? 0 : f.goals.away, t: f.fixture.date,
        ml: s === 'live' ? elapsed : '',
        note: ['PST', 'SUSP', 'ABD', 'AWD', 'WO'].includes(f.fixture.status.short) ? f.fixture.status.long : ''
      };
    }).sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
    return res.status(200).json({
      teams,
      leagues: LEAGUES,
      standings: {},
      matches,
      lineups: {},
      feed: [],
      at: new Date().toISOString(),
      mock: false,
      source: 'API-Football'
    });
  } catch (error) {
    return res.status(502).json({ error: error.message || 'خطأ أثناء جلب المباريات.' });
  }
};
