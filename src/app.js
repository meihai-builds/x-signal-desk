"use strict";

const $ = (id) => document.getElementById(id);
const fields = ["topic", "timeframe", "language", "focus",
  "allowedHandles", "excludedHandles", "posts"];
const STORAGE_KEY = "x-signal-desk:v1";

const SAMPLE_TOPIC = "Grok for Builders 免费 Ultra";
const SAMPLE_FOCUS = "申请条件、是否真的免费、免费多久";
/* Fictional demo posts, written for this sample only. */
const SAMPLE_POSTS = `@demo_dev
Grok for Builders 开放申请了，面向开发者和开源维护者，过审送 Ultra 订阅，原价 200 刀一个月。有项目的人值得冲。#Grok #BuildInPublic
❤ 842 🔁 196 👁 12万

@demo_oss
申请表要填 X 账号、GitHub 主页和代表作品链接。没有公布粉丝量或 Star 门槛，但没作品的话材料会很空。#Grok
❤ 391 🔁 88 👁 4.6万

@demo_skeptic
先别急着庆祝：官方没说免费多久，也没说招多少人。滚动审核，提交了不等于通过。#Grok #AI
❤ 517 🔁 64 👁 7.1万

@demo_builder
Ultra 包含 Grok Build、API、Chat、Imagine、Voice 和 Grok Bot，一个共享用量池。对独立开发者来说，API 额度是最值钱的部分。
❤ 268 🔁 41 👁 3.2万

@demo_dev
补充：申请需要先登录 Grok 账号，入口在 grok.com/builders。别点评论区里的仿冒链接。
❤ 154 🔁 37 👁 2.8万

@demo_creator
我刚提交了申请，填了自己的开源项目和演示链接。审核结果会通过邮件通知，先等消息。#BuildInPublic
❤ 96 🔁 12 👁 1.4万

@demo_skeptic
提醒一下，促销订阅到期后可能自动按标准价续费。真拿到了记得看清条款，别被 200 刀一个月自动扣款。
❤ 733 🔁 210 👁 15万

@demo_oss
和 Grok for Startups 不一样，Builders 是给个人开发者和维护者的，Startups 是给公司的额度计划。别申错。
❤ 187 🔁 29 👁 2.1万`;

let currentReport = null;

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function save() {
  const data = {};
  for (const id of fields) data[id] = $(id).value;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* private mode */ }
}

function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    for (const id of fields) {
      if (typeof data[id] === "string") $(id).value = data[id];
    }
  } catch { /* ignore corrupt storage */ }
}

function chips(title, items, prefix = "") {
  if (!items.length) return "";
  return `<h3>${title}</h3><div class="chips">` +
    items.map((item) =>
      `<span class="chip">${escapeHtml(prefix + item.term)} <b>${item.count}</b></span>`)
      .join("") + "</div>";
}

function postCard(post, heading) {
  const url = safeUrl(post.url);
  return `<div class="post">
    <div class="meta">${heading} · @${escapeHtml(post.author || "unknown")} · 互动分 ${post.score}` +
    (url ? ` · <a href="${escapeHtml(url)}" target="_blank" rel="noopener">原帖</a>` : "") +
    `</div><p>${escapeHtml(post.text)}</p></div>`;
}

function render() {
  const posts = Signal.parsePosts($("posts").value);
  const report = Signal.analyze(posts);
  currentReport = report;
  const s = report.stats;

  $("stats").innerHTML = [
    `${s.posts} 帖`, `${s.authors} 位作者`,
    `去重 ${s.duplicatesRemoved}`, `互动分 ${s.totalEngagement}`
  ].map((label) => `<span>${label}</span>`).join("");

  if (!posts.length) {
    $("sentiment").innerHTML = "";
    $("terms").innerHTML =
      `<div class="empty">还没有帖子。点“载入示例”看效果，或者把帖子贴到左边。
       只想追实时热点的话，填好话题后直接复制 Grok 摘要提示词也可以。</div>`;
    $("clusters").innerHTML = "";
    $("topPosts").innerHTML = "";
    return;
  }

  const totalMood = s.positive + s.negative;
  $("sentiment").innerHTML = totalMood
    ? `<h3>情绪信号（词表粗估）</h3>
       <div class="sentiment-bar">
         <div class="pos" style="width:${(s.positive / totalMood) * 100}%"></div>
         <div class="neg" style="width:${(s.negative / totalMood) * 100}%"></div>
       </div>
       <div class="hint">正面 ${s.positive} · 负面 ${s.negative}</div>`
    : "";

  $("terms").innerHTML =
    chips("高频标签", report.hashtags, "#") +
    chips("高频词", report.keywords) +
    chips("被提及账号", report.mentions, "@") +
    chips("链接域名", report.domains);

  $("clusters").innerHTML = report.clusters.length
    ? "<h3>话题簇</h3>" + report.clusters.map((cluster) => {
        const rep = cluster.representative;
        const url = safeUrl(rep.url);
        return `<div class="cluster">
          <div class="meta"><b>${escapeHtml(cluster.term)}</b> · ${cluster.posts} 帖 · 互动分 ${cluster.totalScore}</div>
          <p>${escapeHtml(rep.text)}</p>
          <div class="meta">代表帖 @${escapeHtml(rep.author || "unknown")}` +
          (url ? ` · <a href="${escapeHtml(url)}" target="_blank" rel="noopener">原帖</a>` : "") +
          "</div></div>";
      }).join("")
    : "";

  $("topPosts").innerHTML = "<h3>高互动帖子</h3>" +
    report.topPosts.slice(0, 5)
      .map((post, i) => postCard(post, `#${i + 1}`)).join("");
}

function briefPrompt() {
  return Signal.buildBriefPrompt({
    topic: $("topic").value.trim(),
    timeframe: $("timeframe").value,
    language: $("language").value,
    focus: $("focus").value.trim(),
    report: currentReport
  });
}

function download(filename, content, type = "text/markdown") {
  const blob = new Blob([content], { type: type + ";charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

let debounce;
for (const id of fields) {
  $(id).addEventListener("input", () => {
    save();
    clearTimeout(debounce);
    debounce = setTimeout(render, 250);
  });
}

$("loadSample").addEventListener("click", () => {
  $("topic").value = SAMPLE_TOPIC;
  $("focus").value = SAMPLE_FOCUS;
  $("posts").value = SAMPLE_POSTS;
  save();
  render();
});

$("clearAll").addEventListener("click", () => {
  for (const id of fields) {
    if (id !== "timeframe" && id !== "language") $(id).value = "";
  }
  save();
  render();
});

$("exportReport").addEventListener("click", () => {
  if (!currentReport) return;
  download("x-signal-brief.md", Signal.reportToMarkdown({
    topic: $("topic").value.trim(),
    report: currentReport
  }));
});

$("importFile").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $("posts").value = await file.text();
  save();
  render();
});

$("copyPrompt").addEventListener("click", async () => {
  const prompt = briefPrompt();
  try {
    await navigator.clipboard.writeText(prompt);
    $("grokStatus").textContent = "提示词已复制，粘贴到 Grok 对话里即可。";
  } catch {
    $("grokOutput").hidden = false;
    $("grokOutput").textContent = prompt;
    $("grokStatus").textContent = "自动复制失败，提示词已显示在下方，手动复制即可。";
  }
});

$("runGrok").addEventListener("click", async () => {
  const apiKey = $("apiKey").value.trim();
  const status = $("grokStatus");
  const output = $("grokOutput");
  if (!apiKey) {
    status.textContent = "先填入你的 xAI API Key，或者用上面的复制提示词方式。";
    return;
  }
  let body;
  try {
    body = Signal.buildResponsesRequest({
      model: $("model").value.trim() || "grok-4.7",
      prompt: briefPrompt(),
      allowedHandles: $("allowedHandles").value,
      excludedHandles: $("excludedHandles").value
    });
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  $("runGrok").disabled = true;
  status.textContent = "Grok 正在搜索 X 并生成摘要，可能需要几十秒……";
  output.hidden = true;
  $("citations").innerHTML = "";
  try {
    const response = await fetch("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error?.message || `请求失败（HTTP ${response.status}）`);
    }
    const { text, citations } = Signal.extractResponseText(data);
    output.hidden = false;
    output.textContent = text || "（响应里没有文本，请检查模型名称后重试）";
    if (citations.length) {
      $("citations").innerHTML = "<h3>引用来源</h3>" + citations
        .map((url) => {
          const safe = safeUrl(url);
          return safe
            ? `<div><a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${escapeHtml(safe)}</a></div>`
            : "";
        }).join("");
    }
    status.textContent = "完成。引用链接在摘要下方，分享前请点开原帖核对。";
  } catch (error) {
    status.textContent =
      `调用失败：${error.message}。如果浏览器拦截了跨域请求，改用复制提示词到 Grok 对话里。`;
  } finally {
    $("runGrok").disabled = false;
  }
});

restore();
render();
