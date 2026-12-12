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
          if (token !== version) return;
          if (
            typeof path === 'string' &&
            path.startsWith('rooms/') &&
            /permission/i.test(e.code || e.message)
          ) {
            const id = path.split('/')[1];
            m.rooms = m.rooms.filter((room) => room.id !== id);
            m.codes = (m.codes || []).filter((code) => code !== id);
            duel = false;
            render();
            return;
          }
          error(e);
        },
      ),
    );
  }
  function weeklyReport(rows, members, week) {
    let participants = 0,
      attempts = 0,
      correct = 0;
    const counts = new Map();
    const start = Date.parse(week + 'T00:00:00+03:00');
    const points = members.reduce((n, x) => n + x.score, 0);
    for (const person of members) {
      if (person.me) continue;
      let participated = false;
      for (const result of Object.values(rows?.[person.uid] || {})) {
        if (!(result.at >= start && result.at < start + 604800000)) continue;
        participated = true;
        attempts += result.total;
        correct += result.correct;
        for (const id of Object.keys(result.misses || {})) counts.set(id, (counts.get(id) || 0) + 1);
      }
      if (participated) participants++;
    }
    const misses = Array.from(counts, ([id, count]) => ({
      word: window.VOCAB?.find((x) => x.id === id)?.word || id,
      count,
    }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
    return { week, participants, attempts, correct, points, misses };
  }
  const management = ['rename', 'rotate', 'kick', 'deleteRoom', 'assign', 'announce', 'share'];
  async function manage(type, p, uid) {
    const id = p.id,
      room = m.rooms.find((x) => x.id === id);
    if (!room || (type !== 'share' && !(room.owner && m.canCreate)))
      warn('Bu işlem için sınıf yöneticisi olmalısın.');
    const base = 'rooms/' + id + '/',
      patch = {};
    if (type === 'rename') {
      const name = String(p.name || '').trim();
      if (!name || name.length > 32) warn('Sınıf adı 1–32 karakter olmalı.');
      patch[base + 'meta/name'] = name;
    }
    if (type === 'rotate') {
      const savedCode = (await F.get(ref(base + 'meta/code'))).val();
      if (savedCode !== room.code) warn('Kod başka bir cihazdan değişti. Önce eşitle.');
      let next;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = code();
        if (candidate !== room.code && !(await F.get(ref('invites/' + candidate))).exists()) {
          next = candidate;
          break;
        }
      }
      if (!next) warn('Yeni kod oluşturulamadı. Tekrar dene.');
      patch['invites/' + room.code] = null;
      patch['invites/' + next] = id;
      patch[base + 'meta/code'] = next;
    }
    if (type === 'announce') {
      const text = String(p.text || '').trim();
      if (!text || text.length > 400) warn('Duyuru 1–400 karakter olmalı.');
      patch[base + 'announcement'] = { text, at: { '.sv': 'timestamp' } };
    }
    if (type === 'assign') {
      const title = String(p.title || '').trim(),
        unit = Number(p.unit),
        count = Number(p.count);
      if (
        !title ||
        title.length > 100 ||
        !Number.isInteger(unit) ||
        unit < 1 ||
        unit > 8 ||
        ![5, 10, 20].includes(count)
      )
        warn('Ödev alanlarını kontrol et.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.due) || p.due < scoreDay())
        warn('Bugünü veya sonraki bir tarihi seç.');
      patch[base + 'homework'] = { id: code(), title, unit, count, due: p.due };
    }
    if (type === 'share') {
      patch['users/' + uid + '/sharing/' + id] = p.enabled ? true : null;
      if (!p.enabled) patch['reports/' + id + '/' + uid] = null;
    }
    if (type === 'kick') {
      if (p.uid === uid || !room.members.some((x) => x.uid === p.uid)) warn('Bu üye çıkarılamaz.');
      patch[base + 'members/' + p.uid] = null;
      patch['blocked/' + id + '/' + p.uid] = true;
      patch['users/' + p.uid + '/rooms/' + id] = null;
      patch['reports/' + id + '/' + p.uid] = null;
      Object.assign(patch,await clearResults(id,p.uid));
    }
    if (type === 'deleteRoom') {
      const current = (await F.get(ref('rooms/' + id))).val();
      if (!current?.meta || current.meta.owner !== uid) warn('Sınıf bulunamadı.');
      for (const memberId of Object.keys(current.members || {}))
        patch['users/' + memberId + '/rooms/' + id] = null;
      patch['rooms/' + id] = null;
      patch['reports/' + id] = null;
      patch['blocked/' + id] = null;
      patch['invites/' + current.meta.code] = null;
    }
    await F.update(ref(), patch);
  }
  function runHomework(id, uid) {
    const room = m.rooms.find((x) => x.id === id),
      task = room?.homework;
    if (!task || task.done) return;
    if (task.due < scoreDay()) warn('Bu ödevin teslim tarihi geçti.');
    const arena = document.createElement('div');
    const token = version;
    duel = true;
    view.replaceChildren(arena);
    window.startHomework(
      arena,
      task,
      async (result) => {
        if (token !== version) return;
        try {
          const current = (await F.get(ref('rooms/' + id + '/homework'))).val();
          if (current?.id !== task.id || task.due < scoreDay()) warn('Ödev değişti veya süresi doldu.');
          const patch = { ['users/' + uid + '/completed/' + id + '/' + task.id]: true };
          if (room.sharing && !room.owner)
            patch['reports/' + id + '/' + uid + '/' + task.id] = { ...result, at: { '.sv': 'timestamp' } };
          await F.update(ref(), patch);
          if (token !== version) return;
          await sync();
          duel = false;
          m.notice = 'Ödev tamamlandı. ' + result.correct + ' / ' + result.total + ' doğru.';
          render();
          observe();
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
  }

  function observe() {
    unsubscribe();
    if (!accountId || !view?.isConnected) return;
    const uid = accountId,
      week = monday();
    listen('users/' + uid + '/rooms', (links) => {
      const removed = m.rooms.filter((room) => !links[room.id]);
      if (!removed.length) return;
      m.rooms = m.rooms.filter((room) => links[room.id]);
      m.codes = (m.codes || []).filter((id) => links[id]);
      if (!m.busy) {
        duel = false;
        m.notice = 'Sınıf listen güncellendi.';
        render();
      }
    });
    if (m.league)
      listen(F.query(ref('league/' + week), F.orderByChild('score'), F.limitToLast(20)), (list) => {
        m.leaders = Object.entries(list)
          .map(([id, x]) => ({ ...x, me: id === uid }))
          .sort((a, b) => b.score - a.score);
        redraw();
      });
    for (const id of m.codes || []) {
      let records = {};
      if (m.canCreate)
        listen('reports/' + id, (rows) => {
          records = rows;
          const room = m.rooms.find((x) => x.id === id);
          if (room) {
            room.report = weeklyReport(rows, room.members, week);
            redraw();
          }
        });
      listen('rooms/' + id, (r) => {
        if (!r.meta || !r.members?.[uid]) {
          m.rooms = m.rooms.filter((x) => x.id !== id);
          redraw();
          return;
        }
        const round = r.challenge,
          scores = r.results?.[round] || {};
        const room = {
          id,
          code: r.meta.code || id,
          announcement: r.announcement || null,
          sharing: !!m.sharing?.[id],
          homework: r.homework
            ? { ...r.homework, total: r.homework.count, done: !!m.completed?.[id]?.[r.homework.id] }
            : null,
          name: r.meta.name,
          owner: r.meta.owner === uid,
          members: Object.entries(r.members || {}).map(([key, x]) => ({
            ...x,
            uid: key,
            me: key === uid,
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
        if (room.owner) room.report = weeklyReport(records, room.members, week);
        m.rooms = [...m.rooms.filter((x) => x.id !== id), room].sort((a, b) =>
          a.name.localeCompare(b.name, 'tr'),
        );
        redraw();
      });
    }
  }
  function redraw() {
    if (!view?.contains(document.activeElement) || !document.activeElement.matches('input,textarea,select'))
      render();
  }
  function mergeScores(a, b) {
    const merged = { ...a };
    for (const [id, n] of Object.entries(b || {})) merged[id] = Math.max(merged[id] || 0, n);
    return merged;
  }
  function sync() {
    const uid = accountId,
      token = version;
    if (!uid || deleting) return Promise.resolve();
    const work = async () => {
      if (token !== version || deleting) return;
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
          const leagueWeeks={...user.leagueWeeks};
          if(user.league && user.week)leagueWeeks[user.week]=true;
          if(user.league)leagueWeeks[week]=true;
          return { ...user, cards, week, days, leagueWeeks };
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
      refreshTracking(user);
      m.league = !!user.league;
      m.sharing = user.sharing || {};
      m.completed = user.completed || {};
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
  let stopMetrics, stopFounder, metricIdentity='', privacyView, founderView, deleting=false;
  function refreshTracking(user) {
    if(deleting || !accountId || !window.connectMetrics)return;
    const key=JSON.stringify([accountId,user.nick,!!user.onlineName]);
    if(key===metricIdentity)return;
    stopMetrics?.();
    metricIdentity=key;
    stopMetrics=window.connectMetrics(F,db,accountId,user.nick,!!user.onlineName);
  }
  function clearTracking(){
    stopMetrics?.();stopMetrics=null;metricIdentity='';
    stopFounder?.();stopFounder=null;
  }
  const fetchValue=async path=>(await F.get(ref(path))).val();
  async function clearResults(id,uid){
    const results=await fetchValue('rooms/'+id+'/results');
    return Object.fromEntries(Object.entries(results||{}).filter(([,rows])=>rows[uid]).map(([round])=>['rooms/'+id+'/results/'+round+'/'+uid,null]));
  }
  async function privateRecords(uid) {
    const base='users/'+uid;
    const [profile,metrics]=await Promise.all([fetchValue(base),fetchValue('metrics/'+uid)]);
    const rooms=[],reports={},duels={};
    await Promise.all(Object.keys(profile?.rooms||{}).map(async id=>{
      const [room,shared]=await Promise.all([fetchValue('rooms/'+id),fetchValue('reports/'+id+'/'+uid)]);
      if(!room?.meta)return;
      rooms.push({id,name:room.meta.name,sharing:!!profile.sharing?.[id],owner:room.meta.owner===uid});
      if(shared)reports[id]=shared;
      for(const [round,results] of Object.entries(room.results||{})){
        if(results[uid]) (duels[id]??={})[round]=results[uid];
      }
    }));
    return {profile:{...profile,uid},rooms,extra:{metrics,reports,duels}};
  }
  async function privacyPage(notice=''){
    const container=privacyView,uid=accountId,token=version;
    if(!container?.isConnected)return;
    const model={loggedIn:!!uid,owner:m.canCreate,profile:{},rooms:[],extra:{},email:auth.currentUser?.email||'',notice};
    function paint(){if(container===privacyView&&token===version)window.showPrivacy(container,model,action)}
    async function action(type,p={}){
      if(model.busy||token!==version||!uid)return;
      model.busy=true;model.error='';model.notice='';paint();
      try{
        if(type==='delete'){
          if(model.rooms.some(r=>r.owner))warn('Önce yönettiğin sınıfları sil.');
          const current=auth.currentUser;
          await F.reauthenticateWithPopup(current,new F.GoogleAuthProvider());
          if(current.uid!==accountId||token!==version)return;
          deleting=true;clearTimeout(timer);clearTracking();unsubscribe();stopCards?.();
          await syncing.catch(()=>{});
          const records=await privateRecords(uid);
          if(records.rooms.some(r=>r.owner))warn('Önce yönettiğin sınıfları sil.');
          const patch={['users/'+uid]:null,['metrics/'+uid]:null,['presence/'+uid]:null};
          const weeks=new Set([monday(),records.profile.week,...Object.keys(records.profile.leagueWeeks||{})]);
          for(const week of weeks)if(week)patch['league/'+week+'/'+uid]=null;
          for(const {id} of records.rooms){
            patch['rooms/'+id+'/members/'+uid]=null;
            patch['reports/'+id+'/'+uid]=null;
            for(const round of Object.keys(records.extra.duels[id]||{}))patch['rooms/'+id+'/results/'+round+'/'+uid]=null;
          }
          if(token!==version)return;
          await F.update(ref(),patch);
          for(const key of Object.keys(localStorage))if(key.startsWith('kr.'+uid+'.'))localStorage.removeItem(key);
          try{await F.deleteUser(current)}
          catch{warn('Çalışma kayıtları silindi. Google giriş kaydını kaldırmak için silme işlemini yeniden dene.')}
          deleting=false;
          await privacyPage('Kelime Rotası hesabın silindi.');
          return;
        }
        if(type==='preferences'){
          const base='users/'+uid+'/',patch={[base+'league']:!!p.league,[base+'onlineName']:!!p.onlineName};
          if(!p.onlineName && model.onlineName)patch['presence/'+uid]=null;
          if(!p.league)patch['league/'+monday()+'/'+uid]=null;
          for(const {id,owner} of model.rooms){
            if(owner||!Object.hasOwn(p.sharing||{},id))continue;
            patch[base+'sharing/'+id]=p.sharing[id]?true:null;
            if(!p.sharing[id])patch['reports/'+id+'/'+uid]=null;
          }
          await F.update(ref(),patch);await sync();
        }
        await privacyPage(type==='preferences'?'Tercihlerin kaydedildi.':'');
      }catch(e){
        deleting=false;model.busy=false;
        model.error=e.userMessage||'İşlem tamamlanamadı. Bağlantını ve Google onayını kontrol et.';
        paint();
      }
    }
    if(uid){
      model.busy=true;paint();
      try{
        Object.assign(model,await privateRecords(uid));
        model.onlineName=!!model.profile.onlineName;model.league=!!model.profile.league;
      }catch{model.loadFailed=true;model.error='Veriler yüklenemedi. Tekrar dene.'}
      model.busy=false;
    }
    paint();
  }
  window.openPrivacy=container=>{privacyView=container;privacyPage()};
  window.openFounder=container=>{
    if(!m.canCreate||!accountId)return;
    founderView=container;
    stopFounder=window.watchFounder(F,db,container);
  };

  function switchUser(uid) {
    deleting=false;
    clearTracking();
    if(founderView?.isConnected)window.goToPage('home');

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
      privacyPage();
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
    privacyPage();
  }
  async function act(type, p = {}) {
    if(deleting)return;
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
        clearTracking();
        await F.signOut(auth);
        return;
      }
      if (!accountId) return;
      const uid = accountId,
        base = 'users/' + uid + '/',
        week = monday();
      if (type === 'homework') {
        runHomework(p.id, uid);
        return;
      }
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
      if (management.includes(type)) await manage(type, p, uid);
      if (type === 'create' || type === 'join') {
        const invite = type === 'create' ? code() : p.code.trim().toUpperCase();
        if (!codeRE.test(invite)) warn('16 karakterlik sınıf kodunu kontrol et.');
        const id = type === 'create' ? code() : (await F.get(ref('invites/' + invite))).val();
        if (!id || !codeRE.test(id)) warn('Kod bulunamadı veya yenilendi.');
        if (m.codes?.includes(id)) warn('Zaten bu sınıftasın.');
        const patch = {
          [base + 'rooms/' + id]: true,
          ['rooms/' + id + '/members/' + uid]: { nick: m.nick, score: 0, week, invite },
        };
        if (type === 'create') {
          if (
            (await F.get(ref('invites/' + invite))).exists() ||
            (await F.get(ref('rooms/' + id + '/meta'))).exists()
          )
            warn('Kod çakışması oldu. Tekrar dene.');
          if (!p.name || p.name.length > 32) warn('Sınıf adı 1–32 karakter olmalı.');
          patch['rooms/' + id + '/meta'] = { name: p.name, owner: uid, code: invite };
          patch['invites/' + invite] = id;
        } else if ((await F.get(ref('blocked/' + id + '/' + uid))).exists()) warn('Bu sınıfa katılamazsın.');
        await F.update(ref(), patch);
      }
      if (type === 'leave') {
        unsubscribe();
        await F.update(ref(), {
          ...await clearResults(p.id,uid),
          [base + 'rooms/' + p.id]: null,
          [base + 'sharing/' + p.id]: null,
          ['reports/' + p.id + '/' + uid]: null,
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
        rename: 'Sınıf adı güncellendi.',
        rotate: 'Yeni kod hazır. Eski kod geçersiz.',
        kick: 'Üye çıkarıldı.',
        deleteRoom: 'Sınıf silindi.',
        announce: 'Duyuru sınıfta yayımlandı.',
        assign: 'Ödev sınıfa verildi.',
        share: p.enabled ? 'Ödev paylaşımı açıldı.' : 'Ödev paylaşımı kapatıldı.',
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
    stopFounder?.();stopFounder=null;founderView=null;privacyView=null;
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
