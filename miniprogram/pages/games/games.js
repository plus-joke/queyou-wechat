const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const lists=require('../../utils/list-filter');
Page({onShareAppMessage(){return share.pageShare('games');},
 data:{rows:[],total:0,periodLabel:'全部牌局 · 全部时间',loading:true,error:''},
 onLoad(options={}){this.options=options;return this.refresh();},
 onShow(){if(this.options)return this.refresh();},
 async refresh(){this.setData({loading:true,error:''});try{const state=await ledger.load(),result=lists.historyRows(state,this.options);this.setData({rows:result.rows,total:result.rows.length,periodLabel:result.label});}catch(e){this.setData({rows:[],total:0,error:e.message});}finally{this.setData({loading:false});}},
 open(e){wx.navigateTo({url:'/pages/detail/detail?id='+e.currentTarget.dataset.id});},
 back(){wx.navigateBack({delta:1,fail:()=>wx.switchTab({url:'/pages/history/history'})});}
});
