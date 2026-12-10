/**
 * POST /api/inquiry  — Cloudflare Pages Function
 *
 * 流程：校验 → 反垃圾(蜜罐/Turnstile/限流) → 存 KV 备份 → 发邮件(Resend)
 *
 * 需要配置的环境变量（Pages 项目 → Settings → Environment variables）：
 *   RESEND_API_KEY     Resend 的 API Key（必需，否则线上直接报错而不是静默丢单）
 *   MAIL_FROM          e.g.  "Du Xing Website <inquiry@your-domain.com>"（域名需在 Resend 验证）
 *   MAIL_TO            收信邮箱，逗号分隔可多个
 *   TURNSTILE_SECRET   Turnstile 私钥（可选，填了就强制校验）
 * KV 绑定（可选）：INQUIRIES —— 留一份线索备份，邮件挂了也不丢
 */

const LIMITS = {
  name: 80, email: 120, company: 120, country: 60,
  phone: 40, interest: 40, message: 4000,
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

export async function onRequestGet() {
  return json({ error: 'Method not allowed.' }, 405);
}

export async function onRequestPost({ request, env }) {
  // ---------- 1. 解析 ----------
  let raw;
  try {
    raw = await request.json();
  } catch {
    return json({ error: 'Invalid request body.' }, 400);
  }
  if (!raw || typeof raw !== 'object') return json({ error: 'Invalid request body.' }, 400);

  // ---------- 2. 蜜罐：填了就当成机器人，静默成功 ----------
  if (raw.website) return json({ ok: true });

  const data = {
    name: clean(raw.name, LIMITS.name),
    email: clean(raw.email, LIMITS.email).toLowerCase(),
    company: clean(raw.company, LIMITS.company),
    country: clean(raw.country, LIMITS.country),
    phone: clean(raw.phone, LIMITS.phone),
    interest: clean(raw.interest, LIMITS.interest),
    message: clean(raw.message, LIMITS.message),
    consent: raw.consent === 'yes' || raw.consent === 'on' || raw.consent === true,
  };

  // ---------- 3. 必填与格式 ----------
  if (!data.name) return json({ error: 'Please tell us your name.' }, 400);
  if (!EMAIL_RE.test(data.email)) return json({ error: 'That email address does not look right.' }, 400);
  if (data.message.length < 10) return json({ error: 'Please describe what you need (at least 10 characters).' }, 400);
  if (!data.consent) return json({ error: 'Please tick the consent box so we can reply.' }, 400);

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';

  // ---------- 4. 限流：同一 IP 每小时 5 次（需 KV 绑定 INQUIRIES） ----------
  if (env.INQUIRIES) {
    const bucket = `rl:${ip}:${new Date().toISOString().slice(0, 13)}`;
    try {
      const hit = Number(await env.INQUIRIES.get(bucket)) || 0;
      if (hit >= 5) return json({ error: 'Too many submissions from this network. Please email us directly.' }, 429);
      await env.INQUIRIES.put(bucket, String(hit + 1), { expirationTtl: 3600 });
    } catch {
      /* KV 抖动不阻塞主流程 */
    }
  }

  // ---------- 5. Turnstile（配了才校验） ----------
  if (env.TURNSTILE_SECRET) {
    const token = typeof raw['cf-turnstile-response'] === 'string' ? raw['cf-turnstile-response'] : '';
    if (!token) return json({ error: 'Please complete the verification challenge.' }, 400);
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip });
    try {
      const vr = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
      const out = await vr.json();
      if (!out.success) return json({ error: 'Verification failed. Please reload and try again.' }, 400);
    } catch {
      return json({ error: 'Verification service unavailable. Please email us instead.' }, 503);
    }
  }

  // ---------- 6. 落一份备份（有 KV 才写） ----------
  const record = { ...data, ip, country_hdr: request.headers.get('cf-ipcountry') || '', ua: request.headers.get('user-agent') || '', at: new Date().toISOString() };
  if (env.INQUIRIES) {
    try {
      const key = `lead:${record.at}:${crypto.randomUUID().slice(0, 8)}`;
      await env.INQUIRIES.put(key, JSON.stringify(record), { expirationTtl: 60 * 60 * 24 * 180 });
    } catch {
      /* 备份失败不阻塞发信 */
    }
  }

  // ---------- 7. 发信 ----------
  if (!env.RESEND_API_KEY) {
    // 线上缺配置：宁可报错，也不要假装成功导致丢单
    if (env.CF_PAGES) {
      console.error('RESEND_API_KEY is not configured');
      return json({ error: 'Mail is not configured on this deployment. Please email us directly.' }, 500);
    }
    console.log('[dev] inquiry captured:', record);
    return json({ ok: true, dev: true });
  }

  const subject = `[Inquiry] ${data.name}${data.company ? ' · ' + data.company : ''}${data.country ? ' · ' + data.country : ''}`;
  const rows = [
    ['Name', data.name], ['Email', data.email], ['Company', data.company],
    ['Country', data.country], ['Phone', data.phone], ['Product line', data.interest],
    ['IP', ip], ['Time', record.at],
  ].filter(([, v]) => v);

  const html = `<div style="font:15px/1.6 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#141a1f">
  <h2 style="font-size:18px;margin:0 0 14px">New website inquiry</h2>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:18px">
    ${rows.map(([k, v]) => `<tr><td style="padding:4px 18px 4px 0;color:#59636d;font-size:13px">${esc(k)}</td><td style="padding:4px 0;font-size:14px">${esc(v)}</td></tr>`).join('')}
  </table>
  <div style="border-left:2px solid #b34a2c;padding:2px 0 2px 14px;white-space:pre-wrap">${esc(data.message)}</div>
  <p style="color:#59636d;font-size:12px;margin-top:22px">Reply directly to this email — it goes to the visitor.</p>
</div>`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: env.MAIL_FROM || 'Website <onboarding@resend.dev>',
        to: String(env.MAIL_TO || '').split(',').map((s) => s.trim()).filter(Boolean),
        reply_to: data.email,
        subject,
        html,
        text: rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\n${data.message}`,
      }),
    });
    if (!res.ok) {
      console.error('Resend error', res.status, await res.text());
      return json({ error: 'We could not send your inquiry. Please email us directly at the address on this page.' }, 502);
    }
  } catch (err) {
    console.error('Resend fetch failed', err);
    return json({ error: 'We could not send your inquiry. Please email us directly at the address on this page.' }, 502);
  }

  return json({ ok: true });
}
