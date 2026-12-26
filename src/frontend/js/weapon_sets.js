/* PoE2 Passive Solver — Weapon Set I / II / III Per-Set Preferred & Joint Route Planner Module (v17)
 * Official PoE2 1.0 rules verified against tree_1_0.json & official PoB2 PassiveSpec.lua:
 *  - Default all classes: 2 Weapon Sets (I / II), budget 24 passive points
 *  - Duelist · 萬兵之主 (Master at Arms, Duelist1) [default when Duelist1 Ascendancy is selected, or #50042]:
 *      unlocks Weapon Set III (3 sets total) + 6 pts -> 30 weapon set points!
 *  - Mercenary · 女巫獵人 / 猎魔人 (Witchhunter, Mercenary2) [default when Mercenary2 Ascendancy is selected, or #8272]:
 *      +100 weapon set points -> 124 weapon set points (2 sets I / II).
 *  - Global-only passives (Keystones & Jewel Sockets) CANNOT be allocated with weapon-set points
 *    and MUST reside on Shared Main Tree (allocMode = 0).
 *  - Every passive node belongs to at most ONE group across {Main, Set I, Set II, Set III};
 *    total character points spent = |Main| + max(|Set I|, |Set II|, |Set III|).
 */
(function (global) {
  "use strict";

  const MANIFOLD_MASTER_ID = "50042"; // Duelist1 萬兵之主 · 多重大師 (3rd weapon set + 6 pts)
  const WEAPON_MASTER_ID = "8272";    // Mercenary2 女巫獵人 · 武器大師 (+100 weapon set pts)
  const BASE_BUDGET = 24;

  const SET_META = {
    "1": { key: "1", label: "組 I", fullLabel: "武器組 I", short: "I", color: "#f87171", border: "#fca5a5", glow: "rgba(248, 113, 113, 0.55)" },
    "2": { key: "2", label: "組 II", fullLabel: "武器組 II", short: "II", color: "#34d399", border: "#6ee7b7", glow: "rgba(52, 211, 153, 0.55)" },
    "3": { key: "3", label: "組 III", fullLabel: "武器組 III", short: "III", color: "#60a5fa", border: "#93c5fd", glow: "rgba(96, 165, 250, 0.55)" },
  };

  function isGlobalOnlyKind(kind) {
    return kind === "keystone" || kind === "jewel";
  }

  function getCapabilities(plan) {
    const ascList = plan && plan.ascAllocated instanceof Set ? Array.from(plan.ascAllocated) : (plan && plan.ascAllocated) || [];
    const ascSet = new Set(ascList.map(String));
    const ascId = String((plan && plan.ascId) || "");
    // Selecting 萬兵之主 (Duelist1) automatically defaults to 多重大師 capabilities (3 sets + 30 pts);
    // selecting 女巫獵人 / 猎魔人 (Mercenary2) automatically defaults to 武器大師 capabilities (124 pts).
    const hasManifoldMaster = !!(plan && (ascId === "Duelist1" || ascSet.has(MANIFOLD_MASTER_ID)));
    const hasWeaponMaster = !!(plan && (ascId === "Mercenary2" || ascSet.has(WEAPON_MASTER_ID)));
    const maxSets = hasManifoldMaster ? 3 : 2;
    let budget = BASE_BUDGET;
    if (hasManifoldMaster) budget += 6;
    if (hasWeaponMaster) budget += 100;
    return { maxSets, budget, hasManifoldMaster, hasWeaponMaster };
  }

  function ensureWeaponSetsMap(plan) {
    if (!plan.weaponSets || typeof plan.weaponSets !== "object") {
      plan.weaponSets = { "1": [], "2": [], "3": [] };
    }
    for (const k of ["1", "2", "3"]) {
      if (!Array.isArray(plan.weaponSets[k])) plan.weaponSets[k] = [];
    }
    return plan.weaponSets;
  }

  function ensureWeaponSetPreferredMap(plan) {
    if (!plan.weaponSetPreferred || typeof plan.weaponSetPreferred !== "object") {
      plan.weaponSetPreferred = { "1": [], "2": [], "3": [] };
    }
    for (const k of ["1", "2", "3"]) {
      if (plan.weaponSetPreferred[k] instanceof Set) {
        plan.weaponSetPreferred[k] = Array.from(plan.weaponSetPreferred[k]);
      } else if (!Array.isArray(plan.weaponSetPreferred[k])) {
        plan.weaponSetPreferred[k] = [];
      }
    }
    return plan.weaponSetPreferred;
  }

  // Returns "" (not preferred), "main" (shared main preferred), or "1" | "2" | "3"
  function getNodePreferredGroup(plan, nid) {
    if (!plan || !nid) return "";
    const s = String(nid);
    if (plan.preferred instanceof Set ? plan.preferred.has(s) : Array.isArray(plan.preferred) && plan.preferred.includes(s)) {
      return "main";
    }
    const wsp = plan.weaponSetPreferred;
    if (wsp) {
      for (const k of ["1", "2", "3"]) {
        if (Array.isArray(wsp[k]) && wsp[k].includes(s)) return k;
      }
    }
    return "";
  }

  function getPreferredCounts(plan) {
    const main = plan && plan.preferred instanceof Set ? plan.preferred.size : ((plan && plan.preferred) || []).length;
    const wsp = (plan && plan.weaponSetPreferred) || {};
    const p1 = Array.isArray(wsp["1"]) ? wsp["1"].length : 0;
    const p2 = Array.isArray(wsp["2"]) ? wsp["2"].length : 0;
    const p3 = Array.isArray(wsp["3"]) ? wsp["3"].length : 0;
    return {
      main,
      p1,
      p2,
      p3,
      wsTotal: p1 + p2 + p3,
      total: main + p1 + p2 + p3,
    };
  }

  // Sets or moves `nid` to `targetGroup` ("" to remove, "main", "1", "2", "3"), enforcing mutual exclusivity.
  function setNodePreferredGroup(plan, nid, targetGroup) {
    const s = String(nid);
    if (plan.preferred instanceof Set) {
      plan.preferred.delete(s);
    } else if (Array.isArray(plan.preferred)) {
      plan.preferred = plan.preferred.filter((x) => x !== s);
    }
    const wsp = ensureWeaponSetPreferredMap(plan);
    for (const k of ["1", "2", "3"]) {
      wsp[k] = wsp[k].filter((x) => x !== s);
    }
    if (targetGroup === "main") {
      if (plan.preferred instanceof Set) plan.preferred.add(s);
      else plan.preferred.push(s);
    } else if (targetGroup === "1" || targetGroup === "2" || targetGroup === "3") {
      wsp[targetGroup].push(s);
    }
  }

  function getSummary(plan) {
    const caps = getCapabilities(plan);
    const ws = ensureWeaponSetsMap(plan);
    const prefCounts = getPreferredCounts(plan);
    const s1 = ws["1"].length;
    const s2 = ws["2"].length;
    const s3 = caps.maxSets >= 3 ? ws["3"].length : 0;
    const mainPts = plan.allocated instanceof Set ? plan.allocated.size : (plan.allocated || []).length;
    const maxSetPts = Math.max(s1, s2, s3);
    return {
      mainPts,
      s1,
      s2,
      s3,
      pMain: prefCounts.main,
      p1: prefCounts.p1,
      p2: prefCounts.p2,
      p3: prefCounts.p3,
      prefTotal: prefCounts.total,
      maxSetPts,
      totalEffectivePts: mainPts + maxSetPts,
      budget: caps.budget,
      maxSets: caps.maxSets,
      hasManifoldMaster: caps.hasManifoldMaster,
      hasWeaponMaster: caps.hasWeaponMaster,
    };
  }

  function getNodeWeaponSet(plan, nid) {
    const ws = plan && plan.weaponSets;
    if (!ws) return "";
    for (const k of ["1", "2", "3"]) {
      if (Array.isArray(ws[k]) && ws[k].includes(nid)) return k;
    }
    return "";
  }

  function shortestPathInSet(setKey, targetId, ctx) {
    const { plan, tree, rootSet, adj, allowNode, isCondOk, connectedMain, edgeGeoTie } = ctx;
    const targetNode = tree && tree.nodes && tree.nodes[targetId];
    if (!targetNode || isGlobalOnlyKind(targetNode.kind)) return null;

    const ws = ensureWeaponSetsMap(plan);
    let mainSet;
    if (connectedMain instanceof Set) {
      mainSet = new Set([...rootSet, ...connectedMain]);
    } else {
      const allocArr = plan.allocated instanceof Set ? Array.from(plan.allocated) : plan.allocated || [];
      const remSet =
        plan.remoteOrigins instanceof Set
          ? plan.remoteOrigins
          : new Set(Array.isArray(plan.remoteOrigins) ? plan.remoteOrigins : []);
      const allocSet = new Set(allocArr.filter((x) => !remSet.has(x)));
      mainSet = new Set(rootSet);
      const mq = Array.from(rootSet);
      for (let h = 0; h < mq.length; h++) {
        const u = mq[h];
        for (const v of adj.get(u) || []) {
          if (allocSet.has(v) && !mainSet.has(v)) {
            mainSet.add(v);
            mq.push(v);
          }
        }
      }
    }
    const ownSet = new Set(ws[setKey] || []);
    const otherExclusive = new Set();
    for (const k of ["1", "2", "3"]) {
      if (k !== setKey) {
        for (const id of ws[k] || []) otherExclusive.add(id);
      }
    }
    if (mainSet.has(targetId) || ownSet.has(targetId)) return [];
    if (otherExclusive.has(targetId) || !allowNode(targetId)) return null;

    const activeCondSet = new Set([...mainSet, ...ownSet]);
    if (isCondOk && !isCondOk(targetId, activeCondSet)) return null;

    const geoFn =
      typeof edgeGeoTie === "function"
        ? edgeGeoTie
        : (aId, bId) => {
            const na = tree && tree.nodes && tree.nodes[aId];
            const nb = tree && tree.nodes && tree.nodes[bId];
            if (!na || !nb) return 30;
            return Math.max(1, Math.min(500, Math.round(Math.hypot(na.x - nb.x, na.y - nb.y) * 0.1)));
          };

    // Smooth Dijkstra (1,000,000 per passive point + Euclidean geometric tie-breaker) so equal-hop curves follow natural arcs
    const base = new Set([...mainSet, ...ownSet]);
    const dist = new Map();
    const prev = new Map();
    const pq = [];
    const pushPQ = (id, d) => {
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
    };
    const popPQ = () => {
      const top = pq[0];
      const last = pq.pop();
      if (pq.length > 0) {
        pq[0] = last;
        let i = 0;
        for (;;) {
          let l = i * 2 + 1, r = l + 1, sm = i;
          if (l < pq.length && pq[l].d < pq[sm].d) sm = l;
          if (r < pq.length && pq[r].d < pq[sm].d) sm = r;
          if (sm === i) break;
          const tmp = pq[i];
          pq[i] = pq[sm];
          pq[sm] = tmp;
          i = sm;
        }
      }
      return top;
    };

    for (const b of base) {
      dist.set(b, 0);
      pushPQ(b, 0);
    }
    let found = false;
    while (pq.length > 0) {
      const cur = popPQ();
      if (cur.d !== dist.get(cur.id)) continue;
      if (cur.id === targetId) {
        found = true;
        break;
      }
      for (const v of adj.get(cur.id) || []) {
        if (base.has(v) || otherExclusive.has(v) || !allowNode(v)) continue;
        const nv = tree && tree.nodes && tree.nodes[v];
        if (nv && isGlobalOnlyKind(nv.kind) && !mainSet.has(v)) continue;
        if (isCondOk && !isCondOk(v, activeCondSet)) continue;
        const nd = cur.d + 1000000 + geoFn(cur.id, v);
        if (!dist.has(v) || nd < dist.get(v)) {
          dist.set(v, nd);
          prev.set(v, cur.id);
          pushPQ(v, nd);
        }
      }
    }
    if (!found) return null;
    const path = [];
    let cur = targetId;
    while (cur && !base.has(cur)) {
      path.push(cur);
      cur = prev.get(cur);
    }
    path.reverse();
    return path;
  }

  function pruneDisconnectedInSet(setKey, plan, rootSet, adj, isCondOk) {
    const ws = ensureWeaponSetsMap(plan);
    const allocArr = plan.allocated instanceof Set ? Array.from(plan.allocated) : plan.allocated || [];
    const remSet =
      plan.remoteOrigins instanceof Set
        ? plan.remoteOrigins
        : new Set(Array.isArray(plan.remoteOrigins) ? plan.remoteOrigins : []);
    const allocConnOnly = new Set(allocArr.filter((x) => !remSet.has(x)));
    const mainConn = new Set(rootSet);
    const mq = Array.from(rootSet);
    for (let h = 0; h < mq.length; h++) {
      const u = mq[h];
      for (const v of adj.get(u) || []) {
        if (allocConnOnly.has(v) && !mainConn.has(v) && (!isCondOk || isCondOk(v, allocConnOnly))) {
          mainConn.add(v);
          mq.push(v);
        }
      }
    }
    let ownSet = new Set((ws[setKey] || []).filter((id) => !allocArr.includes(id) && !rootSet.has(id)));
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      const condUnion = new Set([...mainConn, ...ownSet]);
      if (isCondOk) {
        for (const id of Array.from(ownSet)) {
          if (!isCondOk(id, condUnion)) {
            ownSet.delete(id);
            changed = true;
          }
        }
      }
      const vis = new Set(mainConn);
      const q = Array.from(mainConn);
      for (let h = 0; h < q.length; h++) {
        const u = q[h];
        for (const v of adj.get(u) || []) {
          if (ownSet.has(v) && !vis.has(v)) {
            vis.add(v);
            q.push(v);
          }
        }
      }
      for (const id of Array.from(ownSet)) {
        if (!vis.has(id)) {
          ownSet.delete(id);
          changed = true;
        }
      }
      if (!changed) break;
    }
    ws[setKey] = (ws[setKey] || []).filter((id) => ownSet.has(id));
  }

  function hasWeaponSetTargets(req) {
    const wsp = req && req.weaponSetPreferred;
    const ws = req && req.weaponSets;
    for (const k of ["1", "2", "3"]) {
      if (wsp && Array.isArray(wsp[k]) && wsp[k].some(Boolean)) return true;
      if (req && req.keepAllocated && ws && Array.isArray(ws[k]) && ws[k].some(Boolean)) return true;
    }
    return false;
  }

  function permutations(keys) {
    if (keys.length <= 1) return [keys.slice()];
    if (keys.length === 2) return [[keys[0], keys[1]], [keys[1], keys[0]]];
    const [a, b, c] = keys;
    return [
      [a, b, c], [a, c, b],
      [b, a, c], [b, c, a],
      [c, a, b], [c, b, a],
    ];
  }

  function popcount4(m) {
    let c = 0;
    let x = m;
    while (x) {
      c += x & 1;
      x >>= 1;
    }
    return c;
  }

  function scoreBetter(a, b) {
    if (a.overflow !== b.overflow) return a.overflow < b.overflow;
    if (a.effectivePts !== b.effectivePts) return a.effectivePts < b.effectivePts;
    if (a.totalAlloc !== b.totalAlloc) return a.totalAlloc < b.totalAlloc;
    if (a.sumSetPts !== b.sumSetPts) return a.sumSetPts > b.sumSetPts;
    if ((a.nonAttrSpill || 0) !== (b.nonAttrSpill || 0)) return (a.nonAttrSpill || 0) < (b.nonAttrSpill || 0);
    return a.geoTie < b.geoTie;
  }

  // Joint Multi-Weapon-Set Steiner Route Optimizer in Browser (100% offline parity with Go weapon_sets.go!)
  function solveWeaponSetsInBrowser(req, solverCtx) {
    const t0 = performance.now();
    if (req.mode === "max_jewels") {
      const baseReq = Object.assign({}, req, { mode: "min_points", keepAllocated: false });
      const baseOut = solveWeaponSetsCoreJS(baseReq, solverCtx);
      const baseRes = baseOut.res;
      baseRes.exact = false; // The socket search is heuristic, even if all targets moved to main.
      const lockedExcl = baseOut.lockedExclusive;
      const pointCap = Number(req.pointCap) || solverCtx.tree.maxPoints || 123;
      const mainCap = pointCap - (baseRes.maxWeaponSetPoints || 0);
      if (mainCap < baseRes.totalPoints) throw new Error(`含武器组需要 ${baseRes.effectivePoints} 点，超出预算 ${pointCap} 点`);
      if (mainCap === 0) return {...baseRes,mode:'max_jewels',exact:false};

      const wsUnion = new Set();
      for (const k of ["1", "2", "3"]) {
        for (const id of (baseRes.weaponSets && baseRes.weaponSets[k]) || []) wsUnion.add(id);
      }
      const anchorSet = new Set(req.preferred || []);
      for (const id of baseRes.allocated || []) {
        const nd = solverCtx.tree.nodes[id];
        if (nd && isGlobalOnlyKind(nd.kind)) {
          anchorSet.add(id);
          continue;
        }
        for (const nb of solverCtx.adj.get(id) || []) {
          if (wsUnion.has(nb)) {
            anchorSet.add(id);
            break;
          }
        }
      }
      try {
        const jRes = solverCtx.solveMaxJewels({
          classId: req.classId,
          extraStartNodes: req.extraStartNodes,
          allowOracle: req.allowOracle,
          keepAllocated: false,
          allocated: baseRes.allocated,
          preferred: Array.from(anchorSet).sort(),
          remoteAllocated: req.remoteAllocated,
          remoteEligible: req.remoteEligible,
          requiredSockets: req.requiredSockets,
          mode: "max_jewels",
          maxExtraPerJewel: req.maxExtraPerJewel,
          pointCap: mainCap,
          variation: req.variation,
        });
        if (jRes && !(jRes.allocated || []).some((a) => lockedExcl.has(a))) {
          const rerouteReq = Object.assign({}, req, {
            mode: "min_points",
            keepAllocated: true,
            allocated: jRes.allocated,
            remoteAllocated: jRes.remoteAllocated,
            weaponSets: undefined,
          });
          const rerouted = solveWeaponSetsCoreJS(rerouteReq, solverCtx).res;
          if (rerouted.effectivePoints <= pointCap) {
            const baseJewels = new Set(
              (baseRes.allocated || []).filter((id) => {
                const n = solverCtx.tree.nodes[id];
                return n && n.kind === "jewel" && !n.refOnly;
              })
            );
            const gained = (rerouted.allocated || [])
              .filter((id) => {
                const n = solverCtx.tree.nodes[id];
                return n && n.kind === "jewel" && !n.refOnly && !baseJewels.has(id);
              })
              .sort();
            rerouted.exact = false;
            rerouted.mode = "max_jewels";
            rerouted.baselinePoints = baseRes.totalPoints;
            rerouted.baselineJewels = baseJewels.size;
            rerouted.gainedJewels = gained;
            rerouted.addedPoints = rerouted.effectivePoints - baseRes.effectivePoints;
            rerouted.elapsedMs = Math.max(1, Math.round(performance.now() - t0));
            return rerouted;
          }
        }
      } catch (_) {}
      baseRes.mode = "max_jewels";
      baseRes.elapsedMs = Math.max(1, Math.round(performance.now() - t0));
      return baseRes;
    }

    return solveWeaponSetsCoreJS(req, solverCtx).res;
  }

  function solveWeaponSetsCoreJS(req, solverCtx) {
    // Rerun the whole normalization, including prerequisites and budget checks.
    // Every retry strictly reduces the number of exclusive targets.
    const preferred = new Set((req.preferred || []).map(String));
    for (;;) {
      const out = tryWeaponSets(req, solverCtx);
      if (out.reconnect) {
        const eligible = (req.remoteEligible || []).filter(id => !out.reconnect.has(id));
        if (eligible.length >= (req.remoteEligible || []).length) throw new Error("跳点与武器组路径冲突");
        req = {...req,remoteEligible:eligible};
        continue;
      }
      if (!out.bridges) return out;
      const before = preferred.size;
      for (const id of out.bridges) preferred.add(id);
      if (preferred.size === before) throw new Error("无法将武器组连接至主干。");
      req = { ...req, preferred: Array.from(preferred) };
    }
  }

  function tryWeaponSets(req, solverCtx) {
    const t0 = performance.now();
    const { tree, adj, classById, startNodeSet, edgeGeoTie, solveCore } = solverCtx;
    const cls = classById.get(req.classId);
    if (!cls) throw new Error("Invalid class");
    const sNode = cls.startNode;
    const rootSet = new Set([sNode, ...(req.extraStartNodes || []).filter((es) => startNodeSet.has(es))]);

    const allowNode = (nid) => {
      const n = tree.nodes[nid];
      if (!n || n.refOnly) return false;
      if (!rootSet.has(nid) && startNodeSet.has(nid)) return false;
      if (n.oracle && !req.allowOracle) return false;
      return true;
    };
    const isCondSatisfiedJS = (nid, activeSet) => {
      const n = tree.nodes[nid];
      if (!n || !n.unlock || n.unlock.asc || !Array.isArray(n.unlock.nodes) || n.unlock.nodes.length === 0) return true;
      if (!activeSet) return false;
      for (let i = 0; i < n.unlock.nodes.length; i++) {
        if (!activeSet.has(String(n.unlock.nodes[i]))) return false;
      }
      return true;
    };

    let maxSets = Number(req.maxWeaponSets) || 0;
    if (maxSets <= 0) {
      const has3 =
        (req.weaponSetPreferred && Array.isArray(req.weaponSetPreferred["3"]) && req.weaponSetPreferred["3"].length > 0) ||
        (req.keepAllocated && req.weaponSets && Array.isArray(req.weaponSets["3"]) && req.weaponSets["3"].length > 0);
      maxSets = has3 ? 3 : 2;
    }
    if (maxSets > 3) maxSets = 3;
    let budget = Number(req.weaponSetBudget) || 0;
    if (budget <= 0) budget = maxSets >= 3 ? 30 : 24;
    const allowedSetKeys = maxSets >= 3 ? ["1", "2", "3"] : ["1", "2"];

    // 1. Normalize Main Preferred vs Per-Set Preferred
    const mainPref = new Set();
    for (const p of req.preferred || []) {
      const s = String(p);
      if (rootSet.has(s)) continue;
      if (!allowNode(s)) throw new Error("有偏爱天赋无法连接到起点，原加点保持不变。");
      mainPref.add(s);
    }
    for (const rs of req.requiredSockets || []) {
      const s = String(rs);
      if (!rootSet.has(s) && allowNode(s)) mainPref.add(s);
    }

    const wsClaimCount = new Map();
    const wsRaw = { "1": new Set(), "2": new Set(), "3": new Set() };
    for (const k of allowedSetKeys) {
      for (const rawId of (req.weaponSetPreferred && req.weaponSetPreferred[k]) || []) {
        const s = String(rawId || "");
        if (!s || rootSet.has(s)) continue;
        if (!allowNode(s)) throw new Error("有武器组偏爱天赋无法连接到起点，原加点保持不变。");
        if (!wsRaw[k].has(s)) {
          wsRaw[k].add(s);
          wsClaimCount.set(s, (wsClaimCount.get(s) || 0) + 1);
        }
      }
    }

    const setPref = { "1": new Set(), "2": new Set(), "3": new Set() };
    const lockedExclusive = new Map(); // nid -> setKey
    for (const k of allowedSetKeys) {
      for (const id of wsRaw[k]) {
        const nd = tree.nodes[id];
        if (mainPref.has(id) || (nd && isGlobalOnlyKind(nd.kind)) || (wsClaimCount.get(id) || 0) >= 2) {
          mainPref.add(id);
          continue;
        }
        setPref[k].add(id);
        lockedExclusive.set(id, k);
      }
    }

    const expandMainCond = () => {
      const q = Array.from(mainPref);
      for (let h = 0; h < q.length; h++) {
        const nd = tree.nodes[q[h]];
        if (nd && nd.unlock && !nd.unlock.asc && Array.isArray(nd.unlock.nodes)) {
          for (const rawG of nd.unlock.nodes) {
            const g = String(rawG);
            if (rootSet.has(g) || mainPref.has(g)) continue;
            if (!allowNode(g)) throw new Error("条件隐藏天赋前置无法连通：" + g);
            mainPref.add(g);
            q.push(g);
          }
        }
      }
      for (const id of mainPref) {
        const pk = lockedExclusive.get(id);
        if (pk) {
          setPref[pk].delete(id);
          lockedExclusive.delete(id);
        }
      }
    };
    expandMainCond();

    for (const k of allowedSetKeys) {
      const q = Array.from(setPref[k]);
      for (let h = 0; h < q.length; h++) {
        const nd = tree.nodes[q[h]];
        if (!nd || !nd.unlock || nd.unlock.asc || !Array.isArray(nd.unlock.nodes)) continue;
        for (const rawG of nd.unlock.nodes) {
          const g = String(rawG);
          if (rootSet.has(g) || mainPref.has(g) || setPref[k].has(g)) continue;
          if (!allowNode(g)) throw new Error("武器组条件隐藏天赋前置无法连通：" + g);
          const otherK = lockedExclusive.get(g);
          const gNode = tree.nodes[g];
          if ((otherK && otherK !== k) || (gNode && isGlobalOnlyKind(gNode.kind))) {
            if (otherK) {
              setPref[otherK].delete(g);
              lockedExclusive.delete(g);
            }
            mainPref.add(g);
            expandMainCond();
            continue;
          }
          setPref[k].add(g);
          lockedExclusive.set(g, k);
          q.push(g);
        }
      }
    }

    const keepMain = new Set();
    const keepWS = { "1": new Set(), "2": new Set(), "3": new Set() };
    let initialEffective = 0;
    if (req.keepAllocated) {
      for (const rawA of req.allocated || []) {
        const a = String(rawA);
        if (!rootSet.has(a) && allowNode(a)) {
          // Never let stale global allocations override an explicit Weapon Set preferred mark!
          if (lockedExclusive.has(a)) continue;
          keepMain.add(a);
        }
      }
      for (const rawR of req.remoteAllocated || []) {
        const r = String(rawR);
        if (!rootSet.has(r) && allowNode(r) && !lockedExclusive.has(r)) keepMain.add(r);
      }
      const claimedKeep = new Map();
      let initMaxWS = 0;
      for (const k of allowedSetKeys) {
        for (const rawId of (req.weaponSets && req.weaponSets[k]) || []) {
          const id = String(rawId || "");
          const nd = tree.nodes[id];
          if (!id || rootSet.has(id) || keepMain.has(id) || mainPref.has(id) || (nd && isGlobalOnlyKind(nd.kind))) continue;
          if (!allowNode(id)) continue;
          const exK = lockedExclusive.get(id);
          if (exK && exK !== k) continue;
          const prevK = claimedKeep.get(id);
          if (prevK && prevK !== k) continue;
          claimedKeep.set(id, k);
          keepWS[k].add(id);
        }
        if (keepWS[k].size > initMaxWS) initMaxWS = keepWS[k].size;
      }
      initialEffective = keepMain.size + initMaxWS;
    }

    const setTargets = { "1": new Set(), "2": new Set(), "3": new Set() };
    const activeKeys = [];
    for (const k of allowedSetKeys) {
      for (const id of setPref[k]) setTargets[k].add(id);
      for (const id of keepWS[k]) setTargets[k].add(id);
      if (setTargets[k].size > 0) activeKeys.push(k);
    }

    if (activeKeys.length === 0) {
      const normReq = Object.assign({}, req, { preferred: Array.from(mainPref).sort() });
      const res = solveCore(normReq, null);
      res.weaponSets = { "1": [], "2": [], "3": [] };
      res.effectivePoints = res.totalPoints;
      res.maxWeaponSetPoints = 0;
      return { res, lockedExclusive };
    }

    const unwantedKeystones = new Set();
    const allGlobalOnly = new Set();
    for (const nid in tree.nodes) {
      const n = tree.nodes[nid];
      if (!n) continue;
      if (isGlobalOnlyKind(n.kind)) allGlobalOnly.add(nid);
      if (n.kind === "keystone" && !mainPref.has(nid) && !keepMain.has(nid)) unwantedKeystones.add(nid);
    }

    const connectedMainOf = (allocArr) => {
      const allocSet = new Set(allocArr);
      for (let pass = 0; pass < 4; pass++) {
        let ch = false;
        for (const a of Array.from(allocSet)) {
          if (!isCondSatisfiedJS(a, allocSet)) {
            allocSet.delete(a);
            ch = true;
          }
        }
        if (!ch) break;
      }
      const conn = new Set(rootSet);
      const q = Array.from(rootSet);
      for (let h = 0; h < q.length; h++) {
        const u = q[h];
        for (const v of adj.get(u) || []) {
          if (allocSet.has(v) && !conn.has(v) && allowNode(v)) {
            conn.add(v);
            q.push(v);
          }
        }
      }
      return conn;
    };

    const buildAff =
      global.Poe2BrowserSolver && typeof global.Poe2BrowserSolver.buildAffinityNodeCosts === "function"
        ? (tSet) => global.Poe2BrowserSolver.buildAffinityNodeCosts(tree, tSet)
        : () => null;
    const mainAffCosts = buildAff(mainPref);
    const setAffCosts = {
      "1": buildAff(setTargets["1"]),
      "2": buildAff(setTargets["2"]),
      "3": buildAff(setTargets["3"]),
    };
    const keepMainList = Array.from(keepMain).sort();

    const calcGeoTie = (allocArr, ws) => {
      const active = new Set([...rootSet, ...allocArr]);
      for (const k of ["1", "2", "3"]) {
        for (const id of ws[k] || []) active.add(id);
      }
      let tie = 0;
      for (const u of active) {
        for (const v of adj.get(u) || []) {
          if (u < v && active.has(v)) tie += edgeGeoTie(u, v);
        }
      }
      if (mainAffCosts) {
        for (const a of allocArr) {
          const c = mainAffCosts.get(a);
          if (c !== undefined) tie -= 1000000 - c;
        }
      }
      for (const k of activeKeys) {
        const aff = setAffCosts[k];
        if (!aff) continue;
        for (const id of ws[k] || []) {
          const c = aff.get(id);
          if (c !== undefined) tie -= 1000000 - c;
        }
      }
      return tie;
    };

    const scoreCandidate = (trunk, ws) => {
      let overflow = 0;
      let maxSet = 0;
      let sumSet = 0;
      for (const k of allowedSetKeys) {
        const l = (ws[k] || []).length;
        sumSet += l;
        if (l > maxSet) maxSet = l;
        if (l > budget) overflow += l - budget;
      }
      const mainPts = trunk.allocated.length;
      let nonAttrSpill = 0;
      for (const a of trunk.allocated) {
        if (mainPref.has(a) || keepMain.has(a)) continue;
        const nd = tree.nodes[a];
        if (nd && nd.kind === "small" && !nd.attr) nonAttrSpill++;
      }
      return {
        score: {
          overflow,
          effectivePts: mainPts + maxSet,
          sumSetPts: sumSet,
          totalAlloc: mainPts + sumSet,
          nonAttrSpill,
          geoTie: calcGeoTie(trunk.allocated, ws),
        },
        maxSet,
      };
    };

    const solveTrunk = (extraTerms) => {
      const terms = new Set(mainPref);
      if (extraTerms) {
        for (const e of extraTerms) {
          if (!rootSet.has(e) && !lockedExclusive.has(e) && !unwantedKeystones.has(e)) terms.add(e);
        }
      }
      const forbid = new Set();
      for (const id of lockedExclusive.keys()) {
        if (!terms.has(id) && !keepMain.has(id)) forbid.add(id);
      }
      for (const id of unwantedKeystones) {
        if (!terms.has(id)) forbid.add(id);
      }
      const tReq = {
        classId: req.classId,
        extraStartNodes: req.extraStartNodes,
        allowOracle: req.allowOracle,
        keepAllocated: req.keepAllocated,
        allocated: req.keepAllocated ? keepMainList : [],
        preferred: Array.from(terms).sort(),
        // keepMainList already includes remote allocations after ownership filtering.
        remoteAllocated: [],
        remoteEligible: req.remoteEligible,
        requiredSockets: req.requiredSockets,
      };
      let tr;
      try {
        tr = solveCore(tReq, forbid, mainAffCosts);
      } catch (_) {
        tr = solveCore(tReq, unwantedKeystones, mainAffCosts);
      }
      return { tr, connMain: connectedMainOf(tr.allocated) };
    };

    const solveSingleBranch = (k, connMainList, connMain, extraForbid) => {
      const terms = [];
      for (const t of setTargets[k]) {
        if (!connMain.has(t)) terms.push(t);
      }
      if (terms.length === 0) return [];
      terms.sort();

      const forbid = new Set();
      for (const gid of allGlobalOnly) {
        if (!connMain.has(gid)) forbid.add(gid);
      }
      for (const j of allowedSetKeys) {
        if (j === k) continue;
        for (const id of setTargets[j]) {
          if (!connMain.has(id)) forbid.add(id);
        }
      }
      if (extraForbid) {
        for (const id of extraForbid) {
          if (!connMain.has(id)) forbid.add(id);
        }
      }

      // Local neighborhood bounding around connMain -> terms keeps Dreyfus-Wagner exact DP under ~8ms!
      const plannedBranch = new Set([...connMain, ...setTargets[k]]);
      const dMain = new Map();
      const bq = Array.from(connMain).sort();
      for (const m of bq) dMain.set(m, 0);
      for (let h = 0; h < bq.length; h++) {
        const u = bq[h];
        const du = dMain.get(u);
        for (const v of adj.get(u) || []) {
          if (dMain.has(v) || forbid.has(v) || !allowNode(v) || !isCondSatisfiedJS(v, plannedBranch)) continue;
          dMain.set(v, du + 1);
          bq.push(v);
        }
      }
      let maxTermD = 0;
      for (const t of terms) {
        const dt = dMain.get(t);
        if (dt === undefined) throw new Error("Unreachable weapon set target " + t);
        if (dt > maxTermD) maxTermD = dt;
      }
      const hopBound = Math.max(8, maxTermD + 6);
      const dTerm = new Map();
      const tq = terms.slice();
      for (const t of tq) dTerm.set(t, 0);
      for (let h = 0; h < tq.length; h++) {
        const u = tq[h];
        const du = dTerm.get(u);
        if (du >= hopBound + 2) continue;
        for (const v of adj.get(u) || []) {
          if (dTerm.has(v)) continue;
          if (!connMain.has(v) && (forbid.has(v) || !allowNode(v) || !isCondSatisfiedJS(v, plannedBranch))) continue;
          dTerm.set(v, du + 1);
          if (!connMain.has(v)) tq.push(v);
        }
      }
      for (const nid in tree.nodes) {
        if (connMain.has(nid) || forbid.has(nid)) continue;
        const dm = dMain.get(nid);
        const dt = dTerm.get(nid);
        if (dm === undefined || dt === undefined || dm > hopBound || dt > hopBound + 2) forbid.add(nid);
      }

      const bRes = solveCore(
        {
          classId: req.classId,
          extraStartNodes: req.extraStartNodes,
          allowOracle: req.allowOracle,
          keepAllocated: true,
          allocated: connMainList,
          preferred: terms,
        },
        forbid,
        setAffCosts[k]
      );
      return (bRes.allocated || []).filter((a) => !connMain.has(a) && !rootSet.has(a)).sort();
    };

    const evaluateFixedTrunkCutoff = (tr, connMain, extraTerms, cutoff) => {
      const connMainList = Array.from(connMain).filter((id) => !rootSet.has(id)).sort();

      const indep = { "1": new Set(), "2": new Set(), "3": new Set() };
      const indepLists = { "1": [], "2": [], "3": [] };
      let indepOK = true;
      const collidingSet = new Set();
      const seenNode = new Map();

      for (const k of activeKeys) {
        try {
          const br = solveSingleBranch(k, connMainList, connMain, null);
          indepLists[k] = br;
          for (const id of br) {
            indep[k].add(id);
            const prev = seenNode.get(id);
            if (prev && prev !== k) {
              collidingSet.add(prev);
              collidingSet.add(k);
            } else {
              seenNode.set(id, k);
            }
          }
        } catch (_) {
          indepOK = false;
          break;
        }
      }

      if (indepOK && collidingSet.size === 0) {
        const { score, maxSet } = scoreCandidate(tr, indepLists);
        return {
          trunk: tr,
          connMain,
          ws: indepLists,
          indep,
          extraTerms: new Set(extraTerms || []),
          score,
          maxSetPts: maxSet,
        };
      }

      if (indepOK && cutoff) {
        const { score: lb } = scoreCandidate(tr, indepLists);
        if (
          lb.overflow > cutoff.overflow ||
          (lb.overflow === cutoff.overflow && lb.effectivePts > cutoff.effectivePts) ||
          (lb.overflow === cutoff.overflow && lb.effectivePts === cutoff.effectivePts && lb.totalAlloc > cutoff.totalAlloc)
        ) {
          throw new Error("pruned");
        }
      }

      let permKeys = activeKeys;
      const fixedClaimed = new Set();
      const fixedWS = { "1": [], "2": [], "3": [] };
      if (indepOK && collidingSet.size > 0 && collidingSet.size < activeKeys.length) {
        permKeys = [];
        for (const k of activeKeys) {
          if (collidingSet.has(k)) permKeys.push(k);
          else {
            fixedWS[k] = indepLists[k];
            for (const id of indepLists[k]) fixedClaimed.add(id);
          }
        }
      }

      const perms = permutations(permKeys);
      let bestWS = null;
      let bestScore = null;
      let bestMaxSet = 0;

      for (const perm of perms) {
        const claimed = new Set(fixedClaimed);
        const curWS = { "1": fixedWS["1"], "2": fixedWS["2"], "3": fixedWS["3"] };
        let okPerm = true;
        for (let idx = 0; idx < perm.length; idx++) {
          const k = perm[idx];
          if (idx === 0 && fixedClaimed.size === 0 && indepOK) {
            curWS[k] = indepLists[k];
            for (const id of indepLists[k]) claimed.add(id);
            continue;
          }
          try {
            const br = solveSingleBranch(k, connMainList, connMain, claimed);
            curWS[k] = br;
            for (const id of br) claimed.add(id);
          } catch (_) {
            okPerm = false;
            break;
          }
        }
        if (!okPerm) continue;
        const { score, maxSet } = scoreCandidate(tr, curWS);
        if (!bestWS || scoreBetter(score, bestScore)) {
          bestWS = curWS;
          bestScore = score;
          bestMaxSet = maxSet;
        }
      }
      if (!bestWS) throw new Error("武器组偏爱节点之间路径冲突且无绕行路线。");
      return {
        trunk: tr,
        connMain,
        ws: bestWS,
        indep,
        extraTerms: new Set(extraTerms || []),
        score: bestScore,
        maxSetPts: bestMaxSet,
      };
    };

    const evaluateFixedTrunk = (tr, connMain, extraTerms) => evaluateFixedTrunkCutoff(tr, connMain, extraTerms, null);

    const evaluateTrunk = (extraTerms) => {
      const { tr, connMain } = solveTrunk(extraTerms);
      return evaluateFixedTrunk(tr, connMain, extraTerms);
    };

    const augmentTrunkStem = (baseCand, stemPath, cutoff) => {
      const allocSet = new Set(baseCand.trunk.allocated);
      const connCopy = new Set(baseCand.connMain);
      const extraCopy = new Set(baseCand.extraTerms);
      for (const s of stemPath) {
        if (!rootSet.has(s)) {
          if (!allowNode(s) || !isCondSatisfiedJS(s, connCopy)) {
            throw new Error("invalid conditional stem");
          }
          allocSet.add(s);
          connCopy.add(s);
        }
      }
      if (stemPath.length > 0) extraCopy.add(stemPath[stemPath.length - 1]);
      const newAlloc = Array.from(allocSet).sort();
      const trCopy = Object.assign({}, baseCand.trunk, { allocated: newAlloc, totalPoints: newAlloc.length });
      return evaluateFixedTrunkCutoff(trCopy, connCopy, extraCopy, cutoff || null);
    };

    // 2. Discover Macro Shared Corridor Hubs via Union Guide Tree U FIRST
    // (Handles 1-entrance passive clusters where two weapon sets target distinct notables inside the same cluster!)
    const trunkReachCond = new Set([...mainPref, ...keepMain]);
    const trunkReachDist = new Map();
    {
      const rq = Array.from(rootSet).sort();
      for (const r of rq) trunkReachDist.set(r, 0);
      for (let h = 0; h < rq.length; h++) {
        const u = rq[h];
        const du = trunkReachDist.get(u);
        for (const v of adj.get(u) || []) {
          if (trunkReachDist.has(v)) continue;
          if (lockedExclusive.has(v) || unwantedKeystones.has(v) || !allowNode(v) || !isCondSatisfiedJS(v, trunkReachCond)) continue;
          trunkReachDist.set(v, du + 1);
          rq.push(v);
        }
      }
    }

    let seed0 = null;
    let seed0Err = null;
    let best = null;
    try {
      seed0 = evaluateTrunk(null);
      best = seed0;
    } catch (e0) {
      seed0Err = e0;
    }

    const unionTerms = new Set(mainPref);
    for (const k of activeKeys) {
      for (const t of setTargets[k]) unionTerms.add(t);
    }
    const sharedHubs = [];
    try {
      const uRes = solveCore(
        {
          classId: req.classId,
          extraStartNodes: req.extraStartNodes,
          allowOracle: req.allowOracle,
          keepAllocated: req.keepAllocated,
          allocated: req.allocated,
          preferred: Array.from(unionTerms).sort(),
          remoteAllocated: req.remoteAllocated,
          remoteEligible: req.remoteEligible,
          requiredSockets: req.requiredSockets,
        },
        unwantedKeystones
      );
      if (uRes) {
        const uSet = connectedMainOf(uRes.allocated);
        const uParent = new Map();
        const uChildren = new Map();
        const uOrder = Array.from(rootSet).sort();
        for (const r of uOrder) uParent.set(r, "__ROOT__");
        for (let h = 0; h < uOrder.length; h++) {
          const u = uOrder[h];
          for (const v of adj.get(u) || []) {
            if (uSet.has(v) && !uParent.has(v)) {
              uParent.set(v, u);
              if (!uChildren.has(u)) uChildren.set(u, []);
              uChildren.get(u).push(v);
              uOrder.push(v);
            }
          }
        }
        const mask = new Map();
        for (const u of uOrder) {
          let m = 0;
          if (mainPref.has(u) || keepMain.has(u)) m |= 1 << 0;
          if (setTargets["1"].has(u)) m |= 1 << 1;
          if (setTargets["2"].has(u)) m |= 1 << 2;
          if (setTargets["3"].has(u)) m |= 1 << 3;
          mask.set(u, m);
        }
        for (let i = uOrder.length - 1; i >= 0; i--) {
          const u = uOrder[i];
          const p = uParent.get(u);
          if (p && p !== "__ROOT__") mask.set(p, (mask.get(p) || 0) | (mask.get(u) || 0));
        }
        for (const u of uOrder) {
          if (rootSet.has(u) || lockedExclusive.has(u) || unwantedKeystones.has(u)) continue;
          if (!trunkReachDist.has(u)) continue;
          const mu = mask.get(u) || 0;
          if (popcount4(mu) < 2 || (mu & ~1) === 0) continue;
          let sameChildCnt = 0;
          let wsChildCnt = 0;
          for (const ch of uChildren.get(u) || []) {
            const mc = mask.get(ch) || 0;
            if ((mc & ~1) !== 0) wsChildCnt++;
            if (mc === mu && !lockedExclusive.has(ch)) sameChildCnt++;
          }
          if (sameChildCnt === 0 || wsChildCnt >= 2) {
            sharedHubs.push({ id: u, mask: mu, dist: trunkReachDist.get(u) });
          }
        }
        sharedHubs.sort(
          (a, b) =>
            popcount4(b.mask) - popcount4(a.mask) ||
            b.dist - a.dist ||
            a.id.localeCompare(b.id)
        );
      }
    } catch (_) {}

    let seed1 = null;
    if (sharedHubs.length > 0) {
      const allHubSet = new Set(sharedHubs.map((h) => h.id));
      try {
        const s1 = evaluateTrunk(allHubSet);
        seed1 = s1;
        if (!best || scoreBetter(s1.score, best.score)) best = s1;
      } catch (_) {}

      if (seed0) {
        let bMask = 0;
        ["1", "2", "3"].forEach((k, idx) => {
          if ((seed0.ws[k] || []).length > budget) bMask |= 1 << (idx + 1);
        });
        if (!bMask) {
          let maxL = -1;
          ["1", "2", "3"].forEach((k, idx) => {
            const l = (seed0.ws[k] || []).length;
            if (l > maxL) {
              maxL = l;
              bMask = 1 << (idx + 1);
            }
          });
        }
        if (bMask) {
          const bHubSet = new Set(sharedHubs.filter((h) => (h.mask & bMask) !== 0).map((h) => h.id));
          if (bHubSet.size > 0 && bHubSet.size < allHubSet.size) {
            try {
              const s2 = evaluateTrunk(bHubSet);
              if (!best || scoreBetter(s2.score, best.score)) best = s2;
            } catch (_) {}
          }
        }
      }

      if (seed1 && seed1.extraTerms.size > 0) {
        const peelTrunkToKeep = (alloc, rem, keepHubs) => {
          const remSet = new Set(rem || []);
          const curSet = new Set(alloc);
          let removed = true;
          while (removed) {
            removed = false;
            for (const u of Array.from(curSet).sort()) {
              const nd = tree.nodes[u];
              if (remSet.has(u) || rootSet.has(u) || mainPref.has(u) || keepMain.has(u) || keepHubs.has(u) || (nd && isGlobalOnlyKind(nd.kind))) {
                continue;
              }
              let deg = 0;
              for (const v of adj.get(u) || []) {
                if (rootSet.has(v) || (curSet.has(v) && !remSet.has(v))) deg++;
              }
              if (deg <= 1) {
                curSet.delete(u);
                removed = true;
              }
            }
          }
          const out = Array.from(curSet).sort();
          return { out, conn: connectedMainOf(out) };
        };

        const curHubs = new Set(seed1.extraTerms);
        let curCand = seed1;
        let droppedAny = false;
        for (let i = sharedHubs.length - 1; i >= 0; i--) {
          const hid = sharedHubs[i].id;
          if (!curHubs.has(hid)) continue;
          curHubs.delete(hid);
          try {
            const { out, conn } = peelTrunkToKeep(curCand.trunk.allocated, curCand.trunk.remoteAllocated, curHubs);
            const trP = Object.assign({}, curCand.trunk, { allocated: out, totalPoints: out.length });
            const trial = evaluateFixedTrunkCutoff(trP, conn, curHubs, curCand.score);
            if (scoreBetter(trial.score, curCand.score)) {
              curCand = trial;
              droppedAny = true;
              if (!best || scoreBetter(curCand.score, best.score)) best = curCand;
              continue;
            }
          } catch (_) {}
          curHubs.add(hid);
        }
        if (droppedAny) {
          try {
            const tightPruned = evaluateTrunk(curHubs);
            if (!best || scoreBetter(tightPruned.score, best.score)) best = tightPruned;
          } catch (_) {}
        }
      }
    }

    // A union guide may conceal a shared junction behind an exclusive target.
    if (activeKeys.length > 1 && (!best || best.score.overflow || trunkReachDist.size <= 9)) {
      const hubs = new Set([...trunkReachDist.keys()].filter(id =>
        !rootSet.has(id) && !mainPref.has(id) && !keepMain.has(id)));
      if (hubs.size > 8) {
        hubs.clear();
        let base;
        try { base = solveTrunk(null); } catch (_) { /* handled below */ }
        if (base) {
          const seen = new Set();
          for (const k of activeKeys) {
            let list;
            try { list = solveSingleBranch(k,base.tr.allocated,base.connMain,null); }
            catch (_) { continue; }
            for (const id of list) {
              if (trunkReachDist.has(id) && seen.has(id)) hubs.add(id);
              seen.add(id);
            }
          }
        }
      }
      const ids = [...hubs].sort();
      const limit = Object.keys(tree.nodes).length > 100 ? 3 : 8;
      const trials = ids.length > limit ? 1 : (1 << ids.length) - 1;
      for (let mask=1; mask<=trials; mask++) {
        const trial = new Set(ids.filter((id,i) => ids.length > limit || (mask & (1 << i))));
        try {
          const c = evaluateTrunk(trial);
          if (!best || scoreBetter(c.score,best.score)) best = c;
        } catch (_) { /* Not all junctions admit disjoint branches. */ }
      }
    }

    if (!best) {
      // Both original seeds failed. Find bridges while preferring any legal
      // bypass to using another set's exclusive target.
      const fallbackBase = req.keepAllocated ? connectedMainOf(keepMainList) : rootSet;
      const shortestPathForFallback = (setKey, targetId) => {
        if (fallbackBase.has(targetId)) return [];
        const plannedBySet = {};
        for (const sk of allowedSetKeys) {
          plannedBySet[sk] = new Set([...fallbackBase, ...mainPref, ...setTargets[sk]]);
        }
        const plannedForK = plannedBySet[setKey] || new Set([...fallbackBase, ...mainPref]);
        const canStep = (v) => {
          if (!allowNode(v) || unwantedKeystones.has(v)) return false;
          if (isCondSatisfiedJS(v, plannedForK)) return true;
          const exK = lockedExclusive.get(v);
          if (exK && exK !== setKey && plannedBySet[exK] && isCondSatisfiedJS(v, plannedBySet[exK])) {
            return true;
          }
          return false;
        };
        if (!canStep(targetId)) return null;

        const dist = new Map();
        const prev = new Map();
        const pq = [];
        const pushPQ = (id, d) => {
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
        };
        const popPQ = () => {
          const top = pq[0];
          const last = pq.pop();
          if (pq.length > 0) {
            pq[0] = last;
            let i = 0;
            for (;;) {
              const l = i * 2 + 1;
              const r = l + 1;
              let sm = i;
              if (l < pq.length && pq[l].d < pq[sm].d) sm = l;
              if (r < pq.length && pq[r].d < pq[sm].d) sm = r;
              if (sm === i) break;
              const tmp = pq[i];
              pq[i] = pq[sm];
              pq[sm] = tmp;
              i = sm;
            }
          }
          return top;
        };

        for (const b of Array.from(fallbackBase).sort()) {
          dist.set(b, 0);
          pushPQ(b, 0);
        }
        let found = false;
        while (pq.length > 0) {
          const cur = popPQ();
          if (cur.d !== dist.get(cur.id)) continue;
          if (cur.id === targetId) {
            found = true;
            break;
          }
          for (const v of adj.get(cur.id) || []) {
            if (fallbackBase.has(v) || !canStep(v)) continue;
            const tie = typeof edgeGeoTie === "function" ? Math.min(500, Math.max(0, edgeGeoTie(cur.id, v))) : 0;
            let stepCost = 1000 + tie;
            const exK = lockedExclusive.get(v);
            if (exK && exK !== setKey) {
              stepCost += 1e9;
            } else if (allGlobalOnly.has(v) && !mainPref.has(v)) {
              stepCost += 1e12;
            }
            const nd = cur.d + stepCost;
            if (!dist.has(v) || nd < dist.get(v)) {
              dist.set(v, nd);
              prev.set(v, cur.id);
              pushPQ(v, nd);
            }
          }
        }
        if (!found) return null;
        const path = [];
        let cur = targetId;
        while (cur && !fallbackBase.has(cur)) {
          path.push(cur);
          cur = prev.get(cur);
        }
        path.reverse();
        return path;
      };

      const bridges = new Set();
      for (const key of activeKeys) {
        for (const target of setTargets[key]) {
          const path = shortestPathForFallback(key, target);
          if (!path) continue;
          for (const id of path) {
            const owner = lockedExclusive.get(id);
            if (owner && owner !== key) bridges.add(id);
          }
        }
      }
      if (bridges.size) return { bridges };
      throw seed0Err || new Error("武器组偏爱节点之间路径冲突且无绕行路线。");
    }

    const bfsStemsFromMain = (connMain, maxHop) => {
      const dMain = new Map();
      const pMain = new Map();
      const bq = Array.from(connMain).sort();
      for (const m of bq) dMain.set(m, 0);
      for (let h = 0; h < bq.length; h++) {
        const u = bq[h];
        const du = dMain.get(u);
        if (maxHop > 0 && du >= maxHop) continue;
        for (const v of adj.get(u) || []) {
          if (dMain.has(v)) continue;
          if (lockedExclusive.has(v) || unwantedKeystones.has(v) || !allowNode(v) || !isCondSatisfiedJS(v, connMain)) continue;
          dMain.set(v, du + 1);
          pMain.set(v, u);
          bq.push(v);
        }
      }
      return { dMain, pMain };
    };

    const extractStem = (target, connMain, pMain) => {
      const stem = [];
      for (let cur = target; cur && !connMain.has(cur); cur = pMain.get(cur)) stem.push(cur);
      stem.reverse();
      return stem;
    };

    // 3. Bottom-Up Overflow Relief (ALWAYS run on seed0 when seed0 overflows!)
    const relieveOverflow = (startCand) => {
      let cur = startCand;
      const maxSteps = cur.score.overflow + 18;
      for (let step = 0; step < maxSteps && cur.score.overflow > 0; step++) {
        let overK = "";
        let maxExcess = 0;
        for (const k of activeKeys) {
          const ex = (cur.ws[k] || []).length - budget;
          if (ex > maxExcess) {
            maxExcess = ex;
            overK = k;
          }
        }
        if (!overK) break;

        const { dMain, pMain } = bfsStemsFromMain(cur.connMain, 12);
        const otherSetNodes = new Set();
        for (const j of activeKeys) {
          if (j !== overK) {
            for (const id of cur.ws[j] || []) otherSetNodes.add(id);
          }
        }

        const cands = [];
        for (const v of cur.ws[overK] || []) {
          if (lockedExclusive.has(v)) continue;
          const d = dMain.get(v);
          if (!d || d <= 0) continue;
          let near = 0;
          for (const nb of adj.get(v) || []) {
            if (otherSetNodes.has(nb)) near += 2;
            for (const nb2 of adj.get(nb) || []) {
              if (otherSetNodes.has(nb2)) near++;
            }
          }
          const nv = tree.nodes[v];
          cands.push({ id: v, dist: d, nearOther: near, isAttr: !!(nv && nv.attr) });
        }
        if (cands.length === 0) break;
        cands.sort((a, b) => {
          if (a.dist !== b.dist) return a.dist - b.dist;
          const ha = a.nearOther > 0 ? 1 : 0;
          const hb = b.nearOther > 0 ? 1 : 0;
          if (ha !== hb) return hb - ha;
          if (a.isAttr !== b.isAttr) return a.isAttr ? -1 : 1;
          if (a.nearOther !== b.nearOther) return b.nearOther - a.nearOther;
          return a.id.localeCompare(b.id);
        });
        let bestStep = null;
        for (const c of cands.slice(0, 8)) {
          try {
            const stem = extractStem(c.id, cur.connMain, pMain);
            const nxt = augmentTrunkStem(cur, stem, bestStep ? bestStep.score : null);
            if (nxt.score.overflow < cur.score.overflow || scoreBetter(nxt.score, cur.score)) {
              if (!bestStep || scoreBetter(nxt.score, bestStep.score)) bestStep = nxt;
            }
          } catch (_) {}
        }
        if (!bestStep) break;
        cur = bestStep;
      }
      return cur;
    };

    // Relieve BOTH seed0 and seed1 (and current best if distinct) independently so a relieved seed0
    // detour never preempts relieving a better-corridor seed1!
    if (seed0 && seed0.score.overflow > 0) {
      const rel0 = relieveOverflow(seed0);
      if (scoreBetter(rel0.score, best.score)) best = rel0;
    }
    if (seed1 && seed1.score.overflow > 0) {
      const rel1 = relieveOverflow(seed1);
      if (scoreBetter(rel1.score, best.score)) best = rel1;
    }
    if (best.score.overflow > 0) {
      const relB = relieveOverflow(best);
      if (scoreBetter(relB.score, best.score)) best = relB;
    }

    // 4. Fast Collision / Hub Promotion Polish
    {
      let cur = best;
      for (let round = 0; round < 8; round++) {
        const { dMain, pMain } = bfsStemsFromMain(cur.connMain, 16);
        const candMap = new Map();
        for (const h of sharedHubs) {
          if (!cur.connMain.has(h.id) && (dMain.get(h.id) || 0) > 0) {
            candMap.set(h.id, (candMap.get(h.id) || 0) + popcount4(h.mask) * 10);
          }
        }
        for (let i = 0; i < activeKeys.length; i++) {
          for (let j = i + 1; j < activeKeys.length; j++) {
            const ka = activeKeys[i], kb = activeKeys[j];
            for (const v of cur.indep[ka]) {
              if (cur.indep[kb].has(v) && !cur.connMain.has(v) && (dMain.get(v) || 0) > 0) {
                candMap.set(v, (candMap.get(v) || 0) + 25);
              }
            }
          }
        }
        if (candMap.size === 0) break;
        const plist = Array.from(candMap.entries())
          .map(([id, prio]) => ({ id, prio, dist: dMain.get(id) || 0 }))
          .sort((a, b) => b.prio - a.prio || a.dist - b.dist || a.id.localeCompare(b.id))
          .slice(0, 8);
        let improved = false;
        for (const item of plist) {
          try {
            const stem = extractStem(item.id, cur.connMain, pMain);
            const nxt = augmentTrunkStem(cur, stem, cur.score);
            if (scoreBetter(nxt.score, cur.score)) {
              cur = nxt;
              improved = true;
              break;
            }
          } catch (_) {}
        }
        if (!improved) break;
      }
      if (scoreBetter(cur.score, best.score)) best = cur;
    }

    if (!req.keepAllocated && best.extraTerms && best.extraTerms.size > 0) {
      try {
        const tight = evaluateTrunk(best.extraTerms);
        if (scoreBetter(tight.score, best.score)) best = tight;
      } catch (_) {}
    }

    // 5. Trunk Leaf Stem Demotion (Slack Absorption when !keepAllocated)
    if (!req.keepAllocated && best.score.overflow === 0) {
      const mainAllocSet = new Set(best.trunk.allocated);
      const remSet = new Set(best.trunk.remoteAllocated || []);
      const wsSets = {
        "1": new Set(best.ws["1"] || []),
        "2": new Set(best.ws["2"] || []),
        "3": new Set(best.ws["3"] || []),
      };

      const mainDegree = (u) => {
        let deg = 0;
        for (const v of adj.get(u) || []) {
          if (rootSet.has(v) || (mainAllocSet.has(v) && !remSet.has(v))) deg++;
        }
        return deg;
      };
      const touchingWeaponSets = (u) => {
        const touched = [];
        for (const k of activeKeys) {
          for (const v of adj.get(u) || []) {
            if (wsSets[k].has(v)) {
              touched.push(k);
              break;
            }
          }
        }
        return touched;
      };

      const isCondGateInMain = (u) => {
        for (const k of activeKeys) {
          for (const id of wsSets[k]) {
            const unlock = tree.nodes[id]?.unlock;
            if (!unlock?.asc && unlock?.nodes?.some(g => String(g) === u)) return true;
          }
        }
        for (const a of mainAllocSet) {
          if (a === u) continue;
          const nd = tree.nodes[a];
          if (nd && nd.unlock && !nd.unlock.asc && Array.isArray(nd.unlock.nodes)) {
            for (const g of nd.unlock.nodes) {
              if (String(g) === u) return true;
            }
          }
        }
        return false;
      };

      let changedDemote = false;
      for (let guard = 0; guard < 128; guard++) {
        let maxW = 0;
        for (const k of activeKeys) {
          if (wsSets[k].size > maxW) maxW = wsSets[k].size;
        }
        let stepped = false;
        const mainList = Array.from(mainAllocSet).sort((a, b) => {
          const na = tree.nodes[a];
          const nb = tree.nodes[b];
          const aa = !!(na && na.attr);
          const ab = !!(nb && nb.attr);
          if (aa !== ab) return aa ? 1 : -1;
          return a.localeCompare(b);
        });
        for (const u of mainList) {
          const nd = tree.nodes[u];
          if (remSet.has(u) || rootSet.has(u) || mainPref.has(u) || (nd && isGlobalOnlyKind(nd.kind)) || isCondGateInMain(u)) continue;
          if (mainDegree(u) !== 1) continue;
          const touched = touchingWeaponSets(u);
          if (touched.length === 0) {
            mainAllocSet.delete(u);
            stepped = true;
            changedDemote = true;
            break;
          }
          if (touched.length === 1) {
            const k = touched[0];
            if (wsSets[k].size < maxW && wsSets[k].size + 1 <= budget) {
              mainAllocSet.delete(u);
              wsSets[k].add(u);
              stepped = true;
              changedDemote = true;
              break;
            }
          } else if (touched.length >= 2 && touched.every((tk) => wsSets[tk].size < maxW)) {
            const trialAllocSet = new Set(mainAllocSet);
            trialAllocSet.delete(u);
            const trialAlloc = Array.from(trialAllocSet).sort();
            const trTrial = Object.assign({}, best.trunk, { allocated: trialAlloc, totalPoints: trialAlloc.length });
            try {
              const trialCand = evaluateFixedTrunk(trTrial, connectedMainOf(trialAlloc), best.extraTerms);
              if (trialCand.score.overflow === 0 && trialCand.score.effectivePts < mainAllocSet.size + maxW) {
                mainAllocSet.clear();
                for (const a of trialAlloc) mainAllocSet.add(a);
                for (const k of allowedSetKeys) wsSets[k] = new Set(trialCand.ws[k] || []);
                stepped = true;
                changedDemote = true;
                break;
              }
            } catch (_) {}
          }
        }
        if (stepped) continue;

        if (maxW + 1 <= budget) {
          const tied = activeKeys.filter((k) => wsSets[k].size === maxW);
          if (tied.length >= 2) {
            const tipForSet = new Map();
            const usedTip = new Set();
            for (const u of mainList) {
              const nd = tree.nodes[u];
              if (remSet.has(u) || rootSet.has(u) || mainPref.has(u) || (nd && isGlobalOnlyKind(nd.kind)) || isCondGateInMain(u) || usedTip.has(u)) continue;
              if (mainDegree(u) !== 1) continue;
              const touched = touchingWeaponSets(u);
              if (touched.length === 1) {
                const k = touched[0];
                if (wsSets[k].size === maxW && !tipForSet.has(k)) {
                  tipForSet.set(k, u);
                  usedTip.add(u);
                }
              }
            }
            if (tipForSet.size === tied.length) {
              for (const k of tied) {
                const u = tipForSet.get(k);
                mainAllocSet.delete(u);
                wsSets[k].add(u);
              }
              changedDemote = true;
              continue;
            }
          }
        }

        // Zero-cost exclusive side-branch reclamation (non-attribute cluster nodes reclaimed first)
        for (const u of mainList) {
          const nd = tree.nodes[u];
          if (remSet.has(u) || rootSet.has(u) || mainPref.has(u) || (nd && isGlobalOnlyKind(nd.kind)) || isCondGateInMain(u)) continue;
          if (mainDegree(u) !== 1) continue;
          const touched = touchingWeaponSets(u);
          if (touched.length === 1) {
            const k = touched[0];
            if (wsSets[k].size + 1 <= budget) {
              mainAllocSet.delete(u);
              wsSets[k].add(u);
              stepped = true;
              changedDemote = true;
              break;
            }
          }
        }
        if (stepped) continue;

        // Cluster-for-Attribute Spill Swap when W_k is at budget cap
        for (const u of mainList) {
          const nu = tree.nodes[u];
          if (!nu || nu.kind !== "small" || nu.attr || remSet.has(u) || rootSet.has(u) || mainPref.has(u) || isGlobalOnlyKind(nu.kind) || isCondGateInMain(u)) continue;
          if (mainDegree(u) !== 1) continue;
          const touched = touchingWeaponSets(u);
          if (touched.length !== 1) continue;
          const k = touched[0];
          if (wsSets[k].size < budget) continue;
          const wsCandList = Array.from(wsSets[k]).sort();
          let swapped = false;
          for (const v of wsCandList) {
            if (lockedExclusive.has(v)) continue;
            const nv = tree.nodes[v];
            if (!nv || nv.kind !== "small" || !nv.attr) continue;
            let adjToMain = false;
            for (const nb of adj.get(v) || []) {
              if (nb !== u && (rootSet.has(nb) || (mainAllocSet.has(nb) && !remSet.has(nb)))) {
                adjToMain = true;
                break;
              }
            }
            if (!adjToMain) continue;
            mainAllocSet.delete(u);
            mainAllocSet.add(v);
            if (isCondSatisfiedJS(v, mainAllocSet)) {
              wsSets[k].delete(v);
              wsSets[k].add(u);
              swapped = true;
              changedDemote = true;
              break;
            }
            mainAllocSet.delete(v);
            mainAllocSet.add(u);
          }
          if (swapped) {
            stepped = true;
            break;
          }
        }
        if (stepped) continue;
        break;
      }

      if (changedDemote) {
        const newAlloc = Array.from(mainAllocSet).sort();
        const newWS = {
          "1": Array.from(wsSets["1"]).sort(),
          "2": Array.from(wsSets["2"]).sort(),
          "3": Array.from(wsSets["3"]).sort(),
        };
        const trCopy = Object.assign({}, best.trunk, { allocated: newAlloc, totalPoints: newAlloc.length });
        const { score, maxSet } = scoreCandidate(trCopy, newWS);
        best = {
          extraTerms: best.extraTerms,
          trunk: trCopy,
          connMain: connectedMainOf(newAlloc),
          ws: newWS,
          score,
          maxSetPts: maxSet,
        };
      }
    }

    if (req.keepAllocated && best.score.overflow === 0 && global.Poe2BrowserSolver && typeof global.Poe2BrowserSolver.pruneDeadEndAttrLeaves === "function") {
      const mainAllocSet = new Set(best.trunk.allocated);
      const postProt = new Set(mainPref);
      for (const r of best.trunk.remoteAllocated || []) postProt.add(r);
      for (const k of activeKeys) {
        for (const id of best.ws[k] || []) postProt.add(id);
      }
      const beforeLen = mainAllocSet.size;
      global.Poe2BrowserSolver.pruneDeadEndAttrLeaves(tree, adj, mainAllocSet, postProt, rootSet);
      if (mainAllocSet.size < beforeLen) {
        const newAlloc = Array.from(mainAllocSet).sort();
        const trCopy = Object.assign({}, best.trunk, { allocated: newAlloc, totalPoints: newAlloc.length });
        const { score, maxSet } = scoreCandidate(trCopy, best.ws);
        best = {
          extraTerms: best.extraTerms,
          trunk: trCopy,
          connMain: connectedMainOf(newAlloc),
          ws: best.ws,
          score,
          maxSetPts: maxSet,
        };
      }
    }

    const verifyIntegrityJS = (cand) => {
      if (!cand || !cand.trunk) return false;
      const remSet = new Set(cand.trunk.remoteAllocated || []);
      const mainSet = new Set(cand.trunk.allocated || []);
      for (const a of mainSet) {
        if (!isCondSatisfiedJS(a, mainSet)) return false;
      }
      if (mainSet.size !== cand.trunk.allocated.length) return false;
      for (const id of mainPref) if (!mainSet.has(id)) return false;
      const seen = new Set(mainSet);
      for (const k of allowedSetKeys) {
        const list = cand.ws[k] || [];
        for (const id of list) {
          if (seen.has(id) || allGlobalOnly.has(id)) return false;
          seen.add(id);
        }
        for (const id of setTargets[k]) if (!mainSet.has(id) && !list.includes(id)) return false;
      }
      const conn = connectedMainOf(cand.trunk.allocated || []);
      for (const a of mainSet) {
        if (!remSet.has(a) && !conn.has(a)) return false;
      }
      for (const k of allowedSetKeys) {
        const list = cand.ws[k] || [];
        if (list.length === 0) continue;
        const unionSet = new Set([...conn, ...list]);
        const wsSet = new Set(list);
        for (const id of list) {
          if (!isCondSatisfiedJS(id, unionSet)) return false;
        }
        const vis = new Set(conn);
        const q = Array.from(conn);
        for (let h = 0; h < q.length; h++) {
          const u = q[h];
          for (const v of adj.get(u) || []) {
            if (wsSet.has(v) && !vis.has(v)) {
              vis.add(v);
              q.push(v);
            }
          }
        }
        for (const id of list) {
          if (!vis.has(id)) return false;
        }
      }
      return true;
    };
    if (!verifyIntegrityJS(best)) {
      try {
        const rep = evaluateTrunk(best.extraTerms);
        if (verifyIntegrityJS(rep)) best = rep;
        else if (seed0 && verifyIntegrityJS(seed0)) best = seed0;
      } catch (_) {
        if (seed0 && verifyIntegrityJS(seed0)) best = seed0;
      }
    }

    if (!verifyIntegrityJS(best)) {
      // A branch may not use a remote point for connectivity.
      const reconnect = new Set();
      for (const candidate of [best,seed0]) {
        if (!candidate) continue;
        const near = new Set(allowedSetKeys.flatMap(k => candidate.ws[k] || []));
        for (const id of [...near]) for (const v of adj.get(id) || []) near.add(v);
        for (const id of candidate.trunk.remoteAllocated || []) if (near.has(id)) reconnect.add(id);
      }
      if (reconnect.size) return {reconnect};
      throw new Error("武器组路线未通过连通性或目标校验，原加点保持不变。");
    }
    if (best.score.overflow > 0) {
      for (const k of allowedSetKeys) {
        if ((best.ws[k] || []).length > budget) {
          throw new Error(`武器組 ${SET_META[k].short} 至少需要 ${best.ws[k].length} 點專屬天賦，超出當前武器套裝上限 ${budget} 點（請減少該組專屬偏愛或點亮提升上限的升華）。`);
        }
      }
    }

    let added = best.score.effectivePts - initialEffective;
    if (req.keepAllocated && added < 0) added = 0;

    let jCnt = 0;
    for (const id of best.trunk.allocated) {
      const nd = tree.nodes[id];
      if (nd && nd.kind === "jewel" && !nd.refOnly) jCnt++;
    }

    const res = {
      allocated: best.trunk.allocated,
      weaponSets: {
        "1": best.ws["1"] || [],
        "2": best.ws["2"] || [],
        "3": best.ws["3"] || [],
      },
      remoteAllocated: best.trunk.remoteAllocated || [],
      addedPoints: added,
      totalPoints: best.trunk.allocated.length,
      effectivePoints: best.score.effectivePts,
      maxWeaponSetPoints: best.maxSetPts,
      totalJewels: jCnt,
      baselinePoints: best.trunk.allocated.length,
      baselineJewels: jCnt,
      mode: "min_points",
      exact: false, // Main-tree optimality alone cannot certify the joint route.
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
    };
    return { res, lockedExclusive };
  }

  global.Poe2WeaponSets = {
    MANIFOLD_MASTER_ID,
    WEAPON_MASTER_ID,
    SET_META,
    isGlobalOnlyKind,
    getCapabilities,
    ensureWeaponSetsMap,
    ensureWeaponSetPreferredMap,
    getNodePreferredGroup,
    getPreferredCounts,
    setNodePreferredGroup,
    getSummary,
    getNodeWeaponSet,
    shortestPathInSet,
    pruneDisconnectedInSet,
    hasWeaponSetTargets,
    solveWeaponSetsInBrowser,
  };
})(window);
