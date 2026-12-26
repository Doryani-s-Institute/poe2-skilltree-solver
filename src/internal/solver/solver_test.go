package solver

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"testing"
)

func TestYJunctionNoDoubleCounting(t *testing.T) {
	// Synthetic Y-junction graph:
	// start "0" -- "1" (hub)
	// "1" -- "2" (preferred A)
	// "1" -- "3" (preferred B)
	// Also longer detour "0" -- "4" -- "5" -- "2" and "2" -- "6" -- "7" -- "3"
	raw := []byte(`{
		"version": "1.0",
		"maxPoints": 123,
		"classes": [{"id": 1, "startNode": "0"}],
		"nodes": {
			"0": {"id": "0", "kind": "start"},
			"1": {"id": "1", "kind": "small"},
			"2": {"id": "2", "kind": "notable"},
			"3": {"id": "3", "kind": "notable"},
			"4": {"id": "4", "kind": "small"},
			"5": {"id": "5", "kind": "small"},
			"6": {"id": "6", "kind": "small"},
			"7": {"id": "7", "kind": "small"}
		},
		"edges": [
			["0", "1"], ["1", "2"], ["1", "3"],
			["0", "4"], ["4", "5"], ["5", "2"],
			["2", "6"], ["6", "7"], ["7", "3"]
		]
	}`)
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:       1,
		KeepAllocated: false,
		Preferred:     []string{"2", "3"},
	}, nil)
	if err != nil {
		t.Fatalf("Solve: %v", err)
	}
	if !res.Exact || res.TotalPoints != 3 || res.AddedPoints != 3 {
		t.Fatalf("expected exact 3 points {1,2,3}, got exact=%v total=%d alloc=%v", res.Exact, res.TotalPoints, res.Allocated)
	}
}

func TestRealPoE2Tree10Solve(t *testing.T) {
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	raw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	// Pick Keystones and Jewel Sockets across the PoE2 1.0 tree for Witch (class 1) and Duelist (class 3)
	var keystones, jewels []string
	for nid, n := range g.Nodes {
		if n.RefOnly || n.Oracle {
			continue
		}
		if n.Kind == "keystone" {
			keystones = append(keystones, nid)
		} else if n.Kind == "jewel" {
			jewels = append(jewels, nid)
		}
	}
	if len(keystones) < 10 || len(jewels) < 20 {
		t.Fatalf("unexpected counts: ks=%d jewels=%d", len(keystones), len(jewels))
	}

	sort.Strings(keystones)
	sort.Strings(jewels)
	// 1. Exact 6-terminal test for Witch (class 1)
	pref6 := append([]string{}, keystones[:4]...)
	pref6 = append(pref6, jewels[:2]...)
	res6, err := g.Solve(context.Background(), SolveRequest{
		ClassID:       1,
		KeepAllocated: false,
		Preferred:     pref6,
	}, nil)
	if err != nil {
		t.Fatalf("Solve 6 terminals: %v", err)
	}
	t.Logf("Witch 6-terminal solve: exact=%v total=%d elapsed=%dms", res6.Exact, res6.TotalPoints, res6.ElapsedMs)
	if res6.TotalPoints < len(pref6) {
		t.Fatalf("invalid point count %d", res6.TotalPoints)
	}

	// Verify connectivity of res6.Allocated + startNode
	verifyConnected(t, g, 1, false, res6.Allocated, pref6)

	// 2. Large 24-terminal solve for Duelist (class 3, new in PoE2 1.0!)
	pref24 := append([]string{}, keystones[:8]...)
	pref24 = append(pref24, jewels[:16]...)
	res24, err := g.Solve(context.Background(), SolveRequest{
		ClassID:       3,
		KeepAllocated: false,
		Preferred:     pref24,
		PointCap:      len(g.Nodes), // Connectivity stress test, independent of the playable budget.
	}, nil)
	if err != nil {
		t.Fatalf("Solve 24 terminals: %v", err)
	}
	t.Logf("Duelist 24-terminal solve: exact=%v total=%d elapsed=%dms", res24.Exact, res24.TotalPoints, res24.ElapsedMs)
	verifyConnected(t, g, 3, false, res24.Allocated, pref24)

	// 3. KeepAllocated = true preserves existing allocation and adds 0 when already covered
	resKeep, err := g.Solve(context.Background(), SolveRequest{
		ClassID:       3,
		KeepAllocated: true,
		Allocated:     res24.Allocated,
		Preferred:     pref24[:10],
		PointCap:      len(g.Nodes),
	}, nil)
	if err != nil {
		t.Fatalf("Solve keep: %v", err)
	}
	if resKeep.AddedPoints != 0 || resKeep.TotalPoints != res24.TotalPoints {
		t.Fatalf("expected 0 added points, got added=%d total=%d", resKeep.AddedPoints, resKeep.TotalPoints)
	}
}

func verifyConnected(t *testing.T, g *Graph, classID int, allowOracle bool, allocated []string, preferred []string) {
	t.Helper()
	startNode := g.ClassStart[classID]
	set := map[string]bool{startNode: true}
	for _, a := range allocated {
		if !g.IsNodeAllowed(a, startNode, allowOracle) {
			t.Fatalf("disallowed node %s in solution", a)
		}
		set[a] = true
	}
	for _, a := range allocated {
		if !g.IsCondSatisfied(a, set) {
			t.Fatalf("conditional hidden node %s allocated without all prerequisite gate nodes! unlock=%+v", a, g.Nodes[a].Unlock)
		}
	}
	for _, p := range preferred {
		if !set[p] {
			t.Fatalf("preferred node %s missing from solution", p)
		}
	}
	vis := map[string]bool{startNode: true}
	q := []string{startNode}
	for len(q) > 0 {
		u := q[0]
		q = q[1:]
		for _, v := range g.Adj[u] {
			if set[v] && !vis[v] {
				vis[v] = true
				q = append(q, v)
			}
		}
	}
	if len(vis) != len(set) {
		t.Fatalf("solution not connected! reached %d of %d", len(vis), len(set))
	}
}

func TestEuclideanHighwayTieBreaking(t *testing.T) {
	// Two 3-point paths from "0" (0,0) to "3" (600,0):
	//   Zig-zag path via "10" (300, 1200) -> ID "10" < "20" alphabetically, but huge detour!
	//   Straight highway path via "20" (300, 0) -> straight line!
	raw := []byte(`{
		"version": "1.0",
		"maxPoints": 123,
		"classes": [{"id": 1, "startNode": "0"}],
		"nodes": {
			"0":  {"id": "0",  "x": 0,   "y": 0,    "kind": "start"},
			"10": {"id": "10", "x": 300, "y": 1200, "kind": "small"},
			"20": {"id": "20", "x": 300, "y": 0,    "kind": "small"},
			"3":  {"id": "3",  "x": 600, "y": 0,    "kind": "notable"}
		},
		"edges": [
			["0", "10"], ["10", "3"],
			["0", "20"], ["20", "3"]
		]
	}`)
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}
	sp, err := g.ShortestPath(1, false, nil, "3")
	if err != nil {
		t.Fatalf("ShortestPath: %v", err)
	}
	if len(sp) != 2 || sp[0] != "20" || sp[1] != "3" {
		t.Fatalf("expected straight highway [20 3], got %v", sp)
	}
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:   1,
		Preferred: []string{"3"},
	}, nil)
	if err != nil {
		t.Fatalf("Solve: %v", err)
	}
	if res.TotalPoints != 2 || res.Allocated[0] != "20" || res.Allocated[1] != "3" {
		t.Fatalf("expected [20 3], got %v", res.Allocated)
	}
}

func TestRemoteAllocationExactness(t *testing.T) {
	// Graph:
	//   0 -- 1 -- 2 -- 3 (normal terminal)
	//   0 -- 4 -- 5 -- 3 (parallel equal-length highway where "5" is RemoteEligible & Preferred!)
	//   Plus distant cluster 3 -- 6 -- 7 -- 8 -- 9 ("9" is RemoteEligible & Preferred, 4 steps away!)
	// Optimal solution MUST:
	//   - Route 0 -> 4 -> 5 -> 3 (3 points, sweeping through "5" for 0 extra points!)
	//   - Allocate "9" remotely (1 point, NOT spending 4 points 6..9!)
	//   Total = 4 points, RemoteAllocated = ["9"].
	raw := []byte(`{
		"version": "1.0",
		"maxPoints": 123,
		"classes": [{"id": 1, "startNode": "0"}],
		"nodes": {
			"0": {"id": "0", "x": 0,    "y": 0,   "kind": "start"},
			"1": {"id": "1", "x": 100,  "y": -20, "kind": "small"},
			"2": {"id": "2", "x": 200,  "y": -20, "kind": "small"},
			"3": {"id": "3", "x": 300,  "y": 0,   "kind": "notable"},
			"4": {"id": "4", "x": 100,  "y": 30,  "kind": "small"},
			"5": {"id": "5", "x": 200,  "y": 30,  "kind": "notable"},
			"6": {"id": "6", "x": 500,  "y": 0,   "kind": "small"},
			"7": {"id": "7", "x": 700,  "y": 0,   "kind": "small"},
			"8": {"id": "8", "x": 900,  "y": 0,   "kind": "small"},
			"9": {"id": "9", "x": 1100, "y": 0,   "kind": "notable"}
		},
		"edges": [
			["0", "1"], ["1", "2"], ["2", "3"],
			["0", "4"], ["4", "5"], ["5", "3"],
			["3", "6"], ["6", "7"], ["7", "8"], ["8", "9"]
		]
	}`)
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:        1,
		Preferred:      []string{"3", "5", "9"},
		RemoteEligible: []string{"5", "9"},
	}, nil)
	if err != nil {
		t.Fatalf("Solve: %v", err)
	}
	if res.TotalPoints != 4 {
		t.Fatalf("expected 4 total points ({3,4,5} connected + {9} remote), got %d: alloc=%v remote=%v", res.TotalPoints, res.Allocated, res.RemoteAllocated)
	}
	if len(res.RemoteAllocated) != 1 || res.RemoteAllocated[0] != "9" {
		t.Fatalf("expected RemoteAllocated=[9], got %v", res.RemoteAllocated)
	}
}

func TestMaxJewelsModeOnRealTree(t *testing.T) {
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	raw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	// Deterministically pick 5 non-jewel Keystones across Witch/Monk/Sorceress region
	var ks []string
	for nid, n := range g.Nodes {
		if !n.RefOnly && !n.Oracle && n.Kind == "keystone" && n.Y < 0 {
			ks = append(ks, nid)
		}
	}
	sort.Strings(ks)
	if len(ks) < 5 {
		t.Fatalf("expected >=5 north keystones, got %d", len(ks))
	}
	pref := ks[:5]

	minRes, err := g.Solve(context.Background(), SolveRequest{
		ClassID:   1,
		Mode:      "min_points",
		Preferred: pref,
	}, nil)
	if err != nil {
		t.Fatalf("Solve min_points: %v", err)
	}

	for _, maxExtra := range []int{4, 5} {
		jwlRes, err := g.Solve(context.Background(), SolveRequest{
			ClassID:          1,
			Mode:             "max_jewels",
			MaxExtraPerJewel: maxExtra,
			PointCap:         123,
			Preferred:        pref,
		}, nil)
		if err != nil {
			t.Fatalf("Solve max_jewels(B=%d): %v", maxExtra, err)
		}

		t.Logf(
			"Witch 5-Keystone comparison (B=%d): min_points=(%d pts, %d jewels) vs max_jewels=(%d pts, %d jewels, gained=%v, elapsed=%dms)",
			maxExtra,
			minRes.TotalPoints, minRes.TotalJewels,
			jwlRes.TotalPoints, jwlRes.TotalJewels, jwlRes.GainedJewels, jwlRes.ElapsedMs,
		)

		verifyConnected(t, g, 1, false, jwlRes.Allocated, pref)
		if jwlRes.TotalJewels <= minRes.TotalJewels {
			t.Fatalf("B=%d: expected max_jewels to find strictly more jewel sockets than min_points (%d vs %d)", maxExtra, jwlRes.TotalJewels, minRes.TotalJewels)
		}
		extraPts := jwlRes.TotalPoints - minRes.TotalPoints
		extraJwls := jwlRes.TotalJewels - minRes.TotalJewels
		if extraPts > extraJwls*maxExtra {
			t.Fatalf("B=%d: expected extraPts (%d) <= %d * extraJwls (%d)", maxExtra, extraPts, maxExtra, extraJwls)
		}
	}

	// Case 2: Realistic build with cluster Notables should also harvest nearby sockets at tight B=2..3!
	notableBuild := append([]string{}, pref[:3]...)
	notableBuild = append(notableBuild, "42981", "26107", "7782") // Notables inside/near clusters
	minN, err := g.Solve(context.Background(), SolveRequest{
		ClassID:   1,
		Mode:      "min_points",
		Preferred: notableBuild,
	}, nil)
	if err != nil {
		t.Fatalf("Solve notableBuild min_points: %v", err)
	}
	jwlN, err := g.Solve(context.Background(), SolveRequest{
		ClassID:          1,
		Mode:             "max_jewels",
		MaxExtraPerJewel: 2,
		PointCap:         123,
		Preferred:        notableBuild,
	}, nil)
	if err != nil {
		t.Fatalf("Solve notableBuild max_jewels(B=2): %v", err)
	}
	t.Logf(
		"Witch Notable+Keystone build (B=2): min_points=(%d pts, %d jewels) vs max_jewels=(%d pts, %d jewels, gained=%v, elapsed=%dms)",
		minN.TotalPoints, minN.TotalJewels,
		jwlN.TotalPoints, jwlN.TotalJewels, jwlN.GainedJewels, jwlN.ElapsedMs,
	)
	verifyConnected(t, g, 1, false, jwlN.Allocated, notableBuild)
	if jwlN.TotalJewels <= minN.TotalJewels {
		t.Fatalf("Notable build B=2: expected max_jewels > min_points (%d vs %d)", jwlN.TotalJewels, minN.TotalJewels)
	}
	if jwlN.TotalPoints-minN.TotalPoints > (jwlN.TotalJewels-minN.TotalJewels)*2 {
		t.Fatalf("Notable build B=2 exceeded marginal budget")
	}
}

func TestConditionalHiddenPassivesPoE2Tree10(t *testing.T) {
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	raw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	// 1. 3-Gate Main-Tree Hidden Notable: #48549 日月祝福 (Aspect of the Sisters) on non-Druid class (Ranger=2, AllowOracle=false)
	// Must automatically allocate all 3 Goddess Notables (#24344, #29530, #53835) + #48549!
	resSisters, err := g.Solve(context.Background(), SolveRequest{
		ClassID:     2,
		AllowOracle: false,
		Preferred:   []string{"48549"},
	}, nil)
	if err != nil {
		t.Fatalf("Solve #48549 Aspect of the Sisters: %v", err)
	}
	verifyConnected(t, g, 2, false, resSisters.Allocated, []string{"48549", "24344", "29530", "53835"})
	t.Logf("Aspect of the Sisters (#48549) auto-prereq solve: %d pts, exact=%v", resSisters.TotalPoints, resSisters.Exact)

	// 2. 2-Stage Transitive Chained Hidden Cluster: #49819 沉默誡律 -> #10451 兄弟會的教誨 -> #20677 兄弟會的誓言
	resChain, err := g.Solve(context.Background(), SolveRequest{
		ClassID:     10, // Monk
		AllowOracle: false,
		Preferred:   []string{"49819"},
	}, nil)
	if err != nil {
		t.Fatalf("Solve #49819 Commandments of Silence 2-stage chain: %v", err)
	}
	verifyConnected(t, g, 10, false, resChain.Allocated, []string{"49819", "10451", "20677"})
	t.Logf("2-Stage Brotherhood (#20677 -> #10451 -> #49819) solve: %d pts, exact=%v", resChain.TotalPoints, resChain.Exact)

	// 3. Locked Bridge Guard on #55483 決戰宗師 (bridges #40318 <-> S36 #20785; requires #23537 + #43370):
	// Routing to both #40318 and #20785 WITHOUT #23537/#43370 MUST NOT shortcut through locked #55483!
	resGuard, err := g.Solve(context.Background(), SolveRequest{
		ClassID:     3, // Duelist
		AllowOracle: false,
		Preferred:   []string{"40318", "20785"},
	}, nil)
	if err != nil {
		t.Fatalf("Solve #40318 + S36 (#20785) guard test: %v", err)
	}
	verifyConnected(t, g, 3, false, resGuard.Allocated, []string{"40318", "20785"})
	for _, a := range resGuard.Allocated {
		if a == "55483" {
			t.Fatalf("ILLEGAL SHORTCUT: solver traversed locked #55483 Master of the Arena without #23537 & #43370!")
		}
	}
	// ShortestPath from #40318 to S36 (#20785) without gates must also NOT step through #55483:
	sp, err := g.ShortestPath(3, false, resGuard.Allocated[:0], "20785")
	if err != nil {
		t.Fatalf("ShortestPath to S36: %v", err)
	}
	for _, step := range sp {
		if step == "55483" {
			t.Fatalf("ShortestPath illegally traversed locked #55483!")
		}
	}
	// ShortestPath directly to locked #55483 when gates are unallocated must return ErrUnreachableTarget:
	if _, err := g.ShortestPath(3, false, nil, "55483"); err == nil {
		t.Fatalf("expected ShortestPath to locked #55483 without gates to fail, but succeeded")
	}

	// 4. Verify ALL 9 Main-Tree Conditional Hidden Notables solve cleanly on non-Druid class (AllowOracle=false):
	allNine := []string{"22247", "55483", "51850", "60267", "48549", "27512", "42078", "10451", "49819"}
	for _, hid := range allNine {
		r, err := g.Solve(context.Background(), SolveRequest{
			ClassID:     3,
			AllowOracle: false,
			Preferred:   []string{hid},
		}, nil)
		if err != nil {
			t.Fatalf("Solve conditional hidden notable %s failed: %v", hid, err)
		}
		verifyConnected(t, g, 3, false, r.Allocated, []string{hid})
	}

	// 5. Verify PoE2 1.0.0c Greatsword (宏偉巨劍 Group 528) bug fix: jump edge #58815 <-> #37084 is REMOVED,
	// so reaching S37 (#24912) from #37258 MUST traverse all 3 blade smalls (#58815 -> #29997 -> #30636 -> #57292 -> #37084 -> #10048 -> #24912 = 7 pts!):
	for _, nb := range g.Adj["58815"] {
		if nb == "37084" {
			t.Fatalf("Patched 1.0.0c Greatsword skip-node bug edge #58815 <-> #37084 must NOT exist in graph!")
		}
	}
	for _, nb := range g.Adj["37084"] {
		if nb == "58815" {
			t.Fatalf("Patched 1.0.0c Greatsword skip-node bug edge #37084 <-> #58815 must NOT exist in graph!")
		}
	}
	rBase37258, err := g.Solve(context.Background(), SolveRequest{ClassID: 3, Preferred: []string{"37258"}}, nil)
	if err != nil {
		t.Fatalf("Solve #37258: %v", err)
	}
	rSwordS37, err := g.Solve(context.Background(), SolveRequest{ClassID: 3, KeepAllocated: true, Allocated: rBase37258.Allocated, Preferred: []string{"24912"}}, nil)
	if err != nil {
		t.Fatalf("Solve #37258 -> S37 (#24912): %v", err)
	}
	if rSwordS37.AddedPoints != 7 {
		t.Fatalf("Expected Greatsword blade path #58815 -> #29997 -> #30636 -> #57292 -> #37084 -> #10048 -> #24912 to add exact 7 pts from #37258 after 1.0.0c fix, got %d", rSwordS37.AddedPoints)
	}
	t.Logf("Greatsword 1.0.0c fix verified (#58815 <-> #37084 removed): #37258 -> S37 adds exact %d pts through full blade!", rSwordS37.AddedPoints)

	// 6. Verify Secondary Start Jump (Ranger Pathfinder #16433 道路探求者 -> Sorceress start "54447"):
	rSingleStart, err := g.Solve(context.Background(), SolveRequest{
		ClassID:   2,                 // Ranger (bottom-right)
		Preferred: []string{"54447"}, // invalid as preferred if root, pick a Sorceress entry neighbor!
	}, nil)
	_ = rSingleStart
	sorcStart := g.ClassStart[7] // "54447"
	sorcEntry := g.Adj[sorcStart][0]
	rNoJump, err := g.Solve(context.Background(), SolveRequest{ClassID: 2, Preferred: []string{sorcEntry}}, nil)
	if err != nil {
		t.Fatalf("Solve Ranger -> sorcEntry without jump: %v", err)
	}
	rWithJump, err := g.Solve(context.Background(), SolveRequest{
		ClassID:         2,
		ExtraStartNodes: []string{sorcStart},
		Preferred:       []string{sorcEntry},
	}, nil)
	if err != nil {
		t.Fatalf("Solve Ranger -> sorcEntry with Path Seeker ExtraStartNodes: %v", err)
	}
	if rWithJump.TotalPoints != 1 || rNoJump.TotalPoints < 12 {
		t.Fatalf("Expected Path Seeker secondary start to reach sorcEntry in 1 pt (vs %d without jump), got %d", rNoJump.TotalPoints, rWithJump.TotalPoints)
	}
	t.Logf("Path Seeker / Split Personality secondary start verified: %d pt vs %d pts without jump!", rWithJump.TotalPoints, rNoJump.TotalPoints)

	// 7. Verify Bow Cluster S21 (#36634) 0-extra-point swap between #60764 (羽毛箭羽) & #11526 (狙擊手)
	// and post-tighten multi-hop harvest across all variations on Monk (classId=9):
	bowPref := []string{"32664", "47994", "60764", "11526", "58817"}
	for v := 0; v < 4; v++ {
		rBow, err := g.Solve(context.Background(), SolveRequest{
			ClassID:          9,
			Mode:             "max_jewels",
			MaxExtraPerJewel: 6,
			Variation:        v,
			Preferred:        bowPref,
		}, nil)
		if err != nil {
			t.Fatalf("Solve Monk bow S21 (var=%d) failed: %v", v, err)
		}
		allocSet := make(map[string]bool, len(rBow.Allocated))
		for _, a := range rBow.Allocated {
			allocSet[a] = true
		}
		if !allocSet["36634"] {
			t.Fatalf("Expected S21 (#36634) at bow bottom-right to be allocated in max_jewels (var=%d, pts=%d, jewels=%d)", v, rBow.TotalPoints, rBow.TotalJewels)
		}
		if allocSet["328"] && allocSet["38993"] {
			t.Fatalf("Expected 0-extra-point swap in bow cluster (routing via #36634 instead of keeping both #328 and #38993 redundant smalls), var=%d", v)
		}
		t.Logf("Monk Bow S21 (var=%d) verified: pts=%d jewels=%d (S21 #36634 allocated at 0 extra points!)", v, rBow.TotalPoints, rBow.TotalJewels)
	}
}

func TestLargeBlockKeyPathExchange(t *testing.T) {
	// Regression test for >12 terminals on Ranger (classId=2) where greedy + winSize=9 LNS
	// previously locked the 3-point upper bridge (16460 -> 24825 -> 29479 -> 50469 -> 32701)
	// even though 60505 (on the way to 50884 原始震擊) already connects to 32701 in 2 points (65009 -> 29517).
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	raw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	var upperNotables []string
	for nid, n := range g.Nodes {
		if n.RefOnly || n.Oracle || n.CondHidden || n.Unlock != nil {
			continue
		}
		if n.Kind == "notable" && n.X >= 3500 && n.X <= 8500 && n.Y >= -5500 && n.Y <= -400 {
			upperNotables = append(upperNotables, nid)
		}
	}
	sort.Strings(upperNotables)
	if len(upperNotables) < 14 {
		t.Fatalf("expected >=14 upper notables, got %d", len(upperNotables))
	}

	pref := append([]string{"28992", "50884", "12611", "31683"}, upperNotables[:14]...)
	res, err := g.Solve(context.Background(), SolveRequest{
		ClassID:   2, // Ranger
		Preferred: pref,
	}, nil)
	if err != nil {
		t.Fatalf("Solve Ranger 18-terminal regression: %v", err)
	}
	verifyConnected(t, g, 2, false, res.Allocated, pref)

	allocSet := make(map[string]bool, len(res.Allocated))
	for _, a := range res.Allocated {
		allocSet[a] = true
	}
	if allocSet["24825"] && allocSet["29479"] && allocSet["50469"] {
		t.Fatalf("Key-Path Exchange failed: still used 3-pt bridge {24825, 29479, 50469} instead of 2-pt shortcut {65009, 29517}! total=%d", res.TotalPoints)
	}
	if !allocSet["65009"] || !allocSet["29517"] {
		t.Logf("Note: solved with total=%d without {24825,29479,50469}; 65009=%v 29517=%v", res.TotalPoints, allocSet["65009"], allocSet["29517"])
	}
	t.Logf("Ranger 18-terminal Key-Path Exchange verified: total=%d elapsed=%dms (65009=%v, 29517=%v, old3pt=%v)",
		res.TotalPoints, res.ElapsedMs, allocSet["65009"], allocSet["29517"], allocSet["24825"] && allocSet["29479"] && allocSet["50469"])
}

func TestKeyVertexRelocationAndCostAwarePrune(t *testing.T) {
	// 1. Test cost-aware pruneRedundantSteiner on a 4-cycle:
	// 0 (root) -- 1 (cheap jewel socket, cost 996000) -- 3 (terminal)
	// 0 (root) -- 2 (normal small, cost 1000000)      -- 3 (terminal)
	// With both 1 and 2 selected, cost-aware pruning MUST drop 2 (expensive) and keep 1 (jewel socket),
	// even though 1 has a smaller index than 2!
	adj4 := [][]int{
		{1, 2},
		{0, 3},
		{0, 3},
		{1, 2},
	}
	sel4 := []bool{true, true, true, true}
	term4 := []bool{true, false, false, true}
	cost4 := []int64{0, PointUnit - 4000, PointUnit, PointUnit}
	pruned := pruneRedundantSteiner(0, sel4, term4, adj4, cost4)
	if !pruned[1] || pruned[2] {
		t.Fatalf("expected cost-aware prune to keep cheap node 1 and drop expensive node 2, got %v", pruned)
	}

	// 2. Test optimizeKeyVertexRelocation on a 3-star hub:
	// Terminals: 0 (root), 1, 2.
	// Old suboptimal hub: 3 connected via 2-step chains to 0,1,2:
	//   0 - 4 - 3, 1 - 5 - 3, 2 - 6 - 3 (total 4 Steiner nodes: 3,4,5,6)
	// Better hub: 7 directly connected to 0, 1, 2 (total 1 Steiner node: 7, saving 3 points!)
	adj8 := [][]int{
		{4, 7},    // 0
		{5, 7},    // 1
		{6, 7},    // 2
		{4, 5, 6}, // 3 (old degree-3 hub)
		{0, 3},    // 4
		{1, 3},    // 5
		{2, 3},    // 6
		{0, 1, 2}, // 7 (optimal hub)
	}
	sel8 := []bool{true, true, true, true, true, true, true, false}
	term8 := []bool{true, true, true, false, false, false, false, false}
	cost8 := []int64{0, PointUnit, PointUnit, PointUnit, PointUnit, PointUnit, PointUnit, PointUnit}
	unitTie := func(a, b int) int64 { return 10 }

	reloc := optimizeKeyVertexRelocation(0, sel8, term8, adj8, cost8, unitTie)
	if !reloc[7] || reloc[3] || reloc[4] || reloc[5] || reloc[6] {
		t.Fatalf("expected 3-star hub relocation to swap {3,4,5,6} -> {7}, got %v", reloc)
	}
}

func TestEdgeCasesDeterminismAndInvalidInputs(t *testing.T) {
	jsonPath := filepath.Join("..", "..", "frontend", "assets", "tree_1_0.json")
	raw, err := os.ReadFile(jsonPath)
	if err != nil {
		t.Fatalf("read tree_1_0.json: %v", err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatalf("LoadGraph: %v", err)
	}

	// 1. Invalid class ID -> ErrInvalidClass
	if _, err := g.Solve(context.Background(), SolveRequest{ClassID: 999, Preferred: []string{"2814"}}, nil); err == nil {
		t.Fatalf("expected error for invalid classId 999")
	}

	// 2. Unreachable Oracle node with AllowOracle=false -> ErrUnreachableTarget
	oracleNode := ""
	refOnlyNode := ""
	for _, nid := range g.NodeList {
		n := g.Nodes[nid]
		if n.Oracle && oracleNode == "" {
			oracleNode = nid
		}
		if n.RefOnly && refOnlyNode == "" {
			refOnlyNode = nid
		}
	}
	if oracleNode != "" {
		if _, err := g.Solve(context.Background(), SolveRequest{ClassID: 9, AllowOracle: false, Preferred: []string{oracleNode}}, nil); err == nil {
			t.Fatalf("expected ErrUnreachableTarget for oracle node %s when AllowOracle=false", oracleNode)
		}
	}
	if refOnlyNode != "" {
		if _, err := g.Solve(context.Background(), SolveRequest{ClassID: 9, Preferred: []string{refOnlyNode}}, nil); err == nil {
			t.Fatalf("expected ErrUnreachableTarget for refOnly node %s", refOnlyNode)
		}
	}

	// 3. Duplicate preferred nodes + class start node in Preferred must be handled cleanly & deterministically
	reqDup := SolveRequest{
		ClassID:   9,
		Preferred: []string{"50986", "2814", "2814", "62310", "54148", "62310"},
	}
	res1, err := g.Solve(context.Background(), reqDup, nil)
	if err != nil {
		t.Fatalf("Solve with duplicates: %v", err)
	}
	res2, err := g.Solve(context.Background(), reqDup, nil)
	if err != nil {
		t.Fatalf("Solve repeat: %v", err)
	}
	if len(res1.Allocated) != len(res2.Allocated) {
		t.Fatalf("non-deterministic allocation length: %d vs %d", len(res1.Allocated), len(res2.Allocated))
	}
	for i := range res1.Allocated {
		if res1.Allocated[i] != res2.Allocated[i] {
			t.Fatalf("non-deterministic node at %d: %s vs %s", i, res1.Allocated[i], res2.Allocated[i])
		}
	}
	verifyConnected(t, g, 9, false, res1.Allocated, []string{"2814", "62310", "54148"})
}
