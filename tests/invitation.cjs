const nativeFiles=require('../scripts/test-files.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const invitation=require('../miniprogram/utils/invitation');
const core=require('../miniprogram/core/ledger');
const seed=require('../miniprogram/mock/ledger.json');
const clone=x=>JSON.parse(JSON.stringify(x));
const state=core.hydrate(seed);
const snapshot=core.invite(state,state.rooms[0].id);
test('portable QR, room codes and native-share paths decode; unrelated and damaged codes are rejected',()=>{
 const payload=invitation.encode(snapshot);assert.deepEqual(invitation.parse(payload),{code:snapshot.room.code,invite:snapshot});
 assert.deepEqual(invitation.parse(' 202688 '),{code:'202688'});assert.deepEqual(invitation.parse('queyou-local:202688'),{code:'202688'});
 for(const path of ['/pages/join/join?code=202688','pages/index/index?room=202688','pages/index/index?scene=202688'])assert.equal(invitation.parse(path).code,'202688');
 assert.deepEqual(invitation.parse('pages/index/index?room='+snapshot.room.code+'&invite='+encodeURIComponent(JSON.stringify(snapshot))).invite,snapshot);
 for(const value of ['',null,'12345','other-code','queyou-invite:{','queyou-invite:null','queyou-invite:{}','pages/index/index?room=202688&invite=%zz'])assert.throws(()=>invitation.parse(value),/邀请|未识别/);
});
test('scanner cancellation, failure, invalid snapshots and unsupported environment preserve local data',async()=>{
 const storage=new Map();global.wx={getFileSystemManager:nativeFiles,getStorageSync:k=>storage.has(k)?clone(storage.get(k)):'',setStorageSync:(k,v)=>storage.set(k,clone(v))};
 const ledger=require('../miniprogram/services/ledger');const before=await ledger.exportData();
 await assert.rejects(invitation.scan(),/手动输入/);
 wx.scanCode=o=>o.fail({errMsg:'scanCode:fail cancel'});assert.equal(await invitation.scan(),null);
 wx.scanCode=o=>o.fail({errMsg:'permission denied'});await assert.rejects(invitation.scan(),/扫码失败/);
 wx.scanCode=o=>o.success({result:'other-code'});await assert.rejects(invitation.scan(),/未识别/);
 const invalid=clone(snapshot);invalid.room.players=[];wx.scanCode=o=>o.success({result:invitation.encode(invalid)});await assert.rejects(invitation.scan());assert.deepEqual(await ledger.exportData(),before);
 const fresh=clone(snapshot);fresh.room.id+='-scan';fresh.room.code='456789';wx.scanCode=o=>o.success({result:invitation.encode(fresh)});assert.equal(await invitation.scan(),'456789');assert.equal((await ledger.lookup('456789')).code,'456789');
 wx.scanCode=o=>o.success({path:'pages/index/index?scene=202688',result:''});assert.equal(await invitation.scan(),'202688');
});
