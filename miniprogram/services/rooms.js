// 云端房间接口：所有牌桌读写都走云函数，客户端没有数据库写权限。
// 云函数返回 { ok, data } 或 { ok:false, error }，这里统一转成 Promise 与 Error。
const FN = 'queyou';
const CODE_CACHE = '__queyou_wxacode_';
const CODE_TTL = 12 * 60 * 60 * 1000;
// openid 不随设备/清缓存变化，缓存起来可省掉每次冷启动都调一次云函数（1~3 秒）。
// 换微信账号只能靠清缓存/换设备触发重新获取，与云端身份保持一致。
const OPENID_CACHE = '__queyou_openid_';

// 把云开发的错误码翻译成能照着做的提示。
// 「云端连接失败」只是兜底，真因几乎都在下面几类里，直接说出来省得反复猜。
function describeFail(code, msg) {
  const raw = String(msg || '');
  const text = raw + ' ' + (code === undefined || code === null ? '' : code);
  if (/function not found|-501000|ResourceNotFound|FunctionName/i.test(text)) {
    return '云函数 queyou 还没部署到当前环境：在开发者工具左侧右键 cloudfunctions/queyou →「上传并部署：云端安装依赖」';
  }
  if (/-601001|env check invalid|env.*not.*exist|INVALID_ENV|env.*invalid/i.test(text)) {
    return '云开发环境对不上：小程序连的环境里没有这个云函数。把 miniprogram/config.js 的 env 填成云开发控制台左上角那个环境 ID，或把工具里的默认环境换成上传云函数的那个';
  }
  if (/-404011|-504002|execution error|invoke error|internal error/i.test(text)) {
    return '云函数 queyou 运行报错：去 云开发控制台 → 云函数 → queyou → 日志 看堆栈。多数是上传时没勾「云端安装依赖」，或 cloudfunctions/queyou/core/ledger.js 没一起传上去';
  }
  if (/-504003|timed?\s?out|TIME_LIMIT/i.test(text)) {
    return '云函数 queyou 超时：首次冷启动或自动建集合比较慢，等几秒再点一次';
  }
  if (/-604101|-601002|-601003|no permission|permission denied/i.test(text)) {
    return '云函数 queyou 权限不足：确认这个 AppID 已开通云开发，且当前微信号在「成员管理」的开发者列表里';
  }
  if (/cloud init|not init|未开通|not opened/i.test(text)) {
    return '云开发未初始化：确认开发者工具已开通云开发，且基础库版本支持云开发';
  }
  return '云端连接失败（错误码 ' + (code === undefined || code === null || code === '' ? '未知' : code) + '）：' + (raw || '请检查网络后重试');
}

function call(action, data) {
  return new Promise((resolve, reject) => {
    if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
      reject(new Error('云开发未初始化，请在小程序后台开通云开发后重试'));
      return;
    }
    wx.cloud.callFunction({
      name: FN,
      data: { action, ...(data || {}) },
      success(res) {
        const out = res && res.result;
        if (out && out.ok) resolve(out.data);
        else reject(new Error((out && out.error) || '云端操作失败，请稍后重试'));
      },
      fail(e) {
        const code = e && e.errCode;
        const msg = (e && (e.errMsg || e.message)) || '';
        // 原始错误一定打出来，方便在控制台直接看到 errCode。
        console.error('[queyou] 云函数调用失败', code, msg);
        reject(new Error(describeFail(code, msg)));
      }
    });
  });
}

// 身份由云函数根据微信上下文给出，缓存到本地：同一台设备不用每次都等云函数冷启动。
// 换设备、清微信数据后缓存自然消失，会重新向云端取，不会串号。
function whoami() {
  try {
    const hit = wx.getStorageSync(OPENID_CACHE);
    if (hit && hit.openid) return Promise.resolve({ openid: hit.openid });
  } catch (e) {
    // 读缓存失败就回源
  }
  return call('whoami').then((out) => {
    if (out && out.openid) {
      try { wx.setStorageSync(OPENID_CACHE, { openid: out.openid }); } catch (e) { /* 写失败不影响本次 */ }
    }
    return out;
  });
}

// 一次性取齐身份、个人文档与进行中的牌桌，省掉客户端三段串行往返。
// 老版本云函数没有这个 action 时会返回「不支持的操作」，调用方据此回退到旧路径。
function bootstrap() {
  return call('bootstrap');
}

function create(input) {
  return call('create', input);
}

// 按房间号批量取房：自己是牌友拿到完整记录，不是牌友只拿到座位预览。
function fetch(codes) {
  const list = [...new Set((codes || []).filter((c) => /^\d{6}$/.test(String(c))))].slice(0, 60);
  if (!list.length) return Promise.resolve([]);
  return call('fetch', { codes: list });
}

function join(input) {
  return call('join', input);
}

function act(code, action, input) {
  // 注意别用 action 当字段名，会和信封里的 action 撞车。
  return call('act', { code, op: action, input: input || {} });
}

function importRooms(rooms) {
  if (!Array.isArray(rooms) || !rooms.length) return Promise.resolve([]);
  return call('importRooms', { rooms });
}

// 小程序码：按房间号缓存，避免每次打开都调一次生成接口。
function cachedCode(code) {
  try {
    const hit = wx.getStorageSync(CODE_CACHE + code);
    if (hit && hit.fileID && Date.now() - hit.at < CODE_TTL) return hit.fileID;
  } catch (e) {
    // 读缓存失败就重新生成
  }
  return '';
}

async function wxacode(code, force) {
  if (!force) {
    const hit = cachedCode(code);
    if (hit) return hit;
  }
  const out = await call('wxacode', { code: String(code), width: 430 });
  if (!out || !out.fileID) throw new Error('小程序码生成失败');
  try {
    wx.setStorageSync(CODE_CACHE + code, { fileID: out.fileID, at: Date.now() });
  } catch (e) {
    // 缓存失败不影响展示
  }
  return out.fileID;
}

module.exports = { call, whoami, bootstrap, create, fetch, join, act, importRooms, wxacode, describeFail };
