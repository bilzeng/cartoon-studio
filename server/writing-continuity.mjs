// Memory is scoped to one outline version. Its evidence always comes from the current script.
const factKinds = new Set(["事件", "知情", "关系", "物件", "时间", "伏笔", "回收", "作者标记"]);
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
const stop = new Set("一个 自己 什么 没有 这个 那个 他们 她们 我们 你们 这里 那里 已经 于是 然后 还是 开始 看到 看着 起来 知道 发现 镜头 出租屋 特写 内景 外景 the and that with".split(" "));
const budget = 14000;
const quoteLimit = 160;

function words(text) {
  const result = new Set();
  for (const { segment, isWordLike } of segmenter.segment(text.toLowerCase())) {
    if (isWordLike && segment.length > 1 && !stop.has(segment)) result.add(segment);
  }
  // Segmentation often splits invented Chinese names and props into single characters.
  for (const run of text.match(/\p{Script=Han}{4,}/gu) || []) {
    for (let i = 0; i <= run.length - 4; i++) result.add(run.slice(i, i + 4));
  }
  return result;
}

function passages(text) {
  const lines = text.match(/[^\r\n。！？!?]+[。！？!?]*[”」』]?/gu) || [];
  const parts = [];
  for (const line of lines) {
    for (let i = 0; i < line.length; i += quoteLimit) {
      const quote = line.slice(i, i + quoteLimit).trim();
      if (quote) parts.push(quote);
    }
  }
  return [...new Set(parts)];
}

function verifiedQuote(script, quote) {
  return typeof quote === "string" && quote.trim().length >= 2 && quote.length <= quoteLimit &&
    !/[\r\n]/u.test(quote) && script.includes(quote.trim());
}

export function scriptFacts(script, proposed) {
  const unique = new Map();
  for (const item of Array.isArray(proposed) ? proposed : []) {
    if (!verifiedQuote(script, item?.quote)) continue;
    const quote = item.quote.trim();
    if (!unique.has(quote)) unique.set(quote, { kind: factKinds.has(item.kind) ? item.kind : "事件", quote });
    if (unique.size === 8) break;
  }
  return [...unique.values()];
}

export function scriptReferences(chapters, current, script, proposed) {
  const refs = [];
  for (const item of Array.isArray(proposed) ? proposed : []) {
    if (!Number.isInteger(item?.chapter) || item.chapter < 1 || item.chapter > chapters.indexOf(current)) continue;
    const source = chapters[item.chapter - 1];
    if (!verifiedQuote(source.script || "", item.quote) || !verifiedQuote(script, item.line)) continue;
    const ref = { sourceId: source.id, quote: item.quote.trim(), line: item.line.trim() };
    if (!refs.some((r) => r.sourceId === ref.sourceId && r.quote === ref.quote && r.line === ref.line)) refs.push(ref);
    if (refs.length === 8) break;
  }
  return refs;
}

function overlap(tokens, focus) {
  let score = 0;
  for (const word of tokens) if (focus.has(word)) score += 1;
  return score;
}

// Reserve space for each written chapter first. Use the rest for relevant quotes, including legacy prose.
export function priorEvidence(chapters, query) {
  const focus = words(query.slice(0, 6000));
  const rows = [];
  const extra = [];
  let remaining = budget;
  for (const [i, chapter] of chapters.entries()) {
    if (!chapter.script) continue;
    const facts = new Map(scriptFacts(chapter.script, chapter.facts).map((f) => [f.quote, f.kind]));
    const quotes = [...new Set([...facts.keys(), ...passages(chapter.script)])];
    const scored = quotes.map((quote, order) => ({
      quote, order, kind: facts.get(quote) || "正文", score: overlap(words(quote), focus) * 3 + (facts.has(quote) ? 2 : 0),
    })).sort((a, b) => b.score - a.score || a.order - b.order);
    if (!scored.length) continue;
    const row = { 章号: i + 1, 待复核: chapter.continuityAlerts?.length ? true : undefined, 原文: [] };
    const add = (item) => {
      row.原文.push({ 类别: item.kind, 摘录: item.quote });
      remaining -= item.quote.length;
    };
    add(scored[0]);
    rows.push(row);
    scored.slice(1, 8).forEach((item, rank) => extra.push({ item, add, rank, chapter: i }));
  }
  extra.sort((a, b) => b.item.score - a.item.score || a.rank - b.rank || b.chapter - a.chapter);
  for (const { item, add } of extra) if (remaining >= item.quote.length) add(item);
  for (const row of rows) {
    const script = chapters[row.章号 - 1].script;
    row.原文.sort((a, b) => script.indexOf(a.摘录) - script.indexOf(b.摘录));
  }
  return rows;
}

function relatedLine(lines, changedWords) {
  let best = 1, result;
  for (const line of lines) {
    const score = overlap(words(line), changedWords);
    if (score > best) {
      best = score;
      result = line;
    }
  }
  return result;
}

// A removed explicit citation is stronger evidence than a shared subject in legacy scripts.
export function flagLaterChapters(chapters, source, previous, updated, firstScript = false) {
  if (previous === updated) return;
  const before = passages(previous);
  const after = passages(updated);
  const added = after.filter((p) => !previous.includes(p));
  const changed = [...before.filter((p) => !updated.includes(p)), ...added];
  if (!changed.length) changed.push(...after.filter((p, i) => before[i] !== p));
  if (!changed.length) return;
  const changedWords = new Set(changed.flatMap((quote) => [...words(quote)]));
  const revised = added.length === 1 ? added[0] : undefined;
  const index = chapters.indexOf(source);
  for (let i = index + 1; i < chapters.length; i++) {
    const later = chapters[i];
    if (firstScript && !later.script) continue;
    const existing = (later.continuityAlerts || []).filter((a) => a.sourceId === source.id);
    const alerts = existing.filter((a) => a.quote && !updated.includes(a.quote));
    for (const ref of later.references || []) {
      if (ref.sourceId !== source.id || !later.script?.includes(ref.line) || !previous.includes(ref.quote) ||
          updated.includes(ref.quote) || alerts.some((a) => a.quote === ref.quote && a.line === ref.line)) continue;
      alerts.push({ sourceId: source.id, reason: "引用原句已改", line: ref.line, quote: ref.quote, revised });
    }
    if (!alerts.length && !existing.some((a) => a.quote && updated.includes(a.quote))) {
      const lines = passages(later.script || later.summary || "");
      const line = relatedLine(lines, changedWords);
      if (line) alerts.push({ sourceId: source.id, reason: "涉及相同人物或线索", line, revised });
      else if (i === index + 1 && before.at(-1) !== after.at(-1) && lines.length)
        alerts.push({ sourceId: source.id, reason: "前一章结尾有变", line: lines[0], revised });
      else continue; // Keep any previously flagged excerpt until the author checks it.
    }
    later.continuityAlerts = [...(later.continuityAlerts || []).filter((a) => a.sourceId !== source.id), ...alerts];
  }
}
