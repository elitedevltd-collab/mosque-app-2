/* ============================================================================
   بوابة المسجد — الإعدادات المشتركة (ملف واحد بدل تكرار القيم في كل صفحة)
   ----------------------------------------------------------------------------
   أي صفحة (الإمام / المصلّي / شاشة التليفزيون) بتقرا من هنا.
   تطبيق Flutter (موبايل + Android TV) هيستخدم نفس القيم دي في firebase_options.dart.
   ============================================================================ */

const APP_CONFIG = {
    // ⚙️ Firebase — من Firebase Console → Project settings → General → Your apps (Web app)
    // apiKey هنا مش سر: Firebase مصمم إنه يبقى ظاهر في كود المتصفح. الحماية الحقيقية في database.rules.json
    firebase: {
        databaseURL: "https://mosqa-app-default-rtdb.asia-southeast1.firebasedatabase.app",
        apiKey: "AIzaSyDNqsKPmKY-kgveDNH5q6CxRndWS_QZGMw",
        projectId: "mosqa-app"
    },

    // ⚙️ رابط خدمة الترجمة (Cloudflare Worker) — بيستخدمه جهاز الإمام بس، مش موبايلات المصلين.
    // سيبه فاضي "" وجهاز الإمام هيترجم بالخدمات المجانية (مناسب للتجربة فقط، مش للتشغيل الفعلي).
    translateWorkerUrl: "",

    // توقيت المساجد — كل المواقيت والساعات بتتعرض بيه مهما كانت ساعة الجهاز مظبوطة على إيه
    timeZone: "Asia/Riyadh",

    // المسجد الافتراضي لو الرابط مفيهوش ?m=  — كل مسجد له معرّف قصير ثابت (حروف إنجليزي صغيرة وأرقام و -)
    defaultMosqueId: "main",

    // اللغات المدعومة — "ar" قناة النص العربي الأصلي (للشاشات اللي بتعرض العربي جنب الترجمة)
    languages: [
        { code: "en", label: "English (الإنجليزية)", rtl: false },
        { code: "ur", label: "اردو (الأوردو)", rtl: true },
        { code: "bn", label: "বাংলা (البنغالية)", rtl: false },
        { code: "id", label: "Bahasa Indonesia (الإندونيسية)", rtl: false },
        { code: "tr", label: "Türkçe (التركية)", rtl: false }
    ],

    // حدود حماية — لازم تطابق database.rules.json
    limits: {
        maxSegmentChars: 3000,   // أقصى طول لمقطع واحد من الخطبة
        maxQuotesShown: 10       // أقصى عدد آيات/أحاديث محفوظة في القناة الحية (الأقدم بيتمسح)
    }
};

// معرّف المسجد من الرابط (?m=xxx) أو الافتراضي — مع تنظيف أي حروف غير مسموحة
function getMosqueId() {
    try {
        const m = new URLSearchParams(location.search).get('m');
        if (m && /^[a-z0-9-]{2,40}$/.test(m)) return m;
    } catch (e) {}
    return APP_CONFIG.defaultMosqueId;
}

// مسارات قاعدة البيانات — المصدر الوحيد لشكل البيانات (موثّق في docs/ARCHITECTURE.md)
const DB_PATHS = {
    mosque: (mid) => `mosques/${mid}`,
    channel: (mid, lang) => `live/${mid}/ch/${lang}`,       // ما يقراه المصلّي: لغة واحدة بس
    channels: (mid) => `live/${mid}/ch`,
    session: (mid, sid) => `sessions/${mid}/${sid}`,         // أرشيف الخطبة (للإمام/الإدارة فقط)
    userMosques: (uid) => `userMosques/${uid}`
};

// طرق حساب المواقيت المدعومة (مكتبة adhan) — لكل مسجد في mosques/{mid}/method
const PRAYER_METHODS = {
    ummalqura: { label: 'أم القرى (السعودية)', fn: 'UmmAlQura' },
    egyptian: { label: 'الهيئة المصرية العامة للمساحة (مصر)', fn: 'Egyptian' },
    mwl: { label: 'رابطة العالم الإسلامي', fn: 'MuslimWorldLeague' },
    kuwait: { label: 'الكويت', fn: 'Kuwait' },
    qatar: { label: 'قطر', fn: 'Qatar' },
    dubai: { label: 'دبي', fn: 'Dubai' }
};
// المناطق الزمنية المسموحة (كل مسجد بتوقيته — مهم لو المسجد برة السعودية)
const MOSQUE_TIMEZONES = { 'Asia/Riyadh': 'السعودية', 'Africa/Cairo': 'مصر', 'Asia/Dubai': 'الإمارات', 'Asia/Kuwait': 'الكويت',
    'Asia/Qatar': 'قطر', 'Asia/Bahrain': 'البحرين', 'Asia/Muscat': 'عُمان', 'Asia/Amman': 'الأردن' };

// يطبّق توقيت المسجد على كل الحسابات في الصفحة (بيتنادي بعد قراءة mosques/{mid})
function applyMosqueTimezone(cfg) {
    if (cfg && MOSQUE_TIMEZONES[cfg.tz]) APP_CONFIG.timeZone = cfg.tz;
}
// معاملات حساب المواقيت لمسجد معيّن (طريقة الحساب + العصر على الجمهور + عشاء رمضان لأم القرى)
function prayerParamsFor(cfg, hijriMonth) {
    const m = PRAYER_METHODS[(cfg && cfg.method) || ''] || (APP_CONFIG.timeZone === 'Africa/Cairo' ? PRAYER_METHODS.egyptian : PRAYER_METHODS.ummalqura);
    const params = adhan.CalculationMethod[m.fn]();
    params.madhab = adhan.Madhab.Shafi;
    if (m.fn === 'UmmAlQura' && hijriMonth === 9) params.ishaInterval = 120;
    return params;
}

// "HH:MM" بتوقيت المسجد لأي Date
function fmtMosqueTime(d) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: APP_CONFIG.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

function dbUrl(path, query) {
    const q = query ? ('?' + query) : '';
    return `${APP_CONFIG.firebase.databaseURL}/${path}.json${q}`;
}
