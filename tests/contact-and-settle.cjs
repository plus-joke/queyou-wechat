// 「我的 → 联系我们」与收盘弹层按钮文字居中 —— 两条界面约定的回归测试。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../miniprogram');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('我的页有「联系我们」入口，联系方式来自 config，没填也不留死路', () => {
  const wxml = read('pages/me/me.wxml');
  const js = read('pages/me/me.js');
  const config = require(path.join(root, 'config'));

  // 入口
  assert.match(wxml, /bindtap="contact"/);
  assert.match(wxml, /联系我们/);
  assert.match(js, /contact\(\)\{/);

  // 弹层里按配置渲染微信号 / 邮箱，都没有时给出提示而不是空白
  assert.match(wxml, /wx:if="\{\{contact\.wechat\}\}"/);
  assert.match(wxml, /wx:if="\{\{contact\.email\}\}"/);
  assert.match(wxml, /暂时还没有公开的联系方式/);

  // 配置项存在且只有这三个字段，避免把手机号之类的私密信息塞进来
  assert.ok(config.contact, 'config.js 要有 contact 配置');
  assert.deepEqual(Object.keys(config.contact).sort(), ['email', 'note', 'wechat']);

  // 复制走剪贴板，版本信息兜底可复制
  assert.match(js, /wx\.setClipboardData/);
  assert.match(js, /versionText\(\)/);
  assert.match(js, /复制版本信息/);
});

test('收盘弹层的倍率按钮、再看看、确认收盘文字都上下左右居中', () => {
  const wxml = read('pages/detail/detail.wxml');
  const wxss = read('pages/detail/detail.wxss');

  // 收盘弹层根节点带 settlement-dialog，样式选择器靠它限定范围
  assert.match(wxml, /class="dialog-card settlement-dialog"/);
  assert.match(wxml, /再看看/);
  assert.match(wxml, /确认收盘/);
  assert.match(wxml, /class="multiplier-options"/);

  // 同名选择器可能被后面的规则覆盖，取最后一条才代表最终生效的样式
  const rule = (selector) => {
    const i = wxss.lastIndexOf(selector + '{');
    assert.ok(i >= 0, '缺少样式 ' + selector);
    return wxss.slice(i, wxss.indexOf('}', i));
  };

  // 倍率按钮：定高 + flex 居中，不再靠 padding 撑高度
  const mult = rule('.multiplier-options button');
  assert.match(mult, /display:flex/);
  assert.match(mult, /align-items:center/);
  assert.match(mult, /justify-content:center/);
  assert.match(mult, /height:88rpx/);

  // 台费按钮同样居中（在同一个弹层里，视觉要一致）
  const fee = rule('.settlement-dialog .fee-options button');
  assert.match(fee, /align-items:center/);
  assert.match(fee, /justify-content:center/);

  // 底部两个按钮：dialog-footer>button 的 width:100% 会把按钮拉成整行，
  // 这里必须显式改回 flex:1，否则两个按钮会各占一行
  const foot = rule('.settlement-dialog .dialog-footer>button');
  assert.match(foot, /width:auto/);
  assert.match(foot, /flex:1/);
  assert.match(foot, /align-items:center/);
  assert.match(foot, /justify-content:center/);
  assert.match(foot, /text-align:center/);
});
