import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

export async function verifyMotionMcp() {
  const { connectKit, textOf } = await import('../test/server-helpers.mjs');
  const kit = await connectKit();
  try {
    const guide = await kit.call('video_editor', { action: 'guide' });
    assert.ok(!guide.isError, textOf(guide));
    assert.match(textOf(guide), /visual_plan/);
    const page = await kit.call('video_editor', { action: 'open_review', project: 'dandelion-motion-qa-13341' });
    assert.ok(!page.isError, textOf(page));
    const urls = page.structuredContent;
    assert.equal((await fetch(urls.review_url)).status, 200);
    assert.equal((await fetch(urls.storyboard_url)).status, 200);
    let asset;
    for (let i = 0; i < 10; i++) {
      asset = await kit.call('video_editor', { action: 'attach', project: 'dandelion-motion-qa-13341', path: fileURLToPath(new URL('../test/fixtures/speech-11s.mp4', import.meta.url)) });
      assert.ok(!asset.isError, textOf(asset));
      if (asset.structuredContent?.state !== 'running') break;
    }
    assert.ok(asset?.structuredContent?.sha256);
    assert.equal((await fetch(new URL(asset.structuredContent.asset_url, urls.review_url))).status, 200);
    let preview;
    for (let i = 0; i < 60; i++) {
      preview = await kit.call('video_editor', { action: 'sketch', project: 'dandelion-motion-qa-13341' });
      assert.ok(!preview.isError, textOf(preview));
      if (preview.structuredContent?.state !== 'running') break;
      await new Promise(r => setTimeout(r, 500));
    }
    assert.ok(preview?.content.some(c => c.type === 'image' && c.mimeType === 'image/jpeg'), 'The real scene preview must reach the MCP client as a JPEG image block.');
    console.log(JSON.stringify({ passed: true, guide: true, local_review_http: 200, local_storyboard_http: 200, attached_media_http: 200, real_preview_image: true }));
  } finally { await kit.close(); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await verifyMotionMcp();
