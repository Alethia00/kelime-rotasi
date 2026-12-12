'use strict';

(() => {
  const modes = ['flash', 'writing', 'quiz', 'match', 'exam', 'listen', 'homework', 'duel'];
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const number = (value) => Number(value || 0).toLocaleString('tr-TR');
  const today = () => new Date().toLocaleDateString('sv-SE');
  const emptyModes = () => Object.fromEntries(modes.map((mode) => [mode, 0]));
  const emptyDay = (date) => ({ date, active: 0, questions: 0, correct: 0, words: 0, duels: 0, modes: emptyModes() });

  // One call per answered question (or per rated flashcard). Counters are sent as
  // atomic increments so multiple tabs can safely contribute at the same time.
  window.recordMetric = (mode, correct = null, words = 0, duels = 0) => {
    if (!modes.includes(mode)) return;
    window.dispatchEvent(new CustomEvent('rota-metric', { detail: {
      mode, modeCount: correct === null ? 0 : 1, questions: correct === null ? 0 : 1,
      correct: correct === true ? 1 : 0, words: Math.max(0, Number(words) || 0), duels: Math.max(0, Number(duels) || 0),
    }}));
  };

  window.connectMetrics = function connectMetrics(F, db, uid, nick, onlineName = false) {
    if (!F || !db || !uid) return () => {};
    let closed = false;
    const root = (path) => F.ref(db, path);
    F.set(root(`metrics/${uid}/registered`), true).catch(() => {});
    const connection = F.push(root(`presence/${uid}`));
    const connectionRef = root(`presence/${uid}/${connection.key}`);
    const presence = { nick: onlineName ? String(nick || '').slice(0, 24) : '' };
    let presenceTask = Promise.resolve();
    const stopConnection = F.onValue(root('.info/connected'), (snapshot) => {
      if (closed || snapshot.val() !== true) return;
      try {
        const disconnect = F.onDisconnect(connectionRef);
        presenceTask = disconnect.remove().then(() => {
          if (!closed) return F.set(connectionRef, presence).catch(() => {});
        }).catch(() => {});
      } catch { /* Presence is best effort; daily metrics can still be recorded. */ }
    });

    const onMetric = (event) => {
      if (closed) return;
      const detail = event.detail || {};
      if (!modes.includes(detail.mode)) return;
      const day = today();
      const base = `metrics/${uid}/days/${day}`;
      const patch = {};
      for (const key of ['questions', 'correct', 'words', 'duels']) {
        const amount = Number(detail[key]) || 0;
        if (amount) patch[`${base}/${key}`] = F.increment(amount);
      }
      if (detail.modeCount !== 0) patch[`${base}/modes/${detail.mode}`] = F.increment(1);
      F.update(root(), patch).catch(() => {});
    };
    window.addEventListener('rota-metric', onMetric);
    return () => {
      if (closed) return;
      closed = true;
      window.removeEventListener('rota-metric', onMetric);
      stopConnection?.();
      presenceTask.finally(() => F.remove(connectionRef).catch(() => {}));
    };
  };

  window.watchFounder = function watchFounder(F, db, container) {
    if (!F || !db || !container) return () => {};
    let metrics = {}, presence = {}, disposed = false;
    let stops = [];
    const update = () => {
      if (disposed) return;
      window.showFounder(container, aggregate(metrics, presence));
    };
    const onMetrics = F.onValue(F.ref(db, 'metrics'), (s) => { metrics = s.val() || {}; update(); }, (e) => {
      if (disposed) return;
      window.showFounder(container, { ...aggregate(metrics, presence), loading: false, error: e?.message || 'İstatistikler yüklenemedi.' });
    });
    const onPresence = F.onValue(F.ref(db, 'presence'), (s) => { presence = s.val() || {}; update(); }, (e) => {
      if (disposed) return;
      window.showFounder(container, { ...aggregate(metrics, presence), loading: false, error: e?.message || 'Çevrimiçi durumu yüklenemedi.' });
    });
    stops = [onMetrics, onPresence];
    window.showFounder(container, { ...aggregate(metrics, presence), loading: true, error: '' });
    return () => { disposed = true; stops.forEach((stop) => stop?.()); stops = []; };
  };

  function aggregate(users, presence) {
    const dates = Array.from({ length: 7 }, (_, i) => {
      const day = new Date();
      day.setDate(day.getDate() - (6 - i));
      return day.toLocaleDateString('sv-SE');
    });
    const daily = Object.fromEntries(dates.map((date) => [date, emptyDay(date)]));
    const totals = { questions: 0, correct: 0, words: 0, duels: 0 };
    let registered = 0, weeklyActive = 0, players = 0;
    for (const user of Object.values(users || {})) {
      if (!user || user.registered !== true) continue;
      registered++;
      let active = false, played = false;
      for (const [date, row] of Object.entries(user.days || {})) {
        const questions = Number(row?.questions) || 0;
        const correct = Number(row?.correct) || 0;
        const words = Number(row?.words) || 0;
        const duels = Number(row?.duels) || 0;
        totals.questions += questions; totals.correct += correct; totals.words += words; totals.duels += duels;
        if (questions > 0 || duels > 0) played = true;
        const result = daily[date];
        if (!result) continue;
        result.questions += questions; result.correct += correct; result.words += words; result.duels += duels;
        for (const mode of modes) result.modes[mode] += Number(row?.modes?.[mode]) || 0;
        if (questions || words || duels || modes.some((mode) => (Number(row?.modes?.[mode]) || 0) > 0)) result.active++;
        active = true;
      }
      if (active) weeklyActive++;
      if (played) players++;
    }
    const connections = new Map();
    for (const [uid, rows] of Object.entries(presence || {})) {
      for (const row of Object.values(rows || {})) {
        const person = connections.get(uid) || { uid, nick: '' };
        if (row?.nick) person.nick = String(row.nick).trim();
        connections.set(uid, person);
      }
    }
    return {
      registered, online: connections.size,
      activeNames: [...new Set([...connections.values()].map((row) => row.nick).filter(Boolean))],
      days: dates.map((date) => daily[date]), weeklyActive, players, totals,
      loading: false, error: '',
    };
  }

})();
