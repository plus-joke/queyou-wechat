const config = require('./config');
App({
  globalData: { name: '雀友记' },
  onLaunch() {
    if (!wx.cloud) {
      wx.showModal({ title: '云开发不可用', content: '请使用支持云开发的基础库，并在微信开发者工具中开通云开发。', showCancel: false });
      return;
    }
    try {
      wx.cloud.init(config.env ? { env: config.env, traceUser: true } : { traceUser: true });
    } catch (e) {
      console.error('云开发初始化失败', e);
    }
  }
});
