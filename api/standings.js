'use strict';
const API_BASE = 'https://v3.football.api-sports.io';
const LEAGUES = [39, 140, 135, 78, 61, 307, 203];
async function api(path) {
  const key = process.env.APISPORTS_KEY || process.env.API_FOOTBALL_KEY;
  const response = await fetch(API_BASE + path, { headers: { 'x-apisports-key': key } });
  const body = await response.json();
  if (!response.ok || (body.errors && Object.keys(body.errors).length)) {
    throw new Error(body.errors ? Object.values(body.errors).join('، ') : 'API-Football request failed');
  }
  return body.response || [];
}
function currentSeason() {
  const now = new Date();
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.APISPORTS_KEY && !process.env.API_FOOTBALL_KEY) {
    return res.status(503).json({ error: 'لم تتم إضافة مفتاح API-Football إلى إعدادات Vercel بعد.' });
  }
  // جداول الترتيب تُخزّن 6 ساعات لتقليل استهلاك حد الطلبات اليومي.
  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=3600');
  try {
    const season = currentSeason();
    const pairs = await Promise.all(LEAGUES.map(async id => {
      const result = await api('/standings?league=' + id + '&season=' + season);
      const rows = result[0]?.league?.standings?.[0] || [];
      return [id, rows.map(row => [
        String(row.team.id),
        Number(row.all?.win || 0),
        Number(row.all?.draw || 0),
        Number(row.all?.lose || 0),
        Number(row.points || 0)
      ])];
    }));
    return res.status(200).json({ standings: Object.fromEntries(pairs), season });
  } catch (error) {
    return res.status(502).json({ error: error.message || 'تعذّر جلب جدول الترتيب.' });
  }
};
