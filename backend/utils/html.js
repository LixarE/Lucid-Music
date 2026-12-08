const NAMED_ENTITIES = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
};

function decodeNumericEntity(code) {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return null;
  try {
    return String.fromCodePoint(code);
  } catch {
    return null;
  }
}

/**
 * Iteratively decodes common HTML named and numeric entities (up to 5 passes).
 * @param {string} str
 * @returns {string}
 */
function decodeHtml(str) {
  if (!str || typeof str !== 'string') return str ? String(str) : '';
  let res = str;
  for (let pass = 0; pass < 5 && res.includes('&'); pass++) {
    const next = res
      .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, name) => NAMED_ENTITIES[name])
      .replace(/&#0*39;/g, "'")
      .replace(/&#(\d+);/g, (match, dec) => decodeNumericEntity(parseInt(dec, 10)) ?? match)
      .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => decodeNumericEntity(parseInt(hex, 16)) ?? match);
    if (next === res) break;
    res = next;
  }
  return res.trim();
}

const DEFAULT_TAG_KEYWORDS = [
  'official',
  'music',
  'video',
  'audio',
  'lyric',
  'lyrics',
  'hd',
  '4k',
  'remastered',
  'visualizer',
  'full',
  'version',
  'prod\\.',
];

/**
 * Strips noisy video/release tags from track titles for downstream search/matching.
 * @param {string} title
 * @param {object} [options]
 * @param {boolean} [options.stripFeaturing=false]
 * @param {boolean} [options.stripPipe=false]
 * @param {boolean} [options.stripOfficialDash=false]
 * @param {string[]} [options.extraKeywords=[]]
 * @returns {string}
 */
function cleanTrackTitle(title, options = {}) {
  if (!title || typeof title !== 'string') return '';
  const {
    stripFeaturing = false,
    stripPipe = false,
    stripOfficialDash = false,
    extraKeywords = [],
  } = options;

  const keywords = [...DEFAULT_TAG_KEYWORDS, ...extraKeywords].join('|');
  const tagRegex = new RegExp(`\\s*[(\\[]\\s*(?:${keywords})[^)\\]]*[)\\]]`, 'gi');

  let cleaned = title.replace(tagRegex, '');
  if (stripFeaturing) {
    cleaned = cleaned.replace(/\s*(?:ft\.|feat\.|featuring)\s+.*$/gi, '');
  }
  if (stripPipe) {
    cleaned = cleaned.replace(/\|.*$/g, '');
  }
  if (stripOfficialDash) {
    cleaned = cleaned.replace(/- official.*$/i, '');
  }
  return cleaned.trim();
}

module.exports = {
  decodeHtml,
  cleanTrackTitle,
};
