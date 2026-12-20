/* PoE2 Passive Solver — Nearby High-Value Notables Recommender (v16)
 * Runs fast multi-source BFS from current allocated tree (or Main + Active Weapon Set I/II/III!)
 * up to 5 hops to surface the cheapest reachable Notables & Keystones with instant keyword filtering and path preview.
 */
(function (global) {
  "use strict";

  function computeNearbyNotables(ctx, maxHops = 4, keyword = "") {
    const { tree, adj, rootSet, allocatedSet, forbidSet, excludeKeystones, allowNode, isCondOk, resolveView } = ctx;
    const base = new Set([...rootSet, ...allocatedSet]);
    const dist = new Map();
    const prev = new Map();
    const q = [];
    for (const b of base) {
      dist.set(b, 0);
      q.push(b);
    }

    const hits = [];
    const kw = String(keyword || "").trim().toLowerCase();

    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const du = dist.get(u);
      if (du >= maxHops) continue;
      const nbs = adj.get(u);
      if (!nbs) continue;
      for (let i = 0; i < nbs.length; i++) {
        const v = nbs[i];
        if (dist.has(v) || (forbidSet && forbidSet.has(v)) || !allowNode(v) || !isCondOk(v)) continue;
        const nd = tree.nodes[v];
        if (!nd || nd.refOnly) continue;
        if (excludeKeystones && (nd.kind === "keystone" || nd.kind === "jewel")) continue;
        dist.set(v, du + 1);
        prev.set(v, u);
        q.push(v);

        if (nd.kind === "notable" || (!excludeKeystones && nd.kind === "keystone")) {
          const view = resolveView(v);
          const name = view.name || "";
          const stats = view.stats || [];
          if (kw) {
            const hay = (name + " " + stats.join(" ")).toLowerCase();
            if (!hay.includes(kw)) continue;
          }
          const path = [];
          let cur = v;
          while (cur && !base.has(cur)) {
            path.push(cur);
            cur = prev.get(cur);
          }
          path.reverse();
          hits.push({
            id: v,
            kind: nd.kind,
            hops: du + 1,
            path,
            name,
            stats,
          });
        }
      }
    }

    hits.sort((a, b) => {
      if (a.hops !== b.hops) return a.hops - b.hops;
      if (a.kind !== b.kind) return a.kind === "keystone" ? -1 : 1;
      return a.name.localeCompare(b.name, "zh-Hant");
    });
    return hits;
  }

  global.Poe2NearbyNotables = {
    computeNearbyNotables,
  };
})(window);
