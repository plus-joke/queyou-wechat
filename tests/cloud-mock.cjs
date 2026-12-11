// 测试专用：把云数据库映射到 wx 存储 API，保留各测试文件既有的隔离/写失败注入语义。
// 生产代码不依赖本文件；这里读 mock JSON 仅作为测试夹具，模拟云端已有数据。
const core = require('../miniprogram/core/ledger');
const seed = require('../miniprogram/mock/ledger.json');
const KEY = '__cloud_queyou_state_v1';

let current;

function attach(wx) {
  if (!wx || wx.__cloudMockAttached) return wx;
  wx.__cloudMockAttached = true;
  const docs = new Map(); // 分享等独立集合的文档，与状态文档隔离

  function load() {
    let data;
    try { data = wx.getStorageSync(KEY); } catch (e) { throw e; }
    if (!data || !data.schemaVersion) {
      data = core.hydrate(seed, Date.now());
      wx.setStorageSync(KEY, core.clone(data));
    }
    return core.clone(data);
  }

  wx.cloud = {
    init() {},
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
