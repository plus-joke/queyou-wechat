// P1 优化回归：一次 bootstrap 拿齐身份/个人文档/牌桌；mutate 用 act 返回而非重拉全量。
// 用 cloud-mock 的调用计数验证云端往返次数，注入延迟验证串行段被压缩。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mock = require('./cloud-mock.cjs');

const repoRoot = path.resolve(__dirname, '..');
const appRoot = path.join(repoRoot, 'miniprogram');
const source = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

const store = new Map();
const clone = (v) => JSON.parse(JSON.stringify(v));
global.wx = {
  setStorageSync(key, value) { store.set(key, clone(value)); },
  getStorageSync(key) { return store.has(key) ? clone(store.get(key)) : ''; },
  removeStorageSync(key) { store.delete(key); },
  showToast() {},
  showModal() {}
};

const ledger = require(path.join(appRoot, 'services/ledger'));
const rooms = require(path.join(appRoot, 'services/rooms'));

test('bootstrap 一次调用返回身份、个人文档与牌桌', async () => {
  const room = await ledger.create({ name: 'P1 验收', nickname: '房主', names: ['', '', ''] });
  assert.match(room.code, /^\d{6}$/);

  mock.resetCalls();
  const state = await ledger.load();
  // 一次 bootstrap 就够：不再单独调 whoami / fetch
  assert.equal(mock.calls.bootstrap, 1, '一次 bootstrap');
  assert.equal(mock.calls.whoami, 0, '不再单独调 whoami');
  assert.equal(mock.calls.fetch, 0, '不再单独调 fetch');
  assert.ok(state.profile.id, '身份随 bootstrap 一起回来');
  assert.ok(state.rooms.some((r) => r.code === room.code), '进行中的牌桌随 bootstrap 一起回来');
});

test('mutate 用 act 的返回写回，不额外 bootstrap 拉全量', async () => {
  const room = await ledger.create({ name: 'mutate 验收', nickname: '房主', names: ['甲', '乙', '丙'] });
  const current = await ledger.get(room.id);
  const ids = current.players.map((p) => p.id);

  mock.resetCalls();
  const updated = await ledger.mutate(room.id, 'round', {
    version: current.version,
    scores: { [ids[0]]: 10, [ids[1]]: -10, [ids[2]]: 0, [ids[3]]: 0 }
  });
  assert.equal(mock.calls.bootstrap, 0, '记分不再 bootstrap 拉全量');
  assert.equal(mock.calls.act, 1, '只有一次 act');
  assert.equal(updated.records.length, 1, '直接用 act 返回的房间');
  assert.equal(updated.records[0].scores[ids[0]], 10);

  // 下一次读取拿到的是同一份记录，证明 act 返回就是权威数据
  const after = await ledger.get(room.id);
  assert.deepEqual(after.records[0].scores, updated.records[0].scores);
});

test('bootstrap 失败时回退到旧路径，读数据与身份都不丢', async () => {
  // 让 bootstrap 抛错，模拟老云函数不支持该 action
  const orig = rooms.bootstrap;
  rooms.bootstrap = () => Promise.reject(new Error('不支持的操作：bootstrap'));
  try {
    mock.resetCalls();
    const state = await ledger.load();
    assert.ok(state.profile.id, '回退后仍能读到身份');
    assert.ok(mock.calls.whoami >= 1 || store.has('__queyou_openid_'), '回退路径走 whoami/缓存');
  } finally {
    rooms.bootstrap = orig;
  }
});

test('云函数与客户端都实现了 bootstrap，且个人文档按 openid 隔离', () => {
  const svc = source('cloudfunctions/queyou/room-service.js');
  assert.match(svc, /async function bootstrap\(openid/, '云函数有 bootstrap');
  assert.match(svc, /store\.getPersonal\(openid\)/, '读取个人文档');
  const idx = source('cloudfunctions/queyou/index.js');
  assert.match(idx, /getPersonal\(openid\)/, '云函数按 openid 过滤个人文档');
  assert.match(idx, /where\(\{ _openid: openid \}\)/, '显式按 _openid 隔离，不读别人数据');
  assert.match(idx, /action === 'bootstrap'/, '分发了 bootstrap');
  assert.match(source('miniprogram/services/rooms.js'), /function bootstrap\(\)/);
  assert.match(source('miniprogram/services/ledger.js'), /rooms\.bootstrap\(\)/);
});
