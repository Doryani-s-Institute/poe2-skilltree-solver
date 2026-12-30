(function(host) {
  "use strict";
  const cat = JewelCatalogue;
  const order = (a,b) => b.hits-a.hits || a.socket-b.socket || a.seed-b.seed;
  const mod = id => cat.overrides.find(m=>m.id===id);
  async function inflate(id) {
    const raw = atob(JewelBlocks[id]), bytes = new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    const block = new Uint8Array(await new Response(stream).arrayBuffer());
    if (block.length !== 30899*cat.overrides.length) throw Error("亵渎数据不完整");
    return block;
  }
  async function search(q,progress,signal) {
    const rows=[], rng=new Timeless.Roller(), pool=TimelessData[q.type];
    const table=Timeless.steps(pool), target=pool.findIndex(m=>m.id===q.target);
    const [a,b]=q.overrides.map(mod), index=cat.overrides.indexOf(a);
    const sockets=cat.sockets.filter(s=>!q.socket||s.id===q.socket).sort((a,b)=>a.id-b.id);
    const [lo,hi]=q.type===7?[79,30977]:[100,8000];
    if (!sockets.length || q.target && target<0 || !Number.isInteger(q.min) || !Number.isInteger(q.max) ||
        q.min<lo || q.max>hi || q.min>q.max || q.overrides.length>2 ||
        q.overrides.some(id=>!mod(id)||q.type!==7) || (b&&b===a)) throw Error("请检查查询条件");
    let total=0, scanned=0, last=performance.now();
    for (const s of sockets) {
      signal?.throwIfAborted();
      const slot=TimelessData.slots.indexOf(s.id), n=s.nodes.length;
      if (slot<0) throw Error("孔位版本不匹配");
      if (b && n<2) continue;
      const block=a?await inflate(s.id):null;
      const step=b?(n===2?1:(((a.hash+s.base+b.hash)>>>0)%(n-2))+1):0;
      for (let seed=q.min;seed<=q.max;seed++) {
        if ((scanned++ & 255)===0 && performance.now()-last>25) {
          progress?.("已扫描 "+scanned.toLocaleString()+" 组孔位与种子");
          await new Promise(r=>setTimeout(r,0));
          signal?.throwIfAborted();
          last=performance.now();
        }
        const pos=a?block[(seed-79)*cat.overrides.length+index]:-1;
        const first=a?s.nodes[pos]:0, second=b?s.nodes[(pos+step)%n]:0;
        if ((q.landings[0] && q.landings[0]!==first) || (q.landings[1] && q.landings[1]!==second)) continue;
        let hits=0;
        if (target>=0) {
          const key=rng.socketKey(seed,q.type,slot);
          for (const id of s.normal) {
            if (id!==first && id!==second && rng.roll(id,key,table)===target) hits++;
          }
          if (hits<q.count) continue;
        }
        total++;
        if (rows.length===100 && rows[99].hits>=hits) continue;
        rows.push({socket:s.id,seed,hits,landings:b?[first,second]:a?[first]:[]});
        rows.sort(order);
        if (rows.length>100) rows.pop();
      }
    }
    signal?.throwIfAborted();
    return {total,rows,scanned};
  }
  function preview(api,q,row) {
    const changes=api.lookup(q.type,row.seed,row.socket).map(r=>{
      const i=row.landings.indexOf(r.nodeId);
      return i<0?r:{...r,...mod(q.overrides[i]),desecrated:true};
    });
    api.preview(row.socket,row.seed,changes);
    api.focus(row.socket);
    return changes;
  }
  // The original browser bridge returns ordered node IDs. Keep the same
  // placement details for consumers of both desktop and browser rankings.
  async function rank(q,progress,signal) {
    const result = await host.PoB2Core.rank(q,progress,signal);
    const mods = (q.overrides || []).map(mod);
    for (const row of result.rows) {
      if (!Array.isArray(row.landings) || row.landings.length !== mods.length)
        throw Error("亵渎落点数量不完整");
      row.placements = row.landings.map((node,i) => {
        const name = cat.names[node];
        if (!name) throw Error("缺少亵渎落点名称");
        return {node,name,replacement:mods[i].name};
      });
    }
    return result;
  }
  host.JewelSearch={search,preview,rank};
})(globalThis);
