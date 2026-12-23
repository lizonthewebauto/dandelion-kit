// Native pieces for spoken claims. The person or host still supplies the meaning
// of each beat. Leave ambiguous lines alone instead of inventing a comparison.
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const clean = text => text.trim().replace(/[.!?,;:]+$/, '');
function spokenNumbers(line) {
  return [...line.matchAll(/(?:^|\s)((?:[$£€])?)(\d+(?:,\d{3})*(?:\.\d+)?)(%?)(?=$|\s|[.!?,;:](?:\s|$))/g)];
}

const months = 'January February March April May June July August September October November December'.split(' ');
const monthOf = text => months.findIndex(name => name.toLowerCase() === text.toLowerCase());

// Match the day count only. Keep the transcript and caption words intact.
const counts = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
export function calendarWords(text) {
  return String(text).replace(/\b(?:(twenty|thirty)[ -])?([a-z]+)(?=\s+(?:full\s+)?days?\b)/gi,
    (phrase, tens, word) => {
      const n = counts.indexOf(word.toLowerCase()) + 1;
      if (!tens) return String(n || word);
      if (!n || n > 9) return phrase;
      return String((tens.toLowerCase() === 'twenty' ? 20 : 30) + n);
    });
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
    else if (/^days?$/i.test(text)) action = 'Show a clear day count on the calendar. Keep any limit and time period attached.';
    else if (monthOf(text) >= 0 && /^\d/.test(words[i + 1]?.text)) action = 'Show the spoken date on a calendar. Check the day against the source.';
    else if (/^(plus|overlap|combine)$/i.test(text)) action = 'Show how the two parts fit together. Label only what the speaker names.';
    else if (/^(answer|secret|result)$/i.test(text)) action = 'Reveal the answer when the speaker says it.';
    else if (/^(watch|look|tap|click|select|open|website|screenshot|dashboard)$/i.test(text)) action = 'Invite a real screenshot or clip. Verify the supplied or official source before attaching it. Show the exact detail. Never draw a fake result.';
    if (action) cues.push({ at: w.start, words: nearby, action });
  }
  return cues;
}

// The tracker reports a face rectangle, not the top of the head. Use the
// player's extra 30% for hair, plus space for the shadow, across the whole beat.
export function aboveHead(track, start, end) {
  let bottom = Infinity;
  for (const [t, , y, , h, age = 0] of track ?? []) {
    if (t >= start - .3 && t <= end + .3 && age <= .2) bottom = Math.min(bottom, Math.floor((y - .3 * h) * 1920) - 24);
  }
  return bottom;
}

export function openingTabs(phrase, ceiling) {
  const lines = [];
  for (const word of phrase.trim().split(/\s+/)) {
    if (!word || word.length > 22) return;
    if (lines.length && lines.at(-1).length + word.length < 22) lines[lines.length - 1] += ' ' + word;
    else lines.push(word);
  }
  if (lines.length > 3) return;
  const size = Math.min(72, Math.floor((ceiling - 232) / lines.length / 1.45));
  if (size < 46) return;
  return { piece: 'overlays/label-tabs', dandelion_title: true, dandelion_auto: true,
    props: { lines, y: 230 + size * .725, size, pitch: 1.45, weight: 800, fill: '#FFFFFF', color: '#141418' } };
}

// Shared pieces below live in the pinned library. Never supply the stock example values.
export function nativeBeat(beat, end, theme, track, words = []) {
  const start = beat.at, duration = end - start;
  if (duration < .95 || typeof beat.said !== 'string' || !beat.said || beat.proof || beat.piece || beat.kind === 'talk') return;
  const line = clean(beat.said);
  const ceiling = aboveHead(track, start, end);
  const overlay = (name, props, bottom) => {
    if (ceiling < bottom) return;
    return { piece: 'overlays/' + name, start, end, props, dandelion_auto: true, dandelion_native: true };
  };
  if (beat.kind === 'object' && duration >= 1.6) {
    const days = calendarWords(line).match(/^([1-9]|[12]\d|3[01]) ((?:full )?days?)$/i);
    const date = line.match(/^(?:on )?([a-z]+) ([1-9]|[12]\d|3[01])(?:st|nd|rd|th)?$/i);
    const month = date ? monthOf(date[1]) : -1;
    const day = Number(days?.[1] ?? date?.[2]);
    if (!days && (month < 0 || day > [31,29,31,30,31,30,31,31,30,31,30,31][month])) return;
    if (words.length) {
      const heard = words.filter(w => w.start >= start - .1 && w.start < end).map(w => clean(w.text)).join(' ');
      // A count alone cannot stand in for a minimum, a range or a recurring commitment.
      if (days && calendarWords(heard).toLowerCase() !== calendarWords(line).toLowerCase()) return;
      if (date && !(' ' + heard.toLowerCase() + ' ').includes(' ' + line.toLowerCase() + ' ')) return;
    }
    // One dated sheet, never a countdown. Skip the part of the entrance
    // that would pass across the face. Use the large caption for the month.
    const page = overlay('calendar-tear', { x:540, y:315, w:640, h:570, from:day, to:day, month:'', tail:days?.[2] ?? date[1] }, 690);
    if (page) return { ...page, offset:.27, region:{x:216, y:220, width:648, height:1152} };
  }
  if (beat.kind === 'chart' && duration >= 1.6) {
    const data = spokenNumbers(line);
    if (data.length !== 1) return;
    const [whole, prefix, raw, suffix] = data[0];
    const value = Number(raw.replace(/,/g, ''));
    // A subtitle fragment like "2%" must never match a spoken "42%".
    // Keep the speaker's currency and any limit immediately before the amount.
    if (words.length) {
      const heard = words.filter(w => w.start >= start - .65 && w.start < end + .15).map(w => w.text).join(' ');
      const supported = spokenNumbers(heard).some(m => {
        if (m[0].trim().replace(/,/g, '') !== whole.trim().replace(/,/g, '')) return false;
        const limit = heard.slice(0,m.index).match(/\b(up to|at least|under|over|about|nearly)$/i)?.[0];
        return !limit || line.toLowerCase().includes(limit.toLowerCase());
      });
      if (!supported) return;
    }
    const phrase = line.match(/^(up to|at least|under|over|about|nearly)\s+/i)?.[0] ?? '';
    const label = clean(line.slice(phrase.length).replace(whole.trim(), '').replace(/\s+/g, ' '));
    // No silent rounding, invented baseline, missing qualifier or orphaned unit.
    if (!label || label.length > 27 || !Number.isFinite(value) || whole.trim().length + phrase.length > 9 || (prefix && suffix) ||
        (suffix && value > 100) || /[<>±~+\-]|\b(?:between|from|or|to over)\b/i.test(line)) return;
    if (/^\d+% (?:complete|done|finished|full)$/i.test(line)) {
      // The ring binds the number and fill to the same clock. Seek past the
      // count on frame one. Native cue = start-offset, clock = elapsed+offset.
      const ring = overlay('progress-ring', { x:540, y:412, r:148, thickness:22, value, suffix, label, fill:Math.min(1.2, duration - .55) }, 708);
      if (ring) return { ...ring, offset:(start + ring.props.fill) / 2 };
    }
    // Literal amounts retain the exact punctuation while the accent bar animates.
    // A percentage needs the numeric value for a proportional bar. Skip its count.
    const card = overlay('stat-card', { value:suffix ? value : raw, prefix: phrase + prefix, suffix, decimals: raw.split('.')[1]?.length ?? 0, label, x: 120, y: 230, w: 840 }, 600);
    return card && { ...card, offset:suffix ? 1.36 : .22 };
  }
  if (beat.kind === 'diagram' && duration >= 1.6) {
    // Only show an intersection when the speaker actually names both inputs and the result.
    const pair = line.match(/^([\p{L}]{1,5}) (?:plus|and) ([\p{L}]{1,5}) (?:make|makes|equals) ([\p{L}]{1,5})$/iu);
    if (pair && !beat.steps && duration >= 1.95) {
      const venn = overlay('venn-overlap', { x:540, y:432, r:192, a:pair[1], b:pair[2], mid:pair[3] }, 632);
      if (venn) return { ...venn, offset:Math.max(0, (start - .1) / 2) };
    }
    // A series explicitly supplied in order, or a short comma separated sequence.
    const steps = beat.steps ?? line.split(/,\s+|\s+then\s+/i).map(clean);
    if (!Array.isArray(steps) || steps.length < 2 || steps.length > 4 ||
        steps.some(s => typeof s !== 'string' || !plain(s) || s.length > 8) ||
        plain(steps.join('')) !== plain(line.replace(/\bthen\b/gi, ''))) return;
    // The shared staircase draws 20px counters that cannot pass the phone type check.
    // Use the theme's legible build. Leave unfamiliar styles to the author.
    const gap = Math.min(.72, (duration - .8) / (steps.length - 1));
    if (theme === 'modern') return overlay('list', {
      items: steps, numbered: false, x: 124, y: 236, size: 66, step: gap,
    }, 236 + steps.length * 90);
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
      return overlay('ui-checklist', {items, title: '', x: 92, y: 236, w: 820, size: 44, hand: false, strike: false}, 300 + items.length * 97);
    }
  }
  if (beat.kind === 'ui') {
    const call = line.match(/^(?:please\s+)?(comment|type|reply)\s+["“]?([\p{L}\p{N}_]{2,16})["”]?(?:\s+below)?$/iu);
    if (!call || /^(below|here|the|with|now|that|it)$/i.test(call[2])) return;
    return overlay('speech-bubbles', { lines: [{ text: line, side: 'right', at: 0, mark: call[2] }], size: 54, top: 248, max: 700, label: '', kicker: '' }, 540);
  }
  if (beat.kind === 'text' && theme === 'modern') {
    const reveal = line.match(/^(?:the )?(?:answer|result|key|word|secret) is ([\p{L}\p{N}]{2,12})$/iu);
    if (reveal && duration >= 1.5 && (!beat.label || plain(beat.label) === plain(reveal[1]))) {
      const cue = words.find(w => w.start >= start && w.start < end && plain(w.text) === plain(reveal[1]));
      const at = cue ? Math.max(start, cue.start - .18) : start;
      if (end - at < 1.15) return;
      const slot = overlay('slot-word', {word:reveal[1], y:324, size:114, sub:''}, 411);
      if (slot) return { ...slot, start:at, dandelion_beat:start };
    }
    const word = beat.label || line;
    if (/^[\p{L}\p{N}]{2,12}$/u.test(word) && line.split(/\s+/).some(w => plain(w) === plain(word))) {
      return overlay('big-word', { word, y: 322, size: 158, width: 815, order: 'left', step: .045, kicker: '' }, 432);
    }
  }
}

// Lower the intact 9:16 frame just far enough for this illustration. Leave
// the bottom caption band clear of the chin even as the speaker moves.
export function roomForIllustration(beat, end, theme, track, words, canMove) {
  if (beat.at < 2 || !['object', 'diagram', 'chart'].includes(beat.kind)) return;
  const art = nativeBeat(beat, end, theme, [], words);
  if (!art || !['calendar-tear','venn-overlap','progress-ring','stat-card'].includes(art.piece.split('/')[1])) return;
  const ceiling = aboveHead(track, beat.at, end);
  const need = { 'calendar-tear':690, 'venn-overlap':632, 'progress-ring':708, 'stat-card':600 }[art.piece.split('/')[1]];
  const y = Math.ceil(1920 * (need - ceiling) / (1920 - ceiling));
  const scale = 1 - y / 1920;
  const fits = canMove && y > 0 && scale >= .7 && !track?.some(([t, , top, , h, age = 0]) =>
    t >= beat.at - .3 && t <= end + .3 && age <= .2 && y + (top + 1.1 * h) * scale * 1920 > 1495);
  if (fits) {
    const width = 1080 * scale;
    return { art, layout: { to:'full', x:(1080 - width) / 2, y, width, height:1920-y, focus:0, backdrop:'blur' } };
  }
  // A cutaway is the last resort. An explicit portrait region avoids the
  // player's default square box shrinking the lettering.
  return { art: { ...art, cutaway:true, region:{ x:0, y:0, width:1080, height:1920 },
    props:{ ...art.props, y:art.piece === 'overlays/stat-card' ? 530 : 680 } } };
}

// Move the pointer instead of changing the claim. Keep it out of long labels.
export function percentagePointer(layer) {
  if (layer.props.suffix !== '%') return;
  const ring = layer.piece === 'overlays/progress-ring';
  if (!ring && (layer.props.prefix || String(layer.props.value).length > 4)) return;
  const y = layer.props.y + (ring ? 0 : 106);
  return { piece:'overlays/mark-arrow', dandelion_auto:true, start:layer.start + .45, end:layer.end, sound:null,
    props:{ x1:900, y1:y-38, x2:ring ? 720 : 558, y2:y, width:27, travel:92, nudge:9 } };
}
