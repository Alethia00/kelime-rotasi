'use strict';

(() => {
  const STORAGE_KEY = 'kelime-rotasi.stats.v1';
  const PROGRESS_KEY = 'the-cool.progress.v1';
  const DAY_MS = 86_400_000;
  const todayKey = (date = new Date()) => date.toLocaleDateString('sv-SE');

  function read(key, fallback = {}) {
    try {
      const value = JSON.parse(localStorage.getItem(scopedKey(key)));
      return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
    } catch { return fallback; }
  }
  function save(value) {
    try { localStorage.setItem(scopedKey(STORAGE_KEY), JSON.stringify(value)); } catch { /* session remains usable */ }
  }
  function statsData() {
    const saved = read(STORAGE_KEY, {});
    saved.days ||= {};
    saved.mistakes ||= {};
    return saved;
  }
  function escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  }
  function getTodayCount(saved = statsData()) {
    return Object.keys(saved.days[todayKey()]?.items || {}).length;
  }
  window.todayCount = getTodayCount;

  let lastUndo = null;
  function studyIsVisible() {
    const study = document.querySelector('#study');
    return Boolean(study && !study.hidden && document.visibilityState !== 'hidden' && study.getClientRects().length);
  }
  function resetTimerAnchor() {
    const saved = statsData();
    saved.lastEvent = 0;
    save(saved);
  }
  document.addEventListener('visibilitychange', () => {
    if (!studyIsVisible()) resetTimerAnchor();
  });
  new MutationObserver(resetTimerAnchor).observe(document.getElementById('study'), { attributeFilter: ['hidden'] });

  window.trackStudy = function trackStudy(item, known) {
    if (!item || item.id == null) return;
    const saved = statsData();
    const today = todayKey();
    const day = saved.days[today] ||= { items: {}, seconds: 0 };
    day.items ||= {};
    day.seconds ||= 0;
    const id = String(item.id);
    const hadItem = Object.hasOwn(day.items, id);
    const priorItem = hadItem ? { ...day.items[id] } : null;
    const hadMistakeCount = Object.hasOwn(saved.mistakes, id);
    const priorMistakeCount = saved.mistakes[id];
    const priorSeconds = day.seconds;
    const priorLastEvent = saved.lastEvent;
    const priorLastDay = saved.lastDay;
    const record = day.items[id] ||= { known: false, mistakes: 0 };
    record.known = Boolean(known);
    if (!known) {
      record.mistakes = (record.mistakes || 0) + 1;
      saved.mistakes[id] = (saved.mistakes[id] || 0) + 1;
    }
    const now = Date.now();
    if (studyIsVisible() && saved.lastEvent && saved.lastDay === today) {
      const gap = Math.floor((now - saved.lastEvent) / 1000);
      if (gap >= 5 && gap <= 180) day.seconds += gap;
    }
    saved.lastEvent = studyIsVisible() ? now : 0;
    saved.lastDay = today;
    save(saved);
    lastUndo = { today, id, hadItem, priorItem, hadMistakeCount, priorMistakeCount, priorSeconds, priorLastEvent, priorLastDay };
  };

  window.undoStudy = function undoStudy() {
    if (!lastUndo) return;
    const saved = statsData();
    const undo = lastUndo;
    const day = saved.days[undo.today];
    if (day) {
      if (undo.hadItem) day.items[undo.id] = undo.priorItem;
      else delete day.items[undo.id];
      day.seconds = undo.priorSeconds;
    }
    if (undo.hadMistakeCount) saved.mistakes[undo.id] = undo.priorMistakeCount;
    else delete saved.mistakes[undo.id];
    saved.lastEvent = undo.priorLastEvent;
    saved.lastDay = undo.priorLastDay;
    save(saved);
    lastUndo = null;
  };

  function dateOffset(offset) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return todayKey(date);
  }
  function streak(saved) {
    const activeToday = getTodayCount(saved) > 0;
    let cursor = activeToday ? 0 : -1;
    let count = 0;
    while (saved.days[dateOffset(cursor)] && Object.keys(saved.days[dateOffset(cursor)].items || {}).length) {
      count += 1; cursor -= 1;
    }
    return count;
  }
  function duration(seconds) {
    const mins = Math.round((seconds || 0) / 60);
    if (mins < 60) return `${mins} dk`;
    return `${Math.floor(mins / 60)} sa ${mins % 60} dk`;
  }
  function render(container) {
    if (!container) return;
    const saved = statsData();
    const vocab = Array.isArray(window.VOCAB) ? window.VOCAB : [];
    const progress = read(PROGRESS_KEY, {});
    const unitNames = window.Study?.unitNames || [];
    const byId = new Map(vocab.map(item => [String(item.id), item]));
    const studied = Object.values(saved.days).reduce((sum, day) => sum + Object.keys(day.items || {}).length, 0);
    const knownCount = vocab.filter(item => progress[item.id]?.status === 'known').length;
    const currentStreak = streak(saved);
    const activeDays = Object.values(saved.days).filter(day => Object.keys(day.items || {}).length).length;
    const totalSeconds = Object.values(saved.days).reduce((sum, day) => sum + (day.seconds || 0), 0);

    const week = Array.from({ length: 7 }, (_, i) => {
      const offset = i - 6;
      const dayKey = dateOffset(offset);
      const count = Object.keys(saved.days[dayKey]?.items || {}).length;
      return { label: new Date(`${dayKey}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short' }).replace('.', ''), count };
    });
    const max = Math.max(1, ...week.map(day => day.count));
    const graph = week.map(day => `<div class="kr-week-day" aria-label="${escape(day.label)}: ${day.count} kelime"><div class="kr-week-track"><i style="height:${Math.max(day.count ? 10 : 3, Math.round(day.count / max * 100))}%"></i></div><small>${escape(day.label)}</small><b>${day.count}</b></div>`).join('');

    const mistakes = Object.entries(saved.mistakes).map(([id, count]) => ({ item: byId.get(id), count }))
      .filter(row => row.item).sort((a, b) => b.count - a.count).slice(0, 5);
    const mistakeList = mistakes.length ? mistakes.map(row => `<li><span>${escape(row.item.word)}<small>${escape(row.item.tr)}</small></span><b>${row.count} kez</b></li>`).join('') : '<li class="kr-empty">Henüz tekrar verisi yok. Kartlarda “Tekrar et” dediklerin burada görünür.</li>';

    const units = unitNames.map((name, index) => {
      const unit = index + 1;
      const cards = vocab.filter(item => (item.lessons || [item.lesson]).some(lesson => Number(String(lesson)[0]) === unit));
      const mastered = cards.filter(item => progress[item.id]?.status === 'known').length;
      const percent = cards.length ? Math.round(mastered / cards.length * 100) : 0;
      return `<div class="kr-strength"><div><span>Ünite ${unit} · ${escape(name)}</span><b>%${percent}</b></div><div class="kr-progress"><i style="width:${percent}%"></i></div></div>`;
    }).join('');

    const date = saved.examDate || '';
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const exam = date ? new Date(`${date}T12:00:00`) : null;
    const daysLeft = exam ? Math.max(0, Math.ceil((exam - today) / DAY_MS)) : 0;
    const remaining = Math.max(0, vocab.length - knownCount);
    const dailyGoal = daysLeft ? Math.ceil(remaining / daysLeft) : 0;
    const plan = date ? (daysLeft ? `Sınava ${daysLeft} gün kaldı. Günde yaklaşık <strong>${dailyGoal}</strong> kelime çalışarak kalanları tamamlayabilirsin.` : 'Sınav tarihi bugün ya da geçmiş. Tarihi güncelleyerek yeni bir plan oluşturabilirsin.') : 'Sınav tarihini ekle, kalan kelimeler için günlük çalışma hedefini hesaplayalım.';

    const badges = [
      ['🔥', 'İlk adım', studied >= 1, 'İlk kelimeni çalış'],
      ['📚', '10 kelime', studied >= 10, '10 farklı kelime çalış'],
      ['🗓️', '3 günlük seri', currentStreak >= 3, 'Üç gün üst üste çalış'],
      ['🌱', '20 kelime', knownCount >= 20, '20 kelimeyi öğren'],
      ['🏅', '7 gün seri', currentStreak >= 7, 'Bir hafta boyunca seriyi koru'],
      ['✨', '50 kelime', knownCount >= 50, '50 kelimeyi biliyorum olarak işaretle'],
    ];
    const badgesHtml = badges.map(([icon, title, unlocked, hint]) => `<div class="kr-badge${unlocked ? ' is-earned' : ''}" title="${escape(hint)}"><span>${icon}</span><b>${escape(title)}</b><small>${unlocked ? 'Kazanıldı' : escape(hint)}</small></div>`).join('');

    container.innerHTML = `<section class="kr-stats" aria-labelledby="kr-stats-title">
      <header class="kr-stats-head"><div><p class="kr-eyebrow">KİŞİSEL İLERLEME</p><h2 id="kr-stats-title">Çalışma istatistiklerin</h2><p class="kr-subtitle">İlerleyişini gör, sıradaki adımını seç.</p></div><div class="kr-streak"><span aria-hidden="true">🔥</span><div><b>${currentStreak} gün</b><small>güncel seri</small></div></div></header>
      <div class="kr-stat-cards"><article><small>Bugün çalışılan</small><strong>${getTodayCount(saved)}</strong><span>farklı kelime</span></article><article><small>Öğrenilen kelime</small><strong>${knownCount}</strong><span>/ ${vocab.length} kelime</span></article><article><small>Toplam çalışma</small><strong>${duration(totalSeconds)}</strong><span>${activeDays} aktif gün</span></article></div>
      <div class="kr-stats-grid"><article class="kr-card kr-week"><h3>Son 7 gün</h3><p>Her gün kaç farklı kelime çalıştın?</p><div class="kr-week-chart">${graph}</div></article>
      <article class="kr-card"><h3>En çok tekrar edilenler</h3><p>Biraz daha pratik isteyen kelimeler</p><ol class="kr-mistakes">${mistakeList}</ol></article>
      <article class="kr-card kr-units"><h3>Ünitelere göre ilerleme</h3><p>Öğrenilmiş kelimelerin ünite bazında oranı</p>${units}</article>
      <article class="kr-card kr-exam"><h3>Sınav planı</h3><p>${plan}</p><label for="kr-exam-date">Sınav tarihi</label><div class="kr-date-row"><input id="kr-exam-date" type="date" value="${escape(date)}"><button type="button" class="kr-save-date">Kaydet</button></div></article>
      <article class="kr-card kr-achievements"><h3>Kişisel başarılar</h3><p>Çalıştıkça yeni rozetler açılır</p><div class="kr-badges">${badgesHtml}</div></article></div>
    </section>`;
    container.querySelector('.kr-save-date')?.addEventListener('click', () => {
      saved.examDate = container.querySelector('#kr-exam-date').value;
      save(saved); render(container);
    });
  }
  window.showStats = render;
})();
