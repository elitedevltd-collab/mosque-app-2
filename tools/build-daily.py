"""يولّد daily.json — آية وحديث لكل يوم من السنة (حوالي 200 كيلوبايت بدل تحميل 25 ميجا عشان "آية اليوم").
التشغيل (من terminal الـ VS Code على الماك، من جذر المشروع):  python3 tools/build-daily.py
"""
import json, random
random.seed(1447)
q = json.load(open('quran-data.json', encoding='utf-8'))
h = json.load(open('hadith-data.json', encoding='utf-8'))
verses = [v for v in q['verses'] if 6 <= len(v['ar'].split()) <= 25 and v.get('en')]
hadiths = [x for x in h if 60 <= len(x['a']) <= 220 and x.get('en') and len(x['en']) < 400]
vs = random.sample(verses, 366); hs = random.sample(hadiths, 366)
out = {
  'v': [{'s': v['s'], 'a': v['a'], 'ar': v['ar'], 'en': v['en'], 'n': q['surahs'][str(v['s'])]['ar']} for v in vs],
  'h': [{'bn': x['bn'], 'i': x['i'], 'a': x['a'], 'en': x['en']} for x in hs],
}
json.dump(out, open('daily.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('daily.json written:', len(json.dumps(out, ensure_ascii=False).encode()), 'bytes')
