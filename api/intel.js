// Product Intel — aggregates GitHub releases, changelog RSS, blog RSS, and repo stats
// All fetching is server-side to avoid CORS and keep API keys off the client

const { CONFIG } = require('../config');

function extractTag(xml, tag) {
  const re = new RegExp(
    `<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`,
    'i'
  );
  const m = xml.match(re);
  if (!m) return '';
  return (m[1] ?? m[2] ?? '').trim();
}

function parseRSS(xml, limit = 8) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml)) !== null && items.length < limit) {
    const raw = m[1];
    items.push({
      title: extractTag(raw, 'title').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
      link: extractTag(raw, 'link') || extractTag(raw, 'guid'),
      pubDate: extractTag(raw, 'pubDate'),
      description: extractTag(raw, 'description')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&nbsp;/g, ' ')
        .trim()
        .slice(0, 280),
    });
  }
  return items;
}

function formatReleaseNotes(body) {
  if (!body) return '';
  // Strip markdown links, collapse whitespace, truncate
  return body
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/#{1,6}\s*/g, '')
    .replace(/\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 500);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  // Cache for 20 minutes
  res.setHeader('Cache-Control', 's-maxage=1200, stale-while-revalidate=300');

  const ghOrg = CONFIG.github.org;
  const ghRepo = CONFIG.github.repo;
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'product-intel/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  try {
    // Build fetch array: GitHub endpoints are always included
    const fetches = [
      fetch(`https://api.github.com/repos/${ghOrg}/${ghRepo}/releases?per_page=10`, { headers: ghHeaders }),
      fetch(`https://api.github.com/repos/${ghOrg}/${ghRepo}`, { headers: ghHeaders }),
      fetch(`https://api.github.com/repos/${ghOrg}/${ghRepo}/commits?per_page=20`, { headers: ghHeaders }),
    ];

    // Conditionally add RSS feeds
    const changelogEnabled = CONFIG.feeds.changelog.enabled && CONFIG.feeds.changelog.url;
    const blogEnabled = CONFIG.feeds.blog.enabled && CONFIG.feeds.blog.url;

    if (changelogEnabled) {
      fetches.push(fetch(CONFIG.feeds.changelog.url));
    }
    if (blogEnabled) {
      fetches.push(fetch(CONFIG.feeds.blog.url));
    }

    const results = await Promise.all(fetches);

    // Parse GitHub responses (always indices 0, 1, 2)
    const [releasesRes, repoRes, commitsRes] = results;
    const [releases, repo, commits] = await Promise.all([
      releasesRes.ok ? releasesRes.json() : [],
      repoRes.ok ? repoRes.json() : {},
      commitsRes.ok ? commitsRes.json() : [],
    ]);

    // Parse RSS feeds
    let changelogXml = '';
    let blogXml = '';
    let idx = 3;

    if (changelogEnabled) {
      changelogXml = results[idx].ok ? await results[idx].text() : '';
      idx++;
    }
    if (blogEnabled) {
      blogXml = results[idx].ok ? await results[idx].text() : '';
      idx++;
    }

    // Changelog + blog RSS
    const changelog = parseRSS(changelogXml, 6);
    const blog = parseRSS(blogXml, 5);

    // Format releases
    const formattedReleases = (Array.isArray(releases) ? releases : [])
      .filter(r => !r.draft && !r.prerelease)
      .slice(0, 8)
      .map(r => ({
        version: r.tag_name,
        date: r.published_at,
        notes: formatReleaseNotes(r.body),
        url: r.html_url,
      }));

    // Recent commit messages (deduplicated noise)
    const recentCommits = (Array.isArray(commits) ? commits : [])
      .slice(0, 12)
      .map(c => ({
        message: (c.commit?.message ?? '').split('\n')[0].slice(0, 120),
        date: c.commit?.author?.date,
        author: c.commit?.author?.name,
        url: c.html_url,
      }));

    // Repo stats
    const repoStats = {
      stars: repo.stargazers_count,
      forks: repo.forks_count,
      openIssues: repo.open_issues_count,
      latestVersion: formattedReleases[0]?.version ?? null,
      language: repo.language,
      updatedAt: repo.updated_at,
    };

    // Release velocity: releases in the last 30 days
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentReleaseCount = formattedReleases.filter(
      r => new Date(r.date).getTime() > thirtyDaysAgo
    ).length;

    // Build AI summary payload
    const anthropicKey = process.env.ANTHROPIC_API_KEY;
    let summary = null;

    if (CONFIG.ai.enabled && anthropicKey && (formattedReleases.length > 0 || changelog.length > 0)) {
      const productName = CONFIG.name;
      const context = [
        `Latest version: ${formattedReleases[0]?.version ?? 'unknown'} (${formattedReleases[0]?.date?.slice(0, 10) ?? ''})`,
        `Releases in last 30 days: ${recentReleaseCount}`,
        `Recent release notes (latest): ${formattedReleases[0]?.notes?.slice(0, 300) ?? ''}`,
        `Latest changelog entry: ${changelog[0]?.title ?? ''} — ${changelog[0]?.description?.slice(0, 200) ?? ''}`,
        `Recent changelog titles: ${changelog.slice(1, 4).map(c => c.title).join('; ')}`,
        `Recent blog titles: ${blog.slice(0, 3).map(r => r.title).join('; ')}`,
        `Latest commits: ${recentCommits.slice(0, 5).map(c => c.message).join('; ')}`,
      ].join('\n');

      try {
        const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': anthropicKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: CONFIG.ai.model,
            max_tokens: CONFIG.ai.maxTokens,
            system: CONFIG.ai.systemPrompt,
            messages: [{ role: 'user', content: `Product activity data for ${productName}:\n${context}\n\nWrite the 2-sentence summary now.` }],
          }),
        });
        if (claudeRes.ok) {
          const cd = await claudeRes.json();
          summary = cd.content?.[0]?.text?.trim() ?? null;
        }
      } catch {
        // summary stays null — not critical
      }
    }

    return res.status(200).json({
      fetchedAt: new Date().toISOString(),
      config: {
        github: CONFIG.github,
        feeds: {
          changelog: { label: CONFIG.feeds.changelog.label, enabled: CONFIG.feeds.changelog.enabled },
          blog: { label: CONFIG.feeds.blog.label, enabled: CONFIG.feeds.blog.enabled },
        },
      },
      summary,
      repoStats,
      recentReleaseCount,
      releases: formattedReleases,
      changelog,
      blog,
      recentCommits,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message ?? 'Failed to fetch product data' });
  }
}
