'use strict';

(() => {
  const active = new WeakMap();
  const QUESTION_COUNT = 10;
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[char],
    );
  const norm = (value) =>
    String(value ?? '')
      .normalize('NFKC')
      .trim()
      .toLocaleLowerCase('tr');

  function seededRandom(seed) {
    let value = 2166136261;
    for (const char of String(seed)) {
      value ^= char.charCodeAt(0);
      value = Math.imul(value, 16777619);
    }
    return () => {
      value += 0x6d2b79f5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(items, random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function makeDeck(seed) {
    const unique = new Map();
    for (const item of Array.isArray(window.VOCAB) ? window.VOCAB : []) {
      if (!item || !String(item.word ?? '').trim() || !String(item.tr ?? '').trim()) continue;
      const key = norm(item.word);
      if (!unique.has(key)) unique.set(key, item);
    }
    const entries = [...unique.values()];
    if (entries.length < QUESTION_COUNT || entries.length < 4) return [];

    const random = seededRandom(seed);
    const questions = shuffle(entries, random).slice(0, QUESTION_COUNT);
    return questions.map((answer) => {
      const answerTranslation = norm(answer.tr);
      const answerWord = norm(answer.word);
      const distractors = shuffle(
        entries.filter((item) => norm(item.word) !== answerWord && norm(item.tr) !== answerTranslation),
        random,
      ).slice(0, 3);
      const choices = shuffle([answer, ...distractors], random);
      return { answer, choices };
    });
  }

  function startDuel(container, seed, onFinish, onCancel) {
    if (!(container instanceof Element)) throw new TypeError('startDuel requires a container element.');
    active.get(container)?.dispose();

    const deck = makeDeck(seed);
    const state = { index: 0, score: 0, locked: false, ended: false, startedAt: 0, observer: null };
    let connectedOnce = container.isConnected;

    const dispose = () => {
      state.ended = true;
      state.observer?.disconnect();
      container.removeEventListener('click', handleClick);
      if (active.get(container)?.dispose === dispose) active.delete(container);
    };
    state.dispose = dispose;

    function finish(cancelled) {
      if (state.ended) return;
      const seconds = Math.max(0, Math.floor((performance.now() - state.startedAt) / 1000));
      state.ended = true;
      state.observer?.disconnect();
      container.removeEventListener('click', handleClick);
      if (cancelled) {
        onCancel?.();
      } else {
        window.recordMetric?.('duel', null, 0, 1);
        container.innerHTML = `<section class="panel duel duel-result" aria-live="polite">
          <div class="duel-kicker">Sınıf düellosu tamamlandı</div>
          <h2>${state.score} / ${QUESTION_COUNT} doğru</h2>
          <p>${seconds} saniyede bitirdin.</p>
          <p class="duel-result-note">Aynı kodu kullanan sınıf arkadaşların aynı soruları ve seçenekleri görür.</p>
        </section>`;
        onFinish?.({ score: state.score, seconds });
      }
      if (active.get(container)?.dispose === dispose) active.delete(container);
    }

    function render() {
      if (state.ended) return;
      if (!deck.length) {
        container.innerHTML = `<section class="panel duel duel-result" role="alert"><h2>Quiz açılamadı</h2><p>10 soruluk bir düello için yeterli kelime bulunamadı.</p><button class="quiet" type="button" data-duel-action="cancel">Kapat</button></section>`;
        return;
      }
      const current = deck[state.index];
      container.innerHTML = `<section class="panel duel" aria-labelledby="duel-question">
        <header class="duel-head">
          <div><span class="duel-kicker">Sınıf düellosu</span><strong>${state.index + 1} / ${QUESTION_COUNT}</strong></div>
          <button class="quiet duel-exit" type="button" data-duel-action="cancel">Çık</button>
        </header>
        <progress class="duel-progress" value="${state.index + 1}" max="${QUESTION_COUNT}" aria-label="Soru ilerlemesi"></progress>
        <div class="duel-prompt"><span>İngilizce karşılığını seç</span><h2 id="duel-question">${esc(current.answer.tr)}</h2></div>
        <div class="duel-choices" role="group" aria-label="Cevap seçenekleri">
          ${current.choices.map((choice) => `<button class="duel-choice" type="button" data-duel-choice="${esc(norm(choice.word))}">${esc(choice.word)}</button>`).join('')}
        </div>
        <div class="duel-feedback" aria-live="polite"></div>
      </section>`;
    }

    function handleClick(event) {
      const button = event.target.closest('button');
      if (!button || !container.contains(button)) return;
      if (button.dataset.duelAction === 'cancel') {
        finish(true);
        return;
      }
      if (button.dataset.duelAction === 'next') {
        state.index += 1;
        state.locked = false;
        if (state.index >= QUESTION_COUNT) finish(false);
        else render();
        return;
      }
      if (!button.hasAttribute('data-duel-choice') || state.locked || state.ended) return;
      state.locked = true;
      const current = deck[state.index];
      const correct = button.dataset.duelChoice === norm(current.answer.word);
      window.recordMetric?.('duel', correct);
      if (correct) state.score += 1;
      container.querySelectorAll('.duel-choice').forEach((choice) => {
        choice.disabled = true;
        if (choice.dataset.duelChoice === norm(current.answer.word)) choice.classList.add('is-correct');
        else if (choice === button && !correct) choice.classList.add('is-wrong');
      });
      const feedback = container.querySelector('.duel-feedback');
      feedback.className = `duel-feedback ${correct ? 'is-correct' : 'is-wrong'}`;
      feedback.innerHTML = `<span>${correct ? 'Doğru!' : `Yanlış. Doğru cevap: <strong>${esc(current.answer.word)}</strong>`}</span>
        <button class="primary" type="button" data-duel-action="next">${state.index === QUESTION_COUNT - 1 ? 'Sonucu gör' : 'Devam et'}</button>`;
    }

    container.addEventListener('click', handleClick);
    active.set(container, { dispose });
    state.startedAt = performance.now();
    state.observer = new MutationObserver(() => {
      if (container.isConnected) connectedOnce = true;
      else if (connectedOnce) dispose();
    });
    state.observer.observe(document.documentElement, { childList: true, subtree: true });
    render();
    return dispose;
  }

  window.startDuel = startDuel;
})();
