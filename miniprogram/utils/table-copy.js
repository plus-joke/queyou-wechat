const names=['今天也有好牌气','牌搭子集合啦','摸牌五分钟，快乐一整晚','四人到齐，快乐开席','小赢随缘，开心满分','今晚主打一个相聚','把烦恼留在牌桌外','不急，下一张会更好','老友碰面，好运碰牌','茶水已满，牌友就位','手气未知，友情满分','这桌快乐不封顶','快乐开杠事务所','一桌好牌，满座老友','先聚为敬，好牌随行','牌场见，笑声不断'];
const lines=['牌可以慢慢摸，老友要常常聚。','今天的好手气，从见到你开始。','小记输赢，认真收集相聚的快乐。','桌名随心取，快乐一起攒。','好牌搭子不催你，只等你入座。','先把桌开好，好运正在路上。'];
function pick(items,previous,random=Math.random){const candidates=items.filter(x=>x!==previous);return candidates[Math.min(candidates.length-1,Math.floor(random()*candidates.length))]||items[0];}
module.exports={names,lines,name:(previous,random)=>pick(names,previous,random),line:()=>pick(lines)};
