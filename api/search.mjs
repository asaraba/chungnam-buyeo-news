import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { searchLiveNews } = require('../src/collector');
const { mergeArticlesInMemory } = require('../src/store');
const { getKstComponents } = require('../src/scheduler');
const { filterArticles } = require('../server');

async function readBundledDb() {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), 'data', 'news-db.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.articles) ? parsed.articles : [];
  } catch {
    return [];
  }
}

export async function GET(request) {
  try {
    const urlObj = new URL(request.url);
    const q = (urlObj.searchParams.get('q') || '').trim();
    if (!q) {
      return Response.json({ error: '검색어를 입력하세요.' }, { status: 400 });
    }

    const fresh = urlObj.searchParams.get('fresh') === '1';
    const [liveResult, storedArticles] = await Promise.all([
      searchLiveNews(q, { bypassCache: fresh }),
      readBundledDb(),
    ]);

    const qLower = q.toLowerCase();
    const matchingStored = storedArticles.filter((a) => {
      const hay = `${a.title} ${a.summary} ${a.press} ${(a.topics || []).join(' ')}`.toLowerCase();
      return hay.includes(qLower);
    });

    const merged = mergeArticlesInMemory(matchingStored, liveResult.items);
    const filterParams = new URLSearchParams(urlObj.searchParams);
    filterParams.set('topic', 'all');
    filterParams.delete('q');
    const result = filterArticles(merged.articles, filterParams);

    return new Response(
      JSON.stringify({
        ...result,
        liveSearch: {
          query: q,
          liveCount: liveResult.items.length,
          sourceStats: liveResult.sourceStats,
          durationMs: liveResult.durationMs,
          cached: liveResult.cached,
        },
        meta: {
          todayKst: getKstComponents().dateStr,
          isCollecting: false,
          readOnlyCloud: true,
          lastRun: null,
          settings: { dailyTimes: ['30분마다 자동 갱신'], customKeywords: [] },
        },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': fresh ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=3600',
        },
      }
    );
  } catch (err) {
    console.error('[Vercel /api/search] Error:', err);
    return Response.json({ error: err.message || 'Search failed' }, { status: 500 });
  }
}
