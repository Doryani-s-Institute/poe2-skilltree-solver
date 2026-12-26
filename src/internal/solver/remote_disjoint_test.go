package solver

import (
	"context"
	"os"
	"slices"
	"testing"
)

func TestRemoteDisjoint(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	for _, pair := range [][2]string{{"34621", "20677"}, {"52464", "24062"}} {
		for _, keep := range []bool{false, true} {
			req := SolveRequest{ClassID: 10, Preferred: []string{pair[0]}, RemoteEligible: []string{pair[0]}, WeaponSetPreferred: map[string][]string{"1": {pair[1]}}, KeepAllocated: keep}
			if keep {
				req.RemoteAllocated = req.Preferred
			}
			r, err := g.Solve(ctx, req, nil)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Contains(r.Allocated, pair[0]) || !slices.Contains(r.WeaponSets["1"], pair[1]) || r.EffectivePoints > 14 {
				t.Fatalf("lost target or duplicate: %+v", r)
			}
			assertValidWeaponSetSolution(t, g, 10, 24, req.Preferred, req.WeaponSetPreferred, r)
		}
	}

}
