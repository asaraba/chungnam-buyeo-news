const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { URL } = require('node:url');

const { DEFAULT_TOPICS } = require('./src/mediaClassifier');
const { loadArticles, loadRuns, loadSettings, saveSettings, toggleArticleStar } = require('./src/store');
const { runCollection, isCollecting } = require('./src/collector');
const { getKstComponents, getNextScheduledRunIso, startScheduler } = require('./src/scheduler');

const PORT = Number(process.env.PORT) || 3456;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  return JSON.parse(raw);
}

function getDateCutoffKst(daysAgo) {
  const now = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return getKstComponents(now).dateStr;
}

function filterArticles(articles, query) {
  const todayKst = getKstComponents().dateStr;
  const range = query.get('range') || '7d';
  const exactDate = query.get('date') || '';
  const topic = query.get('topic') || 'all';
  const mediaType = query.get('mediaType') || 'all';
  const q = (query.get('q') || '').trim().toLowerCase();
  const starredOnly = query.get('starred') === 'true';
  const sort = query.get('sort') || 'latest';

  // 1. Date & search & starred base scope (used for topic/media distribution counts)
  let dateCutoff = '';
  if (range === 'today') dateCutoff = todayKst;
  else if (range === '3d') dateCutoff = getDateCutoffKst(2);
  else if (range === '7d') dateCutoff = getDateCutoffKst(6);
  else if (range === '30d') dateCutoff = getDateCutoffKst(29);

  const baseScoped = articles.filter((art) => {
    if (range === 'custom' && exactDate) {
      if (art.publishedDateKST !== exactDate) return false;
    } else if (dateCutoff) {
      if ((art.publishedDateKST || '') < dateCutoff) return false;
    }

    if (starredOnly && !art.starred) return false;

    if (q) {
      const hay = `${art.title} ${art.summary} ${art.press} ${(art.topics || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Compute scope counts for topic & media filters
  const byTopic = {};
  for (const t of DEFAULT_TOPICS) byTopic[t.id] = 0;
  const byMediaType = {
    '중앙지': 0,
    '충남 지역신문': 0,
    '인터넷 신문': 0,
  };

  for (const art of baseScoped) {
    // Count topics matching current mediaType filter
    if (mediaType === 'all' || art.mediaType === mediaType) {
      for (const t of art.topics || []) {
        byTopic[t] = (byTopic[t] || 0) + 1;
      }
    }
    // Count media types matching current topic filter
    if (topic === 'all' || (art.topics || []).includes(topic)) {
      byMediaType[art.mediaType] = (byMediaType[art.mediaType] || 0) + 1;
    }
  }

  // 2. Apply topic & mediaType filter
  const filtered = baseScoped.filter((art) => {
    if (topic !== 'all' && !(art.topics || []).includes(topic)) return false;
    if (mediaType !== 'all' && art.mediaType !== mediaType) return false;
    return true;
  });

  // 3. Sort
  filtered.sort((a, b) => {
    if (sort === 'sources') {
      const diff = (b.collectors?.length || 0) - (a.collectors?.length || 0);
      if (diff !== 0) return diff;
    }
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  // Top press counts in filtered view
  const pressCounter = new Map();
  for (const art of filtered) {
    const p = art.press || '언론사 미상';
    pressCounter.set(p, {
      press: p,
      mediaType: art.mediaType,
      count: (pressCounter.get(p)?.count || 0) + 1,
    });
  }
  const topPress = Array.from(pressCounter.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    articles: filtered,
    stats: {
      totalDbCount: articles.length,
      todayCount: articles.filter((a) => a.publishedDateKST === todayKst).length,
      recent7dCount: articles.filter((a) => (a.publishedDateKST || '') >= getDateCutoffKst(6)).length,
      starredCount: articles.filter((a) => a.starred).length,
      filteredCount: filtered.length,
      byTopic,
      byMediaType,
      topPress,
    },
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${str.replace(/"/g, '""')}"`;
}

function buildCsv(articles) {
  const header = ['발행일(KST)', '주제', '언론구분', '언론사', '제목', '요약', '수집처', 'URL'];
  const rows = articles.map((a) => [
    a.publishedDateKST,
    (a.topics || []).join(' / '),
    a.mediaType,
    a.press,
    a.title,
    a.summary || '',
    (a.collectors || []).join(', '),
    a.url,
  ]);
  return '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

function buildBriefingText(articles, labelDate) {
  const lines = [];
  lines.push(`[충남·부여 교육 뉴스 브리핑] (${labelDate}) 총 ${articles.length}건`);
  lines.push('='.repeat(48));

  const topicOrder = DEFAULT_TOPICS.map((t) => t.id);
  const allTopics = Array.from(new Set([...topicOrder, ...articles.flatMap((a) => a.topics || [])]));

  for (const topic of allTopics) {
    const group = articles.filter((a) => (a.topics || []).includes(topic));
    if (group.length === 0) continue;
    lines.push('');
    lines.push(`■ ${topic} (${group.length}건)`);
    for (const art of group.slice(0, 15)) {
      lines.push(`- [${art.mediaType} · ${art.press}] ${art.title} (${art.publishedDateKST})`);
      lines.push(`  ${art.url}`);
    }
  }

  if (articles.length === 0) {
    lines.push('');
    lines.push('해당 조건에 수집된 뉴스가 없습니다.');
  }

  return lines.join('\n');
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (req.method === 'GET' && pathname === '/api/news') {
    const [articles, runs, settings] = await Promise.all([
      loadArticles(),
      loadRuns(),
      loadSettings(),
    ]);
    const result = filterArticles(articles, urlObj.searchParams);
    return sendJson(res, 200, {
      ...result,
      meta: {
        todayKst: getKstComponents().dateStr,
        isCollecting: isCollecting(),
        lastRun: runs[0] || null,
        nextScheduledRun: getNextScheduledRunIso(settings.dailyTimes),
        settings,
      },
    });
  }

  if (req.method === 'GET' && pathname === '/api/status') {
    const [runs, settings] = await Promise.all([loadRuns(), loadSettings()]);
    return sendJson(res, 200, {
      isCollecting: isCollecting(),
      lastRun: runs[0] || null,
      nextScheduledRun: getNextScheduledRunIso(settings.dailyTimes),
      settings,
    });
  }

  if (req.method === 'POST' && pathname === '/api/collect') {
    const run = await runCollection('manual');
    return sendJson(res, 200, { ok: true, run });
  }

  const starMatch = pathname.match(/^\/api\/articles\/([^/]+)\/star$/);
  if (req.method === 'POST' && starMatch) {
    const updated = await toggleArticleStar(decodeURIComponent(starMatch[1]));
    if (!updated) {
      return sendJson(res, 404, { error: 'Article not found' });
    }
    return sendJson(res, 200, { ok: true, id: updated.id, starred: updated.starred });
  }

  if (req.method === 'GET' && pathname === '/api/runs') {
    const runs = await loadRuns();
    return sendJson(res, 200, { runs });
  }

  if (req.method === 'GET' && pathname === '/api/settings') {
    const settings = await loadSettings();
    return sendJson(res, 200, { settings });
  }

  if (req.method === 'PUT' && pathname === '/api/settings') {
    const body = await readRequestBody(req);
    const sanitized = {};

    if (Array.isArray(body.dailyTimes)) {
      const valid = body.dailyTimes
        .map((t) => String(t).trim())
        .filter((t) => /^\d{2}:\d{2}$/.test(t));
      if (valid.length > 0) sanitized.dailyTimes = Array.from(new Set(valid)).sort();
    }
    if (typeof body.autoCollectOnStart === 'boolean') {
      sanitized.autoCollectOnStart = body.autoCollectOnStart;
    }
    if (Array.isArray(body.customKeywords)) {
      sanitized.customKeywords = body.customKeywords
        .map((k) => String(k).trim())
        .filter(Boolean)
        .slice(0, 10);
    }

    const updated = await saveSettings(sanitized);
    return sendJson(res, 200, { ok: true, settings: updated });
  }

  if (req.method === 'GET' && pathname === '/api/export.csv') {
    const articles = await loadArticles();
    const { articles: filtered } = filterArticles(articles, urlObj.searchParams);
    const csv = buildCsv(filtered);
    const today = getKstComponents().dateStr;
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="chungnam-buyeo-news-${today}.csv"`,
    });
    return res.end(csv);
  }

  if (req.method === 'GET' && pathname === '/api/briefing') {
    const articles = await loadArticles();
    const { articles: filtered } = filterArticles(articles, urlObj.searchParams);
    const today = getKstComponents().dateStr;
    const text = buildBriefingText(filtered, today);
    return sendJson(res, 200, { text, count: filtered.length });
  }

  return sendJson(res, 404, { error: 'API endpoint not found' });
}

async function serveStatic(req, res, urlObj) {
  let reqPath = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;
  reqPath = path.posix.normalize(reqPath);
  const fullPath = path.join(PUBLIC_DIR, reqPath.replace(/^\/+/, ''));

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    return res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not Found');
  }
}

function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (urlObj.pathname.startsWith('/api/')) {
        await handleApi(req, res, urlObj);
      } else {
        await serveStatic(req, res, urlObj);
      }
    } catch (err) {
      console.error('[Server] Request error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: err.message || 'Internal Server Error' });
      }
    }
  });
}

function getLanAddresses() {
  const result = [];
  const nets = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(nets)) {
    for (const info of addrs || []) {
      if (info.family === 'IPv4' && !info.internal) {
        result.push({ name, address: info.address });
      }
    }
  }
  return result;
}

if (require.main === module) {
  const server = createAppServer();
  server.listen(PORT, '0.0.0.0', () => {
    const lanList = getLanAddresses();
    console.log(`========================================================`);
    console.log(`  충남·부여 교육 뉴스 수집 대시보드 실행 중`);
    console.log(`  내 PC 접속:   http://localhost:${PORT}`);
    for (const lan of lanList) {
      console.log(`  내부망 접속:  http://${lan.address}:${PORT} (${lan.name})`);
    }
    console.log(`========================================================`);
    startScheduler();
  });
}

module.exports = {
  createAppServer,
  filterArticles,
  buildCsv,
  buildBriefingText,
};
