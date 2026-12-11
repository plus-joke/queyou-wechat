// 版式回归：开桌流程、记分页按钮方向、周期选择器、六个数据块、日期选择器、全局空状态。
// 这些是纯样式/结构约束，用源码断言锁住，避免后续改动又把对齐改回去。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../miniprogram');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const rule = (css, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = css.match(new RegExp('(?:^|[},])\\s*' + escaped + '\\s*\\{([^}]*)\\}'));
  return found ? found[1] : null;
};
const app = read('app.wxss');

test('开桌只登记自己，详情页不再提供手动添加牌友的入口', () => {
  const createJs = read('pages/create/create.js');
  const createWxml = read('pages/create/create.wxml');
  const detailJs = read('pages/detail/detail.js');
  const detailWxml = read('pages/detail/detail.wxml');
  const detailWxss = read('pages/detail/detail.wxss');

  assert.doesNotMatch(createJs, /names\s*:/, 'create page must not carry a player-name array');
  assert.doesNotMatch(createJs, /player\s*\(/, 'create page must not have a player() handler');
  assert.doesNotMatch(createWxml, /data-index/, 'create page must not render per-seat name inputs');
  assert.match(createJs, /ledger\.create\(\{name:this\.data\.name,nickname:this\.data\.nickname\}\)/, 'create passes only table name and nickname');

  for (const handler of ['addFriend', 'friendInput', 'confirmFriend', 'closeFriend']) {
    assert.doesNotMatch(detailJs, new RegExp(handler + '\\s*\\('), 'detail must not keep ' + handler);
    assert.doesNotMatch(detailWxml, new RegExp('="' + handler + '"'), 'detail must not bind ' + handler);
  }
  assert.doesNotMatch(detailWxml, /\badding\b/, 'the removed add-player dialog must not linger in the markup');
  assert.match(detailWxml, /class="add-entry-hint"/, 'empty seats explain the room-code path instead of a button');
  assert.ok(rule(detailWxss, '.add-entry-hint'), 'add-entry-hint needs its own style');
  assert.equal(rule(detailWxss, '.add-entry'), null, 'the old add-player button style is gone');
});

test('记分页的取消与确定并排，且确定在右', () => {
  const wxml = read('pages/score/score.wxml');
  const wxss = read('pages/score/score.wxss');
  const actions = rule(wxss, '.score-actions');
  assert.ok(actions, '.score-actions must be styled');
  assert.doesNotMatch(actions, /flex-direction\s*:\s*column/, 'the two buttons must sit side by side');
  assert.match(actions, /display\s*:\s*flex/);
  assert.match(actions, /gap\s*:/, 'the horizontal pair needs a gap');
  assert.doesNotMatch(actions, /max-width/, 'the old narrow vertical stack width is gone');

  const row = wxml.match(/<view class="score-actions">([\s\S]*?)<\/view>/);
  assert.ok(row, 'score actions row must exist');
  const cancel = row[1].indexOf('bindtap="cancel"');
  const save = row[1].indexOf('bindtap="saveRound"');
  assert.ok(cancel >= 0 && save >= 0, 'both buttons stay in the row');
  assert.ok(cancel < save, 'cancel sits left of confirm');
});

test('数据分析页的年份/月份选择器文字与箭头同轴对齐', () => {
  const wxml = read('pages/analysis/analysis.wxml');
  const wxss = read('pages/analysis/analysis.wxss');

  assert.equal((wxml.match(/class="period-value"/g) || []).length, 2, 'both pickers use the shared value row');
  assert.equal((wxml.match(/class="period-arrow"><\/view>/g) || []).length, 2, 'both pickers use the same drawn arrow');
  assert.doesNotMatch(wxml, /⌄/, 'the text glyph arrow is replaced by a drawn chevron');

  const value = rule(wxss, '.period-value');
  assert.match(value, /align-items\s*:\s*center/, 'value text and arrow share a vertical axis');
  assert.match(value, /line-height\s*:\s*1/, 'the value text must not add glyph leading');
  const arrow = rule(wxss, '.period-arrow');
  assert.match(arrow, /border-right/, 'the chevron is drawn with borders');
  assert.match(arrow, /transform\s*:\s*rotate\(45deg\)/, 'the chevron is a rotated corner');
  assert.doesNotMatch(arrow, /font-size/, 'the arrow no longer depends on font metrics');
});

test('数据分析页六个数据块共用同一套背景、内边距与高度', () => {
  const wxml = read('pages/analysis/analysis.wxml');
  const wxss = read('pages/analysis/analysis.wxss');

  const grid = wxml.match(/<view class="stat-grid">([\s\S]*?)<\/view>\s*<view class="section-head section">/);
  assert.ok(grid, 'stat grid must exist');
  assert.equal((grid[1].match(/class="stat-label"/g) || []).length, 12, 'six blocks, two labels each');
  assert.equal((grid[1].match(/class="stat-link"/g) || []).length, 2, 'two of the six blocks are tappable');

  const shared = rule(wxss, '.stat-grid>view,.stat-grid>.stat-link');
  assert.ok(shared, 'plain blocks and tappable blocks must share one rule');
  assert.match(shared, /padding\s*:\s*0 34rpx/, 'identical horizontal padding keeps the middle column aligned');
  assert.match(shared, /min-height\s*:/, 'identical height keeps the two rows even');
  assert.match(shared, /background\s*:\s*transparent/, 'no block paints its own background');
  assert.match(shared, /justify-content\s*:\s*center/, 'all six centre their content the same way');

  const link = rule(wxss, '.stat-grid .stat-link');
  assert.doesNotMatch(link, /padding\s*:/, 'the tappable blocks must not override the shared padding');
  assert.doesNotMatch(link, /min-height/, 'the tappable blocks must not override the shared height');
  assert.equal(rule(wxss, '.stat-grid>view'), null, 'plain blocks have no separate rule to drift from');
});

test('历史页的自定义日期选择器在两个字段间完全对齐', () => {
  const wxml = read('pages/history/history.wxml');
  const wxss = read('pages/history/history.wxss');

  assert.equal((wxml.match(/class="date-field"/g) || []).length, 2, 'start and end share one field wrapper');
  assert.equal((wxml.match(/class="date-value"/g) || []).length, 2, 'start and end share one value box');
  assert.equal((wxml.match(/class="date-arrow"><\/view>/g) || []).length, 2, 'start and end share one drawn arrow');
  assert.doesNotMatch(wxml, /▾/, 'the text glyph arrow is replaced by a drawn chevron');
  assert.doesNotMatch(wxml, /class="input">\{\{startDate/, 'the date field no longer reuses the generic input box');

  const field = rule(wxss, '.date-panel>.date-field');
  assert.match(field, /flex\s*:\s*1/, 'both fields split the row evenly');
  const label = rule(wxss, '.date-label');
  assert.match(label, /display\s*:\s*block/, 'labels occupy their own line');
  assert.match(label, /margin-bottom/, 'label to box spacing is shared');
  const value = rule(wxss, '.date-value');
  assert.match(value, /align-items\s*:\s*center/, 'date text and arrow share a vertical axis');
  assert.match(value, /height\s*:\s*90rpx/, 'both boxes are the same fixed height');
  assert.match(value, /justify-content\s*:\s*space-between/, 'the arrow always sits at the right edge');
  assert.match(rule(wxss, '.date-arrow'), /transform\s*:\s*rotate\(45deg\)/, 'the arrow is a rotated corner');
  assert.match(wxss, /\.date-field picker\{display:block;width:100%\}/, 'the picker fills its field');
});

test('开一桌直达创建页，中间入口页已移除', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  assert.equal(manifest.pages.includes('pages/new/new'), false, 'app.json 不再注册开桌入口页');
  assert.equal(fs.existsSync(path.join(root, 'pages/new')), false, '开桌入口页目录已删除');
  assert.equal(manifest.pages.length, 13, '页面数由 14 降为 13');

  for (const name of ['index', 'detail']) {
    const js = read('pages/' + name + '/' + name + '.js');
    assert.doesNotMatch(js, /pages\/new\/new/, name + ' 不再指向已删除的入口页');
    assert.match(js, /navigateTo\(\{ ?url: ?['"]\/pages\/create\/create['"]/, name + ' 的「开一桌」直接打开创建页');
  }
  // 中间页原有的「输入房间号 + 码图」在加入页已具备，删页不丢功能。
  assert.match(read('pages/index/index.js'), /joinRoom\(\)\{wx\.navigateTo\(\{url:'\/pages\/join\/join'\}\)/, '大厅仍有加入入口');
  const join = read('pages/join/join.wxml');
  assert.match(join, /maxlength="6"/, '加入页仍可输入 6 位房间号');
  assert.match(join, /src="\{\{codeImage\}\}"/, '加入页展示真实房间小程序码');
  assert.doesNotMatch(join, /minicode-placeholder/, '不再用占位图');
});

test('全站无数据提示共用一套排版', () => {
  const empty = rule(app, '.empty');
  assert.ok(empty, '.empty must be defined once in app.wxss');
  assert.match(empty, /display\s*:\s*flex/, 'empty states centre their content as a block');
  assert.match(empty, /flex-direction\s*:\s*column/);
  assert.match(empty, /align-items\s*:\s*center/, 'every empty state centres horizontally');
  assert.match(empty, /justify-content\s*:\s*center/, 'every empty state centres vertically');
  assert.match(empty, /text-align\s*:\s*center/);
  assert.match(empty, /padding\s*:\s*72rpx 40rpx/, 'one padding scale everywhere');
  assert.match(empty, /min-height\s*:\s*240rpx/, 'one minimum height everywhere');
  assert.match(empty, /font-size\s*:\s*23rpx/, 'one body size everywhere');
  assert.match(empty, /color\s*:\s*#93a384/, 'one body colour everywhere');
  assert.match(empty, /line-height\s*:\s*1\.9/, 'one line height everywhere');

  assert.match(rule(app, '.empty-title'), /font-size\s*:\s*27rpx/, 'the optional headline has one size');
  assert.match(rule(app, '.empty-mark'), /margin-bottom/, 'the optional seal mark is shared, not page specific');
  assert.match(rule(app, '.empty-tall'), /min-height\s*:\s*480rpx/, 'the tall variant only changes height');

  // 加载态和空态用同一套字号/颜色，切页时文字不会跳动。
  const loading = rule(app, '.list-loading');
  assert.match(loading, /font-size\s*:\s*23rpx/);
  assert.match(loading, /color\s*:\s*#93a384/);
  assert.match(loading, /min-height\s*:\s*240rpx/);

  for (const page of ['index', 'history', 'analysis', 'games', 'friends', 'companion', 'players', 'score', 'share', 'detail']) {
    const wxml = read('pages/' + page + '/' + page + '.wxml');
    assert.doesNotMatch(wxml, /class="board-empty"/, page + ' must not keep a bespoke empty state');
    assert.doesNotMatch(wxml, /class="empty"\s+style=/, page + ' must not inline empty-state spacing');
  }

  for (const page of ['share', 'analysis', 'history', 'detail', 'score', 'index']) {
    const wxss = fs.existsSync(path.join(root, 'pages/' + page + '/' + page + '.wxss')) ? read('pages/' + page + '/' + page + '.wxss') : '';
    const own = rule(wxss, '.empty');
    assert.equal(own, null, page + ' must inherit .empty instead of redefining it');
  }
});
