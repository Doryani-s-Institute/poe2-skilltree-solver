package solver

import (
	"context"
	"os"
	"testing"
)

func TestJewelQuality(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	targets := []string{"11230", "14793", "16498", "25520", "33404"}
	for _, ws := range []bool{false, true} {
		req := SolveRequest{ClassID: 1, Mode: "max_jewels", MaxExtraPerJewel: 5, Preferred: targets}
		if ws {
			req.Preferred = nil
			req.WeaponSetPreferred = map[string][]string{"1": targets}
		}
		r, e := g.Solve(ctx, req, nil)
		if e != nil || r.Exact || r.Mode != "max_jewels" || r.TotalJewels < 1 {
			t.Fatalf("set=%t: %+v %v", ws, r, e)
		}
	}
}
