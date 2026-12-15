const state = {
  topic: 'all',
  mediaType: 'all',
  range: '7d',
  date: '',
  q: '',
  starred: false,
  sort: 'latest',
  view: 'card',
  articles: [],
  stats: null,
  meta: null,
  runs: [],
  staticMode: false,
};

let staticCache = null;
const STAR_STORAGE_KEY = 'newsmoa_stars_v1';

const els = {
  liveDot: document.getElementById('liveDot'),
  kstTodayLabel: document.getElementById('kstTodayLabel'),
  scheduleStatusLabel: document.getElementById('scheduleStatusLabel'),
  collectNowBtn: document.getElementById('collectNowBtn'),
  copyBriefingBtn: document.getElementById('copyBriefingBtn'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  openRunsBtn: document.getElementById('openRunsBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),

  kpiTodayCount: document.getElementById('kpiTodayCount'),
  kpi7dCount: document.getElementById('kpi7dCount'),
  kpiTotalCount: document.getElementById('kpiTotalCount'),
  kpiChungnam: document.getElementById('kpiChungnam'),
  kpiBuyeoEdu: document.getElementById('kpiBuyeoEdu'),
  kpiBuyeoHigh: document.getElementById('kpiBuyeoHigh'),

  mediaAllCount: document.getElementById('mediaAllCount'),
  mediaNationalCount: document.getElementById('mediaNationalCount'),
  mediaRegionalCount: document.getElementById('mediaRegionalCount'),
  mediaInternetCount: document.getElementById('mediaInternetCount'),
  distNational: document.getElementById('distNational'),
  distRegional: document.getElementById('distRegional'),
  distInternet: document.getElementById('distInternet'),
  topPressList: document.getElementById('topPressList'),
  lastRunMeta: document.getElementById('lastRunMeta'),

  topicTabs: document.getElementById('topicTabs'),
  exactDateInput: document.getElementById('exactDateInput'),
  searchInput: document.getElementById('searchInput'),
  starredFilterBtn: document.getElementById('starredFilterBtn'),
  starredCountBadge: document.getElementById('starredCountBadge'),
  sortSelect: document.getElementById('sortSelect'),
  filteredCountLabel: document.getElementById('filteredCountLabel'),
  activeFilterDescription: document.getElementById('activeFilterDescription'),
  resetFiltersBtn: document.getElementById('resetFiltersBtn'),
  newsFeed: document.getElementById('newsFeed'),

  runsModal: document.getElementById('runsModal'),
  runsModalBody: document.getElementById('runsModalBody'),
  settingsModal: document.getElementById('settingsModal'),
  settingsForm: document.getElementById('settingsForm'),
  dailyTimesInput: document.getElementById('dailyTimesInput'),
  autoStartCheckbox: document.getElementById('autoStartCheckbox'),
  customKeywordsInput: document.getElementById('customKeywordsInput'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;
let searchDebounce = null;
let pollTimer = null;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 3200);
}

function formatKstDateTime(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function formatRelativeKst(isoString, dateStr) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return dateStr || '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin >= 0 && diffMin < 60) return `${diffMin}분 전 (${dateStr})`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour >= 0 && diffHour < 24) return `${diffHour}시간 전 (${dateStr})`;
  return formatKstDateTime(isoString);
}

function formatKoreanFullDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T00:00:00+09:00`);
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(d);
}

function buildQueryParams() {
  const params = new URLSearchParams();
  params.set('topic', state.topic);
  params.set('mediaType', state.mediaType);
  params.set('range', state.range);
  if (state.range === 'custom' && state.date) {
    params.set('date', state.date);
  }
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.starred) params.set('starred', 'true');
  params.set('sort', state.sort);
  return params;
}

function getTopicBadgeClass(topic) {
  if (topic === '충남교육청') return 'badge-topic-chungnam';
  if (topic === '부여교육지원청') return 'badge-topic-buyeo-edu';
  if (topic === '부여고등학교') return 'badge-topic-buyeo-high';
  return 'badge-topic-custom';
}

function getMediaBadgeClass(mediaType) {
  if (mediaType === '중앙지') return 'badge-media-national';
  if (mediaType === '충남 지역신문') return 'badge-media-regional';
  return 'badge-media-internet';
}

function renderTopicTabs(customKeywords = []) {
  const baseTopics = [
    { id: 'all', label: '전체 주제' },
    { id: '충남교육청', label: '충남교육청' },
    { id: '부여교육지원청', label: '부여교육지원청' },
    { id: '부여고등학교', label: '부여고등학교' },
  ];
  for (const kw of customKeywords) {
    if (!baseTopics.some((t) => t.id === kw)) {
      baseTopics.push({ id: kw, label: kw });
    }
  }

  els.topicTabs.innerHTML = baseTopics
    .map(
      (t) =>
        `<button class="topic-tab ${state.topic === t.id ? 'active' : ''}" data-topic="${escapeHtml(t.id)}" type="button">${escapeHtml(t.label)}</button>`
    )
    .join('');

  els.topicTabs.querySelectorAll('.topic-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.topic = btn.dataset.topic;
      fetchNews();
    });
  });
}

function renderDashboard() {
  const { articles, stats, meta } = state;
  if (!stats || !meta) return;

  // Masthead metadata
  els.kstTodayLabel.textContent = formatKoreanFullDate(meta.todayKst);
  const times = (meta.settings?.dailyTimes || []).join(', ');
  if (state.staticMode) {
    els.liveDot.classList.remove('collecting');
    els.scheduleStatusLabel.textContent = '클라우드 공개 모드 · 매일 자동 업데이트';
    els.collectNowBtn.classList.add('hidden');
    els.openSettingsBtn.classList.add('hidden');
  } else if (meta.readOnlyCloud) {
    els.liveDot.classList.remove('collecting');
    els.scheduleStatusLabel.textContent = '클라우드 실시간 모드 · 30분마다 자동 갱신';
    els.collectNowBtn.classList.remove('hidden');
    els.openSettingsBtn.classList.add('hidden');
    els.collectNowBtn.disabled = false;
    els.collectNowBtn.querySelector('.btn-icon').classList.remove('spin');
    els.collectNowBtn.querySelector('.btn-label').textContent = '지금 뉴스 수집';
  } else if (meta.isCollecting) {
    els.liveDot.classList.add('collecting');
    els.scheduleStatusLabel.textContent = '실시간 뉴스 수집 중...';
    els.collectNowBtn.classList.remove('hidden');
    els.openSettingsBtn.classList.remove('hidden');
    els.collectNowBtn.disabled = true;
    els.collectNowBtn.querySelector('.btn-icon').classList.add('spin');
    els.collectNowBtn.querySelector('.btn-label').textContent = '수집 중...';
    scheduleStatusPoll();
  } else {
    els.liveDot.classList.remove('collecting');
    els.scheduleStatusLabel.textContent = times ? `매일 자동수집 (${times})` : '수동 수집 모드';
    els.collectNowBtn.classList.remove('hidden');
    els.openSettingsBtn.classList.remove('hidden');
    els.collectNowBtn.disabled = false;
    els.collectNowBtn.querySelector('.btn-icon').classList.remove('spin');
    els.collectNowBtn.querySelector('.btn-label').textContent = '지금 뉴스 수집';
  }

  // Last run info
  if (meta.lastRun) {
    els.lastRunMeta.textContent = `최근 수집: ${formatKstDateTime(meta.lastRun.finishedAt)} (+${meta.lastRun.addedCount}건)`;
  } else {
    els.lastRunMeta.textContent = '수집 이력 없음';
  }

  // KPIs
  els.kpiTodayCount.textContent = stats.todayCount.toLocaleString();
  els.kpi7dCount.textContent = stats.recent7dCount.toLocaleString();
  els.kpiTotalCount.textContent = stats.totalDbCount.toLocaleString();
  els.kpiChungnam.textContent = (stats.byTopic['충남교육청'] || 0).toLocaleString();
  els.kpiBuyeoEdu.textContent = (stats.byTopic['부여교육지원청'] || 0).toLocaleString();
  els.kpiBuyeoHigh.textContent = (stats.byTopic['부여고등학교'] || 0).toLocaleString();
  els.starredCountBadge.textContent = stats.starredCount.toLocaleString();

  document.querySelectorAll('.kpi-card').forEach((card) => {
    card.classList.toggle('active-card', card.dataset.topicPick === state.topic);
  });

  // Media breakdown
  const nat = stats.byMediaType['중앙지'] || 0;
  const reg = stats.byMediaType['충남 지역신문'] || 0;
  const inet = stats.byMediaType['인터넷 신문'] || 0;
  const totalMedia = nat + reg + inet;

  els.mediaAllCount.textContent = totalMedia.toLocaleString();
  els.mediaNationalCount.textContent = nat.toLocaleString();
  els.mediaRegionalCount.textContent = reg.toLocaleString();
  els.mediaInternetCount.textContent = inet.toLocaleString();

  if (totalMedia > 0) {
    els.distNational.style.width = `${(nat / totalMedia) * 100}%`;
    els.distRegional.style.width = `${(reg / totalMedia) * 100}%`;
    els.distInternet.style.width = `${(inet / totalMedia) * 100}%`;
  } else {
    els.distNational.style.width = '0%';
    els.distRegional.style.width = '0%';
    els.distInternet.style.width = '0%';
  }

  document.querySelectorAll('.media-pill').forEach((pill) => {
    pill.classList.toggle('active', pill.dataset.media === state.mediaType);
  });

  // Top press chips
  if (stats.topPress && stats.topPress.length > 0) {
    els.topPressList.innerHTML = stats.topPress
      .map(
        (p) =>
          `<button class="press-chip" data-press="${escapeHtml(p.press)}" type="button" title="${escapeHtml(p.mediaType)}">${escapeHtml(p.press)} <em>${p.count}</em></button>`
      )
      .join('');
    els.topPressList.querySelectorAll('.press-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.q = chip.dataset.press;
        els.searchInput.value = state.q;
        fetchNews();
      });
    });
  } else {
    els.topPressList.innerHTML = '<span class="muted-text">표시할 언론사가 없습니다.</span>';
  }

  // Topic tabs & range controls
  renderTopicTabs(meta.settings?.customKeywords || []);
  document.querySelectorAll('.range-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.range === state.range);
  });
  els.exactDateInput.classList.toggle('active', state.range === 'custom' && Boolean(state.date));
  els.starredFilterBtn.classList.toggle('active', state.starred);

  // Filter summary
  els.filteredCountLabel.textContent = stats.filteredCount.toLocaleString();
  const activeDescParts = [];
  if (state.topic !== 'all') activeDescParts.push(`주제: ${state.topic}`);
  if (state.mediaType !== 'all') activeDescParts.push(`매체: ${state.mediaType}`);
  if (state.range === 'custom' && state.date) activeDescParts.push(`날짜: ${state.date}`);
  if (state.q.trim()) activeDescParts.push(`검색어: "${state.q.trim()}"`);
  if (state.starred) activeDescParts.push('중요 기사만');
  els.activeFilterDescription.textContent = activeDescParts.length
    ? `(${activeDescParts.join(' · ')})`
    : '';
  const hasFilters =
    state.topic !== 'all' ||
    state.mediaType !== 'all' ||
    state.range !== '7d' ||
    Boolean(state.q.trim()) ||
    state.starred;
  els.resetFiltersBtn.classList.toggle('hidden', !hasFilters);

  // Render articles
  els.newsFeed.className = `news-feed view-${state.view}`;
  if (articles.length === 0) {
    els.newsFeed.innerHTML = `
      <div class="empty-state">
        <p><strong>선택한 조건에 해당하는 뉴스가 없습니다.</strong></p>
        <p class="muted-text">기간을 '전체'로 변경하거나 상단의 [지금 뉴스 수집] 버튼을 눌러 최신 기사를 가져와 보세요.</p>
      </div>
    `;
    return;
  }

  els.newsFeed.innerHTML = articles
    .map((art) => {
      const topicBadges = (art.topics || [])
        .map((t) => `<span class="badge ${getTopicBadgeClass(t)}">${escapeHtml(t)}</span>`)
        .join('');
      const mediaBadge = `<span class="badge ${getMediaBadgeClass(art.mediaType)}">${escapeHtml(art.mediaType)}</span>`;
      const collectorTags = (art.collectors || [])
        .map((c) => `<span class="collector-tag">${escapeHtml(c)}</span>`)
        .join('');
      const summaryHtml = art.summary
        ? `<p class="news-summary">${escapeHtml(art.summary)}</p>`
        : '';

      return `
        <article class="news-card">
          <div>
            <div class="news-card-top">
              <div class="badges-wrap">
                ${topicBadges}
                ${mediaBadge}
              </div>
              <button
                class="star-btn ${art.starred ? 'starred' : ''}"
                data-star-id="${escapeHtml(art.id)}"
                type="button"
                title="중요 기사 표시"
              >${art.starred ? '★' : '☆'}</button>
            </div>
            <h3 class="news-title">
              <a href="${escapeHtml(art.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.title)}</a>
            </h3>
            ${summaryHtml}
          </div>
          <div class="news-meta">
            <div class="news-meta-left">
              <span class="press-name">${escapeHtml(art.press)}</span>
              <span>·</span>
              <span>${escapeHtml(formatRelativeKst(art.publishedAt, art.publishedDateKST))}</span>
            </div>
            <div class="collectors-wrap" title="수집 검색엔진">${collectorTags}</div>
          </div>
        </article>
      `;
    })
    .join('');

  els.newsFeed.querySelectorAll('[data-star-id]').forEach((btn) => {
    btn.addEventListener('click', () => toggleStar(btn.dataset.starId));
  });
}

function getKstDateString(daysAgo = 0) {
  const kst = new Date(Date.now() - daysAgo * 86400000 + 9 * 3600000);
  return kst.toISOString().slice(0, 10);
}

function getLocalStars() {
  try {
    return new Set(JSON.parse(localStorage.getItem(STAR_STORAGE_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveLocalStars(starSet) {
  try {
    localStorage.setItem(STAR_STORAGE_KEY, JSON.stringify(Array.from(starSet)));
  } catch {
    // ignore storage quota errors
  }
}

async function loadStaticData() {
  if (!staticCache) {
    const [dbRes, runsRes] = await Promise.all([
      fetch('./data/news-db.json', { cache: 'no-store' }),
      fetch('./data/runs.json', { cache: 'no-store' }).catch(() => null),
    ]);
    if (!dbRes.ok) throw new Error('뉴스 데이터를 불러오지 못했습니다.');
    const dbData = await dbRes.json();
    const runsData = runsRes && runsRes.ok ? await runsRes.json() : { runs: [] };
    staticCache = {
      articles: Array.isArray(dbData.articles) ? dbData.articles : [],
      runs: Array.isArray(runsData.runs) ? runsData.runs : [],
    };
  }
  const starSet = getLocalStars();
  return {
    articles: staticCache.articles.map((a) => ({
      ...a,
      starred: starSet.has(a.id) || Boolean(a.starred),
    })),
    runs: staticCache.runs,
  };
}

function computeStaticResponse(rawArticles, runs) {
  const todayKst = getKstDateString(0);
  let dateCutoff = '';
  if (state.range === 'today') dateCutoff = todayKst;
  else if (state.range === '3d') dateCutoff = getKstDateString(2);
  else if (state.range === '7d') dateCutoff = getKstDateString(6);
  else if (state.range === '30d') dateCutoff = getKstDateString(29);

  const q = state.q.trim().toLowerCase();
  const baseScoped = rawArticles.filter((art) => {
    if (state.range === 'custom' && state.date) {
      if (art.publishedDateKST !== state.date) return false;
    } else if (dateCutoff) {
      if ((art.publishedDateKST || '') < dateCutoff) return false;
    }
    if (state.starred && !art.starred) return false;
    if (q) {
      const hay = `${art.title} ${art.summary} ${art.press} ${(art.topics || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const byTopic = { 충남교육청: 0, 부여교육지원청: 0, 부여고등학교: 0 };
  const byMediaType = { 중앙지: 0, '충남 지역신문': 0, '인터넷 신문': 0 };

  for (const art of baseScoped) {
    if (state.mediaType === 'all' || art.mediaType === state.mediaType) {
      for (const t of art.topics || []) byTopic[t] = (byTopic[t] || 0) + 1;
    }
    if (state.topic === 'all' || (art.topics || []).includes(state.topic)) {
      byMediaType[art.mediaType] = (byMediaType[art.mediaType] || 0) + 1;
    }
  }

  const filtered = baseScoped.filter((art) => {
    if (state.topic !== 'all' && !(art.topics || []).includes(state.topic)) return false;
    if (state.mediaType !== 'all' && art.mediaType !== state.mediaType) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (state.sort === 'sources') {
      const diff = (b.collectors?.length || 0) - (a.collectors?.length || 0);
      if (diff !== 0) return diff;
    }
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const pressCounter = new Map();
  for (const art of filtered) {
    const p = art.press || '언론사 미상';
    pressCounter.set(p, { press: p, mediaType: art.mediaType, count: (pressCounter.get(p)?.count || 0) + 1 });
  }
  const topPress = Array.from(pressCounter.values()).sort((a, b) => b.count - a.count).slice(0, 10);

  return {
    articles: filtered,
    stats: {
      totalDbCount: rawArticles.length,
      todayCount: rawArticles.filter((a) => a.publishedDateKST === todayKst).length,
      recent7dCount: rawArticles.filter((a) => (a.publishedDateKST || '') >= getKstDateString(6)).length,
      starredCount: rawArticles.filter((a) => a.starred).length,
      filteredCount: filtered.length,
      byTopic,
      byMediaType,
      topPress,
    },
    meta: {
      todayKst,
      isCollecting: false,
      lastRun: runs[0] || null,
      settings: { dailyTimes: ['07:30', '18:00'], customKeywords: [] },
    },
  };
}

async function fetchNews(extraParams = {}) {
  try {
    if (!state.staticMode) {
      const params = buildQueryParams();
      for (const [k, v] of Object.entries(extraParams)) {
        params.set(k, v);
      }
      const res = await fetch(`./api/news?${params.toString()}`);
      const ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.includes('application/json')) {
        const data = await res.json();
        let articles = data.articles || [];
        const stats = data.stats;
        if (data.meta?.readOnlyCloud) {
          const stars = getLocalStars();
          articles = articles.map((a) => ({
            ...a,
            starred: stars.has(a.id) || Boolean(a.starred),
          }));
          if (state.starred) {
            articles = articles.filter((a) => a.starred);
            stats.filteredCount = articles.length;
          }
          stats.starredCount = stars.size;
        }
        state.articles = articles;
        state.stats = stats;
        state.meta = data.meta;
        state.runs = data.runs || state.runs;
        renderDashboard();
        return;
      }
      state.staticMode = true;
    }

    const { articles: rawArticles, runs } = await loadStaticData();
    const data = computeStaticResponse(rawArticles, runs);
    state.articles = data.articles;
    state.stats = data.stats;
    state.meta = data.meta;
    state.runs = runs;
    renderDashboard();
  } catch (err) {
    showToast(err.message);
  }
}

function scheduleStatusPoll() {
  if (pollTimer) return;
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    try {
      const res = await fetch('/api/status');
      const status = await res.json();
      if (status.isCollecting) {
        scheduleStatusPoll();
      } else {
        await fetchNews();
      }
    } catch {
      // ignore transient poll error
    }
  }, 2000);
}

async function collectNow() {
  els.collectNowBtn.disabled = true;
  els.collectNowBtn.querySelector('.btn-icon').classList.add('spin');
  els.collectNowBtn.querySelector('.btn-label').textContent = '수집 중...';
  els.liveDot.classList.add('collecting');
  els.scheduleStatusLabel.textContent = '중앙지·지역신문·인터넷신문 수집 중...';

  try {
    if (state.meta?.readOnlyCloud) {
      await fetchNews({ fresh: '1' });
      const last = state.meta?.lastRun;
      showToast(
        last
          ? `실시간 수집 완료! 신규 +${last.addedCount}건 (전체 ${state.stats?.totalDbCount || 0}건)`
          : '최신 뉴스를 불러왔습니다.'
      );
      return;
    }
    const res = await fetch('./api/collect', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '수집에 실패했습니다.');
    const r = data.run;
    showToast(`수집 완료! 신규 ${r.addedCount}건 · 보강 ${r.updatedCount}건 (누적 ${r.totalCount}건)`);
    await fetchNews();
  } catch (err) {
    showToast(err.message);
    await fetchNews();
  }
}

async function toggleStar(articleId) {
  if (state.staticMode || state.meta?.readOnlyCloud) {
    const stars = getLocalStars();
    if (stars.has(articleId)) stars.delete(articleId);
    else stars.add(articleId);
    saveLocalStars(stars);
    await fetchNews();
    return;
  }
  try {
    const res = await fetch(`./api/articles/${encodeURIComponent(articleId)}/star`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('중요 표시 변경 실패');
    await fetchNews();
  } catch (err) {
    showToast(err.message);
  }
}

function buildClientBriefingText(articles, labelDate) {
  const lines = [`[충남·부여 교육 뉴스 브리핑] (${labelDate}) 총 ${articles.length}건`, '='.repeat(48)];
  const topicOrder = ['충남교육청', '부여교육지원청', '부여고등학교'];
  const allTopics = Array.from(new Set([...topicOrder, ...articles.flatMap((a) => a.topics || [])]));
  for (const topic of allTopics) {
    const group = articles.filter((a) => (a.topics || []).includes(topic));
    if (group.length === 0) continue;
    lines.push('', `■ ${topic} (${group.length}건)`);
    for (const art of group.slice(0, 15)) {
      lines.push(`- [${art.mediaType} · ${art.press}] ${art.title} (${art.publishedDateKST})`, `  ${art.url}`);
    }
  }
  return lines.join('\n');
}

async function copyBriefing() {
  try {
    if (state.staticMode || state.meta?.readOnlyCloud) {
      const text = buildClientBriefingText(state.articles, state.meta?.todayKst || getKstDateString(0));
      await navigator.clipboard.writeText(text);
      showToast(`뉴스 브리핑(${state.articles.length}건)을 클립보드에 복사했습니다.`);
      return;
    }
    const params = buildQueryParams();
    const res = await fetch(`./api/briefing?${params.toString()}`);
    const data = await res.json();
    await navigator.clipboard.writeText(data.text);
    showToast(`뉴스 브리핑(${data.count}건)을 클립보드에 복사했습니다.`);
  } catch {
    showToast('클립보드 복사에 실패했습니다.');
  }
}

function exportCsv() {
  if (state.staticMode || state.meta?.readOnlyCloud) {
    const header = ['발행일(KST)', '주제', '언론구분', '언론사', '제목', '요약', '수집처', 'URL'];
    const esc = (v) => `"${String(v ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
    const rows = state.articles.map((a) => [
      a.publishedDateKST, (a.topics || []).join(' / '), a.mediaType, a.press,
      a.title, a.summary || '', (a.collectors || []).join(', '), a.url,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chungnam-buyeo-news-${state.meta?.todayKst || getKstDateString(0)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    return;
  }
  const params = buildQueryParams();
  window.location.href = `./api/export.csv?${params.toString()}`;
}

async function openRunsModal() {
  els.runsModal.classList.remove('hidden');
  els.runsModalBody.innerHTML = '<p class="muted-text">이력을 불러오는 중...</p>';
  try {
    let runs = [];
    if (state.staticMode) {
      const data = await loadStaticData();
      runs = data.runs || [];
    } else if (state.meta?.readOnlyCloud) {
      runs = state.runs || [];
    } else {
      const res = await fetch('./api/runs');
      const data = await res.json();
      runs = data.runs || [];
    }
    if (runs.length === 0) {
      els.runsModalBody.innerHTML = '<p class="muted-text">아직 수집 실행 이력이 없습니다.</p>';
      return;
    }

    const rows = runs
      .map((r) => {
        const g = r.sourceStats?.Google?.raw ?? 0;
        const n = r.sourceStats?.Naver?.raw ?? 0;
        const d = r.sourceStats?.Daum?.raw ?? 0;
        const sec = ((r.durationMs || 0) / 1000).toFixed(1);
        return `
          <tr>
            <td>${escapeHtml(formatKstDateTime(r.finishedAt))}</td>
            <td>${escapeHtml(r.trigger)}</td>
            <td>+${r.addedCount} / ~${r.updatedCount}</td>
            <td>G:${g} · N:${n} · D:${d}</td>
            <td>${sec}초</td>
          </tr>
        `;
      })
      .join('');

    els.runsModalBody.innerHTML = `
      <table class="runs-table">
        <thead>
          <tr>
            <th>완료 시각 (KST)</th>
            <th>실행 방식</th>
            <th>신규 / 보강</th>
            <th>포털별 원시 수집</th>
            <th>소요 시간</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  } catch {
    els.runsModalBody.innerHTML = '<p class="muted-text">수집 이력을 불러오지 못했습니다.</p>';
  }
}

async function openSettingsModal() {
  els.settingsModal.classList.remove('hidden');
  const res = await fetch('/api/settings');
  const data = await res.json();
  const s = data.settings;
  els.dailyTimesInput.value = (s.dailyTimes || []).join(', ');
  els.autoStartCheckbox.checked = Boolean(s.autoCollectOnStart);
  els.customKeywordsInput.value = (s.customKeywords || []).join(', ');
}

async function saveSettingsForm(e) {
  e.preventDefault();
  const dailyTimes = els.dailyTimesInput.value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{2}:\d{2}$/.test(s));

  if (dailyTimes.length === 0) {
    showToast('올바른 시각 형식(예: 07:30, 18:00)을 입력하세요.');
    return;
  }

  const customKeywords = els.customKeywordsInput.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dailyTimes,
        autoCollectOnStart: els.autoStartCheckbox.checked,
        customKeywords,
      }),
    });
    if (!res.ok) throw new Error('설정 저장 실패');
    els.settingsModal.classList.add('hidden');
    showToast('자동 수집 설정이 저장되었습니다.');
    await fetchNews();
  } catch (err) {
    showToast(err.message);
  }
}

function bindEvents() {
  els.collectNowBtn.addEventListener('click', collectNow);
  els.copyBriefingBtn.addEventListener('click', copyBriefing);
  els.exportCsvBtn.addEventListener('click', exportCsv);
  els.openRunsBtn.addEventListener('click', openRunsModal);
  els.openSettingsBtn.addEventListener('click', openSettingsModal);
  els.settingsForm.addEventListener('submit', saveSettingsForm);

  document.querySelectorAll('.kpi-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.topic = card.dataset.topicPick;
      fetchNews();
    });
  });

  document.querySelectorAll('.media-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.mediaType = pill.dataset.media;
      fetchNews();
    });
  });

  document.querySelectorAll('.range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.range = btn.dataset.range;
      state.date = '';
      els.exactDateInput.value = '';
      fetchNews();
    });
  });

  els.exactDateInput.addEventListener('change', () => {
    if (els.exactDateInput.value) {
      state.range = 'custom';
      state.date = els.exactDateInput.value;
    } else {
      state.range = '7d';
      state.date = '';
    }
    fetchNews();
  });

  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.q = els.searchInput.value;
      fetchNews();
    }, 220);
  });

  els.starredFilterBtn.addEventListener('click', () => {
    state.starred = !state.starred;
    fetchNews();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sort = els.sortSelect.value;
    fetchNews();
  });

  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b === btn));
      els.newsFeed.className = `news-feed view-${state.view}`;
    });
  });

  els.resetFiltersBtn.addEventListener('click', () => {
    state.topic = 'all';
    state.mediaType = 'all';
    state.range = '7d';
    state.date = '';
    state.q = '';
    state.starred = false;
    els.exactDateInput.value = '';
    els.searchInput.value = '';
    fetchNews();
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).classList.add('hidden');
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });
}

bindEvents();
fetchNews();
