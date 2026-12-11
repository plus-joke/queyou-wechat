const cloudShare = require('../../services/cloud-share');
const share = require('../../utils/share');
const view = require('../../utils/ledger-view');
Page({
  data: { room: null, error: '', loading: true, title: '' },
  onLoad(options = {}) {
    this.id = options.id || options.share || '';
    this.refresh();
  },
  async refresh() {
    this.setData({ loading: true, error: '' });
    try {
      const data = await cloudShare.getGame(this.id);
      // 用分享者的公开资料渲染，保证「我的得分」指向分享者而非查看者。
      const profile = { id: data.owner.id, name: data.owner.name, avatar: '' };
      const room = view.room(data.room, profile);
      this.shared = data;
      this.profile = profile;
      this.setData({ room, title: share.gameTitle(data.room, profile), loading: false });
    } catch (e) {
      this.setData({ error: e.message || '分享加载失败', loading: false });
    }
  },
  home() { wx.switchTab({ url: '/pages/index/index' }); },
  onShareAppMessage() {
    return this.shared ? { title: this.data.title, path: share.gamePath(this.id) } : { title: '雀友记 · 三五好友，一桌好时光', path: '/pages/index/index' };
  },
  onShareTimeline() {
    if (!this.id) return share.pageTimeline('share');
    return { title: this.data.title || share.titleOf('share'), query: 'share=' + encodeURIComponent(this.id) };
  }
});
