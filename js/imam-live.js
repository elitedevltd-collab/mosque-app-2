/* ============================================================================
   لوحة الإمام — خط النشر الحي (v3)
   ----------------------------------------------------------------------------
   كل مقطع كلام نهائي من الإمام بيعدّي على 4 خطوات، مرة واحدة بس للمسجد كله:
     1) العربي يتكتب فورًا في القناة ch/ar               (أسرع حاجة توصل للشاشات)
     2) ترجمة لكل اللغات في طلب واحد → ch/{lang}         (Worker → Azure، أو احتياطي مجاني)
     3) كشف آيات/أحاديث على آخر 3 مقاطع → ch/{lang}/q/{id}    (بالترجمة المعتمدة لو موجودة)
     4) أرشفة المقطع في sessions/{mid}/{sid}/{seq}       (للمراجعة لاحقًا — مش بيقراه المصلين)
   الموبايلات والتليفزيونات بتسمع على قناة لغتها بس، فمش بيعملوا أي ترجمة ولا كشف ولا تحميل بيانات تقيلة.
   ============================================================================ */

const LIVE = {
    sid: null,
    seq: 0,
    lastWrittenSeq: {},      // lang -> آخر seq اتكتب (يمنع ترجمة قديمة بطيئة تكتب فوق أحدث)
    recentSegments: [],      // آخر 3 مقاطع عربي — عشان آية اتقسمت على مقطعين تتكشف
    quranRanges: new Map(),  // surah -> { from, to, qid }
    hadithKeys: new Set(),
    quoteOrder: [],          // ترتيب الـ qids للحذف لما نعدّي الحد
    hidden: new Set(),       // qids الإمام أخفاها — متتنشرش تاني في نفس الخطبة
    stats: { segments: 0, chars: 0, billedChars: 0, failures: 0 },
    detectReady: false
};

function liveLangs() { return APP_CONFIG.languages.map(l => l.code); }
function allChannels() { return ['ar', ...liveLangs()]; }

// ===== كتابة متعددة المسارات في طلب واحد (PATCH على live/{mid}) =====
async function patchLive(updates) {
    const mid = currentMosque.id;
    let res = await fetch(dbUrl(`live/${mid}`, authQuery()), { method: 'PATCH', body: JSON.stringify(updates) });
    if (res.status === 401 || res.status === 403) {
        if (await refreshIdToken()) res = await fetch(dbUrl(`live/${mid}`, authQuery()), { method: 'PATCH', body: JSON.stringify(updates) });
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
}

const SERVER_TS = { '.sv': 'timestamp' };

// ===== بدء / إنهاء الخطبة =====
async function startSession() {
    LIVE.sid = Date.now().toString(36);
    LIVE.seq = 0;
    LIVE.lastWrittenSeq = {};
    LIVE.recentSegments = [];
    LIVE.quranRanges.clear();
    LIVE.hadithKeys.clear();
    LIVE.quoteOrder = [];
    LIVE.hidden.clear();
    LIVE.stats = { segments: 0, chars: 0, billedChars: 0, failures: 0 };
    document.getElementById('detections-list').innerHTML = '<div class="det-empty">لم يُكتشف شيء بعد</div>';
    const updates = {};
    for (const ch of allChannels()) {
        updates[`ch/${ch}`] = { status: 'live', sid: LIVE.sid, seq: 0, text: '', ts: SERVER_TS };
    }
    await patchLive(updates);
    renderSessionState();
}

async function endSession() {
    if (!LIVE.sid) return;
    if (isRecording) stopRecording();
    const updates = {};
    for (const ch of allChannels()) { updates[`ch/${ch}/status`] = 'ended'; updates[`ch/${ch}/ts`] = SERVER_TS; }
    try { await patchLive(updates); } catch (e) { setStatus('🔴 تعذّر إنهاء الخطبة: ' + e.message, 'danger'); }
    LIVE.sid = null;
    renderSessionState();
}

function renderSessionState() {
    const live = !!LIVE.sid;
    document.getElementById('session-state').textContent = live ? `🟢 الخطبة مباشرة الآن (جلسة ${LIVE.sid})` : '⚪ لا توجد خطبة جارية';
    document.getElementById('start-session-btn').style.display = live ? 'none' : 'block';
    document.getElementById('end-session-btn').style.display = live ? 'block' : 'none';
    const s = LIVE.stats;
    document.getElementById('usage-stats').textContent = live
        ? `مقاطع: ${s.segments} • حروف عربية: ${s.chars.toLocaleString('ar')} • حروف مُترجمة (محسوبة على Azure): ${s.billedChars.toLocaleString('ar')}${s.failures ? ' • أخطاء: ' + s.failures : ''}`
        : '';
}

function setStatus(text, kind) {
    const el = document.getElementById('fb-status');
    el.textContent = text;
    el.style.color = kind === 'danger' ? 'var(--color-danger)' : 'var(--color-success)';
}

// ===== الترجمة: Worker (موثوق ومحمي) أو احتياطي مجاني من جهاز الإمام فقط =====
async function translateBatch(texts, langs) {
    if (APP_CONFIG.translateWorkerUrl) {
        const res = await fetch(APP_CONFIG.translateWorkerUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authState.idToken, 'X-Mosque-Id': currentMosque.id },
            body: JSON.stringify({ texts, to: langs })
        });
        if (res.status === 401) { await refreshIdToken(); throw new Error('Worker 401 — جدّدنا الجلسة'); }
        if (!res.ok) throw new Error('Worker HTTP ' + res.status);
        const data = await res.json();
        LIVE.stats.billedChars += data.billedChars || 0;
        return data.translations;
    }
    // احتياطي: Google غير الرسمي — مقبول للتجربة لأنه من جهاز واحد بس، مش من كل موبايل
    const out = {};
    await Promise.all(langs.map(async l => {
        out[l] = [];
        for (const t of texts) {
            const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=${l}&dt=t&q=${encodeURIComponent(t)}`;
            const r = await fetch(url);
            if (!r.ok) throw new Error('Google HTTP ' + r.status);
            const d = await r.json();
            out[l].push(d[0].map(s => s[0] || '').join('').trim());
        }
    }));
    return out;
}

// ===== نشر مقطع =====
async function publishSegment(rawText) {
    const text = (rawText || '').trim().slice(0, APP_CONFIG.limits.maxSegmentChars);
    if (!text) return;
    if (!authState.idToken || !currentMosque) { showLoginGate('يجب تسجيل الدخول أولاً قبل نشر أي نص.'); return; }
    // مقطعين وصلوا في نفس اللحظة قبل بدء الجلسة → جلسة واحدة بس
    if (!LIVE.sid) { LIVE.starting = LIVE.starting || startSession().finally(() => { LIVE.starting = null; }); await LIVE.starting; }

    const seq = ++LIVE.seq;
    LIVE.stats.segments++; LIVE.stats.chars += text.length;

    // 1) العربي فورًا
    try {
        await patchLive({ 'ch/ar/text': text, 'ch/ar/seq': seq, 'ch/ar/ts': SERVER_TS });
        lastSendOkAt = Date.now(); sendFailStreak = 0;
        setStatus('✅ البث يصل الآن للمصلين', 'ok');
    } catch (e) {
        sendFailStreak++; LIVE.stats.failures++;
        if (currentMosque && !planIsValid(currentMosque.plan)) setStatus('⛔ البث متوقف: اشتراك المسجد منتهي أو موقوف — تواصل مع الإدارة', 'danger');
        else setStatus(`🔴 فشل إرسال البث! تحقق من الإنترنت (فشل ${sendFailStreak} مرة متتالية)`, 'danger');
        renderSessionState();
        return;
    }

    // 2) الترجمة و 3) الكشف بالتوازي — واحدة متأخرة متعطلش التانية
    const translations = {};
    await Promise.all([
        translateBatch([text], liveLangs()).then(tr => {
            const updates = {};
            for (const l of liveLangs()) {
                const t = tr[l] && tr[l][0];
                if (!t || (LIVE.lastWrittenSeq[l] || 0) > seq) continue;
                LIVE.lastWrittenSeq[l] = seq;
                translations[l] = t;
                updates[`ch/${l}/text`] = t.slice(0, APP_CONFIG.limits.maxSegmentChars);
                updates[`ch/${l}/seq`] = seq;
                updates[`ch/${l}/ts`] = SERVER_TS;
            }
            if (Object.keys(updates).length) return patchLive(updates);
        }).catch(e => { LIVE.stats.failures++; console.error('translate failed', e); setStatus('🟠 العربي وصل، لكن الترجمة فشلت لهذا المقطع: ' + e.message, 'danger'); }),
        runDetection(text).catch(e => console.error('detection failed', e))
    ]);
    renderSessionState();

    // 4) الأرشيف (مش حرج — لو فشل مش بنوقف حاجة)
    try {
        await fetch(dbUrl(`${DB_PATHS.session(currentMosque.id, LIVE.sid)}/${seq}`, authQuery()), {
            method: 'PUT', body: JSON.stringify({ ar: text, tr: translations, ts: SERVER_TS })
        });
    } catch (e) {}
}

// ===== كشف الآيات والأحاديث (على جهاز الإمام مرة واحدة) =====
async function loadDetectionData() {
    const el = document.getElementById('detect-status');
    el.textContent = '⏳ جارٍ تحميل قاعدة القرآن والحديث على جهاز المنبر (مرة واحدة، ~6 ميجا مضغوطة)...';
    try {
        const [q, h] = await Promise.all([fetch('./quran-data.json').then(r => r.json()), fetch('./hadith-data.json').then(r => r.json())]);
        prepareQuranData(q);
        prepareHadithData(h);
        LIVE.detectReady = true;
        el.textContent = '✅ كشف الآيات والأحاديث جاهز';
    } catch (e) {
        el.textContent = '⚠️ تعذّر تحميل قاعدة القرآن والحديث — البث والترجمة شغالين عادي بدون كشف';
    }
}

async function runDetection(newText) {
    if (!LIVE.detectReady) return;
    LIVE.recentSegments.push(newText);
    if (LIVE.recentSegments.length > 3) LIVE.recentSegments.shift();
    const found = detectInText(LIVE.recentSegments.join(' '));
    const toPublish = [];

    for (const r of found.ranges) {
        const ex = LIVE.quranRanges.get(r.surah);
        if (ex && r.ayahFrom >= ex.from - 3 && r.ayahFrom <= ex.to + 3) {
            const from = Math.min(ex.from, r.ayahFrom), to = Math.max(ex.to, r.ayahTo);
            if (from === ex.from && to === ex.to) continue;
            ex.from = from; ex.to = to;
            if (!LIVE.hidden.has(ex.qid)) toPublish.push(buildQuranQuote(r.surah, from, to, ex.qid));
        } else {
            const qid = `q${r.surah}_${r.ayahFrom}_${Date.now().toString(36)}`;
            LIVE.quranRanges.set(r.surah, { from: r.ayahFrom, to: r.ayahTo, qid });
            toPublish.push(buildQuranQuote(r.surah, r.ayahFrom, r.ayahTo, qid));
        }
    }
    for (const h of found.hadiths) {
        const key = h.bn + '#' + h.i;
        if (LIVE.hadithKeys.has(key)) continue;
        LIVE.hadithKeys.add(key);
        toPublish.push({ qid: `h${h.b}_${h.i}`, type: 'hadith', ar: h.a, src: `${h.bn} — حديث رقم ${h.i}`, verifiedEn: h.en || '' });
    }
    if (!toPublish.length) return;

    // ترجمة آلية للغات اللي ملهاش نسخة معتمدة — طلب واحد لكل الاقتباسات
    const machineLangs = liveLangs().filter(l => l !== 'en');
    let machine = {};
    try { machine = await translateBatch(toPublish.map(q => q.ar.slice(0, 2500)), machineLangs.concat(toPublish.some(q => !q.verifiedEn) ? ['en'] : [])); }
    catch (e) { console.error('quote translation failed', e); }

    const updates = {};
    toPublish.forEach((q, i) => {
        const order = Date.now() + i;
        for (const ch of allChannels()) {
            const item = { type: q.type, ar: q.ar.slice(0, 6000), src: q.src, o: order };
            if (ch !== 'ar') {
                if (ch === 'en' && q.verifiedEn) { item.tr = q.verifiedEn.slice(0, 8000); item.v = true; }
                else if (machine[ch] && machine[ch][i]) { item.tr = machine[ch][i].slice(0, 8000); item.v = false; }
            }
            updates[`ch/${ch}/q/${q.qid}`] = item;
        }
        if (!LIVE.quoteOrder.includes(q.qid)) LIVE.quoteOrder.push(q.qid);
        renderDetection(q);
    });
    // نحافظ على آخر N اقتباس بس في القناة الحية — حجم ثابت لأي مصلي يفتح متأخر
    while (LIVE.quoteOrder.length > APP_CONFIG.limits.maxQuotesShown) {
        const old = LIVE.quoteOrder.shift();
        for (const ch of allChannels()) updates[`ch/${ch}/q/${old}`] = null;
    }
    await patchLive(updates);
}

function buildQuranQuote(surah, from, to, qid) {
    const verses = [];
    for (let a = from; a <= to; a++) { const v = versesBySurahAyah.get(surah + ':' + a); if (v) verses.push(v); }
    const name = (quranSurahs[surah] && quranSurahs[surah].ar) || '';
    return {
        qid, type: 'quran',
        ar: verses.map(v => `${v.ar} (${v.a})`).join(' '),
        src: from === to ? `سورة ${name} : الآية ${from}` : `سورة ${name} : الآيات ${from}–${to}`,
        verifiedEn: verses.every(v => v.en) ? verses.map(v => `(${v.a}) ${v.en}`).join(' ') : ''
    };
}

// ===== قائمة الاكتشافات عند الإمام + زر الإخفاء (حماية من كشف خاطئ يظهر للناس) =====
function renderDetection(q) {
    const list = document.getElementById('detections-list');
    const empty = list.querySelector('.det-empty'); if (empty) empty.remove();
    let row = document.getElementById('det-' + q.qid);
    if (!row) {
        row = document.createElement('div');
        row.className = 'det-row'; row.id = 'det-' + q.qid;
        row.innerHTML = '<div class="det-src"></div><div class="det-ar"></div><button class="btn btn-secondary btn-sm">🙈 إخفاء من شاشات المصلين</button>';
        row.querySelector('button').onclick = () => hideQuote(q.qid);
        list.insertBefore(row, list.firstChild);
    }
    row.querySelector('.det-src').textContent = (q.type === 'quran' ? '📖 ' : '✨ ') + q.src;
    row.querySelector('.det-ar').textContent = q.ar.length > 180 ? q.ar.slice(0, 180) + '…' : q.ar;
}

async function hideQuote(qid) {
    LIVE.hidden.add(qid);
    LIVE.quoteOrder = LIVE.quoteOrder.filter(x => x !== qid);
    const updates = {};
    for (const ch of allChannels()) updates[`ch/${ch}/q/${qid}`] = null;
    try {
        await patchLive(updates);
        const row = document.getElementById('det-' + qid);
        if (row) { row.classList.add('det-hidden'); row.querySelector('button').disabled = true; row.querySelector('button').textContent = 'اتشالت'; }
    } catch (e) { alertStatus('تعذّر الإخفاء: ' + e.message); }
}
function alertStatus(msg) { setStatus('🔴 ' + msg, 'danger'); }

// ===== أزرار التحكم في شاشات المسجد (live/{mid}/screen) =====
async function setScreenMode(mode) {
    const cfg = (currentMosque && currentMosque.cfg) || {};
    const prayerMin = cfg.prayerMinutes || SCREEN_DEFAULTS.prayerMinutes;
    const adhkarMin = typeof cfg.adhkarMinutes === 'number' ? cfg.adhkarMinutes : SCREEN_DEFAULTS.adhkarMinutes;
    const body = { mode, ts: SERVER_TS };
    if (mode === 'prayer') body.until = Date.now() + prayerMin * 60000;
    if (mode === 'adhkar') body.until = Date.now() + adhkarMin * 60000;
    try {
        await patchLive({ screen: body });
        const msg = { prayer: `🕌 الشاشات الآن: الصلاة قائمة (${prayerMin} د) ثم الأذكار`, adhkar: '📿 الشاشات الآن: أذكار ما بعد الصلاة', auto: '↩️ الشاشات رجعت للوضع التلقائي' }[mode];
        setStatus(msg, 'ok');
    } catch (e) {
        setStatus('🔴 تعذّر تحديث الشاشات: ' + (String(e.message).includes('401') || String(e.message).includes('403') ? 'الاشتراك منتهي أو لا تملك صلاحية' : e.message), 'danger');
    }
}

// الجمعة: زرار واحد ينهي الخطبة ويحوّل الشاشات لـ "الصلاة قائمة" على طول
async function endKhutbahAndPray() {
    await endSession();
    await setScreenMode('prayer');
}

// بيتنادي من imam-auth.js بعد ما المسجد يتحدد
function onImamReady() {
    renderSessionState();
    if (!LIVE.detectReady) loadDetectionData();
}
