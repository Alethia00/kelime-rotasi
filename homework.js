'use strict';

(() => {
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );

  function seededRandom(seed) {
    let state = 2166136261;
    for (const char of String(seed ?? '')) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
    return () => {
      state += 0x6d2b79f5;
      let n = state;
      n = Math.imul(n ^ (n >>> 15), n | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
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

  window.startHomework = function startHomework(container, task, onFinish, onCancel) {
    const host = typeof container === 'string' ? document.querySelector(container) : container;
    if (!host) return;
    const random = seededRandom(task?.id);
    const unitItems = (globalThis.VOCAB || []).filter(
      (item) => String(item.unit) === String(task?.unit) && item.id && item.word && item.tr,
    );
    const count = Math.max(1, Number(task?.count) || 5);
    const questions = shuffle(unitItems, random)
      .slice(0, count)
      .map((item) => {
        const distractors = [
          ...new Map(
            unitItems
              .filter((other) => other.id !== item.id && other.tr !== item.tr)
              .map((other) => [other.tr, other]),
          ).values(),
        ];
        const choices = shuffle([item, ...shuffle(distractors, random).slice(0, 3)], random);
        return { item, choices };
      });
    let index = 0;
    let correct = 0;
    let misses = {};
    let locked = false;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      host.onclick = null;
      onFinish?.({ correct, total: questions.length, misses: { ...misses } });
    };
    const cancel = () => {
      if (finished) return;
      finished = true;
      host.onclick = null;
      onCancel?.();
    };
    const render = () => {
      if (!questions.length) {
        host.innerHTML = `<section class="homework-card"><h2>${esc(task?.title || 'Ödev')}</h2><p>Bu ünitede soru bulunamadı.</p><button type="button" data-homework-cancel>Geri dön</button></section>`;
        return;
      }
      if (index >= questions.length) {
        host.innerHTML = `<section class="homework-card homework-result"><p class="homework-progress">Ödev tamamlandı</p><h2>${correct} / ${questions.length} doğru</h2><p>Sonuçların kaydedilmeye hazır.</p><button type="button" data-homework-finish>Bitir</button></section>`;
        return;
      }
      const { item, choices } = questions[index];
      host.innerHTML = `<section class="homework-card">
        <header class="homework-head"><div><p class="homework-eyebrow">Kelime Rotası · Ödev</p><h2>${esc(task?.title || 'Kelime alıştırması')}</h2></div><button class="homework-cancel" type="button" data-homework-cancel>Çık</button></header>
        <p class="homework-progress">Soru ${index + 1} / ${questions.length}</p>
        <p class="homework-prompt">“${esc(item.word)}” ne demek?</p>
        <div class="homework-choices">${choices.map((choice, choiceIndex) => `<button type="button" class="homework-choice" data-homework-choice="${choiceIndex}">${esc(choice.tr)}</button>`).join('')}</div>
        <p class="homework-feedback" aria-live="polite"></p>
        <button class="homework-next" type="button" data-homework-next hidden>${index + 1 === questions.length ? 'Sonucu gör' : 'Sonraki soru'}</button>
      </section>`;
      locked = false;
    };

    host.onclick = (event) => {
      const button = event.target.closest('button');
      if (!button || !host.contains(button)) return;
      if (button.hasAttribute('data-homework-cancel')) return cancel();
      if (button.hasAttribute('data-homework-finish')) return finish();
      if (button.hasAttribute('data-homework-next')) {
        index++;
        return render();
      }
      if (button.hasAttribute('data-homework-choice') && !locked) {
        locked = true;
        const q = questions[index];
        const chosen = q.choices[Number(button.dataset.homeworkChoice)];
        const isCorrect = chosen?.id === q.item.id;
        window.recordMetric?.('homework', isCorrect);
        if (isCorrect) correct++;
        else misses[q.item.id] = (misses[q.item.id] || 0) + 1;
        host.querySelectorAll('[data-homework-choice]').forEach((choiceButton) => {
          choiceButton.disabled = true;
          const choice = q.choices[Number(choiceButton.dataset.homeworkChoice)];
          if (choice?.id === q.item.id) choiceButton.classList.add('is-correct');
          else if (choiceButton === button) choiceButton.classList.add('is-wrong');
        });
        host.querySelector('.homework-feedback').textContent = isCorrect
          ? 'Doğru!'
          : `Doğru cevap: ${q.item.tr}`;
        const next = host.querySelector('[data-homework-next]');
        if (next) next.hidden = false;
      }
    };
    render();
  };
})();
