const ledger=require('../services/ledger');
const share=require('./share');
function encode(invitation){return share.inviteToken(invitation);}
function parse(value){
 const text=String(value||'').trim();
 if(text.startsWith(share.SHARE_TOKEN_PREFIX)||text.startsWith(share.INVITE_TOKEN_PREFIX)){
  const token=share.parseToken(text);
  if(token.type==='game')return {shareId:token.shareId};
  if(token.type==='invite')return {code:token.code,invite:token.invite};
 }
 if(/^\d{6}$/.test(text))return {code:text};
 if(/^queyou-local:\d{6}$/.test(text))return {code:text.slice(-6)};
 if(text.startsWith('queyou-invite:')){let invite;try{invite=JSON.parse(text.slice(14));}catch(e){throw new Error('邀请二维码内容不完整');}if(!invite||invite.kind!=='queyou-local-invite'||invite.version!==1||!invite.room)throw new Error('邀请二维码内容不正确');return {code:invite.room.code,invite};}
 const params={};for(const part of (text.split('?')[1]||'').split('&')){const i=part.indexOf('=');if(i<0)continue;try{params[part.slice(0,i)]=decodeURIComponent(part.slice(i+1));}catch(e){throw new Error('邀请二维码内容不正确');}}
 const code=params.code||params.room||params.scene;
 if(/^\d{6}$/.test(code||'')){let invite;if(params.invite){try{invite=JSON.parse(params.invite);}catch(e){throw new Error('邀请二维码内容不正确');}}return {code,invite};}
 // 朋友直接粘贴一段文字也行，只要里面有 6 位房间号。
 const found=text.match(/(?:^|\D)(\d{6})(?:\D|$)/);
 if(found)return {code:found[1]};
 throw new Error('未识别到雀友记邀请，请扫描牌桌邀请二维码或输入房间号');
}
async function scan(){
 if(typeof wx.scanCode!=='function')throw new Error('当前环境无法扫码，请手动输入房间号');
 const result=await new Promise((resolve,reject)=>wx.scanCode({success:resolve,fail:e=>/cancel/i.test(e.errMsg||'')?resolve(null):reject(new Error('扫码失败，请重试或手动输入房间号'))}));
 if(!result)return null;
 const parsed=parse(result.path||result.result);
 if(!/^\d{6}$/.test(parsed.code||''))throw new Error('邀请房间号不正确');
 if(parsed.invite){if(parsed.invite.room.code!==parsed.code)throw new Error('邀请房间号不一致');await ledger.receive(parsed.invite);}
 return parsed.code;
}
function payload(value){try{return JSON.parse(value);}catch(e){try{return JSON.parse(decodeURIComponent(value));}catch(error){throw new Error('邀请内容不正确');}}}
function entry(options={}){
 let scene='';try{scene=decodeURIComponent(options.scene||'');}catch(e){throw new Error('邀请内容不正确');}
 const match=scene.match(/^(?:room=|code=)?(\d{6})$/),code=options.code||options.room||(match?match[1]:'');
 if((code&&!/^\d{6}$/.test(code))||(options.scene&&!match))throw new Error('邀请房间号不正确');
 return {code,auto:options.auto==='1'||!!options.scene||!!options.invite||!!options.room};
}
module.exports={encode,parse,scan,entry,payload};
