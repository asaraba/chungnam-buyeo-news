const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { toKstDateString } = require('./parsers');
const { classifyContentCategory } = require('./mediaClassifier');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'news-db.json');
const RUNS_PATH = path.join(DATA_DIR, 'runs.json');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');

const DEFAULT_SETTINGS = {
  dailyTimes: ['07:30', '18:00'],
  autoCollectOnStart: true,
  customKeywords: [],
};

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(filePath, data) {
  await ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

function normalizeForKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9가-힣]/g, '');
}

function makeDedupeKey(article) {
  const normPress = normalizeForKey(article.press || '');
  const normTitle = normalizeForKey(article.title || '');
  const raw = `${normPress}::${normTitle}`;
  return crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16);
}

function isGoogleRedirectUrl(url) {
  return typeof url === 'string' && url.includes('news.google.com/rss/articles');
}

function isDaumRedirectUrl(url) {
  return typeof url === 'string' && url.includes('cp.news.search.daum.net');
}

/**
 * Choose the cleanest direct article URL when merging duplicates.
 */
function pickBetterUrl(existingUrl, incomingUrl) {
  if (!existingUrl) return incomingUrl;
  if (!incomingUrl) return existingUrl;
  const existingScore = isGoogleRedirectUrl(existingUrl) ? 1 : isDaumRedirectUrl(existingUrl) ? 2 : 3;
  const incomingScore = isGoogleRedirectUrl(incomingUrl) ? 1 : isDaumRedirectUrl(incomingUrl) ? 2 : 3;
  return incomingScore > existingScore ? incomingUrl : existingUrl;
}

async function loadArticles() {
  const data = await readJsonSafe(DB_PATH, { articles: [] });
  const list = Array.isArray(data.articles) ? data.articles : [];
  return list.map((a) => ({
    ...a,
    category: a.category || classifyContentCategory(a),
    read: Boolean(a.read),
  }));
}

async function saveArticles(articles) {
  await writeJsonAtomic(DB_PATH, {
    updatedAt: new Date().toISOString(),
    count: articles.length,
    articles,
  });
}

async function loadRuns() {
  const data = await readJsonSafe(RUNS_PATH, { runs: [] });
  return Array.isArray(data.runs) ? data.runs : [];
}

async function appendRun(run) {
  const runs = await loadRuns();
  runs.unshift(run);
  const trimmed = runs.slice(0, 50);
  await writeJsonAtomic(RUNS_PATH, { runs: trimmed });
  return trimmed;
}

async function loadSettings() {
  const saved = await readJsonSafe(SETTINGS_PATH, {});
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    dailyTimes: Array.isArray(saved.dailyTimes) && saved.dailyTimes.length > 0
      ? saved.dailyTimes
      : DEFAULT_SETTINGS.dailyTimes,
    customKeywords: Array.isArray(saved.customKeywords) ? saved.customKeywords : [],
  };
}

async function saveSettings(nextSettings) {
  const current = await loadSettings();
  const merged = {
    ...current,
    ...nextSettings,
  };
  await writeJsonAtomic(SETTINGS_PATH, merged);
  return merged;
}

/**
 * Merge newly collected articles into an existing array in memory (pure).
 * Returns { articles, totalCount, addedCount, updatedCount, todayAddedCount }.
 */
function mergeArticlesInMemory(existing, incomingArticles) {
  const map = new Map();

  for (const art of existing || []) {
    map.set(art.id, { ...art });
  }

  const todayKst = toKstDateString(new Date());
  let addedCount = 0;
  let updatedCount = 0;
  let todayAddedCount = 0;

  for (const item of incomingArticles) {
    const id = makeDedupeKey(item);
    const prev = map.get(id);

    if (!prev) {
      const created = {
        id,
        title: item.title,
        summary: item.summary || '',
        url: item.url,
        press: item.press,
        mediaType: item.mediaType,
        category: item.category || classifyContentCategory(item),
        topics: item.topics || [],
        publishedAt: item.publishedAt,
        publishedDateKST: item.publishedDateKST || toKstDateString(item.publishedAt),
        collectors: item.collector ? [item.collector] : [],
        collectedAt: new Date().toISOString(),
        starred: false,
        read: false,
      };
      map.set(id, created);
      addedCount++;
      if (created.publishedDateKST === todayKst) {
        todayAddedCount++;
      }
    } else {
      let changed = false;
      const mergedTopics = Array.from(new Set([...(prev.topics || []), ...(item.topics || [])]));
      if (mergedTopics.length !== (prev.topics || []).length) {
        prev.topics = mergedTopics;
        changed = true;
      }

      const mergedCollectors = Array.from(
        new Set([...(prev.collectors || []), ...(item.collector ? [item.collector] : [])])
      );
      if (mergedCollectors.length !== (prev.collectors || []).length) {
        prev.collectors = mergedCollectors;
        changed = true;
      }

      const betterUrl = pickBetterUrl(prev.url, item.url);
      if (betterUrl !== prev.url) {
        prev.url = betterUrl;
        changed = true;
      }

      if ((!prev.summary || item.summary.length > prev.summary.length) && item.summary) {
        prev.summary = item.summary;
        changed = true;
      }

      const nextCategory = item.category || classifyContentCategory(prev);
      if (prev.category !== nextCategory) {
        prev.category = nextCategory;
        changed = true;
      }

      if (item.collector === 'Google' && item.publishedAt && prev.collectors.length === 1 && prev.collectors[0] !== 'Google') {
        prev.publishedAt = item.publishedAt;
        prev.publishedDateKST = toKstDateString(item.publishedAt);
        changed = true;
      }

      if (changed) {
        updatedCount++;
      }
    }
  }

  // Keep DB lean: prune unstarred articles that belong ONLY to '교육이슈' and are older than 45 days
  const issueCutoff = toKstDateString(new Date(Date.now() - 45 * 24 * 60 * 60 * 1000));
  const all = Array.from(map.values())
    .filter((a) => {
      if (a.starred) return true;
      const isOnlyIssue = Array.isArray(a.topics) && a.topics.length === 1 && a.topics[0] === '교육이슈';
      if (isOnlyIssue && (a.publishedDateKST || '') < issueCutoff) {
        return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  return {
    articles: all,
    totalCount: all.length,
    addedCount,
    updatedCount,
    todayAddedCount,
  };
}

/**
 * Merge newly collected articles into the persistent store.
 * Returns { totalCount, addedCount, updatedCount, todayAddedCount }.
 */
async function mergeCollectedArticles(incomingArticles) {
  const existing = await loadArticles();
  const result = mergeArticlesInMemory(existing, incomingArticles);
  await saveArticles(result.articles);

  return {
    totalCount: result.totalCount,
    addedCount: result.addedCount,
    updatedCount: result.updatedCount,
    todayAddedCount: result.todayAddedCount,
  };
}

async function toggleArticleStar(articleId) {
  const articles = await loadArticles();
  const target = articles.find((a) => a.id === articleId);
  if (!target) return null;
  target.starred = !target.starred;
  await saveArticles(articles);
  return target;
}

async function toggleArticleRead(articleId) {
  const articles = await loadArticles();
  const target = articles.find((a) => a.id === articleId);
  if (!target) return null;
  target.read = !target.read;
  await saveArticles(articles);
  return target;
}

async function markArticlesRead(articleIds = []) {
  const idSet = new Set(articleIds);
  if (idSet.size === 0) return 0;
  const articles = await loadArticles();
  let updated = 0;
  for (const art of articles) {
    if (idSet.has(art.id) && !art.read) {
      art.read = true;
      updated++;
    }
  }
  if (updated > 0) {
    await saveArticles(articles);
  }
  return updated;
}

module.exports = {
  DATA_DIR,
  makeDedupeKey,
  loadArticles,
  saveArticles,
  loadRuns,
  appendRun,
  loadSettings,
  saveSettings,
  mergeArticlesInMemory,
  mergeCollectedArticles,
  toggleArticleStar,
  toggleArticleRead,
  markArticlesRead,
};
