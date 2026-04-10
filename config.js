// config.js — Edit this file to customise for your product
const CONFIG = {
  name: 'Product Intel',
  tagline: "What's shipping",

  github: {
    org: 'your-org',
    repo: 'your-repo'
  },

  feeds: {
    changelog: {
      url: 'https://example.com/changelog/rss/',
      label: 'Changelog',
      enabled: true
    },
    blog: {
      url: 'https://example.com/blog/rss/',
      label: 'Blog',
      enabled: true
    }
  },

  ai: {
    enabled: true,
    model: 'claude-haiku-4-5-20251001',
    maxTokens: 180,
    systemPrompt: 'You are a concise product analyst. Given product activity data, write a 2-sentence summary of recent activity. Be specific. Plain text only.'
  }
};

if (typeof module !== 'undefined') module.exports = { CONFIG };
