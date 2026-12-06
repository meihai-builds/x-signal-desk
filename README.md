# X Signal Desk

Turn noisy X discussion into a cited digest.

X Signal Desk is a small, local-first web tool for following a fast-moving
topic on X without reading hundreds of posts. Paste posts in and it dedupes,
clusters, and ranks them locally; when you need live coverage, it builds a
Grok brief that searches X with the xAI Responses API `x_search` tool and
answers with links back to the original posts.

![X Signal Desk — turn noisy X discussion into a cited digest](docs/preview.png)

**Try it:** [meihai-builds.github.io/x-signal-desk](https://meihai-builds.github.io/x-signal-desk/)
— or open `index.html` locally and click “载入示例” to load the sample
posts. No build step, no dependencies, nothing to install.

## Why

Hot topics on X mix primary sources, commentary, screenshots without
sources, and engagement bait. A useful digest has to separate:

- what actually happened, in timeline order;
- who is saying what, grouped into viewpoints;
- confirmed facts vs. rumours;
- the few original posts worth opening.

That structure is baked into the Grok prompt this tool generates, with a
hard rule: cite an X post URL for every factual claim, and never invent
engagement numbers or quotes.

## Features

- **Local post analysis** — paste posts as JSON, CSV, or plain text
  (`@handle`, body, optional `❤ / 🔁 / 👁` metrics). Everything runs in
  your browser; nothing is uploaded.
- **Dedupe + engagement ranking** — repeated posts collapse into one;
  likes, reposts, replies, and views combine into a simple score.
- **Topic clusters** — posts are grouped around shared hashtags and
  keywords (English words and Chinese bigrams), each with a representative
  post.
- **Signal panels** — top hashtags, keywords, mentioned accounts, linked
  domains, top authors, and a rough sentiment signal.
- **Grok brief prompt** — one click copies a structured digest prompt
  (conclusion, timeline, viewpoints, key posts, facts vs. rumours,
  sentiment, what to watch) to paste into Grok chat.
- **Grok API mode** — bring your own xAI API key and call
  `POST https://api.x.ai/v1/responses` with the server-side `x_search`
  tool, optionally restricted to (or excluding) specific handles.
  The key is used for that single request and never stored.
- **Markdown export** — download the local digest as a `.md` brief.

## Quick start

No build step, no dependencies.

```bash
git clone https://github.com/meihai-builds/x-signal-desk.git
cd x-signal-desk
python3 -m http.server 8000
# open http://localhost:8000
```

Or just open `index.html` in a browser.

Run the tests (Node.js 18+):

```bash
node --test
```

## Input formats

Plain text, one post per block, separated by a blank line:

```text
@someone
Post body here #Topic
❤ 1.2k 🔁 300 👁 2万

@another
Another post…
```

JSON: an array of `{author, text, url, created_at, likes, reposts,
replies, views}` objects. CSV: same names as the header row.
See `examples/sample-posts.json`.

## Grok API notes

- Endpoint: `POST https://api.x.ai/v1/responses`
- Tool: `{ "type": "x_search" }`, with optional `allowed_x_handles` /
  `excluded_x_handles` (mutually exclusive, max 20, no `@`),
  `from_date` / `to_date` (`YYYY-MM-DD`), and image/video understanding
  flags.
- Default model: `grok-4.7` (editable in the UI).
- `x_search` usage is billed by xAI per fetched post/profile, on top of
  token costs. Check current pricing in the xAI docs before heavy use.
- Browser calls may be blocked by CORS depending on xAI's policy; if so,
  use the copy-the-prompt flow, which needs no key at all.

## Roadmap

- [ ] Scheduled digests: re-run a topic brief every morning and diff
      against yesterday (“what changed overnight”).
- [ ] Account watchlists with per-account viewpoint tracking.
- [ ] Image understanding for screenshot-heavy topics.
- [ ] One-click share card (Imagine-generated cover + digest link).

## Privacy

Local analysis never leaves your device. In API mode, your topic, prompt,
and any posts you included are sent to xAI with your own key. The sample
posts in the demo are fictional and written for illustration.

## License

MIT. Not affiliated with X Corp. or xAI.
