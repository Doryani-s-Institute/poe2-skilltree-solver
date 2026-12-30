package main

import (
	"context"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/transfer"

	"poe2-passive-solver/internal/solver"
	"poe2-passive-solver/internal/store"
)

//go:embed frontend/*
var embeddedFiles embed.FS

var SolveProgressEvent = mygo.NewEvent[solver.ProgressUpdate]("solve:progress")

type AppService struct {
	jewels jewelRunner
	graph  *solver.Graph
	store  *store.Store
	winMu  sync.Mutex
	win    *mygo.Window

	solveMu     sync.Mutex
	solveCancel context.CancelFunc
	solveSeq    uint64
}

type BootstrapResponse struct {
	Plans       []store.Plan      `json:"plans"`
	Preferences store.Preferences `json:"preferences"`
	DataDir     string            `json:"dataDir"`
	AppVersion  string            `json:"appVersion"`
}

func (a *AppService) setWindow(w *mygo.Window) {
	a.winMu.Lock()
	a.win = w
	a.winMu.Unlock()
}

func (a *AppService) getWindow() *mygo.Window {
	a.winMu.Lock()
	defer a.winMu.Unlock()
	return a.win
}

func (a *AppService) Bootstrap(ctx context.Context) (*BootstrapResponse, error) {
	plans, err := a.store.ListPlans()
	if err != nil {
		plans = []store.Plan{}
	}
	prefs := a.store.LoadPreferences()
	return &BootstrapResponse{
		Plans:       plans,
		Preferences: prefs,
		DataDir:     a.store.RootDir(),
		AppVersion:  "31.0.0",
	}, nil
}

func (a *AppService) Solve(ctx context.Context, req solver.SolveRequest) (*solver.SolveResult, error) {
	solveCtx, cancel := context.WithCancel(ctx)
	a.solveMu.Lock()
	if a.solveCancel != nil {
		a.solveCancel()
	}
	a.solveSeq++
	mySeq := a.solveSeq
	a.solveCancel = cancel
	a.solveMu.Unlock()

	defer func() {
		a.solveMu.Lock()
		if a.solveSeq == mySeq {
			a.solveCancel = nil
		}
		a.solveMu.Unlock()
		cancel()
	}()

	var lastBroadcast time.Time
	res, err := a.graph.Solve(solveCtx, req, func(p solver.ProgressUpdate) {
		now := time.Now()
		if p.Percent >= 100 || now.Sub(lastBroadcast) >= 40*time.Millisecond {
			lastBroadcast = now
			SolveProgressEvent.Broadcast(p)
		}
	})
	if err != nil {
		return nil, err
	}
	return res, nil
}

func (a *AppService) CancelSolve(ctx context.Context) bool {
	a.solveMu.Lock()
	defer a.solveMu.Unlock()
	if a.solveCancel != nil {
		a.solveCancel()
		a.solveCancel = nil
		return true
	}
	return false
}

func (a *AppService) SavePlan(ctx context.Context, pl store.Plan) (store.Plan, error) {
	return a.store.SavePlan(pl)
}

func (a *AppService) DeletePlan(ctx context.Context, id string) ([]store.Plan, error) {
	if err := a.store.DeletePlan(id); err != nil {
		return nil, err
	}
	return a.store.ListPlans()
}

func (a *AppService) SavePreferences(ctx context.Context, prefs store.Preferences) error {
	return a.store.SavePreferences(prefs)
}

func (a *AppService) EncodePlan(ctx context.Context, pl store.Plan) (string, error) {
	return store.EncodePlanCode(pl)
}

func (a *AppService) DecodePlan(ctx context.Context, code string) (store.Plan, error) {
	return store.DecodePlanCode(code)
}

func (a *AppService) ImportPoB(ctx context.Context, input string) (*store.PoBImportResult, error) {
	return store.DecodePoBInput(ctx, input)
}

func (a *AppService) ExportPoB(ctx context.Context, req store.PoBExportRequest) (string, error) {
	return store.EncodePoBCode(req)
}

func (a *AppService) CopyText(ctx context.Context, text string) error {
	return mygo.Clipboard.Write(transfer.New(transfer.NewItem(
		transfer.Bytes(transfer.Text, []byte(text)),
	)))
}

func (a *AppService) OpenDataFolder(ctx context.Context) error {
	return mygo.Shell.OpenPath(a.store.RootDir())
}

type ExportPNGRequest struct {
	PlanName string `json:"planName"`
	DataURL  string `json:"dataUrl"`
}

type ExportPNGResponse struct {
	SavedPath string `json:"savedPath"`
	Canceled  bool   `json:"canceled"`
}

func sanitizeFileName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "poe2-passive"
	}
	for _, r := range `<>:"/\|?*` {
		name = strings.ReplaceAll(name, string(r), "_")
	}
	return name
}

func (a *AppService) ExportPNG(ctx context.Context, req ExportPNGRequest) (*ExportPNGResponse, error) {
	idx := strings.Index(req.DataURL, "base64,")
	if idx == -1 {
		return nil, errors.New("invalid PNG data URL")
	}
	pngBytes, err := base64.StdEncoding.DecodeString(req.DataURL[idx+7:])
	if err != nil {
		return nil, err
	}

	defaultName := fmt.Sprintf("%s-poe2-1.0-passive.png", sanitizeFileName(req.PlanName))
	target, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      a.getWindow(),
		Title:       "导出高清天赋图 (PNG)",
		DefaultPath: defaultName,
		Filters: []mygo.FileFilter{
			{Name: "PNG 图片", Extensions: []string{"png"}},
		},
	})
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(target) == "" {
		return &ExportPNGResponse{Canceled: true}, nil
	}
	if !strings.HasSuffix(strings.ToLower(target), ".png") {
		target += ".png"
	}
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return nil, err
	}
	if err := os.WriteFile(target, pngBytes, 0o644); err != nil {
		return nil, err
	}
	return &ExportPNGResponse{SavedPath: target}, nil
}

func (a *AppService) ShowExportedFile(ctx context.Context, path string) {
	if strings.TrimSpace(path) != "" {
		mygo.Shell.ShowItemInFolder(path)
	}
}

func main() {
	serveAddr := flag.String("serve", "", "optional local HTTP address (e.g. 127.0.0.1:18765) for browser/headless testing")
	flag.Parse()

	frontFS, err := fs.Sub(embeddedFiles, "frontend")
	if err != nil {
		log.Fatal(err)
	}
	treeBytes, err := fs.ReadFile(frontFS, "assets/tree_1_0.json")
	if err != nil {
		log.Fatal(err)
	}
	graph, err := solver.LoadGraph(treeBytes)
	if err != nil {
		log.Fatal(err)
	}
	st, err := store.Open("poe2-passive-solver")
	if err != nil {
		log.Fatal(err)
	}

	svc := &AppService{
		graph: graph,
		store: st,
	}

	if *serveAddr != "" {
		runHTTPServer(*serveAddr, frontFS, svc)
		return
	}

	app := mygo.App
	app.SetName("poe2-passive-solver")
	mygo.SetFrontend(frontFS)
	mygo.Bind(svc)

	app.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:           "PoE2 1.0 角色天赋最优路线求解器 v31",
			Width:           1480,
			Height:          885,
			MinWidth:        1024,
			MinHeight:       660,
			BackgroundColor: "light-dark(#f5f3ef, #121214)",
			URL:             "/index.html",
		})
		svc.setWindow(win)
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

func runHTTPServer(addr string, frontFS fs.FS, svc *AppService) {
	mux := http.NewServeMux()
	writeJSON := func(w http.ResponseWriter, v interface{}, err error) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(v)
	}
	mux.HandleFunc("/api/bootstrap", func(w http.ResponseWriter, r *http.Request) {
		res, err := svc.Bootstrap(r.Context())
		writeJSON(w, res, err)
	})
	mux.HandleFunc("/api/solve", func(w http.ResponseWriter, r *http.Request) {
		var req solver.SolveRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, nil, err)
			return
		}
		res, err := svc.Solve(r.Context(), req)
		writeJSON(w, res, err)
	})
	mux.HandleFunc("/api/save-plan", func(w http.ResponseWriter, r *http.Request) {
		var pl store.Plan
		if err := json.NewDecoder(r.Body).Decode(&pl); err != nil {
			writeJSON(w, nil, err)
			return
		}
		res, err := svc.SavePlan(r.Context(), pl)
		writeJSON(w, res, err)
	})
	mux.HandleFunc("/api/delete-plan", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, nil, err)
			return
		}
		res, err := svc.DeletePlan(r.Context(), body.ID)
		writeJSON(w, res, err)
	})
	mux.HandleFunc("/api/save-prefs", func(w http.ResponseWriter, r *http.Request) {
		var prefs store.Preferences
		if err := json.NewDecoder(r.Body).Decode(&prefs); err != nil {
			writeJSON(w, nil, err)
			return
		}
		err := svc.SavePreferences(r.Context(), prefs)
		writeJSON(w, map[string]bool{"ok": err == nil}, err)
	})
	mux.HandleFunc("/api/encode", func(w http.ResponseWriter, r *http.Request) {
		var pl store.Plan
		if err := json.NewDecoder(r.Body).Decode(&pl); err != nil {
			writeJSON(w, nil, err)
			return
		}
		code, err := svc.EncodePlan(r.Context(), pl)
		writeJSON(w, map[string]string{"code": code}, err)
	})
	mux.HandleFunc("/api/decode", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Code string `json:"code"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, nil, err)
			return
		}
		pl, err := svc.DecodePlan(r.Context(), body.Code)
		writeJSON(w, pl, err)
	})
	svc.registerJewelRank(mux, addr)
	mux.Handle("/", http.FileServer(http.FS(frontFS)))
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Listening on http://%s\n", ln.Addr().String())
	log.Fatal(http.Serve(ln, mux))
}
