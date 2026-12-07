const dates=require('./date-range');
const view=require('./ledger-view');
function query(data,keys){return keys.map(k=>encodeURIComponent(k)+'='+encodeURIComponent(data[k]||'')).join('&');}
function periodRows(history,options={}){
 const range=options.range||'all';let rows=history,label='全部时间';
 if(range==='year'){const year=Number(options.year);if(!Number.isInteger(year)||year<1900||year>9999)throw new Error('年份不正确');rows=dates.filter(rows,{range:'year'},new Date(year,0,1));label=year+' 年';}
 else if(range==='month'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(options.month||''))throw new Error('月份不正确');const [year,month]=options.month.split('-').map(Number);rows=dates.filter(rows,{range:'month'},new Date(year,month-1,1));label=options.month;}
 else if(range!=='all')throw new Error('请选择有效的日期范围');
 return {rows,label};
}
function historyRows(state,options={}){
 const status=options.status||'all',range=options.range||'all';if(!['all','active','finished'].includes(status))throw new Error('请选择有效的牌局状态');
 const source=[...state.rooms,...state.history].filter(r=>status==='all'||r.status===status);
 const rows=dates.filter(source,{...options,range}).sort((a,b)=>Date.parse(b.endedAt||b.createdAt)-Date.parse(a.endedAt||a.createdAt)).map(r=>view.room(r,state.profile));
 const label={all:'全部时间',year:'当年',month:'当月',week:'当周',custom:(options.startDate||'')+' 至 '+(options.endDate||'')}[range];
 return {rows,label:({all:'全部牌局',active:'正在进行',finished:'已结束'}[status])+' · '+label};
}
module.exports={query,periodRows,historyRows};
