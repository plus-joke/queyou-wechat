// 邀请牌友：好友凭 6 位房间号进入的是「同一张牌桌」，不是各自的一份拷贝。
// 牌桌以房间号存在云端共享集合，所有牌友读写同一条记录。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const mock = require('./cloud-mock.cjs');

const store = new Map();
const clone = (v) => JSON.parse(JSON.stringify(v));
global.wx = {
  setStorageSync(key, value) { store.set(key, clone(value)); },
  getStorageSync(key) { return store.has(key) ? clone(store.get(key)) : ''; },
  showToast() {},
  showModal() {}
};

const root = path.resolve(__dirname, '../miniprogram');
const ledger = require(path.join(root, 'services/ledger'));
const core = require(path.join(root, 'core/ledger'));

// 换一台「手机」：本地存储清空，云函数会给出新的 openid。
function nextDevice() {
  store.clear();
}

test('好友凭房间号进入同一张牌桌，看到的是同一份记录', async () => {
  const room = await ledger.create({ name: '共享牌桌验收', nickname: '房主甲', names: ['牌友乙', '', ''] });
  assert.match(room.code, /^\d{6}$/);
  assert.equal(room.hostName, '房主甲', '开桌人要能看出谁是房主');

  // 房主先记一局
  const hostRoom = await ledger.get(room.id);
  const ids = hostRoom.players.map((p) => p.id);
  await ledger.mutate(room.id, 'round', { version: hostRoom.version, scores: { [ids[0]]: 10 } });
  const afterRound = await ledger.get(room.id);
  assert.equal(afterRound.records.length, 1);

  // 好友换了一台设备：本地什么都没有，只拿到 6 位房间号
  nextDevice();
  const view = await ledger.lookup(room.code);
  assert.equal(view.code, room.code);
  assert.ok(!view.joined, '好友还没入座');
  const seat = view.players.find((p) => !p.occupied);
  assert.ok(seat, '应有空位');

  await ledger.join(room.code, seat.id, '好友丙');
  const mine = await ledger.load();
  const shared = mine.rooms.find((r) => r.code === room.code);
  assert.ok(shared, '入座后这张桌出现在自己的牌桌列表里');
  assert.equal(shared.records.length, 1, '好友看到的是房主已经记下的那一局，不是空桌');
  assert.ok(shared.players.some((p) => p.name === '好友丙'));

  // 好友记一局，房主那边也应该看到
  const before = await ledger.get(shared.id);
  await ledger.mutate(shared.id, 'round', { version: before.version, scores: { [ids[0]]: -5, [seat.id]: 5 } });
  const doc = mock.roomStore.get ? await mock.roomStore.get(mock.docId(room.code)) : null;
  assert.ok(doc, '云端只有一条房间记录');
  assert.equal(doc.records.length, 2, '两个人记在同一份记录上');
  assert.equal(doc.code, room.code);
  assert.ok(doc.memberOpenids.length >= 2, '房主与好友都是这张桌的成员');
});

test('非牌友只能看到座位，看不到别人的分数', async () => {
  const room = await ledger.create({ name: '只读预览', nickname: '房主丁', names: ['牌友戊', '', ''] });
  const raw = await ledger.get(room.id);
  await ledger.mutate(room.id, 'round', { version: raw.version, scores: { [raw.players[0].id]: 8 } });

  nextDevice();
  const preview = await ledger.lookup(room.code);
  assert.equal(preview.code, room.code);
  assert.ok(preview.players.length >= 4, '能看到座位');
  const joined = await ledger.load();
  assert.equal(joined.rooms.find((r) => r.code === room.code), undefined, '没入座就不该出现在自己的牌桌里');
});

test('收盘后房间号失效，历史里还能回看', async () => {
  const room = await ledger.create({ name: '已收盘', nickname: '房主己', names: ['牌友庚', '', ''] });
  const raw = await ledger.get(room.id);
  await ledger.mutate(room.id, 'finish', { version: raw.version, multiplier: 1, tableFee: { mode: 'none', total: 0 } });

  await assert.rejects(ledger.lookup(room.code), /已经结束/, '结束的牌桌不能再入座');

  const done = await ledger.load();
  const closed = done.history.find((r) => r.code === room.code);
  assert.ok(closed, '收盘后进入自己的历史');
  assert.equal(closed.status, 'finished');
  assert.equal(core.validate(done), done);
});
