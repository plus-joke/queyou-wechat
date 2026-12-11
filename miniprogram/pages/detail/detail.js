const core = require("../../core/ledger");
const ledger = require("../../services/ledger");
const cloudShare = require("../../services/cloud-share");
const share = require("../../utils/share");
const view = require("../../utils/ledger-view");
const { drawTrend } = require("../../utils/chart");
Page({
 ...require('../../utils/code-preview'),
  data: { codeExpanded:false,room:null, host:true, error:'', busy:false, invite:false, closing:false, multiplier:'1',feeMode:'none',feeTotal:'', settlement:[],settlementError:'', legend:[], showTrend:false,trendError:'',trendLoading:false, shareGame:false, shareId:'', shareTitle:'', shareBusy:false },
  onLoad(options = {}) {
    this.id = options.id;
    // 朋友圈 / 转发落地到本页却没有牌桌 id 时，带回首页（带房间号则自动查桌入座），避免死路。
    if (!this.id) wx.reLaunch({ url: '/pages/index/index' + (options.room ? '?room=' + encodeURIComponent(options.room) : '') });
  },
  onShow() {
    return this.refresh();
  },
  async refresh(silent) {
    if (!this.id) return;
    silent = silent === true;
    try {
      const s = await ledger.load(), r = await ledger.get(this.id);
      this.profile = s.profile;
      this.raw = r;
      const room=view.room(r,s.profile);
      this.setData({room, canScore:room.status==='active'&&core.currentPlayers(r).filter(p=>p.name).length===4, canUndo:r.records.length>0,canAdd:core.currentPlayers(r).some(p=>!p.name),participants:room.players.filter(p=>p.name),tableWidth:room.players.filter(p=>p.name).length>4?(110+room.players.filter(p=>p.name).length*150)+'rpx':'100%',error:silent?this.data.error:''},()=>{if(this.data.showTrend)this.draw();});
      this.invitation = r.status === "active" ? await ledger.invite(this.id) : null;
      // 牌桌进行中就把邀请快照按房间号写进公共集合，这样牌友只报房间号也能查到。
      if (this.invitation) cloudShare.publishInvite(this.invitation, this.profile).catch(() => {});
    } catch (e) {
      if (!silent) this.setData({ error: e.message });
    }
  },
  managePlayers(){wx.navigateTo({url:'/pages/players/players?id='+this.id});},
  score(){if(!this.data.canScore){wx.showToast({title:'请先凑齐本局四位牌友',icon:'none'});return;}wx.navigateTo({url:'/pages/score/score?id='+this.id});},
  playerAvatarError(e){const i=this.data.participants.findIndex(p=>p.id===e.currentTarget.dataset.id);if(i>=0)this.setData({['participants['+i+'].avatar']:''});},
  toggleTrend(){this.trendToken=(this.trendToken||0)+1;this.setData({showTrend:!this.data.showTrend,trendError:''},()=>{if(this.data.showTrend)this.draw();});},
  undo() {
    const r = this.raw, t = r.records[r.records.length - 1];
    if (!t) return;
    wx.showModal({ title: "\u64A4\u9500\u4E0A\u4E00\u5C40\u8BB0\u5206\uFF1F", content: "\u5C06\u64A4\u9500\u672C\u5C40\u6240\u6709\u73A9\u5BB6\u7684\u8F93\u8D62\u5206\uFF0C\u7D2F\u8BA1\u5206\u6570\u4E00\u5E76\u6062\u590D\u3002", success: async (result) => {
      if (!result.confirm) return;
      try {
        await ledger.mutate(this.id, "undo", { recordId: t.id });
        await this.refresh();
      } catch (e) {
        this.setData({ error: e.message });
      }
    } });
  },
  finish(){if(this.raw.status!=='active')return;this.closeInvite();cloudShare.retireInvite(this.raw.code);this.setData({closing:true,invite:false,multiplier:'1',feeMode:this.raw.tableFee?this.raw.tableFee.mode:'none',feeTotal:this.raw.tableFee&&this.raw.tableFee.mode==='aa'?String(this.raw.tableFee.total):'',settlementError:'',error:''});this.previewSettlement();},
  multiplierInput(e){this.setData({multiplier:e.detail.value});this.previewSettlement();},
  multiplierPick(e){this.setData({multiplier:String(e.currentTarget.dataset.value)});this.previewSettlement();},
  feeMode(e){this.setData({feeMode:e.currentTarget.dataset.value});this.previewSettlement();},
  feeInput(e){this.setData({feeTotal:e.detail.value});this.previewSettlement();},
  previewSettlement(){try{const multiplier=core.multiplier(this.data.multiplier),fee=core.splitFee(this.raw.players,{mode:this.data.feeMode,total:this.data.feeTotal});const settlement=this.raw.players.filter(p=>p.name).map(p=>({id:p.id,name:p.name,raw:view.signed(view.rawScore(this.raw,p.id)),gross:view.signed(view.rawScore(this.raw,p.id)*multiplier),fee:fee.shares[p.id],final:view.signed(view.rawScore(this.raw,p.id)*multiplier-fee.shares[p.id])}));this.setData({settlement,settlementError:''});}catch(e){this.setData({settlement:[],settlementError:e.message});}},
  closeSettlement(){if(!this.data.busy)this.setData({closing:false,settlementError:''});},
  async confirmSettlement(){if(this.data.busy)return;try{const multiplier=core.multiplier(this.data.multiplier);this.setData({busy:true,settlementError:''});await ledger.mutate(this.id,'finish',{version:this.raw.version,multiplier,tableFee:{mode:this.data.feeMode,total:this.data.feeTotal}});this.setData({closing:false});await this.refresh();wx.showToast({title:'本场已收盘',icon:'success'});}catch(e){this.setData({settlementError:e.message});}finally{this.setData({busy:false});}},
  async invite(){const token=this.inviteToken=(this.inviteToken||0)+1;try{const snapshot=await ledger.invite(this.id);if(token!==this.inviteToken)return;this.invitation=snapshot;this.setData({invite:true,closing:false});cloudShare.publishInvite(snapshot,this.profile).catch(()=>{});}catch(e){if(token===this.inviteToken)this.setData({error:e.message});}},
  closeInvite(){this.inviteToken=(this.inviteToken||0)+1;this.setData({invite:false});},
  // 战绩分享：把牌局快照写入共享集合，链接只带 shareId，避免 URL 超长。
  async openGameShare(){if(this.data.shareBusy)return;if(!this.raw||this.raw.status!=='finished'){wx.showToast({title:'收盘后才可分享战绩',icon:'none'});return;}this.setData({shareBusy:true,error:''});try{const id=await cloudShare.createGame(this.raw,this.profile);this.shareId=id;this.setData({shareGame:true,shareId:id,shareTitle:share.gameTitle(this.raw,this.profile),shareBusy:false});}catch(e){this.setData({shareBusy:false,error:e.message});}},
  closeGameShare(){this.setData({shareGame:false});},
  async copyGameToken(){if(!this.shareId)return;try{await new Promise((resolve,reject)=>wx.setClipboardData({data:share.gameToken(this.shareId),success:resolve,fail:reject}));wx.showToast({title:'口令已复制',icon:'success'});}catch(e){wx.showToast({title:'复制失败，请重试',icon:'none'});}},
  stopEvent(){},
  onHide(){this.closeCode();this.trendToken=(this.trendToken||0)+1;this.closeInvite();this.setData({closing:false});},
  onUnload(){this.inviteToken=(this.inviteToken||0)+1;this.trendToken=(this.trendToken||0)+1;},
  copy() {
    const text = (this.invitation ? share.inviteToken(this.invitation) : this.raw.code);
    wx.setClipboardData({ data: text, fail: () => wx.showToast({ title: "复制失败，请重试", icon: "none" }), success: () => wx.showToast({ title: this.invitation ? '邀请口令已复制，发给牌友粘贴即可' : '房间号已复制', icon: 'none' }) });
  },
  home() {
    wx.switchTab({ url: "/pages/index/index" });
  },
  newRoom() {
    wx.navigateTo({ url: "/pages/create/create" });
  },
  draw(){
    if(!this.raw||!this.data.showTrend)return;
    const token=this.trendToken=(this.trendToken||0)+1,r=core.clone(this.raw);
    this.setData({trendError:'',trendLoading:true,legend:this.data.room.players.filter(p=>p.name).map(p=>({id:p.id,name:p.name,color:p.color,score:p.signed}))},()=>{
      drawTrend(this,r,()=>token===this.trendToken&&this.data.showTrend).then(drawn=>{if(drawn&&token===this.trendToken)this.setData({trendLoading:false});}).catch(e=>{if(token===this.trendToken&&this.data.showTrend)this.setData({trendLoading:false,trendError:e.message||'走势图显示失败，请重试'});});
    });
  },
  retryTrend(){this.draw();},
  onReady(){if(this.data.showTrend)this.draw();},
  onResize(){if(this.data.showTrend)this.setData({},()=>this.draw());},
  onShareAppMessage() {
    if (this.shareId && this.data.shareGame) return { title: this.data.shareTitle, path: share.gamePath(this.shareId) };
    // 只有进行中的牌桌才发邀请；已收盘的牌桌好友打不开，别把对方带到死路。
    if (this.raw && this.raw.status === 'active') return { title: share.inviteTitle(this.raw), path: share.invitePath(this.raw, this.invitation) };
    return share.pageShare('detail');
  },
  onShareTimeline() {
    if (this.shareId && this.data.shareGame) return { title: this.data.shareTitle, query: 'share=' + encodeURIComponent(this.shareId) };
    if (!this.raw || this.raw.status !== 'active') return share.pageTimeline('detail');
    return { title: share.inviteTitle(this.raw), query: 'room=' + encodeURIComponent(this.raw.code) };
  }
});
