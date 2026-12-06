"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Signal = require("../src/signal.js");

test("parseCount understands k, m and Chinese units", () => {
  assert.equal(Signal.parseCount("1.2k"), 1200);
  assert.equal(Signal.parseCount("3m"), 3000000);
  assert.equal(Signal.parseCount("2万"), 20000);
  assert.equal(Signal.parseCount("1,234"), 1234);
  assert.equal(Signal.parseCount(""), 0);
});

test("parsePosts reads plain-text blocks with metrics", () => {
  const posts = Signal.parsePosts(
    "@alice\nGrok ships a builders program #Grok\n❤ 1.2k 🔁 300 👁 2万\n\n" +
    "@bob\n申请表要填 GitHub 主页 #Grok\n❤ 10 🔁 2"
  );
  assert.equal(posts.length, 2);
  assert.equal(posts[0].author, "alice");
  assert.equal(posts[0].likes, 1200);
  assert.equal(posts[0].reposts, 300);
  assert.equal(posts[0].views, 20000);
  assert.equal(posts[1].author, "bob");
});

test("parsePosts reads JSON and CSV", () => {
  const json = Signal.parsePosts(JSON.stringify([
    { author: "@carol", text: "hello #AI", likes: 5, url: "https://x.com/carol/status/1" }
  ]));
  assert.equal(json[0].author, "carol");
  assert.equal(json[0].likes, 5);

  const csv = Signal.parsePosts(
    'author,text,likes\n"dave","hello, world #AI",7\n');
  assert.equal(csv[0].author, "dave");
  assert.equal(csv[0].text, "hello, world #AI");
  assert.equal(csv[0].likes, 7);
});

test("analyze dedupes, ranks and clusters", () => {
  const posts = Signal.parsePosts([
    "@a\nGrok builders program is free for developers #Grok\n❤ 100 🔁 10",
    "@b\nGrok builders program needs a GitHub profile #Grok\n❤ 50 🔁 5",
    "@a\nGrok builders program is free for developers #Grok\n❤ 100 🔁 10",
    "@c\n今天天气不错，适合散步\n❤ 3"
  ].join("\n\n"));
  const report = Signal.analyze(posts);
  assert.equal(report.stats.posts, 3);
  assert.equal(report.stats.duplicatesRemoved, 1);
  assert.equal(report.hashtags[0].term, "Grok");
  assert.equal(report.topPosts[0].author, "a");
  assert.ok(report.clusters.length >= 1);
  assert.ok(report.keywords.some((k) => k.term === "grok"));
});

test("buildBriefPrompt asks for citations and fact/rumour separation", () => {
  const prompt = Signal.buildBriefPrompt({
    topic: "Grok for Builders",
    timeframe: "the last 24 hours",
    language: "Chinese",
    focus: "申请条件"
  });
  assert.match(prompt, /Grok for Builders/);
  assert.match(prompt, /cite an X post URL/i);
  assert.match(prompt, /Facts vs\. rumours/);
});

test("buildResponsesRequest builds an x_search tool call", () => {
  const body = Signal.buildResponsesRequest({
    prompt: "digest please",
    allowedHandles: "@grok, xai",
    fromDate: "2026-12-04",
    toDate: "2026-12-06"
  });
  assert.equal(body.model, "grok-4.7");
  assert.equal(body.tools[0].type, "x_search");
  assert.deepEqual(body.tools[0].allowed_x_handles, ["grok", "xai"]);
  assert.equal(body.tools[0].from_date, "2026-12-04");

  assert.throws(() => Signal.buildResponsesRequest({
    prompt: "x",
    allowedHandles: "grok",
    excludedHandles: "spam"
  }), /cannot be combined/);
});

test("extractResponseText reads Responses API output and citations", () => {
  const { text, citations } = Signal.extractResponseText({
    output: [{
      content: [{
        text: "摘要正文",
        annotations: [{ url: "https://x.com/grok/status/1" }]
      }]
    }],
    citations: ["https://x.com/xai/status/2"]
  });
  assert.equal(text, "摘要正文");
  assert.deepEqual(citations.sort(), [
    "https://x.com/grok/status/1",
    "https://x.com/xai/status/2"
  ]);
});
