// Offline smoke test for community.js. Uses an in-memory Firebase shim only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = new Map();
const clone = (value) => (value == null ? value : structuredClone(value));
const resolveServerValues = (value) => {
  if (Array.isArray(value)) return value.map(resolveServerValues);
  if (value && typeof value === 'object') {
    if (value['.sv'] === 'timestamp') return 1797081600000;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, resolveServerValues(child)]));
  }
  return value;
};
const database = {};
const listeners = new Set();
const communitySource = fs.readFileSync(path.join(__dirname, '..', 'community.js'), 'utf8');
const ownerHashMatch = communitySource.match(
  /(?:ownerHash|OWNER_HASH|ownerUidHash|OWNER_UID_SHA256)\s*[:=]\s*['"]([a-f0-9]{64})['"]/i,
);
const ownerHash =
  ownerHashMatch?.[1] || require('node:crypto').createHash('sha256').update('student-1').digest('hex');
const otherHash = '0'.repeat(64);
const at = (path) =>
  path
    .split('/')
    .filter(Boolean)
    .reduce((node, part) => node?.[part], database);
const put = (path, value) => {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) throw new Error('Use update() for root writes');
  let node = database;
  for (const part of parts.slice(0, -1)) node = node[part] ||= {};
  if (value === null) delete node[parts.at(-1)];
  else node[parts.at(-1)] = resolveServerValues(clone(value));
};
function notify() {
  for (const watcher of listeners) watcher.next();
}

let signedIn = null;
let authListener;
let currentLogin = { uid: 'student-1' };
let randomCall = 0;
const RotaFirebase = {
  initializeApp: (config) => ({ config }),
  getAuth: (app) => ({ app }),
  getDatabase: (app) => ({ app }),
  ref: (_db, value = '') => ({ path: value }),
  query: (ref, ...constraints) => ({ ...ref, constraints }),
  orderByChild: (key) => ({ orderByChild: key }),
  limitToLast: (count) => ({ limitToLast: count }),
  GoogleAuthProvider: class {},
  ServerValue: { TIMESTAMP: { '.sv': 'timestamp' } },
  onAuthStateChanged: (_auth, callback) => {
    authListener = callback;
    const initialUser = signedIn;
    queueMicrotask(() => callback(initialUser));
    return () => {
      authListener = null;
    };
  },
  signInWithPopup: async () => {
    signedIn = { ...currentLogin };
    authListener?.(signedIn);
    return { user: signedIn };
  },
  signOut: async () => {
    signedIn = null;
    authListener?.(null);
  },
  onValue: (ref, callback, onError) => {
    const watcher = {
      next() {
        try {
          callback({ val: () => clone(at(ref.path)) });
        } catch (error) {
          onError?.(error);
        }
      },
    };
    listeners.add(watcher);
    watcher.next();
    return () => listeners.delete(watcher);
  },
  runTransaction: async (ref, updater) => {
    const result = updater(clone(at(ref.path)));
    put(ref.path, result);
    notify();
    return { committed: true, snapshot: { val: () => clone(at(ref.path)) } };
  },
  get: async (ref) => ({ exists: () => at(ref.path) !== undefined, val: () => clone(at(ref.path)) }),
  set: async (ref, value) => {
    put(ref.path, value);
    notify();
  },
  update: async (ref, patch) => {
    for (const [key, value] of Object.entries(patch)) put([ref.path, key].filter(Boolean).join('/'), value);
    notify();
  },
};

class StubContainer {
  constructor() {
    this.isConnected = true;
    this.innerHTML = '';
    this.children = [];
    this.contains = () => false;
  }
  replaceChildren(...children) {
    this.children = children;
  }
}
const elements = new Map();
const localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const document = {
  activeElement: { matches: () => false },
  createElement: () => new StubContainer(),
  addEventListener() {},
};
const window = {
  RotaFirebase,
  addEventListener() {},
  renderSocial(container, model, action) {
    window.lastModel = clone(model);
    window.lastAction = action;
    container.lastModel = window.lastModel;
  },
  startDuel(_arena, seed, onFinish) {
    window.duelSeed = seed;
    queueMicrotask(() => onFinish({ score: 8, seconds: 43 }));
  },
  startHomework(_container, task, onFinish, _onCancel) {
    window.homeworkTask = clone(task);
    onFinish({ correct: 4, total: 5, misses: { foo: 1 } });
  },
  refreshHome() {},
};
const context = vm.createContext({
  window,
  document,
  localStorage,
  navigator: { onLine: true },
  crypto: {
    getRandomValues(array) {
      for (let i = 0; i < array.length; i++) array[i] = (randomCall * 7 + i * 11) % 32;
      randomCall++;
      return array;
    },
    subtle: {
      async digest(_algorithm, bytes) {
        const uid = Buffer.from(bytes).toString('utf8');
        const hash = uid === 'student-1' ? ownerHash : otherHash;
        const result = Buffer.from(hash, 'hex');
        return result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
      },
    },
  },
  TextEncoder,
  confirm: () => true,
  setTimeout,
  clearTimeout,
  console,
});
vm.runInContext(
  `
  let accountId = '';
  const progressKey = 'the-cool.progress.v1', pointsKey = 'kelime-rotasi.points', settingsKey = 'the-cool.settings.v1';
  const progress = { 'guest-card': { status: 'known', updated: 101, due: 9999999999999 } };
  const scopedKey = key => accountId && key !== settingsKey ? 'kr.' + accountId + '.' + key : key;
  const read = (key, fallback = {}) => { try { const value = JSON.parse(localStorage.getItem(scopedKey(key))); return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback; } catch { return fallback; } };
  const save = (key, value) => localStorage.setItem(scopedKey(key), JSON.stringify(value));
  const $ = id => elements.get(id) || (elements.set(id, { hidden: true }), elements.get(id));
  const scoreDay = () => '2026-12-12';
  const updatePoints = () => {};
  const renderStats = () => {};
  const resetSession = () => {};
  let listScope = null;
`,
  context,
);
context.elements = elements;
context.window.VOCAB = Array.from({ length: 20 }, (_, i) => ({ word: `word ${i}`, tr: `çeviri ${i}` }));
const container = new StubContainer();
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'community.js'), 'utf8'), context);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate, label) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await delay(5);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
const action = async (type, payload) => {
  const fn = context.window.lastAction;
  assert.equal(typeof fn, 'function', 'community renderer exposed action callback');
  await fn(type, payload);
};

(async () => {
  // Begin with guest progress and points. Only cards are imported on login.
  store.set('the-cool.progress.v1', JSON.stringify({ 'guest-card': { status: 'known', updated: 101 } }));
  store.set('kelime-rotasi.points', JSON.stringify({ day: '2026-12-12', scores: { 'guest-card': 2 } }));
  context.window.openCommunity(container);
  await delay(1); // Let Firebase's initial signed-out callback settle before the simulated login.
  await action('login', { nick: 'MaviMarti', league: true, importGuest: true });
  await until(
    () =>
      database.users?.['student-1']?.week === '2026-12-07' &&
      context.window.lastModel?.loggedIn &&
      !context.window.lastModel.busy,
    'first login and initial sync',
  );
  assert.equal(context.window.lastModel.canCreate, true, 'owner receives class creation capability');
  let privacy, savePrivacy, panels = 0;
  context.window.showPrivacy = (_, model, action) => { privacy = model; savePrivacy = action; };
  context.window.watchFounder = () => { panels++; return () => {}; };
  context.window.openFounder(container);
  assert.equal(panels,1);
  context.window.closeCommunity();
  context.window.openCommunity(container);
  context.window.openPrivacy({isConnected:true});
  await until(() => privacy && !privacy.busy, 'owner privacy');
  assert.equal(privacy.profile.uid,'student-1');
  await savePrivacy('preferences',{onlineName:true,league:true});
  assert.equal(database.users['student-1'].onlineName,true);
  await savePrivacy('preferences',{onlineName:false,league:true});
  assert.equal(database.users['student-1'].onlineName,false);
  assert.equal(database.users['student-1'].nick, 'MaviMarti');
  assert.equal(database.users['student-1'].league, true, 'profile league opt-in stored');
  assert.equal(database.users['student-1'].cards['guest-card'].status, 'known', 'guest progress uploaded');
  assert.equal(
    database.users['student-1'].days['2026-12-12']?.['guest-card'],
    undefined,
    'guest points remain local',
  );
  store.set(
    'kr.student-1.kelime-rotasi.points',
    JSON.stringify({ day: '2026-12-12', scores: { 'quiz-card': 2 } }),
  );

  await action('profile', { nick: 'MaviMarti2', league: true });
  assert.equal(context.window.lastModel.notice, 'Profilin kaydedildi.');
  await action('refresh');
  assert.equal(context.window.lastModel.notice, 'İlerlemen eşitlendi.');
  assert.equal(database.users['student-1'].nick, 'MaviMarti2', 'profile nickname update synced');
  assert.equal(database.users['student-1'].days['2026-12-12']['quiz-card'], 2, 'signed-in point totals sync');
  assert.ok(database.league['2026-12-07']?.['student-1'], 'opted-in profile appears in weekly league');

  await action('create', { name: '7-A' });
  const roomId = Object.keys(database.users['student-1'].rooms || {})[0];
  assert.match(roomId, /^[A-Z0-9]{16}$/);
  assert.equal(database.rooms[roomId].meta.name, '7-A');
  assert.ok(database.rooms[roomId].members['student-1'], 'creator is added as a room member');
  await until(() => context.window.lastModel?.rooms?.some((room) => room.id === roomId), 'room subscription');

  const initialInvite = database.rooms[roomId].meta.code;
  assert.match(initialInvite, /^[A-Z0-9]{16}$/, 'room stores a shareable invite code');
  assert.equal(database.invites[initialInvite], roomId, 'invite code resolves to its room');
  await action('rename', { id: roomId, name: '7-B' });
  assert.equal(database.rooms[roomId].meta.name, '7-B', 'owner can rename a room');
  await action('rotate', { id: roomId });
  const inviteCode = database.rooms[roomId].meta.code;
  assert.ok(inviteCode && inviteCode !== initialInvite, 'owner can rotate room invite code');
  assert.equal(database.invites[initialInvite], undefined, 'rotating removes the old invite lookup');
  assert.equal(database.invites[inviteCode], roomId, 'rotated invite resolves to its room');
  await action('announce', { id: roomId, text: 'Bring your notebooks.' });
  assert.equal(
    database.rooms[roomId].announcement.text,
    'Bring your notebooks.',
    'owner can post an announcement',
  );
  assert.equal(
    typeof database.rooms[roomId].announcement.at,
    'number',
    'announcement timestamp is resolved by the Firebase mock',
  );
  await action('assign', { id: roomId, title: 'Unit 3', unit: 3, count: 5, due: '2026-12-13' });
  const taskId = database.rooms[roomId].homework?.id;
  assert.ok(taskId, 'owner assignment creates room homework');
  assert.deepEqual(database.rooms[roomId].homework, {
    id: taskId,
    title: 'Unit 3',
    unit: 3,
    count: 5,
    due: '2026-12-13',
  });

  await action('challenge', { id: roomId });
  const roundId = database.rooms[roomId].challenge;
  assert.match(roundId, /^[A-Z0-9]{16}$/);
  await until(
    () => context.window.lastModel?.rooms?.find((room) => room.id === roomId)?.challenge?.id === roundId,
    'challenge subscription',
  );

  await action('logout');
  await until(() => context.window.lastModel?.loggedIn === false, 'first logout');
  currentLogin = { uid: 'student-2' };
  await action('login', { nick: 'Deniz', league: false, importGuest: false });
  await until(
    () =>
      database.users?.['student-2']?.week === '2026-12-07' &&
      context.window.lastModel?.loggedIn &&
      !context.window.lastModel.busy,
    'second login',
  );
  assert.equal(
    context.window.lastModel.canCreate,
    false,
    'regular member does not receive class creation capability',
  );
  const roomCountBeforeBlockedCreate = Object.keys(database.rooms || {}).length;
  await action('create', { name: 'Üye sınıfı' });
  assert.equal(
    Object.keys(database.rooms || {}).length,
    roomCountBeforeBlockedCreate,
    'regular member cannot create a class',
  );
  assert.match(context.window.lastModel.error, /sınıf|oluştur|yetki/i, 'blocked create has a visible error');
  await action('profile', { nick: 'x', league: false });
  assert.match(context.window.lastModel.error, /2–24/, 'invalid profile name is reported');
  assert.equal(database.users['student-2'].nick, 'Deniz', 'invalid profile leaves saved nickname unchanged');
  await action('profile', { nick: 'Deniz Yıldız', league: false });
  assert.equal(database.users['student-2'].nick, 'Deniz Yıldız', 'valid profile update succeeds');
  context.window.openFounder(container);
  assert.equal(panels,1,'student cannot open founder panel');
  await action('join', { code: inviteCode });
  assert.equal(database.users['student-2'].rooms[roomId], true, 'joining student stores room membership');
  assert.ok(database.rooms[roomId].members['student-2'], 'joining student syncs into room roster');
  await until(
    () => context.window.lastModel?.rooms?.some((room) => room.id === roomId),
    'joined room subscription',
  );

  const beforeDeniedManagement = clone(database.rooms[roomId]);
  for (const [type, payload] of [
    ['rename', { id: roomId, name: 'Tampered' }],
    ['rotate', { id: roomId }],
    ['assign', { id: roomId, title: 'Unauthorized', unit: 9, count: 5, due: '2026-12-13' }],
    ['announce', { id: roomId, text: 'Unauthorized notice' }],
    ['kick', { id: roomId, uid: 'student-1' }],
    ['deleteRoom', { id: roomId }],
  ]) {
    await action(type, payload);
    assert.deepEqual(database.rooms[roomId], beforeDeniedManagement, `regular member cannot ${type}`);
  }
  assert.equal(
    database.blocked?.[roomId]?.['student-1'],
    undefined,
    'regular member cannot block a room member',
  );
  assert.deepEqual(
    database.rooms[roomId],
    beforeDeniedManagement,
    'room remains unchanged after denied management',
  );
  await action('homework', { id: roomId, taskId });
  await until(() => database.users['student-2'].completed?.[roomId]?.[taskId], 'member homework completion');
  assert.equal(
    database.reports?.[roomId]?.['student-2']?.[taskId],
    undefined,
    'homework report is not stored while this member has sharing disabled',
  );
  assert.equal(
    database.users['student-2'].completed[roomId][taskId],
    true,
    'homework completion is saved on the student profile',
  );
  assert.equal(context.window.homeworkTask.id, taskId, 'assigned task ID is passed to the homework runner');
  assert.equal(context.window.homeworkTask.count, 5, 'assigned homework count reaches the homework runner');

  await action('play', { id: roomId });
  await until(() => !!database.rooms[roomId].results?.[roundId]?.['student-2'], 'challenge result write');
  assert.equal(context.window.duelSeed, roundId, 'shared challenge ID seeds the quiz');
  assert.deepEqual(database.rooms[roomId].results[roundId]['student-2'], {
    nick: 'Deniz Yıldız',
    score: 8,
    seconds: 43,
  });
  await until(
    () => context.window.lastModel?.rooms?.find((room) => room.id === roomId)?.challenge?.played,
    'result reflected in room model',
  );
  assert.equal(
    context.window.lastModel.rooms.find((room) => room.id === roomId).owner,
    false,
    'member room model marks the viewer as non-owner',
  );

  // A queued local card change is included by the next explicit profile sync.
  vm.runInContext(
    "progress['joined-card']={status:'review',updated:909,due:8888888888888}; window.queueStudySync('joined-card')",
    context,
  );
  await action('profile', { nick: 'Deniz', league: false });
  assert.equal(
    database.users['student-2'].cards['joined-card'].status,
    'review',
    'queued card progress syncs',
  );
  assert.equal(database.users['student-2'].league, false, 'league opt-out is stored');
  await action('logout');
  await until(() => context.window.lastModel?.loggedIn === false, 'second logout');
  currentLogin = { uid: 'student-3' };
  await action('login', { nick: 'Ada', league: false, importGuest: false });
  await until(
    () =>
      database.users?.['student-3']?.week === '2026-12-07' &&
      context.window.lastModel?.loggedIn &&
      !context.window.lastModel.busy,
    'third login',
  );
  await action('join', { code: inviteCode });
  await until(
    () => context.window.lastModel?.rooms?.some((room) => room.id === roomId),
    'third student room subscription',
  );
  await action('share', { id: roomId, enabled: true });
  assert.equal(
    database.users['student-3'].sharing[roomId],
    true,
    'member can opt in to sharing homework results',
  );
  await action('homework', { id: roomId, taskId });
  await until(
    () => database.users['student-3'].completed?.[roomId]?.[taskId],
    'shared member homework completion',
  );
  await until(() => database.reports?.[roomId]?.['student-3']?.[taskId], 'shared member homework report');
  assert.deepEqual(
    database.reports[roomId]['student-3'][taskId],
    {
      correct: 4,
      total: 5,
      misses: { foo: 1 },
      at: 1797081600000,
    },
    'homework report is stored when the student opts in to sharing',
  );
  await action('logout');
  await until(() => context.window.lastModel?.loggedIn === false, 'third logout');
  currentLogin = { uid: 'student-1' };
  await action('login', { nick: 'MaviMarti2', league: true, importGuest: false });
  await until(
    () =>
      database.users?.['student-1']?.week === '2026-12-07' &&
      context.window.lastModel?.loggedIn &&
      !context.window.lastModel.busy,
    'owner login for kick',
  );
  const summary = context.window.lastModel.rooms.find((r) => r.id === roomId).report;
  assert.equal(summary.participants, 1);
  assert.equal(summary.correct, 4);
  assert.equal(summary.attempts, 5);
  assert.equal(summary.misses[0].count, 1);
  await action('kick', { id: roomId, uid: 'student-2' });
  assert.equal(
    database.blocked?.[roomId]?.['student-2'],
    true,
    'owner kick adds member to the room block list',
  );
  assert.equal(database.users['student-2'].rooms?.[roomId], undefined, 'kick removes member room link');
  assert.equal(database.rooms[roomId].members?.['student-2'], undefined, 'kick removes member from roster');
  await action('deleteRoom', { id: roomId });
  assert.equal(database.rooms[roomId], undefined);
  assert.equal(database.invites[inviteCode], undefined);
  assert.equal(database.reports[roomId], undefined);
  assert.equal(database.users['student-3'].rooms?.[roomId], undefined);
  assert.equal(database.users['student-1'].cards['guest-card'].status, 'known');
  await action('logout');
  await until(() => context.window.lastModel?.loggedIn === false, 'owner logout');
  assert.equal(context.window.lastModel.sync, 'idle');
  console.log(
    'community.js mock smoke test passed: login/import, profile opt-in, class management, invites, homework sharing, challenge/results, progress sync, and logout.',
  );
  context.window.closeCommunity();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
