const ledger=require('../../services/ledger');const view=require('../../utils/ledger-view');const invitation=require('../../utils/invitation');const share=require('../../utils/share');
Page({
 data:{rooms:[],history:[],profile:{name:'雀友'},mode:'',error:''},
 async onLoad(options={}){
  // 首屏先用本地快照秒出，不等云端往返；随后 refresh 会拉新数据覆盖。
  const cached=ledger.snapshot();
  if(cached)this.render(cached);
  try{await this.dispatch(options);}catch(e){wx.showToast({title:e.message||'邀请内容不正确',icon:'none'});}
 },
 async dispatch(options={}){
  // 朋友圈分享只能落地首页，这里把 shareId / room / 口令统一分流。
  if(options.share){wx.navigateTo({url:share.gamePath(options.share)});return;}
  if(options.token){await this.openToken(options.token);return;}
  const entry=invitation.entry(options);
  if(options.invite)await ledger.receive(invitation.payload(options.invite));
  if(entry.code)wx.navigateTo({url:'/pages/join/join?code='+entry.code+(entry.auto?'&auto=1':'')});
 },
 async openToken(text){
  const parsed=share.parseToken(text);
  if(parsed.type==='game'){wx.navigateTo({url:share.gamePath(parsed.shareId)});return;}
  if(parsed.type==='invite')await ledger.receive(parsed.invite);
  wx.navigateTo({url:'/pages/join/join?code='+parsed.code+'&auto=1'});
 },
 onShow(){this.refresh();},
 render(s){const latest=view.latest(s.rooms);this.setData({profile:s.profile,rooms:latest?[view.room(latest,s.profile)]:[],history:s.history.slice(0,3).map(r=>view.room(r,s.profile)),mode:'云端同步 · 所有操作自动保存',error:''});},
 async refresh(){try{this.render(await ledger.load());}catch(e){this.setData({error:e.message});}},
 newRoom(){wx.navigateTo({url:'/pages/create/create'});},
 joinRoom(){wx.navigateTo({url:'/pages/join/join'});},
 openRoom(e){wx.navigateTo({url:'/pages/detail/detail?id='+e.currentTarget.dataset.id});},
 history(){wx.switchTab({url:'/pages/history/history'});},
 analysis(){wx.switchTab({url:'/pages/analysis/analysis'});},
 onShareAppMessage(){return {title:'雀友记 · 三五好友，一桌好时光',path:'/pages/index/index'};},
 onShareTimeline(){return {title:'雀友记 · 三五好友，一桌好时光'};}
});
