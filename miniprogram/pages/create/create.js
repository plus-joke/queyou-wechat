const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const copy=require('../../utils/table-copy');
Page({onShareAppMessage(){return share.pageShare('create');},onShareTimeline(){return share.pageTimeline('create');},
 data:{name:'',suggestedName:'',nickname:'',busy:false,error:''},
 async onLoad(){try{const s=await ledger.load();const name=copy.name();this.setData({nickname:s.profile.name,name,suggestedName:name});}catch(e){this.setData({error:e.message});}},
 shuffleName(){if(this.data.busy)return;const name=copy.name(this.data.name);this.setData({name,suggestedName:name});},
 input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});},
 // 开桌只建桌，不填牌友：其余三个座位留空，等牌友扫码或输入房间号自己入座。
 async create(){if(this.data.busy)return;this.setData({busy:true,error:''});try{if(!this.data.nickname.trim())throw new Error('请填写我的昵称');const r=await ledger.create({name:this.data.name,nickname:this.data.nickname});wx.redirectTo({url:'/pages/detail/detail?id='+r.id});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}}
});
