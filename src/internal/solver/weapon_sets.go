package solver

import (
	"context"
	"fmt"
	"math/bits"
	"sort"
	"time"
)

func (g *Graph) isGlobalOnlyNode(nid string) bool {
	n := g.Nodes[nid]
	return n != nil && (n.Kind == "keystone" || n.Kind == "jewel")
}

func (g *Graph) hasWeaponSetTargets(req SolveRequest) bool {
	for _, k := range []string{"1", "2", "3"} {
		for _, id := range req.WeaponSetPreferred[k] {
			if id != "" {
				return true
			}
		}
		if req.KeepAllocated {
			for _, id := range req.WeaponSets[k] {
				if id != "" {
					return true
				}
			}
		}
	}
	return false
}

type wsPlanScore struct {
	overflow     int   // sum_k max(0, |W_k| - budget); 0 means within budget
	effectivePts int   // |M| + max_k |W_k|
	sumSetPts    int   // sum_k |W_k| (higher is preferred on tie -> exclusive branches stay in weapon sets)
	totalAlloc   int   // |M| + sum_k |W_k|
	nonAttrSpill int   // non-preferred non-attribute small nodes placed on M (lower is preferred -> spill +5 Attr travel nodes first)
	geoTie       int64 // deterministic geometric smoothness minus per-group stat affinity bonus
}

func (a wsPlanScore) betterThan(b wsPlanScore) bool {
	if a.overflow != b.overflow {
		return a.overflow < b.overflow
	}
	if a.effectivePts != b.effectivePts {
		return a.effectivePts < b.effectivePts
	}
	if a.totalAlloc != b.totalAlloc {
		return a.totalAlloc < b.totalAlloc
	}
	if a.sumSetPts != b.sumSetPts {
		return a.sumSetPts > b.sumSetPts
	}
	if a.nonAttrSpill != b.nonAttrSpill {
		return a.nonAttrSpill < b.nonAttrSpill
	}
	return a.geoTie < b.geoTie
}

type wsCandidate struct {
	trunk      *SolveResult
	connMain   map[string]bool
	ws         map[string][]string
	indep      map[string]map[string]bool
	extraTerms map[string]bool
	score      wsPlanScore
	maxSetPts  int
}

func weaponSetPermutations(keys []string) [][]string {
	switch len(keys) {
	case 0:
		return [][]string{{}}
	case 1:
		return [][]string{{keys[0]}}
	case 2:
		a, b := keys[0], keys[1]
		return [][]string{{a, b}, {b, a}}
	default:
		a, b, c := keys[0], keys[1], keys[2]
		return [][]string{
			{a, b, c}, {a, c, b},
			{b, a, c}, {b, c, a},
			{c, a, b}, {c, b, a},
		}
	}
}

func sortedMapKeys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func cloneBoolMap(m map[string]bool) map[string]bool {
	cp := make(map[string]bool, len(m))
	for k, v := range m {
		if v {
			cp[k] = true
		}
	}
	return cp
}

// solveWithWeaponSets jointly optimizes Shared Main Trunk M and exclusive Weapon Set branches W_1, W_2, W_3
// minimizing EffectivePoints = |M| + max_k |W_k| subject to:
//   - Strict isolation of per-set preferred notables P_k inside W_k (unless shared by >=2 sets or global-only);
//   - Global-only nodes (Keystones & Jewel Sockets) strictly on Shared Main Trunk M;
//   - Pairwise vertex-disjointness across M, W_1, W_2, W_3;
//   - Per-set budget |W_k| <= WeaponSetBudget (default 24; 30 Manifold Master; 124 Weapon Master).
func (g *Graph) solveWithWeaponSets(
	ctx context.Context,
	req SolveRequest,
	onProgress func(ProgressUpdate),
) (*SolveResult, error) {
	t0 := time.Now()
	baseReq := req
	if req.Mode == "max_jewels" {
		baseReq.Mode = "min_points"
		baseReq.KeepAllocated = false
	}

	baseRes, lockedExcl, err := g.solveWeaponSetsCore(ctx, baseReq, onProgress)
	if err != nil {
		return nil, err
	}

	if req.Mode != "max_jewels" {
		baseRes.ElapsedMs = time.Since(t0).Milliseconds()
		return baseRes, nil
	}

	// A fixed trunk can be exact even though the socket search is heuristic.
	baseRes.Exact = false
	// Jewel-seeking mode ("max_jewels") with Weapon Sets:
	// Reserve MaxWeaponSetPoints out of PointCap for weapon sets, preserve weapon-set trunk attachment points,
	// seek extra Jewel Sockets on the main trunk avoiding lockedExclusive set notables, then re-route weapon sets!
	pointCap := req.PointCap
	if pointCap <= 0 {
		pointCap = g.MaxPoints
		if pointCap <= 0 {
			pointCap = 123
		}
	}
	mainCap := pointCap - baseRes.MaxWeaponSetPoints
	if mainCap < baseRes.TotalPoints {
		return nil, fmt.Errorf("含武器组需要 %d 点，超出预算 %d 点", baseRes.EffectivePoints, pointCap)
	}
	if mainCap == 0 {
		baseRes.Mode = "max_jewels"
		return baseRes, nil
	}

	wsUnion := make(map[string]bool)
	for _, list := range baseRes.WeaponSets {
		for _, id := range list {
			wsUnion[id] = true
		}
	}
	mainSet := make(map[string]bool, len(baseRes.Allocated))
	for _, id := range baseRes.Allocated {
		mainSet[id] = true
	}
	anchorMap := make(map[string]bool, len(req.Preferred)+16)
	for _, p := range req.Preferred {
		anchorMap[p] = true
	}
	for _, id := range baseRes.Allocated {
		if g.isGlobalOnlyNode(id) {
			anchorMap[id] = true
			continue
		}
		for _, nb := range g.Adj[id] {
			if wsUnion[nb] {
				anchorMap[id] = true
				break
			}
		}
	}

	jReq := SolveRequest{
		ClassID:          req.ClassID,
		ExtraStartNodes:  req.ExtraStartNodes,
		AllowOracle:      req.AllowOracle,
		KeepAllocated:    false,
		Allocated:        baseRes.Allocated,
		Preferred:        sortedMapKeys(anchorMap),
		RemoteAllocated:  req.RemoteAllocated,
		RemoteEligible:   req.RemoteEligible,
		RequiredSockets:  req.RequiredSockets,
		Mode:             "max_jewels",
		MaxExtraPerJewel: req.MaxExtraPerJewel,
		PointCap:         mainCap,
		Variation:        req.Variation,
	}
	jRes, errJ := g.solveMaxJewels(ctx, jReq, nil)
	if errJ != nil || jRes == nil {
		baseRes.Mode = "max_jewels"
		baseRes.ElapsedMs = time.Since(t0).Milliseconds()
		return baseRes, nil
	}
	// Strip any lockedExclusive nodes if solveMaxJewels touched one, or verify disjointness
	conflictExcl := false
	for _, a := range jRes.Allocated {
		if lockedExcl[a] != "" {
			conflictExcl = true
			break
		}
	}
	if conflictExcl {
		baseRes.Mode = "max_jewels"
		baseRes.ElapsedMs = time.Since(t0).Milliseconds()
		return baseRes, nil
	}

	// Re-solve weapon sets attached to the new jewel-augmented main trunk!
	rerouteReq := req
	rerouteReq.Mode = "min_points"
	rerouteReq.KeepAllocated = true
	rerouteReq.Allocated = jRes.Allocated
	rerouteReq.RemoteAllocated = jRes.RemoteAllocated
	rerouteReq.WeaponSets = nil
	rerouted, _, errR := g.solveWeaponSetsCore(ctx, rerouteReq, nil)
	if errR != nil || rerouted.EffectivePoints > pointCap {
		baseRes.Mode = "max_jewels"
		baseRes.ElapsedMs = time.Since(t0).Milliseconds()
		return baseRes, nil
	}

	baseJewels := make(map[string]bool)
	for _, a := range baseRes.Allocated {
		if n := g.Nodes[a]; n != nil && n.Kind == "jewel" && !n.RefOnly {
			baseJewels[a] = true
		}
	}
	var gained []string
	for _, a := range rerouted.Allocated {
		if n := g.Nodes[a]; n != nil && n.Kind == "jewel" && !n.RefOnly && !baseJewels[a] {
			gained = append(gained, a)
		}
	}
	sort.Strings(gained)

	rerouted.Exact = false
	rerouted.Mode = "max_jewels"
	rerouted.BaselinePoints = baseRes.TotalPoints
	rerouted.BaselineJewels = len(baseJewels)
	rerouted.TotalJewels = g.countJewelSockets(rerouted.Allocated)
	rerouted.GainedJewels = gained
	rerouted.AddedPoints = rerouted.EffectivePoints - baseRes.EffectivePoints
	rerouted.ElapsedMs = time.Since(t0).Milliseconds()
	return rerouted, nil
}

func (g *Graph) solveWeaponSetsCore(
	ctx context.Context,
	req SolveRequest,
	onProgress func(ProgressUpdate),
) (*SolveResult, map[string]string, error) {
	t0 := time.Now()
	report := func(stage string, pct float64) {
		if onProgress != nil {
			onProgress(ProgressUpdate{
				Stage:      stage,
				Percent:    pct,
				ElapsedSec: int(time.Since(t0).Seconds()),
			})
		}
	}

	startNode, ok := g.ClassStart[req.ClassID]
	if !ok || startNode == "" {
		return nil, nil, ErrInvalidClass
	}
	roots := g.buildRootSet(startNode, req.ExtraStartNodes)

	maxSets := req.MaxWeaponSets
	if maxSets <= 0 {
		if len(req.WeaponSetPreferred["3"]) > 0 || (req.KeepAllocated && len(req.WeaponSets["3"]) > 0) {
			maxSets = 3
		} else {
			maxSets = 2
		}
	}
	if maxSets > 3 {
		maxSets = 3
	}
	budget := req.WeaponSetBudget
	if budget <= 0 {
		if maxSets >= 3 {
			budget = 30
		} else {
			budget = 24
		}
	}

	allowedSetKeys := []string{"1", "2"}
	if maxSets >= 3 {
		allowedSetKeys = []string{"1", "2", "3"}
	}

	report("preparing", 8)

	// 1. Normalize Main Preferred vs Per-Set Preferred
	mainPref := make(map[string]bool, len(req.Preferred)+len(req.RequiredSockets)+8)
	for _, p := range req.Preferred {
		if roots[p] {
			continue
		}
		if !g.IsNodeAllowed(p, startNode, req.AllowOracle) {
			return nil, nil, fmt.Errorf("%w: %s", ErrUnreachableTarget, p)
		}
		mainPref[p] = true
	}
	for _, s := range req.RequiredSockets {
		if !roots[s] && g.IsNodeAllowed(s, startNode, req.AllowOracle) {
			mainPref[s] = true
		}
	}

	wsClaimCount := make(map[string]int)
	wsRaw := map[string]map[string]bool{
		"1": {},
		"2": {},
		"3": {},
	}
	for _, k := range allowedSetKeys {
		for _, id := range req.WeaponSetPreferred[k] {
			if id == "" || roots[id] {
				continue
			}
			if !g.IsNodeAllowed(id, startNode, req.AllowOracle) {
				return nil, nil, fmt.Errorf("%w: %s", ErrUnreachableTarget, id)
			}
			if !wsRaw[k][id] {
				wsRaw[k][id] = true
				wsClaimCount[id]++
			}
		}
	}

	setPref := map[string]map[string]bool{
		"1": {},
		"2": {},
		"3": {},
	}
	lockedExclusive := make(map[string]string) // nid -> setKey ("1"|"2"|"3")
	for _, k := range allowedSetKeys {
		for id := range wsRaw[k] {
			// Global-only nodes (Keystones & Jewel Sockets) or nodes requested by >=2 sets belong on Shared Main Trunk M!
			if mainPref[id] || g.isGlobalOnlyNode(id) || wsClaimCount[id] >= 2 {
				mainPref[id] = true
				continue
			}
			setPref[k][id] = true
			lockedExclusive[id] = k
		}
	}

	// Expand main-tree conditional prerequisites
	if err := g.ExpandConditionalPrereqs(mainPref, startNode, req.AllowOracle); err != nil {
		return nil, nil, err
	}
	for id := range mainPref {
		if prevK := lockedExclusive[id]; prevK != "" {
			delete(setPref[prevK], id)
			delete(lockedExclusive, id)
		}
	}

	// Expand per-set conditional prerequisites
	for _, k := range allowedSetKeys {
		q := sortedMapKeys(setPref[k])
		for h := 0; h < len(q); h++ {
			u := q[h]
			n := g.Nodes[u]
			if n == nil || n.Unlock == nil || n.Unlock.Asc != "" {
				continue
			}
			for _, gateID := range n.Unlock.Nodes {
				if roots[gateID] || mainPref[gateID] || setPref[k][gateID] {
					continue
				}
				if !g.IsNodeAllowed(gateID, startNode, req.AllowOracle) {
					return nil, nil, fmt.Errorf("%w: %s", ErrUnreachableTarget, gateID)
				}
				if otherK := lockedExclusive[gateID]; otherK != "" && otherK != k {
					delete(setPref[otherK], gateID)
					delete(lockedExclusive, gateID)
					mainPref[gateID] = true
					if err := g.ExpandConditionalPrereqs(mainPref, startNode, req.AllowOracle); err != nil {
						return nil, nil, err
					}
					continue
				}
				if g.isGlobalOnlyNode(gateID) {
					mainPref[gateID] = true
					continue
				}
				setPref[k][gateID] = true
				lockedExclusive[gateID] = k
				q = append(q, gateID)
			}
		}
	}

	// Preserved existing allocations when KeepAllocated == true
	keepMain := make(map[string]bool)
	keepWS := map[string]map[string]bool{
		"1": {},
		"2": {},
		"3": {},
	}
	initialEffective := 0
	if req.KeepAllocated {
		for _, a := range req.Allocated {
			if !roots[a] && g.IsNodeAllowed(a, startNode, req.AllowOracle) {
				// Never let stale global allocations override an explicit Weapon Set preferred mark!
				if lockedExclusive[a] != "" {
					continue
				}
				keepMain[a] = true
			}
		}
		for _, ra := range req.RemoteAllocated {
			if !roots[ra] && g.IsNodeAllowed(ra, startNode, req.AllowOracle) && lockedExclusive[ra] == "" {
				keepMain[ra] = true
			}
		}
		claimedKeepWS := make(map[string]string)
		initMaxWS := 0
		for _, k := range allowedSetKeys {
			for _, id := range req.WeaponSets[k] {
				if id == "" || roots[id] || keepMain[id] || mainPref[id] || g.isGlobalOnlyNode(id) {
					continue
				}
				if !g.IsNodeAllowed(id, startNode, req.AllowOracle) {
					continue
				}
				if exK := lockedExclusive[id]; exK != "" && exK != k {
					continue
				}
				if prevK := claimedKeepWS[id]; prevK != "" && prevK != k {
					continue
				}
				claimedKeepWS[id] = k
				keepWS[k][id] = true
			}
			if len(keepWS[k]) > initMaxWS {
				initMaxWS = len(keepWS[k])
			}
		}
		initialEffective = len(keepMain) + initMaxWS
	}

	setTargets := map[string]map[string]bool{
		"1": {},
		"2": {},
		"3": {},
	}
	var activeKeys []string
	for _, k := range allowedSetKeys {
		for id := range setPref[k] {
			setTargets[k][id] = true
		}
		for id := range keepWS[k] {
			setTargets[k][id] = true
		}
		if len(setTargets[k]) > 0 {
			activeKeys = append(activeKeys, k)
		}
	}

	// If all weapon-set targets ended up promoted to mainPref (e.g. only Keystones/Jewels were marked), solve main tree directly.
	if len(activeKeys) == 0 {
		normReq := req
		normReq.Preferred = sortedMapKeys(mainPref)
		res, err := g.solveCore(ctx, normReq, nil, onProgress)
		if err != nil {
			return nil, nil, err
		}
		res.Mode = "min_points"
		res.WeaponSets = map[string][]string{"1": {}, "2": {}, "3": {}}
		res.EffectivePoints = res.TotalPoints
		res.MaxWeaponSetPoints = 0
		res.TotalJewels = g.countJewelSockets(res.Allocated)
		res.BaselinePoints = res.TotalPoints
		res.BaselineJewels = res.TotalJewels
		return res, lockedExclusive, nil
	}

	// Never accidentally step through an unrequested Keystone during trunk routing
	unwantedKeystones := make(map[string]bool)
	for nid, n := range g.Nodes {
		if n != nil && n.Kind == "keystone" && !mainPref[nid] && !keepMain[nid] {
			unwantedKeystones[nid] = true
		}
	}
	allGlobalOnly := make(map[string]bool)
	for nid, n := range g.Nodes {
		if n != nil && (n.Kind == "keystone" || n.Kind == "jewel") {
			allGlobalOnly[nid] = true
		}
	}

	connectedMainOf := func(alloc []string) map[string]bool {
		allocMap := make(map[string]bool, len(alloc))
		for _, a := range alloc {
			allocMap[a] = true
		}
		// Iteratively filter out any conditional hidden node whose prerequisite gates are not satisfied in allocMap
		for pass := 0; pass < 4; pass++ {
			changed := false
			for a := range allocMap {
				if !g.IsCondSatisfied(a, allocMap) {
					delete(allocMap, a)
					changed = true
				}
			}
			if !changed {
				break
			}
		}
		conn := make(map[string]bool, len(roots)+len(allocMap))
		q := make([]string, 0, len(roots)+len(allocMap))
		for r := range roots {
			conn[r] = true
			q = append(q, r)
		}
		sort.Strings(q)
		for h := 0; h < len(q); h++ {
			u := q[h]
			for _, v := range g.Adj[u] {
				if allocMap[v] && !conn[v] && g.IsNodeAllowed(v, startNode, req.AllowOracle) {
					conn[v] = true
					q = append(q, v)
				}
			}
		}
		return conn
	}

	// Precompute per-group stat affinity costs (strictly sub-PointUnit so passive point count is never increased)
	mainAffCosts := g.buildAffinityNodeCosts(mainPref)
	setAffCosts := map[string]map[string]int64{
		"1": g.buildAffinityNodeCosts(setTargets["1"]),
		"2": g.buildAffinityNodeCosts(setTargets["2"]),
		"3": g.buildAffinityNodeCosts(setTargets["3"]),
	}
	keepMainList := sortedMapKeys(keepMain)

	calcGeoTie := func(alloc []string, ws map[string][]string) int64 {
		active := make(map[string]bool, len(roots)+len(alloc)+96)
		for r := range roots {
			active[r] = true
		}
		for _, a := range alloc {
			active[a] = true
		}
		for _, list := range ws {
			for _, id := range list {
				active[id] = true
			}
		}
		var tie int64
		for u := range active {
			for _, v := range g.Adj[u] {
				if u < v && active[v] {
					tie += g.edgeGeoTie(u, v)
				}
			}
		}
		if mainAffCosts != nil {
			for _, a := range alloc {
				if c, ok := mainAffCosts[a]; ok {
					tie -= (PointUnit - c)
				}
			}
		}
		for _, k := range activeKeys {
			aff := setAffCosts[k]
			if aff == nil {
				continue
			}
			for _, id := range ws[k] {
				if c, ok := aff[id]; ok {
					tie -= (PointUnit - c)
				}
			}
		}
		return tie
	}

	scoreCandidate := func(trunk *SolveResult, ws map[string][]string) (wsPlanScore, int) {
		overflow := 0
		maxSet := 0
		sumSet := 0
		for _, k := range allowedSetKeys {
			l := len(ws[k])
			sumSet += l
			if l > maxSet {
				maxSet = l
			}
			if l > budget {
				overflow += l - budget
			}
		}
		mainPts := len(trunk.Allocated)
		nonAttrSpill := 0
		for _, a := range trunk.Allocated {
			if mainPref[a] || keepMain[a] {
				continue
			}
			if n := g.Nodes[a]; n != nil && n.Kind == "small" && !n.Attr {
				nonAttrSpill++
			}
		}
		return wsPlanScore{
			overflow:     overflow,
			effectivePts: mainPts + maxSet,
			sumSetPts:    sumSet,
			totalAlloc:   mainPts + sumSet,
			nonAttrSpill: nonAttrSpill,
			geoTie:       calcGeoTie(trunk.Allocated, ws),
		}, maxSet
	}

	solveTrunk := func(extraTerms map[string]bool) (*SolveResult, map[string]bool, error) {
		terms := make(map[string]bool, len(mainPref)+len(extraTerms))
		for p := range mainPref {
			terms[p] = true
		}
		for e := range extraTerms {
			if !roots[e] && lockedExclusive[e] == "" && !unwantedKeystones[e] {
				terms[e] = true
			}
		}
		forbid := make(map[string]bool, len(lockedExclusive)+len(unwantedKeystones))
		for id := range lockedExclusive {
			if !terms[id] && !keepMain[id] {
				forbid[id] = true
			}
		}
		for id := range unwantedKeystones {
			if !terms[id] {
				forbid[id] = true
			}
		}
		var allocArg []string
		if req.KeepAllocated {
			allocArg = keepMainList
		}
		tReq := SolveRequest{
			ClassID:         req.ClassID,
			ExtraStartNodes: req.ExtraStartNodes,
			AllowOracle:     req.AllowOracle,
			KeepAllocated:   req.KeepAllocated,
			Allocated:       allocArg,
			Preferred:       sortedMapKeys(terms),
			// keepMainList already contains the permitted remote allocations.
			RemoteAllocated: nil,
			RemoteEligible:  req.RemoteEligible,
			RequiredSockets: req.RequiredSockets,
		}
		tr, err := g.solveCoreWithForbid(ctx, tReq, mainAffCosts, forbid, nil)
		if err != nil {
			// Fallback if a lockedExclusive node sits on the ONLY graph bridge to a main target
			tr, err = g.solveCoreWithForbid(ctx, tReq, mainAffCosts, unwantedKeystones, nil)
			if err != nil {
				return nil, nil, err
			}
		}
		return tr, connectedMainOf(tr.Allocated), nil
	}

	// Reusable dense-integer BFS scratch buffers for solveSingleBranch (eliminates ~300MB of string-map allocs!)
	nAllNodes := len(g.NodeList)
	sbAllowed := make([]bool, nAllNodes)
	for i, nid := range g.NodeList {
		sbAllowed[i] = g.IsNodeAllowed(nid, startNode, req.AllowOracle)
	}
	sbConnStamp := make([]int32, nAllNodes)
	sbForbStamp := make([]int32, nAllNodes)
	sbVisM := make([]int32, nAllNodes)
	sbDistM := make([]int, nAllNodes)
	sbVisT := make([]int32, nAllNodes)
	sbDistT := make([]int, nAllNodes)
	sbInEllipse := make([]int32, nAllNodes)
	sbBQ := make([]int, 0, 1024)
	sbTQ := make([]int, 0, 512)
	var sbStamp int32

	solveSingleBranch := func(k string, connMainList []string, connMain map[string]bool, extraForbid map[string]bool) ([]string, error) {
		var terms []string
		for t := range setTargets[k] {
			if !connMain[t] {
				terms = append(terms, t)
			}
		}
		if len(terms) == 0 {
			return []string{}, nil
		}
		sort.Strings(terms)

		sbStamp++
		st := sbStamp

		for m := range connMain {
			if idx, ok := g.NodeIdx[m]; ok {
				sbConnStamp[idx] = st
			}
		}
		for gid := range allGlobalOnly {
			if !connMain[gid] {
				if idx, ok := g.NodeIdx[gid]; ok {
					sbForbStamp[idx] = st
				}
			}
		}
		for _, j := range allowedSetKeys {
			if j == k {
				continue
			}
			for id := range setTargets[j] {
				if !connMain[id] {
					if idx, ok := g.NodeIdx[id]; ok {
						sbForbStamp[idx] = st
					}
				}
			}
		}
		for id := range extraForbid {
			if !connMain[id] {
				if idx, ok := g.NodeIdx[id]; ok {
					sbForbStamp[idx] = st
				}
			}
		}

		// Build planned set for conditional-gate check in this branch (connMain U setTargets[k])
		plannedBranch := make(map[string]bool, len(connMain)+len(setTargets[k]))
		for m := range connMain {
			plannedBranch[m] = true
		}
		for t := range setTargets[k] {
			plannedBranch[t] = true
		}

		// Local neighborhood bounding using dense integer arrays & reusable stamps:
		// keeps Dreyfus-Wagner exact DP on <=12 terminals under ~3ms with near-zero allocations!
		sbBQ = sbBQ[:0]
		for m := range connMain {
			if idx, ok := g.NodeIdx[m]; ok {
				sbVisM[idx] = st
				sbDistM[idx] = 0
				sbBQ = append(sbBQ, idx)
			}
		}
		for h := 0; h < len(sbBQ); h++ {
			u := sbBQ[h]
			du := sbDistM[u]
			for _, v := range g.AdjIdx[u] {
				if sbVisM[v] == st || sbForbStamp[v] == st || !sbAllowed[v] {
					continue
				}
				if nv := g.NodeArr[v]; nv != nil && nv.Unlock != nil && nv.Unlock.Asc == "" && !g.IsCondSatisfied(g.NodeList[v], plannedBranch) {
					continue
				}
				sbVisM[v] = st
				sbDistM[v] = du + 1
				sbBQ = append(sbBQ, v)
			}
		}
		maxTermD := 0
		for _, t := range terms {
			tIdx, okI := g.NodeIdx[t]
			if !okI || sbVisM[tIdx] != st {
				return nil, ErrUnreachableTarget
			}
			if dt := sbDistM[tIdx]; dt > maxTermD {
				maxTermD = dt
			}
		}
		hopBound := maxTermD + 6
		if hopBound < 8 {
			hopBound = 8
		}
		// Reverse BFS from terms to keep only vertices inside the local ellipse between connMain and terms!
		sbTQ = sbTQ[:0]
		for _, t := range terms {
			if idx, ok := g.NodeIdx[t]; ok {
				sbVisT[idx] = st
				sbDistT[idx] = 0
				sbTQ = append(sbTQ, idx)
			}
		}
		for h := 0; h < len(sbTQ); h++ {
			u := sbTQ[h]
			du := sbDistT[u]
			if du >= hopBound+2 {
				continue
			}
			for _, v := range g.AdjIdx[u] {
				if sbVisT[v] == st {
					continue
				}
				if sbConnStamp[v] != st {
					if sbForbStamp[v] == st || !sbAllowed[v] {
						continue
					}
					if nv := g.NodeArr[v]; nv != nil && nv.Unlock != nil && nv.Unlock.Asc == "" && !g.IsCondSatisfied(g.NodeList[v], plannedBranch) {
						continue
					}
				}
				sbVisT[v] = st
				sbDistT[v] = du + 1
				if sbConnStamp[v] != st {
					sbTQ = append(sbTQ, v)
				}
			}
		}

		// Boundary-only forbid seal: mark inside-ellipse nodes (connMain U {v: dMain<=hopBound && dTerm<=hopBound+2})
		// and forbid only their direct exterior neighbors (~40-80 entries instead of ~4,200!).
		for _, u := range sbTQ {
			if sbConnStamp[u] == st || (sbVisM[u] == st && sbDistM[u] <= hopBound && sbDistT[u] <= hopBound+2) {
				sbInEllipse[u] = st
			}
		}
		forbid := make(map[string]bool, 96)
		sealNeighbors := func(u int) {
			for _, v := range g.AdjIdx[u] {
				if sbConnStamp[v] != st && sbInEllipse[v] != st {
					forbid[g.NodeList[v]] = true
				}
			}
		}
		for m := range connMain {
			if idx, ok := g.NodeIdx[m]; ok {
				sealNeighbors(idx)
			}
		}
		for _, u := range sbTQ {
			if sbInEllipse[u] == st {
				sealNeighbors(u)
			}
		}

		bReq := SolveRequest{
			ClassID:         req.ClassID,
			ExtraStartNodes: req.ExtraStartNodes,
			AllowOracle:     req.AllowOracle,
			KeepAllocated:   true,
			Allocated:       connMainList,
			Preferred:       terms,
		}
		bRes, err := g.solveCoreWithForbid(ctx, bReq, setAffCosts[k], forbid, nil)
		if err != nil {
			return nil, err
		}
		out := make([]string, 0, len(bRes.Allocated))
		for _, a := range bRes.Allocated {
			if !connMain[a] && !roots[a] {
				out = append(out, a)
			}
		}
		sort.Strings(out)
		return out, nil
	}

	// Helper: route weapon-set branches for an already-known trunk without re-solving 25-terminal solveTrunk.
	// Optional cutoff prunes permutation search whenever independent branch lower bounds cannot beat cutoff!
	evaluateFixedTrunkCutoff := func(tr *SolveResult, connMain map[string]bool, extraTerms map[string]bool, cutoff *wsPlanScore) (*wsCandidate, error) {
		var connMainList []string
		for id := range connMain {
			if !roots[id] {
				connMainList = append(connMainList, id)
			}
		}
		sort.Strings(connMainList)

		indep := map[string]map[string]bool{"1": {}, "2": {}, "3": {}}
		indepLists := map[string][]string{"1": {}, "2": {}, "3": {}}
		indepOK := true
		collidingSet := make(map[string]bool)
		seenNode := make(map[string]string)

		for _, k := range activeKeys {
			br, errB := solveSingleBranch(k, connMainList, connMain, nil)
			if errB != nil {
				indepOK = false
				break
			}
			indepLists[k] = br
			for _, id := range br {
				indep[k][id] = true
				if prev := seenNode[id]; prev != "" && prev != k {
					collidingSet[prev] = true
					collidingSet[k] = true
				} else {
					seenNode[id] = k
				}
			}
		}

		if indepOK && len(collidingSet) == 0 {
			sc, maxS := scoreCandidate(tr, indepLists)
			return &wsCandidate{
				trunk:      tr,
				connMain:   connMain,
				ws:         indepLists,
				indep:      indep,
				extraTerms: cloneBoolMap(extraTerms),
				score:      sc,
				maxSetPts:  maxS,
			}, nil
		}

		// Lower-bound pruning: independent branch sizes are a mathematical lower bound on any disjoint routing!
		if indepOK && cutoff != nil {
			lbScore, _ := scoreCandidate(tr, indepLists)
			if lbScore.overflow > cutoff.overflow ||
				(lbScore.overflow == cutoff.overflow && lbScore.effectivePts > cutoff.effectivePts) ||
				(lbScore.overflow == cutoff.overflow && lbScore.effectivePts == cutoff.effectivePts && lbScore.totalAlloc > cutoff.totalAlloc) {
				return nil, ErrUnreachableTarget
			}
		}

		// Non-colliding sets keep their exact independent branch without re-solving across permutations!
		var permKeys []string
		fixedClaimed := make(map[string]bool, 64)
		fixedWS := map[string][]string{"1": {}, "2": {}, "3": {}}
		if indepOK && len(collidingSet) > 0 && len(collidingSet) < len(activeKeys) {
			for _, k := range activeKeys {
				if collidingSet[k] {
					permKeys = append(permKeys, k)
				} else {
					fixedWS[k] = indepLists[k]
					for _, id := range indepLists[k] {
						fixedClaimed[id] = true
					}
				}
			}
		} else {
			permKeys = activeKeys
		}

		perms := weaponSetPermutations(permKeys)
		var bestWS map[string][]string
		var bestScore wsPlanScore
		bestMaxSet := 0

		for pi, perm := range perms {
			if ctx.Err() != nil {
				return nil, ErrCanceled
			}
			claimed := cloneBoolMap(fixedClaimed)
			curWS := map[string][]string{
				"1": fixedWS["1"],
				"2": fixedWS["2"],
				"3": fixedWS["3"],
			}
			okPerm := true
			for idx, k := range perm {
				// First set in perm with empty fixedClaimed already matches indepLists[k]!
				if idx == 0 && len(fixedClaimed) == 0 && indepOK {
					curWS[k] = indepLists[k]
					for _, id := range indepLists[k] {
						claimed[id] = true
					}
					continue
				}
				// Also in 3-set permutations where perm[0] matches previous permutation's perm[0], reuse if desired;
				_ = pi
				br, errB := solveSingleBranch(k, connMainList, connMain, claimed)
				if errB != nil {
					okPerm = false
					break
				}
				curWS[k] = br
				for _, id := range br {
					claimed[id] = true
				}
			}
			if !okPerm {
				continue
			}
			sc, maxS := scoreCandidate(tr, curWS)
			if bestWS == nil || sc.betterThan(bestScore) {
				bestWS = curWS
				bestScore = sc
				bestMaxSet = maxS
			}
		}

		if bestWS == nil {
			return nil, ErrUnreachableTarget
		}
		return &wsCandidate{
			trunk:      tr,
			connMain:   connMain,
			ws:         bestWS,
			indep:      indep,
			extraTerms: cloneBoolMap(extraTerms),
			score:      bestScore,
			maxSetPts:  bestMaxSet,
		}, nil
	}

	evaluateFixedTrunk := func(tr *SolveResult, connMain map[string]bool, extraTerms map[string]bool) (*wsCandidate, error) {
		return evaluateFixedTrunkCutoff(tr, connMain, extraTerms, nil)
	}

	evaluateTrunk := func(extraTerms map[string]bool) (*wsCandidate, error) {
		tr, connMain, err := solveTrunk(extraTerms)
		if err != nil {
			return nil, err
		}
		return evaluateFixedTrunk(tr, connMain, extraTerms)
	}

	// Fast incremental trunk stem augmentation with optional lower-bound cutoff
	augmentTrunkStem := func(baseCand *wsCandidate, stemPath []string, cutoff *wsPlanScore) (*wsCandidate, error) {
		allocMap := make(map[string]bool, len(baseCand.trunk.Allocated)+len(stemPath))
		for _, a := range baseCand.trunk.Allocated {
			allocMap[a] = true
		}
		connCopy := cloneBoolMap(baseCand.connMain)
		extraCopy := cloneBoolMap(baseCand.extraTerms)
		for _, s := range stemPath {
			if !roots[s] {
				if !g.IsNodeAllowed(s, startNode, req.AllowOracle) || !g.IsCondSatisfied(s, connCopy) {
					return nil, ErrUnreachableTarget
				}
				allocMap[s] = true
				connCopy[s] = true
			}
		}
		if len(stemPath) > 0 {
			extraCopy[stemPath[len(stemPath)-1]] = true
		}
		newAlloc := sortedMapKeys(allocMap)
		trCopy := *baseCand.trunk
		trCopy.Allocated = newAlloc
		trCopy.TotalPoints = len(newAlloc)
		return evaluateFixedTrunkCutoff(&trCopy, connCopy, extraCopy, cutoff)
	}

	report("solving", 22)

	// 2. Discover Macro Shared Corridor Hubs via Union Guide Tree U FIRST
	// (Crucial when two weapon sets target notables inside the SAME single-entrance passive cluster:
	//  seed0 with M=empty has no 2nd disjoint lane into a 1-entrance cluster, whereas Seed 1 promotes the cluster entrance hub!)
	type sharedHubInfo struct {
		id   string
		mask uint8
		dist int
	}
	computeSharedHubs := func() ([]sharedHubInfo, map[string]int) {
		trunkReachCond := cloneBoolMap(mainPref)
		for km := range keepMain {
			trunkReachCond[km] = true
		}
		reachDist := make(map[string]int, len(g.Nodes))
		rq := make([]string, 0, len(g.Nodes))
		for r := range roots {
			reachDist[r] = 0
			rq = append(rq, r)
		}
		sort.Strings(rq)
		for h := 0; h < len(rq); h++ {
			u := rq[h]
			du := reachDist[u]
			for _, v := range g.Adj[u] {
				if _, seen := reachDist[v]; seen {
					continue
				}
				if lockedExclusive[v] != "" || unwantedKeystones[v] || !g.IsNodeAllowed(v, startNode, req.AllowOracle) || !g.IsCondSatisfied(v, trunkReachCond) {
					continue
				}
				reachDist[v] = du + 1
				rq = append(rq, v)
			}
		}

		unionTerms := make(map[string]bool, len(mainPref)+64)
		for p := range mainPref {
			unionTerms[p] = true
		}
		for _, k := range activeKeys {
			for t := range setTargets[k] {
				unionTerms[t] = true
			}
		}
		uReq := SolveRequest{
			ClassID:         req.ClassID,
			ExtraStartNodes: req.ExtraStartNodes,
			AllowOracle:     req.AllowOracle,
			KeepAllocated:   req.KeepAllocated,
			Allocated:       req.Allocated,
			Preferred:       sortedMapKeys(unionTerms),
			RemoteAllocated: req.RemoteAllocated,
			RemoteEligible:  req.RemoteEligible,
			RequiredSockets: req.RequiredSockets,
		}
		var hubs []sharedHubInfo
		if uRes, errU := g.solveCoreWithForbid(ctx, uReq, nil, unwantedKeystones, nil); errU == nil && uRes != nil {
			uSet := connectedMainOf(uRes.Allocated)
			uParent := make(map[string]string, len(uSet))
			uChildren := make(map[string][]string, len(uSet))
			uOrder := make([]string, 0, len(uSet))
			for r := range roots {
				uParent[r] = "__ROOT__"
				uOrder = append(uOrder, r)
			}
			sort.Strings(uOrder)
			for h := 0; h < len(uOrder); h++ {
				u := uOrder[h]
				for _, v := range g.Adj[u] {
					if uSet[v] {
						if _, seen := uParent[v]; !seen {
							uParent[v] = u
							uChildren[u] = append(uChildren[u], v)
							uOrder = append(uOrder, v)
						}
					}
				}
			}
			mask := make(map[string]uint8, len(uSet))
			for _, u := range uOrder {
				var m uint8
				if mainPref[u] || keepMain[u] {
					m |= 1 << 0
				}
				if setTargets["1"][u] {
					m |= 1 << 1
				}
				if setTargets["2"][u] {
					m |= 1 << 2
				}
				if setTargets["3"][u] {
					m |= 1 << 3
				}
				mask[u] = m
			}
			for i := len(uOrder) - 1; i >= 0; i-- {
				u := uOrder[i]
				p := uParent[u]
				if p != "" && p != "__ROOT__" {
					mask[p] |= mask[u]
				}
			}
			for _, u := range uOrder {
				if roots[u] || lockedExclusive[u] != "" || unwantedKeystones[u] {
					continue
				}
				dReach, canReach := reachDist[u]
				if !canReach {
					continue
				}
				mu := mask[u]
				if bits.OnesCount8(mu) < 2 || (mu&^1) == 0 {
					continue
				}
				sameChildCnt := 0
				wsChildCnt := 0
				for _, ch := range uChildren[u] {
					if (mask[ch] &^ 1) != 0 {
						wsChildCnt++
					}
					if mask[ch] == mu && lockedExclusive[ch] == "" {
						sameChildCnt++
					}
				}
				if sameChildCnt == 0 || wsChildCnt >= 2 {
					hubs = append(hubs, sharedHubInfo{id: u, mask: mu, dist: dReach})
				}
			}
			sort.Slice(hubs, func(i, j int) bool {
				bi, bj := bits.OnesCount8(hubs[i].mask), bits.OnesCount8(hubs[j].mask)
				if bi != bj {
					return bi > bj
				}
				if hubs[i].dist != hubs[j].dist {
					return hubs[i].dist > hubs[j].dist
				}
				return hubs[i].id < hubs[j].id
			})
		}
		return hubs, reachDist
	}

	sharedHubs, trunkReach := computeSharedHubs()
	seed0, err0 := evaluateTrunk(nil)
	var best *wsCandidate
	if err0 == nil {
		best = seed0
	}

	report("solving", 45)

	// Evaluate Seed 1 (All Multi-Set Shared Hubs) & Seed 2 (Overflowing/Bottleneck-Sharing Hubs)
	var seed1 *wsCandidate
	if len(sharedHubs) > 0 {
		allHubMap := make(map[string]bool, len(sharedHubs))
		for _, h := range sharedHubs {
			allHubMap[h.id] = true
		}
		if s1, err1 := evaluateTrunk(allHubMap); err1 == nil {
			seed1 = s1
			if best == nil || s1.score.betterThan(best.score) {
				best = s1
			}
		}

		// Include ALL sets that overflow in seed0 (or the max set if none overflow) in Seed 2's mask!
		if seed0 != nil {
			var bMask uint8
			for idx, k := range []string{"1", "2", "3"} {
				if len(seed0.ws[k]) > budget {
					bMask |= 1 << uint(idx+1)
				}
			}
			if bMask == 0 {
				maxL := -1
				for idx, k := range []string{"1", "2", "3"} {
					if l := len(seed0.ws[k]); l > maxL {
						maxL = l
						bMask = 1 << uint(idx+1)
					}
				}
			}
			if bMask != 0 {
				bHubMap := make(map[string]bool, len(sharedHubs))
				for _, h := range sharedHubs {
					if (h.mask & bMask) != 0 {
						bHubMap[h.id] = true
					}
				}
				if len(bHubMap) > 0 && len(bHubMap) < len(allHubMap) {
					if s2, err2 := evaluateTrunk(bHubMap); err2 == nil {
						if best == nil || s2.score.betterThan(best.score) {
							best = s2
						}
					}
				}
			}
		}

		// Top-Down Hub Pruning on Seed 1: fast tree peeling strips non-bottleneck hubs in <5ms total!
		if seed1 != nil && len(seed1.extraTerms) > 0 {
			peelTrunkToKeep := func(alloc []string, rem []string, keepHubs map[string]bool) ([]string, map[string]bool) {
				remMap := make(map[string]bool, len(rem))
				for _, r := range rem {
					remMap[r] = true
				}
				curMap := make(map[string]bool, len(alloc))
				for _, a := range alloc {
					curMap[a] = true
				}
				for {
					removed := false
					for _, u := range sortedMapKeys(curMap) {
						if remMap[u] || roots[u] || mainPref[u] || keepMain[u] || keepHubs[u] || g.isGlobalOnlyNode(u) {
							continue
						}
						deg := 0
						for _, v := range g.Adj[u] {
							if roots[v] || (curMap[v] && !remMap[v]) {
								deg++
							}
						}
						if deg <= 1 {
							delete(curMap, u)
							removed = true
						}
					}
					if !removed {
						break
					}
				}
				out := sortedMapKeys(curMap)
				return out, connectedMainOf(out)
			}

			curHubs := cloneBoolMap(seed1.extraTerms)
			curCand := seed1
			droppedAny := false
			for i := len(sharedHubs) - 1; i >= 0; i-- {
				if ctx.Err() != nil {
					break
				}
				hid := sharedHubs[i].id
				if !curHubs[hid] {
					continue
				}
				delete(curHubs, hid)
				pAlloc, pConn := peelTrunkToKeep(curCand.trunk.Allocated, curCand.trunk.RemoteAllocated, curHubs)
				trP := *curCand.trunk
				trP.Allocated = pAlloc
				trP.TotalPoints = len(pAlloc)
				if trial, errT := evaluateFixedTrunkCutoff(&trP, pConn, curHubs, &curCand.score); errT == nil && trial.score.betterThan(curCand.score) {
					curCand = trial
					droppedAny = true
					if best == nil || curCand.score.betterThan(best.score) {
						best = curCand
					}
				} else {
					curHubs[hid] = true
				}
			}
			if droppedAny {
				if tightPruned, errTP := evaluateTrunk(curHubs); errTP == nil && (best == nil || tightPruned.score.betterThan(best.score)) {
					best = tightPruned
				}
			}
		}
	}

	// Union guides can hide a junction behind another set's exclusive node.
	// Enumerate small remaining junction sets. For large trees, recover
	// shared corridors from independent branches before relaxing isolation.
	if len(activeKeys) > 1 && (best == nil || best.score.overflow > 0 || len(trunkReach) <= 9) {
		candidates := map[string]bool{}
		for id := range trunkReach {
			if !roots[id] && !mainPref[id] && !keepMain[id] {
				candidates[id] = true
			}
		}
		if len(candidates) > 8 {
			candidates = map[string]bool{}
			if tr, conn, e := solveTrunk(nil); e == nil {
				seen := map[string]bool{}
				for _, k := range activeKeys {
					br, e := solveSingleBranch(k, tr.Allocated, conn, nil)
					if e != nil {
						continue
					}
					for _, id := range br {
						if _, ok := trunkReach[id]; ok && seen[id] {
							candidates[id] = true
						}
						seen[id] = true
					}
				}
			}
		}
		ids := sortedMapKeys(candidates)
		// Each trunk trial re-routes all sets. Bound work on the real tree.
		limit := 8
		if len(g.Nodes) > 100 {
			limit = 3
		}
		trials := 1
		if len(ids) <= limit {
			trials = (1 << len(ids)) - 1
		}
		for mask := 1; mask <= trials; mask++ {
			if ctx.Err() != nil {
				return nil, nil, ErrCanceled
			}
			hubs := map[string]bool{}
			for i, id := range ids {
				if len(ids) > limit || mask&(1<<i) != 0 {
					hubs[id] = true
				}
			}
			if len(hubs) == 0 {
				continue
			}
			if c, e := evaluateTrunk(hubs); e == nil && (best == nil || c.score.betterThan(best.score)) {
				best = c
			}
		}
	}

	// A shortest path through a preference does not prove it is a bridge.
	canBypass := func(blocked, target string) bool {
		seen := cloneBoolMap(roots)
		q := sortedMapKeys(roots)
		for h := 0; h < len(q); h++ {
			for _, v := range g.Adj[q[h]] {
				if seen[v] || v == blocked || unwantedKeystones[v] || !g.IsNodeAllowed(v, startNode, req.AllowOracle) {
					continue
				}
				if v == target {
					return true
				}
				seen[v] = true
				q = append(q, v)
			}
		}
		return false
	}

	// Bridge cut-vertex safety fallback: if BOTH seed0 and Seed 1 failed because one set's preferred notable itself
	// physically cuts the graph with zero bypass to another set's target, promote that cut-vertex notable to mainPref.
	if best == nil {
		lastErr := err0
		for guard := 0; guard < 8 && best == nil; guard++ {
			promotedBridge := false
			for _, k := range activeKeys {
				for t := range setTargets[k] {
					p, errP := g.ShortestPath(req.ClassID, req.AllowOracle, req.Allocated, t)
					if errP != nil {
						return nil, nil, errP
					}
					for _, step := range p {
						if exK := lockedExclusive[step]; exK != "" && exK != k && !canBypass(step, t) {
							delete(setPref[exK], step)
							delete(setTargets[exK], step)
							delete(lockedExclusive, step)
							mainPref[step] = true
							promotedBridge = true
						}
					}
				}
			}
			if !promotedBridge {
				break
			}
			sharedHubs, _ = computeSharedHubs()
			if s0, e0 := evaluateTrunk(nil); e0 == nil {
				seed0 = s0
				best = s0
			} else {
				lastErr = e0
			}
			if len(sharedHubs) > 0 {
				allHubMap := make(map[string]bool, len(sharedHubs))
				for _, h := range sharedHubs {
					allHubMap[h.id] = true
				}
				if s1, e1 := evaluateTrunk(allHubMap); e1 == nil && (best == nil || s1.score.betterThan(best.score)) {
					best = s1
				}
			}
		}
		if best == nil {
			if lastErr != nil {
				return nil, nil, lastErr
			}
			return nil, nil, ErrUnreachableTarget
		}
	}

	report("solving", 65)

	// Helper: BFS shortest stems from cand.connMain avoiding lockedExclusive, unwantedKeystones & locked conditional nodes
	bfsStemsFromMain := func(connMain map[string]bool, maxHop int) (map[string]int, map[string]string) {
		dMain := make(map[string]int, 512)
		pMain := make(map[string]string, 512)
		bq := make([]string, 0, len(connMain)+128)
		for m := range connMain {
			dMain[m] = 0
			bq = append(bq, m)
		}
		sort.Strings(bq)
		for h := 0; h < len(bq); h++ {
			u := bq[h]
			du := dMain[u]
			if maxHop > 0 && du >= maxHop {
				continue
			}
			for _, v := range g.Adj[u] {
				if _, seen := dMain[v]; seen {
					continue
				}
				if lockedExclusive[v] != "" || unwantedKeystones[v] || !g.IsNodeAllowed(v, startNode, req.AllowOracle) || !g.IsCondSatisfied(v, connMain) {
					continue
				}
				dMain[v] = du + 1
				pMain[v] = u
				bq = append(bq, v)
			}
		}
		return dMain, pMain
	}

	extractStem := func(target string, connMain map[string]bool, pMain map[string]string) []string {
		var stem []string
		for cur := target; cur != "" && !connMain[cur]; cur = pMain[cur] {
			stem = append(stem, cur)
		}
		for i, j := 0, len(stem)-1; i < j; i, j = i+1, j-1 {
			stem[i], stem[j] = stem[j], stem[i]
		}
		return stem
	}

	// 3. Bottom-Up Overflow Relief (ALWAYS run on seed0 when seed0 overflows, so minimal trunk + targeted relief
	// competes directly against Seed 1 without over-promoting non-bottleneck hubs!)
	relieveOverflow := func(startCand *wsCandidate) *wsCandidate {
		cur := startCand
		maxSteps := cur.score.overflow + 18
		for step := 0; step < maxSteps && cur.score.overflow > 0; step++ {
			if ctx.Err() != nil {
				break
			}
			overK := ""
			maxExcess := 0
			for _, k := range activeKeys {
				if ex := len(cur.ws[k]) - budget; ex > maxExcess {
					maxExcess = ex
					overK = k
				}
			}
			if overK == "" {
				break
			}
			dMain, pMain := bfsStemsFromMain(cur.connMain, 12)
			otherSetNodes := make(map[string]bool)
			for _, j := range activeKeys {
				if j != overK {
					for _, id := range cur.ws[j] {
						otherSetNodes[id] = true
					}
				}
			}
			type frontItem struct {
				id        string
				dist      int
				nearOther int
				isAttr    bool
			}
			var cands []frontItem
			for _, v := range cur.ws[overK] {
				if lockedExclusive[v] != "" {
					continue
				}
				d, okD := dMain[v]
				if !okD || d <= 0 {
					continue
				}
				near := 0
				for _, nb := range g.Adj[v] {
					if otherSetNodes[nb] {
						near += 2
					}
					for _, nb2 := range g.Adj[nb] {
						if otherSetNodes[nb2] {
							near++
						}
					}
				}
				nv := g.Nodes[v]
				isAttr := nv != nil && nv.Attr
				cands = append(cands, frontItem{id: v, dist: d, nearOther: near, isAttr: isAttr})
			}
			if len(cands) == 0 {
				break
			}
			sort.Slice(cands, func(i, j int) bool {
				if cands[i].dist != cands[j].dist {
					return cands[i].dist < cands[j].dist
				}
				hasOtherI, hasOtherJ := cands[i].nearOther > 0, cands[j].nearOther > 0
				if hasOtherI != hasOtherJ {
					return hasOtherI
				}
				if cands[i].isAttr != cands[j].isAttr {
					return cands[i].isAttr
				}
				if cands[i].nearOther != cands[j].nearOther {
					return cands[i].nearOther > cands[j].nearOther
				}
				return cands[i].id < cands[j].id
			})
			if len(cands) > 8 {
				cands = cands[:8]
			}
			var bestStep *wsCandidate
			for _, c := range cands {
				stem := extractStem(c.id, cur.connMain, pMain)
				var cut *wsPlanScore
				if bestStep != nil {
					cut = &bestStep.score
				}
				nxt, errN := augmentTrunkStem(cur, stem, cut)
				if errN == nil && (nxt.score.overflow < cur.score.overflow || nxt.score.betterThan(cur.score)) {
					if bestStep == nil || nxt.score.betterThan(bestStep.score) {
						bestStep = nxt
					}
				}
			}
			if bestStep == nil {
				break
			}
			cur = bestStep
		}
		return cur
	}

	// 3. Bottom-Up Overflow Relief: relieve BOTH seed0 and seed1 (and current best if distinct) independently
	// so a relieved seed0 with a suboptimal detour NEVER preempts relieving a better-corridor seed1!
	if seed0 != nil && seed0.score.overflow > 0 {
		rel0 := relieveOverflow(seed0)
		if rel0.score.betterThan(best.score) {
			best = rel0
		}
	}
	if seed1 != nil && seed1.score.overflow > 0 {
		rel1 := relieveOverflow(seed1)
		if rel1.score.betterThan(best.score) {
			best = rel1
		}
	}
	if best.score.overflow > 0 {
		relB := relieveOverflow(best)
		if relB.score.betterThan(best.score) {
			best = relB
		}
	}

	// 4. Fast Collision / Hub Promotion Polish on current best
	{
		cur := best
		for round := 0; round < 8; round++ {
			if ctx.Err() != nil {
				break
			}
			dMain, pMain := bfsStemsFromMain(cur.connMain, 16)
			candSet := make(map[string]int)
			for _, h := range sharedHubs {
				if !cur.connMain[h.id] && dMain[h.id] > 0 {
					candSet[h.id] += bits.OnesCount8(h.mask) * 10
				}
			}
			for i := 0; i < len(activeKeys); i++ {
				for j := i + 1; j < len(activeKeys); j++ {
					ka, kb := activeKeys[i], activeKeys[j]
					for v := range cur.indep[ka] {
						if cur.indep[kb][v] && !cur.connMain[v] && dMain[v] > 0 {
							candSet[v] += 25
						}
					}
				}
			}
			if len(candSet) == 0 {
				break
			}
			type pItem struct {
				id   string
				prio int
				dist int
			}
			plist := make([]pItem, 0, len(candSet))
			for id, pr := range candSet {
				plist = append(plist, pItem{id: id, prio: pr, dist: dMain[id]})
			}
			sort.Slice(plist, func(i, j int) bool {
				if plist[i].prio != plist[j].prio {
					return plist[i].prio > plist[j].prio
				}
				if plist[i].dist != plist[j].dist {
					return plist[i].dist < plist[j].dist
				}
				return plist[i].id < plist[j].id
			})
			if len(plist) > 8 {
				plist = plist[:8]
			}
			improved := false
			for _, item := range plist {
				stem := extractStem(item.id, cur.connMain, pMain)
				nxt, errN := augmentTrunkStem(cur, stem, &cur.score)
				if errN == nil && nxt.score.betterThan(cur.score) {
					cur = nxt
					improved = true
					break
				}
			}
			if !improved {
				break
			}
		}
		if cur.score.betterThan(best.score) {
			best = cur
		}
	}

	// Re-tighten winning trunk once via full Steiner solver if incremental stems were added
	if !req.KeepAllocated && len(best.extraTerms) > 0 {
		if tightCand, errT := evaluateTrunk(best.extraTerms); errT == nil && tightCand.score.betterThan(best.score) {
			best = tightCand
		}
	}

	report("applying", 85)

	// 5. Trunk Leaf Stem Demotion (Slack Absorption when !KeepAllocated):
	// Any degree-1 leaf of Main Trunk M (not in roots, mainPref, or globalOnly) that touches at most 1 weapon set W_k
	// can be peeled off M (0 sets -> pure dead leaf; 1 slack set with |W_k| < maxSetPts and |W_k| < budget -> saves 1 full character point!;
	// or simultaneous demotion across >=2 tied bottleneck sets when all tied bottleneck sets have exclusive trunk leaf tips!).
	if !req.KeepAllocated && best.score.overflow == 0 {
		mainAllocSet := make(map[string]bool, len(best.trunk.Allocated))
		for _, a := range best.trunk.Allocated {
			mainAllocSet[a] = true
		}
		remSet := make(map[string]bool, len(best.trunk.RemoteAllocated))
		for _, r := range best.trunk.RemoteAllocated {
			remSet[r] = true
		}
		wsSets := map[string]map[string]bool{"1": {}, "2": {}, "3": {}}
		for _, k := range allowedSetKeys {
			for _, id := range best.ws[k] {
				wsSets[k][id] = true
			}
		}

		mainDegree := func(u string) int {
			deg := 0
			for _, v := range g.Adj[u] {
				if roots[v] || (mainAllocSet[v] && !remSet[v]) {
					deg++
				}
			}
			return deg
		}
		touchingWeaponSets := func(u string) []string {
			var touched []string
			for _, k := range activeKeys {
				for _, v := range g.Adj[u] {
					if wsSets[k][v] {
						touched = append(touched, k)
						break
					}
				}
			}
			return touched
		}

		isCondGateInMain := func(u string) bool {
			for _, set := range wsSets {
				for id := range set {
					if n := g.Nodes[id]; n != nil && n.Unlock != nil && n.Unlock.Asc == "" {
						for _, gate := range n.Unlock.Nodes {
							if gate == u {
								return true
							}
						}
					}
				}
			}
			for a := range mainAllocSet {
				if a == u {
					continue
				}
				if n := g.Nodes[a]; n != nil && n.Unlock != nil && n.Unlock.Asc == "" {
					for _, reqG := range n.Unlock.Nodes {
						if reqG == u {
							return true
						}
					}
				}
			}
			return false
		}

		changedDemote := false
		for guard := 0; guard < 128; guard++ {
			maxW := 0
			for _, k := range activeKeys {
				if len(wsSets[k]) > maxW {
					maxW = len(wsSets[k])
				}
			}

			stepped := false
			mainList := sortedMapKeys(mainAllocSet)
			// Order candidates so non-attribute cluster small passives are reclaimed into weapon sets BEFORE generic +5 Attr nodes!
			sort.Slice(mainList, func(i, j int) bool {
				ni, nj := g.Nodes[mainList[i]], g.Nodes[mainList[j]]
				ai := ni != nil && ni.Attr
				aj := nj != nil && nj.Attr
				if ai != aj {
					return !ai
				}
				return mainList[i] < mainList[j]
			})
			for _, u := range mainList {
				if remSet[u] || roots[u] || mainPref[u] || g.isGlobalOnlyNode(u) || isCondGateInMain(u) {
					continue
				}
				if mainDegree(u) != 1 {
					continue
				}
				touched := touchingWeaponSets(u)
				if len(touched) == 0 {
					delete(mainAllocSet, u)
					stepped = true
					changedDemote = true
					break
				}
				if len(touched) == 1 {
					k := touched[0]
					if len(wsSets[k]) < maxW && len(wsSets[k])+1 <= budget {
						delete(mainAllocSet, u)
						wsSets[k][u] = true
						stepped = true
						changedDemote = true
						break
					}
				} else if len(touched) >= 2 {
					// If ALL weapon sets touching leaf tip u are strictly slack (< maxW), test removing u from M
					// and re-routing disjoint branches so non-bottleneck sets absorb u + any parallel bypass in their free slack!
					allSlack := true
					for _, tk := range touched {
						if len(wsSets[tk]) >= maxW {
							allSlack = false
							break
						}
					}
					if allSlack {
						trialAllocMap := cloneBoolMap(mainAllocSet)
						delete(trialAllocMap, u)
						trialAlloc := sortedMapKeys(trialAllocMap)
						trTrial := *best.trunk
						trTrial.Allocated = trialAlloc
						trTrial.TotalPoints = len(trialAlloc)
						if trialCand, errTr := evaluateFixedTrunk(&trTrial, connectedMainOf(trialAlloc), best.extraTerms); errTr == nil &&
							trialCand.score.overflow == 0 && trialCand.score.effectivePts < len(mainAllocSet)+maxW {
							mainAllocSet = trialAllocMap
							for _, k := range allowedSetKeys {
								wsSets[k] = make(map[string]bool, len(trialCand.ws[k]))
								for _, id := range trialCand.ws[k] {
									wsSets[k][id] = true
								}
							}
							stepped = true
							changedDemote = true
							break
						}
					}
				}
			}
			if stepped {
				continue
			}

			// Simultaneous tied-bottleneck demotion: if m >= 2 sets tie for maxW (< budget) and ALL m sets
			// have their own distinct degree-1 trunk leaf tip, demoting all m tips saves (m - 1) >= 1 character points!
			if maxW+1 <= budget {
				var tied []string
				for _, k := range activeKeys {
					if len(wsSets[k]) == maxW {
						tied = append(tied, k)
					}
				}
				if len(tied) >= 2 {
					tipForSet := make(map[string]string, len(tied))
					usedTip := make(map[string]bool)
					for _, u := range mainList {
						if remSet[u] || roots[u] || mainPref[u] || g.isGlobalOnlyNode(u) || isCondGateInMain(u) || usedTip[u] {
							continue
						}
						if mainDegree(u) != 1 {
							continue
						}
						touched := touchingWeaponSets(u)
						if len(touched) == 1 {
							k := touched[0]
							if len(wsSets[k]) == maxW && tipForSet[k] == "" {
								tipForSet[k] = u
								usedTip[u] = true
							}
						}
					}
					if len(tipForSet) == len(tied) {
						for _, k := range tied {
							u := tipForSet[k]
							delete(mainAllocSet, u)
							wsSets[k][u] = true
						}
						changedDemote = true
						continue
					}
				}
			}

			// Zero-cost exclusive side-branch reclamation: even for the bottleneck set (len == maxW),
			// as long as len(W_k) + 1 <= budget, moving a degree-1 single-set side-branch leaf from Global M
			// into W_k keeps EffectivePoints = (|M|-1) + (maxW+1) UNCHANGED while keeping non-main weapon-set
			// branches inside their weapon set (non-attribute cluster nodes reclaimed first).
			for _, u := range mainList {
				if remSet[u] || roots[u] || mainPref[u] || g.isGlobalOnlyNode(u) || isCondGateInMain(u) {
					continue
				}
				if mainDegree(u) != 1 {
					continue
				}
				touched := touchingWeaponSets(u)
				if len(touched) == 1 {
					k := touched[0]
					if len(wsSets[k])+1 <= budget {
						delete(mainAllocSet, u)
						wsSets[k][u] = true
						stepped = true
						changedDemote = true
						break
					}
				}
			}
			if stepped {
				continue
			}

			// Cluster-for-Attribute Spill Swap: when W_k is at budget cap and Global M still carries a
			// degree-1 non-attribute cluster leaf u touching only W_k while W_k holds a generic +5 Attribute
			// travel node v adjacent to M\{u}, swap (u: M->W_k, v: W_k->M) at zero point/budget cost!
			for _, u := range mainList {
				nu := g.Nodes[u]
				if nu == nil || nu.Kind != "small" || nu.Attr || remSet[u] || roots[u] || mainPref[u] || g.isGlobalOnlyNode(u) || isCondGateInMain(u) {
					continue
				}
				if mainDegree(u) != 1 {
					continue
				}
				touched := touchingWeaponSets(u)
				if len(touched) != 1 {
					continue
				}
				k := touched[0]
				if len(wsSets[k]) < budget {
					continue
				}
				wsCandList := sortedMapKeys(wsSets[k])
				swapped := false
				for _, v := range wsCandList {
					if lockedExclusive[v] != "" {
						continue
					}
					nv := g.Nodes[v]
					if nv == nil || nv.Kind != "small" || !nv.Attr {
						continue
					}
					adjToMain := false
					for _, nb := range g.Adj[v] {
						if nb != u && (roots[nb] || (mainAllocSet[nb] && !remSet[nb])) {
							adjToMain = true
							break
						}
					}
					if !adjToMain {
						continue
					}
					// Verify conditional satisfaction in trial main set (M \ {u} U {v})
					delete(mainAllocSet, u)
					mainAllocSet[v] = true
					if g.IsCondSatisfied(v, mainAllocSet) {
						delete(wsSets[k], v)
						wsSets[k][u] = true
						swapped = true
						changedDemote = true
						break
					}
					delete(mainAllocSet, v)
					mainAllocSet[u] = true
				}
				if swapped {
					stepped = true
					break
				}
			}
			if stepped {
				continue
			}
			break
		}

		if changedDemote {
			newAlloc := sortedMapKeys(mainAllocSet)
			newWS := map[string][]string{"1": {}, "2": {}, "3": {}}
			for _, k := range allowedSetKeys {
				newWS[k] = sortedMapKeys(wsSets[k])
			}
			trCopy := *best.trunk
			trCopy.Allocated = newAlloc
			trCopy.TotalPoints = len(newAlloc)
			sc, maxS := scoreCandidate(&trCopy, newWS)
			best = &wsCandidate{
				extraTerms: best.extraTerms,
				trunk:      &trCopy,
				connMain:   connectedMainOf(newAlloc),
				ws:         newWS,
				score:      sc,
				maxSetPts:  maxS,
			}
		}
	}

	// Even when KeepAllocated is true, strip stale dead-end +5 Attribute travel stubs off the final Main Trunk
	// that are not preferred targets, remote origins, or attached to any weapon set branch.
	if req.KeepAllocated && best.score.overflow == 0 {
		mainAllocSet := make(map[string]bool, len(best.trunk.Allocated))
		for _, a := range best.trunk.Allocated {
			mainAllocSet[a] = true
		}
		postProt := make(map[string]bool, len(mainPref)+len(best.trunk.RemoteAllocated)+64)
		for p := range mainPref {
			postProt[p] = true
		}
		for _, r := range best.trunk.RemoteAllocated {
			postProt[r] = true
		}
		for _, k := range activeKeys {
			for _, id := range best.ws[k] {
				postProt[id] = true
			}
		}
		beforeLen := len(mainAllocSet)
		g.pruneDeadEndAttrLeaves(mainAllocSet, postProt, roots)
		if len(mainAllocSet) < beforeLen {
			newAlloc := sortedMapKeys(mainAllocSet)
			trCopy := *best.trunk
			trCopy.Allocated = newAlloc
			trCopy.TotalPoints = len(newAlloc)
			sc, maxS := scoreCandidate(&trCopy, best.ws)
			best = &wsCandidate{
				extraTerms: best.extraTerms,
				trunk:      &trCopy,
				connMain:   connectedMainOf(newAlloc),
				ws:         best.ws,
				score:      sc,
				maxSetPts:  maxS,
			}
		}
	}

	// Final invariant guard: verify 100% main connectivity, conditional satisfaction, and weapon-set attachment
	verifyCandidateIntegrity := func(cand *wsCandidate) bool {
		if cand == nil || cand.trunk == nil {
			return false
		}
		remMap := make(map[string]bool, len(cand.trunk.RemoteAllocated))
		for _, r := range cand.trunk.RemoteAllocated {
			remMap[r] = true
		}
		mainMap := make(map[string]bool, len(cand.trunk.Allocated))
		for _, a := range cand.trunk.Allocated {
			mainMap[a] = true
		}
		for _, a := range cand.trunk.Allocated {
			if !g.IsCondSatisfied(a, mainMap) {
				return false
			}
		}
		if len(mainMap) != len(cand.trunk.Allocated) {
			return false
		}
		for id := range mainPref {
			if !mainMap[id] {
				return false
			}
		}
		seen := cloneBoolMap(mainMap)
		for _, k := range allowedSetKeys {
			inSet := map[string]bool{}
			for _, id := range cand.ws[k] {
				if seen[id] || g.isGlobalOnlyNode(id) {
					return false
				}
				seen[id] = true
				inSet[id] = true
			}
			for id := range setTargets[k] {
				if !mainMap[id] && !inSet[id] {
					return false
				}
			}
		}
		conn := connectedMainOf(cand.trunk.Allocated)
		for _, a := range cand.trunk.Allocated {
			if !remMap[a] && !conn[a] {
				return false
			}
		}
		for _, k := range allowedSetKeys {
			list := cand.ws[k]
			if len(list) == 0 {
				continue
			}
			unionSet := cloneBoolMap(conn)
			wsMap := make(map[string]bool, len(list))
			for _, id := range list {
				wsMap[id] = true
				unionSet[id] = true
			}
			for _, id := range list {
				if !g.IsCondSatisfied(id, unionSet) {
					return false
				}
			}
			vis := cloneBoolMap(conn)
			q := sortedMapKeys(conn)
			for h := 0; h < len(q); h++ {
				u := q[h]
				for _, v := range g.Adj[u] {
					if wsMap[v] && !vis[v] {
						vis[v] = true
						q = append(q, v)
					}
				}
			}
			for _, id := range list {
				if !vis[id] {
					return false
				}
			}
		}
		return true
	}
	if !verifyCandidateIntegrity(best) {
		if repaired, errRep := evaluateTrunk(best.extraTerms); errRep == nil && verifyCandidateIntegrity(repaired) {
			best = repaired
		} else if seed0 != nil && verifyCandidateIntegrity(seed0) {
			best = seed0
		}
	}

	if !verifyCandidateIntegrity(best) {
		// A remote point is paid for but cannot anchor or overlap a branch.
		// Reconnect only the conflicting points. Each retry shrinks eligibility.
		blocked := map[string]bool{}
		for _, candidate := range []*wsCandidate{best, seed0} {
			if candidate == nil {
				continue
			}
			near := map[string]bool{}
			for _, list := range candidate.ws {
				for _, id := range list {
					near[id] = true
					for _, v := range g.Adj[id] {
						near[v] = true
					}
				}
			}
			for _, id := range candidate.trunk.RemoteAllocated {
				if near[id] {
					blocked[id] = true
				}
			}
		}
		var eligible []string
		for _, id := range req.RemoteEligible {
			if !blocked[id] {
				eligible = append(eligible, id)
			}
		}
		if len(eligible) >= len(req.RemoteEligible) {
			return nil, nil, ErrUnreachableTarget
		}
		req.RemoteEligible = eligible
		return g.solveWeaponSetsCore(ctx, req, onProgress)
	}
	if best.score.overflow > 0 {
		for _, k := range allowedSetKeys {
			if len(best.ws[k]) > budget {
				return nil, nil, fmt.Errorf(
					"%w: 武器組 %s 至少需要 %d 點專屬天賦，超出當前武器套裝上限 %d 點（請減少該組專屬偏愛或提升武器套裝點數上限）",
					ErrWeaponSetBudget, k, len(best.ws[k]), budget,
				)
			}
		}
	}

	added := best.score.effectivePts - initialEffective
	if req.KeepAllocated && added < 0 {
		added = 0
	}

	outWS := map[string][]string{
		"1": best.ws["1"],
		"2": best.ws["2"],
		"3": best.ws["3"],
	}
	for _, k := range []string{"1", "2", "3"} {
		if outWS[k] == nil {
			outWS[k] = []string{}
		}
	}

	jCnt := g.countJewelSockets(best.trunk.Allocated)
	res := &SolveResult{
		Allocated:          best.trunk.Allocated,
		WeaponSets:         outWS,
		RemoteAllocated:    best.trunk.RemoteAllocated,
		AddedPoints:        added,
		TotalPoints:        len(best.trunk.Allocated),
		EffectivePoints:    best.score.effectivePts,
		MaxWeaponSetPoints: best.maxSetPts,
		Exact:              false, // A proven trunk does not certify the joint assignment.
		ElapsedMs:          time.Since(t0).Milliseconds(),
		Mode:               "min_points",
		BaselinePoints:     len(best.trunk.Allocated),
		BaselineJewels:     jCnt,
		TotalJewels:        jCnt,
	}
	report("applying", 100)
	return res, lockedExclusive, nil
}
