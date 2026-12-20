/* ============================================================================
   لوحة تحكم الإمام — التعرف الصوتي + الإرسال لفايربيز + الحارس + قفل الشاشة
   منطق مطابق تمامًا للنسخة السابقة — فقط أُعيد تنظيمه في ملف مستقل
   ============================================================================ */

let recognition; let isRecording = false; let lastTimestamp = 0;
let lastEventAt = Date.now();   // آخر وقت وصلنا فيه أي حدث من محرك التعرف الصوتي (نتيجة/خطأ/نهاية)
let lastSendOkAt = 0;           // آخر وقت نجح فيه الإرسال فعليًا لفايربيز
let sendFailStreak = 0;         // عدد محاولات الإرسال الفاشلة المتتالية
let lastInterimText = '';       // آخر نص "جزئي" (لسه ماوصلش isFinal)

async function checkFirebaseConnection() {
    const statusEl = document.getElementById('fb-status');
    if (!currentMosque) { statusEl.textContent = 'سجّل الدخول للبدء'; statusEl.style.color = 'var(--color-text-faint)'; return; }
    if (isRecording && sendFailStreak > 0) return;
    try {
        const res = await fetch(dbUrl(DB_PATHS.channel(currentMosque.id, 'ar') + '/status', authQuery()));
        statusEl.textContent = res.ok ? '✅ متصل بقاعدة البيانات' : '⚠️ تعذّر الاتصال — تحقق من قواعد الأمان (database.rules.json)';
        statusEl.style.color = res.ok ? 'var(--color-success)' : 'var(--color-danger)';
    } catch (e) {
        statusEl.textContent = '⚠️ لا يوجد اتصال بالإنترنت';
        statusEl.style.color = 'var(--color-danger)';
    }
}

// v3: الإرسال بقى خط نشر كامل (عربي → ترجمة → كشف → أرشيف) — راجع js/imam-live.js
function sendToCloud(text) { return publishSegment(text); }
function publishText() {
    const input = document.getElementById('admin-input');
    const txt = input.value;
    if (!txt.trim()) return;
    publishSegment(txt).then(() => { input.value = ''; });
}

if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SpeechRecognition(); recognition.continuous = true; recognition.interimResults = true; recognition.lang = 'ar-SA';
    recognition.onresult = function(event) {
        lastEventAt = Date.now();
        let interimTranscript = ''; let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) finalTranscript += event.results[i][0].transcript;
            else interimTranscript += event.results[i][0].transcript;
        }
        document.getElementById('live-arabic').innerText = interimTranscript || finalTranscript || '...';
        if (finalTranscript.trim()) {
            sendToCloud(finalTranscript.trim());
        }
        lastInterimText = interimTranscript;
    };
    recognition.onerror = function(event) {
        lastEventAt = Date.now();
        const fatalErrors = ['not-allowed', 'audio-capture', 'service-not-allowed'];
        if (fatalErrors.includes(event.error)) {
            stopRecording();
            document.getElementById('fb-status').textContent = '⚠️ تعذّر الوصول للميكروفون: ' + event.error;
            document.getElementById('fb-status').style.color = 'var(--color-danger)';
        }
        console.log('Speech recognition event:', event.error);
    };
    recognition.onend = function() {
        lastEventAt = Date.now();
        flushPendingInterim();
        if (isRecording) {
            setTimeout(() => {
                if (!isRecording) return;
                try { recognition.start(); }
                catch (e) { setTimeout(() => { if (isRecording) { try { recognition.start(); } catch (e2) {} } }, 500); }
            }, 250);
        }
    };
}

function flushPendingInterim() {
    const pending = (lastInterimText || '').trim();
    lastInterimText = '';
    if (pending) {
        console.warn('Flushing unfinished speech before engine restart to avoid dropping words:', pending);
        sendToCloud(pending);
    }
}
function toggleVoice() { if (isRecording) stopRecording(); else startRecording(); }

// ===== قفل الشاشة (Wake Lock) =====
let wakeLock = null;
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
        }
    } catch (e) { console.log('Wake lock not available:', e); }
}
document.addEventListener('visibilitychange', async () => {
    if (isRecording && document.visibilityState === 'visible' && !wakeLock) {
        await requestWakeLock();
    }
});

// ===== حارس البث (Watchdog) =====
const WATCHDOG_STALL_MS = 15000;
setInterval(() => {
    if (!isRecording) return;
    const silentFor = Date.now() - lastEventAt;
    if (silentFor > WATCHDOG_STALL_MS) {
        console.warn('Watchdog: recognition stalled for', silentFor, 'ms — forcing restart');
        const statusEl = document.getElementById('fb-status');
        if (statusEl) {
            statusEl.textContent = '⚠️ توقف التعرف الصوتي فجأة — جارٍ إعادة التشغيل تلقائيًا...';
            statusEl.style.color = 'var(--color-danger)';
        }
        lastEventAt = Date.now();
        flushPendingInterim();
        try { recognition.stop(); } catch (e) {}
        setTimeout(() => { if (isRecording) { try { recognition.start(); } catch (e) {} } }, 400);
    }
}, 5000);

function startRecording() {
    if(!recognition) return;
    lastEventAt = Date.now();
    recognition.start();
    isRecording = true;
    requestWakeLock();
    document.getElementById('voice-btn').innerText = "🛑 الميكروفون يرسل البث الآن...";
    document.getElementById('voice-btn').className = "btn btn-voice recording btn-block";
}
function stopRecording() {
    if(!recognition) return;
    recognition.stop();
    isRecording = false;
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    document.getElementById('voice-btn').innerText = "🎙️ تشغيل الميكروفون والبث الفوري";
    document.getElementById('voice-btn').className = "btn btn-voice btn-block";
}

initAuth();
setInterval(checkFirebaseConnection, 30000);
