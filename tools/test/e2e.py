# اختبار شامل: (1) node tools/test/mock.js . (2) python3 tools/test/e2e.py — يحتاج: pip install playwright && playwright install chromium
import json, time, sys
from playwright.sync_api import sync_playwright
B='http://localhost:8080'
SPEECH = 'أيها الناس اتقوا الله وقال صلى الله عليه وسلم إذا مات الإنسان قطع عمله إلا من ثلاث صدقة جارية أو علم ينتفع به ولد صالح يدعو له'
SPEECH2 = 'فرأيت الذي تولى وأعطى قليلا وأبدي أعين عنده علم الغيب فهو يراه أم لم ينبئ بما في صحفي موسى وإبراهيم الذي وفى أن لا تزر وازرة وزراء أخرى'
def routes(ctx):
    def ident(route):
        url = route.request.url
        if 'accounts:signUp' in url:
            route.fulfill(json={'idToken':'guest1','refreshToken':'g1','localId':'guestuid123','expiresIn':'3600'})
        elif 'signInWithPassword' in url:
            route.fulfill(json={'idToken':'tok1','refreshToken':'r1','localId':'u1'})
        elif 'securetoken' in url:
            route.fulfill(json={'id_token':'tok2','refresh_token':'r2','user_id':'u1'})
        else: route.abort()
    ctx.route('**/identitytoolkit.googleapis.com/**', ident)
    ctx.route('**/securetoken.googleapis.com/**', ident)
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    ctx.route('**/fonts.gstatic.com/**', lambda r: r.abort())
    ctx.route('**/api.aladhan.com/**', lambda r: (_ for _ in ()).throw(Exception('aladhan must not be called')))
    ctx.route('**/translate.googleapis.com/**', lambda r: (_ for _ in ()).throw(Exception('phone should not translate')))
with sync_playwright() as p:
    br = p.chromium.launch(args=['--no-sandbox'])
    ctx = br.new_context(); routes(ctx)
    errors=[]
    imam = ctx.new_page(); imam.on('pageerror', lambda e: errors.append(('imam', str(e))))
    musalli = ctx.new_page(); musalli.on('pageerror', lambda e: errors.append(('musalli', str(e))))
    screen = ctx.new_page(); screen.on('pageerror', lambda e: errors.append(('screen', str(e))))
    mus_reqs=[]
    musalli.on('request', lambda r: mus_reqs.append(r.url))
    musalli.goto(B+'/musalli.html?m=main'); screen.goto(B+'/screen.html?m=main&lang=en')
    imam.goto(B+'/imam.html?m=main')
    imam.fill('#login-email','imam@test.com'); imam.fill('#login-password','x'); imam.click('#login-btn')
    imam.wait_for_selector('#app-controls', state='visible'); print('mosque:', imam.inner_text('#mosque-name'))
    imam.wait_for_function("document.getElementById('detect-status').textContent.includes('جاهز')", timeout=60000); print('detect ready')
    imam.click('#start-session-btn'); time.sleep(0.5)
    imam.fill('#admin-input', SPEECH); imam.click("text=نشر وتحديث النص"); time.sleep(2)
    imam.fill('#admin-input', SPEECH2); imam.click("text=نشر وتحديث النص"); time.sleep(2)
    print('imam stats:', imam.inner_text('#usage-stats'))
    print('imam detections:', [x.inner_text() for x in imam.query_selector_all('.det-src')])
    print('musalli out:', musalli.inner_text('#translation-output'))
    print('musalli quotes:', [x.inner_text()[:70] for x in musalli.query_selector_all('.qh-badge')])
    print('musalli quote notes:', [x.inner_text() for x in musalli.query_selector_all('.qh-note')])
    print('musalli live label:', musalli.inner_text('#live-status-text'))
    print('screen ar:', screen.inner_text('#kh-ar')[:60]); print('screen tr:', screen.inner_text('#kh-tr')[:60]); print('screen quote:', screen.inner_text('#kh-quote-src'))
    musalli.select_option('#lang-select','ur'); time.sleep(1)
    print('musalli after ur:', musalli.inner_text('#translation-output')[:50], '| quotes', len(musalli.query_selector_all('.qh-item')))
    imam.click('.det-row button'); time.sleep(1)
    print('after hide quotes:', len(musalli.query_selector_all('.qh-item')))
    print('screen mode during khutbah:', screen.evaluate('document.body.className'))
    imam.click('#end-session-btn'); time.sleep(6)
    print('screen mode after end khutbah:', screen.evaluate('document.body.className'))
    imam.click("text=أذكار ما بعد الصلاة"); time.sleep(2)
    print('screen mode adhkar:', screen.evaluate('document.body.className'), '|', screen.inner_text('#ad-text')[:40])
    imam.click("text=الوضع التلقائي"); time.sleep(2)
    print('screen mode auto:', screen.evaluate('document.body.className'))
    print('plan banner:', imam.inner_text('#plan-banner'))
    print('guest code:', musalli.evaluate('guestCode()')); musalli.evaluate('updateLiveHealthIndicator()')
    print('musalli after end:', musalli.inner_text('#live-status-text'), '| screen:', screen.inner_text('#status-text'))
    big=[u for u in mus_reqs if 'hadith-data' in u or 'quran-data' in u]
    print('musalli big data requests:', big, '| total requests', len(mus_reqs))
    musalli.evaluate("navigateTo('knowledge')"); musalli.fill('#quran-search-input','العسر'); musalli.evaluate('searchQuranLibrary()')
    musalli.wait_for_function("document.getElementById('quran-search-result').textContent.length>10", timeout=20000)
    print('quran search:', musalli.inner_text('#quran-search-result')[:80].replace('\n',' '))
    print('daily verse:', musalli.inner_text('#quran-text')[:50])
    musalli.evaluate("document.getElementById('city-select').value='Jeddah'; onCityChange()")
    print('prayer times:', [x.inner_text() for x in musalli.query_selector_all('.prayer-row .p-time')], '| date:', musalli.inner_text('#mf-date'))
    musalli.evaluate("computeFastingDays()"); time.sleep(0.3); print('fasting:', musalli.inner_text('#fasting-content').replace('\n',' | ')[:200])
    musalli.evaluate("loadIslamicEvents()"); time.sleep(0.3); print('events:', musalli.inner_text('#events-content').replace('\n',' ')[:260])
    print('screen normal next:', screen.evaluate("document.getElementById('next-name').textContent + ' ' + document.getElementById('next-count').textContent"), '| prayers:', screen.evaluate("[...document.querySelectorAll('.p .t')].map(e=>e.textContent).join(' ')"))
    print('aladhan calls:', [u for u in mus_reqs if 'aladhan' in u])
    print('ERRORS:', errors)
    br.close()
import urllib.request
st=json.load(urllib.request.urlopen(B+'/__state'))
print('server log:', st['log'], 'listeners', st['listeners'])
print('archive keys:', list(((st['tree'].get('sessions') or {}).get('main') or {}).values())[0].keys() if st['tree'].get('sessions') else None)
print('ch/en keys:', list(st['tree']['live']['main']['ch']['en'].keys()))
