/* ============================================================================
   لوحة تحكم الإمام — المصادقة (Firebase Authentication عبر REST API)
   منطق مطابق تمامًا للنسخة السابقة — فقط أُعيد تنظيمه في ملف مستقل
   ============================================================================ */

/* الإعدادات كلها بقت في js/config.js (APP_CONFIG) — ملف واحد لكل الصفحات */
const FIREBASE_CONFIG = APP_CONFIG.firebase;

// نخزّن حالة الدخول في sessionStorage (وليس localStorage) — تُفقد تلقائيًا عند إغلاق التبويب،
// وهذا مقصود لجهاز منبر يُستخدم من عدة أئمة أو يُترك بلا رقابة أحيانًا.
let authState = { idToken: null, refreshToken: null, uid: null };
let currentMosque = null; // { id, name }

function saveAuthState() {
    try { sessionStorage.setItem('mosque-imam-auth', JSON.stringify(authState)); } catch (e) {}
}
function loadAuthState() {
    try {
        const raw = sessionStorage.getItem('mosque-imam-auth');
        if (raw) authState = JSON.parse(raw);
    } catch (e) {}
}
function clearAuthState() {
    authState = { idToken: null, refreshToken: null, uid: null };
    currentMosque = null;
    try { sessionStorage.removeItem('mosque-imam-auth'); } catch (e) {}
}

function showLoginGate(message) {
    document.getElementById('login-gate').style.display = 'block';
    document.getElementById('app-controls').style.display = 'none';
    if (message) {
        const s = document.getElementById('login-status');
        s.textContent = message;
        s.style.color = 'var(--color-danger)';
    }
}
function showAppControls() {
    document.getElementById('login-gate').style.display = 'none';
    document.getElementById('app-controls').style.display = 'block';
    document.getElementById('login-status').textContent = '';
}

// تسجيل الدخول عبر Firebase Auth REST API (identitytoolkit) — لا حاجة لتحميل SDK فايربيز كامل
async function signIn() {
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn = document.getElementById('login-btn');
    const statusEl = document.getElementById('login-status');
    if (!email || !password) { statusEl.textContent = 'الرجاء إدخال البريد وكلمة المرور.'; statusEl.style.color = 'var(--color-danger)'; return; }
    if (FIREBASE_CONFIG.apiKey.includes('REPLACE_WITH')) {
        statusEl.textContent = '⚠️ لم يتم ضبط apiKey في الكود بعد — راجع docs/SETUP.md';
        statusEl.style.color = 'var(--color-danger)';
        return;
    }
    btn.disabled = true; btn.textContent = 'جارٍ الدخول...';
    statusEl.textContent = '';
    try {
        const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_CONFIG.apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, returnSecureToken: true })
        });
        const data = await res.json();
        if (!res.ok) throw new Error((data.error && data.error.message) || ('HTTP ' + res.status));
        authState = { idToken: data.idToken, refreshToken: data.refreshToken, uid: data.localId };
        saveAuthState();
        document.getElementById('login-password').value = '';
        await enterApp();
    } catch (e) {
        console.error('signIn failed', e);
        const friendly = /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(e.message)
            ? 'البريد أو كلمة المرور غير صحيحة.'
            : 'تعذّر تسجيل الدخول: ' + e.message;
        statusEl.textContent = friendly;
        statusEl.style.color = 'var(--color-danger)';
    } finally {
        btn.disabled = false; btn.textContent = 'دخول';
    }
}

function signOutImam() {
    clearAuthState();
    if (tokenRefreshTimer) clearInterval(tokenRefreshTimer);
    if (isRecording) stopRecording();
    showLoginGate();
}

// يجدّد idToken (صالح لمدة ساعة فقط) قبل أن ينتهي، حتى لا يفشل الإرسال بصمت في منتصف خطبة طويلة
let tokenRefreshTimer = null;
async function refreshIdToken() {
    if (!authState.refreshToken) return false;
    try {
        const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_CONFIG.apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(authState.refreshToken)}`
        });
        const data = await res.json();
        if (!res.ok) throw new Error((data.error && data.error.message) || ('HTTP ' + res.status));
        authState = { idToken: data.id_token, refreshToken: data.refresh_token, uid: data.user_id };
        saveAuthState();
        document.getElementById('session-banner').style.display = 'none';
        return true;
    } catch (e) {
        console.error('refreshIdToken failed', e);
        const banner = document.getElementById('session-banner');
        banner.style.display = 'block';
        banner.textContent = '⚠️ انتهت صلاحية جلسة الدخول ولم نتمكن من تجديدها — سجّل الدخول مرة أخرى (البث الحالي قد يفشل حتى تفعل)';
        return false;
    }
}
function scheduleTokenRefresh() {
    if (tokenRefreshTimer) clearInterval(tokenRefreshTimer);
    // idToken صالح 60 دقيقة — نجدده كل 45 دقيقة لضمان عدم انتهائه أثناء خطبة طويلة
    tokenRefreshTimer = setInterval(refreshIdToken, 45 * 60 * 1000);
}

function authQuery() { return 'auth=' + encodeURIComponent(authState.idToken || ''); }

// ===== اختيار المسجد: الحساب لازم يكون مربوط بمسجد في userMosques/{uid} و admins/{mid}/{uid} =====
async function enterApp() {
    const statusEl = document.getElementById('login-status');
    try {
        const res = await fetch(dbUrl(DB_PATHS.userMosques(authState.uid), authQuery()));
        const list = res.ok ? (await res.json()) : null;
        const ids = list ? Object.keys(list).filter(k => list[k]) : [];
        if (!ids.length) {
            clearAuthState();
            showLoginGate('حسابك مسجّل لكن مش مربوط بأي مسجد. اطلب من مدير النظام ربطه (docs/SETUP.md).');
            return;
        }
        const wanted = getMosqueId();
        const mid = ids.includes(wanted) ? wanted : ids[0];
        let name = mid, cfg = {}, plan = null;
        try {
            const mr = await fetch(dbUrl(DB_PATHS.mosque(mid), authQuery()));
            const m = mr.ok ? await mr.json() : null;
            if (m) { cfg = m; if (m.name) name = m.name; }
        } catch (e) {}
        try {
            const pr = await fetch(dbUrl(`plans/${mid}`, authQuery()));
            plan = pr.ok ? await pr.json() : null;
        } catch (e) {}
        currentMosque = { id: mid, name, all: ids, cfg, plan };
        renderPlanBanner();
        document.getElementById('mosque-name').textContent = '🕌 ' + name + (ids.length > 1 ? ` (${ids.length} مساجد على حسابك)` : '');
        showAppControls();
        scheduleTokenRefresh();
        checkFirebaseConnection();
        if (typeof onImamReady === 'function') onImamReady();
    } catch (e) {
        showLoginGate('تعذّر تحميل بيانات المسجد: ' + e.message);
    }
}

// ===== حالة اشتراك المسجد (للعرض — المنع الحقيقي في قواعد الأمان وفي الـ Worker) =====
function planIsValid(plan) {
    if (!plan) return false;
    if (plan.status === 'free') return true;
    return (plan.status === 'active' || plan.status === 'trial') && typeof plan.until === 'number' && plan.until > Date.now();
}
function renderPlanBanner() {
    const el = document.getElementById('plan-banner');
    if (!el || !currentMosque) return;
    const p = currentMosque.plan;
    const TIERS = { trial: 'فترة تجريبية', quarterly: 'اشتراك ربع سنوي', semiannual: 'اشتراك نصف سنوي', annual: 'اشتراك سنوي', free: 'مجاني' };
    if (!p) { el.className = 'plan-banner bad'; el.textContent = '⚠️ لا يوجد اشتراك مفعّل لهذا المسجد — البث والترجمة متوقفان. تواصل مع الإدارة.'; return; }
    if (p.status === 'free') { el.className = 'plan-banner ok'; el.textContent = '✅ ' + TIERS.free; return; }
    const until = p.until ? new Date(p.until) : null;
    const days = until ? Math.ceil((until - Date.now()) / 86400000) : 0;
    const label = (TIERS[p.tier] || p.tier) + (until ? ` — حتى ${until.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}` : '');
    if (!planIsValid(p)) { el.className = 'plan-banner bad'; el.textContent = `⛔ ${label} — الاشتراك منتهي أو موقوف: البث والترجمة متوقفان. تواصل مع الإدارة للتجديد.`; }
    else if (days <= 7) { el.className = 'plan-banner warn'; el.textContent = `⏳ ${label} — باقي ${days} يوم. جدّد قبل الانتهاء عشان البث ما يقفش.`; }
    else { el.className = 'plan-banner ok'; el.textContent = '✅ ' + label; }
}

// ===== بدء التشغيل: نحاول استعادة جلسة دخول سابقة (من نفس التبويب) قبل عرض شاشة الدخول =====
async function initAuth() {
    loadAuthState();
    if (authState.refreshToken) {
        const ok = await refreshIdToken();
        if (ok) await enterApp();
        else { clearAuthState(); showLoginGate(); }
    } else {
        showLoginGate();
    }
}
