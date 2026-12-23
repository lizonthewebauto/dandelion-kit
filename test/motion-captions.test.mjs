import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionProblems, prepareCaptions } from '../core/edit/motion-captions.mjs';
import { requireCreativePlan } from '../core/edit/motion-creative.mjs';

const steady = { theme:'fashion', style:'outline-pop', profile:false };
test('spoken footage keeps captions across a hidden cutaway even with a saved style', async () => {
  for (const style of [{ captions:{ future:'hide' }, colors:{ ink:'#000000' } }, 'profile', undefined]) {
    const board = { theme:'modern', footage:{duration:5}, style, creative_mode:'calm', captions:'ink-tab',
      captionTrack:[{start:1,end:3,hide:true}] };
    assert.throws(() => requireCreativePlan(board), /visible captions/);
    await prepareCaptions('.', board);
    assert.deepEqual(board.captionTrack, [{start:0,end:5,...steady}]);
    assert.deepEqual(board.style, style);
    const saved = structuredClone(board);
    await prepareCaptions('.', board);
    assert.deepEqual(board, saved);
  }
});

test('a placed phrase keeps its native style, with continuous coverage on both sides', async () => {
  const placed = { start:1, end:3, dy:-90, style:'block' };
  const board = { theme:'modern', footage:{duration:4}, style:'profile', captionTrack:[{...placed, hide:true}] };
  await prepareCaptions('.', board);
  assert.deepEqual(board.captionTrack.sort((a,b) => a.start-b.start), [
    {start:0,end:1,...steady}, {...placed,profile:false}, {start:3,end:4,...steady},
  ]);
});

test('narrated shots get captions without adding words to a silent project', async () => {
  const empty = { noVoice:true, footage:{duration:3} };
  await prepareCaptions('.', empty);
  assert.deepEqual(empty, { noVoice:true, footage:{duration:3} });
  const board = { theme:'modern', shots:[{ narration:'One quick tip.' }], style:{captions:{},grade:{contrast:.1}} };
  await prepareCaptions('.', board);
  assert.deepEqual(board, { theme:'modern', shots:board.shots, style:{grade:{contrast:.1}}, captions:'block', lead:0 });
  assert.deepEqual(captionProblems({words:[]}), []);
  assert.match(captionProblems({words:[]}, true).join(), /timed words/);
});

function sample() {
  const words = [['A',0,.1],['tip.',.3,.5],['Comment!',1.2,1.3]];
  const frames = Array.from({length:13}, (_, i) => ({
    t:i/10, hidden:false, cutaway:i>=2 && i<=4,
    caption:{text:i < 3 ? 'A' : i === 12 ? 'COMMENT' : 'tip',font:80,runs:[{}],rect:[100,1200,880,1310]},
    texts: /** @type {any[]} */ ([]),
  }));
  return {W:1080,H:1920,fps:10,captions:true,words,frames};
}
test('every sampled spoken frame and short pause counts, including first/last words and cutaways', () => {
  const good = sample();
  for (let i=5; i<12; i++) good.frames[i].hidden=true;
  assert.deepEqual(captionProblems(good), []);
  for (const i of [0,1,2,3,4,12]) {
    const layout = sample();
    layout.frames[i].hidden = true;
    assert.match(captionProblems(layout).join(), /Caption missing/);
  }
  const wrong = sample();
  wrong.frames[0].caption.text = 'Start';
  assert.match(captionProblems(wrong).join(), /out of sync/);
  const truncated = sample();
  truncated.frames.pop();
  assert.match(captionProblems(truncated).join(), /cut off/);
  const missing = sample();
  missing.frames.splice(2, 1);
  assert.match(captionProblems(missing).join(), /Missing caption frames/);
});
test('a graphic cannot swallow, shrink, cover or push a spoken line into the phone controls', () => {
  const layout = sample();
  layout.frames[1].caption.runs = [];
  layout.frames[2].caption.font = 20;
  layout.frames[3].caption.rect[2] = 1070;
  layout.frames[4].texts.push(['chart','Result',70,[250,1200,550,1300]]);
  const issues = captionProblems(layout).join();
  for (const error of [/missing/,/too small/,/safe zone/,/covering graphic/]) assert.match(issues, error);
});
