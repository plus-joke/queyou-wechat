const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
Page({
 ...require('../../utils/code-preview'),
 data:{codeExpanded:false,code:'',name:'',initial:'雀',avatar:'',room:null,seatId:'',busy:false,error:'',local:true,displayRoom:null},
 async onLoad(options={}){try{const entry=require('../../utils/invitation').entry(options);if(options.invite)await ledger.receive(require('../../utils/invitation').payload(options.invite));await this.loadProfile();this.setData({code:entry.code||''});if(entry.code){await this.lookup();if(entry.auto&&this.data.room&&!this.data.error)await this.join();}}catch(e){this.setData({error:e.message||'邀请内容不正确'});}},
 onShow(){return this.loadProfile();},
 onHide(){this.closeCode();},
 async loadProfile(){try{const s=await ledger.load();this.setData({displayRoom:view.latest(s.rooms),avatar:s.profile.avatar||'',...(!this.customName?{name:s.profile.name,initial:s.profile.name.slice(0,1)}:{})});}catch(e){this.setData({error:e.message});}},
 input(e){const field=e.currentTarget.dataset.field;if(field==='name')this.customName=true;this.setData({[field]:e.detail.value,error:'',...(field==='code'?{room:null,seatId:''}:field==='name'?{initial:e.detail.value.slice(0,1)}:{})});},
 changeRoom(){this.setData({room:null,seatId:'',error:''});},
 async example(){if(this.data.busy)return;this.setData({code:'202688',room:null,seatId:''});await this.lookup();},
 async lookup(){if(this.data.busy)return;this.setData({busy:true,error:'',room:null,seatId:''});try{if(!/^\d{6}$/.test(this.data.code))throw new Error('请输入 6 位房间号');const s=await ledger.load();if(!this.customName)this.setData({name:s.profile.name,initial:s.profile.name.slice(0,1),avatar:s.profile.avatar||''});const existing=s.rooms.find(r=>r.code===this.data.code);if(existing){wx.redirectTo({url:'/pages/detail/detail?id='+existing.id});return;}const room=await ledger.lookup(this.data.code),free=room.players.find(p=>!p.occupied);if(!free)throw new Error('这桌玩家已满，换一桌试试吧');this.setData({room,seatId:free.id});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 async join(){if(this.data.busy)return;this.setData({busy:true,error:''});try{if(!this.data.name.trim())throw new Error('请填写我的昵称');const r=await ledger.join(this.data.code,this.data.seatId,this.data.name);wx.redirectTo({url:'/pages/detail/detail?id='+r.id});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 avatarError(){this.setData({avatar:''});},
 profile(){wx.switchTab({url:'/pages/me/me'});}
});
