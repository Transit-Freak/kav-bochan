import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = source('bochani/bot.js').split('// ---------- עיצוב')[0];
const ctx = {window:{},document:{},URLSearchParams};
vm.runInNewContext(code+'Object.assign(window,{modernPath,directKnowledge,intent});})();',ctx);
const {modernPath,directKnowledge,intent} = ctx.window;

test('old answers keep the right period and entity', () => {
  assert.equal(modernPath('bus/#30/line/line=9785'),'bus/#v1/last30/route/9785');
  assert.equal(modernPath('bus/#7/stop/st=4545'),'bus/#v1/last7/station/4545');
  const city = encodeURIComponent('תל אביב יפו');
  assert.equal(modernPath('bus/#30/city/city='+encodeURIComponent(city)),'bus/#v1/last30/town/'+city);
  assert.equal(modernPath('bus/#2026-12-01~2026-12-30-wk/overview'),'bus/#v1/20261201-20261230~wk/home/');
  for (const p of ['bus/#v1/30/home/', 'fleet/#v=1234567','live-bus/#l=190']) assert.equal(modernPath(p),p);
});
test('public line number opens a destination chooser with the requested report', () => {
  for(const [q,r] of [['תיקופים לפי יציאה','runs'], ['נסיעות קבלן','contract'],['דו קומתי','vehicle'],['זמני נסיעה','changes'],['יציאות','depart'],['עדכניות הדיווחים','fresh']]){
    assert.equal(directKnowledge('איפה רואים '+q+' בקו 190?').go, 'bus/#v1//line/?q=190&report='+r);
  }
  assert.equal(directKnowledge('איפה רואים שינויים עתידיים בקו 12א').go,'bus/changes/?q='+encodeURIComponent('12א'));
  assert.equal(directKnowledge('קישור למדד הדיוק הישן').go,'bus/classic.html');
  assert.equal(directKnowledge('קישור לחריגות בסוג הרכב לפי חברה').go,'bus/#v1//exceptions/?group=companies');
  assert.equal(directKnowledge('קישור להגדרות הרכבת הקלה').go,'account/#t=light-rail');
  assert.equal(directKnowledge('קישור לאזור האישי של כל ידע').go,'account/#t=bus');
  assert.equal(directKnowledge('כמה נסיעות קבלן היו בקו 190 אתמול?'),null);
  assert.equal(intent('מתי מגיע קו 190').go,'live-bus/#l=190');
});
test('light and heavy rail account settings are separate and all opening tabs exist', () => {
  const ctx = {KBPanels:{}};
  ctx.window = ctx;
  for(const key of ['rail','light-rail','bus'])vm.runInNewContext(source('account/panels/'+key+'.js'),ctx);
  const light=ctx.KBPanels['light-rail'].sections.flatMap(x=>x.rows);
  assert.ok(light.some(r=>r.k==='city'));
  assert.ok(!ctx.KBPanels.rail.sections.flatMap(x=>x.rows).some(r=>r.k==='city'));
  const rail = source('rail/app.js');
  for(const [tab] of light.find(r=>r.k==='tab').o)assert.ok(rail.split('const TABS = ')[1].split(';')[0].includes("'"+tab+"'"));
  assert.ok(source('account/index.html').includes('panels/light-rail.js'));
  assert.ok(source('light-rail/index.html').includes('my-place.js'));
});
