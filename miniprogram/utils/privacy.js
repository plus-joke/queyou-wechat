// 微信隐私接口适配层。
// 头像（button open-type="chooseAvatar"）、昵称（input type="nickname"）、相册选图（wx.chooseMedia）、
// 剪贴板（wx.setClipboardData / wx.getClipboardData）都属于「隐私接口」。
// 如果《用户隐私保护指引》里没有声明对应的信息类型，微信会直接拦截调用：
//   - chooseAvatar 不触发 bindchooseavatar，也没有任何错误回调 —— 表现就是「点了没反应、没有日志」；
//   - input type="nickname" 会静默降级成普通 text 输入框 —— 表现就是「键盘出来了，但没有微信昵称」；
//   - wx.chooseMedia / 剪贴板会走 fail，errno 112，errMsg 含 "api scope is not declared in the privacy agreement"。
// 因此这里统一负责：读取隐私状态、主动触发授权、把原始报错翻译成「用户能照着做」的中文说明。

const SCOPE_GUIDE =
  '请在「微信公众平台 → 设置 → 服务内容声明 → 用户隐私保护指引 → 去完善」中勾选：' +
  '① 收集你的昵称、头像；② 收集你选中的照片或视频信息；③ 读取你的剪切板。' +
  '保存后约 5 分钟生效，再重新编译小程序即可。';

const NEEDS = {
  avatar: '收集你的昵称、头像',
  media: '收集你选中的照片或视频信息',
  clipboard: '读取你的剪切板'
};

function setting() {
  return new Promise(resolve => {
    if (typeof wx === 'undefined' || typeof wx.getPrivacySetting !== 'function') {
      resolve({ supported: false, needAuthorization: false, name: '' });
      return;
    }
    wx.getPrivacySetting({
      success(res) {
        resolve({
          supported: true,
          needAuthorization: !!(res && res.needAuthorization),
          name: (res && res.privacyContractName) || ''
        });
      },
      fail(err) {
        resolve({ supported: false, needAuthorization: false, name: '', error: (err && err.errMsg) || '' });
      }
    });
  });
}

// 把微信原始报错翻译成可执行的说明。scope=true 表示需要去后台补声明。
function describe(raw) {
  const msg = (raw && (raw.errMsg || raw.message)) || '';
  const errno = raw && raw.errno;
  if (/api scope is not declared/i.test(msg) || errno === 112) {
    return {
      scope: true,
      message: '微信拦截了这个能力：对应的信息类型还没有在《用户隐私保护指引》里声明，所以点了没有反应。'
    };
  }
  if (/appid privacy api banned/i.test(msg)) {
    return { scope: true, message: '当前小程序版本没有声明隐私协议，隐私接口已被平台回收，请先补全《用户隐私保护指引》。' };
  }
  if (errno === 104) {
    return { scope: false, message: '需要先同意《用户隐私保护指引》，才能使用这个功能。' };
  }
  if (errno === 103 || /deny|denied|拒绝|cancel.*auth/i.test(msg)) {
    return { scope: false, message: '你刚刚拒绝了隐私授权，可以稍后再试，或在小程序右上角「…→设置」里开启。' };
  }
  return { scope: false, message: msg || '操作未完成，请重试。' };
}

// 主动触发一次隐私授权流程（用户未同意过时会弹出微信官方弹窗）。
// 如果后台没有声明 scope，这里会以 errno 112 失败，正好可以作为自检探针。
function ensure() {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.requirePrivacyAuthorize !== 'function') {
      resolve({ skipped: true });
      return;
    }
    wx.requirePrivacyAuthorize({
      success: () => resolve({ ok: true }),
      fail(err) {
        const detail = describe(err);
        const error = new Error(detail.message);
        error.privacy = detail;
        error.raw = err;
        reject(error);
      }
    });
  });
}

module.exports = { SCOPE_GUIDE, NEEDS, setting, describe, ensure };
