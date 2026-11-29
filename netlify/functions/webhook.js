const crypto = require("crypto");
const SB_URL = "https://nkueqotdlhaxjrmpieiq.supabase.co";
const AMOUNT = 400000;
const DAYS = 30;
const reply = (code, text) => ({ statusCode: code, body: text });

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, "method not allowed");
  const PSK = process.env.PAYSTACK_SECRET_KEY;
  const SECRET = process.env.SB_SECRET_KEY;
  if (!PSK || !SECRET) return reply(500, "not configured");

  const raw = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : (event.body || "");
  const sig = String((event.headers && event.headers["x-paystack-signature"]) || "");
  const expected = crypto.createHmac("sha512", PSK).update(raw).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return reply(401, "bad signature");

  let evt;
  try { evt = JSON.parse(raw); } catch (e) { return reply(400, "bad json"); }
  if (evt.event !== "charge.success") return reply(200, "ignored");

  const d = evt.data || {};
  const uid = d.metadata && d.metadata.user_id;
  const okUid = typeof uid === "string" && /^[0-9a-f-]{36}$/i.test(uid);
  if (d.status !== "success" || d.currency !== "NGN" || !(d.amount >= AMOUNT) || !okUid || !d.reference) return reply(200, "ignored");

  const H = { apikey: SECRET, "Content-Type": "application/json" };
  const quiet = Object.assign({ Prefer: "return=minimal" }, H);
  try {
    const ins = await fetch(SB_URL + "/rest/v1/payments", { method: "POST", headers: quiet, body: JSON.stringify({ reference: d.reference, user_id: uid, amount: d.amount }) });
    if (ins.status === 409) return reply(200, "already processed");
    if (!ins.ok) return reply(500, "could not record payment");
