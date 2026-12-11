const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
// 座位三态：空位（入座=添加）、已离桌（要房主换回来）、上桌中。
function state(p){return {state:!p.name?'vacant':p.onTable?'playing':'resting',stateLabel:!p.name?'待添加':p.onTable?'上桌中':'已离桌'};}
Page({onShareAppMessage(){return share.pageShare('join');},onShareTimeline(){return share.pageTimeline('join');},
 ...require('../../utils/code-preview'),
 data:{codeExpanded:false,codeImage:'',codeLoading:false,codeError:'',code:'',name:'',initial:'雀',avatar:'',room:null,seatId:'',busy:false,error:'',local:true,displayRoom:null},
 async onLoad(options={}){try{const entry=require('../../utils/invitation').entry(options);if(options.invite)await ledger.receive(require('../../utils/invitation').payload(options.invite));await this.loadProfile();this.setData({code:entry.code||''});if(entry.code){await this.lookup();if(entry.auto&&this.data.room&&!this.data.error)await this.join();}}catch(e){this.setData({error:e.message||'邀请内容不正确'});}},
 onShow(){return this.loadProfile();},
 onHide(){this.closeCode();},
 async loadProfile(){try{const s=await ledger.load(),displayRoom=view.latest(s.rooms);this.setData({displayRoom,avatar:s.profile.avatar||'',...(!this.customName?{name:s.profile.name,initial:s.profile.name.slice(0,1)}:{})});if(displayRoom&&!this.data.codeImage)this.loadCode(displayRoom.code);}catch(e){this.setData({error:e.message});}},
 input(e){const field=e.currentTarget.dataset.field;if(field==='name')this.customName=true;this.setData({[field]:e.detail.value,error:'',...(field==='code'?{room:null,seatId:''}:field==='name'?{initial:e.detail.value.slice(0,1)}:{})});},
 changeRoom(){this.setData({room:null,seatId:'',error:''});},
 async example(){if(this.data.busy)return;this.setData({code:'202688',room:null,seatId:''});await this.lookup();if(this.data.error)this.setData({error:'示例牌桌仅在本地演示数据中提供；当前数据存于云端，请向朋友索取房间号或分享邀请。'});},
 async lookup(){if(this.data.busy)return;this.setData({busy:true,error:'',room:null,seatId:''});try{if(!/^\d{6}$/.test(this.data.code))throw new Error('请输入 6 位房间号');const s=await ledger.load();if(!this.customName)this.setData({name:s.profile.name,initial:s.profile.name.slice(0,1),avatar:s.profile.avatar||''});const existing=s.rooms.find(r=>r.code===this.data.code);if(existing){wx.redirectTo({url:'/pages/detail/detail?id='+existing.id});return;}const room=await ledger.lookup(this.data.code),free=room.players.find(p=>!p.occupied);if(!free)throw new Error('这桌玩家已满，换一桌试试吧');this.setData({room:{...room,players:room.players.map(p=>({...p,...state(p),chosen:p.id===free.id}))},seatId:free.id});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 async join(){if(this.data.busy)return;this.setData({busy:true,error:''});try{if(!this.data.name.trim())throw new Error('请填写我的昵称');const r=await ledger.join(this.data.code,this.data.seatId,this.data.name);wx.redirectTo({url:'/pages/detail/detail?id='+r.id});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 avatarError(){this.setData({avatar:''});},
 // 粘贴口令：支持邀请口令、战绩口令和纯房间号。
 async pasteToken(){
  if(this.data.busy)return;
  try{
   const res=await new Promise((resolve,reject)=>wx.getClipboardData({success:resolve,fail:reject}));
   const text=String(res.data||'').trim();
   if(!text)throw new Error('剪贴板为空，请先复制朋友发来的口令');
   const parsed=require('../../utils/share').parseToken(text);
   if(parsed.type==='game'){wx.navigateTo({url:'/pages/share/share?id='+encodeURIComponent(parsed.shareId)});return;}
   if(parsed.type==='invite')await ledger.receive(parsed.invite);
   this.setData({code:parsed.code,room:null,seatId:'',error:''});
   await this.lookup();
  }catch(e){const detail=require('../../utils/privacy').describe(e);this.setData({error:detail.scope?'微信拦截了剪贴板读取：请在小程序后台《用户隐私保护指引》中声明「读取你的剪切板」后再试。':detail.message||'口令无法识别'});}
 },
 profile(){wx.switchTab({url:'/pages/me/me'});}
});
