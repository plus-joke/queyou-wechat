// 房间小程序码：云函数用 wxacode.getUnlimited 生成，scene 只带房间号。
// 按房间号缓存在本地，失败时把原因直接显示出来，不再用占位图糊弄。
const rooms = require('../services/rooms');

function codeOf(page) {
  const room = page.data.room || page.data.displayRoom;
  return (room && /^\d{6}$/.test(String(room.code || ''))) ? String(room.code) : '';
}

module.exports = {
  async loadCode(code, force) {
    const value = String(code || '');
    if (!/^\d{6}$/.test(value)) return '';
    const token = this.codeToken = (this.codeToken || 0) + 1;
    this.setData({ codeLoading: true, codeError: '' });
    try {
      const fileID = await rooms.wxacode(value, force === true);
      if (token !== this.codeToken) return fileID;
      this.setData({ codeImage: fileID, codeLoading: false, codeError: '' });
      return fileID;
    } catch (e) {
      if (token !== this.codeToken) return '';
      this.setData({ codeLoading: false, codeError: (e && e.message) || '小程序码生成失败，请稍后重试' });
      return '';
    }
  },
  openCode() {
    const room = this.data.room || this.data.displayRoom;
    if (!room) {
      wx.showToast({ title: '开桌后可查看房间码', icon: 'none' });
      return;
    }
    this.setData({ codeExpanded: true, previewCode: room.code, previewName: room.name });
    // 没有图就强制重试一次，有图直接用缓存。
    this.loadCode(room.code, !this.data.codeImage);
  },
  closeCode() { this.setData({ codeExpanded: false }); },
  retryCode() { this.loadCode(codeOf(this), true); },
  stopEvent() {}
};
