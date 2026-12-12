'use strict';
(() => {
  // UI hint only. Firebase checks the signed-in UID before accepting a new class.
  const ownerHash = '22a22c2747300329879948c601d12787750549e204d9d248eb67203592ede112';
  async function canCreate(uid) {
    if (!crypto.subtle) return false;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid));
    return (
      Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('') === ownerHash
    );
  }
  const F = window.RotaFirebase;
  const app = F.initializeApp({
    apiKey: 'AIzaSyARt9HfqayxZZwoRQn7gR4i95jjJLelL8s',
    authDomain: 'kelime-rotasi-f2563.firebaseapp.com',
    databaseURL: 'https://kelime-rotasi-f2563-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'kelime-rotasi-f2563',
    appId: '1:567857964635:web:16a70cf407ca492e5d017e',
  });
  const auth = F.getAuth(app),
    db = F.getDatabase(app),
    ref = (p) => F.ref(db, p);
  const fresh = () => ({ loggedIn: false, sync: 'idle', rooms: [], leaders: [], busy: false, error: '' });
  let stopCards,
    m = fresh(),
    view,
    pending,
    timer,
    duel = false,
    version = 0,
    stops = [],
    syncing = Promise.resolve();
  const pendingKey = 'rota.pending.v1',
    codeRE = /^[A-Z0-9]{16}$/;
  const code = () =>
    Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32],
    ).join('');
  function monday(day = scoreDay()) {
    const date = new Date(day + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  const render = () => {
    if (view?.isConnected && !duel) window.renderSocial(view, m, act);
  };
  function error(e) {
    const messages = {
      'auth/popup-closed-by-user': 'Giriş penceresi kapatıldı.',
      'auth/popup-blocked': 'Google için açılır pencereye izin ver.',
      'auth/unauthorized-domain': 'Giriş için yayımlanmış siteyi aç.',
      'auth/network-request-failed': 'İnternet bağlantını kontrol et.',
    };
    m.error =
      e.userMessage || messages[e.code] || 'İşlem tamamlanamadı. Bağlantını kontrol edip yeniden dene.';
    m.notice = '';
    if (!e.userMessage) m.sync = 'error';
    if (e.userMessage && m.sync === 'syncing') m.sync = 'synced';
    m.busy = false;
    render();
  }
  function warn(text) {
    throw Object.assign(new Error(text), { userMessage: text });
  }
  function unsubscribe() {
    stops.splice(0).forEach((stop) => stop());
  }
  function listen(path, fn) {
    const token = version;
    stops.push(
      F.onValue(
        typeof path === 'string' ? ref(path) : path,
        (s) => {
          if (token === version) fn(s.val() || {});
        },
        (e) => {
          if (token === version) error(e);
        },
      ),
    );
  }
  function observe() {
    unsubscribe();
    if (!accountId || !view?.isConnected) return;
    const uid = accountId,
      week = monday();
    if (m.league)
      listen(F.query(ref('league/' + week), F.orderByChild('score'), F.limitToLast(20)), (list) => {
        m.leaders = Object.entries(list)
          .map(([id, x]) => ({ ...x, me: id === uid }))
          .sort((a, b) => b.score - a.score);
        redraw();
      });
    for (const id of m.codes || [])
      listen('rooms/' + id, (r) => {
        if (!r.meta) return;
        const round = r.challenge,
          scores = r.results?.[round] || {};
        const room = {
          id,
          code: id,
          name: r.meta.name,
          owner: r.meta.owner === uid,
          members: Object.values(r.members || {}).map((x) => ({
            ...x,
            score: x.week === week ? x.score : 0,
          })),
          challenge: round
            ? {
                id: round,
                played: !!scores[uid],
                results: Object.values(scores).sort((a, b) => b.score - a.score || a.seconds - b.seconds),
              }
            : null,
        };
        m.rooms = [...m.rooms.filter((x) => x.id !== id), room].sort((a, b) =>
          a.name.localeCompare(b.name, 'tr'),
        );
        redraw();
      });
  }
  function redraw() {
    if (!view?.contains(document.activeElement) || !document.activeElement.matches('input')) render();
  }
  function mergeScores(a, b) {
    const merged = { ...a };
    for (const [id, n] of Object.entries(b || {})) merged[id] = Math.max(merged[id] || 0, n);
    return merged;
  }
  function sync() {
    const uid = accountId,
      token = version;
    if (!uid) return Promise.resolve();
    const work = async () => {
      if (token !== version) return;
      m.sync = 'syncing';
      const day = scoreDay(),
        week = monday(day),
        local = read(pointsKey),
        changes = read(pendingKey);
      const result = await F.runTransaction(
        ref('users/' + uid),
        (old) => {
          const user = old || {},
            cards = user.cards || {},
            days = user.week === week ? user.days || {} : {};
          for (const [id, record] of Object.entries(changes)) {
            if ((record.updated || 0) >= (cards[id]?.updated || 0)) cards[id] = record;
          }
          days[day] = mergeScores(days[day], local.day === day ? local.scores : {});
          return { ...user, cards, week, days };
        },
        { applyLocally: false },
      );
      if (token !== version) return;
      const user = result.snapshot.val() || {},
        queue = read(pendingKey);
      for (const [id, record] of Object.entries(changes))
        if (queue[id]?.updated === record.updated) delete queue[id];
      save(pendingKey, queue);
      for (const key of Object.keys(progress)) delete progress[key];
      for (const [id, value] of Object.entries({ ...user.cards, ...queue }))
        if (!value.deleted) progress[id] = value;
      save(progressKey, progress);
      const latest = read(pointsKey);
      save(pointsKey, {
        day,
        scores: mergeScores(user.days?.[day], latest.day === day ? latest.scores : {}),
      });
      updatePoints();
      renderStats();
      window.refreshHome?.();
      m.nick = user.nick;
      m.league = !!user.league;
      m.codes = Object.keys(user.rooms || {}).filter((id) => codeRE.test(id));
      m.rooms = m.rooms.filter((r) => m.codes.includes(r.id));
      const score = Object.values(user.days || {}).reduce(
        (n, row) => n + Object.values(row).reduce((a, b) => a + b, 0),
        0,
      );
      const updates = {};
      if (m.league) updates['league/' + week + '/' + uid] = { nick: m.nick, score };
      for (const id of m.codes) updates['rooms/' + id + '/members/' + uid] = { nick: m.nick, score, week };
      if (Object.keys(updates).length) await F.update(ref(), updates);
      if (token !== version) return;
      m.sync = 'synced';
      redraw();
    };
    syncing = syncing.catch(() => {}).then(work);
    return syncing;
  }
  window.queueStudySync = (id) => {
    if (!accountId) return;
    if (id) {
      const changes = read(pendingKey);
      changes[id] = { ...(progress[id] || { deleted: true }), updated: Date.now() };
      save(pendingKey, changes);
    }
    clearTimeout(timer);
    timer = setTimeout(() => sync().catch(error), 1300);
  };
  function switchUser(uid) {
    version++;
    stopCards?.();
    stopCards = null;
    unsubscribe();
    clearTimeout(timer);
    duel = false;
    accountId = uid;
    m = fresh();
    for (const key of Object.keys(progress)) delete progress[key];
    Object.assign(progress, read(progressKey));
    updatePoints();
    renderStats();
    if (!$('study').hidden) {
      listScope = null;
      resetSession();
    }
    window.refreshHome?.();
  }
  async function connected(user) {
    const prefs = pending;
    pending = null;
    const guest = prefs?.importGuest ? { ...progress } : {};
    switchUser(user?.uid || '');
    if (!user) {
      render();
      return;
    }
    const uid = user.uid,
      token = version;
    const owner = await canCreate(uid);
    if (token !== version) return;
    m.canCreate = owner;
    m.loggedIn = true;
    m.busy = true;
    m.sync = 'syncing';
    render();
    if (prefs?.importGuest) {
      const changes = read(pendingKey);
      for (const [id, card] of Object.entries(guest))
        if (!changes[id]) changes[id] = { ...card, updated: card.updated || 1 };
      save(pendingKey, changes);
    }
    await F.runTransaction(
      ref('users/' + uid),
      (old) =>
        old?.nick
          ? old
          : { ...old, nick: prefs?.nick || 'Gezgin' + code().slice(0, 4), league: !!prefs?.league },
      { applyLocally: false },
    );
    if (token !== version) return;
    await sync();
    if (token !== version) return;
    // A newly opened second device can update cards while this tab stays visible.
    stopCards = F.onValue(
      ref('users/' + uid + '/cards'),
      (snapshot) => {
        if (token !== version) return;
        const incoming = snapshot.val() || {},
          queue = read(pendingKey);
        let changed = false;
        for (const [id, record] of Object.entries(incoming)) {
          if (queue[id] || !record || record.updated <= (progress[id]?.updated || 0)) continue;
          if (record.deleted) {
            if (!progress[id]) continue;
            delete progress[id];
          } else progress[id] = record;
          changed = true;
        }
        if (changed) {
          save(progressKey, progress);
          renderStats();
          window.refreshHome?.();
        }
      },
      error,
    );
    m.busy = false;
    render();
    observe();
  }
  async function act(type, p = {}) {
    if (m.busy && type !== 'logout') return;
    m.error = '';
    m.notice = '';
    try {
      if (type === 'create' && !m.canCreate) warn('Yalnızca yönetici sınıf kurabilir.');
      if (type === 'leave' && m.rooms.find((r) => r.id === p.id)?.owner)
        warn('Sınıf sahibi sınıftan ayrılamaz.');
      if (
        type === 'leave' &&
        !confirm('Sınıftan ayrılmak istiyor musun? Tekrar katılmak için sınıf koduna ihtiyacın olacak.')
      )
        return;
      if (type === 'login' && !p.nick) p.nick = 'Gezgin' + code().slice(0, 4);
      if (['login', 'profile'].includes(type) && !/^[\p{L}\p{N} _-]{2,24}$/u.test(p.nick))
        warn('Takma ad için 2–24 harf, rakam, boşluk, - veya _ kullan.');
      if (type !== 'logout' && navigator.onLine === false) warn('Bu işlem için internete bağlan.');
      if (type === 'login') {
        pending = p;
        m.busy = true;
        render();
        await F.signInWithPopup(auth, new F.GoogleAuthProvider());
        return;
      }
      if (type === 'logout') {
        if (navigator.onLine && m.sync === 'synced') await sync().catch(() => {});
        await F.signOut(auth);
        return;
      }
      if (!accountId) return;
      const uid = accountId,
        base = 'users/' + uid + '/',
        week = monday();
      if (type === 'play') {
        const room = m.rooms.find((r) => r.id === p.id),
          round = room?.challenge;
        if (!round || round.played) return;
        duel = true;
        const arena = document.createElement('div');
        view.replaceChildren(arena);
        window.startDuel(
          arena,
          round.id,
          async (result) => {
            try {
              await F.set(ref('rooms/' + room.id + '/results/' + round.id + '/' + uid), {
                nick: m.nick,
                ...result,
              });
              duel = false;
              render();
            } catch (e) {
              duel = false;
              error(e);
            }
          },
          () => {
            duel = false;
            render();
          },
        );
        return;
      }
      m.busy = true;
      m.sync = 'syncing';
      render();
      if (type === 'profile') {
        const patch = { [base + 'nick']: p.nick, [base + 'league']: p.league };
        if (!p.league) patch['league/' + week + '/' + uid] = null;
        await F.update(ref(), patch);
      }
      if (type === 'create' || type === 'join') {
        const id = type === 'create' ? code() : p.code.toUpperCase();
        if (!codeRE.test(id)) warn('16 karakterlik sınıf kodunu kontrol et.');
        if (type === 'join' && m.codes?.includes(id)) warn('Zaten bu sınıftasın.');
        const path = 'rooms/' + id + '/meta';
        if (type === 'create') {
          if (!p.name || p.name.length > 32) warn('Sınıf adı 1–32 karakter olmalı.');
          await F.set(ref(path), { name: p.name, owner: uid });
        } else if (!(await F.get(ref(path))).exists()) warn('Bu kodla bir sınıf bulunamadı.');
        await F.set(ref(base + 'rooms/' + id), true);
      }
      if (type === 'leave') {
        unsubscribe();
        await F.update(ref(), {
          [base + 'rooms/' + p.id]: null,
          ['rooms/' + p.id + '/members/' + uid]: null,
        });
      }
      if (type === 'challenge') {
        const room = m.rooms.find((r) => r.id === p.id);
        if (!room?.owner) warn('Düelloyu sınıf sahibi başlatabilir.');
        if (room.challenge && !confirm('Mevcut tur kapanacak. Yeni düello başlasın mı?')) {
          m.busy = false;
          m.sync = 'synced';
          render();
          return;
        }
        await F.set(ref('rooms/' + p.id + '/challenge'), code());
      }
      await sync();
      if (uid !== accountId) return;
      m.notice = {
        profile: 'Profilin kaydedildi.',
        refresh: 'İlerlemen eşitlendi.',
        create: 'Sınıf kuruldu.',
        join: 'Sınıfa katıldın.',
        leave: 'Sınıftan ayrıldın.',
        challenge: 'Düello başladı.',
      }[type];
      m.busy = false;
      render();
      observe();
    } catch (e) {
      pending = null;
      error(e);
    }
  }
  window.openCommunity = (container) => {
    m.notice = '';
    m.error = '';
    view = container;
    duel = false;
    render();
    observe();
    if (accountId && !m.busy && navigator.onLine) sync().then(observe).catch(error);
  };
  window.closeCommunity = () => {
    unsubscribe();
    view = null;
    duel = false;
  };
  F.onAuthStateChanged(
    auth,
    (user) => {
      if ((user?.uid || '') !== accountId) connected(user).catch(error);
    },
    error,
  );
  window.addEventListener('online', () => {
    if (accountId) sync().then(observe).catch(error);
  });
  window.addEventListener('offline', () => {
    m.sync = 'offline';
    redraw();
  });
  document.addEventListener('visibilitychange', () => {
    if (!accountId || m.busy) return;
    clearTimeout(timer);
    sync().catch(error);
  });
})();
