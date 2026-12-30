// PoE2 tree 1_0, jewel revision 1. Algorithm references and data provenance: TIMELESS.md.
// Pure browser/Node implementation. Every generator belongs to a single query.
(function (host) {
  "use strict";
  const bounds = {6: [100, 8000], 7: [79, 30977]};
  const wordRange = 0x100000000;
  const mat1 = 0x8f7011ee, mat2 = 0xfc78ff1f, temper = 0x3793fdff;

  class Roller {
    constructor() {
      this.words = new Uint32Array(4);
      this.key = new Uint32Array(5);
    }
    init(n) {
      const s = this.words;
      s[0] = 0; s[1] = mat1; s[2] = mat2; s[3] = temper;
      // TinyMT init_by_array, lag = midpoint = 1. Both key lengths need 8 mixes.
      for (let i = 0; i < 12; i++) {
        const a = i & 3, b = (i+1)&3, c = (i+2)&3, d = (i+3)&3;
        if (i < 8) {
          const x = s[a] ^ s[b] ^ s[d];
          let m = Math.imul(x ^ (x >>> 27), 1664525);
          s[b] += m;
          m += i === 0 ? n : a + (i <= n ? this.key[i-1] : 0);
          s[c] += m;
          s[a] = m;
        } else {
          const x = (s[a] + s[b] + s[d]) | 0;
          let m = Math.imul(x ^ (x >>> 27), 1566083941);
          s[b] ^= m;
          m -= a;
          s[c] ^= m;
          s[a] = m;
        }
      }
      for (let i = 0; i < 8; i++) this.advance();
    }
    advance() {
      const s = this.words;
      const p = (s[0] & 0x7fffffff) ^ s[1] ^ s[2];
      const q = s[3] ^ (s[3] << 1);
      const t = p ^ (p >>> 1) ^ q, mask = -(t & 1);
      s[0] = s[1]; s[1] = s[2] ^ (mask & mat1);
      s[2] = q ^ (t << 10) ^ (mask & mat2); s[3] = t;
    }
    next() {
      this.advance();
      const s = this.words;
      const t = s[0] + (s[2] >>> 8);
      return (s[3] ^ t ^ (-(t & 1) & temper)) >>> 0;
    }
    socketKey(seed, type, index) {
      const k = this.key;
      k[0]=seed; k[1]=type; k[2]=1; k[3]=index; k[4]=0;
      this.init(5);
      return (this.next() & 65535) ^ 32768;
    }
    roll(id, key, table) {
      const k = this.key;
      k[0]=id; k[1]=key; k[2]=12345;
      this.init(3);
      // The game consumes a chance roll before weighted reservoir sampling.
      let result = -1;
      for (let i = 0; i < table.length; i++) {
        const step = table[i];
        let value;
        do { value = this.next(); } while (value >= step.limit);
        if (value % step.total < step.weight) result = i-1;
      }
      return result;
    }
  }
  function steps(pool) {
    let total = 0;
    function entry(weight, total) {
      return {weight, total, limit: wordRange - wordRange % total};
    }
    return [entry(0,101), ...pool.map(row => entry(row.weight, total += row.weight))];
  }
  function create(tree, data, hooks = {}) {
    if (tree.version !== "1.0") throw Error("军团珠宝需要 1.0 天赋树");
    const sockets = Object.values(tree.nodes).filter(n => n.kind === "jewel")
      .map(n => ({id: Number(n.id), code: n.code})).sort((a,b) => a.code.localeCompare(b.code));
    const byId = new Map();
    const eligible = Object.values(tree.nodes).filter(n => n.kind === "notable" && !n.blightedJewel);
    for (const {id} of sockets) {
      const center = tree.nodes[id], index = data.slots.indexOf(id);
      if (index < 0) throw Error("珠宝孔与天赋树版本不符");
      const nodes = eligible.filter(n => Math.hypot(n.x-center.x,n.y-center.y) <= tree.jewelConfig.legionWorldRadius)
        .map(n => Number(n.id)).sort((a,b)=>a-b);
      byId.set(id, {index,nodes});
    }
    const tables = {6:steps(data[6]), 7:steps(data[7])};
    function pool(type) {
      if (type !== 6 && type !== 7) throw RangeError("珠宝类型无效");
      return data[type];
    }
    function socket(id) {
      if (!byId.has(id)) throw RangeError("孔位无效");
      return byId.get(id);
    }
    function lookup(type,seed,socketId) {
      const rows = pool(type), [lo,hi] = bounds[type];
      if (!Number.isInteger(seed) || seed < lo || seed > hi) throw RangeError("种子超出范围");
      const {nodes,index} = socket(socketId), rng = new Roller();
      const key = rng.socketKey(seed,type,index);
      return nodes.map(nodeId => ({
        nodeId, original: hooks.name?.(nodeId) || tree.nodes[nodeId].name.tw,
        ...rows[rng.roll(nodeId,key,tables[type])], allocated: !!hooks.allocated?.(nodeId)
      }));
    }
    async function search(type, socketId, targets, progress, signal) {
      const rows = pool(type), [lo,hi] = bounds[type], table = tables[type];
      const selected = socketId === 0 ? sockets : [{id:socketId}];
      if (!targets.length || targets.length>3 || new Set(targets.map(t=>t.id)).size !== targets.length)
        throw RangeError("请选择 1 至 3 个不同的大点");
      const required = targets.map(t => {
        const pos = rows.findIndex(r=>r.id===t.id);
        if (pos < 0 || !Number.isInteger(t.min) || t.min < 1) throw RangeError("目标无效");
        return {pos, min:t.min};
      });
      const needed = required.reduce((n,r)=>n+r.min,0);
      const points = new Uint8Array(rows.length);
      for (const r of required) points[r.pos] = 1;
      const rng = new Roller(), tally = new Uint8Array(rows.length);
      const order = (a,b) => b.hits-a.hits || a.socketId-b.socketId || a.seed-b.seed;
      const top = [], limit = 100;
      let last = performance.now();
      for (let i=0; i<selected.length; i++) {
        const id = selected[i].id, {nodes:all,index} = socket(id);
        const nodes = all.filter(n => !tree.nodes[n].refOnly);
        if (nodes.length < needed) continue;
        for (let seed=lo; seed<=hi; seed++) {
          if ((seed-lo)%256 === 0) {
            if (performance.now()-last > 22) {
              progress?.((i + (seed-lo)/(hi-lo+1))/selected.length);
              await new Promise(resolve => setTimeout(resolve,0));
              last = performance.now();
            }
            signal?.throwIfAborted();
          }
          const key = rng.socketKey(seed,type,index);
          tally.fill(0);
          let hits = 0;
          for (let j=0;j<nodes.length;j++) {
            const p = rng.roll(nodes[j],key,table);
            tally[p]++;
            hits += points[p];
            if (hits + nodes.length-j-1 < needed) break;
          }
          if (hits < needed || (top.length===limit && top[limit-1].hits > hits)) continue;
          if (required.some(r=>tally[r.pos]<r.min)) continue;
          const candidate = {socketId:id,seed,hits};
          if (top.length===limit && order(candidate,top[limit-1])>=0) continue;
          top.push(candidate);
          top.sort(order);
          if (top.length>limit) top.pop();
        }
      }
      signal?.throwIfAborted();
      progress?.(1);
      return top;
    }
    return {sockets, pool, lookup, search, focus:hooks.focus};
  }
  host.Timeless = {create,Roller,steps};
})(globalThis);
