/* ============================================================================
   بوابة المصلّي — الإعدادات العامة + الربط بفايربيز + التنقل + التشغيل الرئيسي
   منطق مطابق تمامًا للنسخة السابقة — فقط أُعيد تنظيمه في ملف مستقل، مع إضافة
   ربط بسيط لعناصر الواجهة الجديدة (ورقة الإعدادات، شريط التنقل السفلي)
   ============================================================================ */

/* الإعدادات في js/config.js — والاتصال الحي في js/live-client.js (اتصال واحد مستمر بدل الاستعلام كل 0.7 ثانية) */

// ===== مؤشر صحة البث الحي — نتابع فعليًا وقت آخر تحديث حقيقي، لا نعرض "متصل" ثابتًا =====
function updateLiveHealthIndicator() {
    const dot = document.getElementById('live-pulse');
    const label = document.getElementById('live-status-text');
    const fb = document.getElementById('fb-status');
    if (!dot || !label || !liveChannel) return;
    const h = liveChannel.health();
    const st = liveChannel.state || {};
    let color, text;
    if (!navigator.onLine) { color = 'danger'; text = '🔴 لا يوجد إنترنت على جهازك'; }
    else if (!h.connected) { color = 'danger'; text = '🔴 جارٍ إعادة الاتصال بالبث...'; }
    else if (st.status === 'ended') { color = 'warning'; text = '⏹️ انتهت الخطبة • The sermon has ended'; }
    else if (st.status !== 'live') { color = 'warning'; text = '🟡 في انتظار بدء الخطبة...'; }
    else if (h.sinceData !== null && h.sinceData > 90000) { color = 'warning'; text = '🟡 لا يوجد كلام جديد منذ أكثر من دقيقة'; }
    else { color = 'live'; text = 'البث المباشر متصل فوريًا'; }
    dot.style.background = `var(--color-${color})`;
    label.textContent = text;
    label.style.color = `var(--color-${color})`;
    if (fb) fb.textContent = '';
}
function setLiveLabel() { updateLiveHealthIndicator(); }

// ===== التنقّل بين الشاشات =====
function navigateTo(targetPage) {
    ['home', 'knowledge', 'tools', 'calendar'].forEach(p => {
        document.getElementById('tab-' + p).classList.remove('active');
        const navEl = document.getElementById('nav-' + p);
        navEl.classList.remove('active');
        navEl.removeAttribute('aria-current');
    });

    const mainTitle = document.getElementById('app-main-title');
    const subTitle = document.getElementById('app-sub-title');
    document.getElementById('tab-' + targetPage).classList.add('active');
    const activeNav = document.getElementById('nav-' + targetPage);
    activeNav.classList.add('active');
    activeNav.setAttribute('aria-current', 'page');

    const titles = {
        home: ["🕌 بوابة المسجد الرقمية", "مرحباً بك في بيت الله • Welcome to the Mosque"],
        knowledge: ["📖 الموسوعة الإسلامية الرقمية", "بحث أسرع وأكثر استقراراً في القرآن الكريم والسنة النبوية"],
        tools: ["🧭 أدوات", "القبلة، الأذكار، العمرة، والصيام"],
        calendar: ["📅 التقويم", "الأحداث الإسلامية المهمة"]
    };
    mainTitle.innerText = titles[targetPage][0];
    subTitle.innerText = titles[targetPage][1];

    if (targetPage === 'knowledge') ensureQuranLoaded();
    if (targetPage === 'tools' && !qiblaComputed) computeQibla();
    if (targetPage === 'calendar' && !calendarLoaded) loadIslamicEvents();
}

function toggleTool(name) {
    const panel = document.getElementById('tool-' + name);
    const isOpen = panel.style.display !== 'none';
    document.querySelectorAll('.tool-panel').forEach(p => p.style.display = 'none');
    panel.style.display = isOpen ? 'none' : 'block';
    if (!isOpen && name === 'fasting') computeFastingDays();
    if (isOpen && name === 'qibla' && typeof stopLiveCompass === 'function') stopLiveCompass();
}

function changeLanguage() {
    const select = document.getElementById('lang-select');
    const isRtl = select.options[select.selectedIndex].getAttribute('data-rtl') === 'true';
    document.getElementById('translation-output').className = isRtl ? "translation-display rtl" : "translation-display ltr";
    try { localStorage.setItem('mosque-lang', select.value); } catch (e) {}
    if (liveChannel) liveChannel.switchLang(select.value);
}

// قائمة اللغات من config.js — لغة واحدة تتضاف هناك تظهر في كل مكان
function initLanguageSelect() {
    const select = document.getElementById('lang-select');
    select.innerHTML = '';
    for (const l of APP_CONFIG.languages) {
        const o = document.createElement('option');
        o.value = l.code; o.textContent = l.label; o.setAttribute('data-rtl', String(l.rtl));
        select.appendChild(o);
    }
    let saved = null;
    try { saved = localStorage.getItem('mosque-lang'); } catch (e) {}
    if (saved && APP_CONFIG.languages.some(l => l.code === saved)) select.value = saved;
    const isRtl = select.options[select.selectedIndex].getAttribute('data-rtl') === 'true';
    document.getElementById('translation-output').className = isRtl ? "translation-display rtl" : "translation-display ltr";
}

function speak() {
    try {
        const text = document.getElementById('translation-output').innerText;
        const lang = document.getElementById('lang-select').value;
        window.speechSynthesis.cancel();
        if ('speechSynthesis' in window && text) {
            const speech = new SpeechSynthesisUtterance(text);
            speech.lang = lang;
            window.speechSynthesis.speak(speech);
        }
    } catch (e) { console.error(e); }
}

// ===== ورقة الإعدادات (جديدة) — وضع الثيم + حجم الخط + تقليل الحركة، تُبنى فوق ما هو موجود بدون كسره =====
function openSettingsSheet() {
    const overlay = document.getElementById('settings-overlay');
    if (overlay) overlay.style.display = 'flex';
}
function closeSettingsSheet() {
    const overlay = document.getElementById('settings-overlay');
    if (overlay) overlay.style.display = 'none';
}

// إضافة مستمعي أحداث الإدخال والتنقّل بلوحة المفاتيح
document.addEventListener('DOMContentLoaded', function() {
    const qInput = document.getElementById('quran-search-input');
    const hInput = document.getElementById('hadith-search-input');
    if (qInput) qInput.addEventListener('keypress', function(e) { if(e.key === 'Enter') searchQuranLibrary(); });
    if (hInput) hInput.addEventListener('keypress', function(e) { if(e.key === 'Enter') searchHadithLibrary(); });

    const overlay = document.getElementById('settings-overlay');
    if (overlay) {
        overlay.addEventListener('click', function(e) { if (e.target === overlay) closeSettingsSheet(); });
    }
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') closeSettingsSheet();
    });

    // مسجّل الـ Service Worker (PWA) — مسار نسبي حتى يعمل على GitHub Pages تحت أي مسار فرعي
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(function(e) { console.log('SW registration skipped:', e); });
    }
});

window.onload = function() {
    loadDisplayPreferences();
    initLanguageSelect();
    startLive();
    loadDailyContent();      // آية وحديث اليوم من daily.json (~80 كيلو) بدل تحميل 25 ميجا
    initCitySelect();
    loadPrayerTimes();
    updateClock();
    setInterval(updateClock, 30000);       // تحديث الساعة كل نصف دقيقة
    setInterval(updateNextPrayer, 1000);    // عد تنازلي حي كل ثانية
    setInterval(loadPrayerTimes, 3600000);  // إعادة جلب المواقيت كل ساعة
    setInterval(updateLiveHealthIndicator, 3000); // شارة الاتصال الحقيقية
    window.addEventListener('online', updateLiveHealthIndicator);
    window.addEventListener('offline', updateLiveHealthIndicator);
};
