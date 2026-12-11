const seedCount=require('../miniprogram/mock/ledger.json').history.length;
const nativeFiles=require('../scripts/test-files.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {wxmlToJs,wxssToJs}=require('miniprogram-compiler');
const root=path.resolve(__dirname,'../miniprogram');
const clone=x=>JSON.parse(JSON.stringify(x));
const render=new Function('global','window',wxmlToJs(root))({},{});
const memory=new Map(),navigation=[],toasts=[],canvases=[],coverage=new Set();
let activeBoard;
let scanResult={result:'queyou-local:202688'},scanError=null,scanCalls=0;
const savedAvatars=new Set();let avatarFail=false;
let modal,clipboard='',clipboardFail=false,readFail=false,writeFail=false,backFail=false;
// 写失败要同时让本地文档与云端房间都拒绝写入，才等价于真实网络/权限故障。
function failWrites(v){writeFail=v;if(global.wx)global.wx.__cloudFailWrite=v;}
global.wx={
 env:{USER_DATA_PATH:"/user"},
 getFileSystemManager(){return {...nativeFiles(),copyFile(o){if(avatarFail)o.fail({});else {savedAvatars.add(o.destPath);o.success({});}},unlink(o){savedAvatars.delete(o.filePath);o.success?.({});}};},
 getStorageSync(k){if(readFail)throw Error('read denied');return memory.has(k)?clone(memory.get(k)):'';},
 setStorageSync(k,v){if(writeFail)throw Error('disk full');memory.set(k,clone(v));},
 showToast(o){toasts.push(o);},showModal(o){modal=o;},navigateBack(o){if(backFail)o.fail?.({});else navigation.push(['back',o.delta]);},
 navigateTo(o){navigation.push(['push',o.url]);},redirectTo(o){navigation.push(['replace',o.url]);},switchTab(o){navigation.push(['tab',o.url]);},
 setClipboardData(o){if(clipboardFail){o.fail?.({});return;}clipboard=o.data;o.success?.({});},
 scanCode(o){scanCalls++;if(scanError)o.fail(scanError);else o.success(scanResult);},
 getWindowInfo(){return {pixelRatio:2};}
};
const ledger=require(path.join(root,'services/ledger'));
const view=require(path.join(root,'utils/ledger-view'));
function nodes(tree){if(typeof tree==='string'||!tree)return [];return [tree,...(tree.children||[]).flatMap(nodes)];}
function text(n){return typeof n==='string'?n:(n.children||[]).map(text).join('');}
function tree(p){return render('pages/'+p.name+'/'+p.name+'.wxml')(p.data);}
function controls(p){const all=nodes(tree(p)),sheets=all.filter(n=>n.attr?.class?.split(' ').includes('sheet'));return (sheets.length?nodes(sheets.at(-1)):all).filter(n=>n.attr&&Object.keys(n.attr).some(k=>/^(bind|catch)/.test(k)));}
function page(name){let def;global.Page=d=>def=d;const f=path.join(root,'pages',name,name+'.js');delete require.cache[require.resolve(f)];require(f);const p={name,data:clone(def.data),viewData:clone(def.data)};
 for(const [k,v]of Object.entries(def))if(k!=='data')p[k]=typeof v==='function'?v.bind(p):clone(v);
 p.setData=(patch,cb)=>{for(const [k,v]of Object.entries(patch)){const keys=k.replace(/\[(\d+)\]/g,'.$1').split('.');let at=p.data;for(let i=0;i<keys.length-1;i++)at=at[keys[i]];at[keys.at(-1)]=clone(v);}const next=clone(p.data);setImmediate(()=>{p.viewData=next;cb?.();});};
 p.createSelectorQuery=()=>{let id;return {select(s){id=s.slice(1);return this;},fields(){return this;},exec(cb){const visible=nodes(render('pages/'+name+'/'+name+'.wxml')(p.viewData)).some(n=>n.attr?.id===id);if(!visible){cb([]);return;}const operations=[];const ctx=new Proxy({},{get:(target,key)=>target[key]||((...args)=>operations.push([key,...args])),set:(target,key,value)=>{target[key]=value;return true;}});const canvas={getContext:()=>ctx};canvases.push({id,operations,canvas});cb([{node:canvas,width:260,height:190}]);}};};
 return p;
}
async function settle(){await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));}
async function event(p,handler,{type='tap',value,detail={},match=()=>true}={}){
 await new Promise(r=>setImmediate(r));
 if(p.name==='me'&&handler==='save'&&type==='tap'){type='submit';value={nickname:p.data.name};}
 const key='bind'+type;const n=controls(p).find(n=>(n.attr[key]===handler||n.attr['catch'+type]===handler)&&match(n));assert.ok(n,`${p.name}: visible ${key}=${handler}`);assert.ok(!n.attr.disabled,`${p.name}.${handler} unexpectedly disabled`);
 const dataset=Object.fromEntries(Object.entries(n.attr).filter(([k])=>k.startsWith('data-')).map(([k,v])=>[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),v]));
 coverage.add(p.name+'.'+handler);const result=await p[handler]({currentTarget:{dataset},detail:{value,...detail}});if(p.name==='score'&&p.saved&&activeBoard)await activeBoard.onShow();await settle();return result;
}
const input=(p,field,value)=>event(p,'input',{type:'input',value,match:n=>n.attr['data-field']===field});
async function confirm(value=true){assert.ok(modal);const m=modal;modal=null;await m.success({confirm:value,cancel:!value});await settle();}
function nav(kind,url){assert.deepEqual(navigation.at(-1),[kind,url]);}
function assertBindings(p){for(const n of nodes(tree(p))){for(const [k,v]of Object.entries(n.attr||{}))if(/^(bind|catch)/.test(k))assert.equal(typeof p[v],'function',p.name+'.'+v);if(n.tag==='wx-button')assert.ok(n.attr.bindtap||n.attr.formType==='submit'||['share','chooseAvatar'].includes(n.attr.openType),'button without action: '+text(n));}}

test('every rendered native control: navigation, inputs, validation, dialogs, scoring, history, analysis, backup and recovery',async()=>{
 assert.ok(wxssToJs(root).length>1000);
 const manifest=require(path.join(root,'app.json'));
 for(const tab of manifest.tabBar.list)assert.ok(manifest.pages.includes(tab.pagePath));
 for(const route of manifest.pages)assert.doesNotMatch(fs.readFileSync(path.join(root,route+'.wxml'),'utf8'),/wx:(?:if|elif)="(?!\{\{)/,'WXML conditions must use data binding');
 const home=page('index');await home.onLoad();await home.refresh();await settle();assertBindings(home);
 // 首页「开一桌」直接进创建页，中间的「开一桌还是入一桌」入口页已删除。
 await event(home,'newRoom');nav('push','/pages/create/create');await event(home,'joinRoom');nav('push','/pages/join/join');
 await event(home,'openRoom');assert.match(navigation.at(-1)[1],/detail\?id=/);await event(home,'history');nav('tab','/pages/history/history');await event(home,'analysis');nav('tab','/pages/analysis/analysis');assert.equal(home.onShareAppMessage().path,'/pages/index/index');
 const create=page('create');await create.onLoad();await settle();assertBindings(create);await event(create,'shuffleName');
 const original=(await ledger.load()).profile.name;
 await input(create,'name','按钮验收桌');await input(create,'nickname','');await event(create,'create');assert.match(create.data.error,/昵称/);assert.equal((await ledger.load()).profile.name,original,'failed create must not modify nickname');
 // 开桌只登记自己：其余三个座位留空，等牌友扫码或输入房间号自己入座。
 assert.equal(controls(create).some(n=>n.attr.bindinput==='player'),false,'create page no longer asks for player names');
 await input(create,'nickname','换个名字');await event(create,'create');assert.equal(create.data.error,'');
 let s=await ledger.load(),r=s.rooms[0];nav('replace','/pages/detail/detail?id='+r.id);
 assert.equal(s.profile.name,'换个名字');assert.deepEqual(r.players.map(p=>p.name),['换个名字','','',''],'create seats only the host');assert.ok(r.players.slice(1).every(p=>p.userId===null),'empty seats stay open for friends');
 const detail=page('detail');activeBoard=detail;detail.onLoad({id:r.id});await detail.refresh();await settle();assertBindings(detail);assert.equal(nodes(tree(detail)).some(n=>n.attr?.class?.split(' ').includes('sheet')),false,'dialogs start closed');
 assert.equal(controls(detail).find(n=>n.attr.bindtap==='score').attr.disabled,true,'empty seat scoring disabled');
 // 手动添加牌友已移除：空位只提示牌友用房间号自己入座。
 assert.ok(nodes(tree(detail)).some(n=>n.attr?.class==='add-entry-hint'),'empty seats point friends at the room code');
 assert.equal(controls(detail).some(n=>['addFriend','friendInput','confirmFriend','closeFriend'].includes(n.attr.bindtap||n.attr.bindinput)),false,'manual player entry is removed');
 await event(detail,'invite');assert.equal(detail.data.invite,true);assertBindings(detail);await event(detail,'openCode');assert.equal(detail.data.codeExpanded,true);await event(detail,'closeCode');
 assert.ok(nodes(tree(detail)).some(n=>n.tag==='wx-image'&&n.attr.src===detail.data.codeImage),'invite displays the real minicode image');assert.ok(detail.data.codeImage,'小程序码已生成并落到本地缓存');assert.doesNotMatch(fs.readFileSync(path.join(root,'pages/detail/detail.wxml'),'utf8'),/minicode-placeholder/,'不再有占位图');
 assert.equal(detail.onShareAppMessage().path,'/pages/index/index?room='+r.code,'分享路径只带房间号，不再塞整份邀请 JSON');await event(detail,'copy');assert.match(clipboard,new RegExp(r.code));assert.doesNotMatch(clipboard,/\{|\[|queyou-invite:/,'复制出来的是可读文本，不是 JSON');
 clipboardFail=true;await event(detail,'copy');assert.match(toasts.at(-1).title,/失败/);clipboardFail=false;
 assert.equal(nodes(tree(detail)).filter(n=>n.tag==='wx-scroll-view').length,1,'invite uses native scrolling');
 assert.ok(nodes(tree(detail)).find(n=>n.tag==='wx-page-meta').attr.pageStyle.includes('hidden'),'background scrolling is locked');
 await event(detail,'stopEvent',{type:'touchmove'});await event(detail,'closeInvite',{match:n=>n.attr.class==='dialog-mask'});assert.equal(detail.data.invite,false);
 const pendingInvite=detail.invite();detail.closeInvite();await pendingInvite;await settle();assert.equal(detail.data.invite,false,'closing prevents a pending invitation from reopening');
 await event(detail,'invite');detail.onHide();await settle();assert.equal(detail.data.invite,false);
 // 邀请面板同样没有替牌友填名字的入口，只有口令/分享/房间号三种方式。
 await event(detail,'invite');assert.equal(controls(detail).some(n=>['addFriend','confirmFriend','friendInput'].includes(n.attr.bindtap||n.attr.bindinput)),false,'invite sheet has no manual entry');await event(detail,'closeInvite');
 // 牌友自己入座后由数据层写入座位，页面不再提供这一路径。
 for(const [index,name]of [[1,'小西'],[2,'小南'],[3,'小北']])await ledger.mutate(r.id,'player',{seatId:detail.data.room.players[index].id,name});
 await detail.refresh();await settle();
 assert.equal(detail.data.canAdd,false);assert.deepEqual(detail.data.room.players.map(p=>p.name),['换个名字','小西','小南','小北']);assert.equal(nodes(tree(detail)).some(n=>n.attr?.class==='add-entry-hint'),false,'hint disappears once every seat is taken');
 await event(detail,'invite');assert.equal(controls(detail).some(n=>['addFriend','confirmFriend','friendInput'].includes(n.attr.bindtap||n.attr.bindinput)),false);await event(detail,'closeInvite');
 // Share from the native menu also carries the latest seats, even without reopening the invitation.
 const shared=detail.onShareAppMessage();assert.equal(shared.path,'/pages/index/index?room='+r.code);assert.equal(detail.data.room.players.filter(p=>p.name).length,4,'分享后牌友看到的是同一张桌的当前座位');
 const ids=detail.data.room.players.map(p=>p.id);let scoring;
 async function openScore(){await event(detail,'score');nav('push','/pages/score/score?id='+r.id);scoring=page('score');await scoring.onLoad({id:r.id});await settle();assertBindings(scoring);}
 const scoreInput=async(id,value,done=true)=>{await event(scoring,'roundInput',{type:'input',value,match:n=>n.attr['data-id']===id});if(done)await event(scoring,'roundEnd',{type:'blur',value,match:n=>n.attr['data-id']===id});};
 const sign=(id,value)=>event(scoring,'sign',{match:n=>n.attr['data-id']===id&&Number(n.attr['data-sign'])===value});
 async function example(){await scoreInput(ids[0],'10');await scoreInput(ids[1],'20');await sign(ids[2],-1);await scoreInput(ids[2],'20');}
 await openScore();assert.equal(scoring.data.roundNumber,1);assert.equal(scoring.data.entries[3].id,ids[3]);assert.equal(scoring.data.balance,'—');assert.equal(scoring.data.entries[3].value,'');
 assert.equal(controls(scoring).some(n=>['autoMode','autoPlayer'].includes(n.attr.bindchange)),false,'no automatic-mode controls');
 assert.equal(controls(scoring).filter(n=>n.attr.bindinput==='roundInput').length,4,'every player has the same editable input');
 await event(scoring,'saveRound');assert.match(scoring.data.error,/请填写/);assert.equal(detail.data.room.count,0);
 await scoreInput(ids[0],'0');await scoreInput(ids[1],'0');await scoreInput(ids[2],'0');assert.equal(scoring.data.entries[3].value,'0');await event(scoring,'saveRound');assert.match(scoring.data.error,/全为 0/);await event(scoring,'clearRound');
 await scoreInput(ids[0],'10');await scoreInput(ids[1],'20');await sign(ids[2],-1);await scoreInput(ids[2],'20',false);
 assert.equal(scoring.data.entries[3].value,'','third input is not completed while typing');assert.equal(scoring.data.ready,false);
 await event(scoring,'roundEnd',{type:'blur',value:'20',match:n=>n.attr['data-id']===ids[2]});
 assert.equal(scoring.data.entries[3].value,'10');assert.equal(scoring.data.entries[3].sign,-1);assert.equal(scoring.data.ready,true);assert.equal(scoring.data.balance,'0');
 await sign(ids[2],1);assert.equal(scoring.data.entries[3].value,'50');assert.equal(scoring.data.entries[3].sign,-1);await sign(ids[2],-1);
 await sign(ids[0],-1);await sign(ids[1],-1);await sign(ids[2],1);assert.equal(scoring.data.entries[3].sign,1);assert.equal(scoring.data.entries[3].value,'10');await sign(ids[0],1);await sign(ids[1],1);await sign(ids[2],-1);
 await scoreInput(ids[2],'30');assert.equal(scoring.data.entries[3].value,'0');assert.equal(scoring.data.balanced,true);
 await scoreInput(ids[2],'');assert.equal(scoring.data.entries[2].value,'30');assert.equal(scoring.data.balanced,true);
 await event(scoring,'clearRound');await scoreInput(ids[0],'10');await scoreInput(ids[1],'20');await sign(ids[2],-1);await scoreInput(ids[2],'20',false);await event(scoring,'roundEnd',{type:'confirm',value:'20',match:n=>n.attr['data-id']===ids[2]});assert.equal(scoring.data.entries[3].value,'10');
 await event(scoring,'input',{type:'input',value:'按钮流程测试'});await event(scoring,'saveRound');nav('back',1);assert.equal(detail.data.room.count,1);assert.equal(detail.data.room.recordViews[0].note,'按钮流程测试');assert.deepEqual(detail.data.room.players.map(p=>p.score),[10,20,-20,-10]);assert.deepEqual(detail.data.room.recordViews[0].scores.map(p=>p.value),['+10','+20','−20','−10']);
 backFail=true;await event(scoring,'cancel');backFail=false;nav('replace','/pages/detail/detail?id='+r.id);
 const snapshot=await ledger.exportData();await scoring.saveRound();assert.deepEqual(await ledger.exportData(),snapshot,'same page cannot submit twice');
 await openScore();assert.equal(scoring.data.roundNumber,2);assert.ok(scoring.data.entries.every(p=>p.value===''));await scoreInput(ids[0],'5');await event(scoring,'cancel');nav('back',1);assert.equal(detail.data.room.count,1);assert.deepEqual(await ledger.exportData(),snapshot,'cancel never writes a score');
 await openScore();await scoreInput(ids[0],'5');await scoreInput(ids[1],'0');await scoreInput(ids[2],'0',false);await event(scoring,'saveRound');assert.deepEqual(detail.data.room.players.map(p=>p.score),[15,20,-20,-15]);await event(detail,'undo');await confirm();assert.deepEqual(detail.data.room.players.map(p=>p.score),[10,20,-20,-10]);
 await openScore();const before=await ledger.exportData();await scoreInput(ids[0],'20');await scoreInput(ids[1],'0');await scoreInput(ids[2],'0');failWrites(true);await event(scoring,'saveRound');failWrites(false);assert.match(scoring.data.error,/保存失败/);assert.deepEqual(await ledger.exportData(),before);
 await event(scoring,'clearRound');assert.ok(scoring.data.entries.every(p=>p.value===''));assert.equal(scoring.data.ready,false);assert.equal(scoring.data.note,'');
 await scoreInput(ids[0],'1.5');await scoreInput(ids[1],'0');await scoreInput(ids[2],'0');await event(scoring,'saveRound');assert.match(scoring.data.error,/整数/);
 await scoreInput(ids[0],'100000');await scoreInput(ids[1],'1');await event(scoring,'saveRound');assert.match(scoring.data.error,/超出/);await event(scoring,'cancel');
 await event(detail,'undo');await confirm(false);assert.equal(detail.data.room.count,1);await event(detail,'undo');await confirm();assert.equal(detail.data.room.count,0);assert.equal(controls(detail).some(n=>n.attr.bindtap==='undo'),false);assert.deepEqual(detail.data.room.players.map(p=>p.score),[0,0,0,0]);
 await openScore();await example();assert.equal(controls(scoring).some(n=>['feeMode','feeInput'].includes(n.attr.bindtap||n.attr.bindinput)),false);await event(scoring,'saveRound');await event(detail,'toggleTrend');assert.equal(detail.data.showTrend,true);assert.ok(canvases.some(c=>c.id==='trend-canvas'&&c.operations.some(op=>op[0]==='lineTo')),'score trend actually draws');await event(detail,'toggleTrend');assert.equal(detail.data.showTrend,false);const originalQuery=detail.createSelectorQuery;detail.createSelectorQuery=()=>({select(){return this;},fields(){return this;},exec(cb){cb([]);}});await event(detail,'toggleTrend');assert.match(detail.data.trendError,/重试/);detail.createSelectorQuery=originalQuery;await event(detail,'retryTrend');assert.equal(detail.data.trendError,'');await event(detail,'toggleTrend');
 await event(detail,'finish');assert.equal(detail.data.closing,true);assertBindings(detail);await event(detail,'feeMode',{match:n=>n.attr['data-value']==='aa'});await event(detail,'feeInput',{type:'input',value:'4'});assert.equal(detail.data.settlement[0].final,'+9');await event(detail,'feeMode',{match:n=>n.attr['data-value']==='none'});await event(detail,'multiplierInput',{type:'input',value:'0'});await event(detail,'confirmSettlement');assert.match(detail.data.settlementError,/倍率/);assert.equal(detail.data.room.status,'active');
 await event(detail,'multiplierPick',{match:n=>n.attr['data-value']===2});assert.equal(detail.data.settlement[0].final,'+20');await event(detail,'closeSettlement');assert.equal(detail.data.room.status,'active');
 await event(detail,'finish');await event(detail,'multiplierInput',{type:'input',value:'1.5'});assert.equal(detail.data.settlement[0].final,'+15');failWrites(true);await event(detail,'confirmSettlement');failWrites(false);assert.match(detail.data.settlementError,/保存失败/);assert.equal(detail.data.closing,true);assert.equal(detail.data.room.status,'active');
 await event(detail,'multiplierPick',{match:n=>n.attr['data-value']===1});await event(detail,'confirmSettlement');assert.equal(detail.data.room.status,'finished');assertBindings(detail);assert.equal(controls(detail).some(n=>n.attr.bindtap==='score'),false,'ended board is read only');await event(detail,'newRoom');nav('push','/pages/create/create');await event(detail,'home');nav('tab','/pages/index/index');
 // Stale score pages cannot submit to a finished table, and missing pages have working recovery controls.
 const closed=page('score');await closed.onLoad({id:r.id});await settle();assert.equal(closed.data.room,null);assert.match(closed.data.error,/收盘/);await event(closed,'refresh');await event(closed,'returnBoard');await event(closed,'home');nav('tab','/pages/index/index');
 const history=page('history');await history.refresh();await settle();assertBindings(history);assert.equal(history.data.rows.length,10);assert.equal(history.data.total,seedCount+2);
 for(const value of ['active','finished','all']){await event(history,'status',{match:n=>n.attr['data-value']===value});if(value!=='all')assert.ok(history.data.rows.every(x=>x.status===value));}
 for(const value of ['year','month','week','custom','all']){await event(history,'range',{match:n=>n.attr['data-value']===value});assert.equal(history.data.range,value);if(value==='custom'){await event(history,'date',{type:'change',value:'2099-01-01',match:n=>n.attr['data-field']==='startDate'});assert.match(history.data.dateError,/开始日期/);await event(history,'date',{type:'change',value:history.data.today,match:n=>n.attr['data-field']==='startDate'});await event(history,'date',{type:'change',value:history.data.today,match:n=>n.attr['data-field']==='endDate'});assert.equal(history.data.dateError,'');}}
 await event(history,'range',{match:n=>n.attr['data-value']==='custom'});await event(history,'date',{type:'change',value:'1990-01-01',match:n=>n.attr['data-field']==='endDate'});assert.equal(history.data.rows.length,0);await event(history,'reset');assert.equal(history.data.rows.length,10);assert.equal(history.data.total,seedCount+2);
 await event(history,'more');assert.match(navigation.at(-1)[1],/^\/pages\/games\/games\?/);const games=page('games');await games.onLoad(Object.fromEntries(new URLSearchParams(navigation.at(-1)[1].split('?')[1])));await settle();assertBindings(games);assert.equal(games.data.rows.length,history.data.total);assert.equal(new Set(games.data.rows.map(r=>r.id)).size,history.data.total);await event(games,'open');await event(games,'back');readFail=true;await games.refresh();readFail=false;await settle();await event(games,'refresh');backFail=true;await event(games,'back');backFail=false;nav('tab','/pages/history/history');assert.equal(history.data.rows.length,10);await event(history,'open');assert.match(navigation.at(-1)[1],/detail\?id=/);
 const analysis=page('analysis');await analysis.refresh();await settle();assertBindings(analysis);assert.equal(analysis.data.friends.length,6);await event(analysis,'moreFriends');assert.match(navigation.at(-1)[1],/^\/pages\/friends\/friends\?/);const friends=page('friends');await friends.onLoad(Object.fromEntries(new URLSearchParams(navigation.at(-1)[1].split('?')[1])));await settle();assertBindings(friends);assert.equal(friends.data.friends.length,analysis.data.friendCount);await event(friends,'open');await event(friends,'back');readFail=true;await friends.refresh();readFail=false;await settle();await event(friends,'refresh');backFail=true;await event(friends,'back');backFail=false;nav('tab','/pages/analysis/analysis');assert.equal(analysis.data.friends.length,6);
 for(const value of ['year','month','all']){await event(analysis,'range',{match:n=>n.attr['data-value']===value});assert.equal(analysis.data.range,value);assert.equal(analysis.data.stats.count,analysis.data.bars.length);if(value==='year')await event(analysis,'yearChange',{type:'change',value:0});if(value==='month')await event(analysis,'monthChange',{type:'change',value:analysis.data.month});}
 for(const kind of ['win','loss']){await event(analysis,'openRecord',{match:n=>n.attr['data-kind']===kind});nav('push','/pages/detail/detail?id='+analysis.data.stats[kind==='win'?'bestId':'lossId']);}await event(analysis,'openGame');await event(analysis,'openCompanion');const companion=page('companion');const params=Object.fromEntries(new URLSearchParams(navigation.at(-1)[1].split('?')[1]));await companion.onLoad(params);await settle();assertBindings(companion);await event(companion,'open');await event(companion,'back');readFail=true;await companion.refresh();readFail=false;await settle();await event(companion,'refresh');
 for(const p of [home,history,analysis]){readFail=true;await p.refresh();readFail=false;await settle();assert.match(p.data.error,/读取/);await event(p,'refresh');assert.equal(p.data.error,'');}
 const join=page('join');await join.onLoad({});await settle();assertBindings(join);
 await input(join,'code','123');await event(join,'lookup');assert.match(join.data.error,/6 位/);await input(join,'code','999999');await event(join,'lookup');assert.match(join.data.error,/没有找到/);
 await event(join,'example');assert.equal(join.data.room.code,'202688');assertBindings(join);assert.equal(join.data.name,(await ledger.load()).profile.name);assert.ok(join.data.seatId,'joining automatically selects an empty player slot');
 await event(join,'profile');nav('tab','/pages/me/me');await input(join,'name','');await event(join,'join');assert.match(join.data.error,/昵称/);
 await event(join,'changeRoom');assert.equal(join.data.room,null);assert.equal(join.data.seatId,'');assert.ok(nodes(tree(join)).some(n=>n.tag==='wx-image'&&n.attr.src===join.data.codeImage&&/^cloud:/.test(join.data.codeImage)),'加入页展示真实小程序码');await event(join,'openCode');await event(join,'closeCode');await event(join,'example');
 await input(join,'name','小林');await event(join,'join');assert.match(join.data.error,/相同昵称/);
 await input(join,'name','新牌友');await event(join,'join');s=await ledger.load();assert.equal(s.rooms[0].code,'202688');nav('replace','/pages/detail/detail?id='+s.rooms[0].id);
 const rejoin=page('join');await rejoin.onLoad({code:'202688'});nav('replace','/pages/detail/detail?id='+s.rooms[0].id);
 // Same invitation opened in a fresh installation must identify the selected guest seat as "me".
 const hostProfile=s.profile.id;const invitation=await ledger.invite(s.rooms[0].id);memory.clear();const receiver=page('index');await receiver.onLoad({room:r.code,invite:encodeURIComponent(JSON.stringify(invitation))});nav('push','/pages/join/join?code='+r.code+'&auto=1');
 assert.notEqual((await ledger.load()).profile.id,hostProfile); // each local installation has its own identity
 // For a portable invite with a vacant seat, the incoming code opens the seat form directly.
 const portable=clone(invitation);portable.room.players[3].userId=null;portable.room.players[3].name='';portable.room.id+='-guest';portable.room.code='345678';
 const incoming=page('join');await incoming.onLoad({code:portable.room.code,invite:encodeURIComponent(JSON.stringify(portable))});await settle();assert.equal(incoming.data.room.code,'345678');assert.ok(incoming.data.seatId);assert.equal(incoming.data.name,(await ledger.load()).profile.name);assert.match(navigation.at(-1)[1],/detail\?id=/);
 const guestRoom=(await ledger.load()).rooms[0];const guestDetail=page('detail');guestDetail.onLoad({id:guestRoom.id});await guestDetail.refresh();await settle();assert.equal(guestDetail.data.room.players.find(p=>p.mine).name,(await ledger.load()).profile.name);
 const invalid=page('join');await invalid.onLoad({invite:'broken'});assert.ok(invalid.data.error);
 const badDetail=page('detail');badDetail.onLoad({id:'missing'});await badDetail.refresh();await settle();assertBindings(badDetail);await event(badDetail,'refresh');assert.match(badDetail.data.error,/没有找到/);await event(badDetail,'home');nav('tab','/pages/index/index');
 const me=page('me');await me.refresh();await settle();assertBindings(me);
 await event(me,'edit');await event(me,'input',{type:'input',value:''});await event(me,'save');assert.match(me.data.error,/不能为空/);await event(me,'input',{type:'input',value:'最终昵称'});await event(me,'save');assert.equal(me.data.profile.name,'最终昵称');assert.equal(me.data.edit,false);
 await event(me,'edit');await event(me,'chooseAvatar',{type:'chooseavatar',detail:{avatarUrl:'/temp/avatar.png'}});assert.equal(me.data.draftAvatar,'/temp/avatar.png');await event(me,'avatarError',{type:'error'});assert.equal(me.data.draftAvatarBroken,true);await event(me,'chooseAvatar',{type:'chooseavatar',detail:{avatarUrl:'/temp/avatar.png'}});
 await event(me,'nicknameReview',{type:'nicknamereview',detail:{pass:false}});await event(me,'save');assert.match(me.data.error,/校验/);await event(me,'nicknameReview',{type:'nicknamereview',detail:{pass:true}});
 avatarFail=true;await event(me,'save');avatarFail=false;assert.match(me.data.error,/头像保存失败/);assert.equal(me.data.edit,true);
 failWrites(true);await event(me,'save');failWrites(false);assert.match(me.data.error,/保存失败/);assert.equal(savedAvatars.size,0,'failed storage removes the newly saved avatar');await event(me,'save');assert.ok(me.data.profile.avatar.startsWith('/user/queyou-avatar-'));assert.equal(savedAvatars.size,1);assert.equal(me.data.edit,false);
 const avatarBoard=page('detail');avatarBoard.onLoad({id:guestRoom.id});await avatarBoard.refresh();await settle();await event(avatarBoard,'playerAvatarError',{type:'error',match:n=>n.attr['data-id']===guestRoom.players.find(p=>p.userId===me.data.profile.id).id});
 const avatarJoin=page('join');await avatarJoin.onLoad({code:'202688'});await settle();await event(avatarJoin,'avatarError',{type:'error'});
 const profileBefore=await ledger.exportData();await event(me,'edit');await event(me,'chooseAvatar',{type:'chooseavatar',detail:{avatarUrl:'/temp/second.png'}});await event(me,'stopEvent',{type:'touchmove'});await event(me,'close');assert.deepEqual(await ledger.exportData(),profileBefore,'cancel does not change profile');
 await event(me,'edit');await event(me,'close');assert.equal(me.data.edit,false);
 await event(me,'history');nav('tab','/pages/history/history');await event(me,'analysis');nav('tab','/pages/analysis/analysis');
 await event(me,'export');assert.match(clipboard,/雀友记/);clipboardFail=true;await event(me,'export');assert.match(toasts.at(-1).title,/失败/);clipboardFail=false;
 for(const kind of ['help','privacy']){await event(me,'help',{match:n=>n.attr['data-kind']===kind});assert.equal(me.data.help,kind);assertBindings(me);await event(me,'close');}
 await event(me,'openBackup');assertBindings(me);await event(me,'copyBackup');const backup=clipboard;assert.equal(JSON.parse(backup).schemaVersion,3);assert.match(me.data.backupInfo,/已复制/);
 clipboardFail=true;await event(me,'copyBackup');assert.match(me.data.error,/复制失败/);clipboardFail=false;
 await event(me,'backupInput',{type:'input',value:'{}'});await event(me,'restore');assert.match(me.data.error,/格式/);assert.equal(modal,null);
 await event(me,'backupInput',{type:'input',value:backup});await event(me,'restore');await confirm(false);assert.equal(me.data.backup,true);
 await ledger.profile('临时改名');await event(me,'restore');await confirm();assert.equal(me.data.profile.name,'最终昵称');assert.match(me.data.backupInfo,/已恢复/);
 await event(me,'backupInput',{type:'input',value:backup});await event(me,'restore');failWrites(true);await confirm();failWrites(false);assert.match(me.data.error,/保存失败/);await event(me,'close');
 delete require.cache[require.resolve(path.join(root,'services/ledger'))];assert.equal((await require(path.join(root,'services/ledger')).load()).profile.name,'最终昵称');
 { // Execute the actual rendered swap controls, including new/returning players and an ambiguous roster.
 const swapTable=await ledger.create({name:'换人按钮验收',names:['换人乙','换人丙','换人丁']});
 const swapBoard=page('detail');swapBoard.onLoad({id:swapTable.id});await swapBoard.refresh();await settle();await event(swapBoard,'managePlayers');nav('push','/pages/players/players?id='+swapTable.id);
 const manager=page('players');await manager.onLoad({id:swapTable.id});await settle();assertBindings(manager);const outgoing=swapTable.players[3].id;
 await event(manager,'openSwap',{match:n=>n.attr['data-id']===outgoing});assertBindings(manager);await event(manager,'stopEvent',{type:'touchmove'});await event(manager,'confirmSwap');assert.match(manager.data.error,/昵称/);await event(manager,'nameInput',{type:'input',value:'新牌友戊'});failWrites(true);await event(manager,'confirmSwap');failWrites(false);assert.match(manager.data.error,/保存失败/);await event(manager,'confirmSwap');assert.equal(manager.data.resting[0].id,outgoing);
 const incoming=manager.data.playing.find(p=>p.name==='新牌友戊').id;await event(manager,'openSwap',{match:n=>n.attr['data-id']===incoming});await event(manager,'closeSwap');await event(manager,'openSwap',{match:n=>n.attr['data-id']===incoming});await event(manager,'selectIncoming',{match:n=>n.attr['data-id']===outgoing});await event(manager,'confirmSwap');assert.equal(manager.data.playing[3].id,outgoing);
 const afterSwap=page('score');await afterSwap.onLoad({id:swapTable.id});await settle();await event(afterSwap,'managePlayers');assert.equal(afterSwap.data.entries.length,4);
 const swapState=await ledger.exportData();delete swapState.rooms.find(r=>r.id===swapTable.id).activePlayerIds;await ledger.importData(swapState);await manager.refresh();await settle();assertBindings(manager);await event(manager,'selectPlayer',{match:n=>n.attr['data-id']===manager.data.selection[0]});await event(manager,'confirmLineup');assert.match(manager.data.error,/四位/);await event(manager,'selectPlayer',{match:n=>n.attr['data-id']===incoming});await event(manager,'confirmLineup');assert.equal(manager.data.needsLineup,false);
 readFail=true;await manager.refresh();readFail=false;await settle();await event(manager,'refresh');await event(manager,'back');backFail=true;await event(manager,'back');backFail=false;nav('replace','/pages/detail/detail?id='+swapTable.id);}
 const expected={players:['openSwap','closeSwap','stopEvent','nameInput','selectIncoming','confirmSwap','selectPlayer','confirmLineup','back','refresh'],games:['open','back','refresh'],friends:['open','back','refresh'],index:['newRoom','joinRoom','openRoom','history','analysis','refresh'],create:['shuffleName','input','create'],join:['openCode','closeCode','input','lookup','example','profile','avatarError','join','changeRoom'],detail:['managePlayers','openCode','closeCode','invite','playerAvatarError','stopEvent','copy','closeInvite','score','toggleTrend','undo','finish','multiplierInput','multiplierPick','feeMode','feeInput','retryTrend','confirmSettlement','closeSettlement','newRoom','refresh','home'],score:['managePlayers','returnBoard','roundInput','roundEnd','sign','clearRound','input','saveRound','cancel','refresh','home'],history:['more','status','range','date','reset','open','refresh'],analysis:['moreFriends','range','yearChange','monthChange','openRecord','openGame','openCompanion','refresh'],companion:['open','back','refresh'],me:['edit','input','chooseAvatar','avatarError','nicknameReview','stopEvent','save','close','history','analysis','export','help','openBackup','copyBackup','backupInput','restore']};
 for(const [name,handlers]of Object.entries(expected))for(const h of handlers)assert.ok(coverage.has(name+'.'+h),'untested control: '+name+'.'+h);
 for(const [kind,url]of navigation){if(kind==='back')continue;const route=url.split('?')[0].slice(1);assert.ok(manifest.pages.includes(route),'missing route '+route);if(kind==='tab')assert.ok(manifest.tabBar.list.some(t=>t.pagePath===route));}
 console.log('PASS '+coverage.size+' rendered event handlers; all 13 pages; minicode placeholder/trend draw; invalid inputs; cancellation; storage/clipboard failure; backup/restore; fresh invitation identity; valid routes.');
});

test('a vacant seat says whether the next step is 添加 or 换人 on both the join and the swap screen',async()=>{
 // 一张只有庄家有名、其余三席全空的桌子。
 const table=await ledger.create({name:'空位状态验收',names:['','','']});
 const manager=page('players');await manager.onLoad({id:table.id});await settle();assertBindings(manager);
 assert.equal(manager.data.vacantCount,3,'三个空位');
 const sheet=()=>nodes(nodes(tree(manager)).filter(n=>n.attr?.class?.split(' ').includes('sheet')).at(-1));
 const heading=()=>text(sheet().find(n=>n.attr?.class==='heading'));
 const confirmLabel=()=>text(controls(manager).find(n=>n.attr.bindtap==='confirmSwap'));
 assert.match(text(nodes(tree(manager)).find(n=>n.attr?.class?.split(' ').includes('section-head')&&/当前上桌/.test(text(n)))),/3 个空位待添加/,'表头点明还有几个空位要添加');

 // 空位 → 添加
 const vacant=manager.data.playing.find(p=>p.empty);
 assert.ok(vacant,'当前上桌里确实有空位');
 await event(manager,'openSwap',{match:n=>n.attr['data-id']===vacant.id});
 assert.equal(manager.data.adding,true,'空位打开的是添加流程');
 assert.match(heading(),/添加牌友到空位/);assert.doesNotMatch(heading(),/替换/);
 assert.match(confirmLabel(),/确认添加/);assert.doesNotMatch(confirmLabel(),/换人/);
 await event(manager,'nameInput',{type:'input',value:'空位甲'});
 await event(manager,'confirmSwap');
 assert.match(toasts.at(-1).title,/已添加/,'添加成功的提示不能说换人');
 assert.ok(manager.data.playing.some(p=>p.name==='空位甲'),'新牌友已经上桌');

 // 有人的座位 → 换人
 const named=manager.data.playing.find(p=>p.name);
 await event(manager,'openSwap',{match:n=>n.attr['data-id']===named.id});
 assert.equal(manager.data.adding,false,'有人的座位打开的是换人流程');
 assert.match(heading(),new RegExp('替换 '+named.name));assert.doesNotMatch(heading(),/添加/);
 assert.match(confirmLabel(),/确认换人/);
 await event(manager,'closeSwap');

 // 换人记录同样要区分：空位补人记「添加」，替下在桌牌友记「换人」。
 const record=view.room(await ledger.get(table.id),(await ledger.load()).profile);
 assert.equal(record.lineupViews[0].kind,'add');assert.equal(record.lineupViews[0].label,'添加');assert.equal(record.lineupViews[0].outName,'空位');

 // 加入页：空位写「待添加」，在桌写「上桌中」，并标出你将坐的那一席。
 const invitation=await ledger.invite(table.id),state=await ledger.exportData();
 state.rooms=state.rooms.filter(r=>r.id!==table.id);
 await ledger.importData(state);
 await ledger.receive(invitation);
 const join=page('join');await join.onLoad({code:table.code});await settle();assertBindings(join);
 const seats=join.data.room.players;
 assert.ok(seats.every(p=>p.state&&p.stateLabel),'每个座位都有状态与文案');
 assert.ok(seats.filter(p=>p.state==='vacant').every(p=>p.stateLabel==='待添加'));
 assert.ok(seats.filter(p=>p.state==='playing').every(p=>p.stateLabel==='上桌中'));
 assert.equal(seats.filter(p=>p.chosen).length,1,'只标记一个将被坐下的空位');
 assert.equal(seats.find(p=>p.chosen).state,'vacant','入座只会落在空位上');
 assert.equal(seats.find(p=>p.chosen).id,join.data.seatId);
 const note=text(nodes(tree(join)).find(n=>n.attr?.class==='hint seat-note'));
 assert.match(note,/添加/,'加入页要说明这一步是添加');assert.match(note,/已离桌/,'并说明换人归房主处理');
 assert.match(text(controls(join).find(n=>n.attr.bindtap==='join')),/添加/,'入座按钮写清是添加到空位');
});
