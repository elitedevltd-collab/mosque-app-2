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

// "HH:MM" بتوقيت المسجد لأي Date
function fmtMosqueTime(d) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: APP_CONFIG.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

function dbUrl(path, query) {
    const q = query ? ('?' + query) : '';
    return `${APP_CONFIG.firebase.databaseURL}/${path}.json${q}`;
}
