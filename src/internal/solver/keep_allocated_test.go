package solver

import (
	"context"
	"os"
	"slices"
	"testing"
)

func TestKeepAllocatedParity(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()

	for _, target := range []string{"10364", "52980", "55342"} {
		req := SolveRequest{ClassID: 10, KeepAllocated: true, Allocated: []string{"10364", "55342"}, Preferred: []string{target}}
		r, e := g.Solve(ctx, req, nil)
		if e != nil || r.AddedPoints != 0 || !slices.Contains(r.Allocated, target) || slices.Contains(r.Allocated, "55342") != (target == "55342") {
			t.Fatal(target, r, e)
		}
	}
}
