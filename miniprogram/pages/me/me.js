const share=require('../../utils/share');
const ledger=require('../../services/ledger');const view=require('../../utils/ledger-view');
const avatar=require('../../utils/profile-avatar');
const privacy=require('../../utils/privacy');
const config=require('../../config');
Page({onShareAppMessage(){return share.pageShare('me');},onShareTimeline(){return share.pageTimeline('me');},
 data:{profile:{name:'雀友'},stats:{},edit:false,name:'',draftAvatar:'',profileAvatarBroken:false,draftAvatarBroken:false,reviewFailed:false,help:'',error:'',local:true,backup:false,backupText:'',backupInfo:'',busy:false,privacyTip:'',checking:false,privacyReport:'',contactOpen:false,contact:Object.assign({wechat:'',email:'',note:''},config.contact||{}),contactCopied:''},
 stopEvent(){},
 onShow(){this.refresh();},async refresh(){try{const s=await ledger.load();this.setData({profileAvatarBroken:false,profile:s.profile,initial:s.profile.name.slice(0,1),stats:view.stats(s.history,s.profile),demo:!!s.demo,error:''});}catch(e){this.setData({error:e.message});}},
 edit(){this.setData({edit:true,name:this.data.profile.name,draftAvatar:this.data.profile.avatar||'',draftAvatarBroken:false,reviewFailed:false,error:'',privacyTip:'',privacyReport:''});},
 input(e){const value=e.detail&&e.detail.value;if(typeof value!=='string'||this.data.busy||!this.data.edit)return;this.setData({name:value,reviewFailed:value===this.data.name?this.data.reviewFailed:false,error:value===this.data.name&&this.data.reviewFailed?this.data.error:''});},
 nicknameReview(e){this.setData({reviewFailed:e.detail.pass===false,error:e.detail.pass===false?'昵称未通过微信校验，请修改后重试':''});},
 // 头像圆圈是普通 view + bindtap，不挂 open-type。
 // 原因：open-type 能力不可用时微信会吞掉整个点击，bindchooseavatar 和 bindtap 都不触发，
 // 表现就是「点了完全没反应、也没有任何报错」。普通 bindtap 一定会有反馈。
 async pickAvatar(){
  if(this.data.busy)return;
  try{
   await privacy.ensure();
   const path=await this.chooseImage(['album','camera']);
   if(path)this.setData({draftAvatar:path,draftAvatarBroken:false,error:'',privacyTip:''});
  }catch(e){this.pickFailed(e);}
 },
 chooseLocalAvatar(){return this.pickAvatar();},
 chooseImage(sourceType){
  return new Promise((resolve,reject)=>{
   const done=res=>{
    const files=(res&&res.tempFiles)||[],paths=(res&&res.tempFilePaths)||[];
    const picked=(files[0]&&files[0].tempFilePath)||paths[0]||'';
    resolve(picked||null);
   };
   const fail=raw=>{
    const msg=(raw&&raw.errMsg)||'';
    if(/cancel/i.test(msg)){resolve(null);return;}
    const detail=privacy.describe(raw);
    const error=new Error(detail.message);
    error.privacy=detail;
    error.raw=raw;
    reject(error);
   };
   if(typeof wx.chooseMedia==='function'){wx.chooseMedia({count:1,mediaType:['image'],sourceType,success:done,fail});return;}
   if(typeof wx.chooseImage==='function'){wx.chooseImage({count:1,sizeType:['compressed'],sourceType,success:done,fail});return;}
   reject(new Error('当前微信版本不支持选图，请升级微信'));
  });
 },
 // 失败时把微信原始 errMsg 一起显示出来，方便直接定位，不再只给一句翻译。
 pickFailed(e){
  const detail=e.privacy||privacy.describe(e);
  const raw=(e.raw&&(e.raw.errMsg||''))||'';
  this._lastRaw=raw;
  const text=detail.scope?detail.message+' '+privacy.SCOPE_GUIDE:detail.message;
  this.setData({error:text,privacyTip:raw?'微信原始报错：'+raw:''});
  if(typeof wx.showModal==='function')wx.showModal({title:'选图没有成功',content:text+(raw?'\n\n微信原始报错：'+raw:''),showCancel:false,confirmText:'知道了'});
 },
 // 微信头像原生能力：单独入口，能力可用时才会打开微信头像选择器。
 chooseAvatar(e){if(this.data.busy)return;if(e.detail&&e.detail.avatarUrl)this.setData({draftAvatar:e.detail.avatarUrl,draftAvatarBroken:false,error:'',privacyTip:''});},
 avatarError(e){const data=e.currentTarget&&e.currentTarget.dataset||{},draft=data.kind==='draft',current=draft?this.data.draftAvatar:this.data.profile.avatar;if(data.src&&data.src!==current)return;this.setData({[draft?'draftAvatarBroken':'profileAvatarBroken']:true});},
 close(){if(this.data.busy)return;this.setData({edit:false,help:'',backup:false,contactOpen:false,error:'',privacyTip:'',privacyReport:'',contactCopied:''});},
 // 联系我们：联系方式来自 config.js，没填就只给「复制版本信息」，不留死路。
 contact(){this.setData({contactOpen:true,error:'',contactCopied:''});},
 // 反馈时附上版本信息，省得来回问「你什么机型、什么基础库」。
 versionText(){
  let base='未知',platform='未知',wechat='未知';
  try{
   const info=(typeof wx.getAppBaseInfo==='function'&&wx.getAppBaseInfo())||(typeof wx.getSystemInfoSync==='function'&&wx.getSystemInfoSync())||{};
   base=info.SDKVersion||base;platform=info.platform||info.system||platform;wechat=info.version||wechat;
  }catch(e){}
  return '雀友记 v3.14 · 基础库 '+base+' · '+platform+' · 微信 '+wechat;
 },
 copyContact(e){
  const kind=(e&&e.currentTarget&&e.currentTarget.dataset||{}).kind||'';
  const c=this.data.contact||{};
  const data=kind==='wechat'?(c.wechat||''):kind==='email'?(c.email||''):this.versionText();
  if(!data){wx.showToast({title:'还没有可复制的内容',icon:'none'});return;}
  wx.setClipboardData({data,success:()=>{this.setData({contactCopied:kind==='wechat'?'微信号已复制':kind==='email'?'邮箱已复制':'版本信息已复制'});wx.showToast({title:'已复制',icon:'success'});},fail:()=>this.setData({error:'复制失败，请重试'})});
 },
 async save(e){
  if(this.data.busy)return;const submitted=e&&e.detail&&e.detail.value;const name=submitted&&typeof submitted.nickname==='string'?submitted.nickname:this.data.name;this.setData({name:String(name).trim(),busy:true,error:''});let savedPath='';
  try{if(!this.data.name.trim())throw new Error('昵称不能为空');if(this.data.reviewFailed)throw new Error('昵称未通过微信校验，请修改后重试');if(this.data.name.trim().length>32)throw new Error('昵称最多 32 个字');
   const old=this.data.profile.avatar||'';savedPath=this.data.draftAvatar===old?old:await avatar.persist(this.data.draftAvatar);
   await ledger.profile({name:this.data.name,avatar:savedPath});if(old!==savedPath)avatar.remove(old);this.setData({edit:false});await this.refresh();wx.showToast({title:'个人资料已保存',icon:'success'});
  }catch(e){if(savedPath&&savedPath!==this.data.profile.avatar)avatar.remove(savedPath);this.setData({error:e.message});}finally{this.setData({busy:false});}
 },
 history(){wx.switchTab({url:'/pages/history/history'});},analysis(){wx.switchTab({url:'/pages/analysis/analysis'});},help(e){this.setData({help:e.currentTarget.dataset.kind,error:'',privacyReport:''});},
 async export(){try{const s=await ledger.load();const text=s.history.map(r=>{const x=view.room(r,s.profile);return x.date+' '+x.name+' 我的得分 '+x.mySigned;}).join('\n')||'还没有已结束牌局';wx.setClipboardData({data:'雀友记 · 我的牌局\n'+text,fail:()=>wx.showToast({title:'复制失败，请重试',icon:'none'})});}catch(e){this.setData({error:e.message});}},
 openBackup(){this.setData({backup:true,backupText:'',backupInfo:'',error:''});},
 async copyBackup(){try{const data=await ledger.exportData();wx.setClipboardData({data:JSON.stringify(data,null,2),success:()=>this.setData({backupInfo:'JSON 备份已复制，请粘贴到文件或备忘录保存。',error:''}),fail:()=>this.setData({error:'复制失败，请重试'})});}catch(e){this.setData({error:e.message});}},
 backupInput(e){this.setData({backupText:e.detail.value,backupInfo:'',error:''});},
 restore(){if(this.data.busy)return;let data;try{data=require('../../core/ledger').validate(JSON.parse(this.data.backupText));}catch(e){this.setData({error:'备份格式不正确，请粘贴完整的雀友记 JSON 备份。'});return;}this.setData({error:''});wx.showModal({title:'确认恢复备份？',content:'备份包含 '+data.rooms.length+' 张进行中牌桌、'+data.history.length+' 场历史。恢复会替换本机全部记录，请先备份当前数据。',success:async result=>{if(!result.confirm)return;this.setData({busy:true});try{await ledger.importData(data);this.setData({backupText:'',backupInfo:'备份已恢复，所有模块已更新。'});await this.refresh();wx.showToast({title:'备份已恢复',icon:'success'});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}}});},
 // 环境 + 能力自检：把基础库、平台、canIUse 结果、隐私状态、最近一次原始报错全部摊开。
 async privacyCheck(){
  if(this.data.checking)return;
  this.setData({checking:true,privacyReport:''});
  const lines=[];
  try{
   const info=(typeof wx.getAppBaseInfo==='function'&&wx.getAppBaseInfo())||(typeof wx.getSystemInfoSync==='function'&&wx.getSystemInfoSync())||{};
   lines.push('基础库 '+(info.SDKVersion||'未知')+' · '+(info.platform||info.system||'未知平台')+' · 微信 '+(info.version||'未知'));
  }catch(e){lines.push('环境信息读取失败');}
  if(typeof wx.canIUse==='function'){
   let a=false,b=false;
   try{a=!!wx.canIUse('button.open-type.chooseAvatar');}catch(e){}
   try{b=!!wx.canIUse('input.type.nickname');}catch(e){}
   lines.push('open-type="chooseAvatar" 支持：'+(a?'是':'否')+'；input type="nickname" 支持：'+(b?'是':'否'));
  }
  try{
   const s=await privacy.setting();
   lines.push('隐私授权状态：'+(s.supported?(s.needAuthorization?'待同意':'已同意'):'接口不可用（基础库低于 2.32.3）'));
  }catch(e){lines.push('隐私状态读取失败：'+(e.message||'未知'));}
  try{
   await privacy.ensure();
   lines.push('requirePrivacyAuthorize：通过');
  }catch(e){
   const detail=e.privacy||privacy.describe(e);
   lines.push('requirePrivacyAuthorize：失败 —— '+detail.message);
   if(detail.scope)lines.push('修复方法：'+privacy.SCOPE_GUIDE);
  }
  lines.push('最近一次选图原始报错：'+(this._lastRaw||'（还没触发过选图）'));
  lines.push('同一原因还会影响：复制/粘贴分享口令、复制 JSON 备份。');
  this.setData({checking:false,privacyReport:lines.join('\n')});
 }
});
