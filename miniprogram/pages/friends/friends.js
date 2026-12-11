const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
const lists=require('../../utils/list-filter');
Page({onShareAppMessage(){return share.pageShare('friends');},
 data:{friends:[],total:0,periodLabel:'全部时间',loading:true,error:''},
 onLoad(options={}){this.options=options;return this.refresh();},
 onShow(){if(this.options)return this.refresh();},
 async refresh(){this.setData({loading:true,error:''});try{const state=await ledger.load(),result=lists.periodRows(state.history,this.options),friends=view.companions(result.rows,state.profile).friends;this.setData({friends,total:friends.length,periodLabel:result.label});}catch(e){this.setData({friends:[],total:0,error:e.message});}finally{this.setData({loading:false});}},
 open(e){const name=e.currentTarget.dataset.name;if(name)wx.navigateTo({url:'/pages/companion/companion?name='+encodeURIComponent(name)+'&'+lists.query(this.options||{},['range','year','month'])});},
 back(){wx.navigateBack({delta:1,fail:()=>wx.switchTab({url:'/pages/analysis/analysis'})});}
});
