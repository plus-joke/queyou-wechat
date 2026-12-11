// 云端共享牌桌：一间房一条文档，所有牌友读写同一条记录。
// 这里不依赖 wx-server-sdk，存储适配器由调用方注入，方便本地测试直接跑。
const core = require('./core/ledger');

const COLLECTION = 'queyou_rooms';
const PREFIX = 'room-';
const docId = (code) => PREFIX + String(code || '');
const ok = (data) => ({ ok: true, data });
const err = (error) => ({ ok: false, error });
const code6 = (value) => /^\d{6}$/.test(String(value || ''));

// 客户端能看到的房间：隐藏 openid 名单，避免把别人的身份带出去。
function publicRoom(doc) {
  const room = core.clone(doc);
  delete room.memberOpenids;
  delete room.hostOpenid;
  delete room._id;
  delete room._openid;
  return room;
}

// 非牌友只能看到座位与桌名，看不到逐局分数。
function preview(doc) {
  const room = publicRoom(doc);
  room.records = [];
  room.lineupChanges = [];
  room.feeRecord = null;
  return room;
}

const isMember = (doc, openid) =>
  (Array.isArray(doc.memberOpenids) && doc.memberOpenids.includes(openid)) || doc.hostOpenid === openid || doc.hostId === openid;

// core.change 需要一份完整状态，这里把单间房包进去，规则完全复用小程序里的那一份。
function stateOf(doc, openid, name, avatar) {
  return {
    schemaVersion: 3,
    profile: { id: openid, name: name || '牌友', avatar: typeof avatar === 'string' ? avatar.slice(0, 4096) : '' },
    rooms: doc ? [doc] : [],
    history: [],
    available: [],
    revision: 0
  };
}

function pickRoom(changed) {
  return (changed.state.rooms && changed.state.rooms[0]) || (changed.state.history && changed.state.history[0]) || changed.result;
}

function createService(store) {
  async function whoami(openid) {
    return ok({ openid });
  }

  async function create(openid, input = {}) {
    const nickname = String(input.nickname || '').trim();
    if (!nickname) return err('请填写我的昵称');
    if (nickname.length > 32) return err('昵称太长了，请控制在 32 个字以内');
    const avatar = typeof input.avatar === 'string' ? input.avatar.slice(0, 4096) : '';
    let room = null;
    for (let i = 0; i < 24 && !room; i++) {
      const code = String(100000 + Math.floor(Math.random() * 900000));
      if (await store.get(docId(code))) continue;
      const changed = core.change(stateOf(null, openid, nickname), 'create', {
        name: String(input.name || '').slice(0, 20),
        nickname,
        avatar,
        // 旧版接口允许开桌时直接填牌友名字，保留兼容；界面已不再暴露。
        names: Array.isArray(input.names) ? input.names : ['', '', '']
      });
      room = changed.result;
    }
    if (!room) return err('房间号分配失败，请重试');
    room.hostId = openid;
    room.hostOpenid = openid;
    room.hostName = nickname;
    room.memberOpenids = [openid];
    room.updatedAt = new Date().toISOString();
    await store.put(docId(room.code), room);
    return ok(publicRoom(room));
  }

  // 按房间号批量取房：牌友拿到完整数据，非牌友只拿到座位预览。
  async function fetch(openid, input = {}) {
    const codes = Array.isArray(input.codes) ? input.codes.slice(0, 60) : [];
    const rooms = [];
    for (const code of codes) {
      if (!code6(code)) continue;
      const doc = await store.get(docId(code));
      if (!doc) continue;
      rooms.push(isMember(doc, openid) ? publicRoom(doc) : preview(doc));
    }
    return ok(rooms);
  }

  async function join(openid, input = {}) {
    const code = String(input.code || '');
    if (!code6(code)) return err('请输入 6 位房间号');
    const doc = await store.get(docId(code));
    if (!doc) return err('没有找到这张牌桌，请核对房间号或让房主重新分享');
    if (isMember(doc, openid)) return ok(publicRoom(doc));
    if (doc.status !== 'active') return err('这张牌桌已经结束，可以在历史中回看');
    const name = String(input.name || '').trim();
    if (!name) return err('请填写我的昵称');
    // 放进 available 再走 join，才会真的占座（放在 rooms 里会被当成已加入直接返回）。
    const state = stateOf(null, openid, name, input.avatar);
    state.available = [core.clone(doc)];
    let changed;
    try {
      changed = core.change(state, 'join', { code, seatId: input.seatId, name });
    } catch (e) {
      return err(e.message);
    }
    const room = pickRoom(changed);
    room.memberOpenids = [...new Set([...(doc.memberOpenids || []), openid])];
    room.hostOpenid = doc.hostOpenid || doc.hostId || '';
    room.hostName = doc.hostName || (doc.players.find((p) => p.id === doc.hostId) || {}).name || '';
    room.updatedAt = new Date().toISOString();
    await store.put(docId(room.code), room);
    return ok(publicRoom(room));
  }

  async function act(openid, input = {}) {
    const code = String(input.code || '');
    if (!code6(code)) return err('请输入 6 位房间号');
    const doc = await store.get(docId(code));
    if (!doc) return err('这张牌桌不存在或已被房主删除');
    if (!isMember(doc, openid)) return err('只有这张牌桌上的牌友才能操作');
    if (doc.status !== 'active') return err('这张牌桌已经结束，可以在历史中回看');
    const me = doc.players.find((p) => p.userId === openid) || doc.players[0];
    let changed;
    try {
      changed = core.change(stateOf(core.clone(doc), openid, me && me.name), input.op, { ...(input.input || {}), id: doc.id });
    } catch (e) {
      return err(e.message);
    }
    const room = pickRoom(changed);
    room.memberOpenids = doc.memberOpenids || [openid];
    room.hostOpenid = doc.hostOpenid || doc.hostId || '';
    room.hostName = doc.hostName || (doc.players.find((p) => p.id === doc.hostId) || {}).name || '';
    room.updatedAt = new Date().toISOString();
    await store.put(docId(room.code), room);
    return ok(publicRoom(room));
  }

  // 迁移：把旧版只存在于某台设备上的牌桌搬上云，之后所有人看到同一份。
  // 一次性取齐「身份 + 个人文档 + 进行中的牌桌」，把客户端原本串行的
  // 读个人文档 -> whoami -> fetch 三段往返压成一次云函数调用。
  // 个人文档按 _openid 隔离，客户端权限「仅创建者可读写」，云函数用管理员权限读。
  async function bootstrap(openid, input = {}) {
    const personal = await store.getPersonal(openid);
    // 客户端负责身份迁移（remap）与旧桌搬运，这里只回传原始文档与房间码对应的牌桌。
    const codes = personal
      ? [...new Set([
          ...((personal.rooms || []).map((r) => r && r.code)),
          ...((personal.history || []).slice(0, 10).map((r) => r && r.code))
        ])].filter(code6).slice(0, 60)
      : [];
    // 没有房间码时回传 null：客户端据此跳过合并，避免把本地旧桌当成「云端缺失」重复搬运。
    const fetched = codes.length ? await fetch(openid, { codes }) : null;
    return ok({ openid, personal, rooms: fetched ? (fetched.ok ? fetched.data : []) : null });
  }

  async function importRooms(openid, input = {}) {
    const list = Array.isArray(input.rooms) ? input.rooms : [];
    const saved = [];
    for (const raw of list.slice(0, 200)) {
      if (!raw || !code6(raw.code)) continue;
      const existing = await store.get(docId(raw.code));
      if (existing && !isMember(existing, openid)) continue;
      const room = core.clone(raw);
      try {
        core.validateRoom(room);
      } catch (e) {
        continue;
      }
      room.hostId = room.hostId || openid;
      room.hostOpenid = room.hostOpenid || room.hostId;
      room.hostName = room.hostName || (room.players.find((p) => p.id === room.hostId) || {}).name || '';
      // 只有自己开的桌或自己坐着的桌才算牌友；别人桌上的示例桌只搬上去，不占成员位。
      const mine = room.hostId === openid || room.players.some((p) => p.userId === openid);
      if (mine) room.memberOpenids = [...new Set([...(room.memberOpenids || []), openid])];
      else if (!Array.isArray(room.memberOpenids)) room.memberOpenids = [];
      room.updatedAt = new Date().toISOString();
      await store.put(docId(room.code), room);
      saved.push(publicRoom(room));
    }
    return ok(saved);
  }

  return { whoami, create, fetch, join, act, bootstrap, importRooms };
}

module.exports = { COLLECTION, PREFIX, docId, createService, publicRoom, preview, isMember };
