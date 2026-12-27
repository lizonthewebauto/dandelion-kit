import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deskCheckUpdate } from '../core/desk/speech-check.mjs';
import { deskRelease } from '../core/desk/desk.mjs';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const python = process.platform === 'win32' ? 'python' : 'python3';
const skip = spawnSync(python, ['--version']).status !== 0 && 'Optional motion runtime is absent';
const script = fileURLToPath(new URL('../core/edit/speech_review.py', import.meta.url));
const timed = text => text.split(' ').map((w, i) => [w, i * .2, (i + 1) * .2]);
function issue(captions, heard) {
  const track = x => typeof x === 'string' ? timed(x) : x;
  const check = spawnSync(python, ['-I', '-X', 'utf8', script], {
    input: JSON.stringify({ captions: track(captions), heard: track(heard) }), encoding: 'utf8', timeout: 5000,
  });
  assert.equal(check.status, 0, check.stderr);
  return JSON.parse(check.stdout).issue;
}

test('spoken numbers, exact units and known word breaks with local context', { skip }, () => {
  for (const [a, b] of [
    ['42% of replies', 'forty two percent of replies'], ['42% of replies', '42 % of replies'],
    ['42% of replies', 'forty-two percent of replies'], ['$8,000 a month', 'eight thousand a month'],
    ['$8,000 a month', '8 ,000 a month'], ['$8,000', 'eight thousand dollars'],
    ['It costs $8,000', 'It costs 8 ,000.'], ['eight thousand dollars', '$8,000'],
    ['4 full days', 'four full days'], ['80001', 'eighty thousand one'],
    ['a lot of time', 'alot of time'], ['please use this website', 'please use this web site'],
    ['I can not go', 'I cannot go'], ['No', 'no.'], ['12.5%', '12.5 percent'],
  ]) assert.equal(issue(a, b), null, a + ' / ' + b);
});

test('one wrong amount, unit, missing or altered word is enough to hold', { skip }, () => {
  for (const [a, b] of [
    ['4 full days', '5 full days'], ['80000 a month', '80001 a month'],
    ['$8,000 a month', 'eighty thousand a month'], ['$8,000', '€8,000'],
    ['42% of replies', '42 of replies'], ['42.5%', '425%'], ['-42%', '42%'],
    ['$8,000', '8 ,001'], ['$8,000', '8 000'], ['.42', '42'], ['8000', '8000 dollars'],
    ['It costs $8,000', 'It costs 8 ,001.'], ['8000 dollars', '8000'],
    ['4 2', '42'], ['042', '42'], ['forty two days', 'forty three days'],
    ['over one year', 'one year'], ['I can not go', 'I can go'], ['one day', 'one day more'],
    ['hold on', 'hold hold on'], ['1 to 4', '4 to 1'], ['a lot', 'alot'],
    ['this is nowhere', 'this is no where'], ['a therapist', 'a the rapist'],
    ['payments', 'payment'], ['no refunds', 'now refunds'], ['one word', ''],
    ['a lot of time', 'alot of money'], ['42%', '42 dollars'], ['pay $8,000', 'pay $8,001'],
    ['ha '.repeat(40) + 'here', 'ha '.repeat(40) + 'there'],
  ]) assert.ok(issue(a,b), a + ' / ' + b);
});

test('do not stitch across pauses, shift clocks or infer missing audio', { skip }, () => {
  assert.ok(issue('a lot of time', [['a',0,.1],['lot',.55,.6],['of',.6,.7],['time',.8,1]]));
  assert.ok(issue('42%', [['forty',0,.1],['two',.5,.6],['percent',.6,.7]]));
  assert.ok(issue('42%', [['42%',1,1.2]]));
  assert.ok(issue('test', [['test',.4,.1]]));
  assert.ok(issue('test', []));
});

test('Desk setup preserves an unknown listener and leaves other downloads alone', () => {
  const app = mkdtempSync(join(tmpdir(), 'speech-check-'));
  try {
    mkdirSync(join(app,'pipeline'));
    const file = join(app,'pipeline','qa.py');
    writeFileSync(file, '# my changes');
    assert.throws(() => deskCheckUpdate(app,deskRelease()), /local changes/);
    assert.equal(deskCheckUpdate(app,{sha256:'another'}), null);
    assert.equal(readFileSync(file,'utf8'), '# my changes');
  } finally { rmSync(app, {recursive:true, force:true}); }
});
