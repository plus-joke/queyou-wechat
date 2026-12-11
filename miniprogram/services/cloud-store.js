// 云端状态存储：每个用户一条文档，数据与微信身份绑定。
// 集合权限设为「仅创建者可读写」，客户端查询自动按 openid 隔离。
const COLLECTION = 'queyou_state';
// 自己的文档 id 缓存起来：写入时不再每次先 findMine 查一遍，省一次数据库往返。
// 清缓存/换设备后缓存消失，会自动回退到 findMine 重新定位，不会写错文档。
const DOC_ID_CACHE = '__queyou_docid_';

function db() {
  if (!wx.cloud) throw new Error('云开发未初始化，请在微信开发者工具中开通云开发');
  return wx.cloud.database();
}

function collection() {
  return db().collection(COLLECTION);
}

// 空状态：云端没有数据时的初始值，不再读取本地 mock JSON。
function emptyState() {
  return {
    schemaVersion: 3,
    profile: { id: 'local-' + require('../core/ledger').uid(), name: '我', avatar: '' },
    rooms: [],
    history: [],
    available: [],
    revision: 0
  };
}

// 读取当前用户自己的文档。权限「仅创建者可读写」会自动过滤其他用户数据。
async function findMine() {
  try {
    const res = await collection().limit(1).get();
    return res && res.data && res.data.length ? res.data[0] : null;
  } catch (e) {
    throw new Error('读取云端数据失败：' + (e && e.message ? e.message : '请检查网络与云开发环境'));
  }
}

// 读取整份状态；首次访问自动写入空状态。
async function readState() {
  const found = await findMine();
  if (found) {
    const state = { ...found };
    delete state._id;
    delete state._openid;
    return state;
  }
  const fresh = emptyState();
  try {
    await collection().add({ data: fresh });
  } catch (e) {
    throw new Error('初始化云端数据失败：' + (e && e.message ? e.message : '请检查集合权限'));
  }
  return fresh;
}

// 取缓存的文档 id，读不到就空。
function cachedDocId() {
  try { return wx.getStorageSync(DOC_ID_CACHE) || ''; } catch (e) { return ''; }
}

// 整份覆盖写入。state 是已通过 core.validate 的完整状态。
// 有缓存 id 直接 set（1 次往返）；文档被删/换设备时 set 可能失败，回退到 findMine 重新定位。
async function writeState(state) {
  const data = { ...state };
  delete data._id;
  delete data._openid;
  const id = cachedDocId();
  if (id) {
    try {
      await collection().doc(id).set({ data });
      return;
    } catch (e) {
      // 缓存 id 失效（文档被删或换设备），清掉后走完整路径
      try { wx.removeStorageSync(DOC_ID_CACHE); } catch (x) { /* 忽略 */ }
    }
  }
  try {
    const found = await findMine();
    if (!found) {
      await collection().add({ data });
      return;
    }
    await collection().doc(found._id).set({ data });
    try { wx.setStorageSync(DOC_ID_CACHE, found._id); } catch (e) { /* 缓存失败不影响写入 */ }
  } catch (e) {
    throw new Error('保存失败，请检查网络与集合权限；本次修改未写入：' + (e && e.message ? e.message : ''));
  }
}

module.exports = { COLLECTION, emptyState, readState, writeState, DOC_ID_CACHE };
