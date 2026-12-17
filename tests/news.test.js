const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  MEDIA_TYPES,
  classifyMediaType,
  classifyContentCategory,
  matchArticleTopics,
} = require('../src/mediaClassifier');
const {
  parseKoreanDateText,
  parseGoogleNewsRss,
  parseNaverNewsHtml,
  parseDaumNewsHtml,
  toKstDateString,
} = require('../src/parsers');
const { makeDedupeKey } = require('../src/store');
const { buildQueryVariants, matchesCustomSearch } = require('../src/collector');
const { filterArticles, buildCsv, buildBriefingText } = require('../server');

describe('mediaClassifier', () => {
  it('classifies national, regional, and internet outlets accurately', () => {
    assert.equal(classifyMediaType('조선일보'), MEDIA_TYPES.NATIONAL);
    assert.equal(classifyMediaType('연합뉴스'), MEDIA_TYPES.NATIONAL);
    assert.equal(classifyMediaType('대전일보'), MEDIA_TYPES.REGIONAL);
    assert.equal(classifyMediaType('충청투데이'), MEDIA_TYPES.REGIONAL);
    assert.equal(classifyMediaType('디트NEWS24'), MEDIA_TYPES.REGIONAL);
    assert.equal(classifyMediaType('백제뉴스'), MEDIA_TYPES.REGIONAL);
    assert.equal(classifyMediaType('오마이뉴스'), MEDIA_TYPES.INTERNET);
    assert.equal(classifyMediaType('에듀프레스'), MEDIA_TYPES.INTERNET);
    assert.equal(classifyMediaType('알수없는매체', 'https://www.daejonilbo.com/news/1'), MEDIA_TYPES.REGIONAL);
  });

  it('matches target topics and filters out false positives for 부여고', () => {
    assert.deepEqual(
      matchArticleTopics({ title: '충남도교육청, 교직원 지원 확대', summary: '' }),
      ['충남교육청']
    );
    assert.deepEqual(
      matchArticleTopics({ title: '부여교육지원청, 학교폭력 사안처리 배움자리', summary: '' }),
      ['부여교육지원청']
    );
    assert.deepEqual(
      matchArticleTopics({ title: '이준영 이사장, 모교 부여고에 1억 기탁', summary: '부여고등학교(교장 최병준)는...' }),
      ['부여고등학교']
    );
    assert.deepEqual(
      matchArticleTopics({ title: '교육부, 고교학점제 안착 지원 방안 발표', summary: '' }),
      ['교육이슈']
    );
    assert.deepEqual(
      matchArticleTopics({ title: '부여고려 유적 발굴 성과', summary: '백제 문화재 조사' }),
      []
    );
    assert.deepEqual(
      matchArticleTopics({ title: '이정효 감독 인터뷰', summary: '그게 나에게 큰 동기부여고 에너지다' }),
      []
    );
  });

  it('auto-classifies article content categories accurately', () => {
    assert.equal(
      classifyContentCategory({ title: '부여교육지원청, 학교폭력 사안처리 배움자리 개최', summary: '' }),
      '안전·복지'
    );
    assert.equal(
      classifyContentCategory({ title: '이준영 이사장, 모교 부여고에 1억 4190만 원 기탁', summary: '부여고등학교(교장 최병준)는...' }),
      '학생·입시'
    );
    assert.equal(
      classifyContentCategory({ title: '충남교육청, 2027학년도 고교 배정 기준 확정', summary: '' }),
      '예산·행정'
    );
    assert.equal(
      classifyContentCategory({ title: '교육부, 고교학점제 교육과정 개정 추진', summary: '' }),
      '교육정책'
    );
  });
});

describe('parsers', () => {
  it('parses Korean relative and absolute dates to KST dates', () => {
    const fixedNow = new Date('2026-12-15T06:00:00.000Z'); // 15:00 KST
    assert.equal(toKstDateString(parseKoreanDateText('30분 전', fixedNow)), '2026-12-15');
    assert.equal(toKstDateString(parseKoreanDateText('1일 전', fixedNow)), '2026-12-14');
    assert.equal(toKstDateString(parseKoreanDateText('2026.12.10.', fixedNow)), '2026-12-10');
  });

  it('parses Google News RSS XML', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss><channel>
      <item>
        <title>충남교육청, 2027학년도 고교 배정 기준 확정 - 뉴시스</title>
        <link>https://news.google.com/rss/articles/abc</link>
        <pubDate>Tue, 15 Dec 2026 05:05:54 GMT</pubDate>
        <source url="https://www.newsis.com">뉴시스</source>
      </item>
    </channel></rss>`;
    const items = parseGoogleNewsRss(xml, '충남교육청', '충남교육청');
    assert.equal(items.length, 1);
    assert.equal(items[0].press, '뉴시스');
    assert.equal(items[0].title, '충남교육청, 2027학년도 고교 배정 기준 확정');
    assert.equal(items[0].publishedDateKST, '2026-12-15');
    assert.equal(items[0].collector, 'Google');
  });

  it('parses Naver News HTML cards', () => {
    const html = `
      <div>
        <span class="sds-comps-text">충청뉴스</span><span class="upMzPzcj_ceaeZ2E">새 창 열림</span>
        <div class="sds-comps-profile-info-subtexts">
          <span class="sds-comps-text-ellipsis-1">36분 전</span>
        </div>
        <a href="http://www.ccnnews.co.kr/news/1" data-heatmap-target=".tit"><span>모교 <mark>부여</mark>고에 장학금 기탁</span></a>
        <a href="http://www.ccnnews.co.kr/news/1" data-heatmap-target=".body"><span><mark>부여고등학교</mark> 졸업생 장학금 전달</span></a>
      </div>`;
    const items = parseNaverNewsHtml(html, '부여고등학교', '부여고등학교', new Date('2026-12-15T06:00:00Z'));
    assert.equal(items.length, 1);
    assert.equal(items[0].press, '충청뉴스');
    assert.equal(items[0].title, '모교 부여고에 장학금 기탁');
    assert.equal(items[0].summary, '부여고등학교 졸업생 장학금 전달');
    assert.equal(items[0].collector, 'Naver');
  });

  it('parses Daum News HTML list items', () => {
    const html = `
      <ul>
        <li data-docid="doc1">
          <strong class="tit_item"><span>대전일보</span></strong>
          <span class="txt_docinfo">2시간 전</span>
          <a class="tit_main fn_tit_u" href="https://cp.news.search.daum.net/p/123">부여교육지원청, 학생맞춤통합지원위원회 개최</a>
          <a class="desc" href="https://cp.news.search.daum.net/p/123">부여교육지원청은 회의를 열었다.</a>
        </li>
      </ul>`;
    const items = parseDaumNewsHtml(html, '부여교육지원청', '부여교육지원청', new Date('2026-12-15T06:00:00Z'));
    assert.equal(items.length, 1);
    assert.equal(items[0].press, '대전일보');
    assert.equal(items[0].title, '부여교육지원청, 학생맞춤통합지원위원회 개최');
    assert.equal(items[0].collector, 'Daum');
  });
});

describe('deduplication, filtering, and export', () => {
  it('deduplicates same press+title while keeping different press outlets distinct', () => {
    const k1 = makeDedupeKey({ press: '충청뉴스', title: '이준영 이사장, 모교 부여고에 1억 기탁' });
    const k2 = makeDedupeKey({ press: '충청뉴스', title: '이준영 이사장 모교 부여고에 1억 기탁!' });
    const k3 = makeDedupeKey({ press: '대전일보', title: '이준영 이사장, 모교 부여고에 1억 기탁' });
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });

  it('filters articles and builds CSV/briefing outputs', () => {
    const sample = [
      {
        id: '1',
        title: '충남교육청 정책 발표',
        summary: '요약',
        url: 'https://example.com/1',
        press: '연합뉴스',
        mediaType: '중앙지',
        topics: ['충남교육청'],
        publishedAt: new Date().toISOString(),
        publishedDateKST: toKstDateString(new Date()),
        collectors: ['Google', 'Naver'],
        category: '교육정책',
        starred: true,
        read: true,
      },
      {
        id: '2',
        title: '부여고등학교 장학금',
        summary: '요약2',
        url: 'https://example.com/2',
        press: '대전일보',
        mediaType: '충남 지역신문',
        topics: ['부여고등학교'],
        publishedAt: new Date().toISOString(),
        publishedDateKST: toKstDateString(new Date()),
        collectors: ['Naver'],
        category: '학생·입시',
        starred: false,
        read: false,
      },
    ];

    const params = new URLSearchParams({
      topic: '부여고등학교',
      mediaType: '충남 지역신문',
      category: '학생·입시',
      readFilter: 'unread',
      range: 'today',
    });
    const res = filterArticles(sample, params);
    assert.equal(res.articles.length, 1);
    assert.equal(res.articles[0].id, '2');

    const csv = buildCsv(res.articles);
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes('분류'));
    assert.ok(csv.includes('학생·입시'));
    assert.ok(csv.includes('부여고등학교 장학금'));

    const briefing = buildBriefingText(sample, '2026-12-15');
    assert.ok(briefing.includes('■ 충남교육청'));
    assert.ok(briefing.includes('■ 부여고등학교'));
  });

  it('expands school abbreviations and filters unrelated custom search hits', () => {
    assert.ok(buildQueryVariants('부여여고').includes('부여여자고등학교'));
    assert.ok(buildQueryVariants('부여여자고등학교').includes('부여여고'));
    assert.equal(
      matchesCustomSearch(
        { collector: 'Naver', title: '부여여고, 전국체전 금메달', summary: '부여여자고등학교 학생 수상' },
        '부여여자고등학교'
      ),
      true
    );
    assert.equal(
      matchesCustomSearch(
        { collector: 'Naver', title: '가로주택정비 시공권 부여', summary: '정비사업 고시 공고' },
        '부여여자고등학교'
      ),
      false
    );
  });
});
