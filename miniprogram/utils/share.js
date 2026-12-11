// 分享文案、落地路径与口令的统一构造，避免各页面各写一套。
const core = require('../core/ledger');
const view = require('../utils/ledger-view');

const SHARE_TOKEN_PREFIX = 'queyou-share:';
const INVITE_TOKEN_PREFIX = 'queyou-invite:';

function gameTitle(room, profile) {
  const r = view.room(room, profile);
  const who = profile && profile.name ? profile.name + ' 的' : '';
  return '雀友记 · ' + who + '「' + r.name + '」' + r.count + ' 局，我 ' + r.mySigned + ' 分';
}

function inviteTitle(room) {
  return (room ? room.name : '雀友记') + ' · 牌友喊你入座啦';
}

function gamePath(shareId) {
  return '/pages/share/share?id=' + encodeURIComponent(shareId);
}

// 牌桌在云端共享，分享链接只要带房间号，不再把整份邀请 JSON 塞进 URL。
function invitePath(room) {
  return '/pages/index/index?room=' + encodeURIComponent(room.code);
}

// 复制给牌友的内容：能直接看懂、能直接照着操作，不是一串 JSON。
function inviteText(room, profile) {
  if (!room) return '';
  const who = room.hostName ? room.hostName + ' 的' : '';
  const seats = (room.players || []).filter((p) => p.name).length;
  return [
    '雀友记 · ' + who + '「' + room.name + '」',
    '房间号 ' + room.code + '（已入座 ' + seats + '/4）',
    '打开雀友记小程序 → 加入牌桌 → 输入房间号 ' + room.code + ' 即可入座'
  ].join('\n');
}

function inviteToken(invitation) {
  return INVITE_TOKEN_PREFIX + JSON.stringify(invitation);
}

function gameToken(shareId) {
  return SHARE_TOKEN_PREFIX + shareId;
}

function parseToken(text) {
  const value = String(text || '').trim();
  if (value.startsWith(SHARE_TOKEN_PREFIX)) {
    const id = value.slice(SHARE_TOKEN_PREFIX.length).trim();
    if (!id) throw new Error('战绩口令不完整');
    return { type: 'game', shareId: id };
  }
  if (value.startsWith(INVITE_TOKEN_PREFIX)) {
    let invite;
    try { invite = JSON.parse(value.slice(INVITE_TOKEN_PREFIX.length)); } catch (e) { throw new Error('邀请口令内容不完整'); }
    if (!invite || invite.kind !== 'queyou-local-invite' || invite.version !== 1 || !invite.room) throw new Error('邀请口令内容不正确');
    return { type: 'invite', code: invite.room.code, invite };
  }
  if (/^\d{6}$/.test(value)) return { type: 'code', code: value };
  // 允许直接粘贴朋友发来的整段文字，只要里面有 6 位房间号。
  const found = value.match(/(?:^|\D)(\d{6})(?:\D|$)/);
  if (found) return { type: 'code', code: found[1] };
  throw new Error('未识别的口令，请粘贴完整的雀友记分享口令');
}

function summary(room, profile) {
  const r = view.room(room, profile);
  return {
    name: r.name, code: r.code, date: r.date, count: r.count,
    mySigned: r.mySigned, feeTotal: r.feeTotal,
    players: r.players.map((p) => ({ name: p.name, signed: p.signed, tone: p.tone }))
  };
}

// ---- 页面级转发 ----
// 除「牌桌邀请」和「战绩复盘」外，页面内容都只属于分享者本人（云端按 openid 隔离）。
// 收件人打开原页面只会看到空白或「没有找到」，所以这些页面统一落地首页，
// 只把标题做成与所在页面对应的文案，保证右上角「转发」可用且不会把好友带到死路。
const HOME_PATH = '/pages/index/index';

const PAGE_TITLES = {
  index: '雀友记 · 三五好友，一桌好时光',
  history: '雀友记 · 把每次相聚，收进记忆里',
  analysis: '雀友记 · 看看最近的手气',
  me: '雀友记 · 小记输赢，大享相聚',
  join: '雀友记 · 牌友喊你入座啦',
  create: '雀友记 · 开一桌新的',
  score: '雀友记 · 逐人记输赢',
  detail: '雀友记 · 这一桌的输赢',
  share: '雀友记 · 战绩复盘',
  games: '雀友记 · 一起打过的牌局',
  friends: '雀友记 · 常聚的牌友',
  players: '雀友记 · 换人管理',
  companion: '雀友记 · 和牌友的战绩'
};

function titleOf(name) {
  return PAGE_TITLES[name] || '雀友记 · 小记输赢，大享相聚';
}

function pageShare(name) {
  return { title: titleOf(name), path: HOME_PATH };
}

function pageTimeline(name) {
  return { title: titleOf(name) };
}

module.exports = { SHARE_TOKEN_PREFIX, INVITE_TOKEN_PREFIX, gameTitle, inviteTitle, gamePath, invitePath, inviteText, inviteToken, gameToken, parseToken, summary, HOME_PATH, PAGE_TITLES, titleOf, pageShare, pageTimeline };
