/* ============================================================================
   بوابة المصلّي — المكتبة (بحث القرآن والحديث) + آية/حديث اليوم (v3)
   ----------------------------------------------------------------------------
   قبل v3: كل موبايل كان بينزّل 25 ميجا (قرآن + حديث) أول ما يفتح الصفحة، ويبني فهارس
   بتاخد مئات الميجا من الرام — ده كان بيبطّأ/يقفل الموبايلات الضعيفة، ويصرف باقة الناس.
   دلوقتي:
     • آية وحديث اليوم من daily.json (~80 كيلو مضغوط).
     • المصحف (2.3 ميجا) بيتحمّل بس لما المستخدم يفتح تبويب المكتبة.
     • الحديث (23 ميجا، ~5 مضغوط) بيتحمّل بس لما يدوس بحث في الحديث — وبعد ما نسأله.
   الملفين بيتخزنوا في الـ Service Worker بعد أول تحميل، فمش بيتنزلوا تاني.
   ============================================================================ */

let quranLoadPromise = null, hadithLoadPromise = null;
let quranLoaded = false, hadithLoaded = false;

function ensureQuranLoaded() {
    if (quranLoaded) return Promise.resolve(true);
    if (!quranLoadPromise) {
        quranLoadPromise = fetch('./quran-data.json').then(r => r.json()).then(d => { prepareQuranData(d); quranLoaded = true; return true; })
            .catch(e => { console.error(e); quranLoadPromise = null; return false; });
    }
    return quranLoadPromise;
}

function ensureHadithLoaded() {
    if (hadithLoaded) return Promise.resolve(true);
    if (!hadithLoadPromise) {
        hadithLoadPromise = fetch('./hadith-data.json').then(r => r.json()).then(d => { prepareHadithData(d); hadithLoaded = true; return true; })
            .catch(e => { console.error(e); hadithLoadPromise = null; return false; });
    }
    return hadithLoadPromise;
}

// تنبيه قبل تحميل كبير على باقة الموبايل — مرة واحدة بس
function hadithConsent() {
    try { if (localStorage.getItem('hadith-consent') === '1') return true; } catch (e) {}
    const ok = confirm('البحث في الحديث يحتاج تحميل موسوعة البخاري ومسلم (حوالي 5 ميجابايت) مرة واحدة على جهازك. تحب تكمّل؟');
    if (ok) { try { localStorage.setItem('hadith-consent', '1'); } catch (e) {} }
    return ok;
}

// ===== آية وحديث اليوم =====
async function loadDailyContent() {
    try {
        const d = await fetch('./daily.json').then(r => r.json());
        const day = Math.floor((Date.now() + 3 * 3600000) / 86400000); // يتغيّر يوميًا (توقيت السعودية)
        const v = d.v[day % d.v.length];
        document.getElementById('quran-text').innerText = `«${v.ar}»`;
        document.getElementById('quran-source').innerText = ` سورة ${v.n} - الآية ${v.a}`;
        const h = d.h[day % d.h.length];
        document.getElementById('hadith-text').innerText = `«${h.a}»`;
        document.getElementById('hadith-source').innerText = `رواه ${h.bn.replace('صحيح ', '')}`;
        const box = document.getElementById('hadith-of-day');
        if (box) {
            document.getElementById('hod-text').textContent = `"${h.a}"`;
            document.getElementById('hod-source').textContent = `رواه ${h.bn.replace('صحيح ', '')}`;
            box.style.display = 'block';
        }
    } catch (e) { /* يفضل النص الافتراضي المكتوب في الصفحة */ }
}

// 🌟 البحث القرآني — محليًا بالكامل، بدون أي اتصال خارجي
async function searchQuranLibrary() {
    const rawInput = document.getElementById('quran-search-input').value.trim();
    const resBox = document.getElementById('quran-search-result');
    const loadingBox = document.getElementById('quran-loading');

    if(!rawInput) {
        resBox.innerHTML = "⚠️ الرجاء إدخال كلمة أو آية للبحث.";
        resBox.classList.add('active');
        return;
    }
    loadingBox.classList.add('active');
    resBox.classList.remove('active');
    resBox.innerHTML = "";
    if (!(await ensureQuranLoaded())) {
        loadingBox.classList.remove('active');
        resBox.innerHTML = "⚠️ تعذّر تحميل المصحف — تأكد من الإنترنت وحاول مرة أخرى.";
        resBox.classList.add('active');
        return;
    }

    const norm = normalizeArabic(rawInput);
    const matches = quranVerses.filter(v => v.norm.includes(norm)).slice(0, 20);

    if (matches.length > 0) {
        let resultsHTML = `<div class="result-count">✅ وجدنا ${matches.length} نتيجة</div>`;
        matches.forEach((m) => {
            const surahName = (quranSurahs[m.s] && quranSurahs[m.s].ar) || '';
            resultsHTML += `
                <div class="result-item">
                    <div class="result-text">﴿ ${m.ar} ﴾</div>
                    <div class="result-source">📖 سورة ${surahName} - الآية ${m.a}</div>
                </div>
            `;
        });
        resBox.innerHTML = resultsHTML;
    } else {
        resBox.innerHTML = "ℹ️ لم نجد نتائج دقيقة. جرب كتابة كلمة أو عبارة عربية أخرى.";
    }
    resBox.classList.add('active');
    loadingBox.classList.remove('active');
}

// 🌟 البحث في الأحاديث — محليًا بالكامل (صحيح البخاري ومسلم)، بدون أي اتصال خارجي
async function searchHadithLibrary() {
    const rawInput = document.getElementById('hadith-search-input').value.trim();
    const resBox = document.getElementById('hadith-search-result');
    const loadingBox = document.getElementById('hadith-loading');

    if(!rawInput) {
        resBox.innerHTML = "⚠️ الرجاء إدخال كلمة أو جملة للبحث.";
        resBox.classList.add('active');
        return;
    }
    if (!hadithLoaded && !hadithConsent()) return;
    loadingBox.classList.add('active');
    resBox.classList.remove('active');
    resBox.innerHTML = "";
    if (!(await ensureHadithLoaded())) {
        loadingBox.classList.remove('active');
        resBox.innerHTML = "⚠️ تعذّر تحميل موسوعة الحديث — تأكد من الإنترنت وحاول مرة أخرى.";
        resBox.classList.add('active');
        return;
    }

    const norm = normalizeArabic(rawInput);
    const matches = hadithEntries.filter(h => h.norm.includes(norm)).slice(0, 20);

    if (matches.length > 0) {
        let resultsHTML = `<div class="result-count">✅ وجدنا ${matches.length} حديث</div>`;
        matches.forEach((h) => {
            resultsHTML += `
                <div class="result-item">
                    <div class="result-text">« ${h.a} »</div>
                    <div class="result-source">📜 ${h.bn} — حديث رقم ${h.i}</div>
                </div>
            `;
        });
        resBox.innerHTML = resultsHTML;
    } else {
        resBox.innerHTML = "ℹ️ لم نجد أحاديث مطابقة. جرب كلمة عربية أقصر أو أدق.";
    }
    resBox.classList.add('active');
    loadingBox.classList.remove('active');
}

