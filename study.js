'use strict';

globalThis.Study = (() => {
  const ONE_DAY = 86_400_000;
  const tierNames = ['Kolay-Orta', 'Orta', 'Orta-Üstü', 'Zor'];
  const unitNames = ['My life', 'Help', 'Learn', 'Try this', 'Things', 'Fit and well', 'Downtime', 'Tomorrow'];

  function normalize(answer) {
    return answer.normalize('NFKC').toLowerCase().replace(/[‘’]/g, "'")
      .replace(/[‐‑–—]/g, '-').replace(/[.!?,]+$/, '').trim().replace(/\s+/g, ' ');
  }

  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function sorted(items) {
    return [...items].sort((a, b) => a.tier - b.tier || a.lesson.localeCompare(b.lesson) || a.word.localeCompare(b.word, 'en'));
  }

  function flashOrder(items, progress, randomize, now = Date.now()) {
    const ordered = randomize ? shuffle(items) : sorted(items);
    const priority = [];
    const routine = [];
    for (const item of ordered) {
      const record = progress[item.id];
      if (record && record.due <= now) priority.push(item);
      else routine.push(item);
    }
    const deck = [];
    for (let i = 0; i < Math.max(priority.length, routine.length); i += 1) {
      if (priority[i]) deck.push(priority[i]);
      if (routine[i]) deck.push(routine[i]);
    }
    return deck;
  }

  function reviewRecord(previous, known, now = Date.now()) {
    const streak = known ? (previous?.streak || 0) + 1 : 0;
    const interval = known ? Math.min(30, 2 ** (streak - 1)) * ONE_DAY : 0;
    return { status: known ? 'known' : 'review', streak, due: now + interval };
  }

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function cloze(item) {
    const example = item.example.replace(/[‘’]/g, "'");
    const word = item.word.replace(/[‘’]/g, "'");
    const pattern = new RegExp(`(^|[^A-Za-z])(${escapeRegex(word)})(?=$|[^A-Za-z])`, 'i');
    const match = pattern.exec(example);
    if (!match) return null;
    return { sentence: example.replace(pattern, '$1______'), answer: match[2] };
  }

  function editDistance(first, second) {
    const matrix = Array.from({ length: first.length + 1 }, (_, a) => [a]);
    matrix[0] = Array.from({ length: second.length + 1 }, (_, b) => b);
    for (let a = 1; a <= first.length; a += 1) {
      for (let b = 1; b <= second.length; b += 1) {
        matrix[a][b] = Math.min(matrix[a - 1][b] + 1, matrix[a][b - 1] + 1,
          matrix[a - 1][b - 1] + Number(first[a - 1] !== second[b - 1]));
        if (a > 1 && b > 1 && first[a - 1] === second[b - 2] && first[a - 2] === second[b - 1]) {
          matrix[a][b] = Math.min(matrix[a][b], matrix[a - 2][b - 2] + 1);
        }
      }
    }
    return matrix[first.length][second.length];
  }

  function spelling(typed, answer) {
    const actual = normalize(typed.trim());
    const expected = normalize(answer);
    if (actual === expected) return 'correct';
    if (expected.length >= 5 && editDistance(actual, expected) === 1) return 'typo';
    return 'incorrect';
  }

  function uniquePairs(items, size) {
    const pairs = [];
    const words = new Set();
    const translations = new Set();
    for (const item of items) {
      const english = normalize(item.word);
      const turkish = item.tr.trim().toLocaleLowerCase('tr');
      if (words.has(english) || translations.has(turkish)) continue;
      pairs.push(item);
      words.add(english);
      translations.add(turkish);
      if (pairs.length === size) break;
    }
    return pairs;
  }

  function quizQuestion(item, candidates, allItems, answerKey) {
    const seen = new Set([normalize(item[answerKey])]);
    const options = [item];
    for (const candidate of [...shuffle(candidates), ...shuffle(allItems)]) {
      const label = normalize(candidate[answerKey]);
      if (seen.has(label) || normalize(candidate.word) === normalize(item.word) ||
          normalize(candidate.tr) === normalize(item.tr)) continue;
      options.push(candidate);
      seen.add(label);
      if (options.length === 4) return { item, options: shuffle(options) };
    }
    return null;
  }

  return { tierNames, unitNames, shuffle, sorted, flashOrder, reviewRecord, cloze, spelling, uniquePairs, quizQuestion };
})();
