'use strict';

const { tierNames, unitNames, shuffle, sorted, flashOrder, reviewRecord, cloze, spelling, uniquePairs, quizQuestion } = Study;
const $ = (id) => document.getElementById(id);
const activity = $('activity');
const data = VOCAB;
const settingsKey = 'the-cool.settings.v1';
const progressKey = 'the-cool.progress.v1';
const bestKey = 'the-cool.match.v1';
const allUnits = unitNames.map((_, i) => i + 1);

let accountId = '';
function scopedKey(key) {
  return accountId && key !== settingsKey ? 'kr.' + accountId + '.' + key : key;
}
function read(key, fallback = {}) {
  try {
    const value = JSON.parse(localStorage.getItem(scopedKey(key)));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(scopedKey(key), JSON.stringify(value));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
}

const preferences = read(settingsKey);
const progress = read(progressKey);
const bestTimes = read(bestKey);
const legacy = read('vocab_status_v2');
for (const item of data) {
  const old = legacy[item.legacy || item.word];
  if (!Object.hasOwn(progress, item.id) && (old === 'known' || old === 'review')) {
    progress[item.id] = reviewRecord(null, old === 'known');
  }
}
if (Object.keys(legacy).length) save(progressKey, progress);

const state = {
  mode: 'flash',
  units: new Set(allUnits),
  lesson: '',
  tier: 0,
  reviewOnly: false,
  randomize: false,
  reversed: preferences.reversed === true,
  accent: preferences.accent === 'en-US' ? 'en-US' : 'en-GB',
  theme: preferences.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  scope: [],
  pool: [],
  flash: {},
  writing: {},
  match: null,
  matchSeen: new Set(),
  quiz: null,
  quizSeen: new Set(),
  quizSize: 10,
};

let matchTimer;
let matchFeedback;
let touch;
let undo;
let daily = true;
let audioContext;
let slow = preferences.slow === true;
$('effects').checked = preferences.effects !== false;
const repeatedWords = new Set();
const seenWords = new Set();
for (const item of data) {
  const key = item.word.toLowerCase();
  if (seenWords.has(key)) repeatedWords.add(key);
  seenWords.add(key);
}

function contextFor(item, english) {
  if (!repeatedWords.has(item.word.toLowerCase())) return '';
  return '<p class="context" lang="en">' + safe(english ? item.example : cloze(item).sentence) + '</p>';
}

function drawChart() {
  $('chart').innerHTML = allUnits.map(unit => {
    const cards = data.filter(item => lessonsFor(item).some(lesson => Number(lesson[0]) === unit));
    const count = status => cards.filter(item => progress[item.id]?.status === status).length;
    const known = count('known');
    const review = count('review');
    const total = cards.length;
    const label = `Ünite ${unit} · ${unitNames[unit - 1]} · ${known} bilinen, ${review} tekrar, ${total - known - review} yeni`;
    return `<button data-chart="${unit}" title="${label}" aria-label="${label}">
      <strong>Ünite ${unit}</strong><span class="track"><i style="width:${known / total * 100}%"></i><i style="width:${review / total * 100}%"></i></span>
      <small>${known} / ${total}</small></button>`;
  }).join('');
}

function beginRound(deck) {
  undo = null;
  $('undo').disabled = true;
  state.flash = { deck, index: 0, flipped: false, ratings: new Map() };
}

function roundDeck() {
  if (!daily) return flashOrder(state.pool, progress, state.randomize);
  const now = Date.now();
  const cards = state.randomize ? shuffle(state.pool) : state.pool;
  const due = cards.filter(item => progress[item.id]?.due <= now)
    .sort((a,b) => progress[a.id].due - progress[b.id].due);
  const fresh = cards.filter(item => !progress[item.id]);
  const later = cards.filter(item => progress[item.id]?.due > now);
  return [...due, ...fresh, ...later].slice(0, 10);
}

const pointsKey = 'kelime-rotasi.points';
const scoreDay = () => new Date().toLocaleDateString('sv-SE');
function updatePoints(item, amount = 0) {
  const today = scoreDay();
  const saved = read(pointsKey);
  const scores = saved.day === today ? saved.scores || {} : {};
  const previous = item ? scores[item.id] || 0 : 0;
  if (amount > previous) {
    scores[item.id] = amount;
    save(pointsKey, { day: today, scores });
    window.queueStudySync?.();
  }
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  $('points').textContent = '★ ' + total + ' puan';
  if (amount > previous) {
    const badge = document.createElement('div');
    badge.className = 'bonus';
    badge.textContent = '★ +' + (amount - previous) + ' puan';
    badge.setAttribute('role', 'status');
    document.body.append(badge);
    setTimeout(() => badge.remove(), 1100);
  }
}
$('points').onclick = () => {
  updatePoints();
  $('rules').hidden = !$('rules').hidden;
  $('points').setAttribute('aria-expanded', String(!$('rules').hidden));
};
window.addEventListener('focus', () => updatePoints());
updatePoints();

function playEffect(known, flip = false) {
  if (!$('effects').checked || !window.AudioContext) return;
  audioContext ??= new AudioContext();
  audioContext.resume().catch(() => {});
  const ctx = audioContext;
  const notes = flip ? [440, 554] : known ? [523, 659, 784] : [330];
  notes.forEach((frequency, i) => {
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + i * (flip ? .045 : .085);
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(.001, start);
    gain.gain.exponentialRampToValueAtTime(flip ? .04 : .095, start + .008);
    gain.gain.exponentialRampToValueAtTime(.001, start + .12);
    tone.connect(gain).connect(ctx.destination);
    tone.start(start);
    tone.stop(start + .13);
  });
}

let ignoreCardClickUntil = 0;

function safe(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function announce(message) {
  $('announcement').textContent = message;
}

function applyPreferences() {
  const dark = ['dark','midnight','amoled'].includes(state.theme);
  document.documentElement.dataset.palette = state.theme;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
  $('theme-label').textContent = 'Tema seç';
  $('direction-label').textContent = state.reversed ? 'TR → EN' : 'EN → TR';
  $('direction').setAttribute('aria-label', `Soru yönü · ${state.reversed ? 'Türkçeden İngilizceye' : 'İngilizceden Türkçeye'}`);
  $('accent').value = state.accent;
}

function savePreferences() {
  const { theme, reversed, accent } = state;
  save(settingsKey, { theme, reversed, accent, slow, effects: $('effects').checked });
}

function renderFilters() {
  const units = [['all', 'Tümü'], ...allUnits.map((unit) => [unit, `Ünite ${unit}`])];
  $('units').innerHTML = units.map(([unit, label]) => {
    const allSelected = state.units.size === allUnits.length;
    const selected = unit === 'all' ? allSelected : !allSelected && state.units.has(unit);
    return `<button type="button" data-unit="${unit}" aria-pressed="${selected}">${label}</button>`;
  }).join('');

  const lessons = allUnits.filter((unit) => state.units.has(unit));
  if (!lessons.includes(Number(state.lesson[0]))) state.lesson = '';
  $('lesson').innerHTML = '<option value="">Tüm dersler</option>' + lessons.map((unit) =>
    `<optgroup label="Ünite ${unit} · ${unitNames[unit - 1]}">${['A', 'B', 'C', 'D'].map((letter) =>
      `<option value="${unit}${letter}">${unit}${letter}</option>`).join('')}</optgroup>`).join('');
  $('lesson').value = state.lesson;
}

function renderFilterSummary() {
  if (listScope) { $('filter-summary').textContent = 'Listem'; return; }
  const parts = [];
  if (state.lesson) parts.push(`Ders ${state.lesson}`);
  else if (state.units.size === allUnits.length) parts.push('Tümü');
  else if (state.units.size <= 3) parts.push(`Ünite ${[...state.units].sort((a, b) => a - b).join(', ')}`);
  else parts.push(`${state.units.size} ünite`);
  if (state.tier) parts.push(`Seviye ${state.tier}`);
  if (state.reviewOnly) parts.push('Tekrar');
  $('filter-summary').textContent = parts.join(' · ');
}

function lessonsFor(item) {
  return item.lessons || [item.lesson];
}

function activeLesson(item) {
  return state.lesson || lessonsFor(item).find((lesson) => state.units.has(Number(lesson[0]))) || item.lesson;
}

let listScope = null;
function scopedItems() {
  if (listScope) return listScope;
  return sorted(data.filter((item) => (!state.tier || item.tier === state.tier) && lessonsFor(item).some((lesson) =>
    state.units.has(Number(lesson[0])) && (!state.lesson || lesson === state.lesson))));
}

function availableItems() {
  return state.reviewOnly ? state.scope.filter((item) => progress[item.id]?.status === 'review') : state.scope;
}

function renderStats() {
  drawChart();
  let known = 0;
  let review = 0;
  for (const item of state.scope) {
    if (progress[item.id]?.status === 'known') known += 1;
    if (progress[item.id]?.status === 'review') review += 1;
  }
  $('known-count').textContent = known;
  $('review-count').textContent = review;
  $('new-count').textContent = state.scope.length - known - review;
}

function mark(item, known) {
  window.trackStudy?.(item, known);
  progress[item.id] = {...reviewRecord(progress[item.id], known), updated: Date.now()};
  window.queueStudySync?.(item.id);
  save(progressKey, progress);
  renderStats();
  announce(`${item.word} · ${known ? 'Biliyorum' : 'Tekrar et'}`);
}

function resetSession() {
  window.stopPractice?.();
  clearInterval(matchTimer);
  clearTimeout(matchFeedback);
  state.scope = scopedItems();
  state.pool = availableItems();
  stopVoice();
  $('round-bar').hidden = state.mode !== 'flash';
  $('daily').setAttribute('aria-pressed', String(daily));
  $('full').setAttribute('aria-pressed', String(!daily));
  beginRound(roundDeck());
  const writing = flashOrder(state.pool, progress, state.randomize).flatMap((item) => {
    const question = cloze(item);
    return question ? [{ item, ...question }] : [];
  });
  state.writing = { deck: writing, index: 0, hint: 0 };
  state.match = null;
  state.matchSeen.clear();
  state.quiz = null;
  state.quizSeen.clear();
  touch = null;
  renderFilterSummary();
  renderStats();
  renderActivity();
}

function empty(title, detail) {
  return `<section class="panel empty"><h2>${safe(title)}</h2><p>${safe(detail)}</p></section>`;
}

function renderActivity() {
  const renderers = { flash: renderFlash, writing: renderWriting, match: renderMatch, quiz: renderQuiz };
  if (!state.pool.length) {
    activity.innerHTML = state.reviewOnly
      ? empty('Tekrar listesi boş', 'Bu kapsamda Tekrar et olarak işaretlenmiş kelime yok.')
      : empty('Bu kapsamda kelime yok', 'Başka bir ünite, ders veya seviye seç.');
    return;
  }
  if (renderers[state.mode]) renderers[state.mode]();
  else window.startPractice(state.mode, state.pool);
}

function meter(position, total) {
  return `<div class="meter"><progress value="${position}" max="${total}" aria-label="Oturum ilerlemesi"></progress><span>${position} / ${total}</span></div>`;
}

function tag(item) {
  const lesson = activeLesson(item);
  return `<span class="tag">Ünite ${lesson[0]} · ${lesson}</span> <span class="tag tier">${safe(tierNames[item.tier - 1])}</span>`;
}

function renderFlash() {
  const { deck, index, flipped } = state.flash;
  const item = deck[index];
  if (!item) {
    const answered = state.flash.ratings.size;
    const mistakes = deck.filter(card => state.flash.ratings.get(card.id) === false);
    activity.innerHTML = empty('Tur tamamlandı', `${answered - mistakes.length} bilinen · ${mistakes.length} tekrar · ${deck.length - answered} geçilen`);
    const retry = mistakes.length ? '<button class="primary" data-action="retry-cards">Zorlandıklarımı tekrar çöz</button>' : '';
    activity.querySelector('.panel').insertAdjacentHTML('beforeend', retry + '<button class="quiet" data-action="reset">Yeni tur</button>');
    return;
  }
  const english = state.reversed === flipped;
  const word = english ? item.word : item.tr;
  const status = progress[item.id]?.status;
  const speech = `<div class="sounds"><button class="quiet sound" data-action="speak">♫ Dinle</button>
      ${flipped ? '<button class="quiet sound" data-action="sentence">Cümleyi dinle</button>' : ''}
      <button class="quiet sound" data-action="speed" aria-pressed="${slow}">${slow ? 'Yavaş' : 'Normal'}</button></div>`;
  const details = flipped ? `<div class="card-details"><p class="chunk" lang="en">${safe(item.phrase)}</p><p>${safe(item.phraseTr)}</p><p class="example" lang="en">${safe(item.example)}</p></div>` : '';
  activity.innerHTML = `<section class="panel flash" aria-label="Kelime kartları">
    <div class="panel-head">${meter(index + 1, deck.length)}</div>
    <div class="card ${flipped ? 'card-back' : ''}" id="flash-card">
      <div class="card-top"><div>${tag(item)}</div>${speech}</div>
      <div class="card-content">
        <p class="card-kicker">${english ? 'İngilizce' : 'Türkçe'}</p>
        <h2 lang="${english ? 'en' : 'tr'}">${safe(word)}</h2>
        ${contextFor(item, english)}${details}
      </div>
      <div class="card-footer"><span>${status === 'known' ? '✓ Biliyorum' : status === 'review' ? '↺ Tekrar et' : ''}</span><span class="flip-label">${flipped ? '↺ Ön yüze dön' : '↺ Kartı çevir'}</span></div>
      <button class="flip-hit" type="button" data-action="flip" aria-label="${flipped ? 'Kartın ön yüzüne dön' : 'Kartı çevir'}"></button>
    </div>
    <div class="flash-controls">
      <button class="quiet square" type="button" data-action="previous" aria-label="Önceki kart" ${index === 0 ? 'disabled' : ''}>←</button>
      <button class="review-button" type="button" data-action="review"><span aria-hidden="true">↺</span> Tekrar et</button>
      <button class="primary known-button" type="button" data-action="known"><span aria-hidden="true">✓</span> Biliyorum</button>
      <button class="quiet square" type="button" data-action="next" aria-label="Sonraki kart">→</button>
    </div>
    <p class="keys"><span class="keyboard-hints"><kbd>Boşluk</kbd> Çevir <kbd>←</kbd><kbd>→</kbd> Gez <kbd>1</kbd> Tekrar et <kbd>2</kbd> Biliyorum</span><span class="swipe-hints">Sola kaydır · Tekrar et <span aria-hidden="true"> / </span> Sağa kaydır · Biliyorum</span></p>
  </section>`;
}

function flipCard(keepFocus = false) {
  if (!state.flash.deck[state.flash.index]) return;
  stopVoice();
  state.flash.flipped = !state.flash.flipped;
  renderFlash();
  $('flash-card').classList.add('turning');
  playEffect(false, true);
  if (keepFocus) activity.querySelector('.flip-hit')?.focus();
}

function moveFlash(amount) {
  stopVoice();
  const flash = state.flash;
  flash.index = Math.max(0, Math.min(flash.deck.length, flash.index + amount));
  flash.flipped = false;
  window.rememberRound?.();
  renderFlash();
}

function rateFlash(known) {
  const flash = state.flash;
  const item = flash.deck[flash.index];
  if (!item) return;
  stopVoice();
  undo = { index: flash.index, flipped: flash.flipped, previous: progress[item.id], rating: flash.ratings.get(item.id) };
  $('undo').disabled = false;
  flash.ratings.set(item.id, known);
  window.recordMetric?.('flash', known, 1);
  mark(item, known);
  const card = $('flash-card');
  if (card && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const rect = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.inert = true;
    Object.assign(ghost.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px',
      width: rect.width + 'px', height: rect.height + 'px', zIndex: 10, pointerEvents: 'none', transform: 'none' });
    ghost.dataset.vote = known ? '✓' : '↺';
    document.body.append(ghost);
    const direction = known ? 1 : -1;
    const animation = ghost.animate([{opacity: 1}, {transform: `translateX(${direction * 65}%) rotate(${direction * 9}deg)`, opacity: 0}], {duration: 230, easing: 'ease-out'});
    animation.onfinish = () => ghost.remove();
  }
  moveFlash(1);
  playEffect(known);
}

let currentVoice;
function stopVoice() {
  if (currentVoice) {
    currentVoice.pause();
    currentVoice = null;
  }
  window.speechSynthesis?.cancel();
  activity.querySelectorAll('.speaking').forEach(button => button.classList.remove('speaking'));
}

function speak(event) {
  const item = state.flash.deck[state.flash.index];
  if (!item) return;
  stopVoice();
  const button = event.target.closest('button');
  const field = button.dataset.action === 'sentence' ? 'example' : 'word';
  const country = state.accent.slice(-2);
  const audio = new Audio(`./audio/${country}/${field}/${item.id}.mp3`);
  currentVoice = audio;
  audio.playbackRate = slow ? 0.76 : 1;
  button.classList.add('speaking');
  const finish = () => {
    if (currentVoice !== audio) return;
    button.classList.remove('speaking');
    currentVoice = null;
  };
  audio.onended = finish;
  const fallback = () => {
    if (currentVoice !== audio || !button.isConnected) return;
    audio.onerror = null;
    if (!window.speechSynthesis) {
      finish();
      button.textContent = 'Ses yüklenemedi';
      return;
    }
    const utterance = new SpeechSynthesisUtterance(item[field]);
    utterance.lang = state.accent;
    utterance.rate = slow ? .68 : 1;
    utterance.onend = finish;
    utterance.onerror = finish;
    speechSynthesis.speak(utterance);
  };
  audio.onerror = fallback;
  audio.play().catch(() => audio.onerror?.());
}

function renderWriting(focus = false) {
  const { deck, index } = state.writing;
  const question = deck[index];
  if (!question) {
    activity.innerHTML = empty(deck.length ? 'Tur tamamlandı' : 'Bu kapsamda yazma sorusu yok',
      deck.length ? 'Yeni bir tur açarak yeniden çalışabilirsin.' : 'Başka bir kapsam seç.');
    if (deck.length) activity.querySelector('.panel').insertAdjacentHTML('beforeend', '<button class="primary" data-action="reset">Yeni tur</button>');
    return;
  }
  const sentence = safe(question.sentence).replace('______', '<span class="gap" aria-label="boşluk">______</span>');
  activity.innerHTML = `<section class="panel exercise">
    <div class="panel-head">${meter(index + 1, deck.length)}<span class="session-label">Yazma</span></div>
    <div class="prompt"><div>${tag(question.item)}</div><h2 lang="en">${sentence}</h2><p><strong>Türkçe ipucu</strong> ${safe(question.item.tr)}</p></div>
    <form id="writing-form">
      <label class="sr-only" for="writing-answer">İngilizce cevabın</label>
      <input id="writing-answer" class="answer-field" placeholder="İngilizce cevabın" type="text" lang="en" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="120" required>
      <div class="writing-feedback" id="writing-feedback" role="status" hidden></div>
      <div class="exercise-actions">
        <button type="button" class="quiet" data-action="hint">Harf ipucu</button>
        <button type="button" class="quiet" data-action="reveal">Cevabı göster</button>
        <button type="submit" class="primary" id="check-answer">Kontrol et</button>
        <button type="button" class="primary" data-action="writing-next" hidden>Sonraki →</button>
      </div>
      <p class="hint" id="writing-hint" role="status"></p>
    </form>
  </section>`;
  if (focus) $('writing-answer').focus();
}

function writingHint() {
  const writing = state.writing;
  const { answer } = writing.deck[writing.index];
  const letters = [...answer].filter((character) => /[A-Za-z]/.test(character));
  writing.hint = Math.min(writing.hint + 1, letters.length - 1);
  let shown = 0;
  $('writing-hint').textContent = [...answer].map((character) =>
    !/[A-Za-z]/.test(character) || shown++ < writing.hint ? character : '•').join('');
  if (writing.hint >= letters.length - 1) activity.querySelector('[data-action="hint"]').disabled = true;
  $('writing-answer').focus();
}

function finishWriting(reveal = false) {
  const { item, answer } = state.writing.deck[state.writing.index];
  const field = $('writing-answer');
  if (field.readOnly || (!reveal && !field.reportValidity())) return;
  const result = reveal ? 'revealed' : spelling(field.value, answer);
  const known = result === 'correct' || result === 'typo';
  window.recordMetric?.('writing', known);
  mark(item, known);
  playEffect(known);
  if (result === 'correct' && !state.writing.hint) updatePoints(item, 2);
  const feedback = $('writing-feedback');
  const labels = { correct: 'Doğru!', typo: 'Küçük yazım hatası, kabul edildi.', incorrect: 'Doğru cevap', revealed: 'Cevap' };
  feedback.innerHTML = `<strong>${labels[result]}</strong> <span lang="en">${safe(answer)}</span>`;
  feedback.classList.add(known ? 'success' : 'error');
  feedback.hidden = false;
  field.readOnly = true;
  activity.querySelector('[data-action="hint"]').hidden = true;
  activity.querySelector('[data-action="reveal"]').hidden = true;
  $('check-answer').hidden = true;
  const next = activity.querySelector('[data-action="writing-next"]');
  next.hidden = false;
  next.focus();
}

function boardTime(ms) {
  return `${(ms / 1000).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} sn`;
}

function preferUnseen(items, seen) {
  const fresh = items.filter((item) => !seen.has(item.id));
  if (!fresh.length) seen.clear();
  return fresh.length ? [...fresh, ...items.filter((item) => seen.has(item.id))] : items;
}

function startMatch() {
  const ordered = state.randomize ? shuffle(state.pool) : state.pool;
  const restarting = state.match && state.match.finished === null;
  const pairs = restarting ? state.match.pairs : uniquePairs(preferUnseen(ordered, state.matchSeen), 6);
  for (const item of pairs) state.matchSeen.add(item.id);
  state.match = {
    pairs, english: shuffle(pairs), turkish: shuffle(pairs), selected: {}, matched: new Set(),
    started: performance.now(), finished: null, errors: 0, locked: false,
  };
  renderMatch();
  clearInterval(matchTimer);
  matchTimer = setInterval(updateClock, 100);
}

function updateClock() {
  const clock = $('match-clock');
  const game = state.match;
  if (clock && game) clock.textContent = boardTime((game.finished ?? performance.now()) - game.started);
}

function renderMatch() {
  const game = state.match;
  const size = game?.pairs.length ?? uniquePairs(state.pool, 6).length;
  const personalBest = bestTimes[size];
  const record = `<span>En iyi süre <strong>${Number.isFinite(personalBest) ? boardTime(personalBest) : '—'}</strong></span>`;
  if (!game || game.finished !== null) {
    const result = game ? `<p><strong>${boardTime(game.finished - game.started)}</strong> · ${game.errors} yanlış eşleşme</p>` :
      `<p>${size > 1 ? `${size} İngilizce kartı Türkçe karşılıklarıyla eşleştir.` : 'En az iki farklı kelime için çalışma kapsamını genişlet.'}</p>`;
    activity.innerHTML = `<section class="panel empty match-intro"><h2>${game ? 'Tüm çiftler eşleşti!' : 'Zamana karşı eşleştir'}</h2>${result}<p class="record">${record}</p>
      <button type="button" class="primary" data-action="match-start" ${size < 2 ? 'disabled' : ''}>${game ? 'Yeniden oyna' : 'Başla'}</button></section>`;
    return;
  }
  const matchButton = (item, side) => {
    const isMatched = game.matched.has(item.id);
    const selected = game.selected[side]?.id === item.id;
    return `<button type="button" class="match-card ${isMatched ? 'matched' : ''}" data-pair="${safe(item.id)}" data-side="${side}"
      aria-pressed="${selected}" ${isMatched ? 'disabled' : ''} lang="${side === 'english' ? 'en' : 'tr'}">${safe(side === 'english' ? item.word : item.tr)}</button>`;
  };
  activity.innerHTML = `<section class="panel exercise">
    <div class="panel-head match-head"><div><strong id="match-clock">0,0 sn</strong><span>${game.matched.size} / ${size} çift</span></div>${record}</div>
    <div class="match-board">
      <div><h2>İngilizce</h2>${game.english.map((item) => matchButton(item, 'english')).join('')}</div>
      <div><h2>Türkçe</h2>${game.turkish.map((item) => matchButton(item, 'turkish')).join('')}</div>
    </div>
    <div class="exercise-actions"><button type="button" class="quiet" data-action="match-start">Yeniden başlat</button></div>
  </section>`;
  updateClock();
}

function selectMatch(button) {
  const game = state.match;
  if (game.locked) return;
  const { side, pair } = button.dataset;
  const old = game.selected[side];
  game.selected[side] = old?.id === pair ? undefined : game.pairs.find((item) => item.id === pair);
  activity.querySelectorAll(`[data-side="${side}"]`).forEach((control) => {
    control.setAttribute('aria-pressed', String(control.dataset.pair === game.selected[side]?.id));
  });
  const { english, turkish } = game.selected;
  if (!english || !turkish) return;
  if (english.id === turkish.id) {
    window.recordMetric?.('match', true);
    playEffect(true);
    window.trackStudy?.(english, true);
    game.matched.add(english.id);
    game.selected = {};
    announce(`${english.word} · doğru eşleşme`);
    if (game.matched.size === game.pairs.length) {
      game.finished = performance.now();
      const duration = Math.round(game.finished - game.started);
      const previousBest = bestTimes[game.pairs.length];
      if (!Number.isFinite(previousBest) || duration < previousBest) {
        bestTimes[game.pairs.length] = duration;
        save(bestKey, bestTimes);
      }
      clearInterval(matchTimer);
    }
    renderMatch();
    activity.querySelector('.match-card:not(:disabled), [data-action="match-start"]')?.focus();
    return;
  }
  playEffect(false);
  game.errors += 1;
  window.recordMetric?.('match', false);
  game.locked = true;
  mark(english, false);
  announce('Yanlış eşleşme');
  activity.querySelectorAll('.match-card[aria-pressed="true"]').forEach((control) => control.classList.add('wrong'));
  matchFeedback = setTimeout(() => {
    game.selected = {};
    game.locked = false;
    activity.querySelectorAll('.match-card.wrong').forEach((control) => {
      control.classList.remove('wrong');
      control.setAttribute('aria-pressed', 'false');
    });
  }, 420);
}

function startQuiz(items) {
  const ordered = flashOrder(state.pool, progress, state.randomize);
  const candidates = items || uniquePairs(preferUnseen(ordered, state.quizSeen), state.quizSize);
  for (const item of candidates) state.quizSeen.add(item.id);
  const answerKey = state.reversed ? 'word' : 'tr';
  const questions = candidates.map((item) => quizQuestion(item, state.pool, data, answerKey)).filter(Boolean);
  state.quiz = { questions, results: [], selected: '', answerKey, retry: Boolean(items) };
  renderQuiz();
  activity.querySelector('h2')?.focus();
}

function renderQuiz() {
  const quiz = state.quiz;
  if (!quiz) {
    const available = uniquePairs(state.pool, 20).length;
    const short = available < state.quizSize ? `<p>Bu kapsamda ${available} farklı soru var.</p>` : '';
    activity.innerHTML = `<section class="panel empty quiz-intro"><h2>Mini quiz</h2><p>Her soru için doğru karşılığı seç.</p>
      <div class="quiz-size" role="group" aria-label="Soru sayısı">${[10, 20].map((count) =>
        `<button type="button" class="quiet" data-size="${count}" aria-pressed="${count === state.quizSize}">${count} soru</button>`).join('')}</div>
      ${short}<button type="button" class="primary" data-action="quiz-start">Teste başla</button></section>`;
    return;
  }
  if (!quiz.questions.length) {
    activity.innerHTML = empty('Test oluşturulamadı', 'Dört farklı cevap seçeneği için kelime havuzunu genişlet.');
    return;
  }
  const index = quiz.results.length - Number(Boolean(quiz.selected));
  const question = quiz.questions[index];
  if (!question) {
    const wrong = quiz.results.filter((result) => !result.correct);
    const mistakes = wrong.length ? `<details class="quiz-mistakes"><summary>Yanlış cevaplar (${wrong.length})</summary><ul>${wrong.map(({ item }) =>
      `<li><strong lang="en">${safe(item.word)}</strong> ${safe(item.tr)}</li>`).join('')}</ul></details>` : '';
    activity.innerHTML = `<section class="panel empty quiz-results"><h2 tabindex="-1">Test tamamlandı</h2><p><strong class="score">${quiz.results.length - wrong.length} / ${quiz.results.length}</strong> doğru</p>
      ${mistakes}<div class="result-actions">${wrong.length ? '<button class="primary" type="button" data-action="quiz-retry">Sadece yanlışlarımı tekrar çöz</button>' : ''}
      <button class="quiet" type="button" data-action="quiz-new">Yeni test</button></div></section>`;
    return;
  }
  const english = quiz.answerKey === 'tr';
  const promptKey = english ? 'word' : 'tr';
  const options = question.options.map((option, i) => {
    const correct = quiz.selected && option.id === question.item.id;
    const incorrect = option.id === quiz.selected && option.id !== question.item.id;
    return `<button type="button" class="quiz-option ${correct ? 'correct' : ''} ${incorrect ? 'wrong' : ''}" data-choice="${safe(option.id)}" ${quiz.selected ? 'disabled' : ''}>
      <span class="option-letter" aria-hidden="true">${'ABCD'[i]}</span><span lang="${english ? 'tr' : 'en'}">${safe(option[quiz.answerKey])}</span>${correct ? '<span aria-hidden="true">✓</span>' : incorrect ? '<span aria-hidden="true">×</span>' : ''}</button>`;
  }).join('');
  activity.innerHTML = `<section class="panel exercise">
    <div class="panel-head">${meter(index + 1, quiz.questions.length)}<span class="session-label">${quiz.retry ? 'Yanlışları çöz' : 'Mini quiz'}</span></div>
    <div class="prompt quiz-prompt"><div>${tag(question.item)}</div><h2 lang="${english ? 'en' : 'tr'}" tabindex="-1">${safe(question.item[promptKey])}</h2>${contextFor(question.item, english)}</div>
    <div class="quiz-options">${options}</div>
    ${quiz.selected ? `<div class="exercise-actions quiz-next"><p role="status">${quiz.results.at(-1).correct ? 'Doğru!' : `Doğru cevap · ${safe(question.item[quiz.answerKey])}`}</p>
      <button type="button" class="primary" data-action="quiz-next">${index + 1 === quiz.questions.length ? 'Sonucu göster' : 'Sonraki soru →'}</button></div>` : ''}
  </section>`;
}

function chooseQuiz(id) {
  const quiz = state.quiz;
  if (quiz.selected) return;
  const question = quiz.questions[quiz.results.length];
  const correct = question.item.id === id;
  quiz.selected = id;
  quiz.results.push({ item: question.item, correct });
  window.recordMetric?.('quiz', correct);
  mark(question.item, correct);
  playEffect(correct);
  if (correct) updatePoints(question.item, 1);
  renderQuiz();
  activity.querySelector('[data-action="quiz-next"]').focus();
}

const actions = {
  flip: (event) => { if (performance.now() >= ignoreCardClickUntil) flipCard(event.detail === 0); },
  previous: () => moveFlash(-1),
  next: () => moveFlash(1),
  known: () => rateFlash(true),
  review: () => rateFlash(false),
  speak,
  sentence: speak,
  speed: () => {
    stopVoice();
    slow = !slow;
    savePreferences();
    renderFlash();
  },
  'retry-cards': () => {
    beginRound(state.flash.deck.filter(item => state.flash.ratings.get(item.id) === false));
    renderFlash();
  },
  reset: resetSession,
  hint: writingHint,
  reveal: () => finishWriting(true),
  'writing-next': () => {
    state.writing.index += 1;
    state.writing.hint = 0;
    renderWriting(true);
  },
  'match-start': () => {
    clearTimeout(matchFeedback);
    startMatch();
    activity.querySelector('.match-card')?.focus();
  },
  'quiz-start': () => startQuiz(),
  'quiz-next': () => {
    state.quiz.selected = '';
    renderQuiz();
    activity.querySelector('h2')?.focus();
  },
  'quiz-retry': () => startQuiz(state.quiz.results.filter((result) => !result.correct).map((result) => result.item)),
  'quiz-new': () => { state.quiz = null; state.pool = availableItems(); renderActivity(); },
};

activity.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.dataset.action) actions[button.dataset.action](event);
  else if (button.dataset.pair) selectMatch(button);
  else if (button.dataset.choice) chooseQuiz(button.dataset.choice);
  else if (button.dataset.size) {
    state.quizSize = Number(button.dataset.size);
    renderQuiz();
    activity.querySelector(`[data-size="${state.quizSize}"]`)?.focus();
  }
});

activity.addEventListener('submit', (event) => {
  if (event.target.id !== 'writing-form') return;
  event.preventDefault();
  finishWriting();
});

activity.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch' || !event.isPrimary || !event.target.closest('.card') || event.target.closest('.sound')) return;
  event.target.setPointerCapture(event.pointerId);
  touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

activity.addEventListener('pointermove', event => {
  if (touch?.id !== event.pointerId) return;
  const card = $('flash-card');
  const distance = event.clientX - touch.x;
  if (!card || Math.abs(distance) < 6) return;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    card.style.transform = `translateX(${distance * .55}px) rotate(${distance * .035}deg)`;
  }
  card.dataset.vote = distance > 0 ? '✓' : '↺';
});

function endDrag() {
  touch = null;
  const card = $('flash-card');
  if (card) {
    card.style.transform = '';
    delete card.dataset.vote;
  }
}

activity.addEventListener('pointerup', (event) => {
  if (touch?.id !== event.pointerId) return;
  const dx = event.clientX - touch.x;
  const dy = event.clientY - touch.y;
  endDrag();
  if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
  ignoreCardClickUntil = performance.now() + 500;
  rateFlash(dx > 0);
});

activity.addEventListener('pointercancel', endDrag);

document.addEventListener('keydown', (event) => {
  if ($('study').hidden || $('themes').open || state.mode !== 'flash' || !state.pool.length || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.closest('input, select, textarea, [contenteditable]')) return;
  if (!state.flash.deck[state.flash.index] && event.key !== 'ArrowLeft') return;
  const shortcuts = { ' ': flipCard, ArrowLeft: () => moveFlash(-1), ArrowRight: () => moveFlash(1), '1': () => rateFlash(false), '2': () => rateFlash(true) };
  const action = shortcuts[event.key];
  if (!action || (event.key === ' ' && event.target.closest('button, a'))) return;
  event.preventDefault();
  action();
});

document.querySelector('.modes').addEventListener('click', (event) => {
  const button = event.target.closest('[data-mode]');
  if (!button || state.mode === button.dataset.mode) return;
  state.mode = button.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((mode) => mode.setAttribute('aria-pressed', String(mode === button)));
  resetSession();
});

$('units').addEventListener('click', (event) => {
  const button = event.target.closest('[data-unit]');
  if (!button) return;
  listScope = null;
  const unit = Number(button.dataset.unit);
  if (button.dataset.unit === 'all') state.units = new Set(allUnits);
  else if (state.units.size === allUnits.length) state.units = new Set([unit]);
  else if (state.units.has(unit) && state.units.size > 1) state.units.delete(unit);
  else state.units.add(unit);
  renderFilters();
  $('units').querySelector(`[data-unit="${button.dataset.unit}"]`).focus();
  resetSession();
});

$('filter-toggle').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const open = button.getAttribute('aria-expanded') === 'true';
  button.setAttribute('aria-expanded', String(!open));
});

for (const [id, property, getter] of [
  ['lesson', 'lesson', (control) => control.value],
  ['tier', 'tier', (control) => Number(control.value)],
  ['review-only', 'reviewOnly', (control) => control.checked],
  ['shuffle', 'randomize', (control) => control.checked],
]) {
  $(id).addEventListener('change', (event) => {
    if (id === 'lesson' || id === 'tier') listScope = null;
    state[property] = getter(event.target);
    resetSession();
  });
}

$('accent').addEventListener('change', (event) => { state.accent = event.target.value; savePreferences(); });
$('direction').addEventListener('click', () => {
  state.reversed = !state.reversed;
  applyPreferences();
  savePreferences();
  if (state.mode === 'flash' || state.mode === 'quiz') resetSession();
});
$('theme').addEventListener('click', () => {
  $('themes').showModal();
});

$('effects').addEventListener('change', savePreferences);
for (const id of ['daily', 'full']) {
  $(id).onclick = () => {
    daily = id === 'daily';
    resetSession();
  };
}
$('undo').onclick = () => {
  if (!undo) return;
  stopVoice();
  const flash = state.flash;
  const item = flash.deck[undo.index];
  if (undo.previous) progress[item.id] = undo.previous;
  else delete progress[item.id];
  window.queueStudySync?.(item.id);
  if (undo.rating === undefined) flash.ratings.delete(item.id);
  else flash.ratings.set(item.id, undo.rating);
  flash.index = undo.index;
  flash.flipped = undo.flipped;
  undo = null;
  $('undo').disabled = true;
  save(progressKey, progress);
  renderStats();
  renderFlash();
  window.rememberRound?.();
  window.undoStudy?.();
  announce('Son işaretleme geri alındı.');
};
$('chart').onclick = event => {
  const button = event.target.closest('[data-chart]');
  if (!button) return;
  listScope = null;
  state.units = new Set([Number(button.dataset.chart)]);
  state.lesson = '';
  state.tier = 0;
  state.reviewOnly = false;
  $('tier').value = '';
  $('review-only').checked = false;
  daily = true;
  renderFilters();
  document.querySelector('[data-mode="flash"]').click();
  resetSession();
  $('round-bar').scrollIntoView({block: 'start'});
};

applyPreferences();
renderFilters();
resetSession();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Study modes still work online when a browser blocks service workers.
  });
}
