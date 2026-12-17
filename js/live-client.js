/* ============================================================================
   عميل البث الحي — مشترك بين بوابة المصلّي وشاشة التليفزيون (screen.html)
   ----------------------------------------------------------------------------
   بدل سؤال السيرفر كل 0.7 ثانية (≈5,000 طلب HTTPS للمصلي الواحد في الخطبة)، بنفتح
   اتصال واحد مستمر (Server-Sent Events من Firebase REST) على قناة لغة واحدة:
       live/{mid}/ch/{lang}
   السيرفر بيبعت التغيير بس لحظة حصوله. مفيش SDK — نفس الكود يشتغل على أي متصفح.
   ============================================================================ */

class LiveChannel {
    /**
     * @param {string} mid   معرّف المسجد
     * @param {string} lang  ar | en | ur ...
     * @param {(state:object, info:object)=>void} onChange
     */
    constructor(mid, lang, onChange) {
        this.mid = mid; this.lang = lang; this.onChange = onChange;
        this.state = {};
        this.es = null;
        this.lastEventAt = 0;      // آخر أي حاجة من السيرفر (بيانات أو keep-alive)
        this.lastDataAt = 0;       // آخر تحديث بيانات فعلي
        this.retryTimer = null;
        this.hiddenTimer = null;
        this._onVis = () => this._handleVisibility();
        document.addEventListener('visibilitychange', this._onVis);
    }

    open() {
        this.close(true);
        const url = dbUrl(DB_PATHS.channel(this.mid, this.lang));
        const es = new EventSource(url);
        this.es = es;
        es.addEventListener('put', (e) => this._apply(e, false));
        es.addEventListener('patch', (e) => this._apply(e, true));
        es.addEventListener('keep-alive', () => { this.lastEventAt = Date.now(); });
        es.addEventListener('cancel', () => this._retry(10000));        // القواعد رفضت القراءة
        es.addEventListener('auth_revoked', () => this._retry(5000));
        es.onopen = () => { this.lastEventAt = Date.now(); };
        es.onerror = () => {
            // EventSource بيعيد الاتصال لوحده؛ لو اتقفل نهائيًا نعيد إحنا بعد مهلة
            if (es.readyState === EventSource.CLOSED) this._retry(5000);
        };
    }

    close(keepListener) {
        if (this.es) { try { this.es.close(); } catch (e) {} this.es = null; }
        clearTimeout(this.retryTimer);
        if (!keepListener) {
            clearTimeout(this.hiddenTimer);
            document.removeEventListener('visibilitychange', this._onVis);
        }
    }

    switchLang(lang) {
        if (lang === this.lang) return;
        this.lang = lang; this.state = {};
        this.onChange(this.state, { reset: true });
        this.open();
    }

    // حالة الاتصال للمؤشر في الواجهة
    health() {
        const now = Date.now();
        return {
            connected: !!this.es && this.es.readyState === EventSource.OPEN && now - this.lastEventAt < 75000,
            sinceData: this.lastDataAt ? now - this.lastDataAt : null
        };
    }

    _retry(ms) {
        if (this.es) { try { this.es.close(); } catch (e) {} this.es = null; }
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => this.open(), ms);
    }

    // توفير: لو الصفحة في الخلفية أكتر من 3 دقايق نقفل الاتصال (بطارية + عدد اتصالات Firebase)،
    // ونرجع نفتحه أول ما المستخدم يرجع — الحالة الكاملة بترجع في أول رسالة.
    _handleVisibility() {
        if (document.visibilityState === 'hidden') {
            clearTimeout(this.hiddenTimer);
            this.hiddenTimer = setTimeout(() => this.close(true), 3 * 60 * 1000);
        } else {
            clearTimeout(this.hiddenTimer);
            if (!this.es) this.open();
        }
    }

    _apply(e, isPatch) {
        this.lastEventAt = Date.now();
        let msg;
        try { msg = JSON.parse(e.data); } catch (err) { return; }
        if (!msg || typeof msg.path !== 'string') return;
        const parts = msg.path.split('/').filter(Boolean);
        if (!parts.length) {
            if (isPatch) Object.assign(this.state, msg.data || {});
            else this.state = msg.data || {};
        } else {
            let node = this.state;
            for (let i = 0; i < parts.length - 1; i++) {
                if (typeof node[parts[i]] !== 'object' || node[parts[i]] === null) node[parts[i]] = {};
                node = node[parts[i]];
            }
            const last = parts[parts.length - 1];
            if (isPatch) {
                if (typeof node[last] !== 'object' || node[last] === null) node[last] = {};
                for (const [k, v] of Object.entries(msg.data || {})) {
                    if (v === null) delete node[last][k]; else node[last][k] = v;
                }
            } else if (msg.data === null) delete node[last];
            else node[last] = msg.data;
        }
        // patch على مستوى القناة ممكن يحتوي مفاتيح زي "q/abc": null — نطبّعها
        if (isPatch && !parts.length) {
            for (const k of Object.keys(this.state)) {
                if (k.includes('/')) {
                    const v = this.state[k]; delete this.state[k];
                    const [a, b] = k.split('/');
                    this.state[a] = this.state[a] || {};
                    if (v === null) delete this.state[a][b]; else this.state[a][b] = v;
                }
            }
        }
        this.lastDataAt = Date.now();
        this.onChange(this.state, { reset: false });
    }
}

// الاقتباسات مرتبة من الأحدث للأقدم
function sortedQuotes(state) {
    const q = (state && state.q) || {};
    return Object.entries(q).map(([id, v]) => ({ id, ...v })).sort((a, b) => (b.o || 0) - (a.o || 0));
}
