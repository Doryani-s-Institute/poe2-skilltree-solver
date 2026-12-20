/* PoE2 Passive Solver — Weapon Set I / II / III Planner Module (v15)
 * Official PoE2 1.0 rules verified against tree_1_0.json:
 *  - Default all classes: 2 Weapon Sets (I / II), budget 24 passive points
 *  - Duelist · 萬兵之主 (Master at Arms, Duelist1) · 多重大師 (#50042, Manifold Master):
 *      unlocks Weapon Set III (3 sets total) + 6 pts -> 30 weapon set points!
 *  - Mercenary · 女巫獵人 (Witchhunter, Mercenary2) · 武器大師 (#8272, Weapon Master):
 *      +100 weapon set points -> 124 weapon set points (2 sets I / II).
 */
(function (global) {
  "use strict";

  const MANIFOLD_MASTER_ID = "50042"; // Duelist1 萬兵之主 · 多重大師 (3rd weapon set + 6 pts)
  const WEAPON_MASTER_ID = "8272";    // Mercenary2 女巫獵人 · 武器大師 (+100 weapon set pts)
  const BASE_BUDGET = 24;

  const SET_META = {
    "1": { key: "1", label: "組 I", short: "I", color: "#f87171", glow: "rgba(248, 113, 113, 0.55)" },
    "2": { key: "2", label: "組 II", short: "II", color: "#34d399", glow: "rgba(52, 211, 153, 0.55)" },
    "3": { key: "3", label: "組 III", short: "III", color: "#60a5fa", glow: "rgba(96, 165, 250, 0.55)" },
  };

  function getCapabilities(plan) {
    const ascSet = new Set((plan && plan.ascAllocated) || []);
    const hasManifoldMaster = plan && plan.ascId === "Duelist1" && ascSet.has(MANIFOLD_MASTER_ID);
    const hasWeaponMaster = plan && plan.ascId === "Mercenary2" && ascSet.has(WEAPON_MASTER_ID);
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

  function getSummary(plan) {
    const caps = getCapabilities(plan);
    const ws = ensureWeaponSetsMap(plan);
    const s1 = ws["1"].length;
    const s2 = ws["2"].length;
    const s3 = caps.maxSets >= 3 ? ws["3"].length : 0;
    const mainPts = (plan.allocated || []).length;
    const maxSetPts = Math.max(s1, s2, s3);
    return {
      mainPts,
      s1,
      s2,
      s3,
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
    const { plan, rootSet, adj, allowNode, isCondOk } = ctx;
    const ws = ensureWeaponSetsMap(plan);
    const mainSet = new Set([...rootSet, ...(plan.allocated || [])]);
    const ownSet = new Set(ws[setKey] || []);
    const otherExclusive = new Set();
    for (const k of ["1", "2", "3"]) {
      if (k !== setKey) {
        for (const id of ws[k] || []) otherExclusive.add(id);
      }
    }
    if (mainSet.has(targetId) || ownSet.has(targetId)) return [];
    if (otherExclusive.has(targetId)) return null;

    const base = new Set([...mainSet, ...ownSet]);
    const dist = new Map();
    const prev = new Map();
    const q = [];
    for (const b of base) {
      dist.set(b, 0);
      q.push(b);
    }
    let found = false;
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (u === targetId) {
        found = true;
        break;
      }
      const du = dist.get(u);
      for (const v of adj.get(u) || []) {
        if (dist.has(v) || otherExclusive.has(v) || !allowNode(v) || !isCondOk(v)) continue;
        dist.set(v, du + 1);
        prev.set(v, u);
        q.push(v);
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

  function pruneDisconnectedInSet(setKey, plan, rootSet, adj) {
    const ws = ensureWeaponSetsMap(plan);
    const mainSet = new Set([...rootSet, ...(plan.allocated || [])]);
    const ownSet = new Set(ws[setKey] || []);
    const vis = new Set(mainSet);
    const q = Array.from(mainSet);
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      for (const v of adj.get(u) || []) {
        if (ownSet.has(v) && !vis.has(v)) {
          vis.add(v);
          q.push(v);
        }
      }
    }
    ws[setKey] = ws[setKey].filter((id) => vis.has(id) && !mainSet.has(id));
  }

  global.Poe2WeaponSets = {
    MANIFOLD_MASTER_ID,
    WEAPON_MASTER_ID,
    SET_META,
    getCapabilities,
    ensureWeaponSetsMap,
    getSummary,
    getNodeWeaponSet,
    shortestPathInSet,
    pruneDisconnectedInSet,
  };
})(window);
