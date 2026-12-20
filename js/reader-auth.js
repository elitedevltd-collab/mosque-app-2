/* ============================================================================
   هوية القارئ (المصلّي / شاشة المسجد) — دخول ضيف تلقائي (Firebase Anonymous Auth)
   ----------------------------------------------------------------------------
   • القراءة من القاعدة بقت تحتاج هوية (auth != null) — مفيش قراءة لمجهول خالص.
   • الضيف مش بيدخل أي بيانات: Firebase بيدّيه معرّف عشوائي، ومنه "كود الضيف" القصير
     اللي يقدر يديه للدعم الفني.
   • الهوية بتتحفظ على الجهاز (localStorage) — نفس الضيف كل مرة، مش حساب جديد في كل زيارة
     (ده مهم: كل دخول ضيف جديد = مستخدم جديد في Firebase Auth).
   • التوكن بيخلص كل ساعة → بنجدده تلقائيًا بالـ refresh token.
   ============================================================================ */

const READER_KEY = 'mp-reader-v1';
let readerState = null;     // { idToken, refreshToken, uid, exp }
let readerPending = null;

function loadReader() {
    try { readerState = JSON.parse(localStorage.getItem(READER_KEY) || 'null'); } catch (e) { readerState = null; }
}
function saveReader() {
    try { localStorage.setItem(READER_KEY, JSON.stringify(readerState)); } catch (e) {}
}

async function signInGuest() {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${APP_CONFIG.firebase.apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true })
    });
    const d = await res.json();
    if (!res.ok) throw new Error((d.error && d.error.message) || 'guest sign-in failed');
    readerState = { idToken: d.idToken, refreshToken: d.refreshToken, uid: d.localId, exp: Date.now() + Number(d.expiresIn || 3600) * 1000 };
    saveReader();
}

async function refreshReader() {
    const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${APP_CONFIG.firebase.apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(readerState.refreshToken)
    });
    const d = await res.json();
    if (!res.ok) throw new Error('refresh failed');
    readerState = { idToken: d.id_token, refreshToken: d.refresh_token, uid: d.user_id, exp: Date.now() + Number(d.expires_in || 3600) * 1000 };
    saveReader();
}

// توكن صالح لمدة 5 دقايق على الأقل — بيتنادي قبل أي قراءة
async function getReaderToken(forceRefresh) {
    if (readerPending) return readerPending;
    readerPending = (async () => {
        if (!readerState) loadReader();
        try {
            if (!readerState || !readerState.refreshToken) await signInGuest();
            else if (forceRefresh || !readerState.idToken || readerState.exp - Date.now() < 5 * 60 * 1000) await refreshReader();
        } catch (e) {
            // refresh token اتلغى (مثلاً الضيف اتمسح من الكونسول) → ضيف جديد
            await signInGuest();
        }
        return readerState.idToken;
    })().finally(() => { readerPending = null; });
    return readerPending;
}

function guestCode() {
    if (!readerState) loadReader();
    return readerState && readerState.uid ? readerState.uid.slice(0, 6).toUpperCase() : '------';
}

// قراءة مرة واحدة بهوية القارئ
async function readOnce(path) {
    let token = await getReaderToken();
    let res = await fetch(dbUrl(path, 'auth=' + encodeURIComponent(token)));
    if (res.status === 401) { token = await getReaderToken(true); res = await fetch(dbUrl(path, 'auth=' + encodeURIComponent(token))); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
}
