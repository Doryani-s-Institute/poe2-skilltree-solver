package solver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"runtime"
	"sort"
	"sync"
	"time"
)

var (
	ErrInvalidClass      = errors.New("invalid class id")
	ErrUnreachableTarget = errors.New("preferred node cannot reach class start")
	ErrWeaponSetBudget   = errors.New("weapon set passive budget exceeded")
	ErrCanceled          = errors.New("generation canceled")
)

const (
	// PointUnit scales 1 passive point to 1,000,000 units so geometric Euclidean tie-breakers
	// (~15..150 units per edge, <25,000 across the whole tree) NEVER add even 1 extra passive point,
	// while always choosing smooth, straight highway paths among equal-point alternatives.
	PointUnit int64 = 1_000_000
	infCost   int64 = 1 << 56
)

type TreeBundle struct {
	Version   string               `json:"version"`
	MaxPoints int                  `json:"maxPoints"`
	Classes   []ClassInfo          `json:"classes"`
	Nodes     map[string]*NodeInfo `json:"nodes"`
	Edges     [][2]string          `json:"edges"`
}

type ClassInfo struct {
	ID        int    `json:"id"`
	StartNode string `json:"startNode"`
}

type UnlockInfo struct {
	Asc   string   `json:"asc"`
	Nodes []string `json:"nodes"`
}

type NodeInfo struct {
	ID         string      `json:"id"`
	X          float64     `json:"x"`
	Y          float64     `json:"y"`
	Kind       string      `json:"kind"`
	Attr       bool        `json:"attr"`
	Oracle     bool        `json:"oracle"`
	CondHidden bool        `json:"condHidden"`
	Unlock     *UnlockInfo `json:"unlock,omitempty"`
	RefOnly    bool        `json:"refOnly"`
	Stats      *NodeStats  `json:"stats,omitempty"`
}

type Graph struct {
	MaxPoints   int
	ClassStart  map[int]string
	StartNodes  map[string]bool
	Nodes       map[string]*NodeInfo
	Adj         map[string][]string
	NodeList    []string       // dense sorted node IDs (0..N-1)
	NodeIdx     map[string]int // node ID -> dense index
	NodeArr     []*NodeInfo    // dense node info slice
	AdjIdx      [][]int        // dense sorted neighbor indices
	EdgeTie     [][]int64      // precomputed edgeGeoTie aligned with AdjIdx[u][i]
	featOnce    sync.Once
	cachedFeats []statFeatures
}

func LoadGraph(jsonBytes []byte) (*Graph, error) {
	var tb TreeBundle
	if err := json.Unmarshal(jsonBytes, &tb); err != nil {
		return nil, err
	}
	g := &Graph{
		MaxPoints:  tb.MaxPoints,
		ClassStart: make(map[int]string, len(tb.Classes)),
		StartNodes: make(map[string]bool),
		Nodes:      tb.Nodes,
		Adj:        make(map[string][]string, len(tb.Nodes)),
	}
	for _, c := range tb.Classes {
		if c.StartNode != "" {
			g.ClassStart[c.ID] = c.StartNode
			g.StartNodes[c.StartNode] = true
		}
	}
	for nid, n := range tb.Nodes {
		if n.Kind == "start" {
			g.StartNodes[nid] = true
		}
	}
	seenEdge := make(map[[2]string]bool, len(tb.Edges))
	for _, e := range tb.Edges {
		a, b := e[0], e[1]
		if a == b || tb.Nodes[a] == nil || tb.Nodes[b] == nil {
			continue
		}
		k1, k2 := a, b
		if k1 > k2 {
			k1, k2 = k2, k1
		}
		key := [2]string{k1, k2}
		if seenEdge[key] {
			continue
		}
		seenEdge[key] = true
		g.Adj[a] = append(g.Adj[a], b)
		g.Adj[b] = append(g.Adj[b], a)
	}
	for k := range g.Adj {
		sort.Strings(g.Adj[k])
	}

	// Build dense integer indices & precomputed Euclidean tie-breakers once at load time.
	nNodes := len(tb.Nodes)
	g.NodeList = make([]string, 0, nNodes)
	for nid := range tb.Nodes {
		g.NodeList = append(g.NodeList, nid)
	}
	sort.Strings(g.NodeList)
	g.NodeIdx = make(map[string]int, nNodes)
	g.NodeArr = make([]*NodeInfo, nNodes)
	for i, nid := range g.NodeList {
		g.NodeIdx[nid] = i
		g.NodeArr[i] = tb.Nodes[nid]
	}
	g.AdjIdx = make([][]int, nNodes)
	g.EdgeTie = make([][]int64, nNodes)
	for i, nid := range g.NodeList {
		nbs := g.Adj[nid]
		if len(nbs) == 0 {
			continue
		}
		idxRow := make([]int, len(nbs))
		tieRow := make([]int64, len(nbs))
		for j, nb := range nbs {
			vi := g.NodeIdx[nb]
			idxRow[j] = vi
			tieRow[j] = g.edgeGeoTie(nid, nb)
		}
		g.AdjIdx[i] = idxRow
		g.EdgeTie[i] = tieRow
	}
	return g, nil
}

func (g *Graph) edgeGeoTie(aID, bID string) int64 {
	na, nb := g.Nodes[aID], g.Nodes[bID]
	if na == nil || nb == nil {
		return 30
	}
	d := math.Hypot(na.X-nb.X, na.Y-nb.Y)
	t := int64(math.Round(d * 0.1))
	if t < 1 {
		t = 1
	}
	if t > 500 {
		t = 500
	}
	return t
}

type SolveRequest struct {
	ClassID            int                 `json:"classId"`
	ExtraStartNodes    []string            `json:"extraStartNodes,omitempty"`
	AllowOracle        bool                `json:"allowOracle"`
	KeepAllocated      bool                `json:"keepAllocated"`
	Allocated          []string            `json:"allocated"`
	Preferred          []string            `json:"preferred"`
	WeaponSets         map[string][]string `json:"weaponSets,omitempty"`
	WeaponSetPreferred map[string][]string `json:"weaponSetPreferred,omitempty"`
	WeaponSetBudget    int                 `json:"weaponSetBudget,omitempty"` // default 24 (30 Manifold Master, 124 Weapon Master)
	MaxWeaponSets      int                 `json:"maxWeaponSets,omitempty"`   // default 2 (3 Manifold Master)
	RemoteAllocated    []string            `json:"remoteAllocated,omitempty"`
	RemoteEligible     []string            `json:"remoteEligible,omitempty"`
	RequiredSockets    []string            `json:"requiredSockets,omitempty"`
	Mode               string              `json:"mode,omitempty"`             // "" / "min_points" (default) or "max_jewels"
	MaxExtraPerJewel   int                 `json:"maxExtraPerJewel,omitempty"` // default 3 (accept <= B extra passive points per gained jewel socket)
	PointCap           int                 `json:"pointCap,omitempty"`         // default 123
	Variation          int                 `json:"variation,omitempty"`        // 0 = best, >=1 = explore alternative jewel corridors
}

type ProgressUpdate struct {
	Stage      string  `json:"stage"`
	Percent    float64 `json:"percent"`
	ElapsedSec int     `json:"elapsedSec"`
}

type SolveResult struct {
	Allocated          []string            `json:"allocated"`
	WeaponSets         map[string][]string `json:"weaponSets,omitempty"`
	RemoteAllocated    []string            `json:"remoteAllocated,omitempty"`
	AddedPoints        int                 `json:"addedPoints"`
	TotalPoints        int                 `json:"totalPoints"`
	EffectivePoints    int                 `json:"effectivePoints,omitempty"`
	MaxWeaponSetPoints int                 `json:"maxWeaponSetPoints,omitempty"`
	Exact              bool                `json:"exact"`
	ElapsedMs          int64               `json:"elapsedMs"`
	Mode               string              `json:"mode,omitempty"`
	BaselinePoints     int                 `json:"baselinePoints,omitempty"`
	BaselineJewels     int                 `json:"baselineJewels,omitempty"`
	TotalJewels        int                 `json:"totalJewels,omitempty"`
	GainedJewels       []string            `json:"gainedJewels,omitempty"`
}

func (g *Graph) buildRootSet(startNode string, extraStarts []string) map[string]bool {
	roots := map[string]bool{startNode: true}
	for _, es := range extraStarts {
		if es != "" && g.StartNodes[es] {
			roots[es] = true
		}
	}
	return roots
}

func (g *Graph) IsNodeAllowed(nid string, startNode string, allowOracle bool) bool {
	n := g.Nodes[nid]
	if n == nil || n.RefOnly {
		return false
	}
	if nid != startNode && g.StartNodes[nid] {
		return false
	}
	if n.Oracle && !allowOracle {
		return false
	}
	return true
}

// IsCondSatisfied checks whether a main-tree conditional hidden node's prerequisite gate nodes
// are all present in activeSet. Standard nodes and Oracle nodes (checked via allowOracle) return true.
func (g *Graph) IsCondSatisfied(nid string, activeSet map[string]bool) bool {
	n := g.Nodes[nid]
	if n == nil || n.Unlock == nil || n.Unlock.Asc != "" || len(n.Unlock.Nodes) == 0 {
		return true
	}
	if activeSet == nil {
		return false
	}
	for _, reqID := range n.Unlock.Nodes {
		if !activeSet[reqID] {
			return false
		}
	}
	return true
}

// ExpandConditionalPrereqs transitively adds all main-tree prerequisite gate nodes (e.g. 2-stage
// Brotherhood #49819 -> #10451 -> #20677, or 3-gate #48549 -> #24344+#29530+#53835) into targetSet.
func (g *Graph) ExpandConditionalPrereqs(targetSet map[string]bool, startNode string, allowOracle bool) error {
	q := make([]string, 0, len(targetSet))
	for id := range targetSet {
		q = append(q, id)
	}
	sort.Strings(q)
	for h := 0; h < len(q); h++ {
		u := q[h]
		n := g.Nodes[u]
		if n == nil || n.Unlock == nil || n.Unlock.Asc != "" {
			continue
		}
		for _, gateID := range n.Unlock.Nodes {
			if gateID == startNode || targetSet[gateID] {
				continue
			}
			if !g.IsNodeAllowed(gateID, startNode, allowOracle) {
				return fmt.Errorf("%w: %s", ErrUnreachableTarget, gateID)
			}
			targetSet[gateID] = true
			q = append(q, gateID)
		}
	}
	return nil
}

func (g *Graph) countJewelSockets(nodes []string) int {
	cnt := 0
	for _, nid := range nodes {
		if n := g.Nodes[nid]; n != nil && n.Kind == "jewel" && !n.RefOnly {
			cnt++
		}
	}
	return cnt
}

type strPQItem struct {
	id   string
	dist int64
}
type strMinHeap []strPQItem

func (h *strMinHeap) init() {
	a := *h
	for i := len(a)/2 - 1; i >= 0; i-- {
		h.down(i)
	}
}

func (h *strMinHeap) push(id string, dist int64) {
	*h = append(*h, strPQItem{id: id, dist: dist})
	a := *h
	i := len(a) - 1
	for i > 0 {
		p := (i - 1) >> 1
		if a[p].dist <= a[i].dist {
			break
		}
		a[p], a[i] = a[i], a[p]
		i = p
	}
}

func (h *strMinHeap) pop() strPQItem {
	a := *h
	top := a[0]
	last := len(a) - 1
	a[0] = a[last]
	*h = a[:last]
	if last > 0 {
		h.down(0)
	}
	return top
}

func (h *strMinHeap) down(i int) {
	a := *h
	n := len(a)
	for {
		l := i*2 + 1
		if l >= n {
			break
		}
		sm := l
		if r := l + 1; r < n && a[r].dist < a[l].dist {
			sm = r
		}
		if a[i].dist <= a[sm].dist {
			break
		}
		a[i], a[sm] = a[sm], a[i]
		i = sm
	}
}

// ShortestPath computes the minimum-point path from any connected allocated node (or startNode)
// to target, breaking equal-point ties by minimum Euclidean path length for smooth routes.
func (g *Graph) ShortestPath(classID int, allowOracle bool, allocated []string, target string) ([]string, error) {
	startNode, ok := g.ClassStart[classID]
	if !ok || startNode == "" {
		return nil, ErrInvalidClass
	}
	if !g.IsNodeAllowed(target, startNode, allowOracle) {
		return nil, ErrUnreachableTarget
	}
	allocSet := make(map[string]bool, len(allocated))
	for _, a := range allocated {
		if g.IsNodeAllowed(a, startNode, allowOracle) {
			allocSet[a] = true
		}
	}
	for {
		removed := false
		for a := range allocSet {
			if !g.IsCondSatisfied(a, allocSet) {
				delete(allocSet, a)
				removed = true
			}
		}
		if !removed {
			break
		}
	}
	if !g.IsCondSatisfied(target, allocSet) {
		return nil, ErrUnreachableTarget
	}
	base := map[string]bool{startNode: true}
	q := []string{startNode}
	for len(q) > 0 {
		u := q[0]
		q = q[1:]
		for _, v := range g.Adj[u] {
			if allocSet[v] && !base[v] {
				base[v] = true
				q = append(q, v)
			}
		}
	}
	if base[target] {
		return []string{}, nil
	}

	dist := make(map[string]int64, len(base)+512)
	prev := make(map[string]string, 512)
	var pq strMinHeap
	baseList := make([]string, 0, len(base))
	for b := range base {
		baseList = append(baseList, b)
	}
	sort.Strings(baseList)
	for _, b := range baseList {
		dist[b] = 0
		pq = append(pq, strPQItem{id: b, dist: 0})
	}
	pq.init()

	found := false
	for len(pq) > 0 {
		cur := pq.pop()
		u := cur.id
		if cur.dist != dist[u] {
			continue
		}
		if u == target {
			found = true
			break
		}
		for _, v := range g.Adj[u] {
			if !g.IsNodeAllowed(v, startNode, allowOracle) || !g.IsCondSatisfied(v, allocSet) {
				continue
			}
			cand := cur.dist + PointUnit + g.edgeGeoTie(u, v)
			if old, ok := dist[v]; !ok || cand < old {
				dist[v] = cand
				prev[v] = u
				pq.push(v, cand)
			}
		}
	}
	if !found {
		return nil, ErrUnreachableTarget
	}
	var path []string
	for cur := target; !base[cur]; cur = prev[cur] {
		path = append(path, cur)
	}
	for i, j := 0, len(path)-1; i < j; i, j = i+1, j-1 {
		path[i], path[j] = path[j], path[i]
	}
	return path, nil
}

// Solve routes either in standard minimum-points mode ("min_points") or jewel-seeking mode ("max_jewels"),
// and jointly optimizes shared trunk + weapon-set branches whenever weapon-set targets are present.
func (g *Graph) Solve(ctx context.Context, req SolveRequest, onProgress func(ProgressUpdate)) (*SolveResult, error) {
	if err := g.validateRequest(req); err != nil {
		return nil, err
	}
	cap := req.PointCap
	if cap == 0 {
		cap = g.MaxPoints
	}
	if cap == 0 {
		cap = 123
	}
	res, err := g.solveRoute(ctx, req, onProgress)
	if err != nil {
		return nil, err
	}
	if res.EffectivePoints > cap {
		return nil, fmt.Errorf("路线需要 %d 点，超出预算 %d 点", res.EffectivePoints, cap)
	}
	return res, nil
}

func (g *Graph) solveRoute(ctx context.Context, req SolveRequest, onProgress func(ProgressUpdate)) (*SolveResult, error) {
	if g.hasWeaponSetTargets(req) {
		return g.solveWithWeaponSets(ctx, req, onProgress)
	}
	if req.Mode == "max_jewels" {
		res, err := g.solveMaxJewels(ctx, req, onProgress)
		if err != nil {
			return nil, err
		}
		res.EffectivePoints = res.TotalPoints
		res.Exact = false // Socket selection uses a heuristic search.
		return res, nil
	}
	res, err := g.solveCore(ctx, req, nil, onProgress)
	if err != nil {
		return nil, err
	}
	res.Mode = "min_points"
	res.EffectivePoints = res.TotalPoints
	res.TotalJewels = g.countJewelSockets(res.Allocated)
	res.BaselinePoints = res.TotalPoints
	res.BaselineJewels = res.TotalJewels
	return res, nil
}

// solveMaxJewels tries fresh Steiner highway corridors and local single/joint Y-junction socket branches
// to acquire as many Jewel Sockets as possible with minimal extra passive points (<= MaxExtraPerJewel pts/socket),
// then re-tightens the discovered socket + preferred terminal set with exact Steiner solving.
func (g *Graph) solveMaxJewels(ctx context.Context, req SolveRequest, onProgress func(ProgressUpdate)) (*SolveResult, error) {
	t0 := time.Now()
	report := func(stage string, pct float64) {
		if onProgress != nil {
			onProgress(ProgressUpdate{
				Stage:      stage,
				Percent:    math.Max(0, math.Min(100, pct)),
				ElapsedSec: int(time.Since(t0).Seconds()),
			})
		}
	}

	startNode, ok := g.ClassStart[req.ClassID]
	if !ok || startNode == "" {
		return nil, ErrInvalidClass
	}
	roots := g.buildRootSet(startNode, req.ExtraStartNodes)

	maxExtra := req.MaxExtraPerJewel
	if maxExtra <= 0 {
		maxExtra = 5
	}
	if maxExtra > 7 {
		maxExtra = 7
	}

	// Build anchor targets: use Preferred; if Preferred is empty, promote currently allocated Keystones, Notables & Jewels
	// so "寻孔新路径" can re-route travel highways even on manually clicked trees!
	anchors := make([]string, 0, len(req.Preferred)+8)
	anchorSet := make(map[string]bool)
	for _, p := range req.Preferred {
		if !roots[p] && !anchorSet[p] {
			if !g.IsNodeAllowed(p, startNode, req.AllowOracle) {
				return nil, fmt.Errorf("%w: %s", ErrUnreachableTarget, p)
			}
			anchorSet[p] = true
			anchors = append(anchors, p)
		}
	}
	for _, rs := range req.RequiredSockets {
		if !roots[rs] && !anchorSet[rs] && g.IsNodeAllowed(rs, startNode, req.AllowOracle) {
			anchorSet[rs] = true
			anchors = append(anchors, rs)
		}
	}
	if len(anchors) == 0 {
		for _, a := range req.Allocated {
			n := g.Nodes[a]
			if n != nil && !roots[a] && !anchorSet[a] && g.IsNodeAllowed(a, startNode, req.AllowOracle) {
				if n.Kind == "keystone" || n.Kind == "notable" || n.Kind == "jewel" {
					anchorSet[a] = true
					anchors = append(anchors, a)
				}
			}
		}
	}
	if err := g.ExpandConditionalPrereqs(anchorSet, startNode, req.AllowOracle); err != nil {
		return nil, err
	}
	anchors = anchors[:0]
	for a := range anchorSet {
		anchors = append(anchors, a)
	}
	sort.Strings(anchors)
	canTraverseMaxJ := func(nid string) bool {
		return g.IsNodeAllowed(nid, startNode, req.AllowOracle) && g.IsCondSatisfied(nid, anchorSet)
	}

	report("preparing", 8)

	// 1. Solve pure minimum-point baseline around anchors (fresh trunk so highways are free to shift!)
	baseReq := SolveRequest{
		ClassID:         req.ClassID,
		ExtraStartNodes: req.ExtraStartNodes,
		AllowOracle:     req.AllowOracle,
		KeepAllocated:   false,
		Preferred:       anchors,
		RemoteEligible:  req.RemoteEligible,
		RequiredSockets: req.RequiredSockets,
	}
	baseRes, err := g.solveCore(ctx, baseReq, nil, nil)
	if err != nil {
		return nil, err
	}

	pointCap := req.PointCap
	if pointCap <= 0 {
		pointCap = g.MaxPoints
		if pointCap <= 0 {
			pointCap = 123
		}
	}
	if baseRes.TotalPoints > pointCap {
		return nil, fmt.Errorf("寻孔基线需要 %d 点，超出预算 %d 点", baseRes.TotalPoints, pointCap)
	}

	baseJewelsSet := make(map[string]bool)
	baseTravelSet := make(map[string]bool)
	for _, a := range baseRes.Allocated {
		if n := g.Nodes[a]; n != nil && n.Kind == "jewel" && !n.RefOnly {
			baseJewelsSet[a] = true
		}
		if a != startNode && !anchorSet[a] {
			baseTravelSet[a] = true
		}
	}

	// 2. Dense integer precomputation & multi-source 7-hop BFS from all allowed Jewel Sockets
	nNodes := len(g.NodeList)
	canTravArr := make([]bool, nNodes)
	for i, nid := range g.NodeList {
		canTravArr[i] = canTraverseMaxJ(nid)
	}

	var allSockets []string
	var allSocketIdx []int
	jewelDist := make(map[string]int, len(g.Nodes))
	bfsQ := make([]int, 0, nNodes)
	for i, n := range g.NodeArr {
		if n != nil && n.Kind == "jewel" && canTravArr[i] {
			allSockets = append(allSockets, g.NodeList[i])
			allSocketIdx = append(allSocketIdx, i)
		}
	}
	jewelTieCosts := make(map[string]int64, len(allSockets))
	jDistArr := make([]int, nNodes)
	for i := range jDistArr {
		jDistArr[i] = -1
	}
	for si, sIdx := range allSocketIdx {
		jDistArr[sIdx] = 0
		jewelDist[allSockets[si]] = 0
		bfsQ = append(bfsQ, sIdx)
		jewelTieCosts[allSockets[si]] = PointUnit - 4_000
	}
	for head := 0; head < len(bfsQ); head++ {
		u := bfsQ[head]
		du := jDistArr[u]
		if du >= 7 {
			continue
		}
		for _, v := range g.AdjIdx[u] {
			if !canTravArr[v] || jDistArr[v] != -1 {
				continue
			}
			jDistArr[v] = du + 1
			jewelDist[g.NodeList[v]] = du + 1
			bfsQ = append(bfsQ, v)
		}
	}

	// Precompute dense integer BFS distances & 14-hop balls from each of the ~60 Jewel Sockets (<1ms, ~1MB total)
	sockDist := make([][]int32, len(allSocketIdx))
	sockPrev := make([][]int32, len(allSocketIdx))
	sockNear := make([][]int, len(allSocketIdx))
	sqBuf := make([]int, 0, nNodes)
	for si, sIdx := range allSocketIdx {
		dArr := make([]int32, nNodes)
		pArr := make([]int32, nNodes)
		for i := 0; i < nNodes; i++ {
			dArr[i] = -1
			pArr[i] = -1
		}
		var near []int
		dArr[sIdx] = 0
		near = append(near, sIdx)
		sqBuf = sqBuf[:0]
		sqBuf = append(sqBuf, sIdx)
		for h := 0; h < len(sqBuf); h++ {
			u := sqBuf[h]
			du := dArr[u]
			for _, v := range g.AdjIdx[u] {
				if !canTravArr[v] || dArr[v] != -1 {
					continue
				}
				dArr[v] = du + 1
				pArr[v] = int32(u) // stepping from v toward sIdx
				sqBuf = append(sqBuf, v)
				if du+1 <= 14 {
					near = append(near, v)
				}
			}
		}
		sockDist[si] = dArr
		sockPrev[si] = pArr
		sockNear[si] = near
	}

	type intBFSBuf struct {
		vis   []int32
		dist  []int32
		prev  []int32
		q     []int
		stamp int32
	}
	newBFSBuf := func() *intBFSBuf {
		return &intBFSBuf{
			vis:  make([]int32, nNodes),
			dist: make([]int32, nNodes),
			prev: make([]int32, nNodes),
			q:    make([]int, 0, 512),
		}
	}
	runMultiBFS := func(buf *intBFSBuf, seeds map[string]bool, maxHop int) {
		buf.stamp++
		st := buf.stamp
		buf.q = buf.q[:0]
		for s := range seeds {
			if si, ok := g.NodeIdx[s]; ok {
				buf.vis[si] = st
				buf.dist[si] = 0
				buf.prev[si] = -1
				buf.q = append(buf.q, si)
			}
		}
		sort.Ints(buf.q)
		mh := int32(maxHop)
		for h := 0; h < len(buf.q); h++ {
			u := buf.q[h]
			du := buf.dist[u]
			if mh > 0 && du >= mh {
				continue
			}
			for _, v := range g.AdjIdx[u] {
				if !canTravArr[v] || buf.vis[v] == st {
					continue
				}
				buf.vis[v] = st
				buf.dist[v] = du + 1
				buf.prev[v] = int32(u)
				buf.q = append(buf.q, v)
			}
		}
	}

	report("solving", 25)

	// Build 5 macro-detour candidate trunks to discover genuinely different routes (绕路 / 别的路径)
	// that sweep across the 3 Jewel-Socket Rings (r = 5347..12885) rather than only sticking to the barren inner wheel (r < 5300):
	//   Profile 0: Baseline trunk + local branches/bridges
	//   Profile 1 (RingShift): Penalize barren inner wheel (r < 5100) + 7-hop jewel corridor attraction
	//   Profile 2 (AntiBaseDetour): Repel baseline travel highway (2.25x) + RingShift -> forces a genuinely new route!
	//   Profile 3 (OuterRingDetour): Favor mid/outer jewel rings (r >= 7200) + repel baseline highway (2.1x)
	//   Profile 4 (FlankDetour): Angular flank rotation + anti-baseline detour for alternative corridor exploration
	makeCustomCosts := func(profile int) map[string]int64 {
		if profile == 0 {
			return nil
		}
		m := make(map[string]int64, len(g.Nodes))
		jMult := [8]float64{0.11, 0.33, 0.50, 0.64, 0.77, 0.87, 0.94, 0.98}

		for nid, n := range g.Nodes {
			if n == nil || n.RefOnly {
				continue
			}
			rad := math.Hypot(n.X, n.Y)
			cf := 1.0

			switch profile {
			case 1:
				if rad < 5100 {
					cf = 1.75
				} else if rad >= 5300 {
					cf = 0.78
				}
			case 2:
				if rad < 5100 {
					cf = 1.75
				} else if rad >= 5300 {
					cf = 0.78
				}
				if baseTravelSet[nid] {
					cf *= 2.25
				}
			case 3:
				if rad < 5400 {
					cf = 2.10
				} else if rad < 7200 {
					cf = 1.25
				} else {
					cf = 0.68
				}
				if baseTravelSet[nid] {
					cf *= 2.10
				}
			case 4:
				if rad < 5200 {
					cf = 1.85
				} else if rad >= 5400 {
					cf = 0.76
				}
				if baseTravelSet[nid] {
					cf *= 1.90
				}
				ang := math.Atan2(n.Y, n.X) + math.Pi
				sec := (int(ang/(math.Pi/3.0)) + req.Variation + 1) % 6
				if sec%2 == 0 {
					cf *= 0.74
				} else {
					cf *= 1.38
				}
			}

			if d, ok := jewelDist[nid]; ok && d >= 0 && d <= 7 {
				cf *= jMult[d]
			}
			if req.Variation > 0 && profile != 4 {
				ang := math.Atan2(n.Y, n.X) + math.Pi
				sec := (int(ang/(math.Pi/3.0)) + req.Variation + profile) % 6
				if sec%3 == 0 {
					cf *= 0.88
				} else if sec%3 == 1 {
					cf *= 1.12
				}
			}

			c := int64(math.Round(cf * float64(PointUnit)))
			if c < 95_000 {
				c = 95_000
			}
			if c > 3_600_000 {
				c = 3_600_000
			}
			if c != PointUnit {
				m[nid] = c
			}
		}
		return m
	}

	harvestHop := maxExtra + 1
	if harvestHop < 5 {
		harvestHop = 5
	}

	// augmentAndTighten iteratively applies exact 3-terminal Steiner trunk-segment rerouting,
	// single-socket branches, and Y-junction socket pairs up to maxExtra pts/socket,
	// then re-tightens with exact uniform Steiner solving and enforces strict marginal efficiency.
	augmentAndTighten := func(initRes *SolveResult, varShift int) (*SolveResult, error) {
		remSet := make(map[string]bool, len(initRes.RemoteAllocated))
		for _, r := range initRes.RemoteAllocated {
			remSet[r] = true
		}
		connTree := make(map[string]bool, len(roots)+len(initRes.Allocated))
		for r := range roots {
			connTree[r] = true
		}
		for _, a := range initRes.Allocated {
			if !remSet[a] {
				connTree[a] = true
			}
		}
		curTotalPts := len(initRes.Allocated)

		bufT := newBFSBuf()
		bufA := newBFSBuf()
		bufB := newBFSBuf()

		for iter := 0; iter < 36; iter++ {
			if err := ctx.Err(); err != nil {
				return nil, ErrCanceled
			}
			remBudget := pointCap - curTotalPts
			if remBudget < 0 {
				break
			}

			type candMove struct {
				sockets  []string
				newTree  map[string]bool
				netPts   int
				numSocks int
				ratioKey int64
			}
			var candidates []candMove

			runMultiBFS(bufT, connTree, harvestHop*2)
			stT := bufT.stamp

			// (A) Direct single-socket branch off the macro-detoured connTree
			for si, sid := range allSockets {
				if connTree[sid] {
					continue
				}
				sIdx := allSocketIdx[si]
				if bufT.vis[sIdx] != stT {
					continue
				}
				h := int(bufT.dist[sIdx])
				if h <= 0 || h > harvestHop || h > remBudget {
					continue
				}
				nt := make(map[string]bool, len(connTree)+h)
				for k := range connTree {
					nt[k] = true
				}
				effPts := 0
				for cur := int32(sIdx); cur >= 0; cur = bufT.prev[cur] {
					cid := g.NodeList[cur]
					if connTree[cid] {
						break
					}
					nt[cid] = true
					if !remSet[cid] {
						effPts++
					}
				}
				if effPts <= harvestHop && effPts <= remBudget {
					tie := g.edgeGeoTie(startNode, sid)
					candidates = append(candidates, candMove{
						sockets:  []string{sid},
						newTree:  nt,
						netPts:   effPts,
						numSocks: 1,
						ratioKey: (int64(effPts)*PointUnit + tie) * 2,
					})
				}
			}

			// (B) Y-junction pair of sockets off connTree sharing Steiner hub w
			for i := 0; i < len(allSockets); i++ {
				s1 := allSockets[i]
				if connTree[s1] {
					continue
				}
				s1Idx := int32(allSocketIdx[i])
				ds1 := sockDist[i]
				ps1 := sockPrev[i]
				for _, w := range sockNear[i] {
					if bufT.vis[w] != stT {
						continue
					}
					dtw := int(bufT.dist[w])
					ds1w := int(ds1[w])
					if dtw+ds1w > maxExtra*2 {
						continue
					}
					for j := i + 1; j < len(allSockets); j++ {
						s2 := allSockets[j]
						if connTree[s2] {
							continue
						}
						ds2w := int(sockDist[j][w])
						if ds2w < 0 || dtw+ds1w+ds2w > maxExtra*2 {
							continue
						}
						s2Idx := int32(allSocketIdx[j])
						nt := make(map[string]bool, len(connTree)+dtw+ds1w+ds2w)
						for k := range connTree {
							nt[k] = true
						}
						for cur := int32(w); cur >= 0; cur = bufT.prev[cur] {
							cid := g.NodeList[cur]
							if connTree[cid] {
								break
							}
							nt[cid] = true
						}
						for cur := int32(w); cur >= 0; cur = ps1[cur] {
							nt[g.NodeList[cur]] = true
							if cur == s1Idx {
								break
							}
						}
						ps2 := sockPrev[j]
						for cur := int32(w); cur >= 0; cur = ps2[cur] {
							nt[g.NodeList[cur]] = true
							if cur == s2Idx {
								break
							}
						}
						effPts := 0
						for k := range nt {
							if !connTree[k] && !remSet[k] {
								effPts++
							}
						}
						if effPts > 0 && effPts <= maxExtra*2 && effPts <= remBudget {
							tie := g.edgeGeoTie(s1, s2)
							candidates = append(candidates, candMove{
								sockets:  []string{s1, s2},
								newTree:  nt,
								netPts:   effPts,
								numSocks: 2,
								ratioKey: int64(effPts)*PointUnit + tie,
							})
						}
					}
				}
			}

			// (C) Exact 3-terminal Steiner trunk-segment rerouting:
			// decompose connTree into maximal degree-2 non-anchor/non-socket segments and test replacing segment P
			// with optimal 3-star (CompA -> w*, CompB -> w*, s -> w*).
			special := make(map[string]bool, len(roots)+len(anchors)+len(allSockets))
			for r := range roots {
				special[r] = true
			}
			for _, a := range anchors {
				if connTree[a] {
					special[a] = true
				}
			}
			for _, sid := range allSockets {
				if connTree[sid] {
					special[sid] = true
				}
			}
			tAdj := make(map[string][]string, len(connTree))
			for u := range connTree {
				for _, v := range g.Adj[u] {
					if connTree[v] {
						tAdj[u] = append(tAdj[u], v)
					}
				}
				if len(tAdj[u]) != 2 {
					special[u] = true
				}
			}
			specialList := make([]string, 0, len(special))
			for u := range special {
				specialList = append(specialList, u)
			}
			sort.Strings(specialList)

			visSegEdge := make(map[[2]string]bool)
			for _, u := range specialList {
				for _, nb := range tAdj[u] {
					a, b := u, nb
					if a > b {
						a, b = b, a
					}
					if visSegEdge[[2]string{a, b}] {
						continue
					}
					visSegEdge[[2]string{a, b}] = true

					internal := make(map[string]bool)
					prevU, cur := u, nb
					validChain := true
					for !special[cur] {
						internal[cur] = true
						var nxt string
						for _, w := range tAdj[cur] {
							if w != prevU {
								nxt = w
								break
							}
						}
						if nxt == "" {
							validChain = false
							break
						}
						ea, eb := cur, nxt
						if ea > eb {
							ea, eb = eb, ea
						}
						visSegEdge[[2]string{ea, eb}] = true
						prevU, cur = cur, nxt
					}
					if !validChain || len(internal) < 1 {
						continue
					}

					remTree := make(map[string]bool, len(connTree)-len(internal))
					for k := range connTree {
						if !internal[k] {
							remTree[k] = true
						}
					}
					compA := map[string]bool{u: true}
					cq := []string{u}
					for h := 0; h < len(cq); h++ {
						x := cq[h]
						for _, y := range g.Adj[x] {
							if remTree[y] && !compA[y] {
								compA[y] = true
								cq = append(cq, y)
							}
						}
					}
					compB := make(map[string]bool)
					for k := range remTree {
						if !compA[k] {
							compB[k] = true
						}
					}
					if len(compB) == 0 {
						continue
					}

					savedL := len(internal)
					hopCap := savedL + maxExtra + 3
					runMultiBFS(bufA, compA, hopCap)
					runMultiBFS(bufB, compB, hopCap)
					stA, stB := bufA.stamp, bufB.stamp

					for si, sid := range allSockets {
						if connTree[sid] {
							continue
						}
						sIdx := int32(allSocketIdx[si])
						ds := sockDist[si]
						ps := sockPrev[si]
						bestVal := 999999
						bestW := -1
						for _, w := range sockNear[si] {
							if bufA.vis[w] != stA || bufB.vis[w] != stB {
								continue
							}
							val := int(bufA.dist[w]) + int(bufB.dist[w]) + int(ds[w]) - 1 - savedL
							if val < bestVal {
								bestVal = val
								bestW = w
							}
						}
						if bestW < 0 || bestVal > maxExtra+2 {
							continue
						}
						nt := make(map[string]bool, len(remTree)+savedL+bestVal+2)
						for k := range remTree {
							nt[k] = true
						}
						for x := int32(bestW); x >= 0; x = bufA.prev[x] {
							xid := g.NodeList[x]
							if compA[xid] {
								break
							}
							nt[xid] = true
						}
						for x := int32(bestW); x >= 0; x = bufB.prev[x] {
							xid := g.NodeList[x]
							if compB[xid] {
								break
							}
							nt[xid] = true
						}
						for x := int32(bestW); x >= 0; x = ps[x] {
							nt[g.NodeList[x]] = true
							if x == sIdx {
								break
							}
						}
						newPts := 0
						for k := range nt {
							if !roots[k] && !remSet[k] {
								newPts++
							}
						}
						oldConnPts := 0
						for k := range connTree {
							if !roots[k] && !remSet[k] {
								oldConnPts++
							}
						}
						netPts := newPts - oldConnPts
						if netPts <= maxExtra && netPts <= remBudget {
							if netPts < 0 {
								netPts = 0
							}
							tie := g.edgeGeoTie(u, sid)
							candidates = append(candidates, candMove{
								sockets:  []string{sid},
								newTree:  nt,
								netPts:   netPts,
								numSocks: 1,
								ratioKey: (int64(netPts)*PointUnit + tie) * 2,
							})
						}
					}
				}
			}

			if len(candidates) == 0 {
				break
			}
			sort.Slice(candidates, func(i, j int) bool {
				if candidates[i].ratioKey != candidates[j].ratioKey {
					return candidates[i].ratioKey < candidates[j].ratioKey
				}
				return candidates[i].sockets[0] < candidates[j].sockets[0]
			})

			pickIdx := 0
			if varShift > 0 && len(candidates) > 1 {
				// Explore alternative socket corridors within +1.0 pt/socket of the top move!
				bestRatio := candidates[0].ratioKey
				tieCnt := 1
				for tieCnt < len(candidates) && candidates[tieCnt].ratioKey-bestRatio <= 2*PointUnit+50_000 {
					tieCnt++
				}
				pickIdx = varShift % tieCnt
			}

			chosen := candidates[pickIdx]
			connTree = chosen.newTree
			connPts := 0
			for k := range connTree {
				if !roots[k] && !remSet[k] {
					connPts++
				}
			}
			curTotalPts = connPts + len(remSet)
		}

		// Collect discovered Jewel Sockets (explicitly keeping any baseline sockets present in connTree!)
		// and run Exact Steiner Re-Tightening with zero-point Jewel Socket tie-breaking (jewelTieCosts).
		keptBaseSockets := make(map[string]bool)
		extraSockets := make(map[string]bool)
		for k := range connTree {
			if n := g.Nodes[k]; n != nil && n.Kind == "jewel" && !n.RefOnly && !anchorSet[k] {
				if baseJewelsSet[k] {
					keptBaseSockets[k] = true
				} else {
					extraSockets[k] = true
				}
			}
		}

		solveForExtras := func(extras map[string]bool) (*SolveResult, error) {
			tightPref := make([]string, 0, len(anchors)+len(keptBaseSockets)+len(extras))
			seen := make(map[string]bool)
			for _, a := range anchors {
				if !seen[a] {
					seen[a] = true
					tightPref = append(tightPref, a)
				}
			}
			for b := range keptBaseSockets {
				if !seen[b] {
					seen[b] = true
					tightPref = append(tightPref, b)
				}
			}
			for s := range extras {
				if !seen[s] {
					seen[s] = true
					tightPref = append(tightPref, s)
				}
			}
			sort.Strings(tightPref)
			return g.solveCore(ctx, SolveRequest{
				ClassID:         req.ClassID,
				ExtraStartNodes: req.ExtraStartNodes,
				AllowOracle:     req.AllowOracle,
				KeepAllocated:   false,
				Preferred:       tightPref,
				RemoteEligible:  req.RemoteEligible,
				RequiredSockets: req.RequiredSockets,
			}, jewelTieCosts, nil)
		}

		// Fast O(|T|) BFS-spanning-tree leaf peeler to measure socket marginal savings in microseconds!
		peelSubtree := func(srcSet map[string]bool, keep map[string]bool) map[string]bool {
			parent := make(map[string]string, len(srcSet)+len(roots))
			order := make([]string, 0, len(srcSet)+len(roots))
			for r := range roots {
				parent[r] = ""
				order = append(order, r)
			}
			sort.Strings(order)
			for h := 0; h < len(order); h++ {
				u := order[h]
				for _, v := range g.Adj[u] {
					if srcSet[v] {
						if _, seen := parent[v]; !seen {
							parent[v] = u
							order = append(order, v)
						}
					}
				}
			}
			need := make(map[string]bool, len(order))
			for r := range roots {
				need[r] = true
			}
			for k := range keep {
				if _, ok := parent[k]; ok {
					need[k] = true
				}
			}
			for idx := len(order) - 1; idx >= 0; idx-- {
				u := order[idx]
				if need[u] && parent[u] != "" {
					need[parent[u]] = true
				}
			}
			return need
		}

		buildKeepSet := func(extras map[string]bool, skipSock string) map[string]bool {
			kp := make(map[string]bool, len(roots)+len(anchors)+len(baseJewelsSet)+len(extras))
			for r := range roots {
				kp[r] = true
			}
			for _, a := range anchors {
				if !remSet[a] {
					kp[a] = true
				}
			}
			for b := range baseJewelsSet {
				if !remSet[b] {
					kp[b] = true
				}
			}
			for s := range extras {
				if s != skipSock && !remSet[s] {
					kp[s] = true
				}
			}
			return kp
		}

		pruneOverBudgetFast := func(treeMap map[string]bool) bool {
			prunedAny := false
			cur := peelSubtree(treeMap, buildKeepSet(extraSockets, ""))
			for len(extraSockets) > 0 {
				curPts := len(remSet)
				for k := range cur {
					if !roots[k] {
						curPts++
					}
				}
				jCnt := 0
				for k := range cur {
					if n := g.Nodes[k]; n != nil && n.Kind == "jewel" && !n.RefOnly {
						jCnt++
					}
				}
				addedJwls := jCnt - len(baseJewelsSet)
				addedPts := curPts - baseRes.TotalPoints
				if curPts <= pointCap && (addedJwls <= 0 || addedPts <= addedJwls*maxExtra) {
					break
				}
				extraList := make([]string, 0, len(extraSockets))
				for s := range extraSockets {
					extraList = append(extraList, s)
				}
				sort.Strings(extraList)
				worstSock := ""
				bestSaved := -999999
				var bestNext map[string]bool
				for _, s := range extraList {
					sub := peelSubtree(cur, buildKeepSet(extraSockets, s))
					saved := len(cur) - len(sub)
					if saved > bestSaved {
						bestSaved = saved
						worstSock = s
						bestNext = sub
					}
				}
				if worstSock == "" {
					break
				}
				delete(extraSockets, worstSock)
				cur = bestNext
				prunedAny = true
			}
			return prunedAny
		}

		// Pre-prune over-budget sockets on connTree in O(|T|) before invoking Steiner re-tightening!
		pruneOverBudgetFast(connTree)

		tightRes, err := solveForExtras(extraSockets)
		if err != nil {
			return nil, err
		}

		// Verify strict budget on tightened Steiner tree; if still over, fast-peel and re-tighten once!
		tightJwls := g.countJewelSockets(tightRes.Allocated)
		if len(extraSockets) > 0 && (tightRes.TotalPoints > pointCap || (tightJwls > len(baseJewelsSet) && tightRes.TotalPoints-baseRes.TotalPoints > (tightJwls-len(baseJewelsSet))*maxExtra)) {
			tConn := make(map[string]bool, len(roots)+len(tightRes.Allocated))
			for r := range roots {
				tConn[r] = true
			}
			tRem := make(map[string]bool, len(tightRes.RemoteAllocated))
			for _, r := range tightRes.RemoteAllocated {
				tRem[r] = true
			}
			for _, a := range tightRes.Allocated {
				if !tRem[a] {
					tConn[a] = true
				}
			}
			if pruneOverBudgetFast(tConn) {
				if tr2, err2 := solveForExtras(extraSockets); err2 == nil {
					tightRes = tr2
				}
			}
		}

		// Post-tighten multi-hop harvest & at-cap expensive-for-cheap socket upgrade (up to 6 rounds):
		// Reclaims passive points freed when Steiner re-tightening removes cycles, and upgrades expensive
		// detour sockets into cheaper local sockets (or 1-for-2 socket gains) when hitting pointCap!
		for polish := 0; polish < 6; polish++ {
			tSet := make(map[string]bool, len(roots)+len(tightRes.Allocated))
			for r := range roots {
				tSet[r] = true
			}
			tRem := make(map[string]bool, len(tightRes.RemoteAllocated))
			for _, r := range tightRes.RemoteAllocated {
				tRem[r] = true
			}
			for _, a := range tightRes.Allocated {
				if !tRem[a] {
					tSet[a] = true
				}
			}
			curJwls := g.countJewelSockets(tightRes.Allocated)
			remB := pointCap - tightRes.TotalPoints
			runMultiBFS(bufT, tSet, harvestHop)
			stPost := bufT.stamp

			bestAdd := ""
			bestH := 999
			for si, sid := range allSockets {
				if tSet[sid] {
					continue
				}
				sIdx := allSocketIdx[si]
				if bufT.vis[sIdx] == stPost {
					h := int(bufT.dist[sIdx])
					if h >= 1 && h <= harvestHop && h <= remB {
						newAddedJwls := (curJwls + 1) - len(baseJewelsSet)
						newAddedPts := (tightRes.TotalPoints + h) - baseRes.TotalPoints
						if (newAddedJwls <= 0 || newAddedPts <= newAddedJwls*maxExtra) && h < bestH {
							bestH = h
							bestAdd = sid
						}
					}
				}
			}
			if bestAdd != "" {
				extraSockets[bestAdd] = true
				if trNext, errN := solveForExtras(extraSockets); errN == nil {
					nj := g.countJewelSockets(trNext.Allocated)
					if trNext.TotalPoints <= pointCap && nj > curJwls && (nj <= len(baseJewelsSet) || trNext.TotalPoints-baseRes.TotalPoints <= (nj-len(baseJewelsSet))*maxExtra) {
						tightRes = trNext
						continue
					}
				}
				delete(extraSockets, bestAdd)
			}

			if len(extraSockets) > 0 {
				var cheapSocks []string
				dPostVal := make(map[string]int, 16)
				for si, sid := range allSockets {
					if !tSet[sid] {
						sIdx := allSocketIdx[si]
						if bufT.vis[sIdx] == stPost {
							if h := int(bufT.dist[sIdx]); h >= 1 && h <= 3 {
								cheapSocks = append(cheapSocks, sid)
								dPostVal[sid] = h
							}
						}
					}
				}
				if len(cheapSocks) > 0 {
					sort.Slice(cheapSocks, func(i, j int) bool {
						if dPostVal[cheapSocks[i]] != dPostVal[cheapSocks[j]] {
							return dPostVal[cheapSocks[i]] < dPostVal[cheapSocks[j]]
						}
						return cheapSocks[i] < cheapSocks[j]
					})
					curPeel := peelSubtree(tSet, buildKeepSet(extraSockets, ""))
					worstS := ""
					bestSaved := 0
					for s := range extraSockets {
						sub := peelSubtree(curPeel, buildKeepSet(extraSockets, s))
						if sv := len(curPeel) - len(sub); sv > bestSaved || (sv == bestSaved && s > worstS) {
							bestSaved = sv
							worstS = s
						}
					}
					if worstS != "" && bestSaved >= 3 {
						swapped := false
						if len(cheapSocks) >= 2 && dPostVal[cheapSocks[0]]+dPostVal[cheapSocks[1]] <= bestSaved+remB {
							s1, s2 := cheapSocks[0], cheapSocks[1]
							delete(extraSockets, worstS)
							extraSockets[s1] = true
							extraSockets[s2] = true
							if trSwap, errS := solveForExtras(extraSockets); errS == nil {
								nj := g.countJewelSockets(trSwap.Allocated)
								if trSwap.TotalPoints <= pointCap && nj > curJwls && (nj <= len(baseJewelsSet) || trSwap.TotalPoints-baseRes.TotalPoints <= (nj-len(baseJewelsSet))*maxExtra) {
									tightRes = trSwap
									swapped = true
								}
							}
							if !swapped {
								delete(extraSockets, s1)
								delete(extraSockets, s2)
								extraSockets[worstS] = true
							}
						}
						if !swapped && dPostVal[cheapSocks[0]] <= bestSaved-2 {
							s1 := cheapSocks[0]
							delete(extraSockets, worstS)
							extraSockets[s1] = true
							if trSwap, errS := solveForExtras(extraSockets); errS == nil {
								nj := g.countJewelSockets(trSwap.Allocated)
								if trSwap.TotalPoints <= tightRes.TotalPoints-2 && nj >= curJwls {
									tightRes = trSwap
									swapped = true
								}
							}
							if !swapped {
								delete(extraSockets, s1)
								extraSockets[worstS] = true
							}
						}
						if swapped {
							continue
						}
					}
				}
			}
			break
		}

		return tightRes, nil
	}

	type candEntry struct {
		res          *SolveResult
		jewels       int
		points       int
		travelShared int
		sockSig      string
	}
	profileRes := make([]*SolveResult, 5)
	var wg sync.WaitGroup
	var progMu sync.Mutex
	completed := 0

	for profile := 0; profile < 5; profile++ {
		p := profile
		wg.Add(1)
		go func() {
			defer wg.Done()
			if ctx.Err() != nil {
				return
			}
			var trunkRes *SolveResult
			if p == 0 {
				trunkRes = baseRes
			} else {
				costs := makeCustomCosts(p)
				tr, errP := g.solveCore(ctx, baseReq, costs, nil)
				if errP != nil {
					return
				}
				trunkRes = tr
			}
			candRes, errA := augmentAndTighten(trunkRes, p)
			if errA == nil && candRes != nil && candRes.TotalPoints <= pointCap {
				profileRes[p] = candRes
			}
			progMu.Lock()
			completed++
			report("solving", 25.0+float64(completed)*14.0)
			progMu.Unlock()
		}()
	}
	wg.Wait()
	if err := ctx.Err(); err != nil {
		return nil, ErrCanceled
	}

	var pool []candEntry
	seenSig := make(map[string]int) // sockSig -> index in pool
	for profile := 0; profile < 5; profile++ {
		candRes := profileRes[profile]
		if candRes == nil {
			continue
		}
		jCnt := g.countJewelSockets(candRes.Allocated)
		var sList []string
		shared := 0
		for _, a := range candRes.Allocated {
			if n := g.Nodes[a]; n != nil && n.Kind == "jewel" && !n.RefOnly {
				sList = append(sList, a)
			}
			if baseTravelSet[a] {
				shared++
			}
		}
		sort.Strings(sList)
		sig := fmt.Sprintf("%v", sList)
		entry := candEntry{
			res:          candRes,
			jewels:       jCnt,
			points:       candRes.TotalPoints,
			travelShared: shared,
			sockSig:      sig,
		}
		if idx, exists := seenSig[sig]; exists {
			if entry.points < pool[idx].points || (entry.points == pool[idx].points && entry.travelShared < pool[idx].travelShared) {
				pool[idx] = entry
			}
		} else {
			seenSig[sig] = len(pool)
			pool = append(pool, entry)
		}
	}

	var bestFinal *SolveResult
	if len(pool) == 0 {
		bestFinal = baseRes
	} else {
		// Global Socket-Maximizing Ranking ("在整体上获得更多的孔位"):
		//   1) Strictly MORE total Jewel Sockets (within pointCap & <= maxExtra avg extra pts/socket)
		//   2) FEWER total passive points among equal-socket routes
		//   3) LOWER overlap with original travel highway (more distinct detour corridor!)
		sort.Slice(pool, func(i, j int) bool {
			if pool[i].jewels != pool[j].jewels {
				return pool[i].jewels > pool[j].jewels
			}
			if pool[i].points != pool[j].points {
				return pool[i].points < pool[j].points
			}
			return pool[i].travelShared < pool[j].travelShared
		})

		// Filter out baseline 0-gain entries when at least one gained-jewel corridor exists, so Variation cycles real jewel routes!
		var gainedPool []candEntry
		for _, e := range pool {
			if e.jewels > len(baseJewelsSet) {
				gainedPool = append(gainedPool, e)
			}
		}
		if len(gainedPool) > 0 {
			pick := 0
			if req.Variation > 0 {
				pick = req.Variation % len(gainedPool)
			}
			bestFinal = gainedPool[pick].res
		} else {
			bestFinal = pool[0].res
		}
	}

	var gained []string
	for _, a := range bestFinal.Allocated {
		if n := g.Nodes[a]; n != nil && n.Kind == "jewel" && !n.RefOnly && !baseJewelsSet[a] {
			gained = append(gained, a)
		}
	}
	sort.Strings(gained)

	bestFinal.Mode = "max_jewels"
	bestFinal.BaselinePoints = baseRes.TotalPoints
	bestFinal.BaselineJewels = len(baseJewelsSet)
	bestFinal.TotalJewels = g.countJewelSockets(bestFinal.Allocated)
	bestFinal.GainedJewels = gained
	bestFinal.AddedPoints = bestFinal.TotalPoints - baseRes.TotalPoints
	bestFinal.ElapsedMs = time.Since(t0).Milliseconds()

	report("applying", 100)
	return bestFinal, nil
}

// solveCore finds the minimum-cost Steiner tree connecting Preferred (and preserved Allocated when KeepAllocated is true),
// supporting exact From Nothing / Controlled Metamorphosis remote allocation and optional customNodeCosts.
func (g *Graph) solveCore(
	ctx context.Context,
	req SolveRequest,
	customNodeCosts map[string]int64,
	onProgress func(ProgressUpdate),
) (*SolveResult, error) {
	return g.solveCoreWithForbid(ctx, req, customNodeCosts, nil, onProgress)
}

func (g *Graph) solveCoreWithForbid(
	ctx context.Context,
	req SolveRequest,
	customNodeCosts map[string]int64,
	forbidNodes map[string]bool,
	onProgress func(ProgressUpdate),
) (*SolveResult, error) {
	t0 := time.Now()
	report := func(stage string, pct float64) {
		if onProgress != nil {
			onProgress(ProgressUpdate{
				Stage:      stage,
				Percent:    math.Max(0, math.Min(100, pct)),
				ElapsedSec: int(time.Since(t0).Seconds()),
			})
		}
	}

	startNode, ok := g.ClassStart[req.ClassID]
	if !ok || startNode == "" {
		return nil, ErrInvalidClass
	}
	roots := g.buildRootSet(startNode, req.ExtraStartNodes)

	report("preparing", 5)

	remoteEligSet := make(map[string]bool, len(req.RemoteEligible))
	for _, r := range req.RemoteEligible {
		if !roots[r] && g.IsNodeAllowed(r, startNode, req.AllowOracle) {
			remoteEligSet[r] = true
		}
	}

	prefSet := make(map[string]bool, len(req.Preferred)+len(req.RequiredSockets))
	for _, p := range req.Preferred {
		if roots[p] {
			continue
		}
		if !g.IsNodeAllowed(p, startNode, req.AllowOracle) {
			return nil, fmt.Errorf("%w: %s", ErrUnreachableTarget, p)
		}
		prefSet[p] = true
	}
	for _, s := range req.RequiredSockets {
		if roots[s] {
			continue
		}
		if g.IsNodeAllowed(s, startNode, req.AllowOracle) {
			prefSet[s] = true
			delete(remoteEligSet, s)
		}
	}
	if err := g.ExpandConditionalPrereqs(prefSet, startNode, req.AllowOracle); err != nil {
		return nil, err
	}

	baseRoot := make(map[string]bool, len(roots)+len(req.Allocated))
	for r := range roots {
		baseRoot[r] = true
	}
	mustRemoteOrConnect := make(map[string]bool)
	extraTerminals := make(map[string]bool)
	initialCount := 0
	plannedSet := make(map[string]bool, len(prefSet)+len(req.Allocated)+8)
	for r := range roots {
		plannedSet[r] = true
	}
	for p := range prefSet {
		plannedSet[p] = true
	}

	if req.KeepAllocated {
		validAlloc := make(map[string]bool, len(req.Allocated)+len(req.RemoteAllocated))
		for _, a := range req.Allocated {
			if !roots[a] && g.IsNodeAllowed(a, startNode, req.AllowOracle) {
				validAlloc[a] = true
			}
		}
		for _, ra := range req.RemoteAllocated {
			if !roots[ra] && g.IsNodeAllowed(ra, startNode, req.AllowOracle) {
				validAlloc[ra] = true
			}
		}
		for {
			removed := false
			combined := make(map[string]bool, len(validAlloc)+len(prefSet))
			for k := range prefSet {
				combined[k] = true
			}
			for k := range validAlloc {
				combined[k] = true
			}
			for a := range validAlloc {
				if !g.IsCondSatisfied(a, combined) {
					delete(validAlloc, a)
					removed = true
				}
			}
			if !removed {
				break
			}
		}
		for a := range validAlloc {
			plannedSet[a] = true
		}
		q := make([]string, 0, len(roots)+len(validAlloc))
		for r := range roots {
			q = append(q, r)
		}
		sort.Strings(q)
		for len(q) > 0 {
			u := q[0]
			q = q[1:]
			for _, v := range g.Adj[u] {
				if validAlloc[v] && !baseRoot[v] {
					baseRoot[v] = true
					q = append(q, v)
				}
			}
		}
		initialCount = len(baseRoot) - len(roots)
		for a := range validAlloc {
			if !baseRoot[a] {
				if remoteEligSet[a] {
					mustRemoteOrConnect[a] = true
					initialCount++
				} else {
					extraTerminals[a] = true
				}
			}
		}
	}

	for p := range prefSet {
		if baseRoot[p] {
			continue
		}
		if remoteEligSet[p] {
			mustRemoteOrConnect[p] = true
		} else {
			extraTerminals[p] = true
		}
	}

	terminals := make([]string, 0, len(extraTerminals))
	for t := range extraTerminals {
		if !baseRoot[t] {
			terminals = append(terminals, t)
		}
	}
	sort.Strings(terminals)

	finalizeOutput := func(connectedMap map[string]bool, exact bool) *SolveResult {
		allAlloc := make(map[string]bool, len(connectedMap)+len(mustRemoteOrConnect))
		for k := range connectedMap {
			if !roots[k] {
				allAlloc[k] = true
			}
		}
		for r := range mustRemoteOrConnect {
			if !roots[r] {
				allAlloc[r] = true
			}
		}

		connVis := make(map[string]bool, len(roots)+len(allAlloc))
		fq := make([]string, 0, len(roots)+len(allAlloc))
		for r := range roots {
			connVis[r] = true
			fq = append(fq, r)
		}
		sort.Strings(fq)
		for len(fq) > 0 {
			u := fq[0]
			fq = fq[1:]
			for _, v := range g.Adj[u] {
				if allAlloc[v] && !connVis[v] {
					connVis[v] = true
					fq = append(fq, v)
				}
			}
		}

		outList := make([]string, 0, len(allAlloc))
		var remList []string
		for k := range allAlloc {
			outList = append(outList, k)
			if !connVis[k] {
				remList = append(remList, k)
			}
		}
		sort.Strings(outList)
		sort.Strings(remList)
		return &SolveResult{
			Allocated:       outList,
			RemoteAllocated: remList,
			AddedPoints:     max(0, len(outList)-initialCount),
			TotalPoints:     len(outList),
			Exact:           exact,
			ElapsedMs:       time.Since(t0).Milliseconds(),
		}
	}

	if len(terminals) == 0 {
		// Run the same stale attribute cleanup as the path-building case.
		if req.KeepAllocated {
			protected := cloneBoolMap(prefSet)
			for id := range mustRemoteOrConnect {
				protected[id] = true
			}
			g.pruneDeadEndAttrLeaves(baseRoot, protected, roots)
		}
		return finalizeOutput(baseRoot, true), nil
	}

	idToIdx := make(map[string]int, len(g.Nodes))
	idxToID := []string{"__ROOT__"}
	idToIdx["__ROOT__"] = 0

	vis := make(map[string]bool, len(g.Nodes))
	bfs := make([]string, 0, len(g.Nodes))
	for b := range baseRoot {
		vis[b] = true
		bfs = append(bfs, b)
	}
	sort.Strings(bfs)
	for head := 0; head < len(bfs); head++ {
		u := bfs[head]
		for _, v := range g.Adj[u] {
			if vis[v] || (forbidNodes != nil && forbidNodes[v] && !baseRoot[v]) || !g.IsNodeAllowed(v, startNode, req.AllowOracle) || !g.IsCondSatisfied(v, plannedSet) {
				continue
			}
			vis[v] = true
			idToIdx[v] = len(idxToID)
			idxToID = append(idxToID, v)
			bfs = append(bfs, v)
		}
	}

	isTerm := make([]bool, len(idxToID))
	isTerm[0] = true
	for _, t := range terminals {
		idx, ok := idToIdx[t]
		if !ok {
			return nil, fmt.Errorf("%w: %s", ErrUnreachableTarget, t)
		}
		isTerm[idx] = true
	}

	if customNodeCosts == nil && len(prefSet) > 0 {
		customNodeCosts = g.buildAffinityNodeCosts(prefSet)
	}

	nVerts := len(idxToID)
	vertUnitCost := make([]int64, nVerts)
	vertUnitCost[0] = 0
	for i := 1; i < nVerts; i++ {
		nid := idxToID[i]
		if mustRemoteOrConnect[nid] {
			vertUnitCost[i] = 0
		} else if customNodeCosts != nil {
			if c, ok := customNodeCosts[nid]; ok {
				vertUnitCost[i] = c
			} else {
				vertUnitCost[i] = PointUnit
			}
		} else {
			vertUnitCost[i] = PointUnit
		}
	}

	minRootTie := make(map[int]int64, 32)
	rawAdj := make([][]int, nVerts)
	seenNB := make([]int, nVerts)
	seenStamp := 1
	// Super-root 0 neighbors (deduplicated via stamp array — zero per-vertex maps!)
	for b := range baseRoot {
		bIdx, okB := g.NodeIdx[b]
		if !okB {
			continue
		}
		nbs := g.AdjIdx[bIdx]
		ties := g.EdgeTie[bIdx]
		for j, nbIdx := range nbs {
			nb := g.NodeList[nbIdx]
			if !baseRoot[nb] {
				if vIdx, ok := idToIdx[nb]; ok {
					if seenNB[vIdx] != seenStamp {
						seenNB[vIdx] = seenStamp
						rawAdj[0] = append(rawAdj[0], vIdx)
					}
					tie := ties[j]
					if old, exists := minRootTie[vIdx]; !exists || tie < old {
						minRootTie[vIdx] = tie
					}
				}
			}
		}
	}
	for i := 1; i < nVerts; i++ {
		seenStamp++
		nid := idxToID[i]
		uIdx, okU := g.NodeIdx[nid]
		if !okU {
			continue
		}
		for _, nbIdx := range g.AdjIdx[uIdx] {
			nb := g.NodeList[nbIdx]
			var vIdx int
			if baseRoot[nb] {
				vIdx = 0
			} else if vi, ok := idToIdx[nb]; ok {
				vIdx = vi
			} else {
				continue
			}
			if vIdx != i && seenNB[vIdx] != seenStamp {
				seenNB[vIdx] = seenStamp
				rawAdj[i] = append(rawAdj[i], vIdx)
			}
		}
	}

	globalEdgeTie := func(uGlobal, vGlobal int) int64 {
		if uGlobal == 0 {
			if t, ok := minRootTie[vGlobal]; ok {
				return t
			}
			return 30
		}
		if vGlobal == 0 {
			if t, ok := minRootTie[uGlobal]; ok {
				return t
			}
			return 30
		}
		return g.edgeGeoTie(idxToID[uGlobal], idxToID[vGlobal])
	}

	// Reduction 1: Iterative degree-1 non-terminal leaf pruning (flat slices — zero map churn!)
	alive := make([]bool, nVerts)
	deg := make([]int, nVerts)
	leafQ := make([]int, 0, nVerts)
	for i := 0; i < nVerts; i++ {
		alive[i] = true
		deg[i] = len(rawAdj[i])
		if !isTerm[i] && deg[i] <= 1 {
			leafQ = append(leafQ, i)
		}
	}
	for head := 0; head < len(leafQ); head++ {
		u := leafQ[head]
		if !alive[u] || isTerm[u] || deg[u] > 1 {
			continue
		}
		alive[u] = false
		for _, v := range rawAdj[u] {
			if !alive[v] {
				continue
			}
			deg[v]--
			if !isTerm[v] && deg[v] <= 1 {
				leafQ = append(leafQ, v)
			}
		}
	}

	if err := ctx.Err(); err != nil {
		return nil, ErrCanceled
	}
	report("preparing", 20)

	adj := make([][]int, nVerts)
	for u := 0; u < nVerts; u++ {
		if !alive[u] {
			continue
		}
		src := rawAdj[u]
		row := make([]int, 0, deg[u])
		for _, v := range src {
			if alive[v] {
				row = append(row, v)
			}
		}
		sort.Ints(row)
		adj[u] = row
	}

	// Reduction 2: Tarjan Biconnected Components (Block-Cut Tree)
	blocks, blockRoots, forcedVerts := decomposeBlocks(nVerts, adj, isTerm)
	for _, fv := range forcedVerts {
		isTerm[fv] = true
	}

	report("solving", 30)

	selectedVerts := make([]bool, nVerts)
	selectedVerts[0] = true
	for i := 0; i < nVerts; i++ {
		if isTerm[i] {
			selectedVerts[i] = true
		}
	}

	allExact := true
	totalBlocks := len(blocks)
	if totalBlocks == 0 {
		totalBlocks = 1
	}

	for bi, blk := range blocks {
		if err := ctx.Err(); err != nil {
			return nil, ErrCanceled
		}
		bRoot := blockRoots[bi]
		subChosen, subExact, err := solveBlock(ctx, blk, bRoot, adj, isTerm, vertUnitCost, globalEdgeTie, func(subPct float64) {
			overall := 30.0 + (float64(bi)+subPct/100.0)/float64(totalBlocks)*62.0
			report("solving", overall)
		})
		if err != nil {
			return nil, err
		}
		if !subExact {
			allExact = false
		}
		for _, v := range subChosen {
			selectedVerts[v] = true
		}
		report("solving", 30.0+float64(bi+1)/float64(totalBlocks)*62.0)
	}

	report("applying", 95)

	selectedVerts = pruneRedundantSteiner(0, selectedVerts, isTerm, adj, vertUnitCost)
	if !allExact {
		selectedVerts = optimizeKeyPathExchange(0, selectedVerts, isTerm, adj, vertUnitCost, globalEdgeTie)
		selectedVerts = optimizeKeyVertexRelocation(0, selectedVerts, isTerm, adj, vertUnitCost, globalEdgeTie)
		selectedVerts = optimizeKeyPathExchange(0, selectedVerts, isTerm, adj, vertUnitCost, globalEdgeTie)
		selectedVerts = pruneRedundantSteiner(0, selectedVerts, isTerm, adj, vertUnitCost)
	}

	connectedSet := make(map[string]bool, len(baseRoot)+len(terminals)*4)
	for b := range baseRoot {
		if !roots[b] {
			connectedSet[b] = true
		}
	}
	for i := 1; i < nVerts; i++ {
		if selectedVerts[i] {
			connectedSet[idxToID[i]] = true
		}
	}

	if req.KeepAllocated {
		postProt := make(map[string]bool, len(prefSet)+len(mustRemoteOrConnect))
		for p := range prefSet {
			postProt[p] = true
		}
		for r := range mustRemoteOrConnect {
			postProt[r] = true
		}
		g.pruneDeadEndAttrLeaves(connectedSet, postProt, roots)
	}

	report("applying", 100)
	return finalizeOutput(connectedSet, allExact), nil
}

func decomposeBlocks(n int, adj [][]int, isTerm []bool) (activeBlocks [][]int, blockRoots []int, forcedCuts []int) {
	dfn := make([]int, n)
	low := make([]int, n)
	timer := 0
	type edgePair struct{ u, v int }
	var edgeStack []edgePair
	var rawBlocks [][]int

	type frame struct {
		u, parent, idx int
	}
	var dfsStack []frame
	timer++
	dfn[0] = timer
	low[0] = timer
	dfsStack = append(dfsStack, frame{u: 0, parent: -1, idx: 0})

	for len(dfsStack) > 0 {
		top := &dfsStack[len(dfsStack)-1]
		u := top.u
		if top.idx < len(adj[u]) {
			v := adj[u][top.idx]
			top.idx++
			if v == top.parent {
				continue
			}
			if dfn[v] == 0 {
				edgeStack = append(edgeStack, edgePair{u, v})
				timer++
				dfn[v] = timer
				low[v] = timer
				dfsStack = append(dfsStack, frame{u: v, parent: u, idx: 0})
			} else if dfn[v] < dfn[u] {
				edgeStack = append(edgeStack, edgePair{u, v})
				if dfn[v] < low[u] {
					low[u] = dfn[v]
				}
			}
		} else {
			dfsStack = dfsStack[:len(dfsStack)-1]
			if len(dfsStack) > 0 {
				p := dfsStack[len(dfsStack)-1].u
				if low[u] < low[p] {
					low[p] = low[u]
				}
				if low[u] >= dfn[p] {
					vset := make(map[int]struct{})
					for len(edgeStack) > 0 {
						e := edgeStack[len(edgeStack)-1]
						edgeStack = edgeStack[:len(edgeStack)-1]
						vset[e.u] = struct{}{}
						vset[e.v] = struct{}{}
						if (e.u == p && e.v == u) || (e.u == u && e.v == p) {
							break
						}
					}
					bverts := make([]int, 0, len(vset))
					for x := range vset {
						bverts = append(bverts, x)
					}
					sort.Ints(bverts)
					rawBlocks = append(rawBlocks, bverts)
				}
			}
		}
	}

	if len(rawBlocks) == 0 {
		return nil, nil, nil
	}

	numB := len(rawBlocks)
	bcN := n + numB
	bcAdj := make([][]int, bcN)
	for bi, bv := range rawBlocks {
		bNode := n + bi
		for _, v := range bv {
			bcAdj[v] = append(bcAdj[v], bNode)
			bcAdj[bNode] = append(bcAdj[bNode], v)
		}
	}

	bcParent := make([]int, bcN)
	for i := range bcParent {
		bcParent[i] = -1
	}
	bcOrder := make([]int, 0, bcN)
	visBC := make([]bool, bcN)
	visBC[0] = true
	bcOrder = append(bcOrder, 0)
	for head := 0; head < len(bcOrder); head++ {
		u := bcOrder[head]
		for _, v := range bcAdj[u] {
			if !visBC[v] {
				visBC[v] = true
				bcParent[v] = u
				bcOrder = append(bcOrder, v)
			}
		}
	}

	hasTermSub := make([]bool, bcN)
	for i := 1; i < n; i++ {
		if isTerm[i] && visBC[i] {
			hasTermSub[i] = true
		}
	}
	for idx := len(bcOrder) - 1; idx >= 1; idx-- {
		u := bcOrder[idx]
		p := bcParent[u]
		if hasTermSub[u] && p >= 0 {
			hasTermSub[p] = true
		}
	}

	forcedMap := make(map[int]bool)
	for bi, bv := range rawBlocks {
		bNode := n + bi
		if !visBC[bNode] || !hasTermSub[bNode] {
			continue
		}
		bRoot := bcParent[bNode]
		if bRoot < 0 {
			bRoot = 0
		}
		if bRoot != 0 && !forcedMap[bRoot] {
			forcedMap[bRoot] = true
			forcedCuts = append(forcedCuts, bRoot)
		}
		for _, v := range bcAdj[bNode] {
			if bcParent[v] == bNode && hasTermSub[v] && !forcedMap[v] {
				forcedMap[v] = true
				forcedCuts = append(forcedCuts, v)
			}
		}
		activeBlocks = append(activeBlocks, bv)
		blockRoots = append(blockRoots, bRoot)
	}
	return activeBlocks, blockRoots, forcedCuts
}

type contractedEdge struct {
	to      int
	cost    int64 // scaled vertex weights along internal degree-2 chain + geometric tie-breaker
	tieCost int64 // pure geometric tie-breaker along this contracted edge
	chain   []int // global vertex indices along the chain (from -> to)
}

func solveBlock(
	ctx context.Context,
	blockVerts []int,
	blockRootGlobal int,
	globalAdj [][]int,
	globalIsTerm []bool,
	vertUnitCost []int64,
	edgeTieFn func(int, int) int64,
	onSubProgress func(float64),
) ([]int, bool, error) {
	if len(blockVerts) <= 2 {
		var out []int
		for _, v := range blockVerts {
			if v == blockRootGlobal || globalIsTerm[v] {
				out = append(out, v)
			}
		}
		return out, true, nil
	}

	nTotal := len(globalAdj)
	inBlock := make([]bool, nTotal)
	for _, v := range blockVerts {
		inBlock[v] = true
	}

	bAdj := make([][]int, len(blockVerts))
	g2b := make([]int, nTotal)
	for i := range g2b {
		g2b[i] = -1
	}
	for bi, gv := range blockVerts {
		g2b[gv] = bi
	}
	bDeg := make([]int, len(blockVerts))
	for bi, u := range blockVerts {
		row := make([]int, 0, len(globalAdj[u]))
		for _, v := range globalAdj[u] {
			if inBlock[v] {
				row = append(row, v)
			}
		}
		bAdj[bi] = row
		bDeg[bi] = len(row)
	}
	isKeep := func(v int) bool {
		return v == blockRootGlobal || globalIsTerm[v]
	}
	alive := make([]bool, nTotal)
	q := make([]int, 0, len(blockVerts))
	for bi, u := range blockVerts {
		alive[u] = true
		if !isKeep(u) && bDeg[bi] <= 1 {
			q = append(q, u)
		}
	}
	for head := 0; head < len(q); head++ {
		u := q[head]
		ubi := g2b[u]
		if !alive[u] || isKeep(u) || bDeg[ubi] > 1 {
			continue
		}
		alive[u] = false
		for _, v := range bAdj[ubi] {
			if !alive[v] {
				continue
			}
			vbi := g2b[v]
			bDeg[vbi]--
			if !isKeep(v) && bDeg[vbi] <= 1 {
				q = append(q, v)
			}
		}
	}

	isSuper := make([]bool, nTotal)
	superList := make([]int, 0, len(blockVerts))
	for bi, u := range blockVerts {
		if !alive[u] {
			continue
		}
		if isKeep(u) || bDeg[bi] != 2 {
			isSuper[u] = true
			superList = append(superList, u)
		}
	}
	if len(superList) == 0 {
		return []int{blockRootGlobal}, true, nil
	}
	sort.Ints(superList)
	g2l := make([]int, nTotal)
	for i := range g2l {
		g2l[i] = -1
	}
	for li, gv := range superList {
		g2l[gv] = li
	}
	mVerts := len(superList)
	rootLocal := g2l[blockRootGlobal]

	type pairKey struct{ a, b int }
	bestEdge := make(map[pairKey]contractedEdge, mVerts*2)

	visitedChainVert := make([]bool, nTotal)
	for _, uGlobal := range superList {
		uLocal := g2l[uGlobal]
		for _, first := range bAdj[g2b[uGlobal]] {
			if !alive[first] {
				continue
			}
			if isSuper[first] {
				vLocal := g2l[first]
				if uLocal < vLocal {
					pk := pairKey{uLocal, vLocal}
					directTie := edgeTieFn(uGlobal, first)
					if old, exists := bestEdge[pk]; !exists || directTie < old.cost {
						bestEdge[pk] = contractedEdge{to: vLocal, cost: directTie, tieCost: directTie, chain: nil}
					}
				}
				continue
			}
			if visitedChainVert[first] {
				continue
			}
			var chain []int
			var chainCost int64
			var chainTie int64
			prev := uGlobal
			cur := first
			valid := true
			for !isSuper[cur] {
				visitedChainVert[cur] = true
				chain = append(chain, cur)
				tStep := edgeTieFn(prev, cur)
				chainTie += tStep
				chainCost += tStep + vertUnitCost[cur]
				var next int
				foundNext := false
				for _, nb := range bAdj[g2b[cur]] {
					if alive[nb] && nb != prev {
						next = nb
						foundNext = true
						break
					}
				}
				if !foundNext {
					valid = false
					break
				}
				prev = cur
				cur = next
			}
			if !valid {
				continue
			}
			tLast := edgeTieFn(prev, cur)
			chainTie += tLast
			chainCost += tLast
			vLocal := g2l[cur]
			if uLocal == vLocal {
				continue
			}
			a, b := uLocal, vLocal
			cSlice := chain
			if a > b {
				a, b = b, a
				rev := make([]int, len(chain))
				for i := range chain {
					rev[i] = chain[len(chain)-1-i]
				}
				cSlice = rev
			}
			pk := pairKey{a, b}
			if old, exists := bestEdge[pk]; !exists || chainCost < old.cost {
				bestEdge[pk] = contractedEdge{to: b, cost: chainCost, tieCost: chainTie, chain: cSlice}
			}
		}
	}

	cAdj := make([][]contractedEdge, mVerts)
	for pk, ce := range bestEdge {
		a, b := pk.a, pk.b
		cAdj[a] = append(cAdj[a], contractedEdge{to: b, cost: ce.cost, tieCost: ce.tieCost, chain: ce.chain})
		rev := make([]int, len(ce.chain))
		for i := range ce.chain {
			rev[i] = ce.chain[len(ce.chain)-1-i]
		}
		cAdj[b] = append(cAdj[b], contractedEdge{to: a, cost: ce.cost, tieCost: ce.tieCost, chain: rev})
	}
	for i := range cAdj {
		sort.Slice(cAdj[i], func(a, b int) bool { return cAdj[i][a].to < cAdj[i][b].to })
	}

	nodeWeight := make([]int64, mVerts)
	var nonRootTerms []int
	for li, gv := range superList {
		if li == rootLocal {
			nodeWeight[li] = 0
		} else {
			nodeWeight[li] = vertUnitCost[gv]
			if globalIsTerm[gv] {
				nonRootTerms = append(nonRootTerms, li)
			}
		}
	}

	if len(nonRootTerms) == 0 {
		return []int{blockRootGlobal}, true, nil
	}

	if len(nonRootTerms) <= 12 {
		chosenGlobal, err := dreyfusWagnerExact(ctx, mVerts, rootLocal, nonRootTerms, nodeWeight, cAdj, superList, nil, onSubProgress)
		if err != nil {
			return nil, false, err
		}
		return chosenGlobal, true, nil
	}

	chosenGlobal, exactLike, err := solveLargeBlockLNS(ctx, mVerts, rootLocal, nonRootTerms, nodeWeight, cAdj, superList, vertUnitCost, onSubProgress)
	return chosenGlobal, exactLike, err
}

type pqItem struct {
	v    int
	dist int64
}

// Concrete zero-allocation 4-ary min-heap (halves tree depth vs binary heap and fits 4 children in 1 cache line).
type minHeap []pqItem

func (h *minHeap) init() {
	a := *h
	n := len(a)
	for i := (n - 2) / 4; i >= 0; i-- {
		h.down(i)
	}
}

func (h *minHeap) push(v int, dist int64) {
	*h = append(*h, pqItem{v: v, dist: dist})
	a := *h
	i := len(a) - 1
	for i > 0 {
		p := (i - 1) >> 2
		if a[p].dist <= a[i].dist {
			break
		}
		a[p], a[i] = a[i], a[p]
		i = p
	}
}

func (h *minHeap) pop() pqItem {
	a := *h
	top := a[0]
	last := len(a) - 1
	a[0] = a[last]
	*h = a[:last]
	if last > 0 {
		h.down(0)
	}
	return top
}

func (h *minHeap) down(i int) {
	a := *h
	n := len(a)
	for {
		c := i*4 + 1
		if c >= n {
			break
		}
		sm := c
		smD := a[c].dist
		end := c + 4
		if end > n {
			end = n
		}
		for j := c + 1; j < end; j++ {
			if a[j].dist < smD {
				sm = j
				smD = a[j].dist
			}
		}
		if a[i].dist <= smD {
			break
		}
		a[i], a[sm] = a[sm], a[i]
		i = sm
	}
}

// dwScratch holds reusable DP tables across LNS windows to cut repeated multi-MB allocations.
type dwScratch struct {
	dp         []int64
	parentKind []uint8
	parentArg  []int32
	parentEdge []int16
	pq         minHeap
}

func (s *dwScratch) ensure(total int) {
	if cap(s.dp) < total {
		s.dp = make([]int64, total)
		s.parentKind = make([]uint8, total)
		s.parentArg = make([]int32, total)
		s.parentEdge = make([]int16, total)
	} else {
		s.dp = s.dp[:total]
		s.parentKind = s.parentKind[:total]
		s.parentArg = s.parentArg[:total]
		s.parentEdge = s.parentEdge[:total]
	}
}

func dreyfusWagnerExact(
	ctx context.Context,
	m int,
	rootLocal int,
	terms []int,
	nodeWeight []int64,
	cAdj [][]contractedEdge,
	superList []int,
	scratch *dwScratch,
	onSubProgress func(float64),
) ([]int, error) {
	k := len(terms)
	numMasks := 1 << k
	total := numMasks * m

	if scratch == nil {
		scratch = &dwScratch{}
	}
	scratch.ensure(total)
	dp := scratch.dp
	parentKind := scratch.parentKind
	parentArg := scratch.parentArg
	parentEdge := scratch.parentEdge
	pq := scratch.pq

	for i := 0; i < total; i++ {
		dp[i] = infCost
		parentKind[i] = 0
	}
	for ti, tv := range terms {
		dp[(1<<ti)*m+tv] = nodeWeight[tv]
	}

	fullMask := numMasks - 1
	for mask := 1; mask < numMasks; mask++ {
		if mask&63 == 0 {
			if err := ctx.Err(); err != nil {
				scratch.pq = pq
				return nil, ErrCanceled
			}
			if onSubProgress != nil {
				onSubProgress(float64(mask) / float64(numMasks) * 100.0)
			}
		}
		base := mask * m
		dpBase := dp[base : base+m]
		pkBase := parentKind[base : base+m]
		paBase := parentArg[base : base+m]
		peBase := parentEdge[base : base+m]

		if (mask & (mask - 1)) != 0 {
			lowest := mask & -mask
			for sub := (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask {
				if (sub & lowest) == 0 {
					continue
				}
				rem := mask ^ sub
				subBase := sub * m
				remBase := rem * m
				dpSub := dp[subBase : subBase+m]
				dpRem := dp[remBase : remBase+m]
				for u := 0; u < m; u++ {
					a := dpSub[u]
					if a >= infCost {
						continue
					}
					b := dpRem[u]
					if b >= infCost {
						continue
					}
					cand := a + b - nodeWeight[u]
					if cand < dpBase[u] {
						dpBase[u] = cand
						pkBase[u] = 1
						paBase[u] = int32(sub)
					}
				}
			}
		}

		// Exact Active-Frontier Filter: only seed pq with vertices u that can actually relax >= 1 neighbor!
		// Any u with D0(u) + e.cost + w(v) >= D0(v) for all neighbors v is a guaranteed Dijkstra no-op unless
		// later improved (at which point it will be pushed with its strictly smaller distance).
		pq = pq[:0]
		for u := 0; u < m; u++ {
			du := dpBase[u]
			if du >= infCost {
				continue
			}
			if mask == fullMask && du >= dpBase[rootLocal] {
				continue
			}
			row := cAdj[u]
			canRelax := false
			for ei := range row {
				e := &row[ei]
				if du+e.cost+nodeWeight[e.to] < dpBase[e.to] {
					canRelax = true
					break
				}
			}
			if canRelax {
				pq = append(pq, pqItem{v: u, dist: du})
			}
		}
		pq.init()
		for len(pq) > 0 {
			cur := pq.pop()
			u := cur.v
			if cur.dist != dpBase[u] {
				continue
			}
			if mask == fullMask && cur.dist >= dpBase[rootLocal] {
				break
			}
			row := cAdj[u]
			for ei := range row {
				e := &row[ei]
				v := e.to
				cand := cur.dist + e.cost + nodeWeight[v]
				if cand < dpBase[v] {
					dpBase[v] = cand
					pkBase[v] = 2
					paBase[v] = int32(u)
					peBase[v] = int16(ei)
					pq.push(v, cand)
				}
			}
		}
	}
	scratch.pq = pq

	chosenMap := make(map[int]bool)
	chosenMap[superList[rootLocal]] = true

	type state struct{ mask, u int }
	stack := []state{{fullMask, rootLocal}}
	for len(stack) > 0 {
		st := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		chosenMap[superList[st.u]] = true
		idx := st.mask*m + st.u
		switch parentKind[idx] {
		case 1:
			sub := int(parentArg[idx])
			rem := st.mask ^ sub
			stack = append(stack, state{sub, st.u}, state{rem, st.u})
		case 2:
			prevU := int(parentArg[idx])
			ei := int(parentEdge[idx])
			for _, gVert := range cAdj[prevU][ei].chain {
				chosenMap[gVert] = true
			}
			stack = append(stack, state{st.mask, prevU})
		}
	}

	out := make([]int, 0, len(chosenMap))
	for gv := range chosenMap {
		out = append(out, gv)
	}
	return out, nil
}

func evaluateSelectionCost(
	m int,
	inTreeSuper []bool,
	usedEdge map[[2]int]bool,
	cAdj [][]contractedEdge,
	superList []int,
	vertUnitCost []int64,
) int64 {
	gset := make(map[int]bool, m*2)
	var tieSum int64
	for u := 0; u < m; u++ {
		if !inTreeSuper[u] {
			continue
		}
		gset[superList[u]] = true
		for _, e := range cAdj[u] {
			if u > e.to {
				continue
			}
			if usedEdge[[2]int{u, e.to}] {
				tieSum += e.tieCost
				for _, cv := range e.chain {
					gset[cv] = true
				}
			}
		}
	}
	var sumWeight int64
	for gv := range gset {
		sumWeight += vertUnitCost[gv]
	}
	return sumWeight + tieSum
}

func solveLargeBlockLNS(
	ctx context.Context,
	m int,
	rootLocal int,
	terms []int,
	nodeWeight []int64,
	cAdj [][]contractedEdge,
	superList []int,
	vertUnitCost []int64,
	onSubProgress func(float64),
) ([]int, bool, error) {
	edgeKey := func(a, b int) [2]int {
		if a > b {
			a, b = b, a
		}
		return [2]int{a, b}
	}

	seeds := []int{rootLocal}
	stepSeed := 1
	if len(terms) > 16 {
		stepSeed = len(terms) / 16
	}
	for i := 0; i < len(terms); i += stepSeed {
		seeds = append(seeds, terms[i])
	}

	type seedRes struct {
		score  int64
		global []int
		super  []bool
		edges  map[[2]int]bool
	}
	seedResults := make([]seedRes, len(seeds))
	workers := runtime.GOMAXPROCS(0)
	if workers > len(seeds) {
		workers = len(seeds)
	}
	if workers < 1 {
		workers = 1
	}
	seedJobs := make(chan int, len(seeds))
	for si := range seeds {
		seedJobs <- si
	}
	close(seedJobs)

	var wgSeeds sync.WaitGroup
	for w := 0; w < workers; w++ {
		wgSeeds.Add(1)
		go func() {
			defer wgSeeds.Done()
			dist := make([]int64, m)
			prevU := make([]int, m)
			var pq minHeap
			for si := range seedJobs {
				if ctx.Err() != nil {
					return
				}
				seed := seeds[si]
				candSuper := make([]bool, m)
				candEdge := make(map[[2]int]bool)
				candSuper[seed] = true

				rem := make(map[int]bool, len(terms)+1)
				if seed != rootLocal {
					rem[rootLocal] = true
				}
				for _, t := range terms {
					if t != seed {
						rem[t] = true
					}
				}

				for len(rem) > 0 {
					for i := 0; i < m; i++ {
						if candSuper[i] {
							dist[i] = 0
						} else {
							dist[i] = infCost
						}
						prevU[i] = -1
					}
					pq = pq[:0]
					for i := 0; i < m; i++ {
						if candSuper[i] {
							pq = append(pq, pqItem{v: i, dist: 0})
						}
					}
					pq.init()
					bestT := -1
					for len(pq) > 0 {
						cur := pq.pop()
						u := cur.v
						if cur.dist != dist[u] {
							continue
						}
						if rem[u] {
							bestT = u
							break
						}
						for _, e := range cAdj[u] {
							v := e.to
							ek := edgeKey(u, v)
							eCost := e.cost
							if candEdge[ek] {
								eCost = 0
							}
							vCost := nodeWeight[v]
							if candSuper[v] {
								vCost = 0
							}
							cand := cur.dist + eCost + vCost
							if cand < dist[v] {
								dist[v] = cand
								prevU[v] = u
								pq.push(v, cand)
							}
						}
					}
					if bestT == -1 {
						break
					}
					delete(rem, bestT)
					for cur := bestT; prevU[cur] != -1; {
						p := prevU[cur]
						candSuper[cur] = true
						candEdge[edgeKey(p, cur)] = true
						cur = p
					}
					candSuper[bestT] = true
				}

				candGlobal := expandContractedSelection(m, candSuper, candEdge, cAdj, superList)
				candScore := evaluateSelectionCost(m, candSuper, candEdge, cAdj, superList, vertUnitCost)
				seedResults[si] = seedRes{score: candScore, global: candGlobal, super: candSuper, edges: candEdge}
			}
		}()
	}
	wgSeeds.Wait()
	if err := ctx.Err(); err != nil {
		return nil, false, ErrCanceled
	}

	var inTreeSuper []bool
	var usedEdge map[[2]int]bool
	var currentGlobal []int
	bestScore := infCost
	for _, sr := range seedResults {
		if sr.global != nil && (currentGlobal == nil || sr.score < bestScore) {
			bestScore = sr.score
			currentGlobal = sr.global
			inTreeSuper = sr.super
			usedEdge = sr.edges
		}
	}
	if onSubProgress != nil {
		onSubProgress(35.0)
	}

	var pq minHeap
	termDists := make([][]int64, len(terms))
	for ti, tv := range terms {
		d := make([]int64, m)
		for i := range d {
			d[i] = infCost
		}
		d[tv] = 0
		pq = pq[:0]
		pq.push(tv, 0)
		for len(pq) > 0 {
			cur := pq.pop()
			if cur.dist != d[cur.v] {
				continue
			}
			for _, e := range cAdj[cur.v] {
				cand := cur.dist + e.cost + nodeWeight[e.to]
				if cand < d[e.to] {
					d[e.to] = cand
					pq.push(e.to, cand)
				}
			}
		}
		termDists[ti] = d
	}

	var lnsScratch dwScratch
	const winSize = 9
	totalCenters := len(terms)
	for pass := 0; pass < 2; pass++ {
		improved := false
		for ci := 0; ci < totalCenters; ci++ {
			if err := ctx.Err(); err != nil {
				return nil, false, ErrCanceled
			}
			type td struct {
				idx  int
				dist int64
			}
			order := make([]td, len(terms))
			for j, tj := range terms {
				order[j] = td{idx: tj, dist: termDists[ci][tj]}
			}
			sort.Slice(order, func(a, b int) bool { return order[a].dist < order[b].dist })
			wCount := winSize
			if len(order) < wCount {
				wCount = len(order)
			}
			winSet := make(map[int]bool, wCount)
			winTerms := make([]int, 0, wCount)
			for j := 0; j < wCount; j++ {
				winSet[order[j].idx] = true
				winTerms = append(winTerms, order[j].idx)
			}

			fixedSuper, fixedEdges := minimalSubtreeForTerminals(m, rootLocal, terms, winSet, inTreeSuper, usedEdge, cAdj)

			localWeight := make([]int64, m)
			for i := 0; i < m; i++ {
				if fixedSuper[i] {
					localWeight[i] = 0
				} else {
					localWeight[i] = nodeWeight[i]
				}
			}
			localAdj := make([][]contractedEdge, m)
			for u := 0; u < m; u++ {
				row := make([]contractedEdge, len(cAdj[u]))
				for ei, e := range cAdj[u] {
					ce := e
					if fixedEdges[edgeKey(u, e.to)] {
						ce.cost = 0
					}
					row[ei] = ce
				}
				localAdj[u] = row
			}
			activeWin := make([]int, 0, len(winTerms))
			for _, wt := range winTerms {
				if !fixedSuper[wt] {
					activeWin = append(activeWin, wt)
				}
			}
			if len(activeWin) == 0 {
				continue
			}

			candWinGlobal, err := dreyfusWagnerExact(ctx, m, rootLocal, activeWin, localWeight, localAdj, superList, &lnsScratch, nil)
			if err != nil {
				return nil, false, err
			}
			fixedGlobal := expandContractedSelection(m, fixedSuper, fixedEdges, cAdj, superList)
			mergedMap := make(map[int]bool, len(fixedGlobal)+len(candWinGlobal))
			for _, gv := range fixedGlobal {
				mergedMap[gv] = true
			}
			for _, gv := range candWinGlobal {
				mergedMap[gv] = true
			}

			candSuper := make([]bool, m)
			for i := 0; i < m; i++ {
				candSuper[i] = mergedMap[superList[i]]
			}
			candEdges := make(map[[2]int]bool)
			for u := 0; u < m; u++ {
				if !candSuper[u] {
					continue
				}
				for _, e := range cAdj[u] {
					if !candSuper[e.to] || u > e.to {
						continue
					}
					allIn := true
					for _, cv := range e.chain {
						if !mergedMap[cv] {
							allIn = false
							break
						}
					}
					if allIn {
						candEdges[edgeKey(u, e.to)] = true
					}
				}
			}
			candScore := evaluateSelectionCost(m, candSuper, candEdges, cAdj, superList, vertUnitCost)
			if candScore < bestScore {
				improved = true
				bestScore = candScore
				currentGlobal = make([]int, 0, len(mergedMap))
				for gv := range mergedMap {
					currentGlobal = append(currentGlobal, gv)
				}
				inTreeSuper = candSuper
				usedEdge = candEdges
			}
			if onSubProgress != nil {
				pct := 40.0 + (float64(pass*totalCenters+ci+1)/float64(2*totalCenters))*60.0
				onSubProgress(pct)
			}
		}
		if !improved {
			break
		}
	}

	return currentGlobal, false, nil
}

func expandContractedSelection(
	m int,
	inTreeSuper []bool,
	usedEdge map[[2]int]bool,
	cAdj [][]contractedEdge,
	superList []int,
) []int {
	gset := make(map[int]bool, m*2)
	for u := 0; u < m; u++ {
		if !inTreeSuper[u] {
			continue
		}
		gset[superList[u]] = true
		for _, e := range cAdj[u] {
			a, b := u, e.to
			if a > b {
				a, b = b, a
			}
			if usedEdge[[2]int{a, b}] {
				for _, cv := range e.chain {
					gset[cv] = true
				}
			}
		}
	}
	out := make([]int, 0, len(gset))
	for gv := range gset {
		out = append(out, gv)
	}
	return out
}

func minimalSubtreeForTerminals(
	m int,
	rootLocal int,
	allTerms []int,
	excludedTerms map[int]bool,
	inTreeSuper []bool,
	usedEdge map[[2]int]bool,
	cAdj [][]contractedEdge,
) ([]bool, map[[2]int]bool) {
	keepTerm := make([]bool, m)
	keepTerm[rootLocal] = true
	for _, t := range allTerms {
		if !excludedTerms[t] {
			keepTerm[t] = true
		}
	}

	parent := make([]int, m)
	for i := range parent {
		parent[i] = -1
	}
	vis := make([]bool, m)
	vis[rootLocal] = true
	order := []int{rootLocal}
	edgeKey := func(a, b int) [2]int {
		if a > b {
			a, b = b, a
		}
		return [2]int{a, b}
	}

	for head := 0; head < len(order); head++ {
		u := order[head]
		for _, e := range cAdj[u] {
			v := e.to
			if vis[v] || !inTreeSuper[v] || !usedEdge[edgeKey(u, v)] {
				continue
			}
			vis[v] = true
			parent[v] = u
			order = append(order, v)
		}
	}

	needed := make([]bool, m)
	needed[rootLocal] = true
	for i := 0; i < m; i++ {
		if vis[i] && keepTerm[i] {
			needed[i] = true
		}
	}
	keepEdges := make(map[[2]int]bool)
	for idx := len(order) - 1; idx >= 1; idx-- {
		u := order[idx]
		p := parent[u]
		if needed[u] && p >= 0 {
			needed[p] = true
			keepEdges[edgeKey(p, u)] = true
		}
	}
	return needed, keepEdges
}

func pruneRedundantSteiner(root int, selected []bool, isTerm []bool, adj [][]int, vertUnitCost []int64) []bool {
	n := len(selected)
	out := make([]bool, n)
	copy(out, selected)

	var cands []int
	for i := 1; i < n; i++ {
		if out[i] && !isTerm[i] {
			cands = append(cands, i)
		}
	}
	if len(vertUnitCost) == n {
		sort.Slice(cands, func(i, j int) bool {
			if vertUnitCost[cands[i]] != vertUnitCost[cands[j]] {
				return vertUnitCost[cands[i]] > vertUnitCost[cands[j]]
			}
			return cands[i] < cands[j]
		})
	}
	totalTerms := 0
	for i := 0; i < n; i++ {
		if isTerm[i] {
			totalTerms++
		}
	}

	vis := make([]int, n)
	stamp := 0
	q := make([]int, 0, len(cands)+totalTerms+16)

	changed := true
	for changed {
		changed = false
		for _, cand := range cands {
			if !out[cand] {
				continue
			}
			out[cand] = false
			stamp++
			q = q[:0]
			q = append(q, root)
			vis[root] = stamp
			reachedTerms := 0
			for head := 0; head < len(q); head++ {
				u := q[head]
				if isTerm[u] {
					reachedTerms++
				}
				for _, v := range adj[u] {
					if out[v] && vis[v] != stamp {
						vis[v] = stamp
						q = append(q, v)
					}
				}
			}
			if reachedTerms == totalTerms {
				changed = true
			} else {
				out[cand] = true
			}
		}
	}
	return out
}

// optimizeKeyPathExchange performs iterative Steiner Key-Path Exchange (trunk-segment 2-opt):
// it decomposes the current Steiner tree into maximal degree-2 non-terminal chains P,
// temporarily removes P to split the tree into CompA (containing root) and CompB,
// and finds the globally shortest bridge P' between CompA and CompB via multi-source Dijkstra.
// Whenever P' has strictly lower vertex cost (or equal vertex cost with strictly smoother tie-break),
// it swaps P for P', prunes any newly redundant leaves, and repeats until convergence.
func optimizeKeyPathExchange(
	root int,
	selected []bool,
	isTerm []bool,
	adj [][]int,
	vertUnitCost []int64,
	edgeTieFn func(int, int) int64,
) []bool {
	n := len(selected)
	out := make([]bool, n)
	copy(out, selected)

	compA := make([]int, n)
	compB := make([]int, n)
	dist := make([]int64, n)
	prev := make([]int, n)
	var pq minHeap
	stamp := 0

	for pass := 0; pass < 24; pass++ {
		// Build induced adjacency & identify key vertices (root, terminals, or degree != 2).
		selAdj := make([][]int, n)
		isKey := make([]bool, n)
		for u := 0; u < n; u++ {
			if !out[u] {
				continue
			}
			for _, v := range adj[u] {
				if out[v] {
					selAdj[u] = append(selAdj[u], v)
				}
			}
			if u == root || isTerm[u] || len(selAdj[u]) != 2 {
				isKey[u] = true
			}
		}

		type keyChain struct {
			u, w  int
			chain []int
		}
		var chains []keyChain
		visEdge := make(map[[2]int]bool)
		for u := 0; u < n; u++ {
			if !out[u] || !isKey[u] {
				continue
			}
			for _, nb := range selAdj[u] {
				a, b := u, nb
				if a > b {
					a, b = b, a
				}
				if visEdge[[2]int{a, b}] {
					continue
				}
				visEdge[[2]int{a, b}] = true
				if isKey[nb] {
					continue
				}
				var ch []int
				prevV, cur := u, nb
				valid := true
				for !isKey[cur] {
					ch = append(ch, cur)
					nxt := -1
					for _, x := range selAdj[cur] {
						if x != prevV {
							nxt = x
							break
						}
					}
					if nxt == -1 {
						valid = false
						break
					}
					ea, eb := cur, nxt
					if ea > eb {
						ea, eb = eb, ea
					}
					visEdge[[2]int{ea, eb}] = true
					prevV, cur = cur, nxt
				}
				if valid && len(ch) >= 1 {
					chains = append(chains, keyChain{u: u, w: cur, chain: ch})
				}
			}
		}

		if len(chains) == 0 {
			break
		}

		improved := false
		for _, kc := range chains {
			var oldVertCost int64
			var oldTieCost int64
			prevV := kc.u
			for _, v := range kc.chain {
				oldVertCost += vertUnitCost[v]
				oldTieCost += edgeTieFn(prevV, v)
				prevV = v
			}
			oldTieCost += edgeTieFn(prevV, kc.w)
			oldTotalCost := oldVertCost + oldTieCost

			// Temporarily remove chain P.
			for _, v := range kc.chain {
				out[v] = false
			}

			// Partition remaining selected vertices into CompA (reachable from root) and CompB.
			stamp++
			q := []int{root}
			compA[root] = stamp
			for head := 0; head < len(q); head++ {
				u := q[head]
				for _, v := range adj[u] {
					if out[v] && compA[v] != stamp {
						compA[v] = stamp
						q = append(q, v)
					}
				}
			}

			hasCompB := false
			for i := 0; i < n; i++ {
				if out[i] && compA[i] != stamp {
					compB[i] = stamp
					hasCompB = true
				}
			}
			if !hasCompB {
				// Chain P was redundant (part of a cycle); dropping it saves points immediately.
				out = pruneRedundantSteiner(root, out, isTerm, adj, vertUnitCost)
				improved = true
				break
			}

			// Multi-source Dijkstra from CompA to CompB.
			for i := 0; i < n; i++ {
				dist[i] = infCost
				prev[i] = -1
			}
			pq = pq[:0]
			for _, a := range q {
				dist[a] = 0
				pq = append(pq, pqItem{v: a, dist: 0})
			}
			pq.init()

			hit := -1
			for len(pq) > 0 {
				cur := pq.pop()
				u := cur.v
				if cur.dist != dist[u] {
					continue
				}
				if cur.dist >= oldTotalCost {
					break
				}
				if compB[u] == stamp {
					hit = u
					break
				}
				for _, v := range adj[u] {
					if compA[v] == stamp {
						continue
					}
					step := edgeTieFn(u, v)
					if compB[v] != stamp {
						step += vertUnitCost[v]
					}
					cand := cur.dist + step
					if cand < dist[v] && cand < oldTotalCost {
						dist[v] = cand
						prev[v] = u
						pq.push(v, cand)
					}
				}
			}

			if hit != -1 && dist[hit] < oldTotalCost {
				var newPath []int
				var newVertCost int64
				for cur := prev[hit]; cur != -1 && compA[cur] != stamp; cur = prev[cur] {
					newPath = append(newPath, cur)
					newVertCost += vertUnitCost[cur]
				}
				if newVertCost < oldVertCost || (newVertCost == oldVertCost && dist[hit] < oldTotalCost) {
					for _, v := range newPath {
						out[v] = true
					}
					out = pruneRedundantSteiner(root, out, isTerm, adj, vertUnitCost)
					improved = true
					break
				}
			}

			// Restore chain P if no strictly better bridge was found.
			for _, v := range kc.chain {
				out[v] = true
			}
		}

		if !improved {
			break
		}
	}

	return out
}

// optimizeKeyVertexRelocation performs iterative 3-terminal Steiner hub relocation:
// for each degree-3 non-terminal hub vertex s in the current tree, it removes s along with
// its 3 incident degree-2 non-terminal chains (splitting the tree into 3 components C0, C1, C2),
// runs 3 pruned multi-source Dijkstras from C0, C1, C2, and finds the exact optimal new hub w*
// minimizing total vertex weight + geometric tie-break across all 3 components.
func optimizeKeyVertexRelocation(
	root int,
	selected []bool,
	isTerm []bool,
	adj [][]int,
	vertUnitCost []int64,
	edgeTieFn func(int, int) int64,
) []bool {
	n := len(selected)
	out := make([]bool, n)
	copy(out, selected)

	compID := make([]int, n)
	var d [3][]int64
	var p [3][]int
	for k := 0; k < 3; k++ {
		d[k] = make([]int64, n)
		p[k] = make([]int, n)
	}
	var pq minHeap

	for pass := 0; pass < 12; pass++ {
		selAdj := make([][]int, n)
		isKey := make([]bool, n)
		var hubs []int
		for u := 0; u < n; u++ {
			if !out[u] {
				continue
			}
			for _, v := range adj[u] {
				if out[v] {
					selAdj[u] = append(selAdj[u], v)
				}
			}
			if u == root || isTerm[u] || len(selAdj[u]) != 2 {
				isKey[u] = true
			}
			if u != root && !isTerm[u] && len(selAdj[u]) == 3 {
				hubs = append(hubs, u)
			}
		}
		if len(hubs) == 0 {
			break
		}

		improved := false
		for _, hub := range hubs {
			// Collect hub + its 3 incident maximal degree-2 non-terminal chains.
			removed := []int{hub}
			var oldVertCost int64 = vertUnitCost[hub]
			var oldTieCost int64
			for _, nb := range selAdj[hub] {
				prevV, cur := hub, nb
				oldTieCost += edgeTieFn(prevV, cur)
				for !isKey[cur] {
					removed = append(removed, cur)
					oldVertCost += vertUnitCost[cur]
					nxt := -1
					for _, x := range selAdj[cur] {
						if x != prevV {
							nxt = x
							break
						}
					}
					if nxt == -1 {
						break
					}
					oldTieCost += edgeTieFn(cur, nxt)
					prevV, cur = cur, nxt
				}
			}
			oldTotalCost := oldVertCost + oldTieCost

			for _, v := range removed {
				out[v] = false
			}

			// Partition remaining selected vertices into connected components.
			for i := 0; i < n; i++ {
				compID[i] = -1
			}
			var comps [3][]int
			numComps := 0
			tooMany := false
			for i := 0; i < n; i++ {
				if !out[i] || compID[i] != -1 {
					continue
				}
				if numComps >= 3 {
					tooMany = true
					break
				}
				cid := numComps
				numComps++
				q := []int{i}
				compID[i] = cid
				for head := 0; head < len(q); head++ {
					u := q[head]
					for _, v := range adj[u] {
						if out[v] && compID[v] == -1 {
							compID[v] = cid
							q = append(q, v)
						}
					}
				}
				comps[cid] = q
			}

			if tooMany || numComps != 3 {
				for _, v := range removed {
					out[v] = true
				}
				continue
			}

			// Run 3 pruned multi-source Dijkstras where d[k][w] excludes vertUnitCost[w].
			for k := 0; k < 3; k++ {
				dk := d[k]
				pk := p[k]
				for i := 0; i < n; i++ {
					dk[i] = infCost
					pk[i] = -1
				}
				pq = pq[:0]
				for _, s := range comps[k] {
					dk[s] = 0
					pq = append(pq, pqItem{v: s, dist: 0})
				}
				pq.init()
				for len(pq) > 0 {
					cur := pq.pop()
					u := cur.v
					if cur.dist != dk[u] || cur.dist >= oldTotalCost {
						continue
					}
					leaveCost := vertUnitCost[u]
					if compID[u] == k {
						leaveCost = 0
					}
					for _, v := range adj[u] {
						if compID[v] == k {
							continue
						}
						cand := cur.dist + leaveCost + edgeTieFn(u, v)
						if cand < dk[v] && cand < oldTotalCost {
							dk[v] = cand
							pk[v] = u
							pq.push(v, cand)
						}
					}
				}
			}

			bestW := -1
			bestTotal := oldTotalCost
			for w := 0; w < n; w++ {
				if d[0][w] >= infCost || d[1][w] >= infCost || d[2][w] >= infCost {
					continue
				}
				hubCost := vertUnitCost[w]
				if compID[w] != -1 {
					hubCost = 0
				}
				tot := d[0][w] + d[1][w] + d[2][w] + hubCost
				if tot < bestTotal {
					bestTotal = tot
					bestW = w
				}
			}

			if bestW != -1 {
				newSet := make(map[int]bool)
				if compID[bestW] == -1 {
					newSet[bestW] = true
				}
				for k := 0; k < 3; k++ {
					for cur := p[k][bestW]; cur != -1 && compID[cur] != k; cur = p[k][cur] {
						if compID[cur] == -1 {
							newSet[cur] = true
						}
					}
				}
				var newVertCost int64
				for v := range newSet {
					newVertCost += vertUnitCost[v]
				}
				if newVertCost < oldVertCost || (newVertCost == oldVertCost && bestTotal < oldTotalCost) {
					for v := range newSet {
						out[v] = true
					}
					out = pruneRedundantSteiner(root, out, isTerm, adj, vertUnitCost)
					improved = true
					break
				}
			}

			for _, v := range removed {
				out[v] = true
			}
		}

		if !improved {
			break
		}
	}

	return out
}
