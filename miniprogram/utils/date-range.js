const {dateKey}=require('./ledger-view');
function day(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))throw new Error('请选择完整的起止日期');const [y,m,d]=value.split('-').map(Number),date=new Date(y,m-1,d);if(dateKey(date)!==value)throw new Error('日期不正确');return date;}
function bounds(range,startDate,endDate,now=new Date()){
 let start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),end=new Date(start);
 if(range==='all')return [-Infinity,Infinity];
 if(range==='custom'){start=day(startDate);end=day(endDate);if(start>end)throw new Error('开始日期不能晚于结束日期');end.setDate(end.getDate()+1);}
 else if(range==='year'){start=new Date(now.getFullYear(),0,1);end=new Date(now.getFullYear()+1,0,1);}
 else if(range==='month'){start=new Date(now.getFullYear(),now.getMonth(),1);end=new Date(now.getFullYear(),now.getMonth()+1,1);}
 else if(range==='week'){start.setDate(start.getDate()-(start.getDay()+6)%7);end=new Date(start);end.setDate(end.getDate()+7);}
 else throw new Error('请选择有效的日期范围');
 return [start.getTime(),end.getTime()];
}
function filter(rows,options,now){const [start,end]=bounds(options.range,options.startDate,options.endDate,now);return rows.filter(r=>{const at=Date.parse(r.status==='finished'?r.endedAt:r.createdAt);return at>=start&&at<end;});}
module.exports={bounds,filter,day};
