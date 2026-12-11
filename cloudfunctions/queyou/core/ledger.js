// 由 scripts/sync-core.cjs 从 miniprogram/core/ledger.js 复制，请勿直接修改。
(function(root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.QueyouLedger = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const uid = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  const fail = (message) => {
    throw new Error(message);
  };
  const clean = (v, max, fallback = "") => {
    const s = String(v == null ? fallback : v).trim();
    if (s.length > max) fail("\u5185\u5BB9\u592A\u957F\u4E86\uFF0C\u8BF7\u63A7\u5236\u5728 " + max + " \u4E2A\u5B57\u4EE5\u5185");
    return s;
  };
  const colors = ["green", "amber", "blue", "rose"];
  const delta = (record, id) => record.scores ? record.scores[id] || 0 : (record.to === id ? record.amount : 0) - (record.from === id ? record.amount : 0);
  function currentPlayers(room) {
    const ids=Array.isArray(room.activePlayerIds)?room.activePlayerIds:room.players.slice(0,4).map(p=>p.id);
    return ids.map(id=>room.players.find(p=>p.id===id)).filter(Boolean);
  }
  function recordPlayers(room,record) {
    if(Array.isArray(record.playerIds))return record.playerIds;
    if(room.players.length<=4)return room.players.filter(p=>p.name).map(p=>p.id);
    return record.scores?Object.keys(record.scores).filter(id=>room.players.some(p=>p.id===id&&p.name)):room.players.slice(0,4).filter(p=>p.name).map(p=>p.id);
  }
  function roundScores(players, values = {}) {
    const seated = players.filter((p) => p.name);
    if (seated.length < 2) fail("\u81F3\u5C11\u4E24\u4F4D\u724C\u53CB\u5165\u5EA7\u540E\u624D\u80FD\u8BB0\u5206");
    if (!values || typeof values !== "object" || Array.isArray(values) || Object.keys(values).some((id) => !players.some((p) => p.id === id))) fail("\u73A9\u5BB6\u5206\u6570\u683C\u5F0F\u4E0D\u6B63\u786E");
    const scores = {}, missing = [];
    for (const p of players) {
      const raw = values[p.id];
      if (!p.name) {
        if (raw != null && raw !== "" && Number(raw) !== 0) fail("\u7A7A\u5EA7\u4E0D\u80FD\u8BB0\u5206");
        scores[p.id] = 0;
        continue;
      }
      if (raw == null || raw === "") {
        missing.push(p);
        continue;
      }
      const n = typeof raw === "number" ? raw : typeof raw === "string" && /^[+-]?\d+$/.test(raw.trim()) ? Number(raw) : NaN;
      if (!Number.isSafeInteger(n) || Math.abs(n) > 1e5) fail("\u6BCF\u4F4D\u73A9\u5BB6\u7684\u5206\u6570\u5FC5\u987B\u662F \u2212100000\uFF5E100000 \u7684\u6574\u6570");
      scores[p.id] = n;
    }
    if (missing.length > 1) fail("\u8BF7\u586B\u5199\u5176\u4F59\u724C\u53CB\u7684\u8F93\u8D62\u5206\uFF0C\u7559\u4E00\u4F4D\u81EA\u52A8\u8865\u9F50");
    const sum = Object.values(scores).reduce((a, n) => a + n, 0);
    if (missing.length) {
      const n = -sum;
      if (Math.abs(n) > 1e5) fail("\u81EA\u52A8\u8BA1\u7B97\u7684\u5206\u6570\u8D85\u51FA 100000\uFF0C\u8BF7\u6838\u5BF9\u8F93\u5165");
      scores[missing[0].id] = n === 0 ? 0 : n;
    } else if (sum !== 0) fail("\u5168\u684C\u80DC\u8D1F\u5408\u8BA1\u5FC5\u987B\u4E3A 0\uFF0C\u8BF7\u6838\u5BF9\u5206\u6570");
    if (Object.values(scores).every((n) => n === 0)) fail("\u672C\u5C40\u5168\u4E3A 0\uFF0C\u65E0\u9700\u8BB0\u5206");
    return scores;
  }
  function multiplier(value = 1) {
    const text=String(value).trim();
    if(!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)||Number(text)<0.01||Number(text)>100)fail('倍率须为 0.01～100，最多两位小数');
    return Number(text);
  }
  function splitFee(players,input={mode:'none',total:0}) {
    if(!input||!['none','aa'].includes(input.mode))fail('请选择有效的台费方式');
    const shares=Object.fromEntries(players.map(p=>[p.id,0]));
    if(input.mode==='none')return {mode:'none',total:0,shares};
    const text=String(input.total).trim();
    if(!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text)||Number(text)<=0||Number(text)>100000)fail('台费须大于 0 且不超过 100000，最多两位小数');
    const active=players.filter(p=>p.name);if(active.length<2)fail('至少两位玩家才能均 A 台费');
    const cents=Math.round(Number(text)*100),base=Math.floor(cents/active.length),remainder=cents%active.length;
    active.forEach((p,i)=>{shares[p.id]=(base+(i<remainder?1:0))/100;});
    return {mode:'aa',total:cents/100,shares};
  }
  function normalize(source) {
    const s=clone(source);
    if(s.profile&&s.profile.avatar===undefined)s.profile.avatar='';
    for(const r of [...s.rooms,...s.history,...s.available])for(const p of r.players)delete p.seat;
    return s;
  }
  function validateRoom(r) {
    if (!r || typeof r.id !== "string" || !r.id || !/^\d{6}$/.test(r.code) || !["active", "finished"].includes(r.status) || !Array.isArray(r.players) || r.players.length < 4 || new Set(r.players.map((p) => p.id)).size !== r.players.length || !r.players.every((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.name.length <= 32) || !Array.isArray(r.records) || !Number.isFinite(Date.parse(r.createdAt))) fail("\u724C\u5C40\u6570\u636E\u683C\u5F0F\u4E0D\u6B63\u786E\uFF0C\u672A\u8986\u76D6\u73B0\u6709\u8BB0\u5F55");
    if(r.activePlayerIds!==undefined&&(!Array.isArray(r.activePlayerIds)||r.activePlayerIds.length!==4||new Set(r.activePlayerIds).size!==4||!r.activePlayerIds.every(id=>r.players.some(p=>p.id===id))))fail('本局参与者数据不正确');
    if(r.lineupChanges!==undefined&&(!Array.isArray(r.lineupChanges)||r.lineupChanges.some(t=>!t||!Number.isFinite(Date.parse(t.at))||!Number.isInteger(t.afterRound)||t.afterRound<0||!r.players.some(p=>p.id===t.outId)||!r.players.some(p=>p.id===t.inId)||t.outId===t.inId)))fail('换人记录格式不正确');
    if(r.multiplier!==undefined)multiplier(r.multiplier);
    if(r.tableFee!==undefined)splitFee(r.players,r.tableFee);
    for (const t of r.records) {
      if(t&&t.tableFee!==undefined)splitFee(r.players,t.tableFee);
      if (!t || !Number.isFinite(Date.parse(t.at))) fail("\u8BB0\u5206\u8BB0\u5F55\u4E0D\u6B63\u786E\uFF0C\u672A\u8986\u76D6\u73B0\u6709\u8BB0\u5F55");
      if (t.scores) {
        const ids = r.players.map((p) => p.id);
        if (typeof t.scores !== "object" || Array.isArray(t.scores) || Object.keys(t.scores).length !== 4 || !Object.keys(t.scores).every(id=>ids.includes(id)) || Object.values(t.scores).some((n) => !Number.isSafeInteger(n) || Math.abs(n) > 1e5) || Object.values(t.scores).reduce((a, n) => a + n, 0) !== 0 || r.players.some((p) => !p.name && t.scores[p.id] != null && t.scores[p.id] !== 0)) fail("\u73A9\u5BB6\u80DC\u8D1F\u8BB0\u5F55\u4E0D\u6B63\u786E\uFF0C\u672A\u8986\u76D6\u73B0\u6709\u8BB0\u5F55");
        if(t.playerIds!==undefined&&(!Array.isArray(t.playerIds)||t.playerIds.length!==4||new Set(t.playerIds).size!==4||!t.playerIds.every(id=>Object.prototype.hasOwnProperty.call(t.scores,id)&&r.players.some(p=>p.id===id&&p.name))))fail('每局必须记录四位参与者');
      } else if (!r.players.some((p) => p.id === t.from) || !r.players.some((p) => p.id === t.to) || t.from === t.to || !Number.isSafeInteger(t.amount) || t.amount < 1 || t.amount > 1e5) fail("\u65E7\u7248\u8BB0\u5206\u8BB0\u5F55\u4E0D\u6B63\u786E\uFF0C\u672A\u8986\u76D6\u73B0\u6709\u8BB0\u5F55");
    }
    if(r.feeRecord){const fee=splitFee(r.players,r.tableFee),entry=r.feeRecord;if(r.status!=='finished'||!entry.id||!Number.isFinite(Date.parse(entry.at))||entry.total!==fee.total||!entry.shares||r.players.some(p=>entry.shares[p.id]!==fee.shares[p.id]))fail('台费记录格式不正确');}
    if (r.status === "finished" && !Number.isFinite(Date.parse(r.endedAt))) fail("\u7ED3\u675F\u65F6\u95F4\u4E0D\u6B63\u786E");
    return r;
  }
  function validate(s) {
    if (!s || s.schemaVersion !== 3 || !s.profile || typeof s.profile.id !== "string" || typeof s.profile.name!=="string" || !s.profile.name.trim() || s.profile.name.length > 32 || !Array.isArray(s.rooms) || !Array.isArray(s.history) || !Array.isArray(s.available)) fail("\u5907\u4EFD\u6570\u636E\u683C\u5F0F\u4E0D\u6B63\u786E\uFF0C\u672A\u8986\u76D6\u73B0\u6709\u8BB0\u5F55");
    if(s.profile.avatar!==undefined&&(typeof s.profile.avatar!=='string'||s.profile.avatar.length>4096))fail('头像数据格式不正确');
    const all = [...s.rooms, ...s.history, ...s.available];
    all.forEach(validateRoom);
    if (new Set(all.map((r) => r.id)).size !== all.length || new Set(all.map((r) => r.code)).size !== all.length) fail("\u724C\u684C\u6807\u8BC6\u91CD\u590D\uFF0C\u672A\u8986\u76D6\u73B0\u6709\u8BB0\u5F55");
    if (s.rooms.some((r) => r.status !== "active") || s.history.some((r) => r.status !== "finished")) fail("\u724C\u684C\u72B6\u6001\u4E0D\u6B63\u786E");
    return s;
  }
  function hydrate(seed, now = Date.now()) {
    const s = clone(seed), originalId = s.profile.id, localId = "local-" + uid(), shift = seed.generatedAt ? now - Date.parse(seed.generatedAt) : 0;
    [...s.rooms, ...s.history, ...s.available].forEach((r) => {
      r.createdAt = new Date(Date.parse(r.createdAt) + shift).toISOString();
      if (r.endedAt) r.endedAt = new Date(Date.parse(r.endedAt) + shift).toISOString();
      if(r.feeRecord)r.feeRecord.at=new Date(Date.parse(r.feeRecord.at)+shift).toISOString();
      r.records.forEach((t) => {
        t.at = new Date(Date.parse(t.at) + shift).toISOString();
      });
    });
    s.profile.id = localId;
    [...s.rooms, ...s.history, ...s.available].forEach((r) => {
      if (r.hostId === originalId) r.hostId = localId;
      r.players.forEach((p) => {
        if (p.userId === originalId) p.userId = localId;
      });
      r.records.forEach((t) => {
        if (t.actorId === originalId) t.actorId = localId;
      });
    });
    delete s.generatedAt;
    s.revision = 0;
    return validate(normalize(s));
  }
  function demoSignature(room){
    const text=JSON.stringify({name:room.name,players:room.players.map(p=>({name:p.name,color:p.color})),multiplier:room.multiplier||1,tableFee:room.tableFee||{mode:'none',total:0},records:room.records.map(t=>({scores:room.players.map(p=>delta(t,p.id)),note:t.note||'',offset:Date.parse(t.at)-Date.parse(room.createdAt),tableFee:t.tableFee||null})),duration:Date.parse(room.endedAt)-Date.parse(room.createdAt)});
    let value=2166136261;for(let i=0;i<text.length;i++)value=Math.imul(value^text.charCodeAt(i),16777619);return (value>>>0).toString(16);
  }
  function mergeDemoHistory(source, seed, now = Date.now()) {
    if(!seed.mockDatasetVersion || source.mockDatasetVersion >= seed.mockDatasetVersion)return source;
    const retired=new Map((seed.retiredMocks||[]).map(r=>[r.id,r.signature])),known=new Set([...seed.rooms,...seed.history].map(r=>r.id).concat([...retired.keys()]));
    if(![...source.rooms,...source.history].some(r=>r.demo&&known.has(r.id)))return source;
    const s=clone(source);s.history=s.history.filter(r=>!r.demo||!retired.has(r.id)||demoSignature(r)!==retired.get(r.id));const fresh=hydrate(seed,now),ids=new Set([...s.rooms,...s.history,...s.available].map(r=>r.id)),codes=new Set([...s.rooms,...s.history,...s.available].map(r=>r.code));
    for(const room of fresh.history){
      if(ids.has(room.id)||codes.has(room.code))continue;
      if(room.hostId===fresh.profile.id)room.hostId=s.profile.id;
      for(const player of room.players)if(player.userId===fresh.profile.id)player.userId=s.profile.id;
      for(const record of room.records)if(record.actorId===fresh.profile.id)record.actorId=s.profile.id;
      s.history.push(room);ids.add(room.id);codes.add(room.code);
    }
    s.history.sort((a,b)=>Date.parse(b.endedAt)-Date.parse(a.endedAt));
    s.mockDatasetVersion=seed.mockDatasetVersion;s.revision=(s.revision||0)+1;
    return validate(s);
  }
  function read(s) {
    return clone({ schemaVersion: 3, profile: s.profile, rooms: s.rooms, history: s.history, available: s.available.map((r) => ({ id: r.id, code: r.code, name: r.name })), revision: s.revision });
  }
  function get(s, id) {
    const r = [...s.rooms, ...s.history].find((r2) => r2.id === id);
    if (!r) fail("\u6CA1\u6709\u627E\u5230\u8FD9\u573A\u724C\u5C40");
    return clone(r);
  }
  function lookup(s, code) {
    if (!/^\d{6}$/.test(String(code))) fail("\u8BF7\u8F93\u5165 6 \u4F4D\u623F\u95F4\u53F7");
    const r = [...s.rooms, ...s.available, ...s.history].find((r2) => r2.code === String(code));
    if (!r) fail("\u6CA1\u6709\u627E\u5230\u8FD9\u5F20\u724C\u684C\uFF0C\u8BF7\u6838\u5BF9\u623F\u95F4\u53F7\u6216\u6253\u5F00\u5B8C\u6574\u9080\u8BF7\u94FE\u63A5");
    if (r.status === "finished") fail("\u8FD9\u5F20\u724C\u684C\u5DF2\u7ECF\u7ED3\u675F\uFF0C\u53EF\u4EE5\u5728\u5386\u53F2\u4E2D\u56DE\u770B");
    // onTable 区分三种座位：真空位（可直接添加）、已离桌（需房主换回）、正在桌上。
    const active = currentPlayers(r);
    return { id: r.id, code: r.code, name: r.name, joined: s.rooms.some((x) => x.id === r.id), players: r.players.map((p) => ({ ...clone(p), onTable: active.some((x) => x.id === p.id), occupied: !!p.userId || !!p.name || !active.some(x => x.id === p.id) })) };
  }
  function change(source, action, input = {}) {
    const s = normalize(source);
    let result;
    if (action === "profile") {
      const name = clean(input.name, 32);
      if (!name) fail("\u6635\u79F0\u4E0D\u80FD\u4E3A\u7A7A");
      s.profile.name = name;
      if(input.avatar!==undefined){if(typeof input.avatar!=='string'||input.avatar.length>4096)fail('头像数据格式不正确');s.profile.avatar=input.avatar;}
      result = s.profile;
    } else if (action === "create") {
      if (input.nickname !== void 0) {
        const nickname = clean(input.nickname, 32);
        if (!nickname) fail("\u8BF7\u586B\u5199\u6211\u7684\u6635\u79F0");
        s.profile.name = nickname;
      }
      const names = [s.profile.name, ...Array.isArray(input.names) ? input.names : ["", "", ""]].map((n) => clean(n, 32));
      if (names.length !== 4) fail("请设置四位玩家");
      const filled = names.filter(Boolean);
      if (new Set(filled).size !== filled.length) fail("\u724C\u53CB\u6635\u79F0\u4E0D\u80FD\u91CD\u590D");
      let code;
      do {
        code = String(1e5 + Math.floor(Math.random() * 9e5));
      } while ([...s.rooms, ...s.history, ...s.available].some((r) => r.code === code));
      result = { id: uid(), code, name: clean(input.name, 20) || "\u597D\u53CB\u5C0F\u805A", hostId: s.profile.id, status: "active", createdAt: (/* @__PURE__ */ new Date()).toISOString(), endedAt: null, version: 0, players: names.map((name, i) => ({ id: uid(), name, userId: i === 0 ? s.profile.id : name ? "local-friend-"+uid() : null, avatar:i===0?s.profile.avatar||"":"", color: colors[i] })), records: [] };
      s.rooms.unshift(result);
    } else if (action === "join") {
      const found = lookup(s, input.code), existing = s.rooms.find((r) => r.id === found.id);
      if (existing) result = existing;
      else {
        const r = s.available.find((r2) => r2.id === found.id), p = r.players.find((p2) => p2.id === input.seatId);
        if (!p || p.userId || p.name || !currentPlayers(r).some(x=>x.id===p.id)) fail("\u8FD9\u4E2A\u5EA7\u4F4D\u5DF2\u7ECF\u6709\u4EBA\u4E86\uFF0C\u8BF7\u6362\u4E00\u4E2A");
        const name = clean(input.name || s.profile.name, 32);
        if (!name) fail("\u8BF7\u586B\u5199\u6635\u79F0");
        if (r.players.some((x) => x.id !== p.id && x.name === name)) fail("\u540C\u684C\u5DF2\u6709\u76F8\u540C\u6635\u79F0\uFF0C\u8BF7\u6362\u4E2A\u540D\u5B57");
        p.name = name;
        p.userId = s.profile.id;
        p.avatar = s.profile.avatar || "";
        r.version++;
        s.available = s.available.filter((x) => x.id !== r.id);
        s.rooms.unshift(r);
        result = r;
      }
    } else {
      const r = s.rooms.find((r2) => r2.id === input.id);
      if (!r) fail("\u672C\u573A\u5DF2\u7ED3\u675F\u6216\u4E0D\u5B58\u5728\uFF0C\u8BF7\u4ECE\u5386\u53F2\u56DE\u770B");
      if (action === "round") {
        if (r.records.some((t) => input.requestId && t.requestId === input.requestId)) return { state: s, result: clone(r) };
        if(input.version!==undefined&&input.version!==r.version)fail('牌桌刚刚更新，请返回记分板重新计分');
        const playing=currentPlayers(r).filter(p=>p.name);
        if(r.players.length>4&&!r.activePlayerIds)fail('本场超过四位牌友，请先确认本局四位参与者');
        if(r.players.length>4&&playing.length!==4)fail('请先凑齐本局四位玩家');
        if(input.playerIds!==undefined&&(!Array.isArray(input.playerIds)||input.playerIds.length!==4||new Set(input.playerIds).size!==4||playing.length!==4||!input.playerIds.every(id=>playing.some(p=>p.id===id))))fail('每局只能记录当前上桌的四位玩家');
        const selected=r.players.length>4||input.playerIds?currentPlayers(r):r.players;
        const scores = roundScores(selected, input.scores);
        if(input.tableFee!==undefined){const fee=splitFee(r.players,input.tableFee);r.tableFee={mode:fee.mode,total:fee.total};}
        r.records.push({ ...(input.playerIds!==undefined?{playerIds:input.playerIds.slice()}:{}),...(input.tableFee!==undefined?{tableFee:clone(r.tableFee)}:{}),id: uid(), requestId: input.requestId || uid(), scores, note: clean(input.note, 40), at: (/* @__PURE__ */ new Date()).toISOString(), actorId: s.profile.id });
      } else if (action === "undo") {
        const last = r.records[r.records.length - 1];
        if (!last) fail("\u8FD8\u6CA1\u6709\u53EF\u64A4\u9500\u7684\u8BB0\u5206");
        if (last.id !== input.recordId) fail("\u724C\u684C\u521A\u521A\u66F4\u65B0\uFF0C\u8BF7\u91CD\u65B0\u786E\u8BA4");
        r.records.pop();
        if(last.tableFee!==undefined)r.tableFee=clone(r.records.length&&r.records[r.records.length-1].tableFee||{mode:'none',total:0});
      } else if (action === "finish") {
        if (input.version !== r.version) fail("\u724C\u684C\u521A\u521A\u66F4\u65B0\uFF0C\u8BF7\u6838\u5BF9\u5206\u6570\u540E\u91CD\u8BD5");
        r.multiplier=multiplier(input.multiplier===undefined?1:input.multiplier);
        const fee=splitFee(r.players,input.tableFee||r.tableFee);r.tableFee={mode:fee.mode,total:fee.total};
        r.status = "finished";
        r.endedAt = (/* @__PURE__ */ new Date()).toISOString();
        if(fee.mode==='aa')r.feeRecord={id:uid(),at:r.endedAt,total:fee.total,shares:fee.shares};
        s.rooms = s.rooms.filter((x) => x.id !== r.id);
        s.history.unshift(r);
      } else if (action === 'lineup') {
        if(input.version!==r.version)fail('牌桌刚刚更新，请重新确认上桌牌友');
        const ids=input.playerIds;
        if(!Array.isArray(ids)||ids.length!==4||new Set(ids).size!==4||!ids.every(id=>r.players.some(p=>p.id===id&&p.name)))fail('请选择四位不同的上桌牌友');
        r.activePlayerIds=ids.slice();
      } else if (action === 'substitute') {
        if(input.version!==r.version)fail('牌桌刚刚更新，请重新确认换人');
        const current=currentPlayers(r),out=current.find(p=>p.id===input.outId);
        if(!out)fail('请选择当前上桌的玩家');
        let incoming;
        if(input.inId){incoming=r.players.find(p=>p.id===input.inId);if(!incoming||!incoming.name||current.some(p=>p.id===incoming.id))fail('请选择一位未上桌的牌友');}
        else {const name=clean(input.name,32);if(!name)fail('请填写新牌友昵称');if(r.players.some(p=>p.name===name))fail('昵称已存在，请从离桌牌友中选择');incoming={id:uid(),name,userId:'local-friend-'+uid(),avatar:'',color:colors[r.players.length%colors.length]};r.players.push(incoming);}
        r.activePlayerIds=current.map(p=>p.id===out.id?incoming.id:p.id);
        if(!r.lineupChanges)r.lineupChanges=[];
        r.lineupChanges.push({id:uid(),at:new Date().toISOString(),afterRound:r.records.length,outId:out.id,inId:incoming.id});
      } else if (action === "player") {
        const p = r.players.find((p2) => p2.id === input.seatId);
        if (!p || p.userId || p.name || !currentPlayers(r).some(x=>x.id===p.id)) fail("\u8BE5\u5EA7\u4F4D\u5DF2\u7ECF\u6709\u4EBA\u4E86");
        const name = clean(input.name, 32);
        if (!name) fail("\u8BF7\u586B\u5199\u724C\u53CB\u6635\u79F0");
        if (r.players.some((x) => x.id !== p.id && x.name === name)) fail("\u724C\u53CB\u6635\u79F0\u4E0D\u80FD\u91CD\u590D");
        p.name = name;
        p.userId = "local-friend-" + uid();
      } else fail("\u4E0D\u652F\u6301\u7684\u672C\u5730\u64CD\u4F5C");
      r.version++;
      result = r;
    }
    s.revision = (s.revision || 0) + 1;
    validate(s);
    return { state: s, result: clone(result) };
  }
  function invite(s, id) {
    const r = get(s, id);
    if (r.status !== "active") fail("\u672C\u573A\u5DF2\u7ECF\u7ED3\u675F");
    return { kind: "queyou-local-invite", version: 1, room: { ...r, lineupChanges: [],records: [], demo: false, version: 0 }, note: "邀请只携带牌桌与玩家信息\uFF0C\u5206\u6570\u5728\u5404\u8BBE\u5907\u72EC\u7ACB\u4FDD\u5B58" };
  }
  function receive(source, invitation) {
    const s = normalize(source);
    if (invitation?.kind !== "queyou-local-invite" || invitation.version !== 1) fail("\u9080\u8BF7\u5185\u5BB9\u4E0D\u6B63\u786E");
    const r = clone(invitation.room);
    if(Array.isArray(r&&r.players))r.players.forEach(p=>{delete p.seat;});
    validateRoom(r);
    if (r.status !== "active") fail("\u9080\u8BF7\u7684\u724C\u684C\u5DF2\u7ED3\u675F");
    const existing = [...s.rooms, ...s.available, ...s.history].find((x) => x.code === r.code || x.id === r.id);
    if (existing) {
      if (existing.id !== r.id || existing.code !== r.code) fail("\u623F\u95F4\u53F7\u4E0E\u672C\u5730\u724C\u684C\u51B2\u7A81\uFF0C\u8BF7\u91CD\u65B0\u521B\u5EFA\u9080\u8BF7");
      return s;
    }
    r.demo = false;
    s.available.unshift(r);
    s.revision = (s.revision || 0) + 1;
    validate(s);
    return s;
  }
  return { clone, uid, delta, currentPlayers, recordPlayers, roundScores, validate, validateRoom, normalize, multiplier, splitFee, hydrate, demoSignature, mergeDemoHistory, read, get, lookup, change, invite, receive };
});
