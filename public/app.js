const PAGE_SIZE = 50;

const state = {
  topic: 'all',
  mediaType: 'all',
  category: 'all',
  collector: 'all',
  readFilter: 'all',
  range: '7d',
  dateFrom: '',
  dateTo: '',
  q: '',
  starred: false,
  sort: 'latest',
  view: 'card',
  visibleLimit: PAGE_SIZE,
  liveSearchQuery: '',
  liveSearchInfo: null,
  isSearchingLive: false,
  articles: [],
  stats: null,
  meta: null,
  runs: [],
  staticMode: false,
};

let staticCache = null;
const STAR_STORAGE_KEY = 'newsmoa_stars_v1';
const READ_STORAGE_KEY = 'newsmoa_read_v1';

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
  kpiIssue: document.getElementById('kpiIssue'),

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
  dateFromInput: document.getElementById('dateFromInput'),
  dateToInput: document.getElementById('dateToInput'),
  searchForm: document.getElementById('searchForm'),
  searchInput: document.getElementById('searchInput'),
  searchBtn: document.getElementById('searchBtn'),
  liveSearchBanner: document.getElementById('liveSearchBanner'),
  unreadOnlyBtn: document.getElementById('unreadOnlyBtn'),
  starredFilterBtn: document.getElementById('starredFilterBtn'),
  starredCountBadge: document.getElementById('starredCountBadge'),
  sortSelect: document.getElementById('sortSelect'),
  filteredCountLabel: document.getElementById('filteredCountLabel'),
  unreadCountPill: document.getElementById('unreadCountPill'),
  activeFilterDescription: document.getElementById('activeFilterDescription'),
  markAllReadBtn: document.getElementById('markAllReadBtn'),
  resetFiltersBtn: document.getElementById('resetFiltersBtn'),
  newsFeed: document.getElementById('newsFeed'),
  loadMoreWrap: document.getElementById('loadMoreWrap'),
  loadMoreBtn: document.getElementById('loadMoreBtn'),
  showAllBtn: document.getElementById('showAllBtn'),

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

function classifyCategoryFallback(art) {
  if (art.category) return art.category;
  const text = `${art.title || ''} ${art.summary || ''}`;
  if (/(학교폭력|학폭|교권|안전|재난|질환|급식|Wee|위센터|상담|심리|돌봄|늘봄|아동권리|예방)/.test(text)) return '안전·복지';
  if (/(예산|재정|교부금|추경|결산|회계|감사|청렴|계약|시설|공사|호봉|행정|조례|배정|추첨|운영위원)/.test(text)) return '예산·행정';
  if (/(수능|대입|입시|진로|진학|장학|기탁|모교|졸업|입학|수상|대상|우승|관왕|대회|동문|특강|학생)/.test(text)) return '학생·입시';
  if (/(인사|발령|승진|전보|취임|임용|퇴임|표창|신임)/.test(text)) return '인사·조직';
  if (/(교육부|교육과정|고교학점제|유보통합|디지털\s*교과서|AI\s*교육|교육혁신|기본계획|정책)/.test(text)) return '교육정책';
  if (/(협약|MOU|개최|연수|세미나|포럼|워크숍|배움자리|생각나눔|설명회|캠페인|나눔|시상식)/.test(text)) return '행사·협약';
  return '기타';
}

function buildQueryParams() {
  const params = new URLSearchParams();
  params.set('topic', state.topic);
  params.set('mediaType', state.mediaType);
  params.set('category', state.category);
  params.set('collector', state.collector);
  params.set('readFilter', state.readFilter);
  params.set('range', state.range);
  if (state.range === 'custom') {
    if (state.dateFrom) params.set('dateFrom', state.dateFrom);
    if (state.dateTo) params.set('dateTo', state.dateTo);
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
  if (topic === '교육이슈') return 'badge-topic-issue';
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
    { id: '부여고등학교', label: '부여고등학교' },
    { id: '부여교육지원청', label: '부여교육지원청' },
    { id: '충남교육청', label: '충남교육청' },
    { id: '교육이슈', label: '교육이슈' },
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
      state.liveSearchQuery = '';
      state.liveSearchInfo = null;
      state.visibleLimit = PAGE_SIZE;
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
  els.kpiIssue.textContent = (stats.byTopic['교육이슈'] || 0).toLocaleString();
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
        state.visibleLimit = PAGE_SIZE;
        els.searchInput.value = state.q;
        fetchNews();
      });
    });
  } else {
    els.topPressList.innerHTML = '<span class="muted-text">표시할 언론사가 없습니다.</span>';
  }

  // Topic tabs & filter controls
  renderTopicTabs(meta.settings?.customKeywords || []);
  document.querySelectorAll('.range-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.range === state.range);
  });
  els.dateFromInput.classList.toggle('active', state.range === 'custom' && Boolean(state.dateFrom));
  els.dateToInput.classList.toggle('active', state.range === 'custom' && Boolean(state.dateTo));
  els.unreadOnlyBtn.classList.toggle('active', state.readFilter === 'unread');
  els.starredFilterBtn.classList.toggle('active', state.starred);

  // Filter summary
  const visibleCount = Math.min(articles.length, state.visibleLimit);
  els.filteredCountLabel.textContent = articles.length.toLocaleString();
  const unreadCount = typeof stats.unreadCount === 'number'
    ? stats.unreadCount
    : articles.filter((a) => !a.read).length;
  els.unreadCountPill.textContent = `안 읽음 ${unreadCount.toLocaleString()}건`;
  els.markAllReadBtn.disabled = unreadCount === 0;

  const activeDescParts = [];
  if (state.topic !== 'all') activeDescParts.push(`탭: ${state.topic}`);
  if (state.mediaType !== 'all') activeDescParts.push(`매체: ${state.mediaType}`);
  if (state.category !== 'all') activeDescParts.push(`분류: ${state.category}`);
  if (state.collector !== 'all') activeDescParts.push(`경로: ${state.collector}`);
  if (state.readFilter === 'unread') activeDescParts.push('안 읽은 기사');
  if (state.readFilter === 'read') activeDescParts.push('읽은 기사');
  if (state.range === 'custom' && (state.dateFrom || state.dateTo)) {
    activeDescParts.push(`기간: ${state.dateFrom || '...'} ~ ${state.dateTo || '...'}`);
  }
  if (state.q.trim()) activeDescParts.push(`검색어: "${state.q.trim()}"`);
  if (state.starred) activeDescParts.push('중요 기사만');
  els.activeFilterDescription.textContent = activeDescParts.length
    ? `(${activeDescParts.join(' · ')})`
    : '';

  const hasFilters =
    state.topic !== 'all' ||
    state.mediaType !== 'all' ||
    state.category !== 'all' ||
    state.collector !== 'all' ||
    state.readFilter !== 'all' ||
    state.range !== '7d' ||
    Boolean(state.q.trim()) ||
    Boolean(state.liveSearchQuery) ||
    state.starred;
  els.resetFiltersBtn.classList.toggle('hidden', !hasFilters);

  // Live search banner
  if (state.liveSearchQuery && state.liveSearchInfo) {
    const info = state.liveSearchInfo;
    const statsText = info.sourceStats
      ? `Google ${info.sourceStats.Google || 0}건 · Naver ${info.sourceStats.Naver || 0}건 · Daum ${info.sourceStats.Daum || 0}건`
      : '';
    els.liveSearchBanner.classList.remove('hidden');
    els.liveSearchBanner.innerHTML = `
      <div>
        <strong>🔎 "${escapeHtml(state.liveSearchQuery)}" 실시간 통합 검색 결과</strong>
        <span class="muted-text" style="margin-left:8px;">${escapeHtml(statsText)} (중앙지·지역신문·인터넷신문 자동 분류)</span>
      </div>
      <button id="exitLiveSearchBtn" class="btn-mini" type="button">기본 목록으로 돌아가기</button>
    `;
    document.getElementById('exitLiveSearchBtn').addEventListener('click', resetAllFilters);
  } else if (state.staticMode && state.q.trim()) {
    const qEnc = encodeURIComponent(state.q.trim());
    els.liveSearchBanner.classList.remove('hidden');
    els.liveSearchBanner.innerHTML = `
      <div>
        <strong>"${escapeHtml(state.q.trim())}"</strong> — 저장된 기사 외 다른 학교·키워드는 포털에서 바로 검색할 수 있습니다.
      </div>
      <div class="live-search-portal-links">
        <a class="portal-link-btn" href="https://news.google.com/search?q=${qEnc}&hl=ko&gl=KR&ceid=KR:ko" target="_blank" rel="noopener noreferrer">Google 뉴스 ↗</a>
        <a class="portal-link-btn" href="https://search.naver.com/search.naver?where=news&sort=1&query=${qEnc}" target="_blank" rel="noopener noreferrer">Naver 뉴스 ↗</a>
        <a class="portal-link-btn" href="https://search.daum.net/search?w=news&sort=recency&q=${qEnc}" target="_blank" rel="noopener noreferrer">Daum 뉴스 ↗</a>
      </div>
    `;
  } else {
    els.liveSearchBanner.classList.add('hidden');
    els.liveSearchBanner.innerHTML = '';
  }

  // Render paginated articles
  els.newsFeed.className = `news-feed view-${state.view}`;
  if (articles.length === 0) {
    const typedQuery = state.q.trim();
    const qEnc = encodeURIComponent(typedQuery);
    const liveActionHtml = typedQuery && !state.staticMode && !state.liveSearchQuery
      ? `<p style="margin-top:12px;"><button id="emptyLiveSearchBtn" class="btn btn-primary" type="button">🔍 '${escapeHtml(typedQuery)}' 중앙지·지역신문·인터넷 포털 실시간 검색</button></p>`
      : typedQuery && state.staticMode
      ? `<div class="live-search-portal-links" style="margin-top:12px;">
           <a class="portal-link-btn" href="https://news.google.com/search?q=${qEnc}&hl=ko&gl=KR&ceid=KR:ko" target="_blank" rel="noopener noreferrer">Google 뉴스에서 검색 ↗</a>
           <a class="portal-link-btn" href="https://search.naver.com/search.naver?where=news&sort=1&query=${qEnc}" target="_blank" rel="noopener noreferrer">Naver 뉴스에서 검색 ↗</a>
           <a class="portal-link-btn" href="https://search.daum.net/search?w=news&sort=recency&q=${qEnc}" target="_blank" rel="noopener noreferrer">Daum 뉴스에서 검색 ↗</a>
         </div>`
      : `<p class="muted-text">기간을 '30일' 또는 '전체'로 변경하거나 검색 조건을 완화해 보세요.</p>`;

    els.newsFeed.innerHTML = `
      <div class="empty-state">
        <p><strong>${typedQuery ? `'${escapeHtml(typedQuery)}'에 대한 저장된 기사가 없습니다.` : '선택한 조건에 해당하는 뉴스가 없습니다.'}</strong></p>
        ${liveActionHtml}
      </div>
    `;
    const emptyBtn = document.getElementById('emptyLiveSearchBtn');
    if (emptyBtn) {
      emptyBtn.addEventListener('click', () => runLivePortalSearch(typedQuery));
    }
    els.loadMoreWrap.classList.add('hidden');
    return;
  }

  const sliced = articles.slice(0, state.visibleLimit);
  els.newsFeed.innerHTML = sliced
    .map((art) => {
      const topicBadges = (art.topics || [])
        .map((t) => `<span class="badge ${getTopicBadgeClass(t)}">${escapeHtml(t)}</span>`)
        .join('');
      const mediaBadge = `<span class="badge ${getMediaBadgeClass(art.mediaType)}">${escapeHtml(art.mediaType)}</span>`;
      const categoryLabel = classifyCategoryFallback(art);
      const categoryBadge = `<span class="badge badge-category">${escapeHtml(categoryLabel)}</span>`;
      const readTag = art.read ? `<span class="badge badge-read-tag">읽음</span>` : '';
      const collectorTags = (art.collectors || [])
        .map((c) => `<span class="collector-tag">${escapeHtml(c)}</span>`)
        .join('');
      const summaryHtml = art.summary
        ? `<p class="news-summary">${escapeHtml(art.summary)}</p>`
        : '';

      return `
        <article class="news-card ${art.read ? 'is-read' : ''}">
          <div>
            <div class="news-card-top">
              <div class="badges-wrap">
                ${topicBadges}
                ${mediaBadge}
                ${categoryBadge}
                ${readTag}
              </div>
              <div class="card-action-btns">
                <button
                  class="read-btn ${art.read ? 'is-read' : ''}"
                  data-read-id="${escapeHtml(art.id)}"
                  type="button"
                  title="${art.read ? '안 읽음으로 변경' : '읽음으로 표시'}"
                >${art.read ? '✓ 읽음' : '○'}</button>
                <button
                  class="star-btn ${art.starred ? 'starred' : ''}"
                  data-star-id="${escapeHtml(art.id)}"
                  type="button"
                  title="중요 기사 표시"
                >${art.starred ? '★' : '☆'}</button>
              </div>
            </div>
            <h3 class="news-title">
              <a href="${escapeHtml(art.url)}" data-article-link-id="${escapeHtml(art.id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.title)}</a>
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

  // Load more pagination
  if (articles.length > visibleCount) {
    els.loadMoreWrap.classList.remove('hidden');
    els.loadMoreBtn.textContent = `더보기 (${visibleCount.toLocaleString()} / ${articles.length.toLocaleString()}건)`;
  } else {
    els.loadMoreWrap.classList.add('hidden');
  }

  els.newsFeed.querySelectorAll('[data-star-id]').forEach((btn) => {
    btn.addEventListener('click', () => toggleStar(btn.dataset.starId));
  });
  els.newsFeed.querySelectorAll('[data-read-id]').forEach((btn) => {
    btn.addEventListener('click', () => toggleRead(btn.dataset.readId));
  });
  els.newsFeed.querySelectorAll('[data-article-link-id]').forEach((link) => {
    link.addEventListener('click', () => markOneReadIfUnread(link.dataset.articleLinkId));
  });
}

function getKstDateString(daysAgo = 0) {
  const kst = new Date(Date.now() - daysAgo * 86400000 + 9 * 3600000);
  return kst.toISOString().slice(0, 10);
}

function getLocalIdSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
  } catch {
    return new Set();
  }
}

function saveLocalIdSet(key, idSet) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(idSet)));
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
  const starSet = getLocalIdSet(STAR_STORAGE_KEY);
  const readSet = getLocalIdSet(READ_STORAGE_KEY);
  return {
    articles: staticCache.articles.map((a) => ({
      ...a,
      category: classifyCategoryFallback(a),
      starred: starSet.has(a.id) || Boolean(a.starred),
      read: readSet.has(a.id) || Boolean(a.read),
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
    const dStr = art.publishedDateKST || '';
    if (state.range === 'custom') {
      if (state.dateFrom && dStr < state.dateFrom) return false;
      if (state.dateTo && dStr > state.dateTo) return false;
    } else if (dateCutoff) {
      if (dStr < dateCutoff) return false;
    }
    if (state.starred && !art.starred) return false;
    if (state.readFilter === 'unread' && art.read) return false;
    if (state.readFilter === 'read' && !art.read) return false;
    if (state.collector !== 'all' && !(art.collectors || []).includes(state.collector)) return false;
    if (q) {
      const hay = `${art.title} ${art.summary} ${art.press} ${art.category} ${(art.topics || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const byTopic = { 충남교육청: 0, 부여교육지원청: 0, 부여고등학교: 0, 교육이슈: 0 };
  const byMediaType = { 중앙지: 0, '충남 지역신문': 0, '인터넷 신문': 0 };
  const byCategory = {
    교육정책: 0, '학생·입시': 0, '안전·복지': 0, '예산·행정': 0, '인사·조직': 0, '행사·협약': 0, 기타: 0,
  };

  for (const art of baseScoped) {
    const matchMedia = state.mediaType === 'all' || art.mediaType === state.mediaType;
    const matchTopic = state.topic === 'all' || (art.topics || []).includes(state.topic);
    const matchCat = state.category === 'all' || art.category === state.category;

    if (matchMedia && matchCat) {
      for (const t of art.topics || []) byTopic[t] = (byTopic[t] || 0) + 1;
    }
    if (matchTopic && matchCat) {
      byMediaType[art.mediaType] = (byMediaType[art.mediaType] || 0) + 1;
    }
    if (matchTopic && matchMedia) {
      byCategory[art.category] = (byCategory[art.category] || 0) + 1;
    }
  }

  const filtered = baseScoped.filter((art) => {
    if (state.topic !== 'all' && !(art.topics || []).includes(state.topic)) return false;
    if (state.mediaType !== 'all' && art.mediaType !== state.mediaType) return false;
    if (state.category !== 'all' && art.category !== state.category) return false;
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
      unreadCount: filtered.filter((a) => !a.read).length,
      filteredCount: filtered.length,
      byTopic,
      byMediaType,
      byCategory,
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

async function runLivePortalSearch(queryText) {
  const q = String(queryText || '').trim();
  if (!q) {
    resetAllFilters();
    return;
  }

  state.q = q;
  els.searchInput.value = q;

  if (state.staticMode) {
    state.topic = 'all';
    state.range = 'all';
    state.visibleLimit = PAGE_SIZE;
    await fetchNews();
    showToast('정적 사이트에서는 저장된 뉴스 검색과 포털 바로가기를 제공합니다.');
    return;
  }

  state.liveSearchQuery = q;
  state.topic = 'all';
  if (state.range === '7d') {
    state.range = 'all';
  }
  state.visibleLimit = PAGE_SIZE;
  await fetchNews();
}

async function fetchNews(extraParams = {}) {
  try {
    if (!state.staticMode) {
      const isLive = Boolean(state.liveSearchQuery);
      const params = buildQueryParams();
      for (const [k, v] of Object.entries(extraParams)) {
        params.set(k, v);
      }

      if (isLive) {
        params.set('q', state.liveSearchQuery);
        state.isSearchingLive = true;
        els.searchBtn.disabled = true;
        els.newsFeed.innerHTML = `
          <div class="empty-state">
            <p><strong>🔎 "${escapeHtml(state.liveSearchQuery)}" 관련 기사를 중앙지 · 충남 지역신문 · 인터넷 신문에서 실시간 검색 중입니다...</strong></p>
            <p class="muted-text">Google · Naver · Daum 뉴스를 동시에 조회하고 있습니다.</p>
          </div>
        `;
      }

      const endpoint = isLive ? `./api/search?${params.toString()}` : `./api/news?${params.toString()}`;
      const res = await fetch(endpoint);
      const ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.includes('application/json')) {
        const data = await res.json();
        let articles = data.articles || [];
        const stats = data.stats;
        if (data.meta?.readOnlyCloud) {
          const stars = getLocalIdSet(STAR_STORAGE_KEY);
          const reads = getLocalIdSet(READ_STORAGE_KEY);
          articles = articles.map((a) => ({
            ...a,
            category: classifyCategoryFallback(a),
            starred: stars.has(a.id) || Boolean(a.starred),
            read: reads.has(a.id) || Boolean(a.read),
          }));
          if (state.starred) {
            articles = articles.filter((a) => a.starred);
          }
          if (state.readFilter === 'unread') {
            articles = articles.filter((a) => !a.read);
          } else if (state.readFilter === 'read') {
            articles = articles.filter((a) => a.read);
          }
          stats.filteredCount = articles.length;
          stats.starredCount = stars.size;
          stats.unreadCount = articles.filter((a) => !a.read).length;
        }
        state.articles = articles;
        state.stats = stats;
        state.meta = data.meta;
        state.liveSearchInfo = data.liveSearch || null;
        state.runs = data.runs || state.runs;
        renderDashboard();
        return;
      }
      if (!isLive) {
        state.staticMode = true;
      }
    }

    const { articles: rawArticles, runs } = await loadStaticData();
    const data = computeStaticResponse(rawArticles, runs);
    state.articles = data.articles;
    state.stats = data.stats;
    state.meta = data.meta;
    state.liveSearchInfo = null;
    state.runs = runs;
    renderDashboard();
  } catch (err) {
    showToast(err.message);
  } finally {
    state.isSearchingLive = false;
    els.searchBtn.disabled = false;
  }
}

function scheduleStatusPoll() {
  if (pollTimer) return;
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    try {
      const res = await fetch('./api/status');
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
    const stars = getLocalIdSet(STAR_STORAGE_KEY);
    if (stars.has(articleId)) stars.delete(articleId);
    else stars.add(articleId);
    saveLocalIdSet(STAR_STORAGE_KEY, stars);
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

async function toggleRead(articleId) {
  if (state.staticMode || state.meta?.readOnlyCloud) {
    const reads = getLocalIdSet(READ_STORAGE_KEY);
    if (reads.has(articleId)) reads.delete(articleId);
    else reads.add(articleId);
    saveLocalIdSet(READ_STORAGE_KEY, reads);
    await fetchNews();
    return;
  }
  try {
    const res = await fetch(`./api/articles/${encodeURIComponent(articleId)}/read`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('읽음 상태 변경 실패');
    await fetchNews();
  } catch (err) {
    showToast(err.message);
  }
}

async function markOneReadIfUnread(articleId) {
  const target = state.articles.find((a) => a.id === articleId);
  if (!target || target.read) return;
  if (state.staticMode || state.meta?.readOnlyCloud) {
    const reads = getLocalIdSet(READ_STORAGE_KEY);
    reads.add(articleId);
    saveLocalIdSet(READ_STORAGE_KEY, reads);
    fetchNews();
    return;
  }
  try {
    await fetch('./api/articles/mark-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [articleId] }),
    });
    fetchNews();
  } catch {
    // ignore background mark-read failure when opening link
  }
}

async function markAllVisibleRead() {
  const unreadIds = state.articles.filter((a) => !a.read).map((a) => a.id);
  if (unreadIds.length === 0) return;

  if (state.staticMode || state.meta?.readOnlyCloud) {
    const reads = getLocalIdSet(READ_STORAGE_KEY);
    for (const id of unreadIds) reads.add(id);
    saveLocalIdSet(READ_STORAGE_KEY, reads);
    showToast(`${unreadIds.length}건을 읽음으로 표시했습니다.`);
    await fetchNews();
    return;
  }
  try {
    const res = await fetch('./api/articles/mark-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: unreadIds }),
    });
    if (!res.ok) throw new Error('모두 읽음 처리에 실패했습니다.');
    showToast(`${unreadIds.length}건을 읽음으로 표시했습니다.`);
    await fetchNews();
  } catch (err) {
    showToast(err.message);
  }
}

function buildClientBriefingText(articles, labelDate) {
  const lines = [`[충남·부여 교육 뉴스 브리핑] (${labelDate}) 총 ${articles.length}건`, '='.repeat(48)];
  const topicOrder = ['부여고등학교', '부여교육지원청', '충남교육청', '교육이슈'];
  const allTopics = Array.from(new Set([...topicOrder, ...articles.flatMap((a) => a.topics || [])]));
  for (const topic of allTopics) {
    const group = articles.filter((a) => (a.topics || []).includes(topic));
    if (group.length === 0) continue;
    lines.push('', `■ ${topic} (${group.length}건)`);
    for (const art of group.slice(0, 15)) {
      const cat = classifyCategoryFallback(art);
      lines.push(`- [${art.mediaType} · ${art.press} · ${cat}] ${art.title} (${art.publishedDateKST})`, `  ${art.url}`);
    }
  }
  return lines.join('\n');
}

async function copyBriefing() {
  try {
    if (state.staticMode || state.meta?.readOnlyCloud || state.liveSearchQuery) {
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
  if (state.staticMode || state.meta?.readOnlyCloud || state.liveSearchQuery) {
    const header = ['발행일(KST)', '주제', '분류', '언론구분', '언론사', '제목', '요약', '수집처', 'URL'];
    const esc = (v) => `"${String(v ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
    const rows = state.articles.map((a) => [
      a.publishedDateKST,
      (a.topics || []).join(' / '),
      classifyCategoryFallback(a),
      a.mediaType,
      a.press,
      a.title,
      a.summary || '',
      (a.collectors || []).join(', '),
      a.url,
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
  const res = await fetch('./api/settings');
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
    const res = await fetch('./api/settings', {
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

function resetAllFilters() {
  state.topic = 'all';
  state.mediaType = 'all';
  state.category = 'all';
  state.collector = 'all';
  state.readFilter = 'all';
  state.range = '7d';
  state.dateFrom = '';
  state.dateTo = '';
  state.q = '';
  state.liveSearchQuery = '';
  state.liveSearchInfo = null;
  state.starred = false;
  state.visibleLimit = PAGE_SIZE;
  els.dateFromInput.value = '';
  els.dateToInput.value = '';
  els.searchInput.value = '';
  fetchNews();
}

function bindEvents() {
  els.collectNowBtn.addEventListener('click', collectNow);
  els.copyBriefingBtn.addEventListener('click', copyBriefing);
  els.exportCsvBtn.addEventListener('click', exportCsv);
  els.openRunsBtn.addEventListener('click', openRunsModal);
  els.openSettingsBtn.addEventListener('click', openSettingsModal);
  els.settingsForm.addEventListener('submit', saveSettingsForm);
  els.markAllReadBtn.addEventListener('click', markAllVisibleRead);

  document.querySelectorAll('.kpi-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.topic = card.dataset.topicPick;
      state.liveSearchQuery = '';
      state.liveSearchInfo = null;
      state.visibleLimit = PAGE_SIZE;
      fetchNews();
    });
  });

  document.querySelectorAll('.media-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.mediaType = pill.dataset.media;
      state.visibleLimit = PAGE_SIZE;
      fetchNews();
    });
  });

  document.querySelectorAll('.range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.range = btn.dataset.range;
      state.dateFrom = '';
      state.dateTo = '';
      state.visibleLimit = PAGE_SIZE;
      els.dateFromInput.value = '';
      els.dateToInput.value = '';
      fetchNews();
    });
  });

  const handleDateRangeChange = () => {
    state.dateFrom = els.dateFromInput.value;
    state.dateTo = els.dateToInput.value;
    state.range = state.dateFrom || state.dateTo ? 'custom' : '7d';
    state.visibleLimit = PAGE_SIZE;
    fetchNews();
  };
  els.dateFromInput.addEventListener('change', handleDateRangeChange);
  els.dateToInput.addEventListener('change', handleDateRangeChange);

  els.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(searchDebounce);
    runLivePortalSearch(els.searchInput.value);
  });

  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    const val = els.searchInput.value;
    if (!val.trim() && state.liveSearchQuery) {
      state.liveSearchQuery = '';
      state.liveSearchInfo = null;
      state.q = '';
      state.range = '7d';
      state.visibleLimit = PAGE_SIZE;
      fetchNews();
      return;
    }
    searchDebounce = setTimeout(() => {
      state.q = val;
      if (state.liveSearchQuery && val.trim() !== state.liveSearchQuery) {
        state.liveSearchQuery = '';
        state.liveSearchInfo = null;
      }
      state.visibleLimit = PAGE_SIZE;
      fetchNews();
    }, 240);
  });

  els.unreadOnlyBtn.addEventListener('click', () => {
    state.readFilter = state.readFilter === 'unread' ? 'all' : 'unread';
    state.visibleLimit = PAGE_SIZE;
    fetchNews();
  });

  els.starredFilterBtn.addEventListener('click', () => {
    state.starred = !state.starred;
    state.visibleLimit = PAGE_SIZE;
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

  els.loadMoreBtn.addEventListener('click', () => {
    state.visibleLimit += PAGE_SIZE;
    renderDashboard();
  });

  els.showAllBtn.addEventListener('click', () => {
    state.visibleLimit = state.articles.length;
    renderDashboard();
  });

  els.resetFiltersBtn.addEventListener('click', resetAllFilters);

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

  // Keyboard shortcuts: '/' focuses search, 'Esc' closes modals or clears search
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
      e.preventDefault();
      els.searchInput.focus();
    } else if (e.key === 'Escape') {
      if (!els.runsModal.classList.contains('hidden')) {
        els.runsModal.classList.add('hidden');
      } else if (!els.settingsModal.classList.contains('hidden')) {
        els.settingsModal.classList.add('hidden');
      } else if (document.activeElement === els.searchInput && els.searchInput.value) {
        els.searchInput.value = '';
        state.q = '';
        state.visibleLimit = PAGE_SIZE;
        fetchNews();
      }
    }
  });
}

bindEvents();
fetchNews();
