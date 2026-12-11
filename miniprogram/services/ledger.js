// 数据访问层：页面只依赖这里的 API。
// 牌桌内容存在云端共享集合（一间房一条记录，牌友看到同一份），
// 个人文档只保留身份、昵称头像与牌桌号码索引，用作离线缓存与备份。
const core = require('../core/ledger');
const cloudStore = require('./cloud-store');
const rooms = require('./rooms');

// 首屏快照：把上次成功读取的 state 存本地，页面 onLoad 时先渲染它，
// 不必等云端往返，之后 load() 拿到新数据再覆盖。只加速展示，不作为写入依据。
const SNAPSHOT_KEY = '__queyou_snapshot_v1';
let queue = Promise.resolve();

// 串行执行写操作，避免多个页面同时 onShow 时读-改-写互相覆盖。
function serialize(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

// 身份用 openid，换手机、清缓存都还是同一个人。
function openid() {
  return rooms.whoami().then((r) => r.openid);
}

function remap(state, from, to) {
  if (!from || !to || from === to) return state;
  for (const r of [...state.rooms, ...state.history, ...state.available]) {
    if (r.hostId === from) r.hostId = to;
    for (const p of r.players) if (p.userId === from) p.userId = to;
    for (const t of r.records || []) if (t.actorId === from) t.actorId = to;
  }
  return state;
}

function dedupe(list) {
  const seenCode = new Set(), seenId = new Set(), out = [];
  for (const r of list) {
    if (!r || seenCode.has(r.code) || seenId.has(r.id)) continue;
    seenCode.add(r.code);
    seenId.add(r.id);
    out.push(r);
  }
  return out;
}

async function personal() {
  return core.normalize(await cloudStore.readState());
}

// 读整份状态：本地文档提供身份与号码索引，房间内容以云端为准。
// P1：优先一次 bootstrap 拿齐身份/个人文档/牌桌（1 次云函数调用），
// 老云函数不支持时自动回退到旧的 personal + whoami + fetch 路径。
async function read() {
  let state, id, remote;
  let booted = false;
  try {
    const boot = await rooms.bootstrap();
    if (boot && boot.openid && boot.personal) {
      id = boot.openid;
      state = core.normalize(boot.personal);
      remote = boot.rooms;
      booted = true;
    }
  } catch (e) {
    booted = false;
  }
  if (!booted) {
    state = await personal();
    id = await openid();
    // 只拉进行中的牌桌 + 最近 10 场历史：前者要共享，后者用来发现刚收盘的牌桌，
    // 更早的历史不会再变，直接用本地那份，省一次大请求。
    const codes = [...new Set([...state.rooms.map((r) => r.code), ...state.history.slice(0, 10).map((r) => r.code)])].filter((c) => /^\d{6}$/.test(c));
    if (codes.length) {
      try {
        remote = await rooms.fetch(codes);
      } catch (e) {
        remote = null;
      }
    }
  }

  if (state.profile.id !== id) {
    remap(state, state.profile.id, id);
    state.profile.id = id;
    // 迁移只做一次，失败不阻塞本次读取。
    await cloudStore.writeState(state).catch(() => {});
  }

  if (remote) {
    const known = new Map(remote.map((r) => [r.code, r]));
    // 本地有、云端没有的旧牌桌：一次性搬上云，之后所有牌友共享同一份。
    const missing = [...state.rooms, ...state.available].filter((r) => !known.has(r.code));
    if (missing.length) {
      try {
        (await rooms.importRooms(missing)).forEach((r) => known.set(r.code, r));
      } catch (e) {
        // 迁移失败就继续用本地那份，下次读取再试
      }
    }
    const active = [], history = state.history.slice();
    for (const local of [...state.rooms, ...state.history]) {
      const room = known.get(local.code) || local;
      if (room.status === 'active') {
        if (!active.some((x) => x.code === room.code)) active.push(room);
        continue;
      }
      const at = history.findIndex((x) => x.code === room.code);
      if (at >= 0) history[at] = room;
      else history.push(room);
    }
    state.rooms = active;
    state.history = dedupe(history);
  }
  state.available = [];
  return core.validate(core.normalize(state));
}

async function write(next) {
  const data = core.clone(next);
  core.validate(data);
  await cloudStore.writeState(data);
  invalidate();
}

// 房间写回本地索引：进行中放 rooms，已收盘放 history。
function cache(state, room) {
  state.rooms = state.rooms.filter((r) => r.code !== room.code);
  state.history = state.history.filter((r) => r.code !== room.code);
  if (room.status === 'active') state.rooms.unshift(room);
  else state.history.unshift(room);
  state.revision = (state.revision || 0) + 1;
  return state;
}

// 同步读首屏快照。没有或解析失败返回 null，调用方照旧走异步 load()。
function snapshot() {
  try {
    const raw = wx.getStorageSync(SNAPSHOT_KEY);
    if (!raw || !raw.profile || !Array.isArray(raw.rooms) || !Array.isArray(raw.history)) return null;
    return core.read(raw);
  } catch (e) {
    return null;
  }
}

// 把本次读到的 state 写成快照；写失败不影响功能。
function saveSnapshot(state) {
  try {
    wx.setStorageSync(SNAPSHOT_KEY, core.clone(core.read(state)));
  } catch (e) {
    // 容量不足等，忽略
  }
}

// 并发去重：同一时刻多个页面 onShow 触发的 load 共享一次云端往返。
// 请求一完成就清空，后续任何一次调用照常发新请求，绝不返回陈旧数据，
// 也不会掩盖真实的读取失败（切 tab 的每次 load 仍会真实访问云端）。
let loadInFlight = null;
function load() {
  if (!loadInFlight) {
    loadInFlight = (async () => {
      const state = await read();
      saveSnapshot(state);
      return core.read(state);
    })().then(
      (v) => { loadInFlight = null; return v; },
      (e) => { loadInFlight = null; throw e; }
    );
  }
  return loadInFlight;
}

// 写操作后清掉正在进行的读取，保证紧接着的 load 拿到新数据。
function invalidate() { loadInFlight = null; }

async function profile(input) {
  return serialize(async () => {
    const state = await personal();
    state.profile.id = await openid();
    const changed = core.change(state, 'profile', typeof input === 'string' ? { name: input } : input);
    await write(changed.state);
    return load();
  });
}

async function create(input) {
  return serialize(async () => {
    const state = await personal();
    state.profile.id = await openid();
    const nickname = String(input.nickname || state.profile.name || '').trim();
    const room = await rooms.create({
      name: input.name,
      nickname,
      avatar: state.profile.avatar || '',
      names: input.names
    });
    if (nickname) state.profile.name = room.hostName || nickname;
    await write(cache(state, room));
    return room;
  });
}

async function get(id) {
  return core.get(await read(), id);
}

async function mutate(id, action, data) {
  return serialize(async () => {
    // 记分只需要「房间号」和用于写回索引的个人文档，不必 bootstrap 拉全部牌桌。
    // 房间内容以 act 服务端的返回为准，这才是权威最新的一份。
    const state = await personal();
    const idNow = await openid();
    if (state.profile.id !== idNow) {
      remap(state, state.profile.id, idNow);
      state.profile.id = idNow;
    }
    const room = core.get(state, id);
    const updated = await rooms.act(room.code, action, { ...(data || {}) });
    // act 的返回直接写回，不再重拉全量校验。
    await write(cache(state, updated));
    return updated;
  });
}

// 按房间号查桌：云端有这间房就能查，不必事先收到分享。
async function lookup(code) {
  const value = String(code || '');
  if (!/^\d{6}$/.test(value)) throw new Error('请输入 6 位房间号');
  const found = await rooms.fetch([value]);
  const room = found && found[0];
  if (!room) throw new Error('没有找到这张牌桌，请核对房间号或让房主重新分享');
  if (room.status !== 'active') throw new Error('这张牌桌已经结束，可以在历史中回看');
  const state = await read();
  const view = core.lookup({ ...state, rooms: [room], history: [], available: [] }, value);
  // joined 要看自己是否已经在桌上，不能拿临时拼的那份状态算。
  return { ...view, joined: state.rooms.some((r) => r.code === value) };
}

async function join(code, seatId, name) {
  return serialize(async () => {
    const state = await read();
    const room = await rooms.join({ code, seatId, name, avatar: state.profile.avatar || '' });
    await write(cache(state, room));
    return room;
  });
}

async function invite(id) {
  return core.invite(await read(), id);
}

// 旧版分享把整份邀请快照塞在链接里。牌桌已经改成云端共享，
// 这里把旧快照补登一次，老链接仍然能打开，之后所有人都看同一份。
async function receive(invitation) {
  const room = invitation && invitation.room;
  if (!room || !/^\d{6}$/.test(String(room.code || ''))) throw new Error('邀请内容不正确');
  try {
    core.validateRoom(core.clone(room));
  } catch (e) {
    throw new Error('邀请内容不正确');
  }
  try {
    await rooms.importRooms([room]);
    invalidate();
  } catch (e) {
    // 云端不可用时至少让页面能按房间号继续查
  }
  return String(room.code);
}

async function exportData() { return await read(); }

async function importData(input) {
  return serialize(async () => {
    const data = core.normalize(core.validate(core.clone(input)));
    // 牌桌已经搬到云端，available 这个「未加入的本地副本」概念不再需要；
    // 但里面的示例桌仍要搬上云，扫码/输号才找得到。
    const pending = data.available.slice();
    data.available = [];
    const id = await openid();
    remap(data, data.profile.id, id);
    data.profile.id = id;
    await cloudStore.writeState(data);
    invalidate();
    // 备份里的牌桌一并搬上云，恢复后仍是共享的同一张桌。
    try {
      await rooms.importRooms([...data.rooms, ...data.history, ...pending]);
    } catch (e) {
      // 云端不可用时至少保住本地数据
    }
    return load();
  });
}

module.exports = {
  load, snapshot, saveSnapshot, profile, create, get, mutate, lookup, join, invite, receive, exportData, importData,
  uid: core.uid,
  KEY: cloudStore.DOC_ID
};
