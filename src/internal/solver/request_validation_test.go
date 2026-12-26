package solver

import (
	"context"
	"os"
	"testing"
)

func TestRequestValidation(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	for _, req := range []SolveRequest{
		{RequiredSockets: []string{"S61"}}, {RequiredSockets: []string{"10364"}}, {MaxWeaponSets: 2, WeaponSetPreferred: map[string][]string{"3": {"10364"}}},
		{MaxWeaponSets: 1}, {MaxWeaponSets: 4}, {WeaponSetPreferred: map[string][]string{"4": {"10364"}}}, {ExtraStartNodes: []string{"10364"}}, {Mode: "typo"}, {PointCap: -1}, {WeaponSetBudget: -1},
		{WeaponSets: map[string][]string{"3": {"10364"}}, KeepAllocated: true, MaxWeaponSets: 2},
	} {
		req.ClassID = 10
		for _, mode := range []string{"min_points", "max_jewels"} {
			if req.Mode != "typo" {
				req.Mode = mode
			}
			if r, err := g.Solve(ctx, req, nil); err == nil {
				t.Fatalf("accepted %+v: %+v", req, r)
			}
		}
	}
	r, e := g.Solve(ctx, SolveRequest{ClassID: 10, RequiredSockets: []string{"32763", "32763"}}, nil)
	if e != nil || r.TotalPoints != 22 {
		t.Fatal(r, e)
	}
	r, e = g.Solve(ctx, SolveRequest{ClassID: 10, MaxWeaponSets: 3, WeaponSetPreferred: map[string][]string{"3": {"10364"}}}, nil)
	if e != nil || len(r.WeaponSets["3"]) != 1 {
		t.Fatal(r, e)
	}

}
