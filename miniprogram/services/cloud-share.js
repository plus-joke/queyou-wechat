// 分享快照存储：写入一条只读快照，好友凭 shareId 查看。
// 集合权限需设为「所有人可读、仅创建者可写」，这样好友能读、不能改。
const COLLECTION = 'queyou_share';
const TTL_DAYS = 30;

function db() {
  if (!wx.cloud) throw new Error('云开发未初始化，无法创建分享');
  return wx.cloud.database();
}

function collection() {
  return db().collection(COLLECTION);
}

// 只保留公开字段，避免把 openid、头像本地路径等隐私带进分享。
function publicRoom(room, profile) {
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    status: room.status,
    createdAt: room.createdAt,
    endedAt: room.endedAt || null,
    multiplier: room.multiplier || 1,
    tableFee: room.tableFee || { mode: 'none', total: 0 },
    feeRecord: room.feeRecord || null,
    players: (room.players || []).filter((p) => p.name).map((p) => ({ id: p.id, name: p.name, color: p.color, avatar: p.avatar || '' })),
    records: (room.records || []).map((t) => ({
      id: t.id, at: t.at, note: t.note || '', playerIds: t.playerIds || Object.keys(t.scores || {}),
      scores: t.scores, tableFee: t.tableFee || null
    })),
    lineupChanges: room.lineupChanges || [],
    activePlayerIds: room.activePlayerIds || []
  };
}

async function createGame(room, profile) {
  const now = Date.now();
  const data = {
    type: 'game',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    owner: { id: profile.id, name: profile.name },
    room: publicRoom(room, profile)
  };
  try {
    const res = await collection().add({ data });
    return res._id;
  } catch (e) {
    throw new Error('创建分享失败：' + (e && e.message ? e.message : '请检查网络与集合权限'));
  }
}

async function getGame(id) {
  if (!id) throw new Error('分享链接不完整');
  let res;
  try {
    res = await collection().doc(id).get();
  } catch (e) {
    throw new Error('读取分享失败：' + (e && e.message ? e.message : '请检查网络'));
  }
  const data = res && res.data;
  if (!data || data.type !== 'game' || !data.room) throw new Error('分享内容不存在或已被删除');
  if (data.expiresAt && Date.parse(data.expiresAt) < Date.now()) throw new Error('分享已过期，请让朋友重新分享');
  return data;
}

// ---- 按房间号反查邀请 ----
// 数据按 openid 隔离，好友只输 6 位房间号是查不到别人牌桌的。
// 所以邀请时把快照按「房间号」写一份到公共集合，好友输入房间号即可反查到邀请并写入自己本地。
const INVITE_PREFIX = 'invite-';

function inviteId(code) {
  return INVITE_PREFIX + String(code || '');
}

async function publishInvite(invitation, profile) {
  const room = invitation && invitation.room;
  const code = String((room && room.code) || '');
  if (!room || !/^\d{6}$/.test(code)) return '';
  const now = Date.now();
  const data = {
    type: 'invite',
    code,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    owner: { id: (profile && profile.id) || '', name: (profile && profile.name) || '' },
    invitation
  };
  const id = inviteId(code);
  try {
    await collection().doc(id).set({ data });
    return id;
  } catch (e) {
    // 房间号被其他账号占用（6 位号撞车）时退化为新增，至少分享卡片仍然可用。
    try {
      const res = await collection().add({ data });
      return res._id;
    } catch (err) {
      return '';
    }
  }
}

async function findInvite(code) {
  const value = String(code || '');
  if (!/^\d{6}$/.test(value)) return null;
  let res;
  try {
    res = await collection().where({ type: 'invite', code: value }).limit(1).get();
  } catch (e) {
    // 集合未创建或权限不足时静默降级，不影响本地已有的流程。
    return null;
  }
  const doc = res && res.data && res.data[0];
  if (!doc || !doc.invitation || !doc.invitation.room) return null;
  if (doc.expiresAt && Date.parse(doc.expiresAt) < Date.now()) return null;
  if (doc.invitation.room.status && doc.invitation.room.status !== 'active') return null;
  return doc.invitation;
}

async function retireInvite(code) {
  const value = String(code || '');
  if (!/^\d{6}$/.test(value)) return;
  try {
    await collection().doc(inviteId(value)).remove();
  } catch (e) {
    // 删除失败不影响本地收盘
  }
}

module.exports = { COLLECTION, TTL_DAYS, publicRoom, createGame, getGame, publishInvite, findInvite, retireInvite };
