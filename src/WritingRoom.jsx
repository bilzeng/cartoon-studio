import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  PanelsTopLeft,
  Pause,
  Play,
  ListTree,
  Layers3,
  Plus,
  BookOpen,
  Check,
  ChevronRight,
  ChevronDown,
  Clapperboard,
  Compass,
  Drama,
  Feather,
  FileText,
  Flame,
  LibraryBig,
  LoaderCircle,
  MessageCircle,
  Pencil,
  Search,
  Send,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "./client";
import { Modal } from "./ui";
import { Select } from "./Select";
import { PromptModelSettings, useProfiles } from "./PromptOptimizer";
import {
  activeConcept,
  assetFields,
  chapterRangeLabel,
  conceptFields,
  continuationRange,
  maxWritingChapters,
  storyMemory,
  takeFields,
  writers,
  writingActions,
  writingStages,
} from "../shared/writing";
import { genreGroups, genreSources, genreSourceDate, genreSourceUrl } from "../shared/writer-genres.js";
import { referenceTypes } from "../shared/storyboard";
import "./writing.css";

const featuredGenres = ["reversal", "mystery", "period", "comedy", "drama", "fantasy"];
const genreThemes = {
  都市与逆袭: { icon: Flame, color: "#e5ad86" },
  情感与家庭: { icon: Feather, color: "#d2a6b3" },
  古装与年代: { icon: Compass, color: "#c9b78d" },
  悬疑与惊悚: { icon: Search, color: "#92bdc5" },
  幻想与科幻: { icon: Sparkles, color: "#b6a9d3" },
  喜剧与热血: { icon: Drama, color: "#dfbf76" },
};
const genreIds = Object.keys(writers).filter((id) => id !== "custom");
const genreFilters = {
  常用: featuredGenres,
  全部: genreIds,
  ...Object.fromEntries(Object.entries(genreGroups).map(([name, presets]) => [name, Object.keys(presets)])),
};
function genreColor(id) {
  return { "--genre": genreThemes[writers[id]?.group]?.color || "#a6c9bc" };
}
const defaults = { name: "", style: "", direction: "", count: 1, seconds: 60, brief: "" };
const stageIcons = { ideas: BookOpen, outline: ListTree, script: FileText, assets: Layers3, shots: Clapperboard };
const limits = {
  note: 6000,
  premise: 32000,
  title: 80,
  hook: 1500,
  summary: 3000,
  appeal: 1500,
  turn: 250,
  expansion: 1200,
  quotes: 1600,
  name: 100,
  description: 1500,
  prompt: 4000,
  script: 24000,
  framing: 1500,
  visual: 3000,
  camera: 1500,
  dialogue: 1500,
  imagePrompt: 4000,
  videoPrompt: 4000,
};
function Setup({ value, onChange }) {
  const set = (key, v) => onChange({ ...value, [key]: v });
  const [group, setGroup] = useState(() =>
    featuredGenres.includes(value.style) ? "常用" : writers[value.style]?.group || "常用",
  );
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const term = query.trim().toLowerCase();
  const current = writers[value.style];
  const matching = term
    ? genreIds.filter((id) => {
        const { name, hint, group, references } = writers[id];
        return [name, hint, group, ...Object.values(references)].some((text) => text.toLowerCase().includes(term));
      })
    : genreFilters[group];
  const visible = !term && group === "全部" && !expanded ? matching.slice(0, 12) : matching;
  function browse(next) {
    setGroup(next);
    setQuery("");
    setExpanded(false);
  }
  function styleOption(key) {
    const { name, hint } = writers[key],
      Icon = genreThemes[writers[key].group]?.icon || Pencil;
    const selected = value.style === key;
    return (
      <button
        key={key}
        type="button"
        style={genreColor(key)}
        className={key === "custom" ? "wr-custom" : "wr-genre"}
        aria-label={name}
        aria-pressed={selected}
        onClick={() => set("style", selected ? "" : key)}
      >
        <Icon size={key === "custom" ? 14 : 18} aria-hidden="true" />
        <span>
          <strong>{name}</strong>
          {key !== "custom" && <small>{hint}</small>}
        </span>
        {selected && <Check size={14} className="wr-tick" aria-hidden="true" />}
      </button>
    );
  }
  return (
    <>
      <div className="wr-section-heading">
        <h2>选择编剧 <small>{genreIds.length} 种风格</small></h2>
        {styleOption("custom")}
      </div>
      <div className="wr-genre-browser">
        <label className="wr-genre-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="搜索编剧风格"
            placeholder="搜索风格，如 系统流、悬疑、甜宠"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </label>
        <div className="wr-genre-filters" role="group" aria-label="风格分类">
          {Object.keys(genreFilters).map((name) => (
            <button type="button" key={name} aria-pressed={!term && name === group} onClick={() => browse(name)}>
              {name}
            </button>
          ))}
        </div>
        <div className="wr-styles" role="group" aria-label="编剧风格">{visible.map(styleOption)}</div>
        {visible.length < matching.length && (
          <button type="button" className="outline wr-more-genres" onClick={() => setExpanded(true)}>
            展开其余 {matching.length - visible.length} 种风格 <ChevronDown size={14} />
          </button>
        )}
        {!visible.length && (
          <div className="wr-genre-empty" role="status">
            没有找到“{query.trim()}”对应的风格。
            <button className="outline" type="button" onClick={() => browse("全部")}>查看全部风格</button>
          </div>
        )}
      </div>
      <details className="wr-style-note" key={value.style} open={value.style === "custom" || undefined}>
        <summary>{value.style === "custom" ? "自定义风格提示词" : "查看与补充风格提示词"}</summary>
        {current?.prompt && <p>{current.prompt}</p>}
        {current?.references && (
          <div className="wr-genre-sources">
            <small>题材出处 · 仓库星数记录于 {genreSourceDate}</small>
            <ul>
              {Object.entries(current.references).map(([id, topic]) => {
                const source = genreSources[id];
                return (
                  <li key={id}>
                    <a href={genreSourceUrl(source, topic)} target="_blank" rel="noreferrer">
                      {topic} · {source.name} <span>★ {source.stars.toLocaleString("en-US")}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <textarea
          aria-label="编剧风格提示词"
          rows={3}
          maxLength={4000}
          value={value.direction}
          onChange={(e) => set("direction", e.target.value)}
          placeholder="填入自己的编剧提示词，或补充对节奏、对白、叙事方式的要求"
        />
        <a href="/prompts/screenwriter.txt" download="通用编剧提示词.txt">下载通用编剧提示词</a>
      </details>
      <div className="wr-section-heading wr-length-heading">
        <h2>片名与篇幅</h2>
        <small>全剧目标 {Number(value.count) * Number(value.seconds) || 0} 秒</small>
      </div>
      <div className="wr-length">
        <label>
          剧本名称
          <input
            value={value.name}
            maxLength={100}
            placeholder="给这个故事起个名字"
            onChange={(e) => set("name", e.target.value)}
          />
        </label>
        <label>
          章节数
          <input
            type="number"
            min={1}
            max={maxWritingChapters}
            required
            value={value.count}
            onChange={(e) => set("count", e.target.value === "" ? "" : Number(e.target.value))}
          />
        </label>
        <label>
          每章秒数
          <input
            type="number"
            min={5}
            max={300}
            required
            value={value.seconds}
            onChange={(e) => set("seconds", e.target.value === "" ? "" : Number(e.target.value))}
          />
        </label>
      </div>
    </>
  );
}
function useWriterModel() {
  const [settings, show] = useState(false),
    [reload, setReload] = useState(0);
  const { profiles, loadError } = useProfiles(reload);
  const [preferred, setPreferred] = useState(() => localStorage.getItem("studio-writing-model") || "");
  const profileId = profiles?.find((p) => p.id === preferred)?.id || profiles?.[0]?.id || "";
  const control = (
    <div className="wr-model">
      {profiles?.length > 0 && (
        <Select
          aria-label="编剧模型"
          value={profileId}
          onValueChange={(id) => {
            setPreferred(id);
            localStorage.setItem("studio-writing-model", id);
          }}
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      )}
      <button type="button" className="quiet" onClick={() => show(true)}>
        <Settings2 size={14} />
        {profileId ? "模型设置" : "配置编剧模型"}
      </button>
      {loadError && <small role="alert">{loadError}</small>}
    </div>
  );
  const dialog = settings && (
    <PromptModelSettings
      close={() => {
        show(false);
        setReload((n) => n + 1);
      }}
    />
  );
  return { profileId, loading: profiles === null && !loadError, control, dialog };
}
function Shelf({ go }) {
  const [items, setItems] = useState(null),
    [form, setForm] = useState(defaults),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const model = useWriterModel(),
    briefInput = useRef(null),
    setup = useRef(null);
  useEffect(() => {
    api("/writing")
      .then(setItems)
      .catch((e) => setError(e.message));
  }, []);
  async function create(e) {
    e.preventDefault();
    if (busy || model.loading) return;
    setBusy(true);
    setError("");
    let draft;
    try {
      draft = await api("/writing", "POST", {
        ...form,
        name: form.name.trim() || form.brief.trim().slice(0, 24),
      });
      if (model.profileId)
        await api("/writing/" + draft.id + "/generate", "POST", {
          revision: draft.revision,
          action: "ideas",
          profileId: model.profileId,
          note: form.brief,
        });
      go("writing/" + draft.id);
    } catch (e) {
      setError(e.message);
      if (draft) setItems((rows) => [{ ...draft, chapters: 0 }, ...(rows || [])]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wr-page wr-launch">
      {model.dialog}
      <div className="wr-shelf">
        <form className="wr-launch-form" onSubmit={create}>
          <section className="wr-hero" aria-labelledby="wr-headline">
            <div className="wr-hero-frame" aria-hidden="true">
              <img src="/stills/operator.jpg" alt="" fetchPriority="high" />
            </div>
            <div className="wr-hero-inner">
              <h1 id="wr-headline">剧本创作</h1>
              <div className="wr-idea-box">
                <div className="wr-idea-heading">
                  <label htmlFor="wr-brief">你想讲一个什么故事？</label>
                  <button
                    type="button"
                    className="wr-change-writer"
                    style={genreColor(form.style)}
                    aria-label={form.style ? "更换编剧，当前为" + writers[form.style].name : "选择编剧风格（可选）"}
                    onClick={() => {
                      const selected = setup.current?.querySelector('.wr-genre[aria-pressed="true"], .wr-custom[aria-pressed="true"]');
                      (selected || setup.current?.querySelector('input[type="search"]'))?.focus();
                    }}
                  >
                    {writers[form.style]?.name || "选择风格（可选）"}
                    <ChevronDown size={13} />
                  </button>
                </div>
                <textarea
                  ref={briefInput}
                  id="wr-brief"
                  aria-label="故事创意"
                  rows={2}
                  required
                  maxLength={6000}
                  value={form.brief}
                  onChange={(e) => setForm({ ...form, brief: e.target.value })}
                  placeholder="从一个人物、一句对白，或意外发生的那一刻写起…"
                />
                <div className="wr-actions">
                  {model.control}
                  <button
                    className="solid wr-send"
                    disabled={
                      busy ||
                      model.loading ||
                      !form.brief.trim() ||
                      (form.style === "custom" && !form.direction.trim())
                    }
                  >
                    {busy
                      ? "正在保存创意…"
                      : model.loading
                        ? "读取模型…"
                        : model.profileId
                          ? "发送创意，生成梗概"
                          : "保存创意草稿"}
                    {busy ? <LoaderCircle size={16} className="wr-spin" /> : <ArrowUpRight size={16} />}
                  </button>
                </div>
              </div>
              {error && (
                <p role="alert" className="wr-error">
                  {error}
                </p>
              )}
            </div>
          </section>
          <section ref={setup} className="wr-form wr-config">
            <Setup value={form} onChange={setForm} />
          </section>
        </form>
        <section className="wr-library">
          <div className="wr-section-heading">
            <h2>
              <LibraryBig size={18} />
              我的剧本
            </h2>
            {!!items?.length && <small>{items.length} 部</small>}
          </div>
          {!items ? (
            <p role="status">{error ? "剧本列表暂时无法读取" : "正在读取剧本…"}</p>
          ) : !items.length ? (
            <div className="wr-shelf-empty">
              <span className="wr-empty-cover" aria-hidden="true">
                <Feather size={26} strokeWidth={1.4} />
              </span>
              <strong>还没有剧本</strong>
              <p>写下第一个创意后，可以在这里继续上次的创作。</p>
              <button type="button" className="quiet" onClick={() => briefInput.current?.focus()}>
                写下创意
                <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            items.map((d) => (
              <button
                key={d.id}
                className="wr-book"
                style={genreColor(d.style)}
                onClick={() => go("writing/" + d.id)}
              >
                <span className="wr-cover" aria-hidden="true">
                  <BookOpen size={17} />
                </span>
                <span className="wr-book-info">
                  <strong>{d.name}</strong>
                  <small>
                    {writers[d.style]?.name || "未指定风格"} · {d.chapters ? d.chapters + " 章" : "构思中"}
                  </small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
function EditDialog({ edit, save, close, assets, busy }) {
  const [value, setValue] = useState(edit.value),
    [error, setError] = useState("");
  const polishing = edit.action === "polishSummary";
  const set = (key, v) => setValue({ ...value, [key]: v });
  async function submit(e) {
    e.preventDefault();
    try {
      await save(edit.action === "script" ? value.script : value);
      close();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal title={edit.label} close={close} wide>
      <form className="wr-form" onSubmit={submit}>
        {(polishing || edit.action === "reviseChapter") && (
          <div><strong>原提要</strong><p className="wr-revision-source">{edit.summary}</p></div>
        )}
        {edit.replacesSuggestion && <p className="wr-revision-source">生成后将替换本章待采用的修改稿。</p>}
        {edit.action === "settings" ? (
          <Setup value={value} onChange={setValue} />
        ) : (
          <>
            {edit.action === "asset" && (
              <label>
                类别
                <Select value={value.type} onValueChange={(v) => set("type", v)}>
                  {Object.entries(referenceTypes).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {Object.entries(edit.fields).map(([key, label]) => (
              <label key={key}>
                {label}
                {["name", "title"].includes(key) ? (
                  <input
                    required
                    maxLength={key === "title" && edit.action === "chapter" ? 100 : limits[key]}
                    value={value[key] ?? ""}
                    onChange={(e) => set(key, e.target.value)}
                  />
                ) : (
                  <textarea
                    rows={key === "script" || key === "premise" ? 12 : 3}
                    required={!polishing && !["dialogue", "turn", "expansion", "quotes"].includes(key)}
                    placeholder={polishing ? "例如：从主角的视角来写，让他做决定的那一刻慢下来。" : undefined}
                    value={value[key] ?? ""}
                    maxLength={key === "summary" && edit.action === "idea" ? 4000 : limits[key]}
                    onChange={(e) => set(key, e.target.value)}
                  />
                )}
              </label>
            ))}
            {edit.action === "shot" && (
              <>
                <label>
                  时长（秒）
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={value.duration}
                    required
                    onChange={(e) => set("duration", Number(e.target.value))}
                  />
                </label>
                <label className="wr-cast-toggle">
                  <input
                    type="checkbox"
                    checked={!!value.emptyCast}
                    onChange={(e) => {
                      const emptyCast = e.target.checked;
                      const assetIds = emptyCast
                        ? assets.filter((a) => a.type !== "character" && value.assetIds.includes(a.id)).map((a) => a.id)
                        : value.assetIds;
                      setValue({ ...value, emptyCast, assetIds });
                    }}
                  />
                  空镜（无人出场）
                </label>
                <label>
                  引用资产
                  <Select multiple value={value.assetIds} onValueChange={(v) => set("assetIds", v)}>
                    {assets.map((a) => (
                      <option key={a.id} value={a.id} disabled={value.emptyCast && a.type === "character"}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </label>
              </>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="wr-error">
            {error}
          </p>
        )}
        <div className="wr-buttons">
          <button type="button" className="outline" onClick={close}>
            取消
          </button>
          <button className="solid" disabled={busy}>
            {polishing ? "生成润色预览" : edit.action === "reviseChapter" ? "生成本章修改稿" : "保存修改"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function EditButton({ label, onClick, disabled }) {
  return (
    <button className="quiet wr-edit" title={label} aria-label={label} onClick={onClick} disabled={disabled}>
      <Pencil size={13} /> 编辑
    </button>
  );
}
function ContinuityReview({ chapters, chapter, select, confirm, disabled }) {
  const alerts = chapter.continuityAlerts || [];
  const affected = chapters.filter((c) => c.continuityAlerts?.some((a) => a.sourceId === chapter.id));
  if (!alerts.length && !affected.length) return null;
  const chapterLink = (c) => (
    <button key={c.id} type="button" className="quiet" onClick={() => select(c.id)}>
      第 {chapters.indexOf(c) + 1} 章 · {c.title} <ChevronRight size={13} />
    </button>
  );
  return (
    <section className="wr-continuity-review" aria-label="前情复核">
      {!!alerts.length && <>
        <strong>前文有改动，请核对本章</strong>
        {alerts.map((a) => {
          const source = chapters.find((c) => c.id === a.sourceId);
          return source && <details key={JSON.stringify([a.sourceId, a.quote, a.line])}>
            <summary>第 {chapters.indexOf(source) + 1} 章 · {a.reason}</summary>
            {a.quote && <p>改动前的原句　{a.quote}</p>}
            {a.revised && (source.script || source.summary).includes(a.revised) && <p>同次修订的原文　{a.revised}</p>}
            <p>{(chapter.script || chapter.summary).includes(a.line) ? "本章相关段落" : "修改前的本章段落"}　{a.line}</p>
            {chapterLink(source)}
          </details>;
        })}
        <button type="button" className="outline" disabled={disabled} onClick={confirm}>已核对本章前情</button>
      </>}
      {!!affected.length && <details>
        <summary>有 {affected.length} 个后续章节待核对</summary>
        <div className="wr-affected">{affected.map(chapterLink)}</div>
      </details>}
    </section>
  );
}
const chapterFields = { title: "章节名", summary: "章节提要", expansion: "本章扩写要点", turn: "人物转变（选填）" };
function Manuscript({ draft, stage, idea, chapter, disabled, canGenerate, select, edit, reviewOutline, chooseChapter, next, focusShot }) {
  const pen = (action, item, fields, label) => (
    <EditButton
      label={label}
      disabled={disabled}
      onClick={() => edit({ action, value: item, fields, label, id: item.id, chapterId: chapter?.id })}
    />
  );
  if (stage === "ideas") {
    if (!draft.ideas.length) return <Empty text="把故事创意发给编剧，这里会出现三版可编辑的梗概。" />;
    const currentCards = [],
      olderCards = [];
    draft.ideas.forEach((item, i) => {
      const cards = i >= draft.ideas.length - 3 || item.id === idea?.id ? currentCards : olderCards;
      cards.push(
        <article className={"wr-card" + (item.id === idea?.id ? " selected" : "")} key={item.id}>
          <header>
            <small>方案 {i + 1}</small>
            {pen("idea", item, conceptFields, "编辑梗概 " + (i + 1))}
          </header>
          <h3>{item.title}</h3>
          <blockquote>{item.hook}</blockquote>
          <p>{item.summary}</p>
          <details>
            <summary>看点与追看理由</summary>
            <p>{item.appeal}</p>
          </details>
          <button className="outline" disabled={disabled} onClick={() => select(item.id)}>
            {item.id === idea?.id ? <Check size={14} /> : <ArrowRight size={14} />}
            {item.id === idea?.id ? "已选用 · 查看章节" : "选用这个梗概"}
          </button>
        </article>,
      );
    });
    return (
      <>
        {currentCards}
        {olderCards.length > 0 && (
          <details className="wr-earlier-ideas">
            <summary>更早的方案（{olderCards.length}）</summary>
            <div>{olderCards}</div>
          </details>
        )}
      </>
    );
  }
  if (!idea) return <Empty text="先从故事梗概中选定一个方案。" />;
  if (stage === "outline")
    return idea.chapters.length ? (
      <>
        {idea.seriesPlan?.count === draft.count && (
          <details className="wr-card">
            <summary>全剧阶段大纲</summary>
            <p>{idea.seriesPlan.text}</p>
          </details>
        )}
        {idea.chapters.map((c, i) => (
          <article className="wr-card" key={c.id} id={"outline-" + c.id}>
            <header>
              <small>
                第 {i + 1} 章 · {c.seconds} 秒
              </small>
              <EditButton
                label={"编辑第 " + (i + 1) + " 章大纲"}
                disabled={disabled}
                onClick={() =>
                  edit({
                    action: "chapter",
                    label: "编辑章节大纲",
                    fields: chapterFields,
                    value: c,
                    chapterId: c.id,
                  })
                }
              />
            </header>
            <h3>{c.title}</h3>
            {c.outlineSuggestion?.kind === "summary" && <small className="wr-outline-original">原提要</small>}
            <p>{c.summary}</p>
            {c.expansion && <details><summary>本章扩写要点</summary><p>{c.expansion}</p></details>}
            {c.turn && <p className="wr-turn"><strong>人物转变</strong>　{c.turn}</p>}
            {!!c.continuityAlerts?.length && <small className="wr-outline-alert">前文有改动 · 本章待核对</small>}
            {c.outlineSuggestion && (
              <section className="wr-outline-proposal" aria-label={"第 " + (i + 1) + " 章修改稿"}>
                <small>{c.outlineSuggestion.kind === "summary" ? "提要润色预览" : "待采用的修改稿"}</small>
                {c.outlineSuggestion.title && <h4>{c.outlineSuggestion.title}</h4>}
                <p>{c.outlineSuggestion.summary}</p>
                {c.outlineSuggestion.expansion && <p><strong>扩写要点　</strong>{c.outlineSuggestion.expansion}</p>}
                {c.outlineSuggestion.turn && <p><strong>人物转变　</strong>{c.outlineSuggestion.turn}</p>}
                <div className="wr-chapter-actions">
                  <button className="solid" disabled={disabled} onClick={() => reviewOutline("acceptOutline", c.id)}>采用修改</button>
                  <button className="outline" disabled={disabled} onClick={() => reviewOutline("discardOutline", c.id)}>保留原稿</button>
                </div>
              </section>
            )}
            <div className="wr-chapter-actions">
              <button className="outline" disabled={disabled || !canGenerate}
                aria-label={"润色第 " + (i + 1) + " 章提要"}
                onClick={() => edit({
                  action: "polishSummary", label: "润色第 " + (i + 1) + " 章提要 · " + c.title,
                  summary: c.summary, fields: { note: "文风偏好（选填）" }, value: { note: "" }, chapterId: c.id,
                  replacesSuggestion: !!c.outlineSuggestion,
                })}>
                <Feather size={14} /> 润色提要
              </button>
              <button className="outline" disabled={disabled || !canGenerate}
                aria-label={"调整第 " + (i + 1) + " 章大纲"}
                onClick={() => edit({
                  action: "reviseChapter", label: "调整第 " + (i + 1) + " 章 · " + c.title,
                  summary: c.summary, fields: { note: "希望这一章怎么改？" }, value: { note: "" }, chapterId: c.id,
                  replacesSuggestion: !!c.outlineSuggestion,
                })}>
                <ListTree size={14} /> 调整本章大纲
              </button>
              <button
                className="outline"
                onClick={() => {
                  chooseChapter(c.id);
                  next("script");
                }}
              >
                <FileText size={14} />
                {c.script ? "查看本章剧本" : "去扩写本章"}
              </button>
            </div>
          </article>
        ))}
      </>
    ) : (
      <Empty text={"已选《" + idea.title + "》。点击生成后，编剧会按顺序每次写一章大纲，逐章保存。"} />
    );
  if (!chapter) return <Empty text="生成章节大纲后，在这里选择要制作的章节。" />;
  if (stage === "script")
    return chapter.script ? (
      <article className="wr-card">
        <header>
          <h3>{chapter.title}</h3>
          {pen("script", { script: chapter.script }, { script: "章节正文" }, "编辑章节剧本")}
        </header>
        <p className="wr-script">{chapter.script}</p>
        <details className="wr-script-history wr-facts">
          <summary>本章承接原句{chapter.facts?.length ? " · " + chapter.facts.length + " 条" : ""}</summary>
          {chapter.facts?.length ? (
            <ul>{chapter.facts.map((f) => <li key={f.quote}><small>{f.kind}</small> {f.quote}</li>)}</ul>
          ) : <p>编剧会从正文查找前情。也可以标出希望后续章节记住的原句。</p>}
          {pen("continuity", { quotes: (chapter.facts || []).map((f) => f.quote).join("\n") },
            { quotes: "从本章正文逐行摘录，最多 8 句，每句 2 至 160 字" }, "编辑承接原句")}
        </details>
        {!!chapter.earlierScripts?.length && (
          <details className="wr-script-history" key={chapter.id}>
            <summary>查看旧稿（{chapter.earlierScripts.length}）</summary>
            {chapter.earlierScripts.map((script, i) => (
              <button
                key={i}
                className="quiet"
                disabled={disabled}
                onClick={() => edit({
                  action: "script",
                  value: { script },
                  fields: { script: "章节正文" },
                  label: "查看第 " + (i + 1) + " 稿 · 保存后采用",
                  chapterId: chapter.id,
                })}
              >
                <FileText size={14} />第 {i + 1} 稿
              </button>
            )).reverse()}
          </details>
        )}
      </article>
    ) : (
      <Empty text={chapter.summary} />
    );
  if (stage === "assets")
    return chapter.assets.length ? (
      chapter.assets.map((a) => (
        <article key={a.id} className="wr-card">
          <header>
            <small>{referenceTypes[a.type]}</small>
            {pen("asset", a, assetFields, "编辑资产 " + a.name)}
          </header>
          <h3>{a.name}</h3>
          <p>{a.description}</p>
          <details>
            <summary>资产绘图提示词</summary>
            <p>{a.prompt}</p>
          </details>
        </article>
      ))
    ) : (
      <Empty text="根据本章剧本提取出场人物、场景和关键道具，编写统一的视觉设定与绘图提示词。" />
    );
  let time = 0;
  return chapter.shots.length ? (
    chapter.shots.map((s, i) => {
      const start = time;
      time += s.duration;
      return (
        <article key={s.id} className="wr-card">
          <header>
            <small>
              镜 {i + 1} · {start}–{time} 秒 · {s.framing}
            </small>
            {pen("shot", s, takeFields, "编辑镜头 " + (i + 1))}
          </header>
          <h3>{s.title}</h3>
          <p>{s.visual}</p>
          <dl>
            <dt>运镜</dt>
            <dd>{s.camera}</dd>
            {s.dialogue && (
              <>
                <dt>对白／声音</dt>
                <dd>{s.dialogue}</dd>
              </>
            )}
          </dl>
          {!!s.assetIds.length && (
            <small>
              {s.assetIds
                .map((id) => chapter.assets.find((a) => a.id === id)?.name)
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
          <details>
            <summary>制作提示词</summary>
            <dl>
              <dt>绘图</dt>
              <dd>{s.imagePrompt}</dd>
              <dt>视频</dt>
              <dd>{s.videoPrompt}</dd>
            </dl>
          </details>
          <button className="quiet" disabled={disabled} onClick={() => focusShot(s.id)}>
            <MessageCircle size={14} />
            跟编剧改这镜
          </button>
        </article>
      );
    })
  ) : (
    <Empty text="按本章时长拆镜，每镜包含画面、声音、运镜、引用资产和制作提示词。" />
  );
}
function Empty({ text }) {
  return (
    <div className="wr-empty">
      <FileText size={25} />
      <p>{text}</p>
    </div>
  );
}
function Workbench({ id, go }) {
  const [draft, setDraft] = useState(null),
    [stage, setStage] = useState(() => {
      const saved = sessionStorage.getItem("writing-stage-" + id);
      return writingStages.some(([key]) => key === saved) ? saved : "ideas";
    }),
    [chapterId, chooseChapter] = useState(() => sessionStorage.getItem("writing-chapter-" + id) || ""),
    [shotId, setShot] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [showChat, setShowChat] = useState(false),
    [editing, edit] = useState(null),
    [importing, setImporting] = useState(false);
  const path = "/writing/" + id,
    model = useWriterModel(),
    chat = useRef(null),
    composer = useRef(null);
  useEffect(() => {
    sessionStorage.setItem("writing-stage-" + id, stage);
    sessionStorage.setItem("writing-chapter-" + id, chapterId);
  }, [id, stage, chapterId]);
  const pending = draft?.task?.id;
  useEffect(() => {
    let live = true,
      timer;
    async function load() {
      try {
        const value = await api(path);
        if (live) {
          setDraft((current) => current?.revision > value.revision ? current : value);
          setError("");
        }
      } catch (e) {
        if (live) setError(e.message);
      }
      if (live && pending) timer = setTimeout(load, 1200);
    }
    if (!draft || pending) load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, pending]);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [draft?.messages.length, pending, showChat]);
  const idea = draft && activeConcept(draft),
    chapter = idea?.chapters.find((c) => c.id === chapterId) || idea?.chapters[0];
  const target = stage === "shots" && chapter?.shots.find((s) => s.id === shotId);
  function next(value) {
    setStage(value);
    setShot("");
    setShowChat(false);
  }
  async function request(suffix, method, payload) {
    setBusy(true);
    setError("");
    try {
      const value = await api(path + suffix, method, { ...payload, revision: draft.revision });
      setDraft(value.draft || value);
      return value;
    } catch (e) {
      setError(e.message);
      if (e.status === 409)
        await api(path)
          .then(setDraft)
          .catch(() => {});
      throw e;
    } finally {
      setBusy(false);
    }
  }
  async function generate(action, singleChapter = false, resume = false) {
    try {
      await request("/generate", "POST", {
        action,
        singleChapter: singleChapter || undefined,
        resume: resume || undefined,
        profileId: model.profileId,
        note: note.trim(),
        chapterId: ["script", "assets", "shots"].includes(stage) ? chapter?.id : undefined,
        shotId: target?.id,
      });
      setNote("");
      setShot("");
      if (action !== "chat") setShowChat(false);
    } catch {}
  }
  if (!draft)
    return (
      <div className="wr-page">
        <p role="status">{error || "正在读取剧本…"}</p>
      </div>
    );
  const memory = storyMemory(draft);
  const locked = busy || !!pending;
  const written = idea?.chapters.length ?? 0;
  const continuation = stage === "outline" && continuationRange(written, draft.count);
  const batch = stage === "outline" && draft.task?.batch;
  const paused = stage === "outline" && idea?.outlinePause;
  const revising = stage === "outline" && ["reviseChapter", "polishSummary"].includes(draft.task?.action);
  let pageCount = draft.count + " 章 × " + draft.seconds + " 秒";
  if (stage === "ideas") pageCount = draft.ideas.length + " 个方案";
  else if (batch) {
    const status = draft.task.retrying ? "正在重试" : "正在写";
    pageCount = "已保存 " + (batch.first - 1) + " / " + batch.target + " 章 · " + status + chapterRangeLabel(batch);
  } else if (paused) pageCount = "已暂停 · 已保存 " + (paused.first - 1) + " / " + paused.target + " 章";
  else if (stage === "outline" && written === maxWritingChapters)
    pageCount = "已达 " + maxWritingChapters + " 章上限";
  else if (stage === "outline" && written && written !== draft.count)
    pageCount = "已有 " + written + " 章 · 目标 " + draft.count + " 章";
  let action = stage;
  if (target) action = "shot";
  else if (paused) action = paused.first === 1 ? "outline" : "extend";
  else if (continuation) action = "extend";
  else if (stage === "ideas" && idea && note.trim()) action = "concept";
  const ready =
    !!model.profileId &&
    !locked &&
    (stage === "ideas" ||
      (idea &&
        (stage === "outline" ||
          (chapter &&
            (stage === "script" || (chapter.script && (stage === "assets" || chapter.assets.length)))))));
  const label = paused ? "继续生成至第 " + paused.target + " 章" : (
    {
      ideas: draft.ideas.length > 0 && "按当前设定再写三版",
      outline: written ? "另起一版大纲" : draft.count > 1 && "一键生成 " + draft.count + " 章大纲",
      extend: continuation && (continuation.last > continuation.first
        ? "继续生成至第 " + continuation.last + " 章" : "续写" + chapterRangeLabel(continuation) + "大纲"),
      script: chapter?.script && "重写本章剧本",
      assets: chapter?.assets.length && "更新本章资产",
      shots: chapter?.shots.length && "重写本章分镜",
    }[action] || writingActions[action]
  );
  async function select(id) {
    try {
      if (id !== idea?.id) await request("", "PATCH", { action: "select", id });
      chooseChapter("");
      next("outline");
    } catch {}
  }
  async function importChapter() {
    setImporting(true);
    try {
      const { projectId } = await request("/import", "POST", { chapterId: chapter.id });
      go("project/" + projectId);
    } catch {
      setImporting(false);
    }
  }
  return (
    <div className="wr-page wr-workspace" style={genreColor(draft.style)}>
      {model.dialog}
      <div className="wr-title">
        <div>
          <h1 title={draft.name}>{draft.name}</h1>
          <p className="wr-subtitle">
            {writers[draft.style]?.name || "未指定风格"} · {draft.count} 章 · 每章 {draft.seconds} 秒
          </p>
        </div>
        <button
          className="outline"
          disabled={locked}
          onClick={() =>
            edit({
              action: "settings",
              label: "创作设置",
              value: {
                name: draft.name,
                style: draft.style,
                direction: draft.direction,
                count: draft.count,
                seconds: draft.seconds,
              },
            })
          }
        >
          <Settings2 size={14} />
          创作设置
        </button>
      </div>
      <nav
        aria-label="编剧创作步骤"
        className="wr-tabs"
      >
        {writingStages.map(([key, name]) => {
          const Icon = stageIcons[key];
          return (
            <button key={key} aria-current={key === stage ? "step" : undefined} onClick={() => next(key)}>
              <Icon size={16} aria-hidden="true" />{name}
            </button>
          );
        })}
      </nav>
      <div className="wr-desk" data-chat={showChat || undefined}>
        <div className="wr-tools">
          <div className="wr-sheet-head">
            <div className="wr-sheet-info">
              <h2>{writingStages.find((s) => s[0] === stage)[1]}</h2>
              {["script", "assets", "shots"].includes(stage) && idea?.chapters.length > 0 ? (
                <Select
                  aria-label="当前章节"
                  value={chapter.id}
                  onValueChange={(v) => {
                    chooseChapter(v);
                    setShot("");
                  }}
                >
                  {idea.chapters.map((c, i) => (
                    <option key={c.id} value={c.id}>
                      第 {i + 1} 章 · {c.title}{c.continuityAlerts?.length ? " · 待核对" : ""}
                    </option>
                  ))}
                </Select>
              ) : (
                <small aria-live="polite">{pageCount}</small>
              )}
            </div>
            <div className="wr-stage-actions">
              {stage === "outline" && written > 3 && (
                <Select value="" aria-label="跳到章节" onValueChange={(id) =>
                  document.getElementById("outline-" + id)?.scrollIntoView({ block: "start" })}>
                  <option value="" disabled>跳到章节</option>
                  {idea.chapters.map((c, i) => <option key={c.id} value={c.id}>第 {i + 1} 章 · {c.title}</option>)}
                </Select>
              )}
              <button className="outline wr-chat-toggle" aria-expanded={showChat} aria-controls="wr-dialogue"
                onClick={() => setShowChat(!showChat)}>
                {showChat ? <PanelsTopLeft size={16} /> : <MessageCircle size={16} />}
                {showChat ? "返回稿件" : "编剧对话"}
              </button>
              {batch ? (
                <button className="outline wr-primary" disabled={busy}
                  onClick={() => request("/pause", "POST", { taskId: pending }).catch(() => {})}>
                  <Pause size={16} /> 暂停生成
                </button>
              ) : (
                <button className="solid wr-primary" disabled={!ready || (target && !note.trim())}
                  onClick={() => generate(action, false, !!paused)}>
                  {revising || (pending && draft.task.action === action) ? <LoaderCircle size={16} className="wr-spin" />
                    : paused ? <Play size={16} />
                    : action === "extend" ? <Plus size={16} /> : <Feather size={16} />}
                  {revising ? (draft.task.action === "polishSummary" ? "正在润色第 " : "正在调整第 ") +
                    (idea.chapters.findIndex((c) => c.id === draft.task.chapterId) + 1) + " 章"
                    : pending && draft.task.action === action ? "正在" + writingActions[action] + "…" : label}
                </button>
              )}
            </div>
          </div>
          {(error || draft.error) && (
            <p role="alert" className="wr-error">
              {error || draft.error}
            </p>
          )}
        </div>
        <section className="wr-panel wr-paper">
          {chapter?.review.includes(stage) && (
            <div className="wr-review">
              上一步有修改，请复核本页内容。
              <button
                className="outline"
                disabled={locked}
                onClick={() =>
                  request("", "PATCH", { action: "review", chapterId: chapter.id, value: stage }).catch(
                    () => {},
                  )
                }
              >
                已复核
              </button>
            </div>
          )}
          <div className="wr-pages" key={stage + (chapter?.id || "")} data-stage={stage}>
            {pending &&
              (draft.task.action === stage ||
                (stage === "outline" && (draft.task.action === "extend" || revising)) ||
                (stage === "shots" && draft.task.action === "shot") ||
                (stage === "ideas" && draft.task.action === "concept")) && (
                <div className="wr-drafting" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
            {stage === "script" && chapter && (
              <ContinuityReview chapters={idea.chapters} chapter={chapter} select={chooseChapter} disabled={locked}
                confirm={() => request("", "PATCH", { action: "checkContinuity", chapterId: chapter.id }).catch(() => {})} />
            )}
            <Manuscript
              {...{ draft, stage, idea, chapter, select, edit, chooseChapter, next }}
              disabled={locked}
              canGenerate={!!model.profileId}
              reviewOutline={(action, chapterId) => request("", "PATCH", { action, chapterId }).catch(() => {})}
              focusShot={(id) => {
                setShot(id);
                setShowChat(true);
                requestAnimationFrame(() => composer.current?.focus());
              }}
            />
          </div>
          <footer className="wr-paper-footer">
            {stage === "outline" && idea && !batch && draft.count > (paused?.first ?? written + 1) && (
              <button className="outline" disabled={!ready} onClick={() => generate(action, true, !!paused)}>
                只写第 {paused?.first ?? written + 1} 章大纲
              </button>
            )}
            {action === "concept" && (
              <button className="quiet" disabled={!ready} onClick={() => generate("ideas")}>
                按新要求再给三版
              </button>
            )}
            {continuation && (
              <button className="quiet" disabled={!ready} onClick={() => generate("outline")}>
                另起一版大纲
              </button>
            )}
            {stage === "shots" && chapter?.shots.length ? (
              <>
                <small>
                  {chapter.shots.length} 镜 · {chapter.shots.reduce((t, s) => t + s.duration, 0)} /{" "}
                  {chapter.seconds} 秒
                </small>
                {chapter.projectId && (
                  <button className="quiet" onClick={() => go("project/" + chapter.projectId)}>
                    上次画布
                  </button>
                )}
                <button
                  className="solid"
                  disabled={locked || !!chapter.review.length}
                  title={chapter.review.length ? "请先复核前序内容" : ""}
                  onClick={importChapter}
                >
                  {importing ? <LoaderCircle size={15} className="wr-spin" /> : <Clapperboard size={15} />}
                  {importing ? "正在导入画布…" : "导入本章到画布"}
                </button>
              </>
            ) : (
              stage !== "shots" && (
                <button
                  className="outline"
                  disabled={
                    !(stage === "ideas"
                      ? idea
                      : stage === "outline"
                        ? idea?.chapters.length
                        : stage === "script"
                          ? chapter?.script
                          : chapter?.assets.length)
                  }
                  onClick={() => {
                    if (stage === "outline") {
                      const unwritten = idea.chapters.find((c) => !c.script);
                      if (unwritten) chooseChapter(unwritten.id);
                    }
                    next(writingStages[writingStages.findIndex((s) => s[0] === stage) + 1][0]);
                  }}
                >
                  {
                    {
                      ideas: "查看章节大纲",
                      outline: "进入章节剧本",
                      script: "进入资产设定",
                      assets: "进入分镜表",
                    }[stage]
                  }
                  <ArrowRight size={14} />
                </button>
              )
            )}
          </footer>
        </section>
        <aside className="wr-panel wr-chat" id="wr-dialogue">
          <h2>
            <Feather size={17} />
            {draft.style === "custom" ? writers.custom.name : (writers[draft.style]?.name || "通用") + "编剧"}
          </h2>
          <details className="wr-memory">
            <summary>
              故事设定{memory.additions.length > 0 && <small> · {memory.additions.length} 条作者补充</small>}
            </summary>
            <div className="wr-memory-body">
              <p>{memory.premise}</p>
              {!!memory.additions.length && (
                <ol>
                  {memory.additions.map((text, i) => (
                    <li key={i}>{text}</li>
                  ))}
                </ol>
              )}
              <button
                className="quiet"
                disabled={locked}
                onClick={() =>
                  edit({
                    action: "memory",
                    label: "整理故事设定",
                    fields: { premise: "后续创作采用的设定" },
                    value: {
                      premise: [memory.premise, ...memory.additions].join("\n\n"),
                      through: draft.messages.length,
                    },
                  })
                }
              >
                <Pencil size={13} />
                整理设定
              </button>
            </div>
          </details>
          <div ref={chat} className="wr-messages" role="log" aria-label="编剧对话">
            <div className="wr-message author">
              <small>最初创意</small>
              <p>{draft.brief}</p>
            </div>
            {draft.messages
              .filter((m, i) => !(i === 0 && m.text === draft.brief))
              .map((m, i) => (
                <div key={i} className={"wr-message " + (m.role === "user" ? "author" : "")}>
                  <small>{m.role === "user" ? "你" : "编剧"}</small>
                  <p>{m.text}</p>
                </div>
              ))}
            {pending && (
              <small className="wr-working">
                <LoaderCircle size={14} className="wr-spin" />
                {writingActions[draft.task.action]}中…
              </small>
            )}
          </div>
          <div className="wr-compose">
            {target && (
              <button className="outline" onClick={() => setShot("")}>
                {target.title}
                <X size={12} />
              </button>
            )}
            <label htmlFor="wr-note">{target ? "单镜修改要求" : "和编剧聊聊"}</label>
            <textarea
              id="wr-note"
              ref={composer}
              rows={2}
              maxLength={6000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="写下本次创作要求，或和编剧讨论…"
            />
            <div className="wr-chat-actions">
              {model.control}
              <button
                className="outline"
                disabled={locked || !note.trim() || !model.profileId}
                onClick={() => generate("chat")}
              >
                <MessageCircle size={14} />
                只讨论
              </button>
            </div>
          </div>
        </aside>
      </div>
      {editing && (
        <EditDialog
          edit={editing}
          busy={busy}
          assets={chapter?.assets || []}
          close={() => edit(null)}
          save={(value) =>
            ["reviseChapter", "polishSummary"].includes(editing.action) ? request("/generate", "POST", {
              action: editing.action, chapterId: editing.chapterId, note: value.note.trim(), profileId: model.profileId,
            }) : request("", "PATCH", {
              action: editing.action,
              value,
              id: editing.id,
              chapterId: editing.chapterId,
            })
          }
        />
      )}
    </div>
  );
}
export function WritingRoom({ id, go }) {
  return id ? <Workbench id={id} go={go} /> : <Shelf go={go} />;
}
