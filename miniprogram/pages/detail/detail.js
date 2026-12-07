const core = require("../../core/ledger");
const ledger = require("../../services/ledger");
const view = require("../../utils/ledger-view");
const { drawTrend } = require("../../utils/chart");
Page({
 ...require('../../utils/code-preview'),
  data: { codeExpanded:false,room:null, host:true, error:'', busy:false, invite:false, closing:false, multiplier:'1',feeMode:'none',feeTotal:'', settlement:[],settlementError:'', legend:[], showTrend:false,trendError:'',trendLoading:false, adding:false, seats:[], seatIndex:0, friendName:'' },
  onLoad(options) {
    this.id = options.id;
  },
  onShow() {
    return this.refresh();
  },
  async refresh(silent) {
    silent = silent === true;
    try {
      const s = await ledger.load(), r = await ledger.get(this.id);
      this.profile = s.profile;
      this.raw = r;
      const room=view.room(r,s.profile);
      this.setData({room, canScore:room.status==='active'&&core.currentPlayers(r).filter(p=>p.name).length===4, canUndo:r.records.length>0,canAdd:core.currentPlayers(r).some(p=>!p.name),participants:room.players.filter(p=>p.name),tableWidth:room.players.filter(p=>p.name).length>4?(110+room.players.filter(p=>p.name).length*150)+'rpx':'100%',error:silent?this.data.error:''},()=>{if(this.data.showTrend)this.draw();});
      this.invitation = r.status === "active" ? await ledger.invite(this.id) : null;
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
  finish(){if(this.raw.status!=='active')return;this.closeInvite();this.setData({closing:true,invite:false,adding:false,multiplier:'1',feeMode:this.raw.tableFee?this.raw.tableFee.mode:'none',feeTotal:this.raw.tableFee&&this.raw.tableFee.mode==='aa'?String(this.raw.tableFee.total):'',settlementError:'',error:''});this.previewSettlement();},
  multiplierInput(e){this.setData({multiplier:e.detail.value});this.previewSettlement();},
  multiplierPick(e){this.setData({multiplier:String(e.currentTarget.dataset.value)});this.previewSettlement();},
  feeMode(e){this.setData({feeMode:e.currentTarget.dataset.value});this.previewSettlement();},
  feeInput(e){this.setData({feeTotal:e.detail.value});this.previewSettlement();},
  previewSettlement(){try{const multiplier=core.multiplier(this.data.multiplier),fee=core.splitFee(this.raw.players,{mode:this.data.feeMode,total:this.data.feeTotal});const settlement=this.raw.players.filter(p=>p.name).map(p=>({id:p.id,name:p.name,raw:view.signed(view.rawScore(this.raw,p.id)),gross:view.signed(view.rawScore(this.raw,p.id)*multiplier),fee:fee.shares[p.id],final:view.signed(view.rawScore(this.raw,p.id)*multiplier-fee.shares[p.id])}));this.setData({settlement,settlementError:''});}catch(e){this.setData({settlement:[],settlementError:e.message});}},
  closeSettlement(){if(!this.data.busy)this.setData({closing:false,settlementError:''});},
  async confirmSettlement(){if(this.data.busy)return;try{const multiplier=core.multiplier(this.data.multiplier);this.setData({busy:true,settlementError:''});await ledger.mutate(this.id,'finish',{version:this.raw.version,multiplier,tableFee:{mode:this.data.feeMode,total:this.data.feeTotal}});this.setData({closing:false});await this.refresh();wx.showToast({title:'本场已收盘',icon:'success'});}catch(e){this.setData({settlementError:e.message});}finally{this.setData({busy:false});}},
  async invite(){const token=this.inviteToken=(this.inviteToken||0)+1;try{const snapshot=await ledger.invite(this.id);if(token!==this.inviteToken)return;this.invitation=snapshot;this.setData({invite:true,adding:false,closing:false});}catch(e){if(token===this.inviteToken)this.setData({error:e.message});}},
  closeInvite(){this.inviteToken=(this.inviteToken||0)+1;this.setData({invite:false});},
  stopEvent(){},
  onHide(){this.closeCode();this.trendToken=(this.trendToken||0)+1;this.closeInvite();this.setData({adding:false,closing:false});},
  onUnload(){this.inviteToken=(this.inviteToken||0)+1;this.trendToken=(this.trendToken||0)+1;},
  copy() {
    wx.setClipboardData({ fail: () => wx.showToast({ title: "\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5", icon: "none" }), data: "\u96C0\u53CB\u8BB0 \xB7 " + this.raw.name + "\uFF0C\u672C\u5730\u623F\u95F4\u53F7\uFF1A" + this.raw.code + "\u3002\u672C\u5730\u4F53\u9A8C\uFF0C\u5404\u8BBE\u5907\u72EC\u7ACB\u4FDD\u5B58\u3002" });
  },
  addFriend() {
    const seats = core.currentPlayers(this.raw).filter((p) => !p.name);
    if (!seats.length) {
      wx.showToast({ title: "\u56DB\u4F4D\u724C\u53CB\u5DF2\u5230\u9F50", icon: "none" });
      return;
    }
    this.closeInvite();
    this.setData({ adding:true,closing:false,seats,seatIndex:0,friendName:"",error:"" });
  },
  friendInput(e) {
    this.setData({ friendName: e.detail.value });
  },
  closeFriend() {
    this.setData({ adding: false });
  },
  async confirmFriend() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: "" });
    try {
      const p = this.data.seats[this.data.seatIndex];
      await ledger.mutate(this.id, "player", { seatId: p.id, name: this.data.friendName });
      this.setData({ adding: false });
      await this.refresh();
      wx.showToast({ title: "\u724C\u53CB\u5DF2\u5165\u5EA7", icon: "success" });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
  home() {
    wx.switchTab({ url: "/pages/index/index" });
  },
  newRoom() {
    wx.navigateTo({ url: "/pages/new/new" });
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
    return { title: (this.raw ? this.raw.name : "\u96C0\u53CB\u8BB0") + " \xB7 \u724C\u53CB\u558A\u4F60\u5165\u5EA7\u5566", path: "/pages/index/index?room=" + (this.raw ? this.raw.code : "") + (this.invitation ? "&invite=" + encodeURIComponent(JSON.stringify(this.invitation)) : "") };
  }
});
