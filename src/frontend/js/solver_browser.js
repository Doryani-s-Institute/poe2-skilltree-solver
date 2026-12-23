/* PoE2 Passive Solver — Modular Browser Steiner Optimization Engine (v15)
 * Provides:
 *  - Cost-aware redundant vertex pruning (preserves lower-cost Jewel Sockets)
 *  - Exact Dreyfus-Wagner DP for <= 8 terminals on contracted graph
 *  - Iterative Key-Path Exchange (2-opt degree-2 trunk bridge replacement)
 *  - Iterative Key-Vertex Relocation (3-Star Steiner hub relocation)
 */
(function (global) {
  "use strict";

  function createMinPQ() {
    const pq = [];
    return {
      get size() {
        return pq.length;
      },
      push(id, d) {
        pq.push({ id, d });
        let i = pq.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (pq[p].d <= pq[i].d) break;
          const tmp = pq[p];
          pq[p] = pq[i];
          pq[i] = tmp;
          i = p;
        }
      },
      pop() {
        const top = pq[0];
        const last = pq.pop();
        if (pq.length > 0) {
          pq[0] = last;
          let i = 0;
          while (true) {
            const l = i * 2 + 1;
            const r = l + 1;
            let m = i;
            if (l < pq.length && pq[l].d < pq[m].d) m = l;
            if (r < pq.length && pq[r].d < pq[m].d) m = r;
            if (m === i) break;
            const tmp = pq[i];
            pq[i] = pq[m];
            pq[m] = tmp;
            i = m;
          }
        }
        return top;
      },
    };
  }

  function pruneRedundantCostAware(treeSet, mustKeep, rootSet, adj, nodeCost) {
    let changed = true;
    while (changed) {
      changed = false;
      const cands = Array.from(treeSet)
        .filter((cand) => !mustKeep.has(cand))
        .sort((a, b) => nodeCost(b) - nodeCost(a));
      for (const cand of cands) {
        treeSet.delete(cand);
        const vis = new Set(rootSet);
        const q = Array.from(rootSet);
        for (let h = 0; h < q.length; h++) {
          const u = q[h];
          const nbs = adj.get(u);
          if (!nbs) continue;
          for (let i = 0; i < nbs.length; i++) {
            const v = nbs[i];
            if (treeSet.has(v) && !vis.has(v)) {
              vis.add(v);
              q.push(v);
            }
          }
        }
        let ok = true;
        for (const mk of mustKeep) {
          if (!vis.has(mk)) {
            ok = false;
            break;
          }
        }
        if (ok) changed = true;
        else treeSet.add(cand);
      }
    }
  }

  function optimizeKeyPathExchange(treeSet, opts) {
    const { mustKeep, rootSet, baseRoot, mustRemoteOrConnect, adj, allowNode, isCondOk, nodeCost, edgeGeoTie } = opts;
    const effCost = (v) => (rootSet.has(v) || baseRoot.has(v) || mustRemoteOrConnect.has(v) ? 0 : nodeCost(v));

    for (let pass = 0; pass < 16; pass++) {
      const selAdj = new Map();
      const isKey = new Set();
      for (const u of treeSet) {
        const nbs = [];
        for (const v of adj.get(u) || []) {
          if (treeSet.has(v)) nbs.push(v);
        }
        selAdj.set(u, nbs);
        if (mustKeep.has(u) || nbs.length !== 2) isKey.add(u);
      }

      const chains = [];
      const visEdge = new Set();
      for (const u of isKey) {
        for (const nb of selAdj.get(u) || []) {
          const ek = u < nb ? `${u}|${nb}` : `${nb}|${u}`;
          if (visEdge.has(ek)) continue;
          visEdge.add(ek);
          if (isKey.has(nb)) continue;
          const ch = [];
          let prevV = u;
          let cur = nb;
          let valid = true;
          while (!isKey.has(cur)) {
            ch.push(cur);
            const nbs = selAdj.get(cur) || [];
            const nxt = nbs[0] === prevV ? nbs[1] : nbs[0];
            if (!nxt) {
              valid = false;
              break;
            }
            const ek2 = cur < nxt ? `${cur}|${nxt}` : `${nxt}|${cur}`;
            visEdge.add(ek2);
            prevV = cur;
            cur = nxt;
          }
          if (valid && ch.length >= 1) chains.push({ u, w: cur, chain: ch });
        }
      }
      if (chains.length === 0) break;

      let improved = false;
      for (const kc of chains) {
        let oldVertCost = 0;
        let oldTieCost = 0;
        let pv = kc.u;
        for (const v of kc.chain) {
          oldVertCost += effCost(v);
          oldTieCost += edgeGeoTie(pv, v);
          pv = v;
        }
        oldTieCost += edgeGeoTie(pv, kc.w);
        const oldTotalCost = oldVertCost + oldTieCost;

        for (const v of kc.chain) treeSet.delete(v);

        const compA = new Set(rootSet);
        const q = Array.from(rootSet);
        for (let h = 0; h < q.length; h++) {
          const u = q[h];
          for (const v of adj.get(u) || []) {
            if (treeSet.has(v) && !compA.has(v)) {
              compA.add(v);
              q.push(v);
            }
          }
        }
        const compB = new Set();
        for (const x of treeSet) {
          if (!compA.has(x)) compB.add(x);
        }
        if (compB.size === 0) {
          pruneRedundantCostAware(treeSet, mustKeep, rootSet, adj, nodeCost);
          improved = true;
          break;
        }

        const dist = new Map();
        const prev = new Map();
        const pq = createMinPQ();
        for (const a of compA) {
          dist.set(a, 0);
          pq.push(a, 0);
        }
        let hit = null;
        while (pq.size > 0) {
          const cur = pq.pop();
          if (cur.d !== dist.get(cur.id)) continue;
          if (cur.d >= oldTotalCost) break;
          if (compB.has(cur.id)) {
            hit = cur.id;
            break;
          }
          for (const v of adj.get(cur.id) || []) {
            if (compA.has(v) || !allowNode(v) || !isCondOk(v)) continue;
            const vCost = compB.has(v) ? 0 : effCost(v);
            const cand = cur.d + vCost + edgeGeoTie(cur.id, v);
            if (cand < oldTotalCost && (!dist.has(v) || cand < dist.get(v))) {
              dist.set(v, cand);
              prev.set(v, cur.id);
              pq.push(v, cand);
            }
          }
        }

        if (hit !== null && dist.get(hit) < oldTotalCost) {
          const newPath = [];
          let newVertCost = 0;
          let cur = prev.get(hit);
          while (cur !== undefined && !compA.has(cur)) {
            newPath.push(cur);
            newVertCost += effCost(cur);
            cur = prev.get(cur);
          }
          if (newVertCost < oldVertCost || (newVertCost === oldVertCost && dist.get(hit) < oldTotalCost)) {
            for (const v of newPath) treeSet.add(v);
            pruneRedundantCostAware(treeSet, mustKeep, rootSet, adj, nodeCost);
            improved = true;
            break;
          }
        }

        for (const v of kc.chain) treeSet.add(v);
      }
      if (!improved) break;
    }
  }

  function optimizeKeyVertexRelocation(treeSet, opts) {
    const { mustKeep, rootSet, baseRoot, mustRemoteOrConnect, adj, allowNode, isCondOk, nodeCost, edgeGeoTie } = opts;
    const effCost = (v) => (rootSet.has(v) || baseRoot.has(v) || mustRemoteOrConnect.has(v) ? 0 : nodeCost(v));

    for (let pass = 0; pass < 10; pass++) {
      const selAdj = new Map();
      const isKey = new Set();
      const hubs = [];
      for (const u of treeSet) {
        const nbs = [];
        for (const v of adj.get(u) || []) {
          if (treeSet.has(v)) nbs.push(v);
        }
        selAdj.set(u, nbs);
        if (mustKeep.has(u) || nbs.length !== 2) isKey.add(u);
        if (!mustKeep.has(u) && nbs.length === 3) hubs.push(u);
      }
      if (hubs.length === 0) break;

      let improved = false;
      for (const hub of hubs) {
        const removed = [hub];
        let oldVertCost = effCost(hub);
        let oldTieCost = 0;
        for (const nb of selAdj.get(hub) || []) {
          let prevV = hub;
          let cur = nb;
          oldTieCost += edgeGeoTie(prevV, cur);
          while (!isKey.has(cur)) {
            removed.push(cur);
            oldVertCost += effCost(cur);
            const nbs = selAdj.get(cur) || [];
            const nxt = nbs[0] === prevV ? nbs[1] : nbs[0];
            if (!nxt) break;
            oldTieCost += edgeGeoTie(cur, nxt);
            prevV = cur;
            cur = nxt;
          }
        }
        const oldTotalCost = oldVertCost + oldTieCost;
        for (const v of removed) treeSet.delete(v);

        const compID = new Map();
        const comps = [[], [], []];
        let numComps = 0;
        let tooMany = false;
        for (const x of treeSet) {
          if (compID.has(x)) continue;
          if (numComps >= 3) {
            tooMany = true;
            break;
          }
          const cid = numComps++;
          const q = [x];
          compID.set(x, cid);
          for (let h = 0; h < q.length; h++) {
            const u = q[h];
            for (const v of adj.get(u) || []) {
              if (treeSet.has(v) && !compID.has(v)) {
                compID.set(v, cid);
                q.push(v);
              }
            }
          }
          comps[cid] = q;
        }

        if (tooMany || numComps !== 3) {
          for (const v of removed) treeSet.add(v);
          continue;
        }

        const dMaps = [new Map(), new Map(), new Map()];
        const pMaps = [new Map(), new Map(), new Map()];
        for (let k = 0; k < 3; k++) {
          const dk = dMaps[k];
          const pk = pMaps[k];
          const pq = createMinPQ();
          for (const s of comps[k]) {
            dk.set(s, 0);
            pq.push(s, 0);
          }
          while (pq.size > 0) {
            const cur = pq.pop();
            if (cur.d !== dk.get(cur.id) || cur.d >= oldTotalCost) continue;
            const leaveCost = compID.get(cur.id) === k ? 0 : effCost(cur.id);
            for (const v of adj.get(cur.id) || []) {
              if (compID.get(v) === k || !allowNode(v) || !isCondOk(v)) continue;
              const cand = cur.d + leaveCost + edgeGeoTie(cur.id, v);
              if (cand < oldTotalCost && (!dk.has(v) || cand < dk.get(v))) {
                dk.set(v, cand);
                pk.set(v, cur.id);
                pq.push(v, cand);
              }
            }
          }
        }

        let bestW = null;
        let bestTotal = oldTotalCost;
        for (const [w, d0] of dMaps[0]) {
          const d1 = dMaps[1].get(w);
          const d2 = dMaps[2].get(w);
          if (d1 === undefined || d2 === undefined) continue;
          const hubCost = compID.has(w) ? 0 : effCost(w);
          const tot = d0 + d1 + d2 + hubCost;
          if (tot < bestTotal) {
            bestTotal = tot;
            bestW = w;
          }
        }

        if (bestW !== null) {
          const newSet = new Set();
          if (!compID.has(bestW)) newSet.add(bestW);
          for (let k = 0; k < 3; k++) {
            let cur = pMaps[k].get(bestW);
            while (cur !== undefined && compID.get(cur) !== k) {
              if (!compID.has(cur)) newSet.add(cur);
              cur = pMaps[k].get(cur);
            }
          }
          let newVertCost = 0;
          for (const v of newSet) newVertCost += effCost(v);
          if (newVertCost < oldVertCost || (newVertCost === oldVertCost && bestTotal < oldTotalCost)) {
            for (const v of newSet) treeSet.add(v);
            pruneRedundantCostAware(treeSet, mustKeep, rootSet, adj, nodeCost);
            improved = true;
            break;
          }
        }

        for (const v of removed) treeSet.add(v);
      }
      if (!improved) break;
    }
  }

  // Exact Dreyfus-Wagner DP for small terminal sets (<= 8 non-root terminals) in browser.
  // Contracts degree-2 chains first so the state space is tiny and runs in < 50ms.
  function solveExactSmallInBrowser(terms, opts) {
    if (terms.length === 0 || terms.length > 8) return null;
    const { rootSet, baseRoot, mustRemoteOrConnect, adj, allowNode, isCondOk, nodeCost, edgeGeoTie } = opts;

    // 1. Build reachable subgraph with super-root index 0 = baseRoot.
    const idToIdx = new Map();
    const idxToId = ["__ROOT__"];
    idToIdx.set("__ROOT__", 0);
    const vis = new Set(baseRoot);
    const bfs = Array.from(baseRoot);
    for (let h = 0; h < bfs.length; h++) {
      const u = bfs[h];
      for (const v of adj.get(u) || []) {
        if (vis.has(v) || !allowNode(v) || !isCondOk(v)) continue;
        vis.add(v);
        idToIdx.set(v, idxToId.length);
        idxToId.push(v);
        bfs.push(v);
      }
    }
    const n = idxToId.length;
    const isTerm = new Uint8Array(n);
    isTerm[0] = 1;
    const termIdxs = [];
    for (const t of terms) {
      const idx = idToIdx.get(t);
      if (idx === undefined) return null;
      isTerm[idx] = 1;
      termIdxs.push(idx);
    }

    const vCost = new Float64Array(n);
    vCost[0] = 0;
    for (let i = 1; i < n; i++) {
      const nid = idxToId[i];
      vCost[i] = mustRemoteOrConnect.has(nid) ? 0 : nodeCost(nid);
    }

    const gAdj = Array.from({ length: n }, () => new Set());
    const minRootTie = new Map();
    for (const b of baseRoot) {
      for (const nb of adj.get(b) || []) {
        if (!baseRoot.has(nb)) {
          const vi = idToIdx.get(nb);
          if (vi !== undefined) {
            gAdj[0].add(vi);
            gAdj[vi].add(0);
            const t = edgeGeoTie(b, nb);
            if (!minRootTie.has(vi) || t < minRootTie.get(vi)) minRootTie.set(vi, t);
          }
        }
      }
    }
    for (let i = 1; i < n; i++) {
      const nid = idxToId[i];
      for (const nb of adj.get(nid) || []) {
        if (baseRoot.has(nb)) {
          gAdj[i].add(0);
          gAdj[0].add(i);
        } else {
          const vi = idToIdx.get(nb);
          if (vi !== undefined && vi !== i) {
            gAdj[i].add(vi);
            gAdj[vi].add(i);
          }
        }
      }
    }
    const tieOf = (u, v) => {
      if (u === 0) return minRootTie.get(v) || 30;
      if (v === 0) return minRootTie.get(u) || 30;
      return edgeGeoTie(idxToId[u], idxToId[v]);
    };

    // Leaf pruning
    const alive = new Uint8Array(n);
    alive.fill(1);
    const leafQ = [];
    for (let i = 0; i < n; i++) {
      if (!isTerm[i] && gAdj[i].size <= 1) leafQ.push(i);
    }
    for (let h = 0; h < leafQ.length; h++) {
      const u = leafQ[h];
      if (!alive[u] || isTerm[u] || gAdj[u].size > 1) continue;
      alive[u] = 0;
      for (const v of gAdj[u]) {
        gAdj[v].delete(u);
        if (alive[v] && !isTerm[v] && gAdj[v].size <= 1) leafQ.push(v);
      }
      gAdj[u].clear();
    }

    // Contract degree-2 non-terminal chains
    const isSuper = new Uint8Array(n);
    const superList = [];
    for (let i = 0; i < n; i++) {
      if (!alive[i]) continue;
      if (isTerm[i] || gAdj[i].size !== 2) {
        isSuper[i] = 1;
        superList.push(i);
      }
    }
    const m = superList.length;
    if (m === 0 || m > 2200) return null;
    const g2l = new Int32Array(n).fill(-1);
    for (let i = 0; i < m; i++) g2l[superList[i]] = i;

    const bestEdge = new Map();
    const visChain = new Uint8Array(n);
    for (let uL = 0; uL < m; uL++) {
      const uG = superList[uL];
      for (const first of gAdj[uG]) {
        if (!alive[first]) continue;
        if (isSuper[first]) {
          const vL = g2l[first];
          if (uL < vL) {
            const key = `${uL}|${vL}`;
            const t = tieOf(uG, first);
            const old = bestEdge.get(key);
            if (!old || t < old.cost) bestEdge.set(key, { a: uL, b: vL, cost: t, chain: [] });
          }
          continue;
        }
        if (visChain[first]) continue;
        const ch = [];
        let cCost = 0;
        let prev = uG;
        let cur = first;
        let ok = true;
        while (!isSuper[cur]) {
          visChain[cur] = 1;
          ch.push(cur);
          cCost += tieOf(prev, cur) + vCost[cur];
          let nxt = -1;
          for (const nb of gAdj[cur]) {
            if (alive[nb] && nb !== prev) {
              nxt = nb;
              break;
            }
          }
          if (nxt === -1) {
            ok = false;
            break;
          }
          prev = cur;
          cur = nxt;
        }
        if (!ok) continue;
        cCost += tieOf(prev, cur);
        const vL = g2l[cur];
        if (uL === vL) continue;
        let a = uL,
          b = vL,
          cSlice = ch;
        if (a > b) {
          a = vL;
          b = uL;
          cSlice = ch.slice().reverse();
        }
        const key = `${a}|${b}`;
        const old = bestEdge.get(key);
        if (!old || cCost < old.cost) bestEdge.set(key, { a, b, cost: cCost, chain: cSlice });
      }
    }

    const cAdj = Array.from({ length: m }, () => []);
    for (const e of bestEdge.values()) {
      cAdj[e.a].push({ to: e.b, cost: e.cost, chain: e.chain });
      cAdj[e.b].push({ to: e.a, cost: e.cost, chain: e.chain.slice().reverse() });
    }
    const nw = new Float64Array(m);
    for (let i = 0; i < m; i++) nw[i] = i === g2l[0] ? 0 : vCost[superList[i]];

    const k = termIdxs.length;
    const numMasks = 1 << k;
    const INF = 1e15;
    const dp = new Float64Array(numMasks * m);
    dp.fill(INF);
    const pKind = new Uint8Array(numMasks * m);
    const pArg = new Int32Array(numMasks * m);
    const pEdge = new Int16Array(numMasks * m);

    for (let ti = 0; ti < k; ti++) {
      const lv = g2l[termIdxs[ti]];
      dp[(1 << ti) * m + lv] = nw[lv];
    }

    for (let mask = 1; mask < numMasks; mask++) {
      const base = mask * m;
      if ((mask & (mask - 1)) !== 0) {
        const lowest = mask & -mask;
        for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
          if ((sub & lowest) === 0) continue;
          const rem = mask ^ sub;
          const sB = sub * m;
          const rB = rem * m;
          for (let u = 0; u < m; u++) {
            const a = dp[sB + u];
            if (a >= INF) continue;
            const b = dp[rB + u];
            if (b >= INF) continue;
            const cand = a + b - nw[u];
            if (cand < dp[base + u]) {
              dp[base + u] = cand;
              pKind[base + u] = 1;
              pArg[base + u] = sub;
            }
          }
        }
      }
      const rootL = g2l[0];
      const fullMask = numMasks - 1;
      const pq = createMinPQ();
      for (let u = 0; u < m; u++) {
        const du = dp[base + u];
        if (du < INF && (mask !== fullMask || du < dp[base + rootL])) {
          pq.push(u, du);
        }
      }
      while (pq.size > 0) {
        const cur = pq.pop();
        const u = cur.id;
        if (cur.d !== dp[base + u]) continue;
        if (mask === fullMask && cur.d >= dp[base + rootL]) break;
        const row = cAdj[u];
        for (let ei = 0; ei < row.length; ei++) {
          const e = row[ei];
          const v = e.to;
          const cand = cur.d + e.cost + nw[v];
          if (cand < dp[base + v]) {
            dp[base + v] = cand;
            pKind[base + v] = 2;
            pArg[base + v] = u;
            pEdge[base + v] = ei;
            pq.push(v, cand);
          }
        }
      }
    }

    const rootL = g2l[0];
    const fullMask = numMasks - 1;
    if (dp[fullMask * m + rootL] >= INF) return null;

    const outTree = new Set(baseRoot);
    const stack = [{ mask: fullMask, u: rootL }];
    while (stack.length > 0) {
      const st = stack.pop();
      const gV = superList[st.u];
      if (gV !== 0) outTree.add(idxToId[gV]);
      const idx = st.mask * m + st.u;
      if (pKind[idx] === 1) {
        const sub = pArg[idx];
        stack.push({ mask: sub, u: st.u }, { mask: st.mask ^ sub, u: st.u });
      } else if (pKind[idx] === 2) {
        const prevU = pArg[idx];
        const ei = pEdge[idx];
        const ch = cAdj[prevU][ei].chain;
        for (let i = 0; i < ch.length; i++) {
          if (ch[i] !== 0) outTree.add(idxToId[ch[i]]);
        }
        stack.push({ mask: st.mask, u: prevU });
      }
    }
    return outTree;
  }

  const MAX_AFFINITY_BONUS_PER_NODE = 2500;
  const AFFINITY_STEM_MAP = {
    ignites: "ignite", ignited: "ignite", igniting: "ignite",
    burns: "burn", burning: "burn",
    bleeds: "bleed", bleeding: "bleed",
    poisons: "poison", poisoned: "poison", poisoning: "poison",
    shocks: "shock", shocked: "shock", shocking: "shock",
    chills: "chill", chilled: "chill", chilling: "chill",
    freezes: "freeze", frozen: "freeze", freezing: "freeze",
    electrocutes: "electrocute", electrocuted: "electrocute",
    ailments: "ailment", grenades: "grenade", detonators: "detonator",
    attacks: "attack", spells: "spell", projectiles: "projectile",
    bolts: "bolt", crossbows: "crossbow", bows: "bow",
    minions: "minion", totems: "totem", warcries: "warcry",
    curses: "curse", flasks: "flask", charms: "charm",
    hits: "hit", hitting: "hit", crits: "crit", charges: "charge",
    allies: "ally", companions: "companion", traps: "trap", mines: "mine",
    marks: "mark", banners: "banner", hazards: "hazard",
    enemies: "enemy", skills: "skill",
  };
  const AFFINITY_GLUE_WORDS = new Set([
    "you", "your", "with", "from", "for", "of", "to", "on", "in", "the", "a", "an", "and", "or", "by",
    "as", "if", "have", "has", "had", "are", "is", "be", "been", "being", "that", "this", "they", "them",
    "their", "it", "its", "at", "per", "up", "any", "all", "while", "when", "during", "recently", "past",
    "second", "seconds", "can", "cannot", "not", "no", "than", "into", "against", "within", "based", "equal",
    "equivalent", "also", "only", "each", "every", "different", "already", "inflict", "inflicted", "deal",
    "deals", "dealing", "gain", "gains", "gained", "increased", "reduced", "more", "less", "additional",
    "extra", "maximum", "minimum", "enemy", "skill", "hit", "damage", "chance", "effect", "effects",
    "rate", "value",
  ]);
  const AFFINITY_BIGRAM_ONLY = new Set([
    "magnitude", "duration", "speed", "recovery", "time", "threshold", "cost", "limit",
  ]);

  function extractNodeStatFeaturesJS(n) {
    const enStats = n && n.stats && Array.isArray(n.stats.en) ? n.stats.en : null;
    if (!enStats || enStats.length === 0) return { templates: [], phrases: [], tokens: [] };
    const tplSet = new Set();
    const phrSet = new Set();
    const tokSet = new Set();
    for (let si = 0; si < enStats.length; si++) {
      const s = String(enStats[si] || "").toLowerCase().trim();
      if (!s) continue;
      const tpl = s.replace(/[+-]?\d+(?:\.\d+)?%?/g, "#").replace(/\s+/g, " ").trim();
      if (tpl) tplSet.add(tpl);
      const parts = s.split(/[^a-z]+/);
      const filtered = [];
      const lineWords = new Set();
      for (let pi = 0; pi < parts.length; pi++) {
        let w = parts[pi];
        if (!w || w.length <= 1) continue;
        if (AFFINITY_STEM_MAP[w]) w = AFFINITY_STEM_MAP[w];
        lineWords.add(w);
        if (AFFINITY_GLUE_WORDS.has(w)) continue;
        filtered.push(w);
        if (!AFFINITY_BIGRAM_ONLY.has(w)) tokSet.add(w);
      }
      for (let i = 0; i + 1 < filtered.length; i++) {
        phrSet.add(filtered[i] + "_" + filtered[i + 1]);
      }
      if (lineWords.has("ignite") && lineWords.has("faster")) phrSet.add("__faster_ignite");
      if (lineWords.has("bleed") && lineWords.has("faster")) phrSet.add("__faster_bleed");
      if (lineWords.has("poison") && lineWords.has("faster")) phrSet.add("__faster_poison");
      if (lineWords.has("ailment") && lineWords.has("faster")) phrSet.add("__faster_ailment");
      if (lineWords.has("flammability")) phrSet.add("__flammability");
      if (lineWords.has("damaging") && lineWords.has("ailment") && lineWords.has("magnitude")) phrSet.add("__damaging_ailment_mag");
      if (lineWords.has("ignite") && lineWords.has("magnitude") && !lineWords.has("flammability")) phrSet.add("__ignite_mag");
      if (lineWords.has("grenade") && lineWords.has("cooldown")) phrSet.add("__grenade_cd");
      if (lineWords.has("grenade") && lineWords.has("area")) phrSet.add("__grenade_aoe");
      if (lineWords.has("critical") && (lineWords.has("bonus") || lineWords.has("multiplier"))) phrSet.add("__crit_bonus");
      if (lineWords.has("critical") && lineWords.has("chance")) phrSet.add("__crit_chance");
    }
    return {
      templates: Array.from(tplSet),
      phrases: Array.from(phrSet),
      tokens: Array.from(tokSet),
    };
  }

  const treeFeatCache = new WeakMap();

  function getCachedTreeFeaturesJS(tree) {
    let cache = treeFeatCache.get(tree);
    if (cache) return cache;
    cache = new Map();
    const nodes = tree && tree.nodes;
    if (nodes) {
      for (const nid in nodes) {
        const n = nodes[nid];
        if (n && !n.refOnly && n.stats && Array.isArray(n.stats.en) && n.stats.en.length > 0) {
          cache.set(nid, extractNodeStatFeaturesJS(n));
        }
      }
    }
    treeFeatCache.set(tree, cache);
    return cache;
  }

  // Strictly sub-PointUnit (<2,500 vs 1,000,000) stat affinity costs: never adds an extra passive point,
  // while preferring equal-point small passives whose stats align with the group's target notables.
  function buildAffinityNodeCosts(tree, targets) {
    if (!tree || !tree.nodes || !targets) return null;
    const targetSet = targets instanceof Set ? targets : new Set(targets);
    if (targetSet.size === 0) return null;
    const featCache = getCachedTreeFeaturesJS(tree);
    const tplCnt = new Map();
    const phrCnt = new Map();
    const tokCnt = new Map();
    let hasAny = false;
    for (const tid of targetSet) {
      const f = featCache.get(tid);
      if (!f) continue;
      for (const t of f.templates) {
        tplCnt.set(t, (tplCnt.get(t) || 0) + 1);
        hasAny = true;
      }
      for (const p of f.phrases) {
        phrCnt.set(p, (phrCnt.get(p) || 0) + 1);
        hasAny = true;
      }
      for (const tok of f.tokens) {
        tokCnt.set(tok, (tokCnt.get(tok) || 0) + 1);
        hasAny = true;
      }
    }
    if (!hasAny) return null;

    const costs = new Map();
    for (const [nid, f] of featCache) {
      const n = tree.nodes[nid];
      if (!n || n.kind !== "small" || n.attr || targetSet.has(nid)) continue;
      let score = 0;
      for (const t of f.templates) {
        const c = tplCnt.get(t) || 0;
        if (c > 0) score += c * 600;
      }
      for (const p of f.phrases) {
        const c = phrCnt.get(p) || 0;
        if (c > 0) score += c * 180;
      }
      for (const tok of f.tokens) {
        const c = tokCnt.get(tok) || 0;
        if (c > 0) score += c * 70;
      }
      if (score > MAX_AFFINITY_BONUS_PER_NODE) score = MAX_AFFINITY_BONUS_PER_NODE;
      if (score > 0) costs.set(nid, 1000000 - score);
    }
    return costs.size > 0 ? costs : null;
  }

  function pruneDeadEndAttrLeaves(tree, adj, allocSet, protectedSet, rootSet) {
    if (!tree || !tree.nodes || !allocSet || allocSet.size === 0) return;
    const condGates = new Set();
    const markGates = (s) => {
      if (!s) return;
      for (const id of s) {
        const n = tree.nodes[id];
        if (n && n.unlock && !n.unlock.asc && Array.isArray(n.unlock.nodes)) {
          for (const g of n.unlock.nodes) condGates.add(String(g));
        }
      }
    };
    markGates(allocSet);
    markGates(protectedSet);

    let removed = true;
    while (removed) {
      removed = false;
      const ids = Array.from(allocSet).sort();
      for (let i = 0; i < ids.length; i++) {
        const u = ids[i];
        if ((rootSet && rootSet.has(u)) || (protectedSet && protectedSet.has(u)) || condGates.has(u)) continue;
        const n = tree.nodes[u];
        if (!n || n.kind !== "small" || !n.attr) continue;
        let deg = 0;
        for (const v of adj.get(u) || []) {
          if ((rootSet && rootSet.has(v)) || allocSet.has(v) || (protectedSet && protectedSet.has(v))) deg++;
        }
        if (deg <= 1) {
          allocSet.delete(u);
          removed = true;
        }
      }
    }
  }

  global.Poe2BrowserSolver = {
    pruneRedundantCostAware,
    optimizeKeyPathExchange,
    optimizeKeyVertexRelocation,
    solveExactSmallInBrowser,
    buildAffinityNodeCosts,
    pruneDeadEndAttrLeaves,
  };
})(window);
