package solver

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func assertValidWeaponSetSolution(
	t *testing.T,
	g *Graph,
	classID int,
	budget int,
	mainTargets []string,
	wsTargets map[string][]string,
	res *SolveResult,
) {
	t.Helper()
	startNode := g.ClassStart[classID]
	mainSet := make(map[string]bool, len(res.Allocated))
	for _, a := range res.Allocated {
		if a == startNode {
			t.Fatalf("startNode %s should not be in Allocated", startNode)
		}
		mainSet[a] = true
	}

	wsSets := map[string]map[string]bool{"1": {}, "2": {}, "3": {}}
	maxWS := 0
	for _, k := range []string{"1", "2", "3"} {
		list := res.WeaponSets[k]
		if len(list) > budget {
			t.Fatalf("weapon set %s exceeded budget: %d > %d", k, len(list), budget)
		}
		if len(list) > maxWS {
			maxWS = len(list)
		}
		for _, id := range list {
			if mainSet[id] {
				t.Fatalf("node %s overlaps between main tree and weapon set %s", id, k)
			}
			n := g.Nodes[id]
			if n == nil {
				t.Fatalf("unknown node %s in weapon set %s", id, k)
			}
			if n.Kind == "keystone" || n.Kind == "jewel" {
				t.Fatalf("global-only %s node %s illegally placed in weapon set %s", n.Kind, id, k)
			}
			wsSets[k][id] = true
		}
	}
	// Pairwise disjointness across weapon sets
	for _, pair := range [][2]string{{"1", "2"}, {"1", "3"}, {"2", "3"}} {
		ka, kb := pair[0], pair[1]
		for id := range wsSets[ka] {
			if wsSets[kb][id] {
				t.Fatalf("node %s overlaps between weapon set %s and weapon set %s", id, ka, kb)
			}
		}
	}

	if res.EffectivePoints != len(res.Allocated)+maxWS {
		t.Fatalf("EffectivePoints mismatch: got %d, want %d+%d=%d", res.EffectivePoints, len(res.Allocated), maxWS, len(res.Allocated)+maxWS)
	}

	// Main tree connectivity & conditional prerequisite satisfaction from startNode
	for _, a := range res.Allocated {
		if !g.IsCondSatisfied(a, mainSet) {
			t.Fatalf("main node %s violates unlock condition (unlock=%+v)", a, g.Nodes[a].Unlock)
		}
	}
	visMain := map[string]bool{startNode: true}
	q := []string{startNode}
	for len(q) > 0 {
		u := q[0]
		q = q[1:]
		for _, v := range g.Adj[u] {
			if mainSet[v] && !visMain[v] {
				visMain[v] = true
				q = append(q, v)
			}
		}
	}
	for _, a := range res.Allocated {
		if !visMain[a] {
			t.Fatalf("main node %s is disconnected from startNode %s", a, startNode)
		}
	}
	for _, mt := range mainTargets {
		if !mainSet[mt] {
			t.Fatalf("main target %s missing from Allocated", mt)
		}
	}

	// Per-weapon-set connectivity (M U W_k), conditional satisfaction, and strict target isolation
	for _, k := range []string{"1", "2", "3"} {
		unionSet := make(map[string]bool, len(visMain)+len(wsSets[k]))
		for m := range mainSet {
			unionSet[m] = true
		}
		for id := range wsSets[k] {
			unionSet[id] = true
		}
		for id := range wsSets[k] {
			if !g.IsCondSatisfied(id, unionSet) {
				t.Fatalf("weapon set %s node %s violates unlock condition (unlock=%+v)", k, id, g.Nodes[id].Unlock)
			}
		}
		vis := make(map[string]bool, len(visMain)+len(wsSets[k]))
		bq := make([]string, 0, len(visMain)+len(wsSets[k]))
		for m := range visMain {
			vis[m] = true
			bq = append(bq, m)
		}
		for len(bq) > 0 {
			u := bq[0]
			bq = bq[1:]
			for _, v := range g.Adj[u] {
				if wsSets[k][v] && !vis[v] {
					vis[v] = true
					bq = append(bq, v)
				}
			}
		}
		for id := range wsSets[k] {
			if !vis[id] {
				t.Fatalf("weapon set %s node %s is disconnected from main tree", k, id)
			}
		}
		for _, wt := range wsTargets[k] {
			if g.isGlobalOnlyNode(wt) {
				if !mainSet[wt] {
					t.Fatalf("global-only target %s from set %s should be promoted to main tree", wt, k)
				}
				continue
			}
			if !wsSets[k][wt] {
				t.Fatalf("exclusive set %s target %s missing from WeaponSets[%s] (inMain=%v)", k, wt, k, mainSet[wt])
			}
		}
	}
}

func TestWeaponSetsStrictIsolationAndSharedTrunkSynthetic(t *testing.T) {
	// Start "0" -> shared stem "1"-"2"-"3"-"4" (4 travel nodes) -> branches:
	//   Set I notable "10" via "4"-"5"-"10" (parallel bypass "0"-"20"-"21"-"22"-"23"-"24"-"5" costs 6)
	//   Set II notable "11" via "4"-"6"-"11"
	//   Jewel socket "99" attached to "2" (marked in Set I preferred -> must auto-promote to Main!)
	// With budget 3: neither Set I nor Set II could afford the 4-node stem alone, so "1"-"2"-"3"-"4" MUST promote
	// to Shared Main Trunk M (plus socket "99" = 5 main pts), while "5","10" stay strictly in Set I (2 pts) and
	// "6","11" stay strictly in Set II (2 pts) -> EffectivePoints = 5 + max(2, 2) = 7!
	raw := []byte(`{
		"version": "1.0",
		"maxPoints": 123,
		"classes": [{"id": 1, "startNode": "0"}],
		"nodes": {
			"0": {"id": "0", "kind": "start"},
			"1": {"id": "1", "kind": "small"},
			"2": {"id": "2", "kind": "small"},
			"3": {"id": "3", "kind": "small"},
			"4": {"id": "4", "kind": "small"},
			"5": {"id": "5", "kind": "small"},
			"6": {"id": "6", "kind": "small"},
			"10": {"id": "10", "kind": "notable"},
			"11": {"id": "11", "kind": "notable"},
			"20": {"id": "20", "kind": "small"},
			"21": {"id": "21", "kind": "small"},
			"22": {"id": "22", "kind": "small"},
			"23": {"id": "23", "kind": "small"},
			"24": {"id": "24", "kind": "small"},
			"99": {"id": "99", "kind": "jewel"}
		},
		"edges": [
			["0","1"],["1","2"],["2","3"],["3","4"],
			["2","99"],
			["4","5"],["5","10"],
			["4","6"],["6","11"],
			["0","20"],["20","21"],["21","22"],["22","23"],["23","24"],["24","5"]
		]
	}`)
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}
	wsPref := map[string][]string{
		"1": {"10", "99"},
		"2": {"11"},
	}
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:            1,
		KeepAllocated:      false,
		WeaponSetPreferred: wsPref,
		WeaponSetBudget:    3,
		MaxWeaponSets:      2,
	}, nil)
	if err != nil {
		t.Fatalf("Solve: %v", err)
	}
	assertValidWeaponSetSolution(t, g, 1, 3, []string{"99"}, wsPref, res)
	if res.EffectivePoints != 7 {
		t.Fatalf("expected optimal EffectivePoints=7 (5 main + max(2,2)), got %d (main=%v, ws=%v)", res.EffectivePoints, res.Allocated, res.WeaponSets)
	}
}

func TestKaBaAkhThreeWeaponSetsRealPoE2Benchmark(t *testing.T) {
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	raw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	// Real reference build KaBaAkh_CoW (Lv 94 Duelist · Master at Arms · Manifold Master 3x30 weapon sets, 118 manual effective points):
	mainTargets := []string{
		"18308", "19442", "20785", "23537", "2491", "27290", "32349", "36630", "37276", "43370",
		"46182", "46565", "51213", "5410", "55190", "55483", "59263", "59740", "60735", "61104", "63086", "9290",
	}
	wsPref := map[string][]string{
		"1": {"19337", "24753", "25619", "27108", "42177", "46060"},
		"2": {"13708", "18496", "18505", "2394", "25513", "33216", "41210", "44424", "44605", "47363"},
		"3": {"42813", "54998", "61197", "8810"},
	}

	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:            3,
		KeepAllocated:      false,
		Preferred:          mainTargets,
		WeaponSetPreferred: wsPref,
		WeaponSetBudget:    30,
		MaxWeaponSets:      3,
	}, nil)
	if err != nil {
		t.Fatalf("Solve KaBaAkh_CoW: %v", err)
	}

	assertValidWeaponSetSolution(t, g, 3, 30, mainTargets, wsPref, res)
	t.Logf(
		"KaBaAkh_CoW 3-Set Solve: EffectivePoints=%d (vs 118 manual PoB, saved %d pts!) | Main=%d | WS1=%d WS2=%d WS3=%d | Jewels=%d | Elapsed=%dms",
		res.EffectivePoints, 118-res.EffectivePoints,
		res.TotalPoints, len(res.WeaponSets["1"]), len(res.WeaponSets["2"]), len(res.WeaponSets["3"]),
		res.TotalJewels, res.ElapsedMs,
	)
	if res.EffectivePoints > 118 {
		t.Fatalf("expected EffectivePoints <= 118 manual reference, got %d", res.EffectivePoints)
	}
}

func TestWeaponSetsNeverTraverseLockedConditionalBridge(t *testing.T) {
	// Regression test for user screenshot: when a conditional hidden passive sits on a shorter geometric shortcut
	// between main trunk and Weapon Set I / II targets (both synthetic & real PoE2 Duelist #55483 決戰宗師 / #51850 叛徒之路 area)
	// WITHOUT its prerequisite gates allocated, incremental trunk stems & branch routing MUST NEVER step across the locked
	// conditional passive (which would get pruned on tree reconciliation and strand floating red/green branches).
	raw := []byte(`{
		"version": "1.0",
		"maxPoints": 123,
		"classes": [{"id": 3, "startNode": "0"}],
		"nodes": {
			"0": {"id": "0", "kind": "start"},
			"1": {"id": "1", "kind": "small"},
			"2": {"id": "2", "kind": "small"},
			"99": {"id": "99", "kind": "notable", "condHidden": true, "unlock": {"nodes": ["80", "81"]}},
			"80": {"id": "80", "kind": "notable"},
			"81": {"id": "81", "kind": "notable"},
			"3": {"id": "3", "kind": "small"},
			"4": {"id": "4", "kind": "small"},
			"10": {"id": "10", "kind": "notable"},
			"11": {"id": "11", "kind": "notable"},
			"20": {"id": "20", "kind": "small"},
			"21": {"id": "21", "kind": "small"},
			"22": {"id": "22", "kind": "small"},
			"23": {"id": "23", "kind": "small"},
			"24": {"id": "24", "kind": "small"}
		},
		"edges": [
			["0","1"],["1","2"],["2","99"],["99","3"],["3","4"],
			["4","10"],["4","11"],
			["1","80"],["1","81"],
			["0","20"],["20","21"],["21","22"],["22","23"],["23","24"],["24","3"]
		]
	}`)
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}
	// Budget=3 forces shared corridor promotion to reach "4", while "99" is a 3-hop locked shortcut vs 6-hop legal corridor "20..24->3".
	wsPref := map[string][]string{
		"1": {"10"},
		"2": {"11"},
	}
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:            3,
		KeepAllocated:      false,
		WeaponSetPreferred: wsPref,
		WeaponSetBudget:    3,
		MaxWeaponSets:      3,
	}, nil)
	if err != nil {
		t.Fatalf("Solve synthetic locked bridge: %v", err)
	}
	assertValidWeaponSetSolution(t, g, 3, 3, nil, wsPref, res)
	for _, a := range res.Allocated {
		if a == "99" {
			t.Fatalf("locked conditional bridge 99 illegally traversed by main trunk: %v", res.Allocated)
		}
	}

	// Real PoE2 tree_1_0.json test in Duelist bottom-right quadrant with 0 Main Preferred and Weapon Set I/II/III targets
	// near conditional hidden clusters (#55483 決戰宗師, #51850 叛徒之路, #22247 汙穢鮮血之罈) WITHOUT unlocking their gates!
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	treeRaw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	realG, err := LoadGraph(treeRaw)
	if err != nil {
		t.Fatalf("LoadGraph real: %v", err)
	}
	realWSPref := map[string][]string{
		"1": {"19337", "24753", "27108"},
		"2": {"44605", "47363", "18496"},
		"3": {"42813", "61197"},
	}
	realRes, err := realG.Solve(context.Background(), SolveRequest{
		ClassID:            3,
		KeepAllocated:      false,
		WeaponSetPreferred: realWSPref,
		WeaponSetBudget:    30,
		MaxWeaponSets:      3,
	}, nil)
	if err != nil {
		t.Fatalf("Solve real Duelist 0-main-pref 3-weapon-sets: %v", err)
	}
	assertValidWeaponSetSolution(t, realG, 3, 30, nil, realWSPref, realRes)
}

func TestMercenaryExclusiveSideBranchesStatAffinityAndDeadEndAttrPruning(t *testing.T) {
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	treeRaw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(treeRaw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	mainTargets := []string{"2814"} // 工匠之焰
	wsPref := map[string][]string{
		"1": {"11037", "29514", "48429", "354", "21077", "55817", "20397", "38570", "8810"},
		"2": {"64326", "55449", "62310", "54148", "14343", "12245"},
	}

	// 1. Fresh solve: verify exclusive side-branch assignment (Fix 2) + Faster Ignites affinity (Fix 3)
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:            9,
		KeepAllocated:      false,
		Preferred:          mainTargets,
		WeaponSetPreferred: wsPref,
		WeaponSetBudget:    24,
		MaxWeaponSets:      2,
	}, nil)
	if err != nil {
		t.Fatalf("Solve fresh Mercenary build: %v", err)
	}
	assertValidWeaponSetSolution(t, g, 9, 24, mainTargets, wsPref, res)
	if res.EffectivePoints != 47 {
		t.Fatalf("expected optimal EffectivePoints=47, got %d (main=%d, ws1=%d, ws2=%d)",
			res.EffectivePoints, len(res.Allocated), len(res.WeaponSets["1"]), len(res.WeaponSets["2"]))
	}

	ws1Set := make(map[string]bool, len(res.WeaponSets["1"]))
	for _, id := range res.WeaponSets["1"] {
		ws1Set[id] = true
	}
	for _, wantInWS1 := range []string{"14572", "52274", "3109", "17867", "36522"} {
		if !ws1Set[wantInWS1] {
			t.Fatalf("expected Set I exclusive side-branch node %s to be in WeaponSets[1], got main=%v ws1=%v",
				wantInWS1, res.Allocated, res.WeaponSets["1"])
		}
	}

	ws2Set := make(map[string]bool, len(res.WeaponSets["2"]))
	for _, id := range res.WeaponSets["2"] {
		ws2Set[id] = true
	}
	if !ws2Set["36325"] {
		t.Fatalf("expected 更快點燃 (36325) in WeaponSets[2] via stat affinity, got ws2=%v", res.WeaponSets["2"])
	}
	if ws2Set["9796"] {
		t.Fatalf("did not expect 易燃幅度 (9796) when 更快點燃 (36325) is equal-point higher affinity, got ws2=%v", res.WeaponSets["2"])
	}

	// 2. KeepAllocated=true with stale 2-node dead-end +5 Attribute stub (58109 -> 14340): MUST be pruned (Fix 1)!
	staleAlloc := append(append([]string{}, res.Allocated...), "58109", "14340")
	resKeep, err := g.Solve(context.Background(), SolveRequest{
		ClassID:            9,
		KeepAllocated:      true,
		Allocated:          staleAlloc,
		Preferred:          mainTargets,
		WeaponSets:         res.WeaponSets,
		WeaponSetPreferred: wsPref,
		WeaponSetBudget:    24,
		MaxWeaponSets:      2,
	}, nil)
	if err != nil {
		t.Fatalf("Solve KeepAllocated with dead-end attr tail: %v", err)
	}
	assertValidWeaponSetSolution(t, g, 9, 24, mainTargets, wsPref, resKeep)
	for _, a := range resKeep.Allocated {
		if a == "58109" || a == "14340" {
			t.Fatalf("dead-end +5 Attribute stub node %s was not pruned under KeepAllocated=true: %v", a, resKeep.Allocated)
		}
	}
}
