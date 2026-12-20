# خدمة الترجمة (Cloudflare Worker)

الخطوات الكاملة اتنقلت لـ [`docs/SETUP.md`](../docs/SETUP.md#2-خدمة-الترجمة-cloudflare-worker--azure).

**اللي اتغيّر في v3:** الـ Worker بقى بيكلمه جهاز الإمام بس، وكل طلب لازم يكون معاه Firebase ID Token لأدمن المسجد.
اتشال `WORKER_SHARED_SECRET` القديم، لأنه كان مكشوف في كود الصفحة وبالتالي ماكانش بيحمي حاجة.
