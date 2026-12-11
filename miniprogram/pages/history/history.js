const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
const lists=require('../../utils/list-filter');
Page({onShareAppMessage(){return share.pageShare('history');},onShareTimeline(){return share.pageTimeline('history');},
 data:{rows:[],total:0,hasMore:false,status:'all',range:'all',startDate:'',endDate:'',today:'',error:'',dateError:'',activeCount:0,finishedCount:0},
 onShow(){this.refresh();},
 async refresh(){try{const s=await ledger.load();this.state=s;const today=view.dateKey(new Date());this.setData({today,startDate:this.data.startDate||today.slice(0,8)+'01',endDate:this.data.endDate||today,error:'',activeCount:s.rooms.length,finishedCount:s.history.length});this.filterRows();}catch(e){this.setData({error:e.message});}},
 status(e){this.setData({status:e.currentTarget.dataset.value});this.filterRows();},
 range(e){this.setData({range:e.currentTarget.dataset.value});this.filterRows();},
 date(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});this.filterRows();},
 reset(){this.setData({range:'all',status:'all',dateError:''});this.filterRows();},
 filterRows(){if(!this.state)return;try{const rows=lists.historyRows(this.state,this.data).rows;this.setData({rows:rows.slice(0,10),total:rows.length,hasMore:rows.length>10,dateError:''});}catch(e){this.setData({rows:[],total:0,hasMore:false,dateError:e.message});}},
 more(){if(!this.data.hasMore)return;wx.navigateTo({url:'/pages/games/games?'+lists.query(this.data,['status','range','startDate','endDate'])});},
 open(e){wx.navigateTo({url:'/pages/detail/detail?id='+e.currentTarget.dataset.id});}
});
