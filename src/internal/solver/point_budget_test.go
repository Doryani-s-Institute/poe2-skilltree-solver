package solver

import (
	"context"
	"os"
	"strings"
	"testing"
)

func TestPointBudget(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	// Original 12-socket case silently expanded 123 -> 163 and returned 162.
	large := SolveRequest{ClassID: 10, Mode: "max_jewels", MaxExtraPerJewel: 5,
		Preferred: []string{"32763", "36130", "61834", "53779", "36634", "34483", "36044", "20785", "45196", "15484", "26196", "344"}}
	if r, err := g.Solve(ctx, large, nil); err == nil || !strings.Contains(err.Error(), "123") {
		t.Fatalf("ignored default budget: %v %v", r, err)
	}

	for _, mode := range []string{"min_points", "max_jewels"} {
		req := SolveRequest{ClassID: 10, Preferred: []string{"32763"}, PointCap: 21, Mode: mode}
		if r, err := g.Solve(ctx, req, nil); err == nil || !strings.Contains(err.Error(), "21") {
			t.Fatalf("%s accepted over-budget route: %v %v", mode, r, err)
		}
		req.PointCap = 22
		if r, err := g.Solve(ctx, req, nil); err != nil || r.EffectivePoints != 22 {
			t.Fatalf("at limit: %v %v", r, err)
		}
		req.WeaponSetPreferred = map[string][]string{"1": {"52980"}}
		if r, err := g.Solve(ctx, req, nil); err == nil {
			t.Fatalf("missed branch cost: %v", r)
		}
	}

}
