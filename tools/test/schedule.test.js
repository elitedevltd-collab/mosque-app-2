const { computeScreenMode } = require('../../js/screen-schedule.js');
const d = (h, m) => new Date(Date.UTC(2026, 11, 18, h, m));
const times = { fajr: d(2, 33), dhuhr: d(9, 20), asr: d(12, 24), maghrib: d(14, 45), isha: d(16, 15) };
const cfg = { iqama: { enabled: true, fajr: 25, dhuhr: 20, asr: 20, maghrib: 10, isha: 20 } };
const cases = [
  ['normal mid-morning', d(5, 0), cfg, null, '', false, 'normal'],
  ['adhan maghrib -> iqama', d(14, 50), cfg, null, '', false, 'iqama'],
  ['maghrib prayer', d(14, 58), cfg, null, '', false, 'prayer'],
  ['maghrib adhkar', d(15, 9), cfg, null, '', false, 'adhkar'],
  ['after adhkar normal', d(15, 20), cfg, null, '', false, 'normal'],
  ['iqama disabled', d(14, 50), { iqama: { enabled: false } }, null, '', false, 'normal'],
  ['no cfg', d(14, 50), {}, null, '', false, 'normal'],
  ['friday dhuhr skipped', d(9, 25), cfg, null, '', true, 'normal'],
  ['khutbah live wins', d(14, 50), cfg, { mode: 'prayer', until: d(15, 0).getTime() }, 'live', false, 'khutbah'],
  ['imam pressed prayer', d(10, 0), cfg, { mode: 'prayer', ts: 1, until: d(10, 12).getTime() }, 'ended', true, 'prayer'],
  ['after imam prayer -> adhkar', d(10, 15), cfg, { mode: 'prayer', ts: 1, until: d(10, 12).getTime() }, 'ended', true, 'adhkar'],
  ['after that -> normal', d(10, 30), cfg, { mode: 'prayer', ts: 1, until: d(10, 12).getTime() }, 'ended', true, 'normal'],
  ['imam auto reset', d(14, 58), cfg, { mode: 'auto', ts: 1 }, '', false, 'prayer'],
  ['adhkar 0 minutes', d(15, 9), { ...cfg, adhkarMinutes: 0 }, null, '', false, 'normal'],
];
let fail = 0;
for (const [name, now, c, ov, live, fri, exp] of cases) {
  const r = computeScreenMode(now, times, c, ov, live, fri);
  const ok = r.mode === exp; if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', name, '->', r.mode, r.prayer || '');
}
console.log(fail ? fail + ' FAILED' : 'ALL PASS');
