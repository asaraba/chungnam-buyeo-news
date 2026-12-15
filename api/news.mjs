import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { collectNewsItems } = require('../src/collector');
const { mergeArticlesInMemory } = require('../src/store');
const { getKstComponents } = require('../src/scheduler');
const { filterArticles } = require('../server');

async function readBundledJson(filename, fallback) {
  try {
    const filePath = path.join(process.cwd(), 'data', filename);
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function GET(request) {
  try {
    const urlObj = new URL(request.url);
    const fresh = urlObj.searchParams.get('fresh') === '1';

    const [bundledDb, bundledRuns] = await Promise.all([
      readBundledJson('news-db.json', { articles: [] }),
      readBundledJson('runs.json', { runs: [] }),
    ]);

    const startedAt = new Date();
    let liveResult = null;
    try {
      liveResult = await collectNewsItems([]);
    } catch (err) {
      console.error('[Vercel /api/news] Live collection error:', err);
    }

    const baseArticles = Array.isArray(bundledDb.articles) ? bundledDb.articles : [];
    const merged = liveResult
      ? mergeArticlesInMemory(baseArticles, liveResult.classified)
      : {
          articles: baseArticles,
          totalCount: baseArticles.length,
          addedCount: 0,
          updatedCount: 0,
          todayAddedCount: 0,
        };

    const filtered = filterArticles(merged.articles, urlObj.searchParams);
    const finishedAt = new Date();

    const liveRun = liveResult
      ? {
          runId: `vercel-${startedAt.getTime()}`,
          trigger: fresh ? 'cloud-manual' : 'cloud-auto',
          startedAt: startedAt.toISOString(),
          finishedAt: finishedAt.toISOString(),
          durationMs: finishedAt.getTime() - startedAt.getTime(),
          fetchedRawCount: liveResult.rawCount,
          matchedCount: liveResult.classified.length,
          totalCount: merged.totalCount,
          addedCount: merged.addedCount,
          updatedCount: merged.updatedCount,
          todayAddedCount: merged.todayAddedCount,
          sourceStats: liveResult.sourceStats,
          errors: liveResult.errors,
        }
      : null;

    const runs = [
      ...(liveRun ? [liveRun] : []),
      ...(Array.isArray(bundledRuns.runs) ? bundledRuns.runs : []),
    ].slice(0, 20);

    return new Response(
      JSON.stringify({
        ...filtered,
        runs,
        meta: {
          todayKst: getKstComponents().dateStr,
          isCollecting: false,
          readOnlyCloud: true,
          lastRun: runs[0] || null,
          settings: { dailyTimes: ['30분마다 자동 갱신'], customKeywords: [] },
        },
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': fresh
            ? 'no-store'
            : 'public, s-maxage=1800, stale-while-revalidate=86400',
        },
      }
    );
  } catch (err) {
    console.error('[Vercel /api/news] Fatal error:', err);
    return Response.json(
      { error: err.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
