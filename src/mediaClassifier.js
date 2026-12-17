/**
 * Korean Media Outlet Classifier & Topic Matcher
 * Classifies news outlets into:
 * - '중앙지' (National dailies, wire services, major economic dailies, national broadcasters)
 * - '충남 지역신문' (Chungnam / Daejeon / Chungcheong / Buyeo regional press)
 * - '인터넷 신문' (Online-first outlets, education specialty press, other digital media)
 */

const MEDIA_TYPES = {
  NATIONAL: '중앙지',
  REGIONAL: '충남 지역신문',
  INTERNET: '인터넷 신문',
};

const NATIONAL_PRESS = new Set([
  // 주요 종합일간지
  '조선일보', '중앙일보', '동아일보', '한겨레', '경향신문', '한국일보',
  '서울신문', '세계일보', '국민일보', '문화일보', '내일신문',
  // 통신사
  '연합뉴스', '뉴시스', '뉴스1',
  // 주요 경제지
  '매일경제', '한국경제', '서울경제', '머니투데이', '파이낸셜뉴스',
  '헤럴드경제', '아시아경제', '이데일리', '디지털타임스', '전자신문',
  '아주경제', '뉴스핌', '브릿지경제', '메트로신문', '이투데이', '비즈워치',
  // 주요 지상파·종편·보도채널
  'KBS', 'KBS 뉴스', 'KBS뉴스', 'MBC', 'MBC 뉴스', 'MBC뉴스',
  'SBS', 'SBS 뉴스', 'SBS뉴스', 'JTBC', 'YTN', 'MBN', '채널A',
  'TV조선', '연합뉴스TV', 'EBS', 'OBS', 'OBS경인TV',
  // 영자지
  '코리아헤럴드', '코리아타임스', '중앙데일리',
]);

const REGIONAL_PRESS = new Set([
  // 대전·충남·세종·충청권 주요 지역일간지 & 주간지 & 지역방송
  '대전일보', '중도일보', '충청투데이', '충청일보', '충남일보',
  '충청매일', '충청타임즈', '금강일보', '동양일보', '중부매일',
  '충북일보', '충청헤럴드', '충청의오늘', '충청신문',
  // 충남/대전/부여 지역 인터넷·주간언론
  '굿모닝충청', '디트뉴스24', '디트NEWS24', 'DTnews24',
  '충청뉴스', '충청메시지', '투데이충남', '내포타임즈', '내포뉴스',
  '백제뉴스', '부여신문', '부여투데이', '부여뉴스',
  '홍주일보', '홍성신문', '당진시대', '당진신문', '서산타임즈',
  '태안신문', '보령신문', '서천뉴스', '청양신문', '예산신문',
  '논산포커스', '놀뫼신문', '계룡일보', '아산톱뉴스', '아산뉴스',
  '천안신문', '천안아산신문', '공주뉴스', '금산신문', '세종의소리',
  '세종매일', '세종포스트', '로컬투데이', '대전시티저널', '충청남도',
  '뉴스티앤티', '뉴스세상', '중부뉴스', '충남타임즈', '충청리뷰',
  '충청인의소리', 'C뉴스041', '온양신문',
  // 지역 방송
  'TJB', 'TJB대전방송', '대전MBC', 'KBS대전', 'KBS 대전',
  'KBS충남', 'CJB', 'CJB청주방송', '대전CBS', '충북CBS',
]);

const INTERNET_PRESS = new Set([
  // 주요 인터넷 언론 & 교육 전문지
  '오마이뉴스', '프레시안', '노컷뉴스', 'CBS노컷뉴스', '데일리안',
  '더팩트', '아이뉴스24', '지디넷코리아', 'ZDNet Korea', '쿠키뉴스',
  '뉴스타파', '미디어오늘', '기자협회보', '여성신문', '시사IN',
  '주간조선', '한겨레21', '뉴스토마토', '핀포인트뉴스', '넥스트데일리',
  // 교육 전문지
  '에듀프레스', '한국교육신문', '베리타스알파', '교육플러스', '대학저널',
  '교수신문', '한국대학신문', '에듀동아', '조선에듀', '메가경제',
  // 기타 인터넷 종합 매체
  '국제뉴스', '뉴스밴드', '엠뉴스', '신아일보', '아시아투데이',
  '매일일보', '천지일보', '브레이크뉴스', '위키리크스한국', '스페셜경제',
  '파이낸셜투데이', '시사오늘', '일요서울', '일요신문', '중앙매일',
  '경인매일', '경남포스트', '글로벌이코노믹', '비즈니스포스트',
  '인사이트', '위키트리', '허프포스트코리아', '뉴스워커', '뉴스웨이',
  '컨슈머타임스', '데일리그리드', '에너지경제', '이코노믹리뷰',
  '스마트경제', '포인트데일리', '더밸류뉴스', '퍼블릭뉴스', 'NSP통신',
  '뉴스프리존', '업코리아', '시사뉴스', '투데이코리아', '폴리뉴스',
  '뷰스앤뉴스', '민중의소리', '레디앙', '참세상',
]);

const DOMAIN_HINTS = {
  national: [
    'chosun.com', 'joongang.co.kr', 'joins.com', 'donga.com', 'hani.co.kr',
    'khan.co.kr', 'hankookilbo.com', 'seoul.co.kr', 'segye.com', 'kmib.co.kr',
    'munhwa.com', 'naeil.com', 'yna.co.kr', 'newsis.com', 'news1.kr',
    'mk.co.kr', 'hankyung.com', 'sedaily.com', 'mt.co.kr', 'fnnews.com',
    'heraldcorp.com', 'asiae.co.kr', 'edaily.co.kr', 'dt.co.kr', 'etnews.com',
    'ajunews.com', 'newspim.com', 'viva100.com', 'kbs.co.kr', 'imbc.com',
    'sbs.co.kr', 'jtbc.co.kr', 'ytn.co.kr', 'mbn.co.kr', 'ichannela.com',
    'tvchosun.com', 'ebs.co.kr',
  ],
  regional: [
    'daejonilbo.com', 'joongdo.co.kr', 'cctoday.co.kr', 'ccdailynews.com',
    'chungnamilbo.co.kr', 'ccdn.co.kr', 'cctimes.kr', 'ggilbo.com',
    'dynews.co.kr', 'jbnews.com', 'goodmorningcc.com', 'dtnews24.com',
    'ccnnews.co.kr', 'ccmessage.kr', 'todaychungnam.com', 'naepotimes.com',
    'baekjenews.com', 'buyeonews.co.kr', 'buyeotoday.com', 'hjn24.com',
    'djtimes.co.kr', 'seosan.com', 'localtoday.co.kr', 'sjsori.com',
    'tjb.co.kr', 'tjmbc.co.kr', 'newstnt.com', 'chungcheongnews.com',
    'cnews041.com', 'nsfocus.co.kr', 'asannews.com', 'cheonannews.kr',
  ],
};

function normalizePressName(press) {
  if (!press) return '';
  return String(press)
    .replace(/\s+/g, ' ')
    .replace(/^\[|\]$/g, '')
    .trim();
}

function extractHostname(url) {
  if (!url) return '';
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function classifyMediaType(press, url = '') {
  const cleanPress = normalizePressName(press);
  const compactPress = cleanPress.replace(/\s+/g, '');
  const host = extractHostname(url);

  if (NATIONAL_PRESS.has(cleanPress) || NATIONAL_PRESS.has(compactPress)) {
    return MEDIA_TYPES.NATIONAL;
  }
  if (REGIONAL_PRESS.has(cleanPress) || REGIONAL_PRESS.has(compactPress)) {
    return MEDIA_TYPES.REGIONAL;
  }
  if (INTERNET_PRESS.has(cleanPress) || INTERNET_PRESS.has(compactPress)) {
    return MEDIA_TYPES.INTERNET;
  }

  // Domain check
  if (host) {
    if (DOMAIN_HINTS.national.some((d) => host === d || host.endsWith('.' + d))) {
      return MEDIA_TYPES.NATIONAL;
    }
    if (DOMAIN_HINTS.regional.some((d) => host === d || host.endsWith('.' + d))) {
      return MEDIA_TYPES.REGIONAL;
    }
  }

  // Regional name heuristics (충청/충남/대전/세종/부여/백제/내포/금강/홍주/당진/서산/논산/아산/천안/공주)
  if (/(충남|충청|대전|세종|부여|백제|내포|금강|중도|중부|동양|홍주|당진|서산|논산|아산|천안|공주|예산|청양|보령|서천|태안|계룡|금산)/.test(compactPress)) {
    return MEDIA_TYPES.REGIONAL;
  }

  // National broadcaster/wire substring check
  if (/^(KBS|MBC|SBS|JTBC|YTN|MBN|TV조선|채널A|연합뉴스|뉴시스|뉴스1)/.test(compactPress)) {
    return MEDIA_TYPES.NATIONAL;
  }

  return MEDIA_TYPES.INTERNET;
}

/**
 * Primary topic definitions and query plan
 */
const DEFAULT_TOPICS = [
  {
    id: '충남교육청',
    label: '충남교육청',
    queries: ['충남교육청', '충남도교육청'],
    matchPatterns: [/충남(도)?\s*교육청/, /충청남도\s*교육청/],
  },
  {
    id: '부여교육지원청',
    label: '부여교육지원청',
    queries: ['부여교육지원청', '부여교육청'],
    matchPatterns: [/부여\s*교육지원청/, /부여\s*교육청/],
  },
  {
    id: '부여고등학교',
    label: '부여고등학교',
    queries: ['부여고등학교', '부여고'],
    matchPatterns: [
      /부여고등학교/,
      /(?<![가-힣])부여고(?=$|[\s,.\-·'"()\[\]<>!?/]|(?:은|는|이|가|을|를|에|에서|의|와|과|로|으로|측|생|출신|졸업|동문|학생|교장|교사|장학))/,
    ],
  },
  {
    id: '교육이슈',
    label: '교육이슈',
    queries: ['교육부', '고교학점제', '지방교육재정'],
    matchPatterns: [
      /교육부|고교학점제|지방교육재정|교육재정교부금|교육과정|늘봄학교|유보통합|교권\s*보호|디지털\s*교과서|수능|대학입시|대입제도|초중등교육법|지방교육자치|학교행정/,
    ],
  },
];

const CONTENT_CATEGORIES = [
  '교육정책',
  '학생·입시',
  '안전·복지',
  '예산·행정',
  '인사·조직',
  '행사·협약',
  '기타',
];

const CATEGORY_RULES = [
  {
    category: '안전·복지',
    pattern: /(학교폭력|학폭|교권|안전|재난|화재|지진|감염병|보건|질환|급식|식중독|Wee센터|위센터|상담|심리|정서|돌봄|늘봄|복지|아동권리|방역|등굣길|교통안전|예방)/,
  },
  {
    category: '예산·행정',
    pattern: /(예산|재정|교부금|추경|결산|회계|감사|청렴|계약|조달|시설|공사|신축|리모델링|호봉|행정|조례|배정|추첨|정원|운영위원)/,
  },
  {
    category: '학생·입시',
    pattern: /(수능|대입|입시|모집|전형|진로|진학|장학|기탁|모교|졸업|입학|수상|대상|우승|금메달|관왕|올림피아드|대회|동아리|동문|특강|현장학습|체험|학생)/,
  },
  {
    category: '인사·조직',
    pattern: /(인사|발령|승진|전보|취임|임용|퇴임|교장\s*공모|교육감\s*선출|보직|표창|스승의\s*날|신임)/,
  },
  {
    category: '교육정책',
    pattern: /(교육부|교육과정|고교학점제|유보통합|디지털\s*교과서|AI\s*교육|교육혁신|미래교육|기본계획|개정|시범|선도|연구학교|정책)/,
  },
  {
    category: '행사·협약',
    pattern: /(협약|MOU|개최|연수|세미나|포럼|워크숍|배움자리|생각나눔|설명회|박람회|캠페인|나눔|봉사|발대식|시상식|간담회)/,
  },
];

/**
 * Automatically classify article content into a primary category tag.
 */
function classifyContentCategory(article) {
  const haystack = `${article.title || ''} ${article.summary || ''}`;
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.category;
    }
  }
  return '기타';
}

/**
 * Determine which target topics an article belongs to, and filter out false positives.
 */
function matchArticleTopics(article) {
  const haystack = `${article.title || ''} ${article.summary || ''}`;
  const matched = new Set();

  for (const topic of DEFAULT_TOPICS) {
    if (topic.matchPatterns.some((re) => re.test(haystack))) {
      matched.add(topic.id);
    }
  }

  // Secondary check: if standalone '부여고' appears with school context words anywhere
  if (!matched.has('부여고등학교')) {
    const buyeoGoSchoolRe = /(?<![가-힣])부여고(?!려|분|구려|도|속|추|원|적|대|시|목)/;
    if (
      buyeoGoSchoolRe.test(haystack) &&
      /(학교|학생|졸업|입학|동문|교장|장학|기탁|수상|진로|대회|선수|교육|선생|교사|모교|수능|대학|고교)/.test(haystack)
    ) {
      matched.add('부여고등학교');
    }
  }

  // Strict precision: require explicit match in title or summary so unrelated articles
  // (e.g., sidebar/related-links hits in portal search) are excluded.
  return Array.from(matched);
}

module.exports = {
  MEDIA_TYPES,
  DEFAULT_TOPICS,
  CONTENT_CATEGORIES,
  normalizePressName,
  extractHostname,
  classifyMediaType,
  classifyContentCategory,
  matchArticleTopics,
};
