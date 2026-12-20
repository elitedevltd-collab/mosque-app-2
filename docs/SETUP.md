# بوابة المسجد — خطوات التشغيل (v3)

> الترتيب مهم. كل خطوة مكتوب جنبها هي بتتعمل فين.

## 1) Firebase (من المتصفح: console.firebase.google.com → مشروع mosqa-app)

1. **الخطة:** Upgrade → **Blaze**. ⚠️ خطة Spark حدها 100 اتصال متزامن ومينفعش يتزود، يعني مسجد واحد فيه 100 موبايل هيقفلها.
2. **تنبيهات الميزانية (إجباري مع Blaze):** Google Cloud Console → Billing → Budgets & alerts → مثلًا 10$ في الشهر، وتنبيه عند 50% و90% و100%.
3. **Authentication → Sign-in method:** فعّل **Email/Password** و**Anonymous** (دخول الضيف للمصلين والشاشات).
4. **Authentication → Users → Add user:** إيميل الإمام وكلمة سر قوية. انسخ الـ **User UID**.
5. **Realtime Database → Data:** من القائمة ⋮ → Import JSON، أو أضف يدويًا (استبدل `UID_HERE`):
   ```json
   {
     "superAdmins":  { "YOUR_UID": true },
     "mosques":      { "main": { "name": "اسم المسجد", "city": "جدة", "lat": 21.5433, "lng": 39.1728, "radiusM": 500,
                       "iqama": { "enabled": true, "fajr": 25, "dhuhr": 20, "asr": 20, "maghrib": 10, "isha": 20 } } },
     "mosquesIndex": { "main": { "name": "اسم المسجد", "lat": 21.5433, "lng": 39.1728, "radiusM": 500 } },
     "plans":        { "main": { "status": "trial", "tier": "trial", "until": 1767225600000 } },
     "admins":       { "main": { "UID_HERE": true } },
     "userMosques":  { "UID_HERE": { "main": true } }
   }
   ```
   ⚠️ الـ Import بيستبدل القاعدة كلها. لو فيها بيانات عايز تحتفظ بيها، ضيف الفروع دي يدويًا.
6. **Realtime Database → Rules:** امسح الموجود والصق محتوى `database.rules.json` كله → **Publish**.
   بعدها موقع v1 القديم هيقف عن الكتابة والقراءة، وده مقصود (راجع الخطوة 5).
7. **Project settings → General → Web API Key:** انسخه وحطه في `js/config.js` مكان `REPLACE_WITH_FIREBASE_WEB_API_KEY`.

> `until` بالمللي ثانية (مثال: 1767225600000 = 1 يناير 2026). المسجد المجاني: `{"status":"free","tier":"free"}` من غير until.
> مسجد جديد = نفس الخطوة 4 و5 بمعرّف جديد (مثلًا `al-salamah`)، وروابطه بتبقى `musalli.html?m=al-salamah`.

## 2) خدمة الترجمة (Cloudflare Worker + Azure)

1. **Azure Portal** → Create resource → **Translator** → السعر **F0** (مجاني) → انسخ **Key 1** و**Location/Region**.
2. **Cloudflare** → Workers & Pages → Create Worker → الصق `worker/translate-worker.js` → Deploy.
3. **Settings → Variables and Secrets:**
   | الاسم | النوع | القيمة |
   |---|---|---|
   | `AZURE_TRANSLATOR_KEY` | Secret | Key 1 |
   | `AZURE_TRANSLATOR_REGION` | Text | مثلًا `uaenorth` |
   | `FIREBASE_PROJECT_ID` | Text | `mosqa-app` |
   | `FIREBASE_DB_URL` | Text | `https://mosqa-app-default-rtdb.asia-southeast1.firebasedatabase.app` |
   | `ALLOWED_ORIGINS` | Text | `https://elitedevltd-collab.github.io` |
   | `DAILY_CHAR_LIMIT_PER_MOSQUE` | Text | `300000` (اختياري) |
4. **Security → WAF → Rate limiting rules:** مثلًا 60 طلب في الدقيقة لكل IP على رابط الـ Worker.
5. حط رابط الـ Worker في `js/config.js` ← `translateWorkerUrl`.

> لو سبت `translateWorkerUrl` فاضي، جهاز الإمام هيترجم بخدمة Google المجانية غير الرسمية. ده مقبول للتجربة لأنه جهاز واحد، **بس مش للتشغيل الفعلي** لأن ممكن تقف في أي وقت.

## 2.5) لوحة الإدارة (admin.html)

- افتح `.../admin.html` وادخل بحساب **مدير النظام** (لازم UID بتاعه يكون في `superAdmins` — أول مرة من Firebase Console يدويًا).
- من اللوحة: مسجد جديد (الصق رابط جوجل ماب للإحداثيات) ← تجربة 14 يوم تلقائيًا ← الاشتراك (ربع/نص/سنة/مجاني/إيقاف) ← أدمن المسجد (UID من Authentication → Users) ← روابط المصلّي/الإمام/الشاشة.
- الرابط ده **ما يتحطش في أي مكان عام** — مع إنه محمي بقواعد الأمان، مفيش داعي حد يعرفه.

## 3) النشر

الملفات كلها static. حاليًا GitHub Pages على ريبو `mosque-app-2`:
- **Settings → Pages → Branch: main**
- الروابط:
  - الإمام: `.../imam.html?m=main`
  - المصلي: `.../musalli.html?m=main` (اعمله QR وحطه على باب المسجد)
  - الشاشة: `.../screen.html?m=main&lang=en`
- **أوقف GitHub Pages في ريبو `mosque-app` القديم** (Settings → Pages → None)، أو خلي `index.html` فيه يحوّل للجديد.

## 4) اختبار قبل أول جمعة (إجباري)

- [ ] افتح `musalli.html` على 3 موبايلات مختلفة (واحد منهم ضعيف) ونت الموبايل مش Wi-Fi.
- [ ] الإمام: دخول ← «بدء الخطبة» ← اتكلم دقيقتين فيهم آية وحديث.
- [ ] الترجمة وصلت كل اللغات؟ الآية ظهرت؟ جرّب «إخفاء».
- [ ] اقفل نت جهاز الإمام 30 ثانية ورجّعه، وشوف المؤشر عند المصلي.
- [ ] Firebase Console → Realtime Database → **Usage**: راجع الاتصالات والتحميل بعد التجربة.
- [ ] Cloudflare → Worker → **Metrics**: مفيش أخطاء 401 أو 403 غير متوقعة.

## 5) تشغيل محلي للتطوير

من **terminal الـ VS Code على الماك**، في فولدر المشروع:
```bash
python3 -m http.server 8080
```
وافتح `http://localhost:8080/imam.html`. لو هتستخدم الـ Worker، ضيف `http://localhost:8080` لـ `ALLOWED_ORIGINS`.
