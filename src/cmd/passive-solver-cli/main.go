package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"poe2-passive-solver/internal/solver"
	"poe2-passive-solver/internal/store"
)

// Build metadata injected via -ldflags by tools/poe-kit/passive-solver/sync.ps1
var (
	buildVersion    = "dev"
	buildTime       = ""
	buildTreeSHA256 = ""
	buildTreeFile   = ""
)

const (
	defaultSolverDirRel = `Project output\program\2026-12-13_poe2-passive-solver`
	poe2j2Prefix        = "POE2J2:"
	poe2j1Prefix        = "POE2J1:"
	legionWorldOuter    = 1260.0 // 1.0 calibrated Very Large (1050 * 1.2)
	atdWorldOuter       = 840.0  // 1.0 calibrated Small (700 * 1.2)
)

type rawLocale struct {
	TW string `json:"tw"`
	CN string `json:"cn"`
	EN string `json:"en"`
}

type rawStatsLocale struct {
	TW []string `json:"tw"`
	CN []string `json:"cn"`
	EN []string `json:"en"`
}

type rawNode struct {
	ID         string         `json:"id"`
	X          float64        `json:"x"`
	Y          float64        `json:"y"`
	Kind       string         `json:"kind"`
	Code       string         `json:"code"`
	Name       rawLocale      `json:"name"`
	Stats      rawStatsLocale `json:"stats"`
	Oracle     bool           `json:"oracle"`
	CondHidden bool           `json:"condHidden"`
	RefOnly    bool           `json:"refOnly"`
	IsAttr     bool           `json:"attr"`
}

type rawAsc struct {
	ID string `json:"id"`
	TW string `json:"tw"`
	CN string `json:"cn"`
	EN string `json:"en"`
}

type rawClass struct {
	ID           int       `json:"id"`
	StartNode    string    `json:"startNode"`
	Name         rawLocale `json:"name"`
	Ascendancies []rawAsc  `json:"ascendancies"`
}

type rawTreeDoc struct {
	Version     string              `json:"version"`
	GameVersion string              `json:"gameVersion"`
	MaxPoints   int                 `json:"maxPoints"`
	Classes     []rawClass          `json:"classes"`
	Nodes       map[string]*rawNode `json:"nodes"`
	AscNodes    map[string]*rawNode `json:"ascNodes"`
	Edges       [][2]string         `json:"edges"`
}

type loadedContext struct {
	SolverDir  string
	TreePath   string
	TreeSHA256 string
	LatestHTML string
	HTMLVer    int
	Raw        *rawTreeDoc
	Graph      *solver.Graph
	CodeToID   map[string]string
	IDToCode   map[string]string
}

type poe2j2Payload struct {
	SC  *store.SolverContext      `json:"sc,omitempty"`
	V   string                    `json:"v"`
	N   string                    `json:"n"`
	C   int                       `json:"c"`
	Asc string                    `json:"asc,omitempty"`
	O   bool                      `json:"o,omitempty"`
	Bar bool                      `json:"bar,omitempty"`
	A   []string                  `json:"a"`
	RO  []string                  `json:"ro,omitempty"`
	AA  []string                  `json:"aa,omitempty"`
	P   []string                  `json:"p"`
	Ch  map[string]string         `json:"ch,omitempty"`
	Jw  []store.JewelSocketConfig `json:"jw,omitempty"`
	An  string                    `json:"an,omitempty"`
	ES  []string                  `json:"es,omitempty"`
	RS  []string                  `json:"rs,omitempty"`
	WS  map[string][]string       `json:"ws,omitempty"`
	WSP map[string][]string       `json:"wsp,omitempty"`
}

func findWorkspaceRoot() string {
	// 1. Explicit env override
	if v := strings.TrimSpace(os.Getenv("POE2_WORKSPACE_ROOT")); v != "" {
		return v
	}
	// 2. Walk upwards from executable directory & working directory
	var starts []string
	if wd, err := os.Getwd(); err == nil {
		starts = append(starts, wd)
	}
	if exe, err := os.Executable(); err == nil {
		starts = append(starts, filepath.Dir(exe))
	}
	for _, s := range starts {
		cur := s
		for i := 0; i < 8; i++ {
			if _, err := os.Stat(filepath.Join(cur, defaultSolverDirRel)); err == nil {
				return cur
			}
			if _, err := os.Stat(filepath.Join(cur, "src", "frontend", "assets")); err == nil {
				return filepath.Dir(filepath.Dir(filepath.Dir(cur)))
			}
			parent := filepath.Dir(cur)
			if parent == cur {
				break
			}
			cur = parent
		}
	}
	return "."
}

func resolveSolverDir(customSolverDir string) string {
	if strings.TrimSpace(customSolverDir) != "" {
		return customSolverDir
	}
	if v := strings.TrimSpace(os.Getenv("POE2_PASSIVE_SOLVER_DIR")); v != "" {
		return v
	}
	if exe, err := os.Executable(); err == nil {
		return localSolverDir(filepath.Dir(exe))
	}
	return filepath.Join(findWorkspaceRoot(), defaultSolverDirRel)
}

func localSolverDir(bin string) string {
	// A deployed CLI must never silently fall back to a different checkout.
	if _, err := os.Stat(filepath.Join(bin, "resources")); err == nil || strings.EqualFold(filepath.Base(bin), "passive-solver") {
		return filepath.Join(bin, "resources")
	}
	return filepath.Join(findWorkspaceRoot(), defaultSolverDirRel)
}

var (
	reTreeVer = regexp.MustCompile(`^tree_(\d+)_(\d+)(?:_(\d+))?\.json$`)
	reHTMLVer = regexp.MustCompile(`^poe2-passive-solver_v(\d+)\.html$`)
)

func findLatestTreeJSON(solverDir string) (string, error) {
	assetsDir := filepath.Join(solverDir, "src", "frontend", "assets")
	entries, err := os.ReadDir(assetsDir)
	if err != nil {
		return "", fmt.Errorf("read assets dir %s: %w", assetsDir, err)
	}
	type cand struct {
		path string
		ver  [3]int
	}
	var cands []cand
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		m := reTreeVer.FindStringSubmatch(e.Name())
		if m == nil {
			continue
		}
		maj, _ := strconv.Atoi(m[1])
		min, _ := strconv.Atoi(m[2])
		pat := 0
		if len(m) > 3 && m[3] != "" {
			pat, _ = strconv.Atoi(m[3])
		}
		cands = append(cands, cand{
			path: filepath.Join(assetsDir, e.Name()),
			ver:  [3]int{maj, min, pat},
		})
	}
	if len(cands) == 0 {
		return "", fmt.Errorf("no tree_*.json found in %s", assetsDir)
	}
	sort.Slice(cands, func(i, j int) bool {
		for k := 0; k < 3; k++ {
			if cands[i].ver[k] != cands[j].ver[k] {
				return cands[i].ver[k] > cands[j].ver[k]
			}
		}
		return cands[i].path > cands[j].path
	})
	return cands[0].path, nil
}

func findLatestHTML(solverDir string) (string, int) {
	entries, err := os.ReadDir(solverDir)
	if err != nil {
		return "", 0
	}
	bestPath := ""
	bestVer := -1
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		m := reHTMLVer.FindStringSubmatch(e.Name())
		if m == nil {
			continue
		}
		v, _ := strconv.Atoi(m[1])
		if v > bestVer {
			bestVer = v
			bestPath = filepath.Join(solverDir, e.Name())
		}
	}
	if bestVer < 0 {
		idxPath := filepath.Join(solverDir, "index.html")
		if st, err := os.Stat(idxPath); err == nil && !st.IsDir() {
			return idxPath, 0
		}
		return "", 0
	}
	return bestPath, bestVer
}

func loadContext(customSolverDir, customTreePath string) (*loadedContext, error) {
	sdir := resolveSolverDir(customSolverDir)
	tpath := strings.TrimSpace(customTreePath)
	if tpath == "" {
		var err error
		tpath, err = findLatestTreeJSON(sdir)
		if err != nil {
			return nil, err
		}
	}
	rawBytes, err := os.ReadFile(tpath)
	if err != nil {
		return nil, fmt.Errorf("read tree json %s: %w", tpath, err)
	}
	sum := sha256.Sum256(rawBytes)
	shaStr := hex.EncodeToString(sum[:])

	var doc rawTreeDoc
	if err := json.Unmarshal(rawBytes, &doc); err != nil {
		return nil, fmt.Errorf("unmarshal raw tree json: %w", err)
	}
	g, err := solver.LoadGraph(rawBytes)
	if err != nil {
		return nil, fmt.Errorf("solver.LoadGraph: %w", err)
	}

	c2id := make(map[string]string, 64)
	id2c := make(map[string]string, 64)
	for id, n := range doc.Nodes {
		if n.Kind == "jewel" && n.Code != "" {
			code := strings.ToUpper(n.Code)
			c2id[code] = id
			id2c[id] = code
		}
	}
	htmlPath, htmlVer := findLatestHTML(sdir)

	return &loadedContext{
		SolverDir:  sdir,
		TreePath:   tpath,
		TreeSHA256: shaStr,
		LatestHTML: htmlPath,
		HTMLVer:    htmlVer,
		Raw:        &doc,
		Graph:      g,
		CodeToID:   c2id,
		IDToCode:   id2c,
	}, nil
}

func resolveNodeToken(lc *loadedContext, tok string) string {
	t := strings.TrimSpace(tok)
	if t == "" {
		return ""
	}
	up := strings.ToUpper(t)
	if id, ok := lc.CodeToID[up]; ok {
		return id
	}
	t = strings.TrimPrefix(t, "#")
	return t
}

func parseCSVTokens(lc *loadedContext, csv string) []string {
	if strings.TrimSpace(csv) == "" {
		return nil
	}
	parts := strings.Split(csv, ",")
	seen := make(map[string]bool, len(parts))
	var out []string
	for _, p := range parts {
		id := resolveNodeToken(lc, p)
		if id != "" && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

func encodePOE2J2(pl store.Plan) (string, error) {
	v := pl.Version
	if v == "" {
		v = "1.0"
	}
	sp := poe2j2Payload{
		V:   v,
		N:   pl.Name,
		C:   pl.ClassID,
		Asc: pl.AscID,
		O:   pl.AllowOracle,
		Bar: pl.Baryanic,
		A:   pl.Allocated,
		RO:  pl.RemoteOrigins,
		SC:  pl.SolverContext,
		AA:  pl.AscAllocated,
		P:   pl.Preferred,
		Ch:  pl.Choices,
		Jw:  pl.ActiveJewels,
		An:  pl.AnointedNodeID,
		ES:  pl.ExtraStartNodes,
		RS:  pl.RequiredSockets,
		WS:  pl.WeaponSets,
		WSP: pl.WeaponSetPreferred,
	}
	if sp.A == nil {
		sp.A = []string{}
	}
	if sp.P == nil {
		sp.P = []string{}
	}
	b, err := json.Marshal(sp)
	if err != nil {
		return "", err
	}
	return poe2j2Prefix + base64.RawURLEncoding.EncodeToString(b), nil
}

func decodeAnyPlanCode(code string) (store.Plan, string, error) {
	clean := strings.TrimSpace(code)
	if idx := strings.Index(clean, "#share="); idx != -1 {
		clean = clean[idx+len("#share="):]
	}
	if strings.HasPrefix(clean, poe2j2Prefix) || strings.HasPrefix(clean, poe2j1Prefix) {
		b64 := clean[len(poe2j2Prefix):]
		raw, err := base64.RawURLEncoding.DecodeString(b64)
		if err != nil {
			// Fallback to padded URL encoding
			raw, err = base64.URLEncoding.DecodeString(b64)
			if err != nil {
				return store.Plan{}, "", fmt.Errorf("decode POE2J2 base64: %w", err)
			}
		}
		var sp poe2j2Payload
		if err := json.Unmarshal(raw, &sp); err != nil {
			return store.Plan{}, "", fmt.Errorf("decode POE2J2 json: %w", err)
		}
		if sp.Ch == nil {
			sp.Ch = map[string]string{}
		}
		return store.Plan{
			Name:               sp.N,
			Version:            sp.V,
			ClassID:            sp.C,
			AscID:              sp.Asc,
			AllowOracle:        sp.O,
			Baryanic:           sp.Bar,
			Allocated:          sp.A,
			RemoteOrigins:      sp.RO,
			SolverContext:      sp.SC,
			AscAllocated:       sp.AA,
			Preferred:          sp.P,
			Choices:            sp.Ch,
			ActiveJewels:       sp.Jw,
			AnointedNodeID:     sp.An,
			ExtraStartNodes:    sp.ES,
			RequiredSockets:    sp.RS,
			WeaponSets:         sp.WS,
			WeaponSetPreferred: sp.WSP,
		}, "POE2J2", nil
	}
	pl, err := store.DecodePlanCode(clean)
	if err != nil {
		return store.Plan{}, "", err
	}
	return pl, "POE2P2", nil
}

func extractSocketCodes(lc *loadedContext, nodeIDs []string) []string {
	var codes []string
	for _, id := range nodeIDs {
		if c, ok := lc.IDToCode[id]; ok {
			codes = append(codes, c)
		}
	}
	sort.Strings(codes)
	return codes
}

func readInputText(val string) (string, error) {
	v := strings.TrimSpace(val)
	if v == "-" {
		b, err := io.ReadAll(os.Stdin)
		return string(b), err
	}
	if strings.HasPrefix(v, "@") {
		b, err := os.ReadFile(v[1:])
		return string(b), err
	}
	return v, nil
}

func writeJSONOut(v interface{}) {
	enc := json.NewEncoder(os.Stdout)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	_ = enc.Encode(v)
}

func cmdInfo(lc *loadedContext) int {
	notables, keystones, sockets, condHidden := 0, 0, 0, 0
	for _, n := range lc.Raw.Nodes {
		switch n.Kind {
		case "notable":
			notables++
		case "keystone":
			keystones++
		case "jewel":
			if n.Code != "" {
				sockets++
			}
		}
		if n.CondHidden {
			condHidden++
		}
	}
	treeDrift := buildTreeSHA256 != "" && buildTreeSHA256 != lc.TreeSHA256
	out := map[string]interface{}{
		"ok":              true,
		"cli_version":     buildVersion,
		"build_time":      buildTime,
		"solver_dir":      lc.SolverDir,
		"tree_path":       lc.TreePath,
		"tree_version":    lc.Raw.Version,
		"game_version":    lc.Raw.GameVersion,
		"max_points":      lc.Raw.MaxPoints,
		"tree_sha256":     lc.TreeSHA256,
		"build_tree_sha":  buildTreeSHA256,
		"tree_drift":      treeDrift,
		"latest_html":     lc.LatestHTML,
		"latest_html_ver": lc.HTMLVer,
		"counts": map[string]int{
			"nodes":      len(lc.Raw.Nodes),
			"edges":      len(lc.Raw.Edges),
			"sockets":    sockets,
			"notables":   notables,
			"keystones":  keystones,
			"condHidden": condHidden,
			"classes":    len(lc.Raw.Classes),
		},
	}
	if treeDrift {
		out["drift_hint"] = "Active tree JSON differs from CLI build snapshot; run tools/poe-kit/passive-solver/sync.ps1 to re-verify & rebuild."
	}
	writeJSONOut(out)
	return 0
}

func cmdSockets(lc *loadedContext, args []string) int {
	fs := flag.NewFlagSet("sockets", flag.ContinueOnError)
	filterStr := fs.String("filter", "", "comma-separated S-codes or node IDs (e.g. S09,S45)")
	legionOnly := fs.Bool("legion-only", false, "only list sockets that cover a Keystone within Heroic Tragedy radius (1260)")
	if err := fs.Parse(args); err != nil {
		return 2
	}

	filterSet := map[string]bool{}
	for _, tok := range parseCSVTokens(lc, *filterStr) {
		filterSet[tok] = true
	}

	var keystones []*rawNode
	var notables []*rawNode
	for _, n := range lc.Raw.Nodes {
		if n.Kind == "keystone" {
			keystones = append(keystones, n)
		} else if n.Kind == "notable" {
			notables = append(notables, n)
		}
	}

	type ksHit struct {
		ID   string  `json:"id"`
		TW   string  `json:"tw"`
		EN   string  `json:"en"`
		Dist float64 `json:"dist"`
	}
	type socketRow struct {
		Code             string  `json:"code"`
		ID               string  `json:"id"`
		X                float64 `json:"x"`
		Y                float64 `json:"y"`
		LegionKeystones  []ksHit `json:"legionKeystones,omitempty"`
		ATDNotablesCount int     `json:"atdNotablesCount"`
	}

	var rows []socketRow
	for id, n := range lc.Raw.Nodes {
		if n.Kind != "jewel" || n.Code == "" {
			continue
		}
		if len(filterSet) > 0 && !filterSet[id] {
			continue
		}
		var ksHits []ksHit
		for _, k := range keystones {
			d := math.Hypot(k.X-n.X, k.Y-n.Y)
			if d <= legionWorldOuter {
				ksHits = append(ksHits, ksHit{
					ID:   k.ID,
					TW:   k.Name.TW,
					EN:   k.Name.EN,
					Dist: math.Round(d*10) / 10,
				})
			}
		}
		sort.Slice(ksHits, func(i, j int) bool { return ksHits[i].Dist < ksHits[j].Dist })
		if *legionOnly && len(ksHits) == 0 {
			continue
		}
		atdCnt := 0
		for _, nt := range notables {
			if math.Hypot(nt.X-n.X, nt.Y-n.Y) <= atdWorldOuter {
				atdCnt++
			}
		}
		rows = append(rows, socketRow{
			Code:             n.Code,
			ID:               id,
			X:                math.Round(n.X*10) / 10,
			Y:                math.Round(n.Y*10) / 10,
			LegionKeystones:  ksHits,
			ATDNotablesCount: atdCnt,
		})
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Code < rows[j].Code })
	writeJSONOut(map[string]interface{}{
		"ok":      true,
		"count":   len(rows),
		"sockets": rows,
	})
	return 0
}

func cmdSearch(lc *loadedContext, args []string) int {
	fs := flag.NewFlagSet("search", flag.ContinueOnError)
	kindFilter := fs.String("kind", "", "optional kind filter: notable|keystone|jewel|small")
	limit := fs.Int("limit", 25, "max results")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	query := strings.ToLower(strings.TrimSpace(strings.Join(fs.Args(), " ")))
	if query == "" {
		writeJSONOut(map[string]interface{}{"ok": false, "error": "search query is required"})
		return 2
	}

	type hit struct {
		ID    string   `json:"id"`
		Code  string   `json:"code,omitempty"`
		Kind  string   `json:"kind"`
		TW    string   `json:"tw"`
		CN    string   `json:"cn"`
		EN    string   `json:"en"`
		Stats []string `json:"stats,omitempty"`
		X     float64  `json:"x"`
		Y     float64  `json:"y"`
	}
	var hits []hit
	for id, n := range lc.Raw.Nodes {
		if *kindFilter != "" && n.Kind != *kindFilter {
			continue
		}
		hay := strings.ToLower(strings.Join([]string{
			id, n.Code, n.Name.TW, n.Name.CN, n.Name.EN,
			strings.Join(n.Stats.TW, " "),
			strings.Join(n.Stats.CN, " "),
			strings.Join(n.Stats.EN, " "),
		}, " "))
		if strings.Contains(hay, query) {
			st := n.Stats.TW
			if len(st) == 0 {
				st = n.Stats.EN
			}
			hits = append(hits, hit{
				ID: id, Code: n.Code, Kind: n.Kind,
				TW: n.Name.TW, CN: n.Name.CN, EN: n.Name.EN,
				Stats: st, X: math.Round(n.X*10) / 10, Y: math.Round(n.Y*10) / 10,
			})
		}
	}
	sort.Slice(hits, func(i, j int) bool {
		if hits[i].Code != "" && hits[j].Code == "" {
			return true
		}
		if hits[i].Code == "" && hits[j].Code != "" {
			return false
		}
		if hits[i].Kind != hits[j].Kind {
			return hits[i].Kind < hits[j].Kind
		}
		return hits[i].ID < hits[j].ID
	})
	total := len(hits)
	if *limit > 0 && len(hits) > *limit {
		hits = hits[:*limit]
	}
	writeJSONOut(map[string]interface{}{
		"ok":    true,
		"query": query,
		"total": total,
		"hits":  hits,
	})
	return 0
}

func cmdSolve(lc *loadedContext, args []string) int {
	fs := flag.NewFlagSet("solve", flag.ContinueOnError)
	reqFile := fs.String("req", "", "JSON file path (or '-' for stdin) with solver.SolveRequest")
	classID := fs.Int("class", 10, "classId (e.g. 10=Monk, 6=Warrior, 7=Sorceress)")
	ascID := fs.String("asc", "", "optional ascendancy id for share code (e.g. Monk3)")
	planName := fs.String("name", "Headless Solved Plan", "plan name for share code")
	mode := fs.String("mode", "min_points", "solve mode: min_points or max_jewels")
	maxExtra := fs.Int("max-extra", 4, "max extra points per gained jewel socket in max_jewels mode")
	pointCap := fs.Int("point-cap", 123, "max passive point budget")
	variation := fs.Int("variation", 0, "corridor variation index (0=best)")
	allowOracle := fs.Bool("allow-oracle", false, "allow Oracle hidden paths")
	keepAlloc := fs.Bool("keep-allocated", false, "keep existing allocated nodes")
	allocatedCSV := fs.String("allocated", "", "comma-separated allocated node IDs or S-codes")
	preferredCSV := fs.String("preferred", "", "comma-separated preferred target node IDs or S-codes")
	ws1PrefCSV := fs.String("ws1-preferred", "", "comma-separated Weapon Set I preferred node IDs")
	ws2PrefCSV := fs.String("ws2-preferred", "", "comma-separated Weapon Set II preferred node IDs")
	ws3PrefCSV := fs.String("ws3-preferred", "", "comma-separated Weapon Set III preferred node IDs")
	wsBudget := fs.Int("ws-budget", 0, "weapon set passive budget (default 24; 30 Manifold Master; 124 Weapon Master)")
	maxWS := fs.Int("max-ws", 0, "max weapon sets (2 or 3)")
	reqSocketsCSV := fs.String("required-sockets", "", "comma-separated required socket IDs or S-codes")
	remoteEligCSV := fs.String("remote-eligible", "", "comma-separated nodes eligible for 1-pt remote allocation")
	attrChoice := fs.String("attr-choice", "str", "default attribute choice for +5 travel nodes in share code: str|dex|int|none")
	timeoutSec := fs.Int("timeout", 60, "solver timeout in seconds")
	if err := fs.Parse(args); err != nil {
		return 2
	}

	var req solver.SolveRequest
	if strings.TrimSpace(*reqFile) != "" {
		raw, err := readInputText(func() string {
			if *reqFile == "-" {
				return "-"
			}
			return "@" + *reqFile
		}())
		if err != nil {
			writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
			return 1
		}
		if err := json.Unmarshal([]byte(raw), &req); err != nil {
			writeJSONOut(map[string]interface{}{"ok": false, "error": "invalid request JSON: " + err.Error()})
			return 1
		}
		// Normalize any S-codes inside JSON arrays
		for _, list := range [][]string{req.RemoteEligible, req.RemoteAllocated, req.ExtraStartNodes} {
			for i, v := range list {
				list[i] = resolveNodeToken(lc, v)
			}
		}
		for i, v := range req.Allocated {
			req.Allocated[i] = resolveNodeToken(lc, v)
		}
		for i, v := range req.Preferred {
			req.Preferred[i] = resolveNodeToken(lc, v)
		}
		for i, v := range req.RequiredSockets {
			req.RequiredSockets[i] = resolveNodeToken(lc, v)
		}
		for k, list := range req.WeaponSetPreferred {
			for i, v := range list {
				req.WeaponSetPreferred[k][i] = resolveNodeToken(lc, v)
			}
		}
		for k, list := range req.WeaponSets {
			for i, v := range list {
				req.WeaponSets[k][i] = resolveNodeToken(lc, v)
			}
		}
	} else {
		var wsp map[string][]string
		w1 := parseCSVTokens(lc, *ws1PrefCSV)
		w2 := parseCSVTokens(lc, *ws2PrefCSV)
		w3 := parseCSVTokens(lc, *ws3PrefCSV)
		if len(w1) > 0 || len(w2) > 0 || len(w3) > 0 {
			wsp = map[string][]string{}
			if len(w1) > 0 {
				wsp["1"] = w1
			}
			if len(w2) > 0 {
				wsp["2"] = w2
			}
			if len(w3) > 0 {
				wsp["3"] = w3
			}
		}
		req = solver.SolveRequest{
			ClassID:            *classID,
			AllowOracle:        *allowOracle,
			KeepAllocated:      *keepAlloc,
			Allocated:          parseCSVTokens(lc, *allocatedCSV),
			Preferred:          parseCSVTokens(lc, *preferredCSV),
			WeaponSetPreferred: wsp,
			WeaponSetBudget:    *wsBudget,
			MaxWeaponSets:      *maxWS,
			RequiredSockets:    parseCSVTokens(lc, *reqSocketsCSV),
			RemoteEligible:     parseCSVTokens(lc, *remoteEligCSV),
			Mode:               *mode,
			MaxExtraPerJewel:   *maxExtra,
			PointCap:           *pointCap,
			Variation:          *variation,
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(*timeoutSec)*time.Second)
	defer cancel()

	res, err := lc.Graph.Solve(ctx, req, nil)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}

	choices := map[string]string{}
	if *attrChoice == "str" || *attrChoice == "dex" || *attrChoice == "int" {
		for _, id := range res.Allocated {
			if rn := lc.Raw.Nodes[id]; rn != nil && rn.IsAttr {
				choices[id] = *attrChoice
			}
		}
		for _, list := range res.WeaponSets {
			for _, id := range list {
				if rn := lc.Raw.Nodes[id]; rn != nil && rn.IsAttr {
					choices[id] = *attrChoice
				}
			}
		}
	}
	pl := store.Plan{
		Name:               *planName,
		Version:            "1.0",
		ClassID:            req.ClassID,
		AscID:              *ascID,
		AllowOracle:        req.AllowOracle,
		Allocated:          res.Allocated,
		Preferred:          req.Preferred,
		RemoteOrigins:      res.RemoteAllocated,
		ExtraStartNodes:    req.ExtraStartNodes,
		RequiredSockets:    req.RequiredSockets,
		WeaponSets:         res.WeaponSets,
		WeaponSetPreferred: req.WeaponSetPreferred,
		Choices:            choices,
		ActiveJewels:       []store.JewelSocketConfig{},
	}
	if len(req.RemoteEligible) > 0 || len(req.ExtraStartNodes) > 0 {
		pl.SolverContext = &store.SolverContext{ExtraStartNodes: req.ExtraStartNodes, RemoteEligible: req.RemoteEligible}
	}
	j2, e1 := encodePOE2J2(pl)
	p2, e2 := store.EncodePlanCode(pl)
	if e1 != nil || e2 != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": "cannot encode solved plan"})
		return 1
	}

	writeJSONOut(map[string]interface{}{
		"ok":           true,
		"tree_version": lc.Raw.Version,
		"result":       res,
		"socket_codes": extractSocketCodes(lc, res.Allocated),
		"gained_codes": extractSocketCodes(lc, res.GainedJewels),
		"poe2j2":       j2,
		"poe2p2":       p2,
	})
	return 0
}

func cmdPath(lc *loadedContext, args []string) int {
	fs := flag.NewFlagSet("path", flag.ContinueOnError)
	classID := fs.Int("class", 10, "classId")
	allowOracle := fs.Bool("allow-oracle", false, "allow Oracle hidden paths")
	allocatedCSV := fs.String("allocated", "", "comma-separated allocated nodes")
	targetTok := fs.String("target", "", "target node ID or S-code")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	target := resolveNodeToken(lc, *targetTok)
	if target == "" {
		writeJSONOut(map[string]interface{}{"ok": false, "error": "--target is required"})
		return 2
	}
	p, err := lc.Graph.ShortestPath(*classID, *allowOracle, parseCSVTokens(lc, *allocatedCSV), target)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	type stepInfo struct {
		ID   string `json:"id"`
		Code string `json:"code,omitempty"`
		Kind string `json:"kind"`
		TW   string `json:"tw"`
		EN   string `json:"en"`
	}
	steps := make([]stepInfo, 0, len(p))
	for _, id := range p {
		rn := lc.Raw.Nodes[id]
		if rn != nil {
			steps = append(steps, stepInfo{ID: id, Code: rn.Code, Kind: rn.Kind, TW: rn.Name.TW, EN: rn.Name.EN})
		} else {
			steps = append(steps, stepInfo{ID: id})
		}
	}
	writeJSONOut(map[string]interface{}{
		"ok":     true,
		"target": target,
		"cost":   len(p),
		"path":   p,
		"steps":  steps,
	})
	return 0
}

func cmdEncode(lc *loadedContext, args []string) int {
	fs := flag.NewFlagSet("encode", flag.ContinueOnError)
	inPath := fs.String("in", "-", "input plan JSON file or '-' for stdin")
	noJewels := fs.Bool("no-jewels", false, "strip activeJewels from output share code")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	raw, err := readInputText(func() string {
		if *inPath == "-" {
			return "-"
		}
		return "@" + *inPath
	}())
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	var pl store.Plan
	if err := json.Unmarshal([]byte(raw), &pl); err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	if *noJewels {
		pl.ActiveJewels = []store.JewelSocketConfig{}
	}
	j2, err := encodePOE2J2(pl)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	p2, err := store.EncodePlanCode(pl)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	writeJSONOut(map[string]interface{}{
		"ok":           true,
		"allocated":    len(pl.Allocated),
		"socket_codes": extractSocketCodes(lc, pl.Allocated),
		"poe2j2":       j2,
		"poe2p2":       p2,
	})
	return 0
}

func cmdDecode(lc *loadedContext, args []string) int {
	fs := flag.NewFlagSet("decode", flag.ContinueOnError)
	codeArg := fs.String("code", "", "POE2J2:/POE2P2: share code, @file, or '-' for stdin")
	noJewels := fs.Bool("no-jewels", false, "strip activeJewels in normalized output")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	src := *codeArg
	if src == "" && fs.NArg() > 0 {
		src = fs.Arg(0)
	}
	text, err := readInputText(src)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	pl, fmtName, err := decodeAnyPlanCode(text)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		return 1
	}
	if *noJewels {
		pl.ActiveJewels = []store.JewelSocketConfig{}
	}
	j2, _ := encodePOE2J2(pl)
	p2, _ := store.EncodePlanCode(pl)
	writeJSONOut(map[string]interface{}{
		"ok":           true,
		"input_format": fmtName,
		"plan":         pl,
		"socket_codes": extractSocketCodes(lc, pl.Allocated),
		"poe2j2":       j2,
		"poe2p2":       p2,
	})
	return 0
}

func runSelfTest(lc *loadedContext) (string, error) {
	// 1. Structural graph sanity (version-agnostic: works across 1.0, 1.0.0c, 1.1, 2.0+)
	if len(lc.Raw.Nodes) < 100 || len(lc.Raw.Edges) < 100 || len(lc.Raw.Classes) == 0 {
		return "", fmt.Errorf("tree data looks incomplete: nodes=%d edges=%d classes=%d", len(lc.Raw.Nodes), len(lc.Raw.Edges), len(lc.Raw.Classes))
	}
	// 2. Socket code continuity S01..S{N} (no hardcoded total count; patch-specific rules live in internal/solver/solver_test.go)
	if len(lc.CodeToID) == 0 {
		return "", errors.New("no S-coded jewel sockets found in tree data")
	}
	for i := 1; i <= len(lc.CodeToID); i++ {
		c := fmt.Sprintf("S%02d", i)
		if lc.CodeToID[c] == "" {
			return "", fmt.Errorf("non-contiguous socket code %s (total=%d)", c, len(lc.CodeToID))
		}
	}
	// 3. Dynamically pick a valid class & 2 reachable non-hidden sockets (zero hardcoded node IDs!)
	testClass := lc.Raw.Classes[0]
	for _, c := range lc.Raw.Classes {
		if c.StartNode != "" && len(lc.Graph.Adj[c.StartNode]) > 0 {
			testClass = c
			break
		}
	}
	var targets []string
	for i := 1; i <= len(lc.CodeToID) && len(targets) < 2; i++ {
		id := lc.CodeToID[fmt.Sprintf("S%02d", i)]
		if id == "" {
			continue
		}
		if p, err := lc.Graph.ShortestPath(testClass.ID, false, nil, id); err == nil && len(p) > 0 {
			targets = append(targets, id)
		}
	}
	if len(targets) < 2 {
		return "", fmt.Errorf("could not find 2 reachable sockets from class %d", testClass.ID)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	rMin, err := lc.Graph.Solve(ctx, solver.SolveRequest{
		ClassID:   testClass.ID,
		Preferred: targets,
		Mode:      "min_points",
		PointCap:  lc.Raw.MaxPoints,
	}, nil)
	if err != nil || rMin.TotalPoints <= 0 {
		return "", fmt.Errorf("min_points self-test failed: err=%v res=%+v", err, rMin)
	}
	rMax, err := lc.Graph.Solve(ctx, solver.SolveRequest{
		ClassID:          testClass.ID,
		Preferred:        targets,
		Mode:             "max_jewels",
		MaxExtraPerJewel: 4,
		PointCap:         lc.Raw.MaxPoints,
	}, nil)
	if err != nil || rMax.TotalJewels < rMin.TotalJewels {
		return "", fmt.Errorf("max_jewels self-test failed: err=%v res=%+v", err, rMax)
	}
	// 4. Encode / decode round-trip for both POE2J2 and POE2P2
	pl := store.Plan{
		Name:         "SelfTest",
		Version:      lc.Raw.Version,
		ClassID:      testClass.ID,
		Allocated:    rMin.Allocated,
		Preferred:    targets,
		Choices:      map[string]string{},
		ActiveJewels: []store.JewelSocketConfig{},
	}
	j2, err := encodePOE2J2(pl)
	if err != nil {
		return "", err
	}
	d1, f1, err := decodeAnyPlanCode(j2)
	if err != nil || f1 != "POE2J2" || len(d1.Allocated) != len(pl.Allocated) {
		return "", fmt.Errorf("POE2J2 round-trip failed: err=%v fmt=%s", err, f1)
	}
	p2, err := store.EncodePlanCode(pl)
	if err != nil {
		return "", err
	}
	d2, f2, err := decodeAnyPlanCode(p2)
	if err != nil || f2 != "POE2P2" || len(d2.Allocated) != len(pl.Allocated) {
		return "", fmt.Errorf("POE2P2 round-trip failed: err=%v fmt=%s", err, f2)
	}
	// 5. Latest HTML presence check
	if lc.LatestHTML == "" {
		return "", fmt.Errorf("no poe2-passive-solver_v*.html found in %s", lc.SolverDir)
	}
	// 6. Tree drift check (if built with SHA256)
	if buildTreeSHA256 != "" && buildTreeSHA256 != lc.TreeSHA256 {
		return "", fmt.Errorf("tree JSON drift detected: built=%s active=%s (run sync.ps1)", buildTreeSHA256[:12], lc.TreeSHA256[:12])
	}
	return j2, nil
}

func cmdSelfTest(lc *loadedContext) int {
	t0 := time.Now()
	sampleJ2, err := runSelfTest(lc)
	if err != nil {
		writeJSONOut(map[string]interface{}{
			"ok":         false,
			"error":      err.Error(),
			"elapsed_ms": time.Since(t0).Milliseconds(),
		})
		return 1
	}
	writeJSONOut(map[string]interface{}{
		"ok":              true,
		"cli_version":     buildVersion,
		"tree_version":    lc.Raw.Version,
		"tree_sha256":     lc.TreeSHA256,
		"latest_html":     lc.LatestHTML,
		"latest_html_ver": lc.HTMLVer,
		"sockets_checked": len(lc.CodeToID),
		"sample_poe2j2":   sampleJ2,
		"elapsed_ms":      time.Since(t0).Milliseconds(),
	})
	return 0
}

func main() {
	global := flag.NewFlagSet("passive-solver-cli", flag.ContinueOnError)
	solverDir := global.String("solver-dir", "", "optional override for poe2-passive-solver root dir")
	treePath := global.String("tree", "", "optional override for tree_*.json path")
	if err := global.Parse(os.Args[1:]); err != nil {
		os.Exit(2)
	}
	rest := global.Args()
	if len(rest) == 0 {
		fmt.Fprintln(os.Stderr, "Usage: passive-solver-cli [--solver-dir DIR] [--tree FILE] <info|sockets|search|solve|path|encode|decode|self-test> [flags]")
		os.Exit(2)
	}
	sub := strings.ToLower(rest[0])
	subArgs := rest[1:]

	lc, err := loadContext(*solverDir, *treePath)
	if err != nil {
		writeJSONOut(map[string]interface{}{"ok": false, "error": err.Error()})
		os.Exit(1)
	}

	var code int
	switch sub {
	case "info":
		code = cmdInfo(lc)
	case "sockets":
		code = cmdSockets(lc, subArgs)
	case "search":
		code = cmdSearch(lc, subArgs)
	case "solve":
		code = cmdSolve(lc, subArgs)
	case "path":
		code = cmdPath(lc, subArgs)
	case "encode":
		code = cmdEncode(lc, subArgs)
	case "decode":
		code = cmdDecode(lc, subArgs)
	case "self-test":
		code = cmdSelfTest(lc)
	default:
		writeJSONOut(map[string]interface{}{"ok": false, "error": "unknown subcommand: " + sub})
		code = 2
	}
	os.Exit(code)
}
