# Product Intel

Track what any open-source product is shipping. Live dashboard showing GitHub releases, commits, changelog, and blog posts – with an AI-generated summary.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/forkable-factory/product-intel&env=ANTHROPIC_API_KEY&envDescription=Your%20Anthropic%20API%20key%20(optional%20–%20for%20AI%20summary)&envLink=https://console.anthropic.com/)

## What It Does

Aggregates live data from a product's GitHub repo (releases, commits, stars, issues) and RSS feeds (changelog, blog). Displays everything in a clean dashboard with an optional Claude-powered AI summary. No API key required for basic data – add one to enable the AI digest.

## Quick Start

1. Click "Deploy with Vercel" above
2. Edit `config.js` to point at your product's GitHub repo and RSS feeds
3. Optionally add `ANTHROPIC_API_KEY` for the AI summary
4. Done – your dashboard is live

## Configure

Edit `config.js` to set the GitHub org/repo and RSS feed URLs for the product you want to track.

## Run Locally

```bash
git clone https://github.com/forkable-factory/product-intel
cd product-intel
echo "ANTHROPIC_API_KEY=your-key-here" > .env.local
npx vercel dev
```

## Stack

- Vanilla HTML/CSS/JS (zero dependencies)
- Vercel serverless functions
- Claude API (Anthropic) – optional

## Licence

MIT

---

Part of [Forkable Factory](https://github.com/forkable-factory) – physical products should be developed the way software is.

Built by [Roman Martins](https://romanmartins.com)
