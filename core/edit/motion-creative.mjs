// Enforced before approval and again before rendering. Real-output QA follows it.
export function creativeProblems(storyboard) {
  const beats = storyboard.visual_plan?.beats ?? [];
  if (!beats.length) return ['Write visual_plan.beats from the actual words before choosing graphics.'];
  const problems = [];
  for (const [i, beat] of beats.entries()) {
    if (!beat.said || !beat.idea || !beat.visual || !Number.isFinite(beat.at)) problems.push(`Visual beat ${i + 1} needs said, idea, visual and at in seconds.`);
  }
  if (storyboard.creative_mode === 'calm') return problems;
  const duration = storyboard.footage?.duration ?? beats.at(-1)?.end ?? 0;
  const graphics = storyboard.overlays ?? (storyboard.shots ?? []).flatMap(s => (s.candidates ?? []).map(c => c.visual).filter(Boolean));
  if (duration >= 8 && graphics.length < 3) problems.push('Use at least three meaningful visual moments in this video. Captions and zooms alone are not enough.');
  const kinds = new Set(beats.map(b => b.kind));
  if (beats.length >= 6 && kinds.size < 3) problems.push('Use at least three visual kinds, such as text, picture and talk.');
  if (beats.length >= 4 && beats.filter(b => ['ui', 'diagram', 'chart', 'object', 'demo', 'footage'].includes(b.kind)).length < Math.ceil(beats.length / 3)) problems.push('At least a third of the beats need a picture that explains the idea, such as a diagram, chart, object, comparison or real proof.');
  if (duration >= 8 && !(graphics.some(g => g.start <= 1) || storyboard.shots?.length)) problems.push('Give the first second a designed opening, timed to the actual hook.');
  const times = [0, ...beats.map(b => b.at), duration].filter(Number.isFinite).sort((a, b) => a - b);
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] > 3.2) {
    problems.push(`Plan a new visual moment between ${times[i - 1].toFixed(1)} and ${times[i].toFixed(1)} seconds. Keep each change tied to the words.`); break;
  }
  return problems;
}

export function requireCreativePlan(storyboard) {
  const problems = creativeProblems(storyboard);
  if (problems.length) throw new Error(`This edit needs a stronger visual plan:\n${problems.join('\n')}`);
}
