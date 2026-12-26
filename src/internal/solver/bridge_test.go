package solver

import (
	"context"
	"testing"
)

func TestSharedBridgeWithAndWithoutBypass(t *testing.T) {
	for _, extra := range []string{"", ",[\"0\",\"2\"]"} {
		g, e := LoadGraph([]byte(`{"version":"1.0","maxPoints":123,"classes":[{"id":1,"startNode":"0"}],"nodes":{"0":{"id":"0","kind":"start"},"1":{"id":"1","kind":"notable","x":100},"2":{"id":"2","kind":"notable","x":200}},"edges":[["0","1"],["1","2"]` + extra + `]}`))
		if e != nil {
			t.Fatal(e)
		}
		r, e := g.Solve(context.Background(), SolveRequest{ClassID: 1, WeaponSetPreferred: map[string][]string{"1": {"1"}, "2": {"2"}}, WeaponSetBudget: 3, MaxWeaponSets: 2}, nil)
		if e != nil {
			t.Fatal(e)
		}
		want := 2
		if extra != "" {
			want = 1
		}
		if r.EffectivePoints != want || len(r.Allocated) != want-1 || (want == 2 && r.Allocated[0] != "1") || len(r.WeaponSets["2"]) != 1 || r.WeaponSets["2"][0] != "2" {
			t.Fatalf("unexpected route for %q: %+v", extra, r)
		}
	}
}
