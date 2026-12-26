package solver

import (
	"context"
	"encoding/json"
	"math/bits"
	"math/rand"
	"strconv"
	"testing"
)

// Compare the solver with exhaustive feasible subsets, including per-set connectivity and ownership.
func TestAuditOracle(t *testing.T) {
	rng := rand.New(rand.NewSource(251226))
	count := bits.OnesCount
	id := strconv.Itoa
	missed, invalid, suboptimal, failed := 0, 0, 0, 0
	possible, promoted, unavoidable, rejected := 0, 0, 0, 0
	for trial := 0; trial < 2000; trial++ {
		n := 6 + rng.Intn(4)
		tb := TreeBundle{MaxPoints: 123, Classes: []ClassInfo{{ID: 1, StartNode: "0"}}, Nodes: map[string]*NodeInfo{}}
		adj := make([]uint, n)
		for i := 0; i < n; i++ {
			kind := "notable"
			if i == 0 {
				kind = "start"
			}
			tb.Nodes[id(i)] = &NodeInfo{ID: id(i), Kind: kind, X: float64(i * 100)}
			parent := rng.Intn(max(i, 1))
			for j := 0; j < i; j++ {
				if j == parent || rng.Intn(5) == 0 {
					adj[i] |= 1 << j
					adj[j] |= 1 << i
					tb.Edges = append(tb.Edges, [2]string{id(i), id(j)})
				}
			}
		}
		raw, _ := json.Marshal(tb)
		g, err := LoadGraph(raw)
		if err != nil {
			t.Fatal(err)
		}
		all := uint(1<<n) - 1
		connected := make([]bool, all+1)
		// Precompute connectivity of every node subset containing start bit 0.
		for s := uint(1); s <= all; s += 2 {
			vis := uint(1)
			q := vis
			for q != 0 {
				v := bits.TrailingZeros(q)
				q &= q - 1
				next := adj[v] & s &^ vis
				q |= next
				vis |= next
			}
			connected[s] = vis == s
		}
		mask := func(ids []string) uint {
			var m uint
			for _, s := range ids {
				i, _ := strconv.Atoi(s)
				m |= 1 << i
			}
			return m
		}
		list := func(m uint) []string {
			var a []string
			for i := 1; i < n; i++ {
				if m&(1<<i) != 0 {
					a = append(a, id(i))
				}
			}
			return a
		}
		pref := uint(2 + rng.Intn(1<<(n-1)-1)*2)
		remote := pref & uint(rng.Intn(1<<n))
		req := SolveRequest{ClassID: 1, Preferred: list(pref), RemoteEligible: list(remote)}
		r, e := g.Solve(context.Background(), req, nil)
		best := n
		for s := uint(1); s <= all; s += 2 {
			if connected[s] && (s|remote)&pref == pref {
				best = min(best, count(s|remote)-1)
			}
		}
		if e != nil || !r.Exact || r.TotalPoints != best || mask(r.Allocated)&pref != pref || mask(r.RemoteAllocated)&^remote != 0 || !connected[1|(mask(r.Allocated)&^mask(r.RemoteAllocated))] {
			if failed == 0 {
				t.Log("main", tb.Edges, req, r, e, best)
			}
			failed++
		}

		budget := 1 + rng.Intn(3)
		a, b := uint(2), uint(4)
		main := uint(0)
		if trial%2 == 0 {
			main = 8
		}
		if trial%3 == 0 {
			a |= 16
		}
		req = SolveRequest{ClassID: 1, Preferred: list(main), MaxWeaponSets: 2, WeaponSetBudget: budget, WeaponSetPreferred: map[string][]string{"1": list(a), "2": list(b)}}
		r, e = g.Solve(context.Background(), req, nil)
		best = n
		legal := func(m, x, y uint) bool {
			return connected[m] && connected[m|x] && connected[m|y] && m&main == main && x&a == a && y&b == b && (m&x|m&y|x&y) == 0 && max(count(x), count(y)) <= budget
		}
		// Enumerate disjoint main, I and II subsets. Only assert strict isolation when it is feasible.
		for m := uint(1); m <= all; m += 2 {
			if !connected[m] || m&main != main || count(m)-1 >= best {
				continue
			}
			for x := all ^ m; ; x = (x - 1) &^ m & all {
				if count(x) <= budget && connected[m|x] && (m|x)&a == a {
					rest := all &^ (m | x)
					for y := rest; ; y = (y - 1) & rest {
						if legal(m, x, y) {
							best = min(best, count(m)-1+max(count(x), count(y)))
						}
						if y == 0 {
							break
						}
					}
				}
				if x == 0 {
					break
				}
			}
		}
		if best == n {
			if e == nil {
				unavoidable++
			} else {
				rejected++
			}
			continue
		}
		possible++
		if e != nil {
			if missed == 0 {
				t.Log("missed", tb.Edges, req, e, best)
			}
			missed++
			continue
		}
		m, x, y := mask(r.Allocated)|1, mask(r.WeaponSets["1"]), mask(r.WeaponSets["2"])
		if m&(a|b) != 0 {
			if promoted == 0 {
				t.Log("promotion despite feasible exclusive route", tb.Edges, req, r, best)
			}
			promoted++
			continue
		}
		if !legal(m, x, y) || r.EffectivePoints != count(m)-1+max(count(x), count(y)) || r.EffectivePoints < best {
			if invalid == 0 {
				t.Log("invalid", tb.Edges, req, r, best)
			}
			invalid++
		} else if r.EffectivePoints > best {
			if suboptimal == 0 {
				t.Log("suboptimal", tb.Edges, req, r, best)
			}
			suboptimal++
		}
	}
	t.Log("mainTrials", 2000, "mainFailed", failed, "dualTrials", 2000, "strictPossible", possible, "promoted", promoted, "infeasibleReturned", unavoidable, "infeasibleRejected", rejected, "invalid", invalid, "missed", missed, "suboptimal", suboptimal)
	if possible == 0 || failed+invalid+missed+promoted+suboptimal > 0 {
		t.Fail()
	}
}
