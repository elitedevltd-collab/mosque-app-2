/* ============================================================================
   شاشة المسجد — التشغيل
   ----------------------------------------------------------------------------
   الاستهلاك (مهم للتكلفة):
     • المواقيت والوضع والأحاديث والأذكار: كلها محسوبة على الجهاز — صفر قراءات.
     • إعدادات المسجد: قراءة واحدة كل 30 دقيقة (~48 قراءة صغيرة/يوم).
     • اتصالين مستمرين بس: زرار الإمام (live/{mid}/screen) + قناة الترجمة (بتقول إمتى الخطبة بدأت).
       قناة العربي بتتفتح وقت الخطبة بس.
   ============================================================================ */
(function () {
    const params = new URLSearchParams(location.search);
    const mid = getMosqueId();
    const langCfg = APP_CONFIG.languages.find(l => l.code === params.get('lang')) || APP_CONFIG.languages[0];
    const showAr = params.get('ar') !== '0';
    const $ = (id) => document.getElementById(id);

    const NAMES = { fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
    const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];

    let cfg = {};                    // mosques/{mid}
    let override = null;             // live/{mid}/screen
    let trState = {}, arState = {};
    let coords = { lat: 21.5433, lng: 39.1728 };
    let times = null, timesKey = '';
    let mode = '';
    let hadiths = [], adhkar = [];
    let arCh = null;

    // ===== الوقت بتوقيت المسجد =====
    const tzParts = (d, opts) => new Intl.DateTimeFormat('en-US', { timeZone: APP_CONFIG.timeZone, ...opts }).formatToParts(d)
        .reduce((o, p) => (o[p.type] = p.value, o), {});
    function mosqueDayKey(d) { const p = tzParts(d, { year: 'numeric', month: '2-digit', day: '2-digit' }); return `${p.year}-${p.month}-${p.day}`; }
    function isFridayAt(d) { return tzParts(d, { weekday: 'short' }).weekday === 'Fri'; }
    function hijriLabel(d) {
        const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: APP_CONFIG.timeZone, day: 'numeric', month: 'numeric', year: 'numeric' })
            .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
        return `${p.day} ${HIJRI_MONTHS[Number(p.month) - 1]} ${p.year} هـ`;
    }
    function gregLabel(d) {
        return d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { timeZone: APP_CONFIG.timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }
    function mmss(ms) {
        const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
        const p = n => String(n).padStart(2, '0');
        return h ? `${p(h)}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
    }

    // ===== المواقيت =====
    function hijriMonthOf(d) {
        return Number(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: APP_CONFIG.timeZone, month: 'numeric' }).format(d));
    }
    function computeTimes(now) {
        const params = prayerParamsFor(cfg, hijriMonthOf(now));
        const t = new adhan.PrayerTimes(new adhan.Coordinates(coords.lat, coords.lng), now, params);
        return { fajr: t.fajr, sunrise: t.sunrise, dhuhr: t.dhuhr, asr: t.asr, maghrib: t.maghrib, isha: t.isha };
    }
    function ensureTimes(now) {
        const key = mosqueDayKey(now) + '|' + coords.lat + ',' + coords.lng + '|' + (cfg.method || '') + '|' + APP_CONFIG.timeZone;
        if (key !== timesKey) { times = computeTimes(now); timesKey = key; renderPrayers(); }
    }
    function renderPrayers() {
        const iq = cfg.iqama || {};
        const fri = isFridayAt(new Date());
        $('prayers').innerHTML = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map(k => {
            const name = (k === 'dhuhr' && fri) ? 'الجمعة' : NAMES[k];
            const iqTxt = (iq.enabled && typeof iq[k] === 'number' && !(k === 'dhuhr' && fri)) ? `الإقامة بعد ${iq[k]} د` : '';
            return `<div class="p ${k === 'sunrise' ? 'sunrise' : ''}" data-k="${k}"><div class="n">${name}</div><div class="t num">${fmtMosqueTime(times[k])}</div><div class="i">${iqTxt}</div></div>`;
        }).join('');
    }
    function nextPrayer(now) {
        for (const k of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) if (times[k] > now) return { k, at: times[k] };
        const tomorrow = new Date(now.getTime() + 86400000);
        return { k: 'fajr', at: computeTimes(tomorrow).fajr };
    }

    // ===== المحتوى (من غير نت بعد أول تحميل) =====
    fetch('./daily.json').then(r => r.json()).then(d => { hadiths = d.h.filter(h => h.a.length <= 200); showHadith(); }).catch(() => {});
    fetch('./adhkar.json').then(r => r.json()).then(d => { adhkar = d.adhkar; }).catch(() => {});

    let hadithIdx = Math.floor(Math.random() * 1000);
    function showHadith() {
        if (!hadiths.length) return;
        const h = hadiths[hadithIdx++ % hadiths.length];
        const box = $('hadith');
        box.classList.add('fade');
        setTimeout(() => {
            $('hadith-text').textContent = h.a;
            $('hadith-src').textContent = 'رواه ' + h.bn.replace('صحيح ', '');
            box.classList.remove('fade');
        }, 600);
    }
    setInterval(() => { if (mode === 'normal') showHadith(); }, 75000);

    let adIdx = 0, adList = [], adTimer = null;
    function startAdhkar(prayerKey) {
        adList = adhkar.filter(a => !a.only || (prayerKey && a.only.includes(prayerKey)));
        if (!adList.length) return;
        adIdx = 0;
        $('ad-dots').innerHTML = adList.map(() => '<span></span>').join('');
        showDhikr();
        clearInterval(adTimer);
        adTimer = setInterval(showDhikr, 25000);
    }
    function showDhikr() {
        const a = adList[adIdx % adList.length];
        const el = $('ad-text');
        el.classList.add('fade');
        setTimeout(() => {
            el.textContent = a.t;
            el.classList.toggle('long', a.t.length > 260);
            $('ad-src').textContent = a.src || '';
            [...$('ad-dots').children].forEach((s, i) => s.classList.toggle('on', i === adIdx % adList.length));
            adIdx++;
            el.classList.remove('fade');
        }, 600);
    }

    // ===== الخطبة =====
    function setText(el, text, key) {
        if (el.dataset.key === key) return;
        el.dataset.key = key;
        el.classList.add('fade');
        setTimeout(() => { el.textContent = text; el.classList.remove('fade'); }, 200);
    }
    $('kh-tr-label').textContent = langCfg.label;
    if (!langCfg.rtl) $('kh-tr').classList.add('ltr');
    if (langCfg.rtl) $('kh-quote-tr').classList.add('rtl');
    if (!showAr) { $('kh-ar-wrap').hidden = true; $('mode-khutbah').classList.add('single'); }

    function renderKhutbah() {
        if (trState.text) setText($('kh-tr'), trState.text, trState.sid + ':' + trState.seq);
        if (showAr && arState.text) setText($('kh-ar'), arState.text, arState.sid + ':' + arState.seq);
        const q = sortedQuotes(trState)[0];
        $('kh-quote').hidden = !q;
        if (q) {
            $('kh-quote-src').textContent = (q.type === 'quran' ? '📖 ' : '✨ ') + q.src;
            $('kh-quote-ar').textContent = q.ar;
            $('kh-quote-tr').textContent = q.tr || '';
        }
    }

    // ===== الاتصالات =====
    const trCh = new LiveChannel(mid, langCfg.code, (s) => {
        trState = s;
        // قناة العربي بتتفتح وقت الخطبة بس (توفير اتصال طول الأسبوع)
        if (showAr && s.status === 'live' && !arCh) { arCh = new LiveChannel(mid, 'ar', (a) => { arState = a; renderKhutbah(); }); arCh.open(); }
        if (s.status !== 'live' && arCh) { arCh.close(); arCh = null; arState = {}; }
        renderKhutbah(); tick();
    });
    const ovCh = LiveChannel.forPath(`live/${mid}/screen`, (s) => { override = s && s.mode ? s : null; tick(); });
    trCh.open(); ovCh.open();

    async function loadConfig() {
        try {
            const m = await readOnce(DB_PATHS.mosque(mid));
            if (m) {
                cfg = m;
                applyMosqueTimezone(m);
                $('mosque-name').textContent = '🕌 ' + (m.name || mid);
                if (typeof m.lat === 'number' && typeof m.lng === 'number') coords = { lat: m.lat, lng: m.lng };
                timesKey = ''; tick();
            }
        } catch (e) { /* نكمّل بآخر إعدادات/الافتراضي — المواقيت شغالة برضه */ }
    }
    loadConfig();
    setInterval(loadConfig, 30 * 60 * 1000);

    // ===== الحلقة الرئيسية (كل ثانية — حسابات خفيفة جدًا) =====
    function tick() {
        const now = new Date();
        ensureTimes(now);
        $('clock').textContent = fmtMosqueTime(now);
        $('dates').textContent = `${gregLabel(now)} • ${hijriLabel(now)}`;

        const r = computeScreenMode(now, times, cfg, override, trState.status || '', isFridayAt(now));
        if (r.mode !== mode) {
            if (r.mode === 'adhkar') startAdhkar(r.prayer || null); else { clearInterval(adTimer); adTimer = null; }
            mode = r.mode;
        }
        if (mode === 'iqama') {
            $('iq-title').textContent = `إقامة صلاة ${NAMES[r.prayer] || ''} بعد`;
            $('iq-count').textContent = mmss(r.until - now);
        }
        if (mode === 'normal') {
            const n = nextPrayer(now);
            const fri = isFridayAt(n.at);
            $('next-name').textContent = (n.k === 'dhuhr' && fri) ? 'الجمعة' : NAMES[n.k];
            $('next-count').textContent = mmss(n.at - now);
            document.querySelectorAll('.p').forEach(p => p.classList.toggle('is-next', p.dataset.k === n.k));
        }
        const shift = Math.floor(now.getTime() / 60000) % 3;
        document.body.className = `mode-${mode} shift-${shift}`;

        const h = trCh.health();
        const [color, text] = !h.connected ? ['danger', 'غير متصل — المواقيت تعمل بدون إنترنت']
            : mode === 'khutbah' ? ['live', 'بث الخطبة مباشر'] : ['live', 'متصل'];
        $('dot').style.background = `var(--${color})`;
        $('status-text').textContent = text;
    }
    tick();
    setInterval(tick, 1000);

    // الشاشة متنامش
    async function wake() { try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch (e) {} }
    wake(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
})();
