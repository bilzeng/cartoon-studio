import assert from "node:assert/strict";
import test from "node:test";
import { applyReply, editContent, modelInput, outlineBatch } from "../server/writing-content.mjs";
import { priorEvidence } from "../server/writing-continuity.mjs";

function serial(count) {
  const idea = { id: "book", title: "寄存处", summary: "一家寄存处要关门了。", hook: "柜中有一封信。", appeal: "谁会来取？", chapters: [] };
  const draft = { name: "寄存处", brief: idea.summary, count, seconds: 60, style: "mystery", direction: "", messages: [], selectedId: idea.id, ideas: [idea] };
  while (idea.chapters.length < count) {
    const action = idea.chapters.length ? "extend" : "outline";
    const { first, last } = outlineBatch(draft, action);
    const chapters = Array.from({ length: last - first + 1 }, (_, i) => ({
      title: "第" + (first + i) + "次开门", summary: "整理当天的失物。", expansion: "从开柜找到失物写到关门交班。",
      ...(first + i === count ? { turn: "从等待认领到主动归还。" } : {}),
    }));
    applyReply(draft, { action }, JSON.stringify({ seriesPlan: "开始清点，寻找主人，最后归还失物。", chapters }));
  }
  return { draft, chapters: idea.chapters };
}
const payload = (draft, chapter, action = "script") => JSON.parse(modelInput(draft, action, chapter?.id).user);
const write = (draft, chapter, result) => applyReply(draft, { action: "script", chapterId: chapter.id }, JSON.stringify(result));

test("旧章按现有大纲扩写，另起一版时新全剧规划与旧版独立保存", () => {
  const { draft, chapters } = serial(3);
  const idea = draft.ideas[0];
  delete idea.seriesPlan;
  delete chapters[1].expansion;
  chapters[0].script = "他把钥匙留在门口。";
  const legacy = payload(draft, chapters[1]);
  assert.equal(legacy.上章结尾, chapters[0].script);
  assert.equal(legacy.当前章.summary, chapters[1].summary);
  assert.equal(legacy.下章预定事件, chapters[2].summary);
  assert.deepEqual(legacy.全剧章节.map(c => c.章号), [1, 2, 3]);
  const rewrite = (result) => applyReply(draft, { action: "outline" }, JSON.stringify(result));
  const newChapter = { title: "围墙", summary: "闻声停步", expansion: "从开锁声写到墙外有人回应。" };
  const old = structuredClone(draft);
  assert.throws(() => rewrite({ chapters: [newChapter] }), /阶段大纲/);
  assert.throws(() => rewrite({ seriesPlan: "相识，再会。", chapters: [{ ...newChapter, expansion: "" }] }), /扩写要点/);
  assert.deepEqual(draft, old);
  rewrite({ seriesPlan: "相识，再会。", chapters: [newChapter] });
  assert.deepEqual(idea, old.ideas[0]);
  assert.equal(JSON.parse(modelInput(draft, "extend").user).全剧阶段大纲, "相识，再会。");
  assert.equal(JSON.parse(modelInput(draft, "extend").user).上章扩写要点, newChapter.expansion);
  editContent(draft, { action: "select", id: idea.id });
  assert.equal(payload(draft, chapters[1]).全剧阶段大纲, undefined);
});

test("50章续写从选稿原文检索远期伏笔，区分前情、未来计划和其他版本", () => {
  const { draft, chapters } = serial(50);
  const secret = "青釉瓷哨留在姑妈手里，妹妹还不知道它是蓝色的。";
  for (const [i, chapter] of chapters.entries()) {
    if (i === 49) break;
    const script = "外景 铁路桥 夜\n守桥人合上记事本。\n" + (i === 1 ? secret : "拱门已经上锁。") + "\n钟楼传来第" + (i + 1) + "声。";
    write(draft, chapter, { script, facts: i === 1 ? [{ kind: "知情", quote: secret }, { kind: "事件", quote: "凭空多出一块表" }] : [] });
  }
  const final = chapters[49];
  final.summary = "妹妹终于问起青釉瓷哨的去向。";
  const expected = payload(draft, final);
  assert.equal(expected.前章正文依据.length, 49);
  assert.deepEqual(chapters[1].facts, [{ kind: "知情", quote: secret }]);
  assert.ok(expected.前章正文依据[1].原文.some((x) => x.摘录 === secret));
  assert.equal(expected.当前章.turn, final.turn);
  assert.match(expected.上章结尾, /第49声/);
  // Neither old drafts without memory metadata nor another branch get to invent or leak evidence.
  delete chapters[1].facts;
  assert.ok(payload(draft, final).前章正文依据[1].原文.some((x) => x.摘录 === secret));
  final.assets.push({ id: "a", name: "结局才揭开的匣子", type: "prop", description: "未来资产" });
  draft.ideas.push({ ...draft.ideas[0], id: "alternate", chapters: [{ ...final, script: "另一个版本的真相" }] });
  const earlier = payload(draft, chapters[1]);
  assert.equal(earlier.前章正文依据.length, 1);
  assert.doesNotMatch(JSON.stringify(earlier), /未来资产|另一个版本的真相/);
  assert.equal(payload(draft, undefined, "extend").前章正文依据.length, 49);
  assert.equal(payload(draft, undefined, "ideas").前章正文依据, undefined);
});

test("早期改稿定位跨章引用与旧稿相关句，丢弃过期证据，保留后文供作者复核", () => {
  const { draft, chapters } = serial(30);
  const source = chapters[1], later = chapters[24];
  const quote = "关宁把红蜡封条交给梁秋。", line = "梁秋从抽屉里取出那道红蜡封条。";
  write(draft, source, { script: quote, facts: [{ kind: "物件", quote }] });
  write(draft, later, { script: line, references: [
    { chapter: 2, quote, line }, { chapter: 29, quote, line }, { chapter: 2, quote, line: "杜撰的台词" },
  ] });
  chapters[26].script = "梁秋检查红蜡封条的图案。"; // saved before the reference field existed
  chapters[28].script = "候鸟在盐田边停歇。";
  const newFact = "关宁把红蜡封条投进了河里。";
  editContent(draft, { action: "script", chapterId: source.id, value: newFact });
  assert.equal(later.script, line);
  assert.deepEqual(later.continuityAlerts, [{ sourceId: source.id, reason: "引用原句已改", quote, line, revised: newFact }]);
  assert.match(chapters[26].continuityAlerts[0].line, /红蜡封条/);
  assert.equal(chapters[28].continuityAlerts, undefined);
  assert.deepEqual(source.facts, []);
  const current = payload(draft, later);
  assert.match(JSON.stringify(current.前章正文依据.find((row) => row.章号 === 2)), /投进了河里/);
  assert.doesNotMatch(JSON.stringify(current.前章正文依据.find((row) => row.章号 === 2)), /交给梁秋/);
  assert.equal(current.当前章.前情待复核[0].来源章, 2);
  assert.equal(current.当前章.前情待复核[0].同次修订的原文, newFact);
  editContent(draft, { action: "checkContinuity", chapterId: later.id });
  assert.deepEqual(later.continuityAlerts, []);
  assert.throws(() => editContent(draft, { action: "continuity", chapterId: source.id, value: { quotes: quote } }));
  editContent(draft, { action: "continuity", chapterId: source.id, value: { quotes: newFact } });
  assert.deepEqual(source.facts, [{ kind: "作者标记", quote: newFact }]);
  write(draft, source, { script: newFact, facts: [{ kind: "物件", quote: newFact }] });
  assert.deepEqual(source.facts, [{ kind: "作者标记", quote: newFact }]);
});

test("满篇幅的原文摘录有总预算，每一已写章都有可定位的证据", () => {
  const chapters = Array.from({ length: 59 }, (_, i) => ({
    script: Array.from({ length: 18 }, (_, j) => "风吹过堤坝".repeat(15) + i + "号船驶过第" + j + "盏灯。").join("\n"),
  }));
  const rows = priorEvidence(chapters, "堤坝的灯还亮着。");
  assert.equal(rows.length, 59);
  assert.deepEqual(rows.map((r) => r.章号), chapters.map((_, i) => i + 1));
  const quotes = rows.flatMap((r) => r.原文.map((q) => q.摘录));
  assert.ok(quotes.reduce((n, q) => n + q.length, 0) <= 14000);
  for (const row of rows) assert.ok(row.原文.every((q) => chapters[row.章号 - 1].script.includes(q.摘录)));
});
