import assert from "node:assert/strict";
import test from "node:test";
import { assertActionInView } from "../helpers/viewport.mjs";
import express from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";
import { writers } from "../../shared/writing.js";
import { shotPrompt } from "../../shared/storyboard.js";

test("编剧对话离开后续写，手改方案贯穿章节、资产、分镜与画布，重复导入保留制作进度", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "studio-writing-"));
  process.env.STUDIO_DATA_DIR = dir;
  t.after(() => rm(dir, { recursive: true, force: true }));
  const requests = [];
  const seventhChapter = Promise.withResolvers();
  const eighthChapter = Promise.withResolvers();
  let holdEighth = true;
  let failuresAtSeven = 2, failuresAtTen = 1;
  let release,
    invalid = false;
  const waitForAuthor = new Promise((resolve) => {
    release = resolve;
  });
  const model = express();
  model.use(express.json());
  function shot(title, duration) {
    return {
      title,
      duration,
      visual: "雨中的信箱",
      framing: "特写",
      camera: "固定机位",
      dialogue: "邮差：你听。",
      imagePrompt: "蓝色雨衣，暖灯照亮信箱",
      videoPrompt: "跟随蓝雨衣邮差，将信投进信箱",
      assetIds: ["A1"],
    };
  }
  model.post("/chat/completions", async (req, res) => {
    const [system, message] = req.body.messages;
    const ctx = JSON.parse(message.content);
    requests.push({ system: system.content, ctx });
    const range = ctx.本次大纲 || ctx.本次续写;
    if (ctx.目标章数 === 60 && range) {
      if (range.起始章 === 8 && holdEighth) {
        holdEighth = false;
        await eighthChapter.promise;
      }
      if (range.起始章 === 7 && failuresAtSeven > 0) {
        failuresAtSeven--;
        await seventhChapter.promise;
        return res.sendStatus(504);
      }
      if (range.起始章 === 10 && failuresAtTen > 0) {
        failuresAtTen--;
        return res.sendStatus(503);
      }
      const chapters = Array.from({ length: range.新增章数 }, (_, i) => ({
        title: "来信 " + (range.起始章 + i), summary: "邮差在月台等信。", expansion: "接车时看见了失主。",
      }));
      const result = range.起始章 === 1 ? { seriesPlan: "收信、辨认、寻找、交还。", chapters } : { chapters };
      return res.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
    }
    const replies = {
      生成三版梗概: {
        ideas: ["雨信", "回声", "重逢"].map((title) => ({
          title,
          hook: "迟到三十年的信",
          summary: "邮差收到了过去寄来的信。",
          appeal: "寄信人是谁？",
        })),
      },
      生成章节大纲: {
        seriesPlan: "首章识别线索，末章找到寄件人。",
        chapters: [
          { title: "第一封", summary: "在信箱中发现线索", turn: "邮差终于决定自己追查寄件人。", expansion: "邮差对照两枚邮戳，再决定出门。" },
        ],
      },
      调整本章大纲: {
        chapter: { title: "留在站台", summary: "邮差等到车灯熄灭才离开。", expansion: "让空站台的环境声留足三秒。", turn: "" },
      },
      润色章节提要: {
        summary: "指腹碰到那枚邮戳，邮差认出了妹妹的笔迹。",
        title: "模型多返回的章名", expansion: "模型多返回的扩写要点",
      },
      扩写本章: ctx.当前章?.title === "下一班车"
        ? { script: "妹妹认出了旧邮戳。", references: [{ chapter: 1, quote: "邮差摸着旧邮戳。", line: "妹妹认出了旧邮戳。" }] }
        : { script: "外景　邮局　雨夜\n邮差把信交给当年的自己。", facts: [{ kind: "物件", quote: "邮差把信交给当年的自己。" }] },
      续写后续章节大纲: ctx.目标章数 === 2
        ? { chapters: [{ title: "回信", summary: "找到寄件人", expansion: "当面核对信封。" }] }
        : { seriesPlan: "识别线索、找到寄件人、追车。", chapters: [{ title: "下一班车", summary: "邮差追上了收信人。", expansion: "在车门关闭前叫出妹妹的名字。" }] },
      整理本章资产: {
        assets: [
          {
            type: "character",
            name: "邮差",
            description: "蓝雨衣，旧邮包",
            prompt: "蓝雨衣邮差，灰白背景，全身设定图",
          },
        ],
      },
      生成本章分镜: { shots: [shot("信箱", 4), shot("交信", 5)] },
      改写这一镜: { shot: shot("雨滴落在旧邮戳上", 7) },
    };
    if (ctx.本轮任务 === "生成三版梗概") await waitForAuthor;
    const content =
      ctx.本轮任务 === "讨论想法"
        ? "让收信人先认出笔迹。"
        : invalid
          ? "{}"
          : JSON.stringify(replies[ctx.本轮任务]);
    res.json({ choices: [{ message: { content } }] });
  });
  const mock = model.listen(0, "127.0.0.1");
  await new Promise((resolve) => mock.once("listening", resolve));
  t.after(() => new Promise((resolve) => mock.close(resolve)));
  const vite = await createServer({ server: { port: 0, hmr: false }, logLevel: "error" });
  await vite.listen();
  t.after(() => vite.close());
  const base = vite.resolvedUrls.local[0];
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.request.post(base + "api/prompt-models", {
    data: {
      name: "本地编剧测试",
      model: "writer",
      protocol: "chat",
      baseUrl: "http://127.0.0.1:" + mock.address().port,
    },
  });
  await page.goto(base + "#home");
  await button("剧本创作").first().click();
  await page.setViewportSize({ width: 390, height: 800 });
  const genres = page.getByRole("group", { name: "编剧风格", exact: true });
  const searchGenres = page.getByRole("searchbox", { name: "搜索编剧风格" });
  assert.equal(await genres.getByRole("button").count(), 6);
  assert.equal(await genres.getByRole("button", { pressed: true }).count(), 0);
  assert.equal(await button("自定义编剧").getAttribute("aria-pressed"), "false");
  await button("选择编剧风格（可选）").click();
  assert.ok(await searchGenres.evaluate((el) => el === document.activeElement));
  await button("逆袭打脸").click();
  await button("更换编剧，当前为逆袭打脸").click();
  assert.ok(await button("逆袭打脸").evaluate((el) => el === document.activeElement));
  await button("逆袭打脸").click();
  assert.equal(await genres.getByRole("button", { pressed: true }).count(), 0);
  await button("幻想与科幻").click();
  await button("仙侠修真").click();
  await searchGenres.fill("不存在的风格");
  assert.equal(await genres.getByRole("button").count(), 0);
  await button("查看全部风格").click();
  await page.getByRole("button", { name: /展开其余/ }).click();
  assert.equal(await genres.getByRole("button").count(), Object.keys(writers).length - 1);
  await searchGenres.fill("知乎短篇");
  await searchGenres.press("Enter");
  await button("第一人称短篇").click();
  await page.getByText("查看与补充风格提示词", { exact: true }).click();
  assert.match(await page.getByRole("link", { name: /知乎短篇.*webnovel-writer/ }).getAttribute("href"),
    /webnovel-writer\/templates\/genres\//);
  await button("常用").click();
  await button("悬疑推理").click();
  assert.equal(await button("悬疑推理").getAttribute("aria-pressed"), "true");
  await button("更换编剧，当前为悬疑推理").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByText("查看与补充风格提示词", { exact: true }).click();
  const guideLink = page.getByRole("link", { name: "下载通用编剧提示词" });
  const guideFile = await page.request.get(new URL(await guideLink.getAttribute("href"), base).href);
  assert.ok(guideFile.ok());
  const guide = (await guideFile.text()).trim();
  assert.match(guide, /让人物自己推动故事/);
  await page.getByLabel("剧本名称").fill("邮局");
  await page.getByLabel("章节数").fill("2");
  await page.getByLabel("每章秒数").fill("10");
  await page.getByLabel("故事创意").fill("一封迟到了三十年的信");
  await button("发送创意，生成梗概").click();
  await page.waitForURL("**/#writing/*");
  const draftUrl = page.url(),
    endpoint = base + "api/writing/" + draftUrl.split("/").pop();
  const snapshot = async () => (await page.request.get(endpoint)).json();
  await button("首页").click();
  await page.goto(draftUrl);
  await page.getByText("生成三版梗概中…").waitFor();
  release();
  await page.getByRole("heading", { name: "雨信" }).waitFor();
  assert.match(requests[0].system, /误读的线索/);
  assert.ok(requests[0].system.includes(guide));
  const correction = "寄信的是妹妹。她在找多年没回家的哥哥。";
  await page.getByLabel("和编剧聊聊").fill(correction);
  await button("按当前设定再写三版").click();
  await page.getByText("更早的方案（3）").waitFor();
  assert.equal(requests.at(-1).ctx.作者要求, correction);
  assert.equal(requests.at(-1).ctx.供讨论或点名参考的备选, undefined);
  await page.reload();
  await page.locator("summary").filter({ hasText: "故事设定" }).click();
  await page.locator(".wr-memory-body li").filter({ hasText: correction }).waitFor();
  await button("创作设置").click();
  await page.getByRole("dialog").getByRole("searchbox").fill("规则怪谈");
  await button("规则怪谈").click();
  await button("保存修改").click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.reload();
  await button("创作设置").click();
  assert.equal(await button("规则怪谈").getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Escape");
  await page.locator("summary").filter({ hasText: "故事设定" }).click();
  await button("整理设定").click();
  await page.getByLabel("后续创作采用的设定").fill("妹妹寄出一封迟到了三十年的信，等待哥哥回家。");
  await button("保存修改").click();
  await page.getByText("更早的方案（3）").click();
  await button("编辑梗概 1").click();
  await page.getByRole("dialog").getByLabel("故事梗概").fill("邮差发现信封是自己小时候折的。");
  await button("保存修改").click();
  await page
    .locator("article")
    .filter({ hasText: "自己小时候折的" })
    .getByRole("button", { name: "选用这个梗概" })
    .click();
  await button("一键生成 2 章大纲").click();
  await page.getByRole("heading", { name: "第一封" }).waitFor();
  assert.ok(requests.at(-1).system.includes(writers.ruleTale.prompt));
  assert.match(requests.at(-1).ctx.选定梗概.summary, /小时候折的/);
  assert.match(requests.at(-1).ctx.作者设定, /等待哥哥回家/);
  for (const [width, height] of [[1512, 754], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await assertActionInView(button("续写第 3 章大纲"));
    await assertActionInView(button("只讨论"));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByText("全剧阶段大纲", { exact: true }).click();
  await page.getByText("首章识别线索，末章找到寄件人。", { exact: true }).waitFor();
  await page.getByText("本章扩写要点", { exact: true }).first().click();
  await page.getByText("邮差对照两枚邮戳，再决定出门。", { exact: true }).waitFor();
  await button("编辑第 1 章大纲").click();
  await page.getByRole("dialog").getByLabel("本章扩写要点").fill("先对照两枚邮戳，让邮差在柜台旁犹豫片刻。");
  await button("保存修改").click();
  await button("去扩写本章").first().click();
  await page.getByLabel("和编剧聊聊").fill("怎么表现邮差的犹豫？");
  await button("只讨论").click();
  await page.getByText("让收信人先认出笔迹。").waitFor();
  await button("扩写本章").click();
  await button("编辑章节剧本").waitFor();
  assert.ok(requests.at(-1).system.includes(guide));
  assert.equal(requests.at(-1).ctx.全剧阶段大纲, "首章识别线索，末章找到寄件人。");
  assert.equal(requests.at(-1).ctx.当前章.扩写要点, "先对照两枚邮戳，让邮差在柜台旁犹豫片刻。");
  assert.equal(requests.at(-1).ctx.下章预定事件, "找到寄件人");
  assert.ok(requests.at(-1).ctx.最近对话.some((m) => m.text.includes("笔迹")));
  await button("编辑章节剧本").click();
  await page.getByLabel("章节正文").fill("外景 邮局 雨夜\n邮差摸着旧邮戳。");
  await button("保存修改").click();
  await page.getByText("查看旧稿（1）").click();
  await button("第 1 稿").click();
  assert.match(await page.getByRole("dialog").getByLabel("章节正文").inputValue(), /当年的自己/);
  await page.keyboard.press("Escape");
  await page.locator("summary").filter({ hasText: "本章承接原句" }).click();
  await button("编辑承接原句").click();
  await page.getByLabel(/从本章正文逐行摘录/).fill("邮差摸着旧邮戳。");
  await button("保存修改").click();
  await page.locator(".wr-facts li").filter({ hasText: "作者标记" }).waitFor();
  await button("进入资产设定").click();
  await button("整理本章资产").click();
  await page.getByRole("heading", { name: "邮差" }).waitFor();
  assert.match(requests.at(-1).ctx.当前章.正文, /旧邮戳/);
  await button("进入分镜表").click();
  await button("生成本章分镜").click();
  await page.getByRole("heading", { name: "信箱" }).waitFor();
  await button("跟编剧改这镜").first().click();
  await page.getByLabel("单镜修改要求").fill("让邮戳成为特写");
  await button("改写这一镜").click();
  await page.getByRole("heading", { name: "雨滴落在旧邮戳上" }).waitFor();
  const draft = await snapshot(),
    chapter = draft.ideas[0].chapters[0];
  assert.deepEqual(
    chapter.shots.map((s) => s.duration),
    [4, 6],
  );
  assert.equal(draft.ideas[0].chapters[1].script, "");
  const profileId = (await (await page.request.get(base + "api/prompt-models")).json())[0].id;
  invalid = true;
  await button("重写本章分镜").click();
  await page.getByRole("alert").filter({ hasText: "原稿已保留" }).waitFor();
  assert.deepEqual((await snapshot()).ideas[0].chapters[0].shots, chapter.shots);
  invalid = false;
  await button("导入本章到画布").click();
  await page.waitForURL("**/#project/*");
  const projectId = page.url().split("/").pop();
  const board = await (await page.request.get(base + "api/projects/" + projectId)).json();
  assert.equal(board.order.length, 2);
  assert.equal(board.referenceCards[0].name, "邮差");
  const first = board.nodes.find((n) => n.id === board.order[0]);
  assert.equal(first.data.title, "雨滴落在旧邮戳上");
  assert.equal(first.data.referenceIds[0], board.referenceCards[0].id);
  assert.match(shotPrompt(board, first.data, "video"), /跟随蓝雨衣/);
  const asset = board.nodes.find((n) => n.data.title === "角色 · 邮差");
  assert.equal(asset.data.text, chapter.assets[0].prompt);
  assert.equal(board.edges.filter((e) => e.source === asset.id).length, 2);
  const boardUrl = base + "api/projects/" + projectId;
  const update = await page.request.put(boardUrl, { data: { ...board, name: "正在制作的邮局" } });
  assert.equal(update.status(), 200);
  await page.goto(draftUrl);
  await button("导入本章到画布").click();
  await page.waitForURL("**/#project/" + projectId);
  assert.equal((await (await page.request.get(boardUrl)).json()).name, "正在制作的邮局");
  const latest = await snapshot();
  const stale = await page.request.patch(endpoint, {
    data: { action: "select", id: draft.ideas[1].id, revision: latest.revision - 1 },
  });
  assert.equal(stale.status(), 409);
  const invalidStep = await page.request.post(endpoint + "/generate", {
    data: { action: "shots", revision: latest.revision, profileId, chapterId: draft.ideas[0].chapters[1].id },
  });
  assert.equal(invalidStep.status(), 400);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(draftUrl);
  await button("导入本章到画布").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button("章节大纲").click();
  for (const [width, height] of [[390, 800], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await assertActionInView(button("续写第 3 章大纲"));
    await assertActionInView(button("编剧对话"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await button("编剧对话").click();
  await page.getByLabel("和编剧聊聊").fill("承接收信人上车前的迟疑。");
  await assertActionInView(button("返回稿件"));
  await button("返回稿件").click();
  await assertActionInView(button("续写第 3 章大纲"));
  await button("续写第 3 章大纲").click();
  const thirdCard = page.locator("article").filter({ has: page.getByRole("heading", { name: "下一班车" }) });
  await thirdCard.waitFor();
  assert.deepEqual(requests.at(-1).ctx.本次续写, { 起始章: 3, 结束章: 3, 新增章数: 1 });
  assert.equal(requests.at(-1).ctx.作者要求, "承接收信人上车前的迟疑。");
  const continued = await snapshot();
  assert.equal(continued.selectedId, latest.selectedId);
  assert.equal(continued.count, 3);
  assert.deepEqual(continued.ideas[0].chapters.slice(0, 2), latest.ideas[0].chapters);
  await thirdCard.getByRole("button", { name: "去扩写本章" }).click();
  await button("扩写本章").click();
  await button("编辑章节剧本").waitFor();
  assert.equal(requests.at(-1).ctx.当前章.title, "下一班车");
  assert.deepEqual((await snapshot()).ideas[0].chapters.slice(0, 2), latest.ideas[0].chapters);
  assert.ok(requests.at(-1).ctx.前章正文依据[0].原文.some((f) => f.摘录 === "邮差摸着旧邮戳。"));
  await button("章节大纲").click();
  await page.getByText("邮差终于决定自己追查寄件人。", { exact: false }).first().waitFor();
  await button("查看本章剧本").first().click();
  await button("编辑章节剧本").click();
  await page.getByLabel("章节正文").fill("邮差把新邮票贴在窗上。");
  await button("保存修改").click();
  await page.getByText(/有 .* 个后续章节待核对/).click();
  await button("第 3 章 · 下一班车").click();
  await page.getByText("第 1 章 · 引用原句已改").click();
  await page.getByText("本章相关段落　妹妹认出了旧邮戳。", { exact: true }).waitFor();
  await button("已核对本章前情").click();
  await page.reload();
  await page.getByRole("heading", { name: "下一班车" }).waitFor();
  assert.equal(await page.getByRole("region", { name: "前情复核" }).count(), 0);
  await button("章节大纲").click();
  const beforeRevision = (await snapshot()).ideas[0].chapters;
  const requestRevision = async () => {
    await button("调整第 3 章大纲").click();
    await page.getByLabel("希望这一章怎么改？").fill("把对话收住，在站台留一点余韵。");
    await button("生成本章修改稿").click();
    await page.getByRole("region", { name: "第 3 章修改稿" }).waitFor();
    assert.equal(requests.at(-1).ctx.当前章.章号, 3);
    assert.equal(requests.at(-1).ctx.作者要求, "把对话收住，在站台留一点余韵。");
    assert.equal((await snapshot()).ideas[0].chapters[2].title, beforeRevision[2].title);
  };
  await requestRevision();
  await button("保留原稿").click();
  await button("保留原稿").waitFor({ state: "detached" });
  assert.deepEqual((await snapshot()).ideas[0].chapters, beforeRevision);
  await requestRevision();
  await page.reload();
  await button("采用修改").click();
  await button("采用修改").waitFor({ state: "detached" });
  await page.getByRole("heading", { name: "留在站台" }).waitFor();
  const afterRevision = (await snapshot()).ideas[0].chapters;
  assert.deepEqual(afterRevision.slice(0, 2), beforeRevision.slice(0, 2));
  assert.equal(afterRevision[2].id, beforeRevision[2].id);
  assert.equal(afterRevision[2].script, beforeRevision[2].script);
  assert.ok(afterRevision[2].review.includes("script"));
  const requestCount = requests.length;
  await button("润色第 1 章提要").click();
  await page.getByRole("dialog").getByText(afterRevision[0].summary, { exact: true }).waitFor();
  await button("取消").click();
  assert.equal(requests.length, requestCount);
  await button("润色第 1 章提要").click();
  await button("生成润色预览").click();
  const comparison = page.getByRole("region", { name: "第 1 章修改稿" });
  await comparison.getByText("提要润色预览").waitFor();
  const polished = "指腹碰到那枚邮戳，邮差认出了妹妹的笔迹。";
  await comparison.getByText(polished).waitFor();
  const polishRequest = requests.at(-1);
  assert.match(polishRequest.system, /本轮处理第一章/);
  assert.equal(polishRequest.ctx.当前章.summary, afterRevision[0].summary);
  assert.equal(polishRequest.ctx.当前章.扩写要点, afterRevision[0].expansion);
  assert.equal(polishRequest.ctx.全剧章节, undefined);
  assert.equal((await snapshot()).ideas[0].chapters[0].summary, afterRevision[0].summary);
  await page.reload();
  await comparison.getByRole("button", { name: "采用修改" }).click();
  await comparison.waitFor({ state: "detached" });
  const polishedChapters = (await snapshot()).ideas[0].chapters;
  assert.equal(polishedChapters[0].summary, polished);
  for (const key of ["id", "title", "turn", "expansion", "script", "assets", "shots", "projectId"])
    assert.deepEqual(polishedChapters[0][key], afterRevision[0][key]);
  assert.deepEqual(polishedChapters.slice(1), afterRevision.slice(1));
  await button("我的剧本").click();
  await page.getByLabel("故事创意").fill("一位陌生人把车票落在月台。");
  await page.getByLabel("章节数").fill("60");
  await button("发送创意，生成梗概").click();
  await page.getByRole("heading", { name: "雨信" }).waitFor();
  assert.ok(!requests.at(-1).system.includes(writers.reversal.prompt));
  await page.reload();
  await button("创作设置").click();
  assert.equal(await genres.getByRole("button", { pressed: true }).count(), 0);
  await page.keyboard.press("Escape");
  await button("选用这个梗概").first().click();
  const longEndpoint = base + "api/writing/" + page.url().split("/").pop();
  const longDraft = async () => (await page.request.get(longEndpoint)).json();
  await button("一键生成 60 章大纲").click();
  let partial;
  try {
    await page.getByText(/已保存 6 \/ 60 章 · 正在写第 7 章/).waitFor();
    await page.reload();
    await button("暂停生成").waitFor();
    partial = await longDraft();
    assert.equal(partial.ideas[0].chapters.length, 6);
    assert.ok(partial.task.expiresAt - partial.task.batchStarted > 600_000);
    assert.equal((await page.request.post(longEndpoint + "/generate", {
      data: { action: "extend", profileId, revision: partial.revision },
    })).status(), 409);
  } finally {
    seventhChapter.resolve();
  }
  await page.getByRole("alert").filter({ hasText: "前 6 章已保存，可从第 7 章继续" }).waitFor();
  await button("只写第 7 章大纲").click();
  const fillRemaining = button("继续生成至第 60 章");
  await fillRemaining.waitFor();
  const oneChapter = await longDraft();
  assert.equal(oneChapter.count, 60);
  assert.equal(oneChapter.task, null);
  assert.equal(oneChapter.ideas[0].chapters.length, 7);
  await fillRemaining.click();
  try {
    await page.getByText(/正在写第 8 章/).waitFor();
    await assertActionInView(button("暂停生成"));
    const taskId = (await longDraft()).task.id;
    await button("暂停生成").click();
    await page.getByText("已暂停 · 已保存 7 / 60 章").waitFor();
    assert.equal((await page.request.post(longEndpoint + "/pause", { data: { taskId } })).status(), 200);
    await page.reload();
    await page.getByText("已暂停 · 已保存 7 / 60 章").waitFor();
    assert.deepEqual((await longDraft()).ideas[0].chapters, oneChapter.ideas[0].chapters);
    await page.getByRole("combobox", { name: "跳到章节" }).click();
    await page.getByRole("option", { name: "第 7 章 · 来信 7" }).click();
    await button("编辑第 7 章大纲").click();
    await page.getByLabel("章节提要").fill("邮差把遗失的车票夹在信封里。");
    await button("保存修改").click();
    await page.getByText("邮差把遗失的车票夹在信封里。", { exact: true }).waitFor();
    await fillRemaining.click();
    await page.getByText(/正在重试第 10 章/).waitFor();
    assert.equal((await page.request.post(longEndpoint + "/pause", { data: { taskId } })).status(), 409);
  } finally {
    eighthChapter.resolve();
  }
  await page.getByRole("heading", { name: "来信 60", exact: true }).waitFor();
  const complete = await longDraft();
  assert.equal(complete.count, 60);
  assert.deepEqual(complete.ideas[0].chapters.slice(0, 6), partial.ideas[0].chapters);
  assert.equal(complete.ideas[0].chapters.length, 60);
  const ranges = requests.map(r => r.ctx).filter(c => c.目标章数 === 60 && (c.本次大纲 || c.本次续写));
  const sequence = Array.from({ length: 60 }, (_, i) => i + 1);
  sequence.splice(9, 0, 10); // A transient failure is retried without author intervention.
  sequence.splice(7, 0, 8); // Resume retries the interrupted, unsaved chapter.
  sequence.splice(6, 0, 7, 7); // Exhaust the retry, then resume in single-chapter mode.
  assert.deepEqual(ranges.map(c => (c.本次大纲 || c.本次续写).起始章), sequence);
  const resumed = ranges.filter((c) => c.本次续写?.起始章 === 8).at(-1);
  assert.equal(resumed.全剧章节[6].summary, "邮差把遗失的车票夹在信封里。");
  for (const c of ranges.slice(1)) {
    assert.equal(c.全剧章节.length, c.本次续写.起始章 - 1);
    assert.equal(c.本次续写.新增章数, 1);
    assert.equal(c.全剧阶段大纲, "收信、辨认、寻找、交还。");
  }
  assert.deepEqual(errors, []);
});
