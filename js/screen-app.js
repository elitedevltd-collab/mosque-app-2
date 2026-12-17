/* ============================================================================
   شاشة المسجد (تليفزيون) — عرض فقط
   اتصالين بس: قناة العربي + قناة اللغة المختارة (أو قناة واحدة لو ar=0).
   مفيش أي ترجمة ولا كشف ولا تحميل بيانات كبيرة — مناسب لأجهزة Android TV الضعيفة.
   ============================================================================ */
(function () {
    const params = new URLSearchParams(location.search);
    const mid = getMosqueId();
    const langCfg = APP_CONFIG.languages.find(l => l.code === params.get('lang')) || APP_CONFIG.languages[0];
    const showAr = params.get('ar') !== '0';

    const $ = (id) => document.getElementById(id);
    if (!showAr) { $('scr-ar-wrap').hidden = true; document.querySelector('.scr-main').classList.add('single'); }
    $('scr-tr-label').textContent = langCfg.label;
    if (!langCfg.rtl) $('scr-tr').classList.add('ltr');
    if (langCfg.rtl) $('scr-quote-tr').classList.add('rtl');

    fetch(dbUrl(DB_PATHS.mosque(mid))).then(r => r.ok ? r.json() : null).then(m => { if (m && m.name) $('scr-mosque').textContent = '🕌 ' + m.name; }).catch(() => {});

    function setText(el, text, seqKey) {
        if (el.dataset.seq === String(seqKey)) return;
        el.dataset.seq = String(seqKey);
        el.classList.add('fade');
        setTimeout(() => { el.textContent = text; el.classList.remove('fade'); }, 200);
    }

    const arCh = showAr ? new LiveChannel(mid, 'ar', (s) => {
        if (s.text) setText($('scr-ar'), s.text, s.sid + ':' + s.seq);
        else if (s.status !== 'live') $('scr-ar').textContent = 'في انتظار بدء الخطبة...';
    }) : null;

    const trCh = new LiveChannel(mid, langCfg.code, (s) => {
        if (s.text) setText($('scr-tr'), s.text, s.sid + ':' + s.seq);
        else if (s.status !== 'live') $('scr-tr').textContent = 'Waiting for the sermon to begin...';
        const q = sortedQuotes(s)[0];
        const box = $('scr-quote');
        if (q && s.status === 'live') {
            box.hidden = false;
            $('scr-quote-src').textContent = (q.type === 'quran' ? '📖 ' : '✨ ') + q.src;
            $('scr-quote-ar').textContent = q.ar;
            $('scr-quote-tr').textContent = q.tr || '';
        } else box.hidden = true;
    });

    if (arCh) arCh.open();
    trCh.open();

    function tick() {
        const d = new Date();
        $('scr-clock').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        const h = trCh.health();
        const st = trCh.state.status;
        const [color, text] = !h.connected ? ['danger', 'جارٍ إعادة الاتصال...']
            : st === 'live' ? ['live', 'مباشر • LIVE']
            : st === 'ended' ? ['warn', 'انتهت الخطبة'] : ['warn', 'في الانتظار'];
        $('scr-dot').style.background = `var(--${color})`;
        $('scr-status-text').textContent = text;
        document.body.className = 'shift-' + (Math.floor(Date.now() / 60000) % 3);
    }
    tick(); setInterval(tick, 5000);

    // منع الشاشة من النوم في المتصفحات اللي تدعم Wake Lock
    async function wake() { try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch (e) {} }
    wake(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
})();
