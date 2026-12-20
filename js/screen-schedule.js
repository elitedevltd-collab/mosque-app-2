/* ============================================================================
   شاشة المسجد — تحديد الوضع الحالي (دالة خالصة بدون واجهة، مختبرة في tools/test)
   ----------------------------------------------------------------------------
   الأولوية من الأعلى للأقل:
     1) khutbah  : الإمام بادئ بث الخطبة (قناة الترجمة status=live)
     2) زرار الإمام (live/{mid}/screen):
          prayer  → "الصلاة قائمة" لحد until، وبعدها أذكار تلقائي (adhkarMinutes)
          adhkar  → أذكار لحد until
          auto    → رجوع للجدول
     3) الجدول التلقائي (لو الإقامة مفعّلة في إعدادات المسجد):
          أذان → إقامة   : iqama  (عدّاد تنازلي)
          إقامة → +prayerMinutes : prayer
          بعدها → +adhkarMinutes : adhkar
        • ظهر الجمعة مستثنى: الإمام هو اللي بيدوس (الخطبة مدتها متغيرة)
        • لو الإقامة مش مفعّلة: الشاشة تفضل عادي إلا لو الإمام داس
     4) normal  : المواقيت + الساعة + أحاديث بتتبدّل
   ============================================================================ */

const SCREEN_DEFAULTS = { prayerMinutes: 12, adhkarMinutes: 10 };
const PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/**
 * @param {Date} now
 * @param {{fajr:Date,dhuhr:Date,asr:Date,maghrib:Date,isha:Date}} times  مواقيت اليوم
 * @param {object} cfg       mosques/{mid} (iqama, prayerMinutes, adhkarMinutes) — ممكن يبقى {}
 * @param {object|null} ov   live/{mid}/screen  { mode, ts, until }
 * @param {string} liveStatus  حالة قناة الخطبة (live|ended|idle|'')
 * @param {boolean} isFriday   يوم الجمعة بتوقيت المسجد
 * @returns {{mode:string, prayer?:string, until?:number}}
 */
function computeScreenMode(now, times, cfg, ov, liveStatus, isFriday) {
    const t = now.getTime();
    const P = ((cfg && cfg.prayerMinutes) || SCREEN_DEFAULTS.prayerMinutes) * 60000;
    const A = (cfg && typeof cfg.adhkarMinutes === 'number' ? cfg.adhkarMinutes : SCREEN_DEFAULTS.adhkarMinutes) * 60000;

    if (liveStatus === 'live') return { mode: 'khutbah' };

    if (ov && ov.mode && ov.mode !== 'auto' && typeof ov.until === 'number') {
        if (ov.mode === 'prayer') {
            if (t < ov.until) return { mode: 'prayer', until: ov.until };
            if (A > 0 && t < ov.until + A) return { mode: 'adhkar', until: ov.until + A };
        } else if (ov.mode === 'adhkar' && t < ov.until) {
            return { mode: 'adhkar', until: ov.until };
        }
    }

    const iq = (cfg && cfg.iqama) || {};
    if (iq.enabled && times) {
        for (const k of PRAYER_KEYS) {
            if (isFriday && k === 'dhuhr') continue;
            const adhan = times[k] && times[k].getTime();
            if (!adhan) continue;
            const mins = typeof iq[k] === 'number' ? iq[k] : 0;
            const iqamaAt = adhan + mins * 60000;
            if (t >= adhan && t < iqamaAt) return { mode: 'iqama', prayer: k, until: iqamaAt };
            if (t >= iqamaAt && t < iqamaAt + P) return { mode: 'prayer', prayer: k, until: iqamaAt + P };
            if (A > 0 && t >= iqamaAt + P && t < iqamaAt + P + A) return { mode: 'adhkar', prayer: k, until: iqamaAt + P + A };
        }
    }
    return { mode: 'normal' };
}

if (typeof module !== 'undefined') module.exports = { computeScreenMode, SCREEN_DEFAULTS };
