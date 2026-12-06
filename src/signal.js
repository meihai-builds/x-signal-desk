"use strict";

/*
 * X Signal Desk core logic.
 * Pure functions, no DOM dependency: the same code runs in the browser
 * and under `node --test`.
 *
 * Two ways to get a digest:
 *  1. Local analysis of posts you paste in (JSON, CSV, or plain text).
 *  2. A Grok brief: buildBriefPrompt() + buildResponsesRequest() produce
 *     a request for the xAI Responses API with the server-side x_search
 *     tool, so Grok searches X itself and answers with citations.
 */

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "has",
  "are", "was", "were", "will", "would", "can", "could", "should",
  "you", "your", "they", "them", "their", "what", "when", "where",
  "which", "while", "about", "into", "than", "then", "there", "here",
  "just", "like", "more", "most", "some", "such", "only", "also",
  "but", "not", "all", "any", "its", "it", "is", "in", "on", "of",
  "to", "a", "an", "we", "i", "my", "me", "so", "if", "or", "at",
  "be", "by", "do", "how", "who", "why", "new", "now", "out", "up"
]);

const POSITIVE = [
  "great", "good", "love", "amazing", "excellent", "win", "best",
  "excited", "impressive", "useful", "fast", "free", "launch",
  "好", "棒", "强", "喜欢", "惊喜", "免费", "厉害", "期待", "香"
];
const NEGATIVE = [
  "bad", "worse", "worst", "hate", "broken", "fail", "scam", "slow",
  "expensive", "bug", "down", "outage", "ban", "blocked",
  "差", "烂", "贵", "封", "崩", "坑", "失望", "垃圾", "慢"
];

function parseCount(value) {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return value;
  const text = String(value).trim().replace(/,/g, "").toLowerCase();
  const match = text.match(/([\d.]+)\s*(k|m|万|亿)?/);
  if (!match) return 0;
  const base = Number(match[1]);
  const unit = match[2];
  if (unit === "k") return Math.round(base * 1e3);
  if (unit === "m") return Math.round(base * 1e6);
  if (unit === "万") return Math.round(base * 1e4);
  if (unit === "亿") return Math.round(base * 1e8);
  return Math.round(base);
}

function normalizePost(raw, index) {
  const text = String(raw.text ?? raw.content ?? raw.body ?? "").trim();
  const author = String(raw.author ?? raw.handle ?? raw.username ?? "")
    .trim().replace(/^@/, "");
  return {
    id: String(raw.id ?? index),
    author,
    text,
    url: String(raw.url ?? raw.link ?? "").trim(),
    createdAt: String(raw.createdAt ?? raw.created_at ?? raw.date ?? "").trim(),
    likes: parseCount(raw.likes ?? raw.like_count),
    reposts: parseCount(raw.reposts ?? raw.retweets ?? raw.repost_count),
    replies: parseCount(raw.replies ?? raw.reply_count),
    views: parseCount(raw.views ?? raw.view_count)
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (ch !== "\r") field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1)
    .filter((cells) => cells.some((cell) => cell.trim()))
    .map((cells, index) => {
      const raw = {};
      headers.forEach((header, i) => { raw[header] = cells[i] ?? ""; });
      return normalizePost(raw, index);
    });
}

function parseTextBlocks(text) {
  const blocks = String(text)
    .split(/\n\s*-{3,}\s*\n|\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return blocks.map((block, index) => {
    const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    let author = "";
    const body = [];
    let likes = 0, reposts = 0, replies = 0, views = 0, url = "";
    for (const line of lines) {
      const handleMatch = line.match(/^@([A-Za-z0-9_]{1,15})\b/);
      const urlMatch = line.match(/https?:\/\/\S+/);
      if (handleMatch && !author && line.length < 60) {
        author = handleMatch[1];
        const rest = line.slice(handleMatch[0].length).trim();
        if (rest) body.push(rest);
        continue;
      }
      if (/[❤♥🔁👁💬]/.test(line) || /^(likes?|reposts?|views?|replies)\b/i.test(line)) {
        const grab = (pattern) => {
          const m = line.match(pattern);
          return m ? parseCount(m[1]) : 0;
        };
        likes = grab(/(?:❤|♥|likes?)\D{0,3}([\d.,]+\s*[km万亿]?)/i) || likes;
        reposts = grab(/(?:🔁|reposts?|retweets?)\D{0,3}([\d.,]+\s*[km万亿]?)/i) || reposts;
        replies = grab(/(?:💬|replies)\D{0,3}([\d.,]+\s*[km万亿]?)/i) || replies;
        views = grab(/(?:👁|views?)\D{0,3}([\d.,]+\s*[km万亿]?)/i) || views;
        continue;
      }
      if (urlMatch && line === urlMatch[0]) { url = urlMatch[0]; continue; }
      body.push(line);
    }
    const joined = body.join("\n");
    if (!url) {
      const m = joined.match(/https?:\/\/(?:x\.com|twitter\.com)\/\S+/);
      if (m) url = m[0];
    }
    return normalizePost(
      { author, text: joined, url, likes, reposts, replies, views }, index);
  }).filter((post) => post.text);
}

function parsePosts(input) {
  const text = String(input || "").trim();
  if (!text) return [];
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : (data.posts || data.data || []);
      return list.map((raw, index) => normalizePost(raw, index))
        .filter((post) => post.text);
    } catch {
      /* fall through to text parsing */
    }
  }
  const firstLine = text.split(/\r?\n/)[0].toLowerCase();
  if (firstLine.includes(",") && /(text|content|author|handle)/.test(firstLine)) {
    return parseCsv(text).filter((post) => post.text);
  }
  return parseTextBlocks(text);
}

function engagement(post) {
  return post.likes + post.reposts * 3 + post.replies * 2 +
    Math.round(post.views / 100);
}

function extractAll(text, pattern) {
  return [...String(text).matchAll(pattern)].map((m) => m[1]);
}

function tokenize(text) {
  const cleaned = String(text)
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[@#][\p{L}\p{N}_]+/gu, " ")
    .toLowerCase();
  const tokens = [];
  for (const word of cleaned.match(/[a-z][a-z0-9+-]{2,}/g) || []) {
    if (!STOPWORDS.has(word)) tokens.push(word);
  }
  for (const run of cleaned.match(/[\u4e00-\u9fff]{2,}/g) || []) {
    for (let i = 0; i < run.length - 1; i += 1) {
      tokens.push(run.slice(i, i + 2));
    }
  }
  return tokens;
}

function topCounts(counter, limit) {
  return [...counter.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }));
}

function analyze(inputPosts, options = {}) {
  const clusterLimit = options.clusterLimit ?? 5;
  const seen = new Set();
  const posts = [];
  for (const post of inputPosts) {
    const key = (post.url || post.text.toLowerCase().replace(/\s+/g, " ")).trim();
    if (seen.has(key)) continue;
    seen.add(key);
    posts.push({ ...post, score: engagement(post) });
  }

  const hashtags = new Map();
  const mentions = new Map();
  const domains = new Map();
  const keywords = new Map();
  const authors = new Map();
  let positive = 0;
  let negative = 0;

  for (const post of posts) {
    for (const tag of extractAll(post.text, /#([\p{L}\p{N}_]+)/gu)) {
      hashtags.set(tag, (hashtags.get(tag) || 0) + 1);
    }
    for (const handle of extractAll(post.text, /@([A-Za-z0-9_]{1,15})/g)) {
      mentions.set(handle, (mentions.get(handle) || 0) + 1);
    }
    for (const url of extractAll(post.text, /(https?:\/\/[^\s)]+)/g)) {
      try {
        const domain = new URL(url).hostname.replace(/^www\./, "");
        domains.set(domain, (domains.get(domain) || 0) + 1);
      } catch { /* ignore malformed URLs */ }
    }
    for (const token of new Set(tokenize(post.text))) {
      keywords.set(token, (keywords.get(token) || 0) + 1);
    }
    if (post.author) {
      const entry = authors.get(post.author) || { posts: 0, score: 0 };
      entry.posts += 1;
      entry.score += post.score;
      authors.set(post.author, entry);
    }
    const lower = post.text.toLowerCase();
    for (const word of POSITIVE) if (lower.includes(word)) positive += 1;
    for (const word of NEGATIVE) if (lower.includes(word)) negative += 1;
  }

  const topPosts = [...posts].sort((a, b) => b.score - a.score).slice(0, 10);

  /* Greedy topic clusters around the strongest shared terms. */
  const candidateTerms = [
    ...topCounts(hashtags, 8).map((t) => ({ term: "#" + t.term, count: t.count })),
    ...topCounts(keywords, 12)
  ].filter((t) => t.count >= 2);
  const assigned = new Set();
  const clusters = [];
  for (const { term } of candidateTerms) {
    if (clusters.length >= clusterLimit) break;
    const needle = term.replace(/^#/, "").toLowerCase();
    const members = posts.filter((post) =>
      !assigned.has(post.id) && post.text.toLowerCase().includes(needle));
    if (members.length < 2) continue;
    members.forEach((post) => assigned.add(post.id));
    const representative = [...members].sort((a, b) => b.score - a.score)[0];
    clusters.push({
      term,
      posts: members.length,
      totalScore: members.reduce((sum, p) => sum + p.score, 0),
      representative
    });
  }

  const timeline = new Map();
  for (const post of posts) {
    if (!post.createdAt) continue;
    const day = post.createdAt.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      timeline.set(day, (timeline.get(day) || 0) + 1);
    }
  }

  return {
    posts,
    stats: {
      posts: posts.length,
      duplicatesRemoved: inputPosts.length - posts.length,
      authors: authors.size,
      totalEngagement: posts.reduce((sum, p) => sum + p.score, 0),
      positive,
      negative
    },
    hashtags: topCounts(hashtags, 12),
    mentions: topCounts(mentions, 12),
    domains: topCounts(domains, 8),
    keywords: topCounts(keywords, 16),
    topAuthors: [...authors.entries()]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 8)
      .map(([author, data]) => ({ author, ...data })),
    topPosts,
    clusters,
    timeline: [...timeline.entries()].sort().map(([day, count]) => ({ day, count }))
  };
}

function buildBriefPrompt({ topic, timeframe, language, focus, report } = {}) {
  const lines = [
    `Search X for the latest discussion about: ${topic || "(topic)"}.`,
    `Time window: ${timeframe || "the last 24 hours"}.`,
    focus ? `Focus on: ${focus}.` : "",
    "",
    "Write a digest in " + (language || "Chinese") + " with this structure:",
    "1. One-sentence conclusion: what actually happened or changed.",
    "2. Timeline: key moments in order, with dates/times.",
    "3. Main viewpoints: group posts into camps; note who holds each view.",
    "4. Key posts: the most informative original posts, each with its X URL.",
    "5. Facts vs. rumours: separate confirmed information from speculation,",
    "   screenshots without sources, and engagement bait.",
    "6. Sentiment: overall mood and what is driving it.",
    "7. What to watch next: open questions and likely next developments.",
    "",
    "Rules: cite an X post URL for every factual claim; never invent",
    "engagement numbers, quotes, or account identities; if search results",
    "are thin, say so instead of padding; prefer primary sources over",
    "commentary about them."
  ];
  if (report && report.posts && report.posts.length) {
    lines.push(
      "",
      "For reference, here are posts I already collected locally. " +
      "Cross-check them against live X search rather than trusting them:",
      ...report.topPosts.slice(0, 10).map((post) =>
        `- @${post.author || "unknown"}: ${post.text.replace(/\s+/g, " ").slice(0, 240)}` +
        (post.url ? ` (${post.url})` : ""))
    );
  }
  return lines.filter((line) => line !== "").join("\n");
}

function cleanHandles(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(/[\s,，]+/);
  return list
    .map((handle) => String(handle).trim().replace(/^@/, ""))
    .filter((handle) => /^[A-Za-z0-9_]{1,15}$/.test(handle))
    .slice(0, 20);
}

function buildResponsesRequest({
  model = "grok-4.7",
  prompt,
  fromDate,
  toDate,
  allowedHandles,
  excludedHandles,
  enableImageUnderstanding = false,
  enableVideoUnderstanding = false
} = {}) {
  const tool = { type: "x_search" };
  const allowed = cleanHandles(allowedHandles);
  const excluded = cleanHandles(excludedHandles);
  if (allowed.length && excluded.length) {
    throw new Error("allowed_x_handles and excluded_x_handles cannot be combined.");
  }
  if (allowed.length) tool.allowed_x_handles = allowed;
  if (excluded.length) tool.excluded_x_handles = excluded;
  if (fromDate) tool.from_date = fromDate;
  if (toDate) tool.to_date = toDate;
  if (enableImageUnderstanding) tool.enable_image_understanding = true;
  if (enableVideoUnderstanding) tool.enable_video_understanding = true;
  return { model, input: prompt, tools: [tool] };
}

function extractResponseText(data) {
  if (!data || typeof data !== "object") return { text: "", citations: [] };
  let text = typeof data.output_text === "string" ? data.output_text : "";
  const citations = new Set(
    Array.isArray(data.citations) ? data.citations.filter((c) => typeof c === "string") : []);
  if (!text && Array.isArray(data.output)) {
    const parts = [];
    for (const item of data.output) {
      for (const content of item.content || []) {
        if (typeof content.text === "string") parts.push(content.text);
        for (const annotation of content.annotations || []) {
          if (annotation.url) citations.add(annotation.url);
        }
      }
    }
    text = parts.join("\n");
  }
  return { text, citations: [...citations] };
}

function reportToMarkdown({ topic, report }) {
  const lines = [
    `# X 热点摘要：${topic || "未命名话题"}`,
    "",
    `- 帖子：${report.stats.posts}（去重 ${report.stats.duplicatesRemoved}）`,
    `- 作者：${report.stats.authors}`,
    `- 互动分：${report.stats.totalEngagement}`,
    `- 情绪信号：正面 ${report.stats.positive} / 负面 ${report.stats.negative}（词表粗估）`,
    ""
  ];
  if (report.clusters.length) {
    lines.push("## 话题簇", "");
    for (const cluster of report.clusters) {
      lines.push(`### ${cluster.term}（${cluster.posts} 帖）`, "");
      const rep = cluster.representative;
      lines.push(`> ${rep.text.replace(/\s+/g, " ")}`);
      lines.push(`> — @${rep.author || "unknown"}${rep.url ? ` · ${rep.url}` : ""}`, "");
    }
  }
  if (report.keywords.length) {
    lines.push("## 高频词", "",
      report.keywords.map((k) => `${k.term} (${k.count})`).join(" · "), "");
  }
  if (report.topPosts.length) {
    lines.push("## 高互动帖子", "");
    for (const post of report.topPosts) {
      lines.push(`- @${post.author || "unknown"}（互动分 ${post.score}）：` +
        `${post.text.replace(/\s+/g, " ").slice(0, 200)}` +
        (post.url ? ` ${post.url}` : ""));
    }
    lines.push("");
  }
  lines.push("---", "Generated locally by X Signal Desk. " +
    "Verify claims against the original posts before sharing.");
  return lines.join("\n");
}

const api = {
  parseCount,
  parsePosts,
  engagement,
  tokenize,
  analyze,
  buildBriefPrompt,
  buildResponsesRequest,
  extractResponseText,
  reportToMarkdown,
  cleanHandles
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = api;
}
if (typeof window !== "undefined") {
  window.Signal = api;
}
