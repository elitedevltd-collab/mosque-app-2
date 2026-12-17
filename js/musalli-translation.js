/* ============================================================================
   بوابة المصلّي — عرض البث الحي (v3)
   ----------------------------------------------------------------------------
   الموبايل مبقاش بيترجم ولا بيكشف آيات — بيعرض بس اللي جهاز الإمام نشره على قناة لغته.
   النتيجة: نفس الترجمة عند كل الناس، صفر استهلاك لحصة الترجمة من الموبايلات، وتشغيل أسرع.
   ============================================================================ */

let liveChannel = null;
let lastRenderedSeq = -1;
let lastSid = null;

function currentLang() { return document.getElementById('lang-select').value; }

function startLive() {
    liveChannel = new LiveChannel(getMosqueId(), currentLang(), renderLiveState);
    liveChannel.open();
}

function renderLiveState(state, info) {
    const out = document.getElementById('translation-output');
    if (info && info.reset) { lastRenderedSeq = -1; out.innerText = '…'; renderQuotes({}); return; }

    // خطبة جديدة → نمسح اللي قبلها
    if (state.sid && state.sid !== lastSid) { lastSid = state.sid; lastRenderedSeq = -1; }

    if (state.status === 'ended') {
        out.innerText = state.text ? state.text : '—';
        setLiveLabel('ended');
    } else if (!state.text) {
        out.innerText = state.status === 'live' ? 'The sermon has started… / بدأت الخطبة…' : 'Waiting for the speech to begin...';
    } else if (state.seq !== lastRenderedSeq) {
        lastRenderedSeq = state.seq;
        out.innerText = state.text;
        out.classList.remove('flash'); void out.offsetWidth; out.classList.add('flash');
    }
    renderQuotes(state);
}

function renderQuotes(state) {
    const log = document.getElementById('quran-hadith-log');
    const quotes = sortedQuotes(state);
    log.innerHTML = '';
    if (!quotes.length) {
        log.innerHTML = '<div class="qh-empty" id="qh-empty">لم تُذكر آية قرآنية أو حديث نبوي حتى الآن...</div>';
        return;
    }
    for (const q of quotes) {
        const item = document.createElement('div');
        item.className = 'qh-item ' + (q.type === 'quran' ? 'quran' : 'hadith');
        item.innerHTML = '<div class="qh-badge"></div><div class="qh-arabic"></div><div class="qh-translation"></div><div class="qh-note"></div>';
        // كل النصوص بتتكتب textContent — مفيش أي HTML جاي من الشبكة بيتنفّذ
        item.querySelector('.qh-badge').textContent = (q.type === 'quran' ? '📖 آية قرآنية — ' : '✨ حديث نبوي — ') + (q.src || '');
        item.querySelector('.qh-arabic').textContent = q.type === 'quran' ? `﴾ ${q.ar} ﴿` : `« ${q.ar} »`;
        const trEl = item.querySelector('.qh-translation');
        if (q.tr) trEl.textContent = q.tr; else trEl.remove();
        item.querySelector('.qh-note').textContent = !q.tr ? ''
            : q.v ? 'ترجمة معتمدة • Verified translation'
            : 'ترجمة آلية تقريبية — يُرجى الرجوع للمصدر • Machine translation';
        log.appendChild(item);
    }
}
