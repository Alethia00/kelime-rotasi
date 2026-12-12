// Offline smoke test for community.js. Uses an in-memory Firebase shim only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = new Map();
const clone = value => value == null ? value : structuredClone(value);
const database = {};
const listeners = new Set();
const communitySource = fs.readFileSync(path.join(__dirname, '..', 'community.js'), 'utf8');
const ownerHashMatch = communitySource.match(/(?:ownerHash|OWNER_HASH|ownerUidHash|OWNER_UID_SHA256)\s*[:=]\s*['"]([a-f0-9]{64})['"]/i);
const ownerHash = ownerHashMatch?.[1] || require('node:crypto').createHash('sha256').update('student-1').digest('hex');
const otherHash = '0'.repeat(64);
const at = path => path.split('/').filter(Boolean).reduce((node, part) => node?.[part], database);
const put = (path, value) => {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) throw new Error('Use update() for root writes');
  let node = database;
  for (const part of parts.slice(0, -1)) node = node[part] ||= {};
  if (value === null) delete node[parts.at(-1)];
  else node[parts.at(-1)] = clone(value);
};
function notify() {
  for (const watcher of listeners) watcher.next();
}

let signedIn = null;
let authListener;
let currentLogin = { uid: 'student-1' };
let randomByte = 0;
const RotaFirebase = {
  initializeApp: config => ({ config }),
  getAuth: app => ({ app }),
  getDatabase: app => ({ app }),
  ref: (_db, value = '') => ({ path: value }),
  query: (ref, ...constraints) => ({ ...ref, constraints }),
  orderByChild: key => ({ orderByChild: key }),
  limitToLast: count => ({ limitToLast: count }),
  GoogleAuthProvider: class {},
  onAuthStateChanged: (_auth, callback) => {
    authListener = callback;
    const initialUser = signedIn;
    queueMicrotask(() => callback(initialUser));
    return () => { authListener = null; };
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
        try { callback({ val: () => clone(at(ref.path)) }); }
        catch (error) { onError?.(error); }
      }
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
  get: async ref => ({ exists: () => at(ref.path) !== undefined, val: () => clone(at(ref.path)) }),
  set: async (ref, value) => { put(ref.path, value); notify(); },
  update: async (ref, patch) => {
    for (const [key, value] of Object.entries(patch)) put([ref.path, key].filter(Boolean).join('/'), value);
    notify();
  }
};

class StubContainer {
  constructor() { this.isConnected = true; this.innerHTML = ''; this.children = []; this.contains = () => false; }
  replaceChildren(...children) { this.children = children; }
}
const elements = new Map();
const localStorage = {
  getItem: key => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key)
};
const document = {
  activeElement: { matches: () => false },
  createElement: () => new StubContainer(),
  addEventListener() {}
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
  refreshHome() {}
};
const context = vm.createContext({
  window, document, localStorage,
  navigator: { onLine: true },
  crypto: {
    getRandomValues(array) { for (let i = 0; i < array.length; i++) array[i] = randomByte++ % 256; return array; },
    subtle: { async digest(_algorithm, bytes) {
      const uid = Buffer.from(bytes).toString('utf8');
      const hash = uid === 'student-1' ? ownerHash : otherHash;
      const result = Buffer.from(hash, 'hex');
      return result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
    } }
  },
  TextEncoder,
  confirm: () => true,
  setTimeout, clearTimeout,
  console
});
vm.runInContext(`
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
`, context);
context.elements = elements;
context.window.VOCAB = Array.from({ length: 20 }, (_, i) => ({ word: `word ${i}`, tr: `çeviri ${i}` }));
const container = new StubContainer();
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'community.js'), 'utf8'), context);

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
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
  await until(() => database.users?.['student-1']?.week === '2026-12-07' && context.window.lastModel?.loggedIn && !context.window.lastModel.busy, 'first login and initial sync');
  assert.equal(context.window.lastModel.canCreate, true, 'owner receives class creation capability');
  assert.equal(database.users['student-1'].nick, 'MaviMarti');
  assert.equal(database.users['student-1'].league, true, 'profile league opt-in stored');
  assert.equal(database.users['student-1'].cards['guest-card'].status, 'known', 'guest progress uploaded');
  assert.equal(database.users['student-1'].days['2026-12-12']?.['guest-card'], undefined, 'guest points remain local');
  store.set('kr.student-1.kelime-rotasi.points', JSON.stringify({ day: '2026-12-12', scores: { 'quiz-card': 2 } }));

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
  await until(() => context.window.lastModel?.rooms?.some(room => room.id === roomId), 'room subscription');

  await action('challenge', { id: roomId });
  const roundId = database.rooms[roomId].challenge;
  assert.match(roundId, /^[A-Z0-9]{16}$/);
  await until(() => context.window.lastModel?.rooms?.find(room => room.id === roomId)?.challenge?.id === roundId, 'challenge subscription');

  await action('logout');
  await until(() => context.window.lastModel?.loggedIn === false, 'first logout');
  currentLogin = { uid: 'student-2' };
  await action('login', { nick: 'Deniz', league: false, importGuest: false });
  await until(() => database.users?.['student-2']?.week === '2026-12-07' && context.window.lastModel?.loggedIn && !context.window.lastModel.busy, 'second login');
  assert.equal(context.window.lastModel.canCreate, false, 'regular member does not receive class creation capability');
  const roomCountBeforeBlockedCreate = Object.keys(database.rooms || {}).length;
  await action('create', { name: 'Üye sınıfı' });
  assert.equal(Object.keys(database.rooms || {}).length, roomCountBeforeBlockedCreate, 'regular member cannot create a class');
  assert.match(context.window.lastModel.error, /sınıf|oluştur|yetki/i, 'blocked create has a visible error');
  await action('profile', { nick: 'x', league: false });
  assert.match(context.window.lastModel.error, /2–24/, 'invalid profile name is reported');
  assert.equal(database.users['student-2'].nick, 'Deniz', 'invalid profile leaves saved nickname unchanged');
  await action('profile', { nick: 'Deniz Yıldız', league: false });
  assert.equal(database.users['student-2'].nick, 'Deniz Yıldız', 'valid profile update succeeds');
  await action('join', { code: roomId });
  assert.equal(database.users['student-2'].rooms[roomId], true, 'joining student stores room membership');
  assert.ok(database.rooms[roomId].members['student-2'], 'joining student syncs into room roster');
  await until(() => context.window.lastModel?.rooms?.some(room => room.id === roomId), 'joined room subscription');

  await action('play', { id: roomId });
  await until(() => !!database.rooms[roomId].results?.[roundId]?.['student-2'], 'challenge result write');
  assert.equal(context.window.duelSeed, roundId, 'shared challenge ID seeds the quiz');
  assert.deepEqual(database.rooms[roomId].results[roundId]['student-2'], { nick: 'Deniz Yıldız', score: 8, seconds: 43 });
  await until(() => context.window.lastModel?.rooms?.find(room => room.id === roomId)?.challenge?.played, 'result reflected in room model');
  assert.equal(context.window.lastModel.rooms.find(room => room.id === roomId).owner, false, 'member room model marks the viewer as non-owner');

  // A queued local card change is included by the next explicit profile sync.
  vm.runInContext("progress['joined-card']={status:'review',updated:909,due:8888888888888}; window.queueStudySync('joined-card')", context);
  await action('profile', { nick: 'Deniz', league: false });
  assert.equal(database.users['student-2'].cards['joined-card'].status, 'review', 'queued card progress syncs');
  assert.equal(database.users['student-2'].league, false, 'league opt-out is stored');
  await action('leave', { id: roomId });
  assert.equal(database.users['student-2'].rooms?.[roomId], undefined, 'leave removes member room link');
  assert.equal(database.rooms[roomId].members?.['student-2'], undefined, 'leave removes member from roster');
  await action('logout');
  await until(() => context.window.lastModel?.loggedIn === false, 'second logout');
  assert.equal(context.window.lastModel.sync, 'idle');
  console.log('community.js mock smoke test passed: login/import, profile opt-in, create/join, challenge/results, progress sync, and logout.');
  context.window.closeCommunity();
})().catch(error => { console.error(error); process.exitCode = 1; });
