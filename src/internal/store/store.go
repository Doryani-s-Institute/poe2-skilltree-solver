package store

import (
	"bytes"
	"compress/zlib"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	PlanCodePrefixV1 = "POE2P1:"
	PlanCodePrefix   = "POE2P2:"
)

type JewelSocketConfig struct {
	NodeID  string `json:"nodeId"`
	Mode    string `json:"mode"`
	Color   string `json:"color"`
	Visible bool   `json:"visible"`
}

// Explicit headless assumptions have no backing jewel or ascendancy choice.
// Keep them separate from the effects derived from editable equipment.
type SolverContext struct {
	ExtraStartNodes []string `json:"extraStartNodes,omitempty"`
	RemoteEligible  []string `json:"remoteEligible,omitempty"`
}

type Plan struct {
	SolverContext      *SolverContext      `json:"solverContext,omitempty"`
	ID                 string              `json:"id"`
	Name               string              `json:"name"`
	Version            string              `json:"version"`
	ClassID            int                 `json:"classId"`
	AscID              string              `json:"ascId,omitempty"`
	AllowOracle        bool                `json:"allowOracle"`
	Baryanic           bool                `json:"baryanic,omitempty"`
	Allocated          []string            `json:"allocated"`
	RemoteOrigins      []string            `json:"remoteOrigins,omitempty"`
	AscAllocated       []string            `json:"ascAllocated,omitempty"`
	Preferred          []string            `json:"preferred"`
	Choices            map[string]string   `json:"choices"`
	ActiveJewels       []JewelSocketConfig `json:"activeJewels,omitempty"`
	AnointedNodeID     string              `json:"anointedNodeId,omitempty"`
	ExtraStartNodes    []string            `json:"extraStartNodes,omitempty"`
	RequiredSockets    []string            `json:"requiredSockets,omitempty"`
	WeaponSets         map[string][]string `json:"weaponSets,omitempty"`
	WeaponSetPreferred map[string][]string `json:"weaponSetPreferred,omitempty"`
	UpdatedAt          int64               `json:"updatedAt"`
}

type Preferences struct {
	Language             string  `json:"language"`             // "zh-poe2" (简体界面+繁体专名), "zh-CN", "zh-TW", "bilingual", "en"
	Theme                string  `json:"theme"`                // "dark", "light", "system"
	UIScale              string  `json:"uiScale,omitempty"`    // "auto" (viewport-adaptive) or explicit factor ("0.76".."1.00")
	ShowBackground       bool    `json:"showBackground"`       // show center wheel & sector guides
	BackgroundBrightness float64 `json:"backgroundBrightness"` // 0.0 - 1.0
	UnselectedBrightness float64 `json:"unselectedBrightness"` // 0.1 - 1.0
	ShowCategoryIcons    bool    `json:"showCategoryIcons"`
	ExportSize           int     `json:"exportSize"` // 2048 or 3840 (4K)
	ShowInspector        bool    `json:"showInspector"`
	LastPlanID           string  `json:"lastPlanId"`
}

func DefaultPreferences() Preferences {
	return Preferences{
		Language:             "zh-poe2",
		Theme:                "dark",
		UIScale:              "auto",
		ShowBackground:       true,
		BackgroundBrightness: 0.58,
		UnselectedBrightness: 0.85,
		ShowCategoryIcons:    true,
		ExportSize:           3840,
		ShowInspector:        true,
	}
}

type Store struct {
	mu       sync.Mutex
	rootDir  string
	plansDir string
	trashDir string
	prefPath string
}

func Open(appName string) (*Store, error) {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	root := filepath.Join(cfgDir, appName)
	plansDir := filepath.Join(root, "plans")
	trashDir := filepath.Join(root, "trash")
	for _, d := range []string{root, plansDir, trashDir} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return nil, err
		}
	}
	return &Store{
		rootDir:  root,
		plansDir: plansDir,
		trashDir: trashDir,
		prefPath: filepath.Join(root, "preferences.json"),
	}, nil
}

func (s *Store) RootDir() string {
	return s.rootDir
}

func (s *Store) LoadPreferences() Preferences {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := DefaultPreferences()
	raw, err := os.ReadFile(s.prefPath)
	if err != nil {
		return p
	}
	_ = json.Unmarshal(raw, &p)
	if p.Language == "" {
		p.Language = "zh-poe2"
	}
	if p.Theme == "" {
		p.Theme = "dark"
	}
	if p.ExportSize != 2048 && p.ExportSize != 3840 {
		p.ExportSize = 3840
	}
	if p.UnselectedBrightness <= 0.05 {
		p.UnselectedBrightness = 0.85
	}
	return p
}

func (s *Store) SavePreferences(p Preferences) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.prefPath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.prefPath)
}

func newID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

func (s *Store) ListPlans() ([]Plan, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(s.plansDir)
	if err != nil {
		return nil, err
	}
	var out []Plan
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(strings.ToLower(e.Name()), ".json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(s.plansDir, e.Name()))
		if err != nil {
			continue
		}
		var pl Plan
		if err := json.Unmarshal(raw, &pl); err != nil || pl.ID == "" {
			continue
		}
		if pl.Choices == nil {
			pl.Choices = map[string]string{}
		}
		out = append(out, pl)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].UpdatedAt > out[j].UpdatedAt
	})
	return out, nil
}

func (s *Store) SavePlan(pl Plan) (Plan, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if pl.ID == "" || strings.ContainsAny(pl.ID, `/\..`) {
		pl.ID = newID()
	}
	pl.Name = strings.TrimSpace(pl.Name)
	if pl.Name == "" {
		pl.Name = "新方案"
	}
	if pl.Version == "" {
		pl.Version = "1.0"
	}
	if pl.Choices == nil {
		pl.Choices = map[string]string{}
	}
	pl.UpdatedAt = time.Now().Unix()

	raw, err := json.MarshalIndent(pl, "", "  ")
	if err != nil {
		return pl, err
	}
	dst := filepath.Join(s.plansDir, pl.ID+".json")
	tmp := dst + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return pl, err
	}
	if err := os.Rename(tmp, dst); err != nil {
		return pl, err
	}
	return pl, nil
}

func (s *Store) DeletePlan(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id == "" || strings.ContainsAny(id, `/\..`) {
		return errors.New("invalid plan id")
	}
	src := filepath.Join(s.plansDir, id+".json")
	if _, err := os.Stat(src); err != nil {
		return err
	}
	ts := time.Now().Format("20060102-150405")
	dst := filepath.Join(s.trashDir, fmt.Sprintf("%s_%s.json", ts, id))
	return os.Rename(src, dst)
}

type sharePayload struct {
	SC  *SolverContext      `json:"sc,omitempty"`
	V   string              `json:"v"`
	N   string              `json:"n"`
	C   int                 `json:"c"`
	Asc string              `json:"asc,omitempty"`
	O   bool                `json:"o,omitempty"`
	Bar bool                `json:"bar,omitempty"`
	A   []string            `json:"a"`
	RO  []string            `json:"ro,omitempty"`
	AA  []string            `json:"aa,omitempty"`
	P   []string            `json:"p"`
	Ch  map[string]string   `json:"ch,omitempty"`
	Jw  []JewelSocketConfig `json:"jw,omitempty"`
	An  string              `json:"an,omitempty"`
	ES  []string            `json:"es,omitempty"`
	RS  []string            `json:"rs,omitempty"`
	WS  map[string][]string `json:"ws,omitempty"`
	WSP map[string][]string `json:"wsp,omitempty"`
}

func EncodePlanCode(pl Plan) (string, error) {
	sp := sharePayload{
		V:   "1.0",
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
	raw, err := json.Marshal(sp)
	if err != nil {
		return "", err
	}
	var buf bytes.Buffer
	zw := zlib.NewWriter(&buf)
	if _, err := zw.Write(raw); err != nil {
		return "", err
	}
	if err := zw.Close(); err != nil {
		return "", err
	}
	return PlanCodePrefix + base64.RawURLEncoding.EncodeToString(buf.Bytes()), nil
}

func DecodePlanCode(code string) (Plan, error) {
	code = strings.TrimSpace(code)
	if idx := strings.Index(code, "#share="); idx != -1 {
		code = code[idx+len("#share="):]
	}
	if len(code) > 250000 {
		return Plan{}, errors.New("plan code too large")
	}
	var b64 string
	if strings.HasPrefix(code, PlanCodePrefix) {
		b64 = strings.TrimPrefix(code, PlanCodePrefix)
	} else if strings.HasPrefix(code, PlanCodePrefixV1) {
		b64 = strings.TrimPrefix(code, PlanCodePrefixV1)
	} else {
		return Plan{}, errors.New("invalid plan code format")
	}
	comp, err := base64.RawURLEncoding.DecodeString(b64)
	if err != nil {
		return Plan{}, err
	}
	zr, err := zlib.NewReader(bytes.NewReader(comp))
	if err != nil {
		return Plan{}, err
	}
	defer zr.Close()
	raw, err := io.ReadAll(io.LimitReader(zr, 2*1024*1024))
	if err != nil {
		return Plan{}, err
	}
	var sp sharePayload
	if err := json.Unmarshal(raw, &sp); err != nil {
		return Plan{}, err
	}
	if sp.V != "" && sp.V != "1.0" {
		return Plan{}, fmt.Errorf("version mismatch: %s", sp.V)
	}
	if sp.Ch == nil {
		sp.Ch = map[string]string{}
	}
	name := strings.TrimSpace(sp.N)
	if name == "" {
		name = "导入方案"
	}
	return Plan{
		Name:               name,
		Version:            "1.0",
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
	}, nil
}
