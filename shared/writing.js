import { makeId, makeNode } from "./studio.js";
import { referenceTypes } from "./storyboard.js";
import { genreGroups } from "./writer-genres.js";

export const writers = {
  ...Object.fromEntries(
    Object.entries(genreGroups).flatMap(([group, presets]) =>
      Object.entries(presets).map(([id, preset]) => [id, { ...preset, group }]),
    ),
  ),
  custom: { name: "自定义编剧", hint: "使用自己的编剧提示词", prompt: "" },
};
export const writingStages = [
  ["ideas", "故事梗概"],
  ["outline", "章节大纲"],
  ["script", "章节剧本"],
  ["assets", "资产设定"],
  ["shots", "分镜表"],
];
export const writingActions = {
  chat: "讨论想法",
  ideas: "生成三版梗概",
  concept: "修改选定梗概",
  outline: "生成章节大纲",
  extend: "续写后续章节大纲",
  reviseChapter: "调整本章大纲",
  polishSummary: "润色章节提要",
  script: "扩写本章",
  assets: "整理本章资产",
  shots: "生成本章分镜",
  shot: "改写这一镜",
};
export const conceptFields = {
  title: "片名",
  hook: "开场钩子",
  summary: "故事梗概",
  appeal: "核心看点与追看理由",
};
export const assetFields = { name: "资产名称", description: "设定与一致性细节", prompt: "资产绘图提示词" };
export const takeFields = {
  title: "镜头名称",
  framing: "景别",
  visual: "画面",
  camera: "运镜",
  dialogue: "对白／声音",
  imagePrompt: "分镜绘图提示词",
  videoPrompt: "分镜视频提示词",
};
export const activeConcept = (draft) => draft.ideas.find((idea) => idea.id === draft.selectedId);
export const maxWritingChapters = 60;
export function continuationRange(written, target) {
  if (!written || written >= maxWritingChapters) return null;
  const first = written + 1;
  return { first, last: Math.min(maxWritingChapters, Math.max(first, target)) };
}
export function chapterRangeLabel({ first, last }) {
  return "第 " + (first === last ? first : first + "–" + last) + " 章";
}
// Messages are already persisted. Older drafts can recover the author's notes without migration.
export function isAuthorNote(message) {
  return message.role === "user" && (message.authored ?? message.text !== writingActions[message.action]);
}
export function writingScope(message) {
  if (!message.ideaId) return "全剧";
  if (["ideas", "concept", "outline", "extend"].includes(message.action)) return "所选梗概";
  if (message.shotId) return "单镜";
  return message.chapterId ? "本章" : "所选梗概";
}
export function storyMemory(draft) {
  const saved = draft.storyMemory;
  const additions = [];
  for (const [index, message] of draft.messages.entries()) {
    if (index < (saved?.through || 0) || writingScope(message) !== "全剧" || !isAuthorNote(message)) continue;
    if (index === 0 && message.text === draft.brief) continue;
    additions.push(message.text);
  }
  return { premise: saved?.text ?? draft.brief, additions };
}
export function chapterBoard(idea, chapter) {
  const number = idea.chapters.findIndex((c) => c.id === chapter.id) + 1;
  const name = (idea.title + " · 第" + number + "章 " + chapter.title).slice(0, 100);
  const script = makeNode("script", { x: 0, y: 0 }, { title: chapter.title, text: chapter.script });
  const nodes = [script],
    edges = [],
    order = [];
  const assetNodes = new Map();
  const connect = (source, target) => edges.push({ id: makeId(), source, target });
  const referenceCards = chapter.assets.map((asset, i) => {
    const node = makeNode(
      "image",
      { x: 0, y: (i + 1) * 280 },
      {
        title: referenceTypes[asset.type] + " · " + asset.name,
        text: asset.prompt,
      },
    );
    nodes.push(node);
    assetNodes.set(asset.id, node.id);
    return { id: asset.id, type: asset.type, name: asset.name, description: asset.description };
  });
  for (const [i, take] of chapter.shots.entries()) {
    const y = i * 280;
    const shot = makeNode(
      "shot",
      { x: 1440, y },
      {
        title: take.title,
        text: take.visual,
        duration: take.duration,
        framing: take.framing,
        camera: take.camera,
        dialogue: take.dialogue,
        emptyCast: !!take.emptyCast,
        referenceIds: take.assetIds,
        imagePrompt: take.imagePrompt,
        videoPrompt: take.videoPrompt,
      },
    );
    const image = makeNode(
      "image",
      { x: 480, y },
      { title: take.title + " · 分镜图", text: take.imagePrompt },
    );
    const video = makeNode(
      "video",
      { x: 960, y },
      {
        title: take.title + " · 视频",
        text: take.videoPrompt,
        duration: take.duration,
        sourceShotId: shot.id,
      },
    );
    nodes.push(image, video, shot);
    order.push(shot.id);
    for (const id of take.assetIds) connect(assetNodes.get(id), image.id);
    connect(image.id, video.id);
    connect(script.id, shot.id);
    connect(video.id, shot.id);
    connect(image.id, shot.id);
  }
  return { name, nodes, edges, order, referenceCards };
}
