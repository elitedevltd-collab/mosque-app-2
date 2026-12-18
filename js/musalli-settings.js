/* ============================================================================
   بوابة المصلّي — الإعدادات: الثيم، حجم الخط، المدينة (تُحفظ محليًا على الجهاز)
   منطق مطابق تمامًا للنسخة السابقة — فقط أُعيد تنظيمه في ملف مستقل
   ============================================================================ */

// إحداثيات المدن — المواقيت بقت بتتحسب على الجهاز نفسه (أم القرى) من غير أي إنترنت
const SAUDI_CITIES = [
    { ar: 'الرياض', en: 'Riyadh', lat: 24.7136, lng: 46.6753 }, { ar: 'جدة', en: 'Jeddah', lat: 21.5433, lng: 39.1728 },
    { ar: 'مكة المكرمة', en: 'Makkah', lat: 21.4225, lng: 39.8262 }, { ar: 'المدينة المنورة', en: 'Madinah', lat: 24.4672, lng: 39.6111 },
    { ar: 'الدمام', en: 'Dammam', lat: 26.4207, lng: 50.0888 }, { ar: 'الخبر', en: 'Khobar', lat: 26.2172, lng: 50.1971 },
    { ar: 'الطائف', en: 'Taif', lat: 21.2703, lng: 40.4158 }, { ar: 'أبها', en: 'Abha', lat: 18.2164, lng: 42.5053 },
    { ar: 'تبوك', en: 'Tabuk', lat: 28.3835, lng: 36.5662 }, { ar: 'بريدة', en: 'Buraydah', lat: 26.3260, lng: 43.9750 },
    { ar: 'حائل', en: 'Hail', lat: 27.5114, lng: 41.7208 }, { ar: 'نجران', en: 'Najran', lat: 17.5656, lng: 44.2289 },
    { ar: 'الجبيل', en: 'Jubail', lat: 27.0046, lng: 49.6460 }, { ar: 'ينبع', en: 'Yanbu', lat: 24.0895, lng: 38.0618 },
    { ar: 'خميس مشيط', en: 'Khamis Mushait', lat: 18.3000, lng: 42.7333 }
];
const PRAYER_CONFIG = {
    city: "Riyadh",
    country: "Saudi Arabia",
    method: 4 // أم القرى (مكة المكرمة)
};

function initCitySelect() {
    const select = document.getElementById('city-select');
    if (!select) return;
    SAUDI_CITIES.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.en;
        opt.textContent = c.ar;
        select.appendChild(opt);
    });
    let saved = 'Riyadh';
    try { saved = localStorage.getItem('mosque-app-city') || 'Riyadh'; } catch (e) {}
    select.value = saved;
    PRAYER_CONFIG.city = saved;
}

function onCityChange() {
    const select = document.getElementById('city-select');
    if (!select) return;
    PRAYER_CONFIG.city = select.value;
    try { localStorage.setItem('mosque-app-city', select.value); } catch (e) {}
    loadPrayerTimes();
}

// ===== الثيم (فاتح/داكن) — يدعم أيضًا خيار "تلقائي" (يتبع نظام الجهاز) عبر عدم ضبط data-theme إطلاقًا =====
const FONT_SCALE_STEPS = [0.85, 1, 1.15, 1.3, 1.5];
let fontScaleIndex = 1;

function applyTheme(theme) {
    // theme: 'light' | 'dark' | 'auto'
    if (theme === 'auto') {
        document.documentElement.removeAttribute('data-theme');
    } else {
        document.documentElement.setAttribute('data-theme', theme);
    }
    document.querySelectorAll('[data-theme-label]').forEach(el => {
        const effectiveDark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        el.textContent = effectiveDark ? '☀️ وضع نهاري' : '🌙 وضع ليلي';
    });
    document.querySelectorAll('[data-theme-select]').forEach(el => { el.value = theme; });
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const effectiveDark = current === 'dark' || (!current && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const next = effectiveDark ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('mosque-app-theme', next); } catch (e) {}
}

function setTheme(theme) {
    applyTheme(theme);
    try { localStorage.setItem('mosque-app-theme', theme); } catch (e) {}
}

function applyFontScale() {
    const scale = FONT_SCALE_STEPS[fontScaleIndex];
    document.documentElement.style.setProperty('--sermon-scale', scale);
}

function changeFontScale(direction) {
    const newIndex = fontScaleIndex + direction;
    if (newIndex < 0 || newIndex >= FONT_SCALE_STEPS.length) return;
    fontScaleIndex = newIndex;
    applyFontScale();
    try { localStorage.setItem('mosque-app-font-index', String(fontScaleIndex)); } catch (e) {}
}

function setReduceMotion(enabled) {
    document.documentElement.setAttribute('data-reduce-motion', enabled ? 'true' : 'false');
    try { localStorage.setItem('mosque-app-reduce-motion', enabled ? '1' : '0'); } catch (e) {}
}

function loadDisplayPreferences() {
    try {
        const savedTheme = localStorage.getItem('mosque-app-theme') || 'auto';
        applyTheme(savedTheme);

        const savedFontIndex = parseInt(localStorage.getItem('mosque-app-font-index'), 10);
        if (!isNaN(savedFontIndex) && savedFontIndex >= 0 && savedFontIndex < FONT_SCALE_STEPS.length) {
            fontScaleIndex = savedFontIndex;
        }
        applyFontScale();

        const savedReduceMotion = localStorage.getItem('mosque-app-reduce-motion') === '1';
        document.documentElement.setAttribute('data-reduce-motion', savedReduceMotion ? 'true' : 'false');
        document.querySelectorAll('[data-reduce-motion-toggle]').forEach(el => { el.checked = savedReduceMotion; });
    } catch (e) {
        applyTheme('light');
        applyFontScale();
    }
}
