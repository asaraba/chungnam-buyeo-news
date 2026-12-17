const {
  DEFAULT_TOPICS,
  classifyMediaType,
  classifyContentCategory,
  matchArticleTopics,
} = require('./mediaClassifier');
const { parseGoogleNewsRss, parseNaverNewsHtml, parseDaumNewsHtml } = require('./parsers');
const { loadSettings, mergeCollectedArticles, appendRun } = require('./store');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let activeRunPromise = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, timeoutMs = 12000, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      });
      if (res.status === 429 && attempt < retries) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }
}

async function fetchGoogleNews(topicId, query) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
  const xml = await fetchWithTimeout(url, 12000, 1);
  return parseGoogleNewsRss(xml, topicId, query);
}

async function fetchNaverNews(topicId, query) {
  const url = `https://search.naver.com/search.naver?where=news&sort=1&query=${encodeURIComponent(query)}`;
  const html = await fetchWithTimeout(url, 12000, 1);
  return parseNaverNewsHtml(html, topicId, query, new Date());
}

async function fetchDaumNews(topicId, query) {
  const url = `https://search.daum.net/search?w=news&sort=recency&q=${encodeURIComponent(query)}`;
  const html = await fetchWithTimeout(url, 12000, 1);
  return parseDaumNewsHtml(html, topicId, query, new Date());
}

function buildTopicPlans(customKeywords = []) {
  const plans = DEFAULT_TOPICS.map((t) => ({
    topicId: t.id,
    googleQuery: t.queries.map((q) => `"${q}"`).join(' OR '),
    portalQueries: t.queries,
    isCustom: false,
  }));

  for (const kw of customKeywords) {
    const clean = String(kw || '').trim();
    if (!clean) continue;
    plans.push({
      topicId: clean,
      googleQuery: `"${clean}"`,
      portalQueries: [clean],
      isCustom: true,
    });
  }

  return plans;
}

function isCollecting() {
  return activeRunPromise !== null;
}

async function collectNewsItems(customKeywords = []) {
  const plans = buildTopicPlans(customKeywords);

  const sourceStats = {
    Google: { raw: 0, ok: 0, fail: 0 },
    Naver: { raw: 0, ok: 0, fail: 0 },
    Daum: { raw: 0, ok: 0, fail: 0 },
  };
  const errors = [];
  const rawItems = [];

  const recordResult = (cName, query, result, isCustom) => {
    if (result.status === 'fulfilled') {
      sourceStats[cName].ok++;
      sourceStats[cName].raw += result.value.length;
      for (const item of result.value) {
        rawItems.push({ ...item, isCustom });
      }
    } else {
      sourceStats[cName].fail++;
      errors.push({
        collector: cName,
        query,
        message: result.reason?.message || String(result.reason),
      });
    }
  };

  for (const plan of plans) {
    const [googleRes] = await Promise.allSettled([
      fetchGoogleNews(plan.topicId, plan.googleQuery),
    ]);
    recordResult('Google', plan.googleQuery, googleRes, plan.isCustom);

    for (const query of plan.portalQueries) {
      const [naverRes, daumRes] = await Promise.allSettled([
        fetchNaverNews(plan.topicId, query),
        fetchDaumNews(plan.topicId, query),
      ]);
      recordResult('Naver', query, naverRes, plan.isCustom);
      recordResult('Daum', query, daumRes, plan.isCustom);
      await sleep(250);
    }
    await sleep(350);
  }

  const classified = [];
  for (const item of rawItems) {
    const topics = item.isCustom
      ? [item.seedTopicId]
      : matchArticleTopics(item, item.seedTopicId);
    if (topics.length === 0) continue;

    const mediaType = classifyMediaType(item.press, item.sourceUrl || item.url);
    const category = classifyContentCategory(item);
    classified.push({
      ...item,
      topics,
      mediaType,
      category,
    });
  }

  return {
    rawCount: rawItems.length,
    classified,
    sourceStats,
    errors,
  };
}

async function runCollection(trigger = 'manual') {
  if (activeRunPromise) {
    return activeRunPromise;
  }

  activeRunPromise = (async () => {
    const startedAt = new Date();
    const settings = await loadSettings();
    const { rawCount, classified, sourceStats, errors } = await collectNewsItems(
      settings.customKeywords
    );

    const mergeResult = await mergeCollectedArticles(classified);
    const finishedAt = new Date();

    const runSummary = {
      runId: `run-${startedAt.getTime()}`,
      trigger,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      fetchedRawCount: rawCount,
      matchedCount: classified.length,
      ...mergeResult,
      sourceStats,
      errors,
    };

    await appendRun(runSummary);
    return runSummary;
  })();

  try {
    return await activeRunPromise;
  } finally {
    activeRunPromise = null;
  }
}

const searchCache = new Map();
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

function buildQueryVariants(token) {
  const variants = new Set([token]);
  if (token.endsWith('여자고등학교')) {
    variants.add(token.slice(0, -6) + '여고');
  } else if (token.endsWith('여고') && token.length >= 3) {
    variants.add(token.slice(0, -2) + '여자고등학교');
  } else if (token.endsWith('여자중학교')) {
    variants.add(token.slice(0, -5) + '여중');
  } else if (token.endsWith('여중') && token.length >= 3) {
    variants.add(token.slice(0, -2) + '여자중학교');
  } else if (token.endsWith('고등학교')) {
    variants.add(token.slice(0, -4) + '고');
  } else if (token.endsWith('고') && token.length >= 3) {
    variants.add(token.slice(0, -1) + '고등학교');
  } else if (token.endsWith('중학교')) {
    variants.add(token.slice(0, -3) + '중');
  } else if (token.endsWith('중') && token.length >= 3) {
    variants.add(token.slice(0, -1) + '중학교');
  } else if (token.endsWith('초등학교')) {
    variants.add(token.slice(0, -4) + '초');
  } else if (token.endsWith('초') && token.length >= 3) {
    variants.add(token.slice(0, -1) + '초등학교');
  }
  return Array.from(variants);
}

function matchesCustomSearch(item, rawQuery) {
  const haystack = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
  const tokens = rawQuery
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;

  // Google News RSS runs an exact-quoted OR query and often omits body snippets; trust exact Google hits.
  if (item.collector === 'Google' && !item.summary) {
    return true;
  }

  // For Naver/Daum (which include snippets and sometimes match page sidebars), require every query
  // token or its exact school abbreviation to appear in title + summary.
  return tokens.every((tok) => {
    const variants = buildQueryVariants(tok);
    return variants.some((v) => haystack.includes(v));
  });
}

/**
 * Live search across Google News RSS, Naver News, and Daum News for any user-entered keyword/school.
 */
async function searchLiveNews(rawQuery, { bypassCache = false } = {}) {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return {
      query: '',
      items: [],
      sourceStats: { Google: 0, Naver: 0, Daum: 0 },
      durationMs: 0,
      cached: false,
    };
  }

  const cacheKey = query.toLowerCase();
  const cachedEntry = searchCache.get(cacheKey);
  if (!bypassCache && cachedEntry && Date.now() - cachedEntry.timestamp < SEARCH_CACHE_TTL_MS) {
    return { ...cachedEntry.data, cached: true };
  }

  const startedAt = Date.now();
  const googleVariants = query.includes(' ')
    ? [query]
    : buildQueryVariants(query).map((v) => `"${v}"`);
  const googleQuery = googleVariants.join(' OR ');
  const portalQuery = query.includes(' ') ? query : `"${query}"`;
  const [googleRes, naverRes, daumRes] = await Promise.allSettled([
    fetchGoogleNews(query, googleQuery),
    fetchNaverNews(query, portalQuery),
    fetchDaumNews(query, portalQuery),
  ]);

  const sourceStats = { Google: 0, Naver: 0, Daum: 0 };
  const rawItems = [];

  for (const [name, res] of [
    ['Google', googleRes],
    ['Naver', naverRes],
    ['Daum', daumRes],
  ]) {
    if (res.status === 'fulfilled') {
      sourceStats[name] = res.value.length;
      rawItems.push(...res.value);
    }
  }

  const classified = [];
  for (const item of rawItems) {
    if (!matchesCustomSearch(item, query)) continue;
    const defaultMatched = matchArticleTopics(item);
    const topics = Array.from(new Set([query, ...defaultMatched]));
    const mediaType = classifyMediaType(item.press, item.sourceUrl || item.url);
    const category = classifyContentCategory(item);
    classified.push({
      ...item,
      topics,
      mediaType,
      category,
    });
  }

  const result = {
    query,
    items: classified,
    sourceStats,
    durationMs: Date.now() - startedAt,
    cached: false,
  };

  if (searchCache.size >= 30) {
    const oldestKey = searchCache.keys().next().value;
    searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, { timestamp: Date.now(), data: result });

  return result;
}

module.exports = {
  collectNewsItems,
  runCollection,
  searchLiveNews,
  buildQueryVariants,
  matchesCustomSearch,
  isCollecting,
};
