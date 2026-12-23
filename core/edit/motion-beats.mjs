// Native pieces for spoken claims. The person or host still supplies the meaning
// of each beat. Leave ambiguous lines alone instead of inventing a comparison.
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const clean = text => text.trim().replace(/[.!?,;:]+$/, '');
function spokenNumbers(line) {
  return [...line.matchAll(/(?:^|\s)((?:[$£€])?)(\d+(?:,\d{3})*(?:\.\d+)?)(%?)(?=$|\s|[.!?,;:](?:\s|$))/g)];
}

export function scriptCues(words) {
  const cues = [];
  for (const [i, w] of words.entries()) {
    const text = clean(w.text);
    const nearby = words.slice(Math.max(0, i - 4), i + 5).map(t => t.text).join(' ');
    let action;
    if (/^[$£€]\d|^\d[\d,.]*%$/.test(text)) action = 'Reveal the value with its unit and limits. Compare against a marked source detail.';
    else if (/^(comment|reply|type)$/i.test(text)) action = 'Show the exact keyword being entered. Keep the final instruction readable.';
    else if (/^(before|versus|instead|after)$/i.test(text)) action = 'Compare the same subject on both sides. Hold the result, then return to the speaker.';
    else if (/^(first|next|finally|second|third)$/i.test(text)) action = 'Build the next step on the last one. Do not restart a title card.';
    else if (/^(watch|look|tap|click|select|open)$/i.test(text)) action = 'Show the action on real footage or a clearly illustrated control. Use a close detail for the result.';
    if (action) cues.push({ at: w.start, words: nearby, action });
  }
  return cues;
}

function topClear(track, start, end, height) {
  return !track?.some(([t, , y, , , age]) => t >= start - .1 && t <= end + .1 && age < 1 && y * 1920 < height + 205);
}

// Shared pieces below live in the pinned library. Never supply the stock example values.
export function nativeBeat(beat, end, theme, track, words = []) {
  const start = beat.at, duration = end - start;
  if (duration < .95 || typeof beat.said !== 'string' || !beat.said || beat.proof || beat.piece || beat.kind === 'talk') return;
  const line = clean(beat.said);
  const overlay = (name, props, height) => {
    if (!topClear(track, start, end, height)) return;
    return { piece: 'overlays/' + name, start, end, props, dandelion_auto: true, dandelion_native: true };
  };
  if (beat.kind === 'chart' && duration >= 1.6) {
    const data = spokenNumbers(line);
    if (data.length !== 1) return;
    const [whole, prefix, raw, suffix] = data[0];
    const value = Number(raw.replace(/,/g, ''));
    const phrase = line.match(/^(up to|at least|under|over|about|nearly)\s+/i)?.[0] ?? '';
    const label = clean(line.slice(phrase.length).replace(whole.trim(), '').replace(/\s+/g, ' '));
    // No silent rounding, invented baseline, missing qualifier or orphaned unit.
    if (!label || label.length > 27 || !Number.isFinite(value) || whole.trim().length + phrase.length > 9 || (prefix && suffix) ||
        (suffix && value > 100) || /[<>±~+\-]|\b(?:between|from|or|to over)\b/i.test(line)) return;
    return overlay('stat-card', { value, prefix: phrase + prefix, suffix, decimals: raw.split('.')[1]?.length ?? 0, label, x: 110, y: 202, w: 818 }, 380);
  }
  if (beat.kind === 'diagram' && duration >= 1.6) {
    // A series explicitly supplied in order, or a short comma separated sequence.
    const steps = beat.steps ?? line.split(/,\s+|\s+then\s+/i).map(clean);
    if (!Array.isArray(steps) || steps.length < 2 || steps.length > 4 ||
        steps.some(s => typeof s !== 'string' || !plain(s) || s.length > 8) ||
        plain(steps.join('')) !== plain(line.replace(/\bthen\b/gi, ''))) return;
    // The shared staircase draws 20px counters that cannot pass the phone type check.
    // Use the theme's legible build. Leave unfamiliar styles to the author.
    const gap = Math.min(.72, (duration - .8) / (steps.length - 1));
    if (theme === 'modern') return overlay('list', {
      items: steps, numbered: false, x: 124, y: 210, size: 66, step: gap,
    }, steps.length * 90);
    if (theme === 'fashion') {
      const spoken = words.filter(w => w.start >= start - .15 && w.start < end);
      let next = 0;
      const items = steps.map((label, i) => {
        const index = spoken.findIndex((w, j) => j >= next && plain(w.text) === plain(label));
        if (index >= 0) next = index + 1;
        const at = index < 0 ? .15 + i * gap : Math.max(.1, spoken[index].start - start);
        return { label, at };
      });
      if (items.some((item, i) => item.at > duration - .35 || (i && item.at <= items[i - 1].at))) return;
      return overlay('ui-checklist', {items, title: '', x: 92, y: 204, w: 820, size: 44, hand: false, strike: false}, 64 + items.length * 97);
    }
  }
  if (beat.kind === 'ui') {
    const call = line.match(/^(?:please\s+)?(comment|type|reply)\s+["“]?([\p{L}\p{N}_]{2,16})["”]?(?:\s+below)?$/iu);
    if (!call || /^(below|here|the|with|now|that|it)$/i.test(call[2])) return;
    return overlay('speech-bubbles', { lines: [{ text: line, side: 'right', at: 0, mark: call[2] }], size: 54, top: 205, max: 700, label: '', kicker: '' }, 280);
  }
  if (beat.kind === 'text' && theme === 'modern') {
    const word = beat.label || line;
    if (/^[\p{L}\p{N}]{2,12}$/u.test(word) && line.split(/\s+/).some(w => plain(w) === plain(word))) {
      return overlay('big-word', { word, y: 322, size: 158, width: 815, order: 'left', step: .045, kicker: '' }, 232);
    }
  }
}
