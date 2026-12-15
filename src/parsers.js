/**
 * Parsers for Google News RSS, Naver News Search HTML, and Daum News Search HTML.
 */

function decodeHtmlEntities(text) {
  if (!text) return '';
  return String(text)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripTags(html) {
  if (!html) return '';
  return decodeHtmlEntities(
    String(html)
      .replace(/<span class="upMzPzcj_ceaeZ2E">새 창 열림<\/span>/g, '')
      .replace(/<\/?(?:mark|b|strong|em|i|u|span|font|a)\b[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Format an ISO/Date timestamp as YYYY-MM-DD in Asia/Seoul (KST).
 */
function toKstDateString(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

/**
 * Parse Korean relative/absolute date strings from Naver/Daum into an ISO string.
 * Examples: "36분 전", "2시간 전", "1일 전", "3일 전", "2026.12.14.", "2026.12.14", "12.14."
 */
function parseKoreanDateText(text, now = new Date()) {
  const raw = stripTags(text);
  if (!raw) return now.toISOString();

  const secMatch = raw.match(/(\d+)\s*초\s*전/);
  if (secMatch) {
    return new Date(now.getTime() - Number(secMatch[1]) * 1000).toISOString();
  }

  const minMatch = raw.match(/(\d+)\s*분\s*전/);
  if (minMatch) {
    return new Date(now.getTime() - Number(minMatch[1]) * 60 * 1000).toISOString();
  }

  const hourMatch = raw.match(/(\d+)\s*시간\s*전/);
  if (hourMatch) {
    return new Date(now.getTime() - Number(hourMatch[1]) * 60 * 60 * 1000).toISOString();
  }

  const dayMatch = raw.match(/(\d+)\s*일\s*전/);
  if (dayMatch) {
    return new Date(now.getTime() - Number(dayMatch[1]) * 24 * 60 * 60 * 1000).toISOString();
  }

  const fullDateMatch = raw.match(/(\d{4})\.(\d{1,2})\.(\d{1,2})/);
  if (fullDateMatch) {
    const y = Number(fullDateMatch[1]);
    const m = String(Number(fullDateMatch[2])).padStart(2, '0');
    const d = String(Number(fullDateMatch[3])).padStart(2, '0');
    return new Date(`${y}-${m}-${d}T09:00:00+09:00`).toISOString();
  }

  const shortDateMatch = raw.match(/(\d{1,2})\.(\d{1,2})\./);
  if (shortDateMatch) {
    const kstNow = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const y = kstNow.getUTCFullYear();
    const m = String(Number(shortDateMatch[1])).padStart(2, '0');
    const d = String(Number(shortDateMatch[2])).padStart(2, '0');
    return new Date(`${y}-${m}-${d}T09:00:00+09:00`).toISOString();
  }

  return now.toISOString();
}

function cleanTitle(rawTitle, press) {
  let title = stripTags(rawTitle);
  if (press) {
    const escaped = press.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(`\\s*-\\s*${escaped}\\s*$`), '').trim();
  }
  return title;
}

/**
 * Parse Google News RSS XML.
 */
function parseGoogleNewsRss(xml, seedTopicId, queryUsed) {
  if (!xml) return [];
  const items = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);

  for (const match of itemMatches) {
    const block = match[1];
    const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const link = decodeHtmlEntities((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
    const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
    const sourceMatch = block.match(/<source(?:\s+url="([^"]*)")?[^>]*>([\s\S]*?)<\/source>/);
    const sourceUrl = sourceMatch ? decodeHtmlEntities(sourceMatch[1] || '') : '';
    const press = stripTags(sourceMatch ? sourceMatch[2] : '');

    const title = cleanTitle(rawTitle, press);
    if (!title || !link) continue;

    const parsedDate = pubDate ? new Date(pubDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    items.push({
      title,
      summary: '',
      url: link,
      sourceUrl,
      press: press || '언론사 미상',
      publishedAt,
      publishedDateKST: toKstDateString(publishedAt),
      collector: 'Google',
      seedTopicId,
      queryUsed,
    });
  }

  return items;
}

/**
 * Parse Naver News search result HTML.
 */
function parseNaverNewsHtml(html, seedTopicId, queryUsed, now = new Date()) {
  if (!html) return [];
  const items = [];

  const titRegex = /<a\b[^>]*href="([^"]+)"[^>]*data-heatmap-target="\.tit"[^>]*>([\s\S]*?)<\/a>/g;
  const titMatches = [...html.matchAll(titRegex)];

  for (let i = 0; i < titMatches.length; i++) {
    const m = titMatches[i];
    const url = decodeHtmlEntities(m[1]).trim();
    const title = stripTags(m[2]);
    if (!title || !url) continue;

    const prevEnd = i > 0 ? titMatches[i - 1].index + titMatches[i - 1][0].length : 0;
    const headerStart = Math.max(prevEnd, m.index - 7000);
    const headerSlice = html.slice(headerStart, m.index);

    const nextStart = i + 1 < titMatches.length ? titMatches[i + 1].index : html.length;
    const bodyEnd = Math.min(nextStart, m.index + m[0].length + 2500);
    const bodySlice = html.slice(m.index + m[0].length, bodyEnd);

    // Extract press name: locate text span before sds-comps-profile-info-subtexts (skipping long SVG logo)
    let press = '';
    const subtextIdx = headerSlice.lastIndexOf('sds-comps-profile-info-subtexts');
    const preSubtext = subtextIdx > -1 ? headerSlice.slice(Math.max(0, subtextIdx - 3800), subtextIdx) : headerSlice;
    const pressSpans = [...preSubtext.matchAll(/<span[^>]*class="[^"]*sds-comps-text[^"]*"[^>]*>([\s\S]*?)<\/span>/g)];
    for (let j = pressSpans.length - 1; j >= 0; j--) {
      const candidate = stripTags(pressSpans[j][1]);
      if (candidate && candidate !== '새 창 열림' && !/^\d/.test(candidate) && candidate.length <= 30) {
        press = candidate;
        break;
      }
    }

    // Extract time text inside subtexts
    let timeText = '';
    if (subtextIdx > -1) {
      const subSection = headerSlice.slice(subtextIdx, subtextIdx + 900);
      const timeMatch = subSection.match(/<span[^>]*class="[^"]*sds-comps-text-ellipsis-1[^"]*"[^>]*>([\s\S]*?)<\/span>/);
      if (timeMatch) {
        timeText = stripTags(timeMatch[1]);
      }
    }

    // Extract body summary
    let summary = '';
    const bodyMatch = bodySlice.match(/<a\b[^>]*data-heatmap-target="\.body"[^>]*>([\s\S]*?)<\/a>/);
    if (bodyMatch) {
      summary = stripTags(bodyMatch[1]);
    }

    const publishedAt = parseKoreanDateText(timeText, now);
    items.push({
      title,
      summary,
      url,
      sourceUrl: url,
      press: press || '언론사 미상',
      publishedAt,
      publishedDateKST: toKstDateString(publishedAt),
      collector: 'Naver',
      seedTopicId,
      queryUsed,
    });
  }

  return items;
}

/**
 * Parse Daum News search result HTML.
 */
function parseDaumNewsHtml(html, seedTopicId, queryUsed, now = new Date()) {
  if (!html) return [];
  const items = [];
  const liRegex = /<li\b[^>]*data-docid="[^"]+"[^>]*>([\s\S]*?)<\/li>/g;

  for (const match of html.matchAll(liRegex)) {
    const block = match[1];
    const titMatch = block.match(/<a\b[^>]*class="[^"]*tit_main[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!titMatch) continue;

    const url = decodeHtmlEntities(titMatch[1]).trim();
    const title = stripTags(titMatch[2]);
    if (!title || !url) continue;

    const pressMatch = block.match(/<strong[^>]*class="[^"]*tit_item[^"]*"[^>]*>([\s\S]*?)<\/strong>/);
    const press = stripTags(pressMatch ? pressMatch[1] : '');

    const timeMatch = block.match(/<span[^>]*class="[^"]*txt_docinfo[^"]*"[^>]*>([\s\S]*?)<\/span>/);
    const timeText = stripTags(timeMatch ? timeMatch[1] : '');

    const descMatch = block.match(/<a\b[^>]*class="[^"]*desc[^"]*"[^>]*>([\s\S]*?)<\/a>/);
    const summary = stripTags(descMatch ? descMatch[1] : '');

    const publishedAt = parseKoreanDateText(timeText, now);
    items.push({
      title,
      summary,
      url,
      sourceUrl: url,
      press: press || '언론사 미상',
      publishedAt,
      publishedDateKST: toKstDateString(publishedAt),
      collector: 'Daum',
      seedTopicId,
      queryUsed,
    });
  }

  return items;
}

module.exports = {
  decodeHtmlEntities,
  stripTags,
  toKstDateString,
  parseKoreanDateText,
  parseGoogleNewsRss,
  parseNaverNewsHtml,
  parseDaumNewsHtml,
};
