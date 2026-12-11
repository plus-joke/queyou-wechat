// P0 性能优化回归：openid 缓存、文档 id 缓存、首屏快照、load 并发去重。
// 用注入网络延迟的 wx mock 量化「页面打开」所需的云端往返次数。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../miniprogram');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// 构造一个带延迟、可计数的 wx 环境。cloud.database 只读个人文档，
// cloud.callFunction 只实现 whoami，足以覆盖一次 load() 的完整链路。
function env(delay) {
  const store = new Map();
  const counts = { callFunction: 0, whoami: 0, bootstrap: 0, fetch: 0, act: 0, dbGet: 0, dbSet: 0 };
  let bootstrapOn = true; // 关掉即模拟老云函数不支持 bootstrap
  const KEY = '__cloud_queyou_state_v1';
  const core = require(path.join(root, 'core/ledger'));
  const seed = require(path.join(root, 'mock/ledger.json'));
  const tick = () => new Promise((r) => setTimeout(r, delay || 0));

  const wx = {
    getStorageSync(k) { return store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : ''; },
    setStorageSync(k, v) { store.set(k, JSON.parse(JSON.stringify(v))); },
    removeStorageSync(k) { store.delete(k); },
    cloud: {
      init() {},
      async callFunction({ data, success }) {
        counts.callFunction++;
        if (data.action === 'whoami') counts.whoami++;
        if (data.action === 'bootstrap') counts.bootstrap++;
        if (data.action === 'fetch') counts.fetch++;
        if (data.action === 'act') counts.act++;
        await tick();
        let result;
        if (data.action === 'bootstrap' && bootstrapOn) {
          counts.dbGet++;
          await tick(); // bootstrap 内部读个人文档，仍是一次云端往返
          if (!store.has(KEY)) {
            const fresh = core.hydrate(seed, Date.now());
            store.set(KEY, JSON.parse(JSON.stringify(fresh)));
          }
          const personal = JSON.parse(JSON.stringify(store.get(KEY)));
          delete personal._id;
          result = { ok: true, data: { openid: 'openid-perf', personal, rooms: null } };
        } else if (data.action === 'whoami') result = { ok: true, data: { openid: 'openid-perf' } };
        else if (data.action === 'fetch') result = { ok: true, data: [] };
        else if (data.action === 'act') result = { ok: true, data: { id: 'r1', code: '123456', status: 'active', players: [], records: [] } };
        else result = { ok: false, error: 'unsupported' };
        if (success) success({ result });
        return { result };
      },
      database() {
        return {
          collection() {
            return {
              limit() { return this; },
              async get() {
                counts.dbGet++;
                await tick();
                if (!store.has(KEY)) {
                  const fresh = core.hydrate(seed, Date.now());
                  store.set(KEY, JSON.parse(JSON.stringify(fresh)));
                }
                return { data: [{ ...JSON.parse(JSON.stringify(store.get(KEY))), _id: 'doc-1' }] };
              },
              doc() {
                return {
                  async set({ data }) { counts.dbSet++; await tick(); store.set(KEY, JSON.parse(JSON.stringify(data))); return { stats: {} }; }
                };
              },
              async add({ data }) { counts.dbSet++; await tick(); store.set(KEY, JSON.parse(JSON.stringify(data))); return { _id: 'doc-1' }; }
            };
          }
        };
      }
    }
  };
  return { wx, store, counts, KEY, setBootstrap(on) { bootstrapOn = on; } };
}

function freshLedger(wx) {
  Object.keys(require.cache).filter((k) => /services\/(ledger|rooms|cloud-store)\.js$/.test(k)).forEach((k) => delete require.cache[k]);
  Object.defineProperty(global, 'wx', { configurable: true, value: wx, writable: true });
  return require(path.join(root, 'services/ledger'));
}

test('openid 只取一次：第二次页面加载不再调用 whoami 云函数（回退路径）', async () => {
  const { wx, store, counts, setBootstrap } = env(0);
  setBootstrap(false); // 模拟老云函数，走回退路径验证 P0 缓存仍有效
  const ledger = freshLedger(wx);
  await ledger.load();
  assert.ok(store.has('__queyou_openid_'), 'openid 已缓存到本地');
  assert.ok(counts.whoami >= 1, '首次加载调用过 whoami');

  // 再次加载：身份走缓存，只有业务 fetch 会调用云函数
  counts.whoami = 0;
  await ledger.load();
  assert.equal(counts.whoami, 0, 'openid 命中缓存，不再调 whoami（省掉云函数冷启动）');
  assert.match(read('services/rooms.js'), /OPENID_CACHE/);
});

test('文档 id 缓存：写入直接 set，不再 findMine 定位文档', async () => {
  const { wx, store, counts } = env(0);
  const ledger = freshLedger(wx);
  await ledger.load(); // 建立个人文档与 id 缓存
  assert.ok(store.has('__queyou_docid_'), '文档 id 已缓存');

  // 直接调 cloud-store 的 writeState，隔离 profile() 内部 personal() 的读取
  const store2 = require(path.join(root, 'services/cloud-store'));
  counts.dbGet = 0; counts.dbSet = 0;
  await store2.writeState({ schemaVersion: 3, profile: { id: 'openid-perf', name: 'X', avatar: '' }, rooms: [], history: [], available: [], revision: 1 });
  assert.equal(counts.dbGet, 0, '写入前不再 findMine 查询文档 id');
  assert.equal(counts.dbSet, 1, '只写一次文档');
  assert.match(read('services/cloud-store.js'), /DOC_ID_CACHE/);
});

test('首屏快照：snapshot() 同步可用，且 load 后会刷新快照', async () => {
  const { wx } = env(0);
  const ledger = freshLedger(wx);
  assert.equal(ledger.snapshot(), null, '首次无快照');

  await ledger.load();
  const snap = ledger.snapshot();
  assert.ok(snap, 'load 后写入快照');
  assert.equal(snap.profile.id, 'openid-perf');
  assert.ok(Array.isArray(snap.history));

  // 快照是同步返回的，不依赖任何 await
  assert.equal(typeof ledger.snapshot().profile.name, 'string');
});

test('并发 load 去重：同一时刻三个页面只发一次读取', async () => {
  const { wx, counts } = env(20);
  const ledger = freshLedger(wx);
  await ledger.load();
  counts.dbGet = 0; counts.callFunction = 0;

  const results = await Promise.all([ledger.load(), ledger.load(), ledger.load()]);
  assert.equal(counts.dbGet, 1, '三次并发只读一次个人文档');
  assert.equal(results.length, 3);
  assert.equal(results[0].profile.id, results[2].profile.id);

  // 去重是一次性的：之后单独 load 仍会真实读取（不掩盖读失败）
  counts.dbGet = 0;
  await ledger.load();
  assert.equal(counts.dbGet, 1, '后续调用照常读云端，不返回陈旧数据');
});

test('快照只加速展示，不作为写入依据：读失败时不返回快照', async () => {
  const { wx, store } = env(0);
  const ledger = freshLedger(wx);
  await ledger.load();
  const before = JSON.parse(JSON.stringify(store.get('__queyou_snapshot_v1')));

  // 破坏云端文档，使 read() 抛错
  store.set('__cloud_queyou_state_v1', { broken: true });
  await assert.rejects(ledger.load());
  assert.deepEqual(store.get('__queyou_snapshot_v1'), before, '失败时快照不被覆盖');
});

test('量化：bootstrap 把三段串行压成一次；快照让首屏同步可见', async () => {
  // 老路径：个人文档 DB 读 + whoami + fetch，三段各自等一次网络延迟。
  const oldEnv = env(250);
  oldEnv.setBootstrap(false);
  const oldLedger = freshLedger(oldEnv.wx);
  const t0 = Date.now();
  await oldLedger.load();
  const oldMs = Date.now() - t0;
  const oldCalls = oldEnv.counts.whoami + oldEnv.counts.fetch + oldEnv.counts.dbGet;

  // 新路径：一次 bootstrap（内部读文档 + 取房在云端完成）。
  const newEnv = env(250);
  const newLedger = freshLedger(newEnv.wx);
  const t1 = Date.now();
  await newLedger.load();
  const newMs = Date.now() - t1;
  const newCalls = newEnv.counts.callFunction;
  assert.equal(newEnv.counts.bootstrap, 1, '只发一次 bootstrap');
  assert.equal(newEnv.counts.whoami, 0, '不再单独调 whoami');
  assert.equal(newEnv.counts.fetch, 0, '不再单独调 fetch');
  assert.ok(newCalls < oldCalls, '云端往返次数更少：' + newCalls + ' < ' + oldCalls);
  assert.ok(newMs < oldMs, '串行的三段压成一段，耗时更短：' + newMs + 'ms < ' + oldMs + 'ms');

  // 快照同步可得，首屏不等网络。
  const snapAt = Date.now();
  const snap = newLedger.snapshot();
  assert.ok(snap && Date.now() - snapAt < 50, '快照同步返回');
});
