/**
 * بوابة المسجد — خدمة الترجمة المركزية (Cloudflare Worker → Azure Translator)
 * ============================================================================
 * v3 — التغيير الجوهري: الخدمة دي بقت بيكلمها جهاز الإمام بس (مش موبايلات المصلين).
 *   • كل مقطع من الخطبة بيتترجم مرة واحدة لكل اللغات في طلب واحد، والنتيجة بتتكتب في Firebase.
 *     يعني تكلفة الترجمة ثابتة لكل مسجد مهما كان عدد المصلين (300 أو 3000).
 *   • كل طلب لازم يكون معاه Firebase ID Token لإمام مسجّل كأدمن على المسجد ده بالذات.
 *     كده محدش يقدر يصرف من حصة Azure بتاعتك حتى لو عرف رابط الـ Worker.
 *
 * المتغيرات المطلوبة (Settings → Variables and Secrets):
 *   AZURE_TRANSLATOR_KEY     (Secret)  مفتاح Azure Translator
 *   AZURE_TRANSLATOR_REGION  (Text)    منطقة المورد، مثلاً: uaenorth / westeurope
 *   FIREBASE_PROJECT_ID      (Text)    معرّف مشروع Firebase، مثلاً: mosqa-app
 *   FIREBASE_DB_URL          (Text)    رابط Realtime Database بدون / في الآخر
 *   ALLOWED_ORIGINS          (Text)    الدومينات المسموحة مفصولة بفاصلة، مثلاً:
 *                                      https://elitedevltd-collab.github.io,http://localhost:8080
 *   DAILY_CHAR_LIMIT_PER_MOSQUE (Text, اختياري) سقف حروف يومي لكل مسجد — افتراضي 300000
 */

const ALLOWED_LANGS = ['en', 'ur', 'tr', 'id', 'fr', 'fa', 'bn', 'ha', 'so'];
const MAX_CHARS_PER_REQUEST = 12000;
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

// ذاكرة مؤقتة داخل نسخة الـ Worker (بتتمسح لما Cloudflare يعيد تشغيلها — ده مقبول)
let jwkCache = { keys: null, exp: 0 };
const adminCache = new Map();   // "mid|uid" -> expiry ms
const planCache = new Map();    // mid -> { ok, exp }
const usage = new Map();        // "yyyy-mm-dd|mid" -> chars (تقريبي لكل نسخة — الحماية الأساسية في Cloudflare Rate Limiting)

function corsHeaders(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const ok = allowed.includes(origin);
    return {
        'Access-Control-Allow-Origin': ok ? origin : 'null',
        'Vary': 'Origin',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Mosque-Id',
        'Access-Control-Max-Age': '86400',
    };
}

function json(body, status, headers) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

async function getGoogleKeys() {
    if (jwkCache.keys && Date.now() < jwkCache.exp) return jwkCache.keys;
    const res = await fetch(JWK_URL);
    if (!res.ok) throw new Error('jwk fetch ' + res.status);
    const data = await res.json();
    const m = /max-age=(\d+)/.exec(res.headers.get('Cache-Control') || '');
    jwkCache = { keys: data.keys, exp: Date.now() + (m ? Number(m[1]) * 1000 : 3600000) };
    return data.keys;
}

// التحقق من Firebase ID Token بالكامل (التوقيع + الجمهور + المُصدِر + الصلاحية) — بدون أي مكتبة خارجية
async function verifyFirebaseToken(token, projectId) {
    const parts = (token || '').split('.');
    if (parts.length !== 3) throw new Error('malformed token');
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
    if (header.alg !== 'RS256') throw new Error('bad alg');
    const keys = await getGoogleKeys();
    const jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) throw new Error('unknown kid');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]),
        new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!valid) throw new Error('bad signature');
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) throw new Error('token expired');
    if (payload.iat > now + 300) throw new Error('token from the future');
    if (payload.aud !== projectId) throw new Error('bad audience');
    if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw new Error('bad issuer');
    if (!payload.sub) throw new Error('no subject');
    return payload.sub;
}

// هل المستخدم ده أدمن على المسجد ده؟ — بنسأل Firebase نفسه بتوكن المستخدم (قواعد الأمان بتسمح له يقرا صفّه بس)
async function isMosqueAdmin(env, mid, uid, token) {
    const key = mid + '|' + uid;
    const cached = adminCache.get(key);
    if (cached && cached > Date.now()) return true;
    const res = await fetch(`${env.FIREBASE_DB_URL}/admins/${mid}/${uid}.json?auth=${encodeURIComponent(token)}`);
    if (!res.ok) return false;
    const ok = (await res.json()) === true;
    if (ok) adminCache.set(key, Date.now() + 10 * 60 * 1000);
    return ok;
}

// اشتراك المسجد ساري؟ (تجريبي/مفعّل قبل تاريخ الانتهاء، أو مجاني) — من غيره مفيش ترجمة = مفيش تكلفة
async function isPlanValid(env, mid, token) {
    const c = planCache.get(mid);
    if (c && c.exp > Date.now()) return c.ok;
    const res = await fetch(`${env.FIREBASE_DB_URL}/plans/${mid}.json?auth=${encodeURIComponent(token)}`);
    const p = res.ok ? await res.json() : null;
    const ok = !!p && (p.status === 'free' || ((p.status === 'active' || p.status === 'trial') && typeof p.until === 'number' && p.until > Date.now()));
    planCache.set(mid, { ok, exp: Date.now() + 5 * 60 * 1000 });
    return ok;
}

export default {
    async fetch(request, env) {
        const cors = corsHeaders(request, env);
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
        if (request.method !== 'POST') return json({ error: 'POST only' }, 405, cors);
        if (cors['Access-Control-Allow-Origin'] === 'null') return json({ error: 'origin not allowed' }, 403, cors);

        for (const k of ['AZURE_TRANSLATOR_KEY', 'AZURE_TRANSLATOR_REGION', 'FIREBASE_PROJECT_ID', 'FIREBASE_DB_URL']) {
            if (!env[k]) return json({ error: 'server missing ' + k }, 500, cors);
        }

        // 1) هوية الإمام
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const mid = request.headers.get('X-Mosque-Id') || '';
        if (!/^[a-z0-9-]{2,40}$/.test(mid)) return json({ error: 'bad mosque id' }, 400, cors);
        let uid;
        try { uid = await verifyFirebaseToken(token, env.FIREBASE_PROJECT_ID); }
        catch (e) { return json({ error: 'unauthorized', detail: String(e.message || e) }, 401, cors); }
        if (!(await isMosqueAdmin(env, mid, uid, token))) return json({ error: 'not an admin of this mosque' }, 403, cors);
        if (!(await isPlanValid(env, mid, token))) return json({ error: 'mosque subscription expired or suspended' }, 402, cors);

        // 2) الطلب
        let body;
        try { body = await request.json(); } catch (e) { return json({ error: 'invalid json' }, 400, cors); }
        const texts = Array.isArray(body.texts) ? body.texts.filter(t => typeof t === 'string' && t.trim()) : [];
        const to = Array.isArray(body.to) ? [...new Set(body.to)].filter(l => ALLOWED_LANGS.includes(l)) : [];
        if (!texts.length || !to.length) return json({ error: 'texts[] and to[] are required' }, 400, cors);
        const chars = texts.reduce((n, t) => n + t.length, 0);
        if (chars > MAX_CHARS_PER_REQUEST) return json({ error: 'request too large' }, 413, cors);

        // 3) سقف يومي لكل مسجد — Azure بيحاسب على (عدد الحروف × عدد اللغات)
        const billable = chars * to.length;
        const day = new Date().toISOString().slice(0, 10) + '|' + mid;
        const limit = Number(env.DAILY_CHAR_LIMIT_PER_MOSQUE || 300000);
        const used = usage.get(day) || 0;
        if (used + billable > limit) return json({ error: 'daily translation limit reached for this mosque' }, 429, cors);
        usage.set(day, used + billable);
        if (usage.size > 2000) usage.clear();

        // 4) Azure — طلب واحد لكل النصوص وكل اللغات
        const qs = to.map(l => 'to=' + encodeURIComponent(l)).join('&');
        try {
            const azureRes = await fetch(`https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=ar&${qs}`, {
                method: 'POST',
                headers: {
                    'Ocp-Apim-Subscription-Key': env.AZURE_TRANSLATOR_KEY,
                    'Ocp-Apim-Subscription-Region': env.AZURE_TRANSLATOR_REGION,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(texts.map(t => ({ Text: t }))),
            });
            if (!azureRes.ok) return json({ error: 'Azure Translator error', status: azureRes.status }, 502, cors);
            const data = await azureRes.json();
            // الشكل الراجع: { translations: { en: ["..", ".."], ur: [..] }, billedChars }
            const translations = {};
            for (const l of to) translations[l] = [];
            data.forEach(item => {
                for (const l of to) {
                    const tr = (item.translations || []).find(x => x.to === l || x.to.startsWith(l));
                    translations[l].push(tr ? tr.text : '');
                }
            });
            return json({ translations, billedChars: billable }, 200, cors);
        } catch (err) {
            return json({ error: 'internal error' }, 500, cors);
        }
    },
};
