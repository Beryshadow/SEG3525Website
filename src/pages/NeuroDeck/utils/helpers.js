export const escapeRegExp = (string) => {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

export const shuffleArray = (array) => {
  const newArr = [...array];
  for (let i = newArr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
  }
  return newArr;
};

export const getCorrectAnswers = (q) => {
  if (!q) return [];
  return q.correctAnswers || (q.correctAnswer ? [q.correctAnswer] : []);
};

export const getTokenHash = (token) => {
  if (!token) return "";
  let hash = 0;
  for (let i = 0; i < token.length; i++) {
    hash = ((hash << 5) - hash) + token.charCodeAt(i);
    hash |= 0;
  }
  const positive = Math.abs(hash);
  return positive.toString(36).substring(0, 3).toUpperCase().padStart(3, '0');
};

/**
 * Deterministically computes a hue angle (0-359) from a deck string (name or id).
 */
export const getDeckHue = (str) => {
  if (!str) return 210;
  const s = String(str);
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
     hash = s.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 360;
};

/**
 * Returns custom CSS variables for `--bg-main`, `--accent`, etc. tailored to light/dark mode and deck hue.
 * Defines both `--*` and `--color-*` variables so `.neu-panel`, `.neu-pressed`, and Tailwind utilities adapt dynamically.
 */
export const getDeckThemeStyles = (deckIdentifier, appTheme = 'dark') => {
  if (!deckIdentifier) return {};
  const H = getDeckHue(deckIdentifier);
  const isDark = appTheme !== 'light';

  if (isDark) {
    const bgMain = `hsl(${H}, 40%, 14%)`;
    const accent = `hsl(${H}, 85%, 66%)`;
    const textMain = `hsl(${H}, 20%, 90%)`;
    const textMuted = `hsl(${H}, 15%, 65%)`;
    const shadowD = `rgba(0, 0, 0, 0.65)`;
    const shadowDStrong = `rgba(0, 0, 0, 0.85)`;
    const shadowL = `hsl(${H}, 35%, 20%)`;
    const borderD = `rgba(0, 0, 0, 0.4)`;
    const gradL = `rgba(255, 255, 255, 0.04)`;
    const gradD = `rgba(0, 0, 0, 0.16)`;

    return {
      '--bg-main': bgMain,
      '--accent': accent,
      '--text-main': textMain,
      '--text-muted': textMuted,
      '--shadow-d': shadowD,
      '--shadow-d-strong': shadowDStrong,
      '--shadow-l': shadowL,
      '--border-d': borderD,
      '--grad-l': gradL,
      '--grad-d': gradD,

      '--color-bgMain': bgMain,
      '--color-accent': accent,
      '--color-textMain': textMain,
      '--color-textMuted': textMuted,
      '--color-surface': bgMain,
      '--color-shadowD': shadowD,
      '--color-shadowDStrong': shadowDStrong,
      '--color-shadowL': shadowL,
      '--color-borderD': borderD,
      '--color-gradL': gradL,
      '--color-gradD': gradD
    };
  } else {
    const bgMain = `hsl(${H}, 55%, 85%)`;
    const accent = `hsl(${H}, 85%, 28%)`;
    const textMain = `hsl(${H}, 45%, 15%)`;
    const textMuted = `hsl(${H}, 30%, 35%)`;
    const shadowD = `hsl(${H}, 40%, 70%)`;
    const shadowDStrong = `hsl(${H}, 40%, 60%)`;
    const shadowL = `rgba(255, 255, 255, 0.9)`;
    const neoAo = `hsla(${H}, 35%, 52%, 0.16)`;
    const neoBevelD = `hsla(${H}, 35%, 60%, 0.18)`;
    const borderD = `hsl(${H}, 35%, 75%)`;
    const gradL = `rgba(255, 255, 255, 0.5)`;
    const gradD = `hsl(${H}, 45%, 78%)`;

    return {
      '--bg-main': bgMain,
      '--accent': accent,
      '--text-main': textMain,
      '--text-muted': textMuted,
      '--shadow-d': shadowD,
      '--shadow-d-strong': shadowDStrong,
      '--shadow-l': shadowL,
      '--neo-ao': neoAo,
      '--neo-bevel-d': neoBevelD,
      '--border-d': borderD,
      '--grad-l': gradL,
      '--grad-d': gradD,

      '--color-bgMain': bgMain,
      '--color-accent': accent,
      '--color-textMain': textMain,
      '--color-textMuted': textMuted,
      '--color-surface': bgMain,
      '--color-shadowD': shadowD,
      '--color-shadowDStrong': shadowDStrong,
      '--color-shadowL': shadowL,
      '--color-borderD': borderD,
      '--color-gradL': gradL,
      '--color-gradD': gradD
    };
  }
};


/**
 * Cryptographically strong alphanumeric code generator (Crockford-style unambiguous alphabet).
 */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const generateSecureCode = (length = 6) => {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
};

/**
 * Smart Progress Reconciliator: Merges local and cloud state without data loss.
 * Supports deletion tombstones (deletedDecks / deletedCards), archivedCards merging,
 * deck rename timestamps, and defensive null/type guards against malformed payloads.
 */
export const reconcileProgressData = (localData = {}, cloudData = {}) => {
  const safeLocal = (localData && typeof localData === 'object' && !Array.isArray(localData)) ? localData : {};
  const safeCloud = (cloudData && typeof cloudData === 'object' && !Array.isArray(cloudData)) ? cloudData : {};

  if (!Array.isArray(safeLocal.myDecks)) return safeCloud;
  if (!Array.isArray(safeCloud.myDecks)) return safeLocal;

  const isValidObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

  const mergeTombstones = (mapA, mapB) => {
    const merged = {};
    const apply = (src) => {
      if (!isValidObj(src)) return;
      for (const [k, v] of Object.entries(src)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        const ts = typeof v === 'number' && Number.isFinite(v) ? v : 0;
        if (ts > 0 && (!merged[k] || ts > merged[k])) {
          merged[k] = ts;
        }
      }
    };
    apply(mapA);
    apply(mapB);
    return merged;
  };

  const mergedDeletedDecks = mergeTombstones(safeLocal.deletedDecks, safeCloud.deletedDecks);
  const mergedDeletedCards = mergeTombstones(safeLocal.deletedCards, safeCloud.deletedCards);

  const isDeletedByTombstone = (key, itemUpdatedAt, tombstones) => {
    if (!key) return false;
    const deletedAt = tombstones[key];
    if (!deletedAt) return false;
    const updatedAt = typeof itemUpdatedAt === 'number' && Number.isFinite(itemUpdatedAt) ? itemUpdatedAt : 0;
    return deletedAt >= updatedAt;
  };

  // Helper to reconcile progress of two card items
  const reconcileCard = (cardA, cardB) => {
    if (!isValidObj(cardA)) return isValidObj(cardB) ? cardB : null;
    if (!isValidObj(cardB)) return cardA;

    const resetA = typeof cardA.resetAt === 'number' ? cardA.resetAt : 0;
    const resetB = typeof cardB.resetAt === 'number' ? cardB.resetAt : 0;
    const reviewedA = cardA.lastReviewed ? new Date(cardA.lastReviewed).getTime() || 0 : 0;
    const reviewedB = cardB.lastReviewed ? new Date(cardB.lastReviewed).getTime() || 0 : 0;

    if (resetA > 0 && resetA > reviewedB && resetA >= resetB) {
      return { ...cardA, resetAt: resetA };
    }
    if (resetB > 0 && resetB > reviewedA && resetB > resetA) {
      return { ...cardB, resetAt: resetB };
    }

    const attemptsA = cardA.attempts || 0;
    const attemptsB = cardB.attempts || 0;
    const scoreA = cardA.score || 0;
    const scoreB = cardB.score || 0;
    const masteredA = !!(cardA.isMastered || cardA.mastered);
    const masteredB = !!(cardB.isMastered || cardB.mastered);

    const isMastered = masteredA || masteredB;
    const score = Math.max(scoreA, scoreB);
    const attempts = Math.max(attemptsA, attemptsB);
    const lastReviewed = (cardA.lastReviewed && cardB.lastReviewed)
      ? (reviewedA > reviewedB ? cardA.lastReviewed : cardB.lastReviewed)
      : (cardA.lastReviewed || cardB.lastReviewed);

    let history = Array.isArray(cardA.history) ? cardA.history.filter(isValidObj) : [];
    if (Array.isArray(cardB.history)) {
      const existing = new Set(history.map(h => h.timestamp || h.date || JSON.stringify(h)));
      for (const h of cardB.history) {
        if (isValidObj(h) && !existing.has(h.timestamp || h.date || JSON.stringify(h))) {
          history.push(h);
        }
      }
    }

    const base = attemptsB >= attemptsA ? cardB : cardA;
    return {
      ...base,
      score,
      attempts,
      isMastered,
      mastered: isMastered,
      lastReviewed,
      history
    };
  };

  // Helper to reconcile a card array (deck) safely
  const reconcileCardArray = (rawA, rawB) => {
    const cardsA = Array.isArray(rawA) ? rawA.filter(isValidObj) : [];
    const cardsB = Array.isArray(rawB) ? rawB.filter(isValidObj) : [];

    const cardMap = new Map();
    for (const card of cardsA) {
      const key = card.id || card.question;
      if (key && !isDeletedByTombstone(String(key), card.updatedAt, mergedDeletedCards)) {
        cardMap.set(key, card);
      }
    }
    const result = [];
    const processedKeys = new Set();

    for (const cardB of cardsB) {
      const key = cardB.id || cardB.question;
      if (key && isDeletedByTombstone(String(key), cardB.updatedAt, mergedDeletedCards)) {
        processedKeys.add(key);
        continue;
      }
      if (key && cardMap.has(key)) {
        const mergedCard = reconcileCard(cardMap.get(key), cardB);
        if (mergedCard) result.push(mergedCard);
        processedKeys.add(key);
      } else {
        result.push(cardB);
        if (key) processedKeys.add(key);
      }
    }

    for (const cardA of cardsA) {
      const key = cardA.id || cardA.question;
      if (key && !processedKeys.has(key) && !isDeletedByTombstone(String(key), cardA.updatedAt, mergedDeletedCards)) {
        result.push(cardA);
      }
    }

    return result;
  };

  // 1. Reconcile `myDecks` (respecting deletedDecks tombstones and rename timestamps)
  const localDecks = safeLocal.myDecks.filter(isValidObj);
  const cloudDecks = safeCloud.myDecks.filter(isValidObj);
  const deckMap = new Map();

  for (const d of localDecks) {
    if (d.id && !isDeletedByTombstone(String(d.id), d.updatedAt, mergedDeletedDecks)) {
      deckMap.set(d.id, d);
    }
  }

  const mergedDecks = [];
  const processedDeckIds = new Set();

  for (const cloudDeck of cloudDecks) {
    if (!cloudDeck.id) continue;
    if (isDeletedByTombstone(String(cloudDeck.id), cloudDeck.updatedAt, mergedDeletedDecks)) {
      processedDeckIds.add(cloudDeck.id);
      continue;
    }
    if (deckMap.has(cloudDeck.id)) {
      const localDeck = deckMap.get(cloudDeck.id);
      const mergedCardArray = reconcileCardArray(localDeck.deck, cloudDeck.deck);
      const localUpdated = typeof localDeck.updatedAt === 'number' ? localDeck.updatedAt : 0;
      const cloudUpdated = typeof cloudDeck.updatedAt === 'number' ? cloudDeck.updatedAt : 0;
      const resolvedName = localUpdated > cloudUpdated
        ? (localDeck.name || cloudDeck.name)
        : (cloudDeck.name || localDeck.name);
      mergedDecks.push({
        ...localDeck,
        ...cloudDeck,
        name: resolvedName,
        updatedAt: Math.max(localUpdated, cloudUpdated) || undefined,
        completed: (cloudDeck.completed || localDeck.completed) && (mergedCardArray.length > 0 ? mergedCardArray.every(c => c.isMastered || c.mastered) : false),
        deck: mergedCardArray
      });
      processedDeckIds.add(cloudDeck.id);
    } else {
      mergedDecks.push({
        ...cloudDeck,
        deck: reconcileCardArray([], cloudDeck.deck)
      });
      processedDeckIds.add(cloudDeck.id);
    }
  }

  for (const localDeck of localDecks) {
    if (localDeck.id && !processedDeckIds.has(localDeck.id) && !isDeletedByTombstone(String(localDeck.id), localDeck.updatedAt, mergedDeletedDecks)) {
      mergedDecks.push({
        ...localDeck,
        deck: reconcileCardArray(localDeck.deck, [])
      });
    }
  }

  // 2. Reconcile `currentDeck`
  const safeLocalCurrent = Array.isArray(safeLocal.currentDeck) ? safeLocal.currentDeck.filter(isValidObj) : [];
  const hasCloudCurrent = Array.isArray(safeCloud.currentDeck);
  const safeCloudCurrent = hasCloudCurrent ? safeCloud.currentDeck.filter(isValidObj) : [];

  const sameLoadedDeck =
    !!safeLocal.loadedDeckId &&
    safeLocal.loadedDeckId === safeCloud.loadedDeckId;
  const overlapOf = (a = [], b = []) => {
    if (a.length === 0 || b.length === 0) return 0;
    const keysB = new Set(b.map(c => c && (c.id || c.question)).filter(Boolean));
    const shared = a.filter(c => c && keysB.has(c.id || c.question)).length;
    return shared / Math.min(a.length, b.length);
  };
  const bothUnloaded =
    !safeLocal.loadedDeckId && !safeCloud.loadedDeckId;
  const shouldUnion = sameLoadedDeck ||
    (bothUnloaded &&
      overlapOf(safeLocalCurrent, safeCloudCurrent) >= 0.5);
  const localLoadedCloudNot =
    !!safeLocal.loadedDeckId && !safeCloud.loadedDeckId;

  let mergedCurrentDeck;
  if (shouldUnion) {
    mergedCurrentDeck = reconcileCardArray(safeLocalCurrent, safeCloudCurrent);
  } else if (localLoadedCloudNot) {
    mergedCurrentDeck = reconcileCardArray(safeLocalCurrent, []);
  } else {
    mergedCurrentDeck = hasCloudCurrent
      ? reconcileCardArray([], safeCloudCurrent)
      : reconcileCardArray(safeLocalCurrent, []);
  }

  let mergedLoadedDeckId = localLoadedCloudNot && !shouldUnion
    ? safeLocal.loadedDeckId
    : (safeCloud.loadedDeckId !== undefined ? safeCloud.loadedDeckId : safeLocal.loadedDeckId);

  // If the loaded deck was deleted via tombstone, clear loadedDeckId
  if (mergedLoadedDeckId && mergedDeletedDecks[String(mergedLoadedDeckId)]) {
    const surviving = mergedDecks.find(d => d.id === mergedLoadedDeckId);
    if (!surviving) {
      mergedLoadedDeckId = null;
    }
  }

  // 3. Reconcile `archivedCards`
  const localArchived = Array.isArray(safeLocal.archivedCards) ? safeLocal.archivedCards.filter(isValidObj) : [];
  const cloudArchived = Array.isArray(safeCloud.archivedCards) ? safeCloud.archivedCards.filter(isValidObj) : [];
  const activeKeys = new Set(mergedCurrentDeck.map(c => String(c.id || c.question)));
  const archiveMap = new Map();
  for (const item of [...cloudArchived, ...localArchived]) {
    const key = item.id || item.question;
    if (!key) continue;
    const strKey = String(key);
    if (activeKeys.has(strKey)) continue;
    if (isDeletedByTombstone(strKey, item.archivedAt || item.updatedAt, mergedDeletedCards)) continue;
    const prev = archiveMap.get(strKey);
    if (!prev || (item.archivedAt || 0) >= (prev.archivedAt || 0)) {
      archiveMap.set(strKey, item);
    }
  }
  const mergedArchivedCards = Array.from(archiveMap.values());

  // 4. Reconcile `streak`
  const mergedStreak = Math.max(
    typeof safeLocal.streak === 'number' ? safeLocal.streak : 0,
    typeof safeCloud.streak === 'number' ? safeCloud.streak : 0
  );

  return {
    ...safeCloud,
    myDecks: mergedDecks,
    currentDeck: mergedCurrentDeck,
    archivedCards: mergedArchivedCards,
    deletedDecks: mergedDeletedDecks,
    deletedCards: mergedDeletedCards,
    streak: mergedStreak,
    loadedDeckId: mergedLoadedDeckId
  };
};

