package solver

import (
	"context"
	"os"
	"slices"
	"testing"
)

// Count shortest single-socket routes independently of contraction and weights.
func TestSocketDistances(t *testing.T) {
	raw, err := os.ReadFile("../../frontend/assets/tree_1_0.json")
	if err != nil {
		t.Fatal(err)
	}
	g, err := LoadGraph(raw)
	if err != nil {
		t.Fatal(err)
	}
	start := g.ClassStart[10]
	dist := map[string]int{start: 0}
	queue := []string{start}
	for head := 0; head < len(queue); head++ {
		u := queue[head]
		for _, v := range g.Adj[u] {
			n := g.Nodes[v]
			if _, seen := dist[v]; seen || g.StartNodes[v] || n.RefOnly || n.Oracle || n.Unlock != nil {
				continue
			}
			dist[v] = dist[u] + 1
			queue = append(queue, v)
		}
	}
	count := 0
	for _, id := range g.NodeList {
		n := g.Nodes[id]
		if n.Kind != "jewel" || n.RefOnly {
			continue
		}
		count++
		r, err := g.Solve(context.Background(), SolveRequest{ClassID: 10, Preferred: []string{id}}, nil)
		if err != nil || !r.Exact || r.TotalPoints != dist[id] || len(r.Allocated) != dist[id] || !slices.Contains(r.Allocated, id) {
			t.Fatalf("socket %s expected %d, got %+v, %v", id, dist[id], r, err)
		}
		verifyConnected(t, g, 10, false, r.Allocated, []string{id})
	}
	if count != 60 {
		t.Fatalf("checked %d sockets, expected 60", count)
	}
}
