"""يولّد daily.json — آية وحديث لكل يوم + مجموعة أحاديث لشاشة المسجد.
الأحاديث: بناخد **متن** الحديث بس (كلام النبي ﷺ) من غير السند، وبنستبعد أي حديث:
  • مفيهوش "قال رسول الله/النبي ﷺ" بصيغة صريحة
  • فيه حوار أو قصة بعد الكلام (قال/قالت/فقلت...) أو "بهذا الإسناد/مثله/نحوه"
  • أطول من سطرين على الشاشة
⚠️ لازم شيخ/إمام يراجع القائمة الناتجة قبل التشغيل الفعلي (ملف tools/daily-review.txt).
التشغيل (terminal الـ VS Code على الماك، من جذر المشروع): python3 tools/build-daily.py
"""
import json, random, re
random.seed(1447)
q = json.load(open('quran-data.json', encoding='utf-8'))
h = json.load(open('hadith-data.json', encoding='utf-8'))

DIAC = re.compile(r'[\u064B-\u0652\u0670\u0640\u06E1]')
def strip_with_map(s):
    out, idx = [], []
    for i, ch in enumerate(s):
        if DIAC.match(ch): continue
        out.append(ch); idx.append(i)
    return ''.join(out), idx

SAYING = re.compile(r'(?:قال|يقول)\s+(?:رسول الله|النبي)\s+صلى الله عليه وسلم\s*[:،]?\s*')
QUOTE_OPEN = re.compile(r'^[\s‏]*["«“]')
QUOTE_CLOSE = re.compile(r'["»”]')
# بدايات الأحاديث الجامعة اللي تنفع تتقرا لوحدها من غير سياق
OPENERS = ('من ', 'إن ', 'إنما ', 'إذا ', 'لا ', 'ما من ', 'المسلم ', 'المؤمن ', 'خيركم ', 'أحب ', 'كل ', 'الدين ', 'الطهور ',
           'اتق ', 'الكلمة ', 'تبسمك ', 'أفضل ', 'ليس ', 'أكمل ', 'الحياء ', 'يسروا ', 'ارحموا ', 'سبعة ', 'الصلوات ', 'بني ',
           'الإيمان ', 'أقرب ', 'ما نقصت ', 'البر ', 'مثل ', 'حق المسلم ', 'الدعاء ', 'أحب الأعمال ')
# موضوعات مش مناسبة لشاشة عامة من غير شرح — بتتستبعد (والمراجعة الشرعية بتكمّل)
AVOID = re.compile(r'بال|ذكره|استنج|الحيض|حائض|جماع|جامع|الكلب|الخنزير|الخمر|زنى|الزنا|يقتل|اقتلوا|السيف|اليهود|النصارى|المشرك|الدجال|النساء|المرأة|امرأة|عورة|الغائط|البول|نجس|يرجم|الرجم|حد |الحدود|قصاص|ضرب')
NARR = re.compile(r'قال|قالت|فقلت|قلت|فقالوا|قالوا|حدثنا|أخبرنا|بهذا الإسناد|مثله|نحوه|بمثل|يعني|\{|\}')

def matn(text):
    st, idx = strip_with_map(text)
    m = None
    for m in SAYING.finditer(st): pass          # آخر "قال رسول الله ﷺ" = الكلام نفسه
    if not m: return None
    rest = st[m.end():]
    if not QUOTE_OPEN.match(rest): return None   # لازم الكلام يبدأ بعلامة تنصيص = كلام النبي ﷺ حرفيًا
    start = m.end() + QUOTE_OPEN.match(rest).end()
    close = QUOTE_CLOSE.search(st, start)
    end = close.start() if close else len(st)
    body = st[start:end].strip(' ‏.،:')
    if not (30 <= len(body) <= 160): return None
    if not body.startswith(OPENERS): return None
    if NARR.search(body) or AVOID.search(body): return None
    o_start = idx[start]; o_end = idx[end] if end < len(idx) else len(text)
    orig = text[o_start:o_end].strip(' "«»“”‏.،:').replace('صلى الله عليه وسلم', 'ﷺ')
    return re.sub(r'\s+', ' ', orig)

pool = []
for x in h:
    mt = matn(x['a'])
    if mt: pool.append({'bn': x['bn'], 'i': x['i'], 'a': mt})
seen, uniq = set(), []
for p in pool:
    k = DIAC.sub('', p['a'])[:60]
    if k in seen: continue
    seen.add(k); uniq.append(p)
print('matn candidates:', len(pool), 'unique:', len(uniq))

verses = [v for v in q['verses'] if 6 <= len(v['ar'].split()) <= 25 and v.get('en')]
vs = random.sample(verses, 366)
hs = random.sample(uniq, min(366, len(uniq)))
out = {
  'v': [{'s': v['s'], 'a': v['a'], 'ar': v['ar'], 'en': v['en'], 'n': q['surahs'][str(v['s'])]['ar']} for v in vs],
  'h': [{'bn': x['bn'], 'i': x['i'], 'a': x['a']} for x in hs],
}
json.dump(out, open('daily.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
with open('tools/daily-review.txt', 'w', encoding='utf-8') as f:
    f.write('قائمة أحاديث الشاشة — للمراجعة الشرعية قبل التشغيل\n\n')
    for n, x in enumerate(out['h'], 1): f.write(f"{n}. «{x['a']}» — {x['bn']} ({x['i']})\n")
print('daily.json written:', len(json.dumps(out, ensure_ascii=False).encode()), 'bytes;', len(out['h']), 'hadiths')
