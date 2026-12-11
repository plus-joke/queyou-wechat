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

module.exports = { COLLECTION, TTL_DAYS, publicRoom, createGame, getGame };
