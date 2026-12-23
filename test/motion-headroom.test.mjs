import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { aboveHead, nativeBeat, openingTabs, scriptCues } from '../core/edit/motion-beats.mjs';
import { saveMotionStoryboard } from '../core/edit/motion-editor.mjs';
import { attachMotionAsset } from '../core/edit/motion-assets.mjs';

const track = Array.from({length:151}, (_,i) => [i / 10, .32, .45, .34, .2, 0]);
function setup(t, name) {
  const root = mkdtempSync(join(tmpdir(), 'kit-native-'));
  const dir = join(root, 'projects', name);
  mkdirSync(dir, {recursive:true});
  writeFileSync(join(dir, 'faces.json'), JSON.stringify({ track }));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  return {root, dir};
}
function boardFor(lines) {
  const beats = lines.map(([kind, said], i) => ({kind, said, at:i*2.5, idea:said, visual:said}));
  return {theme:'modern',footage:{duration:lines.length*2.5},visual_plan:{beats}};
}
test('leave forehead space throughout a moving shot, including unaged detector samples', () => {
  const line = 'This is the full line the person approved';
  const ceiling = aboveHead(track,0,2);
  const tabs = openingTabs(line, ceiling);
  assert.ok(tabs);
  assert.equal(tabs.props.lines.join(' '), line);
  assert.ok(tabs.props.y > 220 && tabs.props.weight >= 700);
  const tight = aboveHead([...track, [1,.3,.19,.3,.2]],0,2);
  assert.ok(tight < 260);
  assert.equal(openingTabs(line, tight), undefined);
  assert.equal(aboveHead([...track,[1,0,0,0,0,999]],0,2), ceiling);
  assert.equal(openingTabs('A'.repeat(25), ceiling), undefined);
});

test('native visuals follow actual words, leave the speaker full frame and stay stable on save', async t => {
  const {root,dir} = setup(t,'story');
  const board = boardFor([['text','Mark this launch date'],['object','May 12'],['diagram','Art plus code makes games'],
    ['chart','70% complete'],['text','The answer is timing'],['ui','Comment plan']]);
  const words = board.visual_plan.beats.flatMap(b => b.said.split(' ').map((text,j) => ({text,start:b.at+j*.35,end:b.at+j*.35+.3})));
  writeFileSync(join(dir,'words.json'), JSON.stringify({words}));
  const saved = await saveMotionStoryboard(root,'story',board);
  const {overlays,layouts,zooms,captionTrack} = saved.storyboard;
  assert.deepEqual(saved.direction.revision_needed, []);
  assert.deepEqual(overlays.map(o => o.piece.split('/')[1]), ['label-tabs','calendar-tear','venn-overlap','progress-ring','mark-arrow','slot-word','speech-bubbles']);
  const [,page,venn,ring,pointer,slot] = overlays;
  assert.deepEqual([page.props.from,page.props.to,page.props.tail], [12,12,'May']);
  assert.deepEqual([venn.props.a,venn.props.b,venn.props.mid],['Art','code','games']);
  assert.equal(ring.props.value,70);
  assert.ok(2 * ring.offset - ring.start >= ring.props.fill - .001);
  assert.ok(pointer.start > ring.start && pointer.end === ring.end);
  assert.equal(slot.start + .18, words.find(w => w.text==='timing').start);
  assert.deepEqual([layouts,zooms],[[],[]]);
  assert.equal(captionTrack[0].end,15);
  assert.equal((await saveMotionStoryboard(root,'story',saved.storyboard)).hash,saved.hash);
  const calm = await saveMotionStoryboard(root,'story',{...board,creative_mode:'calm'});
  assert.equal(calm.storyboard.overlays,undefined);
  assert.equal(calm.storyboard.captionTrack[0].end,15);
});

test('avoid fabricated defaults, wrong dates, false progress and a proof substitute', async t => {
  const native = (kind,said) => nativeBeat({kind,said,at:0},2.4,'modern',track);
  for (const line of ['February 30','May 2 or June 5','June 31','About a week']) assert.equal(native('object',line),undefined);
  const share = (said, text) => nativeBeat({kind:'chart',said,at:0},2.4,'modern',track,[{text,start:0}]);
  assert.equal(share('2% of replies','42% of replies'),undefined);
  assert.equal(share('$100 each','Up to $100 each'),undefined);
  assert.equal(share('£100 each','$100 each'),undefined);
  assert.equal(native('chart','$1,250 each')?.props.value, '1,250');
  assert.equal(native('object','12 days')?.props.tail,'days');
  assert.notEqual(native('chart','Up to 65% complete')?.piece,'overlays/progress-ring');
  assert.equal(native('diagram','Two skills'),undefined);
  assert.equal(native('ui','Open the dashboard'),undefined);
  assert.match(scriptCues([{text:'dashboard',start:1}])[0].action,/official source/);
  const {root} = setup(t,'demo');
  const board = boardFor([['text','Watch this'],['demo','Open the dashboard']]);
  const empty = await saveMotionStoryboard(root,'demo',board);
  assert.equal(empty.direction.ready_for_check,false);
  assert.match(empty.direction.changes.join(),/official source/);
  const file = join(root,'fixture.png');
  await sharp({create:{width:900,height:420,channels:3,background:'#088'}}).png().toFile(file);
  const {asset_url} = await attachMotionAsset(root,'demo',file);
  Object.assign(board.visual_plan.beats[1],{proof:{asset_url,focus:{cx:.5,cy:.5,w:.3,h:.35}}});
  const saved = await saveMotionStoryboard(root,'demo',board);
  assert.deepEqual(saved.direction.revision_needed,[]);
  assert.deepEqual(saved.storyboard.layouts,[]);
  const [,proof,mark,detail] = saved.storyboard.overlays;
  assert.equal(proof.props.src,asset_url);
  assert.equal(mark.piece,'overlays/mark-circle');
  assert.match(detail.props.src,/detail-/);
  assert.ok(proof.props.y + proof.props.height <= aboveHead(track,2.5,5));
});

test('lower the whole presenter briefly before a tight shot, then return to full frame', async t => {
  const {root,dir} = setup(t,'tight');
  const tight = track.map(([at]) => [at,.28,.26,.44,.26,0]);
  writeFileSync(join(dir,'faces.json'), JSON.stringify({track:tight}));
  const draft = boardFor([['text','Take note'],['object','April 3'],['talk','Save that day']]);
  const {storyboard} = await saveMotionStoryboard(root,'tight',draft);
  const [opening,page] = storyboard.overlays;
  assert.equal(opening.cutaway,undefined);
  assert.equal(page.cutaway,undefined);
  assert.deepEqual([page.start,page.end],[2.5,5]);
  const [lower,reset] = storyboard.layouts;
  assert.ok(lower.y > 0 && lower.at + lower.ramp <= page.start);
  assert.equal(lower.width / lower.height,9/16);
  assert.equal(lower.height + lower.y,1920);
  assert.equal(lower.backdrop,'blur');
  assert.deepEqual([reset.at,reset.to], [5,'full']);
  const extreme = track.map(([at]) => [at,.1,.2,.8,.65,0]);
  writeFileSync(join(dir,'faces.json'), JSON.stringify({track:extreme}));
  const fallback = await saveMotionStoryboard(root,'tight',draft);
  assert.equal(fallback.storyboard.overlays.find(o => o.start === 2.5).cutaway,true);
});

test('a calendar recognizes word or digit counts without changing the original speech', async t => {
  const {root,dir} = setup(t,'days');
  for (const [line,said] of [['four days','4 days'],['4 days','four days'],['four full days','four full days']]) {
    const draft = boardFor([['text','How long'],['object',said]]);
    const words = [{text:'How long',start:0,end:1},{text:line,start:2.5,end:4}];
    writeFileSync(join(dir,'words.json'), JSON.stringify({words}));
    const saved = await saveMotionStoryboard(root,'days',draft);
    assert.deepEqual(saved.direction.revision_needed,[]);
    const page = saved.storyboard.overlays[1];
    assert.equal(page.piece,'overlays/calendar-tear');
    assert.equal(page.props.from,4);
    assert.equal(page.props.to,4);
    assert.equal(saved.storyboard.visual_plan.beats[1].said,said);
  }
  const day = (said, text) => nativeBeat({at:0,kind:'object',said},2.5,'modern',track,[{text,start:0}]);
  assert.equal(day('24 days','twenty four days')?.props.to,24);
  for (const text of ['at least four days','twenty four days','ninety four days','four days per month']) {
    assert.equal(day('4 days',text),undefined);
  }
  assert.equal(nativeBeat({at:0,kind:'object',said:'May 2'},2.5,'modern',track,[{text:'May 22',start:0}]),undefined);
});
