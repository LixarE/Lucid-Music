// Shared coordinator so background recommendations never starve or rate-limit user YouTube searches.

const SEARCH_CACHE_TTL_MS = 2 * 60 * 1000;
const SEARCH_CACHE_MAX = 60;
const USER_SEARCH_YIELD_MS = 60 * 1000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

const MAX_REC_SEARCHES_PER_HOUR = 6;
const MAX_REC_INFO_PER_HOUR = 10;
const MAX_REC_DURATIONS_PER_HOUR = 12;

const searchResultCache = new Map();
const recTimestamps = {
  search: [],
  info: [],
  duration: [],
};

let lastUserSearchAt = 0;
let rateLimitCooldownUntil = 0;

function pruneHour(list, now = Date.now()) {
  const cutoff = now - ONE_HOUR_MS;
  while (list.length > 0 && list[0] < cutoff) {
    list.shift();
  }
}

function normalizeSearchKey(q, limit = 20) {
  return `${String(q || '').trim().toLowerCase().replace(/\s+/g, ' ')}::${Number(limit) || 20}`;
}

function getCachedSearch(q, limit = 20) {
  const key = normalizeSearchKey(q, limit);
  const entry = searchResultCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > SEARCH_CACHE_TTL_MS) {
    searchResultCache.delete(key);
    return null;
  }
  searchResultCache.delete(key);
  searchResultCache.set(key, entry);
  return entry.data;
}

function setCachedSearch(q, limit = 20, data) {
  const key = normalizeSearchKey(q, limit);
  if (searchResultCache.has(key)) {
    searchResultCache.delete(key);
  } else if (searchResultCache.size >= SEARCH_CACHE_MAX) {
    const oldest = searchResultCache.keys().next().value;
    if (oldest !== undefined) searchResultCache.delete(oldest);
  }
  searchResultCache.set(key, { ts: Date.now(), data });
}

function noteUserSearch() {
  lastUserSearchAt = Date.now();
}

function noteRateLimit(cooldownMs = DEFAULT_RATE_LIMIT_COOLDOWN_MS) {
  const until = Date.now() + cooldownMs;
  if (until > rateLimitCooldownUntil) {
    rateLimitCooldownUntil = until;
  }
}

function isRateLimited(now = Date.now()) {
  return now < rateLimitCooldownUntil;
}

function getRateLimitRemainingMs(now = Date.now()) {
  return Math.max(0, rateLimitCooldownUntil - now);
}

function isUserSearchActive(now = Date.now()) {
  return lastUserSearchAt > 0 && now - lastUserSearchAt < USER_SEARCH_YIELD_MS;
}

function getBudgetLimit(kind) {
  if (kind === 'search') return MAX_REC_SEARCHES_PER_HOUR;
  if (kind === 'info') return MAX_REC_INFO_PER_HOUR;
  if (kind === 'duration') return MAX_REC_DURATIONS_PER_HOUR;
  return 0;
}

function canRecCall(kind, now = Date.now()) {
  if (isRateLimited(now)) return false;
  if (isUserSearchActive(now)) return false;
  const list = recTimestamps[kind];
  const limit = getBudgetLimit(kind);
  if (!list || limit <= 0) return false;
  pruneHour(list, now);
  return list.length < limit;
}

function consumeRecCall(kind, now = Date.now()) {
  if (!canRecCall(kind, now)) return false;
  recTimestamps[kind].push(now);
  return true;
}

function getRateLimiterSnapshot(now = Date.now()) {
  pruneHour(recTimestamps.search, now);
  pruneHour(recTimestamps.info, now);
  pruneHour(recTimestamps.duration, now);
  return {
    rateLimited: isRateLimited(now),
    cooldownRemainingSec: Math.ceil(getRateLimitRemainingMs(now) / 1000),
    userSearchYieldActive: isUserSearchActive(now),
    usedLastHour: {
      search: recTimestamps.search.length,
      info: recTimestamps.info.length,
      duration: recTimestamps.duration.length,
    },
    limitsPerHour: {
      search: MAX_REC_SEARCHES_PER_HOUR,
      info: MAX_REC_INFO_PER_HOUR,
      duration: MAX_REC_DURATIONS_PER_HOUR,
    },
  };
}

function _resetForTests() {
  searchResultCache.clear();
  recTimestamps.search.length = 0;
  recTimestamps.info.length = 0;
  recTimestamps.duration.length = 0;
  lastUserSearchAt = 0;
  rateLimitCooldownUntil = 0;
}

module.exports = {
  USER_SEARCH_YIELD_MS,
  DEFAULT_RATE_LIMIT_COOLDOWN_MS,
  MAX_REC_SEARCHES_PER_HOUR,
  MAX_REC_INFO_PER_HOUR,
  MAX_REC_DURATIONS_PER_HOUR,
  getCachedSearch,
  setCachedSearch,
  noteUserSearch,
  noteRateLimit,
  isRateLimited,
  getRateLimitRemainingMs,
  isUserSearchActive,
  canRecCall,
  consumeRecCall,
  getRateLimiterSnapshot,
  _resetForTests,
};
