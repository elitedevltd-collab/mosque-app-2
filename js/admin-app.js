/* ============================================================================
   لوحة إدارة بوابة المسجد — لمدير النظام فقط (superAdmins/{uid})
   ----------------------------------------------------------------------------
   كل الكتابة هنا محمية بقواعد الأمان: لو حد مش مدير نظام فتح الصفحة، أي حفظ هيترفض
   من Firebase نفسه — الصفحة مجرد واجهة، مش هي الحماية.
   ============================================================================ */
(function () {
    const $ = (id) => document.getElementById(id);
    const KEY = APP_CONFIG.firebase.apiKey;
    let auth = null;           // { idToken, refreshToken, uid, email, exp }
    let mosques = {}, plans = {};
    let current = null;        // mid اللي مفتوح في المحرر (null = جديد)

    // ===== الدخول =====
    function saveAuth() { try { sessionStorage.setItem('mp-admin', JSON.stringify(auth)); } catch (e) {} }
    function loadAuth() { try { auth = JSON.parse(sessionStorage.getItem('mp-admin') || 'null'); } catch (e) { auth = null; } }

    async function signIn() {
        const msg = $('a-login-status'); msg.className = 'adm-msg'; msg.textContent = '...';
        try {
            const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: $('a-email').value.trim(), password: $('a-pass').value, returnSecureToken: true })
            });
            const d = await r.json();
            if (!r.ok) throw new Error(d.error && d.error.message === 'INVALID_LOGIN_CREDENTIALS' ? 'بيانات الدخول غير صحيحة' : (d.error && d.error.message) || 'فشل الدخول');
            auth = { idToken: d.idToken, refreshToken: d.refreshToken, uid: d.localId, email: d.email, exp: Date.now() + Number(d.expiresIn) * 1000 };
            $('a-pass').value = '';
            saveAuth();
            await enter();
        } catch (e) { msg.className = 'adm-msg err'; msg.textContent = '⚠️ ' + e.message; }
    }

    async function token() {
        if (auth && auth.exp - Date.now() > 5 * 60 * 1000) return auth.idToken;
        const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${KEY}`, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refreshToken)
        });
        const d = await r.json();
        if (!r.ok) { signOut(); throw new Error('انتهت الجلسة — سجّل الدخول تاني'); }
        auth = { ...auth, idToken: d.id_token, refreshToken: d.refresh_token, exp: Date.now() + Number(d.expires_in) * 1000 };
        saveAuth();
        return auth.idToken;
    }

    async function db(method, path, body) {
        const t = await token();
        const r = await fetch(dbUrl(path, 'auth=' + encodeURIComponent(t)), { method, body: body === undefined ? undefined : JSON.stringify(body) });
        if (r.status === 401 || r.status === 403) throw new Error('مرفوض من قواعد الأمان — الحساب مش مدير نظام؟');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
    }

    function signOut() {
        auth = null; try { sessionStorage.removeItem('mp-admin'); } catch (e) {}
        $('adm-app').hidden = true; $('adm-login').hidden = false; $('adm-user').textContent = '';
    }

    async function enter() {
        const isSuper = await db('GET', `superAdmins/${auth.uid}`).catch(() => null);
        if (isSuper !== true) {
            signOut();
            $('a-login-status').className = 'adm-msg err';
            $('a-login-status').textContent = '⛔ الحساب ده مش مدير نظام. أضف UID بتاعه في superAdmins من Firebase Console.';
            return;
        }
        $('adm-login').hidden = true; $('adm-app').hidden = false;
        $('adm-user').innerHTML = `${auth.email} • <a href="#" id="a-out">خروج</a>`;
        $('a-out').onclick = (e) => { e.preventDefault(); signOut(); };
        await loadAll();
    }

    // ===== الاشتراك =====
    const TIERS = { trial: 'تجريبي', quarterly: 'ربع سنوي', semiannual: 'نصف سنوي', annual: 'سنوي', free: 'مجاني' };
    function planState(p) {
        if (!p) return { cls: 'bad', label: 'بدون اشتراك', valid: false };
        if (p.status === 'free') return { cls: 'free', label: 'مجاني', valid: true };
        if (p.status === 'suspended') return { cls: 'bad', label: 'موقوف', valid: false };
        const left = p.until ? Math.ceil((p.until - Date.now()) / 86400000) : -1;
        if (left < 0) return { cls: 'bad', label: (TIERS[p.tier] || p.tier) + ' — منتهي', valid: false };
        return { cls: left <= 7 ? 'warn' : 'ok', label: (TIERS[p.tier] || p.tier) + (left <= 7 ? ` — باقي ${left} يوم` : ''), valid: true };
    }
    const fmtDate = (ms) => ms ? new Date(ms).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

    function addMonths(base, n) { const d = new Date(base); d.setMonth(d.getMonth() + n); return d.getTime(); }

    async function setPlan(kind) {
        const mid = current; if (!mid) return;
        const old = plans[mid] || null;
        const stillValid = old && (old.status === 'active' || old.status === 'trial') && old.until > Date.now();
        const base = stillValid ? old.until : Date.now();
        const note = $('p-note').value.trim();
        let p;
        if (kind === 'trial14') p = { status: 'trial', tier: 'trial', until: Date.now() + 14 * 86400000 };
        else if (kind === 'quarterly') p = { status: 'active', tier: 'quarterly', until: addMonths(base, 3) };
        else if (kind === 'semiannual') p = { status: 'active', tier: 'semiannual', until: addMonths(base, 6) };
        else if (kind === 'annual') p = { status: 'active', tier: 'annual', until: addMonths(base, 12) };
        else if (kind === 'free') p = { status: 'free', tier: 'free' };
        else if (kind === 'suspend') {
            if (!confirm('إيقاف اشتراك المسجد؟ البث والترجمة هيقفوا فورًا (المواقيت على الشاشات هتفضل شغالة).')) return;
            p = { ...(old || { tier: 'trial' }), status: 'suspended' };
        }
        if (note) p.note = note; else if (old && old.note) p.note = old.note;
        p.updatedAt = Date.now();
        const msg = $('p-msg');
        try {
            await db('PUT', `plans/${mid}`, p);
            plans[mid] = p;
            msg.className = 'adm-msg ok'; msg.textContent = '✅ اتحفظ: ' + planState(p).label + (p.until ? ' حتى ' + fmtDate(p.until) : '');
            renderPlan(); renderList();
        } catch (e) { msg.className = 'adm-msg err'; msg.textContent = '⚠️ ' + e.message; }
    }

    // ===== القائمة =====
    async function loadAll() {
        const [m, p] = await Promise.all([db('GET', 'mosques'), db('GET', 'plans')]);
        mosques = m || {}; plans = p || {};
        renderList();
    }

    function renderList() {
        const q = $('m-filter').value.trim().toLowerCase();
        const ids = Object.keys(mosques).sort((a, b) => (mosques[a].name || a).localeCompare(mosques[b].name || b, 'ar'));
        let ok = 0, warn = 0, bad = 0, free = 0;
        const rows = [];
        for (const id of ids) {
            const m = mosques[id], st = planState(plans[id]);
            if (st.cls === 'ok') ok++; else if (st.cls === 'warn') warn++; else if (st.cls === 'free') free++; else bad++;
            if (q && !(`${id} ${m.name || ''} ${m.nameEn || ''} ${m.city || ''}`.toLowerCase().includes(q))) continue;
            rows.push(`<tr><td>${esc(m.name || '')}</td><td dir="ltr">${esc(id)}</td><td>${esc(m.city || '')}</td>
                <td><span class="badge ${st.cls}">${esc(st.label)}</span></td><td>${plans[id] && plans[id].until ? fmtDate(plans[id].until) : '—'}</td>
                <td><button class="btn btn-secondary" data-edit="${esc(id)}">تعديل</button></td></tr>`);
        }
        $('m-rows').innerHTML = rows.join('') || '<tr><td colspan="6" class="muted">لا توجد مساجد</td></tr>';
        $('m-count').textContent = `(${ids.length})`;
        $('m-stats').innerHTML = `<div>✅ ساري: ${ok}</div><div>⏳ قرب ينتهي: ${warn}</div><div>🤝 مجاني: ${free}</div><div>⛔ منتهي/موقوف: ${bad}</div>`;
        document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openEditor(b.dataset.edit));
    }
    const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ===== المحرر =====
    function openEditor(mid) {
        current = mid || null;
        const m = (mid && mosques[mid]) || {};
        $('ed').hidden = false;
        $('ed-title').textContent = mid ? `تعديل: ${m.name || mid}` : 'مسجد جديد';
        $('f-id').value = mid || ''; $('f-id').disabled = !!mid;
        $('f-name').value = m.name || ''; $('f-nameEn').value = m.nameEn || ''; $('f-city').value = m.city || '';
        $('f-lat').value = m.lat ?? ''; $('f-lng').value = m.lng ?? ''; $('f-radius').value = m.radiusM || 500; $('f-maps').value = '';
        $('f-tz').innerHTML = Object.entries(MOSQUE_TIMEZONES).map(([k, v]) => `<option value="${k}">${v} — ${k}</option>`).join('');
        $('f-method').innerHTML = Object.entries(PRAYER_METHODS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
        $('f-tz').value = m.tz || 'Asia/Riyadh';
        $('f-method').value = m.method || ($('f-tz').value === 'Africa/Cairo' ? 'egyptian' : 'ummalqura');
        $('f-geo').checked = m.geofence === true;
        const langs = m.langs || Object.fromEntries(APP_CONFIG.languages.map(l => [l.code, true]));
        $('f-langs').innerHTML = APP_CONFIG.languages.map(l => `<label class="chk"><input type="checkbox" data-lang="${l.code}" ${langs[l.code] ? 'checked' : ''}> ${esc(l.label)}</label>`).join('');
        const iq = m.iqama || {};
        $('f-iq-on').checked = !!iq.enabled;
        document.querySelectorAll('#f-iq input').forEach(i => { if (typeof iq[i.dataset.p] === 'number') i.value = iq[i.dataset.p]; });
        $('f-pm').value = m.prayerMinutes || 12; $('f-am').value = typeof m.adhkarMinutes === 'number' ? m.adhkarMinutes : 10;
        ['ed-msg', 'p-msg', 'ad-msg'].forEach(k => { $(k).textContent = ''; $(k).className = 'adm-msg'; });
        $('p-note').value = '';
        document.querySelectorAll('.plan-btns button, #ad-add, #ad-uid').forEach(b => b.disabled = !mid);
        renderPlan(); renderLinks(); loadAdmins();
        $('ed').scrollIntoView({ behavior: 'smooth' });
    }

    function renderPlan() {
        const p = current && plans[current];
        const st = planState(p);
        $('p-now').innerHTML = !current ? 'احفظ المسجد الأول، وبعدها حدّد الاشتراك.'
            : `<span class="badge ${st.cls}">${esc(st.label)}</span> ${p && p.until ? ' — ينتهي ' + fmtDate(p.until) : ''} ${p && p.note ? ' • ' + esc(p.note) : ''}`;
    }

    function renderLinks() {
        if (!current) { $('links').innerHTML = ''; return; }
        const base = location.href.replace(/admin\.html.*$/, '');
        const lang = APP_CONFIG.languages[0].code;
        $('links').innerHTML = [['المصلّي (اطبعه QR)', `musalli.html?m=${current}`], ['الإمام', `imam.html?m=${current}`], ['شاشة المسجد', `screen.html?m=${current}&lang=${lang}`]]
            .map(([t, u]) => `<div>${t}: <a href="${base + u}" target="_blank" rel="noopener" dir="ltr">${base + u}</a></div>`).join('');
    }

    function parseMaps(url) {
        const m = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || url.match(/[?&]q=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
            || url.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
        return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
    }
    // تغيير الدولة بيقترح طريقة الحساب المناسبة
    $('f-tz').addEventListener('change', () => { $('f-method').value = $('f-tz').value === 'Africa/Cairo' ? 'egyptian' : 'ummalqura'; });
    $('f-maps').addEventListener('input', () => {
        const c = parseMaps($('f-maps').value);
        if (c) { $('f-lat').value = c.lat; $('f-lng').value = c.lng; }
    });

    async function saveMosque() {
        const msg = $('ed-msg'); msg.className = 'adm-msg';
        const id = current || $('f-id').value.trim().toLowerCase();
        const lat = Number($('f-lat').value), lng = Number($('f-lng').value);
        const err = !/^[a-z0-9-]{2,40}$/.test(id) ? 'المعرّف: حروف إنجليزي صغيرة وأرقام و - فقط (2–40)'
            : !current && mosques[id] ? 'المعرّف ده مستخدم لمسجد تاني'
            : !$('f-name').value.trim() ? 'اكتب اسم المسجد'
            : !(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && $('f-lat').value && $('f-lng').value) ? 'الإحداثيات ناقصة أو غلط (الصق رابط جوجل ماب)'
            : null;
        if (err) { msg.className = 'adm-msg err'; msg.textContent = '⚠️ ' + err; return; }
        const iqama = { enabled: $('f-iq-on').checked };
        document.querySelectorAll('#f-iq input').forEach(i => { iqama[i.dataset.p] = Math.max(0, Math.min(60, Number(i.value) || 0)); });
        const langs = {}; document.querySelectorAll('[data-lang]').forEach(c => { if (c.checked) langs[c.dataset.lang] = true; });
        const radiusM = Math.max(50, Math.min(5000, Number($('f-radius').value) || 500));
        const m = { name: $('f-name').value.trim(), lat, lng, radiusM, langs, iqama,
            tz: $('f-tz').value, method: $('f-method').value, geofence: $('f-geo').checked,
            prayerMinutes: Math.max(5, Math.min(30, Number($('f-pm').value) || 12)), adhkarMinutes: Math.max(0, Math.min(30, Number($('f-am').value) || 0)) };
        if ($('f-nameEn').value.trim()) m.nameEn = $('f-nameEn').value.trim();
        if ($('f-city').value.trim()) m.city = $('f-city').value.trim();
        const updates = { [`mosques/${id}`]: m, [`mosquesIndex/${id}`]: { name: m.name, lat, lng, radiusM, geofence: m.geofence } };
        // مسجد جديد = تجربة 14 يوم تلقائيًا (تقدر تغيّرها بعدها)
        if (!current) updates[`plans/${id}`] = { status: 'trial', tier: 'trial', until: Date.now() + 14 * 86400000, updatedAt: Date.now() };
        try {
            await db('PATCH', '', updates);
            mosques[id] = m;
            if (!current) plans[id] = updates[`plans/${id}`];
            msg.className = 'adm-msg ok'; msg.textContent = current ? '✅ اتحفظ' : '✅ المسجد اتضاف بفترة تجريبية 14 يوم';
            current = id; $('f-id').disabled = true; $('ed-title').textContent = `تعديل: ${m.name}`;
            document.querySelectorAll('.plan-btns button, #ad-add, #ad-uid').forEach(b => b.disabled = false);
            renderList(); renderPlan(); renderLinks(); loadAdmins();
        } catch (e) { msg.className = 'adm-msg err'; msg.textContent = '⚠️ ' + e.message; }
    }

    // ===== أدمن المسجد =====
    async function loadAdmins() {
        if (!current) { $('ad-list').innerHTML = ''; return; }
        try {
            const a = await db('GET', `admins/${current}`) || {};
            const uids = Object.keys(a).filter(k => a[k] === true);
            $('ad-list').innerHTML = uids.map(u => `<div><span dir="ltr">${esc(u)}</span><button class="btn btn-ghost" data-rm="${esc(u)}">حذف</button></div>`).join('')
                || '<p class="muted small">لا يوجد أدمن — محدش هيقدر يبث في المسجد ده.</p>';
            document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => setAdmin(b.dataset.rm, false));
        } catch (e) { $('ad-list').textContent = '⚠️ ' + e.message; }
    }
    async function setAdmin(uid, on) {
        const msg = $('ad-msg'); msg.className = 'adm-msg';
        if (!/^[A-Za-z0-9]{20,40}$/.test(uid)) { msg.className = 'adm-msg err'; msg.textContent = '⚠️ ده مش شكل UID صحيح (انسخه من Firebase → Authentication → Users)'; return; }
        if (!on && !confirm('حذف صلاحية الأدمن ده من المسجد؟')) return;
        try {
            await db('PATCH', '', { [`admins/${current}/${uid}`]: on ? true : null, [`userMosques/${uid}/${current}`]: on ? true : null });
            msg.className = 'adm-msg ok'; msg.textContent = on ? '✅ اتضاف' : '✅ اتحذف';
            $('ad-uid').value = ''; loadAdmins();
        } catch (e) { msg.className = 'adm-msg err'; msg.textContent = '⚠️ ' + e.message; }
    }

    // ===== ربط الأزرار =====
    $('a-login-btn').onclick = signIn;
    $('a-pass').addEventListener('keydown', e => { if (e.key === 'Enter') signIn(); });
    $('m-new').onclick = () => openEditor(null);
    $('m-filter').oninput = renderList;
    $('ed-close').onclick = () => { $('ed').hidden = true; current = null; };
    $('ed-save').onclick = saveMosque;
    document.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => setPlan(b.dataset.plan));
    $('ad-add').onclick = () => setAdmin($('ad-uid').value.trim(), true);

    loadAuth();
    if (auth && auth.refreshToken) enter().catch(() => signOut());
})();
