// 数据访问层：页面只依赖这里的 API，底层由云端文档承载。
// core/ledger.js 保持纯函数，业务规则（计分、换人、收盘、邀请、校验）不变。
const core = require('../core/ledger');
const cloudStore = require('./cloud-store');
const cloudShare = require('./cloud-share');

let queue = Promise.resolve();

// 串行执行写操作，避免多个页面同时 onShow 时读-改-写互相覆盖。
function serialize(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

async function read() {
  const state = await cloudStore.readState();
  try {
    return core.validate(core.normalize(state));
  } catch (e) {
    throw new Error('云端记录格式异常，请检查备份数据后重试');
  }
}

async function write(next) {
  const data = core.clone(next);
  core.validate(data);
  await cloudStore.writeState(data);
}

function commit(action, input) {
  return serialize(async () => {
    const current = await read();
    const changed = core.change(current, action, input);
    await write(changed.state);
    return changed.result;
  });
}

async function load() { return core.read(await read()); }
async function profile(input) {
  await commit('profile', typeof input === 'string' ? { name: input } : input);
  return load();
}
async function create(input) { return commit('create', input); }
async function get(id) { return core.get(await read(), id); }
async function mutate(id, action, data) { return commit(action, { ...data, id }); }
// 先查自己本地；查不到时再按房间号去公共邀请快照反查，把邀请写入本地后重新查。
// 这样好友只要知道 6 位房间号就能入座，不必先收到分享卡片或口令。
async function lookup(code) {
  const state = await read();
  let found = null;
  try {
    found = core.lookup(state, code);
  } catch (e) {
    found = null;
  }
  if (found) return found;
  const invitation = await cloudShare.findInvite(code);
  if (!invitation) return core.lookup(state, code);
  await receive(invitation);
  return core.lookup(await read(), code);
}
async function join(code, seatId, name) { return commit('join', { code, seatId, name }); }
async function invite(id) { return core.invite(await read(), id); }

async function receive(invitation) {
  return serialize(async () => {
    const current = await read();
    const next = core.receive(current, invitation);
    await write(next);
    return invitation.room.code;
  });
}

async function exportData() { return await read(); }
async function importData(input) {
  return serialize(async () => {
    const data = core.normalize(core.validate(core.clone(input)));
    await write(data);
    return load();
  });
}

module.exports = {
  load, profile, create, get, mutate, lookup, join, invite, receive, exportData, importData,
  uid: core.uid,
  KEY: cloudStore.DOC_ID
};
