const SB_URL = "https://nkueqotdlhaxjrmpieiq.supabase.co";
const PUB = "sb_publishable_NTh0VU_QwlgMUMOFGQKKiQ_gyPyZIrk";
const json = (code, obj) => ({ statusCode: code, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });
const day = (ms) => new Date(ms + 3600000).toISOString().slice(0, 10);

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  try {
    const token = JSON.parse(event.body || "{}").token;
    const SECRET = process.env.SB_SECRET_KEY;
    const ADMIN = String(process.env.ADMIN_EMAIL || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
    if (!token || !SECRET || !ADMIN.length) return json(500, { error: "not configured" });

    const ur = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: PUB, Authorization: "Bearer " + token } });
    if (!ur.ok) return json(401, { error: "not logged in" });
    const user = await ur.json();
    if (ADMIN.indexOf(String(user.email || "").toLowerCase()) < 0) return json(403, { error: "not admin" });

    const H = { apikey: SECRET };
    const count = async (path) => {
      const r = await fetch(SB_URL + "/rest/v1/" + path, { headers: Object.assign({ Prefer: "count=exact", Range: "0-0" }, H) });
      const m = /\/(\d+)$/.exec(r.headers.get("content-range") || "");
      return m ? Number(m[1]) : 0;
    };
    const users = await count("profiles?select=id");
    const premium = await count("profiles?select=id&premium=eq.true&premium_until=gt." + encodeURIComponent(new Date().toISOString()));
    const pr = await fetch(SB_URL + "/rest/v1/payments?select=reference,amount,created_at&order=created_at.desc&limit=1000", { headers: H });
    const pays = pr.ok ? await pr.json() : [];

    const now = Date.now();
    const keys = [];
    for (let i = 13; i >= 0; i--) keys.push(day(now - i * 86400000));
    const byDay = {};
    let total = 0;
    pays.forEach((p) => { const k = day(new Date(p.created_at).getTime()); byDay[k] = (byDay[k] || 0) + p.amount / 100; total += p.amount / 100; });
    const sum = (n) => keys.slice(14 - n).reduce((s, k) => s + (byDay[k] || 0), 0);
    return json(200, {
      users, premium, total,
      today: sum(1), week: sum(7), month: Object.keys(byDay).filter((k) => k >= day(now - 29 * 86400000)).reduce((s, k) => s + byDay[k], 0),
      days: keys.map((k) => ({ date: k, amount: byDay[k] || 0 })),
      recent: pays.slice(0, 15).map((p) => ({ amount: p.amount / 100, at: p.created_at }))
    });
  } catch (e) {
    return json(500, { error: "server error" });
  }
};
