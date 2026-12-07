const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
Page({
 ...require('../../utils/code-preview'),
 data:{greeting:'',code:'',joinError:'',displayRoom:null,codeExpanded:false,error:''},
 async onLoad(){try{const s=await ledger.load();this.setData({greeting:require('../../utils/table-copy').line(),displayRoom:view.latest(s.rooms),error:''});}catch(e){this.setData({error:e.message});}},
 retry(){return this.onLoad();},
 input(e){this.setData({code:e.detail.value,joinError:''});},
 enter(){if(!/^\d{6}$/.test(this.data.code)){this.setData({joinError:'请输入 6 位房间号'});return;}wx.navigateTo({url:'/pages/join/join?code='+this.data.code});},
 openCreate(){wx.navigateTo({url:'/pages/create/create'});},
 onHide(){this.closeCode();}
});
