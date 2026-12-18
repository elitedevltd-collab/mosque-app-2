/* ============================================================================
   بوابة المصلّي — مواقيت الصلاة + الساعة + التقويم الهجري + الصيام (v3: بدون إنترنت)
   ----------------------------------------------------------------------------
   قبل: كل حاجة هنا كانت بتطلب api.aladhan.com — لو الخدمة وقعت أو النت ضعيف في المسجد
   المواقيت والتقويم بيختفوا (وده أخطر على شاشة المسجد).
   دلوقتي:
     • المواقيت: مكتبة adhan (MIT، 15 كيلو، js/vendor) بطريقة أم القرى + مذهب الجمهور في العصر.
       في رمضان العشاء = المغرب + 120 دقيقة (قاعدة أم القرى).
     • الهجري: تقويم أم القرى المدمج في المتصفح (Intl islamic-umalqura).
   ============================================================================ */

const PRAYER_ORDER = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const PRAYER_LABELS_AR = { Fajr: 'الفجر', Sunrise: 'الشروق', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' };
let todaysTimings = null;   // نصوص "HH:MM" للعرض
let todaysKey = '';
let todaysDates = null;     // نفس المواقيت كـ Date حقيقية — للعد التنازلي (مستقل عن منطقة الجهاز)

// ===== التقويم الهجري (أم القرى) — بدون إنترنت =====
const HIJRI_MONTHS_AR = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const _hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
function toHijri(date) {
    const parts = _hijriFmt.formatToParts(date);
    const get = t => parseInt((parts.find(p => p.type === t) || {}).value, 10);
    return { day: get('day'), month: get('month'), year: get('year') };
}
// أول تاريخ ميلادي (من النهارده لقدّام) يوافق يوم/شهر هجري معيّن — بحث يومي محدود بسنتين
function hijriToGregorianFrom(hDay, hMonth, fromDate, maxDays = 760) {
    const d = new Date(fromDate); d.setHours(12, 0, 0, 0);
    for (let i = 0; i < maxDays; i++) {
        const h = toHijri(d);
        if (h.day === hDay && h.month === hMonth) return { date: new Date(d), hYear: h.year };
        d.setDate(d.getDate() + 1);
    }
    return null;
}
function formatGregorianFull(d) {
    return d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function currentCityCoords() {
    const c = SAUDI_CITIES.find(x => x.en === PRAYER_CONFIG.city) || SAUDI_CITIES[0];
    return { lat: c.lat, lng: c.lng };
}

// حساب مواقيت يوم معيّن — مُصدَّرة عشان شاشة المسجد تستخدمها كمان
function computeTimings(date, lat, lng) {
    const params = adhan.CalculationMethod.UmmAlQura();
    params.madhab = adhan.Madhab.Shafi;
    if (toHijri(date).month === 9) params.ishaInterval = 120; // رمضان
    const pt = new adhan.PrayerTimes(new adhan.Coordinates(lat, lng), date, params);
    const dates = { Fajr: pt.fajr, Sunrise: pt.sunrise, Dhuhr: pt.dhuhr, Asr: pt.asr, Maghrib: pt.maghrib, Isha: pt.isha };
    const text = {};
    for (const k in dates) text[k] = fmtMosqueTime(dates[k]);
    return { text, dates };
}

async function loadPrayerTimes() {
    const statusEl = document.getElementById('prayer-status');
    try {
        const { lat, lng } = currentCityCoords();
        const today = new Date();
        const t = computeTimings(today, lat, lng);
        todaysTimings = t.text; todaysDates = t.dates; todaysKey = today.toDateString();
        PRAYER_ORDER.forEach(key => {
            const row = document.querySelector(`.prayer-row[data-prayer="${key}"] .p-time`);
            if (row) row.textContent = todaysTimings[key] || '--:--';
        });
        const h = toHijri(today);
        const hijriEl = document.getElementById('mf-date');
        if (hijriEl) hijriEl.textContent = `${formatGregorianFull(today)} • ${h.day} ${HIJRI_MONTHS_AR[h.month - 1]} ${h.year} هـ`;
        if (statusEl) statusEl.textContent = '';
        updateNextPrayer();
    } catch (e) {
        console.error(e);
        if (statusEl) statusEl.textContent = '⚠️ تعذّر حساب مواقيت الصلاة';
    }
}

function updateNextPrayer() {
    if (!todaysDates) return;
    const order = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']; // الشروق ليست وقت صلاة
    const now = new Date();
    let next = null;
    for (const key of order) {
        if (todaysDates[key] > now) { next = { key, date: todaysDates[key] }; break; }
    }
    if (!next) {
        // بعد العشاء: القادمة فجر الغد
        const { lat, lng } = currentCityCoords();
        const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
        next = { key: 'Fajr', date: computeTimings(tomorrow, lat, lng).dates.Fajr };
    }
    // يوم جديد (الصفحة مفتوحة من امبارح، زي شاشة المسجد)؟ نعيد الحساب
    if (now.toDateString() !== todaysKey) { loadPrayerTimes(); return; }

    document.querySelectorAll('.prayer-row').forEach(r => r.classList.toggle('is-next', r.dataset.prayer === next.key));
    const nameEl = document.getElementById('next-prayer-name');
    const cdEl = document.getElementById('next-prayer-countdown');
    if (nameEl) nameEl.textContent = PRAYER_LABELS_AR[next.key];

    const totalSec = Math.max(0, Math.floor((next.date - now) / 1000));
    const hh = Math.floor(totalSec / 3600);
    const mm = Math.floor((totalSec % 3600) / 60);
    const ss = totalSec % 60;
    const pad = n => String(n).padStart(2, '0');
    if (cdEl) cdEl.textContent = hh > 0 ? `${pad(hh)}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;
}

function updateClock() {
    const el = document.getElementById('mf-clock');
    if (el) el.textContent = fmtMosqueTime(new Date());
}

// حديث اليوم بقى بيتعرض من loadDailyContent() في musalli-quran-hadith.js
function showHadithOfDay() {}

// أيام الصيام المستحبة: الإثنين والخميس القادمين + الأيام البيض (13-14-15 من الشهر الهجري الحالي)
function nextWeekday(targetDow) { // 0=الأحد ... 1=الإثنين ... 4=الخميس
    const d = new Date();
    const diff = (targetDow - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    return d;
}
function formatGregorian(d) {
    return d.toLocaleDateString('ar-SA-u-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long' });
}

async function computeFastingDays() {
    const box = document.getElementById('fasting-content');
    try {
        const monday = nextWeekday(1);
        const thursday = nextWeekday(4);
        const now = new Date();
        const h = toHijri(now);
        // الأيام البيض: لو إحنا فيها دلوقتي نعرضها، وإلا أول 13 هجري جاي
        const start = new Date(now); start.setHours(12, 0, 0, 0);
        if (h.day >= 13 && h.day <= 15) start.setDate(start.getDate() - (h.day - 13));
        let first = null;
        for (let i = 0, d = new Date(start); i < 40; i++, d.setDate(d.getDate() + 1)) {
            if (toHijri(d).day === 13) { first = new Date(d); break; }
        }
        let whiteLabel = '—', monthName = HIJRI_MONTHS_AR[h.month - 1];
        if (first) {
            const days = [0, 1, 2].map(i => { const d = new Date(first); d.setDate(d.getDate() + i); return d; });
            whiteLabel = days.map(d => d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' })).join(' • ');
            monthName = HIJRI_MONTHS_AR[toHijri(first).month - 1];
        }
        box.innerHTML = `
            <div class="fasting-row"><span class="fname">الإثنين القادم</span><span class="fdate">${formatGregorian(monday)}</span></div>
            <div class="fasting-row"><span class="fname">الخميس القادم</span><span class="fdate">${formatGregorian(thursday)}</span></div>
            <div class="fasting-row"><span class="fname">الأيام البيض (13-15 ${monthName})</span><span class="fdate">${whiteLabel}</span></div>
        `;
    } catch (e) {
        box.innerHTML = 'الإثنين والخميس القادمين: ' + formatGregorian(nextWeekday(1)) + '، ' + formatGregorian(nextWeekday(4));
    }
}

// التقويم: الأحداث الإسلامية القادمة (رأس السنة، عاشوراء، رمضان، العشر الأواخر، عيد الفطر)
let calendarLoaded = false;
async function loadIslamicEvents() {
    calendarLoaded = true;
    const box = document.getElementById('events-content');
    const EVENTS = [
        { name: 'رأس السنة الهجرية', day: 1, month: 1 },
        { name: 'يوم عاشوراء', day: 10, month: 1 },
        { name: 'بداية رمضان', day: 1, month: 9 },
        { name: 'العشر الأواخر من رمضان', day: 21, month: 9 },
        { name: 'عيد الفطر', day: 1, month: 10 },
        { name: 'يوم عرفة', day: 9, month: 12 },
        { name: 'عيد الأضحى', day: 10, month: 12 }
    ];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const results = EVENTS.map(ev => {
        const f = hijriToGregorianFrom(ev.day, ev.month, today);
        if (!f) return null;
        const g = new Date(f.date); g.setHours(0, 0, 0, 0);
        return { ...ev, daysLeft: Math.round((g - today) / 86400000),
            gLabel: formatGregorianFull(g), hLabel: `${ev.day} ${HIJRI_MONTHS_AR[ev.month - 1]} ${f.hYear} هـ` };
    }).filter(Boolean).sort((a, b) => a.daysLeft - b.daysLeft);

    box.innerHTML = results.map(r => `
        <div class="event-card">
            <div class="event-badge"><span class="num">${r.daysLeft}</span><span class="lbl">يوم</span></div>
            <div class="event-info">
                <div class="ename">${r.name}</div>
                <div class="edate">${r.hLabel} • ${r.gLabel}</div>
            </div>
        </div>
    `).join('') + '<div class="qh-note" style="margin-top:8px">حسب تقويم أم القرى — قد يختلف يوم أو يومين عن رؤية الهلال الرسمية.</div>';
}
