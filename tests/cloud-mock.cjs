// 测试专用：把云数据库映射到 wx 存储 API，保留各测试文件既有的隔离/写失败注入语义。
// 生产代码不依赖本文件；这里读 mock JSON 仅作为测试夹具，模拟云端已有数据。
const core = require('../miniprogram/core/ledger');
const seed = require('../miniprogram/mock/ledger.json');
const { createService, docId } = require('../cloudfunctions/queyou/room-service');
const KEY = '__cloud_queyou_state_v1';
const OPENID_KEY = '__cloud_openid';

// 云函数里的房间集合：进程内一份，清空本地存储不会清掉它，模拟「云端还在」。
const roomDocs = new Map();
// 个人文档（queyou_state）在测试里就是 storage 里的那份状态，bootstrap 和客户端都要读。
function loadDoc(wx) {
  let data;
  try { data = wx.getStorageSync(KEY); } catch (e) { throw e; }
  if (!data || !data.schemaVersion) {
    data = core.hydrate(seed, Date.now());
    wx.setStorageSync(KEY, core.clone(data));
  }
  return core.clone(data);
}
const roomStore = {
  async get(id) { const v = roomDocs.get(id); return v ? core.clone(v) : null; },
  async put(id, data) {
    // 真实云端写失败会抛错，测试里用 __cloudFailWrite 复现同样的失败路径。
    if (current && current.__cloudFailWrite) throw new Error('disk full');
    roomDocs.set(id, core.clone(data));
  },
  async del(id) { roomDocs.delete(id); },
  async getPersonal() { return current ? loadDoc(current) : null; }
};
const roomService = createService(roomStore);
let current;
let openidSeq = 0;
let activeOpenid = '';

// openid 跟着「这台设备上有没有数据」走：清空本地存储就等于换了一台新手机。
// 不写回存储，避免与「整个存储只有一份状态文档」的测试夹具互相覆盖。
function currentOpenid(wx) {
  let doc;
  try {
    doc = wx.getStorageSync(KEY);
  } catch (e) {
    return 'openid-fallback';
  }
  if (!doc) {
    activeOpenid = 'openid-' + (++openidSeq);
    return activeOpenid;
  }
  if (!activeOpenid) activeOpenid = 'openid-' + (++openidSeq);
  return activeOpenid;
}

// 直接暴露给测试文件，便于断言「云端确实只存了一份」。
function resetRooms() { roomDocs.clear(); }
function roomCodes() { return [...roomDocs.keys()].map((k) => k.replace(/^room-/, '')); }
// 云函数调用计数，P1 性能优化测试用来断言「一次 bootstrap 取代三段串行」。
const calls = { whoami: 0, bootstrap: 0, fetch: 0, act: 0, create: 0, join: 0 };
function resetCalls() { Object.keys(calls).forEach((k) => { calls[k] = 0; }); }

function attach(wx) {
  if (!wx || wx.__cloudMockAttached) return wx;
  wx.__cloudMockAttached = true;
  const docs = new Map(); // 分享等独立集合的文档，与状态文档隔离

  function load() {
    return loadDoc(wx);
  }

  wx.cloud = {
    init() {},
    async callFunction({ name, data, success, fail }) {
      if (name !== 'queyou') {
        const error = { errMsg: 'cloud.callFunction:fail function not found' };
        if (fail) fail(error);
        throw error;
      }
      const openid = currentOpenid(wx);
      const action = data && data.action;
      if (Object.prototype.hasOwnProperty.call(calls, action)) calls[action]++;
      let result;
      try {
        if (action === 'whoami') result = { ok: true, data: { openid } };
        else if (action === 'bootstrap') result = await roomService.bootstrap(openid, data);
        else if (action === 'create') result = await roomService.create(openid, data);
        else if (action === 'fetch') result = await roomService.fetch(openid, data);
        else if (action === 'join') result = await roomService.join(openid, data);
        else if (action === 'act') result = await roomService.act(openid, data);
        else if (action === 'importRooms') result = await roomService.importRooms(openid, data);
        else if (action === 'wxacode') result = { ok: true, data: { fileID: 'cloud://mock/wxacode/room-' + data.code + '.png', envVersion: 'release' } };
        else result = { ok: false, error: '不支持的操作：' + action };
      } catch (e) {
        result = { ok: false, error: '保存失败，本次修改未写入：' + ((e && e.message) || '') };
      }
      if (success) success({ result });
      return { result };
    },
    database() {
      return {
        collection(name) {
          if (name === 'queyou_share') {
            return {
              async add({ data }) {
                const id = 'share-' + (docs.size + 1);
                docs.set(id, core.clone(data));
                return { _id: id };
              },
              doc(id) {
                return {
                  async get() {
                    const data = docs.get(id);
                    return { data: data ? core.clone(data) : undefined };
                  },
                  async set({ data }) {
                    docs.set(id, core.clone(data));
                    return { stats: { updated: 1 } };
                  },
                  async remove() {
                    const existed = docs.delete(id);
                    return { stats: { removed: existed ? 1 : 0 } };
                  }
                };
              },
              where(query) {
                const api = {
                  limit() { return api; },
                  async get() {
                    const rows = [];
                    for (const [id, doc] of docs) {
                      const hit = Object.entries(query).every(([key, value]) => doc[key] === value);
                      if (hit) rows.push({ ...core.clone(doc), _id: id });
                    }
                    return { data: rows };
                  }
                };
                return api;
              }
            };
          }
          const api = {
            limit() { return this; },
            async get() {
              const data = load();
              return { data: [{ ...core.clone(data), _id: 'mock-doc' }] };
            },
            async add({ data }) {
              wx.setStorageSync(KEY, core.clone(data));
              return { _id: 'mock-doc' };
            },
            doc() {
              return {
                async set({ data }) {
                  wx.setStorageSync(KEY, core.clone(data));
                  return { stats: { updated: 1 } };
                }
              };
            }
          };
          return api;
        }
      };
    }
  };
  return wx;
}

Object.defineProperty(global, 'wx', {
  configurable: true,
  get() { return current; },
  set(value) { current = attach(value); }
});

module.exports = { resetRooms, roomCodes, docId, roomStore, calls, resetCalls };
