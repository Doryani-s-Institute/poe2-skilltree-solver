package solver

import (
	"context"
	"os"
	"slices"
	"testing"
)

func TestExclusiveBypass(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	g, err = LoadGraph([]byte(`{"classes":[{"id":1,"startNode":"0"}],"nodes":{"0":{"id":"0","kind":"start"},"1":{"id":"1","kind":"notable","x":100},"2":{"id":"2","kind":"notable","x":200},"3":{"id":"3","kind":"notable","x":300},"4":{"id":"4","kind":"notable","x":400}},"edges":[["0","1"],["1","2"],["0","3"],["3","2"],["3","4"]]}`))
	if err != nil {
		t.Fatal(err)
	}
	for _, budget := range []int{2, 24} {
		req := SolveRequest{ClassID: 1, WeaponSetBudget: budget, WeaponSetPreferred: map[string][]string{"1": {"1", "4"}, "2": {"2"}}}
		r, e := g.Solve(ctx, req, nil)
		if e != nil || r.EffectivePoints != 3 || !slices.Equal(r.Allocated, []string{"3"}) {
			t.Fatalf("budget %d: %+v %v", budget, r, e)
		}
		assertValidWeaponSetSolution(t, g, 1, budget, nil, req.WeaponSetPreferred, r)
	}
}
