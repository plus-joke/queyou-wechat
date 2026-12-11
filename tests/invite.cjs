// 邀请牌友：好友只凭 6 位房间号入座的完整链路。
// 数据按 openid 隔离，好友本地没有分享者的牌桌，所以必须靠公共邀请快照反查。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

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
const cloudShare = require(path.join(root, 'services/cloud-share'));

test('邀请快照按房间号写入公共集合，可被反查', async () => {
  const room = await ledger.create({ name: '按号可查', names: ['', '', ''] });
  assert.match(room.code, /^\d{6}$/);

  const invitation = await ledger.invite(room.id);
  assert.equal(invitation.kind, 'queyou-local-invite');

  const id = await cloudShare.publishInvite(invitation, { id: 'owner', name: '我' });
  assert.equal(id, 'invite-' + room.code);

  const found = await cloudShare.findInvite(room.code);
  assert.ok(found, '应能按房间号反查到邀请');
  assert.equal(found.room.code, room.code);
  assert.equal(found.room.name, '按号可查');

  assert.equal(await cloudShare.findInvite('000000'), null);
  assert.equal(await cloudShare.findInvite('abc'), null);

  await cloudShare.retireInvite(room.code);
  assert.equal(await cloudShare.findInvite(room.code), null);
});

test('好友本地没有这张桌时，输入房间号也能查到并入座', async () => {
  const room = await ledger.create({ name: '好友输号', names: ['', '', ''] });
  const invitation = await ledger.invite(room.id);

  // 模拟好友：把这张桌从本地状态里移掉，等价于好友自己的云端文档。
  const state = await ledger.exportData();
  state.rooms = state.rooms.filter((r) => r.code !== room.code);
  await ledger.importData(state);

  // 分享者还没打开邀请面板、快照没写公共集合时，只凭房间号查不到
  await assert.rejects(ledger.lookup(room.code), /没有找到/, '本地和公共集合都没有时应查不到');

  // 分享者打开邀请面板 → 快照写入公共集合 → 好友输入房间号即可反查
  await cloudShare.publishInvite(invitation, { id: 'owner', name: '我' });

  const view = await ledger.lookup(room.code);
  assert.equal(view.code, room.code);
  assert.equal(view.name, '好友输号');
  assert.ok(!view.joined, '尚未入座');

  const imported = await ledger.load();
  assert.ok(
    [...imported.rooms, ...imported.available].some((r) => r.code === room.code),
    '邀请快照应已写入好友本地（receive 会放进 available 可加入列表）'
  );

  const seat = view.players.find((p) => !p.occupied);
  assert.ok(seat, '应有空位');
  const joined = await ledger.join(room.code, seat.id, '好友甲');
  assert.equal(joined.code, room.code);
  assert.ok(joined.players.some((p) => p.name === '好友甲'));
});

test('已结束的牌桌不再提供邀请快照', async () => {
  const room = await ledger.create({ name: '已收盘', names: ['', '', ''] });
  const invitation = await ledger.invite(room.id);
  await cloudShare.publishInvite(invitation, { id: 'owner', name: '我' });
  assert.equal((await cloudShare.findInvite(room.code)).room.code, room.code);

  // 收盘后页面调用 retireInvite，房间号随即失效
  await cloudShare.retireInvite(room.code);
  assert.equal(await cloudShare.findInvite(room.code), null);
});
