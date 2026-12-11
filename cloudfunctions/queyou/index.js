// 雀友记云函数：共享牌桌读写 + 小程序码生成。
// 客户端拿不到数据库写权限，所有改动都经过这里校验，牌友才能在同一张桌上记分。
const cloud = require('wx-server-sdk');
const { COLLECTION, docId, createService } = require('./room-service');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 集合不存在时自动建一次，省掉手动去控制台点新建。
const STATE_COLLECTION = 'queyou_state';
const ready = new Set();
async function ensureCollection(name) {
  if (ready.has(name)) return;
  ready.add(name);
  try {
    await db.createCollection(name);
  } catch (e) {
    // 已存在或权限不足都会抛错，交给后面的读写自己暴露问题
  }
}

const store = {
  async get(id) {
    await ensureCollection(COLLECTION);
    try {
      const res = await db.collection(COLLECTION).doc(id).get();
      return (res && res.data) || null;
    } catch (e) {
      // 文档不存在时 SDK 会抛错，这里统一当成「没有」。
      return null;
    }
  },
  async put(id, data) {
    await ensureCollection(COLLECTION);
    const payload = { ...data };
    delete payload._id;
    delete payload._openid;
    await db.collection(COLLECTION).doc(id).set({ data: payload });
  },
  // 个人文档按 _openid 隔离：云函数是管理员权限，必须显式过滤，不能拿到别人的。
  async getPersonal(openid) {
    await ensureCollection(STATE_COLLECTION);
    try {
      const res = await db.collection(STATE_COLLECTION).where({ _openid: openid }).limit(1).get();
      const doc = res && res.data && res.data[0];
      if (!doc) return null;
      delete doc._id;
      delete doc._openid;
      return doc;
    } catch (e) {
      // 集合刚建可能还没就绪，当成首次访问，客户端会走初始化。
      return null;
    }
  },
  async del(id) {
    try {
      await db.collection(COLLECTION).doc(id).remove();
    } catch (e) {
      // 删除失败不影响主流程
    }
  }
};

const service = createService(store);

// ---- 错误翻译 ----
// 云开发的错误码很抽象，这里翻译成能照着做的提示。
function explain(e) {
  const msg = (e && (e.errMsg || e.message)) || (typeof e === 'string' ? e : '未知错误');
  if (/-604101/.test(msg)) {
    return '云函数没有调用微信接口的权限。确认 cloudfunctions/queyou/config.json 里声明了 "openapi": ["wxacode.getUnlimited"]，然后重新上传并部署云函数（config.json 要一起传上去）';
  }
  if (/-502005|collection not exist|COLLECTION_NOT_EXIST/i.test(msg)) {
    return '云数据库集合 queyou_rooms 不存在，请在 云开发控制台 → 数据库 新建同名集合，权限选「仅创建者可读写」';
  }
  if (/-502003|permission denied|PERMISSION_DENIED/i.test(msg)) {
    return '云数据库权限不足，确认 queyou_rooms 集合存在且云函数可读写';
  }
  return msg;
}

// ---- 小程序码 ----
// scene 只带房间号，落地页 pages/join/join 会自己解析。
// 未发布的小程序用 release 生成会失败，依次降级到体验版、开发版。
async function makeCode(code, width) {
  const scene = 'room=' + code;
  const envs = ['release', 'trial', 'develop'];
  let lastError = null;
  for (const envVersion of envs) {
    try {
      const res = await cloud.openapi.wxacode.getUnlimited({
        scene,
        page: 'pages/join/join',
        checkPath: false,
        envVersion,
        width: width || 430,
        autoColor: false,
        lineColor: { r: 43, g: 98, b: 76 },
        isHyaline: false
      });
      const uploaded = await cloud.uploadFile({
        cloudPath: 'wxacode/room-' + code + '-' + envVersion + '.png',
        fileContent: res.buffer
      });
      return { fileID: uploaded.fileID, envVersion };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('生成小程序码失败');
}

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext();
  const action = event.action;

  if (!action) return { ok: false, error: '缺少操作类型' };
  if (!OPENID) return { ok: false, error: '无法识别微信身份，请在真机或开发者工具中重试' };

  try {
    if (action === 'whoami') return await service.whoami(OPENID);
    if (action === 'bootstrap') return await service.bootstrap(OPENID, event);
    if (action === 'create') return await service.create(OPENID, event);
    if (action === 'fetch') return await service.fetch(OPENID, event);
    if (action === 'join') return await service.join(OPENID, event);
    if (action === 'act') return await service.act(OPENID, event);
    if (action === 'importRooms') return await service.importRooms(OPENID, event);
    if (action === 'wxacode') {
      if (!/^\d{6}$/.test(String(event.code || ''))) return { ok: false, error: '房间号不正确' };
      try {
        const result = await makeCode(String(event.code), Number(event.width) || 430);
        return { ok: true, data: result };
      } catch (e) {
        // 生成码不是「保存」，别复用写入失败的说法，否则排查会被带偏。
        return { ok: false, error: '小程序码生成失败：' + explain(e) };
      }
    }
    return { ok: false, error: '不支持的操作：' + action };
  } catch (e) {
    return { ok: false, error: '保存失败，本次修改未写入：' + explain(e) };
  }
};

// 便于本地测试复用同一份生成逻辑
exports.makeCode = makeCode;
exports.explain = explain;
exports.store = store;
exports.docId = docId;
