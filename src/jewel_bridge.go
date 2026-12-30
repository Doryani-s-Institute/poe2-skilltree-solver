package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
)

// Only the local release or the user can select an executable directory.
var bundledPoB string

const jewelLimit = 10_000_000

type jewelRunner struct {
	mu     sync.Mutex
	cancel context.CancelFunc
	seq    uint64
}

func jewelPaths() (string, string, error) {
	dir := os.Getenv("POE2_POB_BRIDGE_DIR")
	if dir == "" {
		dir = bundledPoB
	}
	py := filepath.Join(dir, "..", "servers", "Scripts", "python.exe")
	bridge := filepath.Join(dir, "pob_bridge.py")
	if !filepath.IsAbs(dir) {
		return "", "", errors.New("请配置本机 POE2_POB_BRIDGE_DIR")
	}
	for _, p := range []string{py, bridge, filepath.Join(dir, "pob_timeless.py"), filepath.Join(dir, "pob_timeless.lua"), filepath.Join(dir, "jewels.json")} {
		if f, err := os.Stat(p); err != nil || !f.Mode().IsRegular() {
			return "", "", errors.New("本机 PoB2 未安装军团收益模块")
		}
	}
	return py, bridge, nil
}
func (a *AppService) CancelJewelRank(ctx context.Context) bool {
	j := &a.jewels
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.cancel == nil {
		return false
	}
	j.cancel()
	return true
}
func (a *AppService) JewelRank(ctx context.Context, raw string) (string, error) {
	if len(raw) > jewelLimit || !json.Valid([]byte(raw)) {
		return "", errors.New("请求无效或超过 10 MB")
	}
	py, bridge, err := jewelPaths()
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithCancel(ctx)
	j := &a.jewels
	j.mu.Lock()
	if j.cancel != nil {
		j.cancel()
	}
	j.seq++
	seq := j.seq
	j.cancel = cancel
	j.mu.Unlock()
	defer func() {
		cancel()
		j.mu.Lock()
		if j.seq == seq {
			j.cancel = nil
		}
		j.mu.Unlock()
	}()
	cmd := exec.CommandContext(ctx, py, "-E", "-s", "-B", "-X", "utf8", bridge, "--game", "poe2", "--mode", "timeless-rank")
	hideJewelWindow(cmd)
	cmd.Dir = filepath.Dir(bridge)
	cmd.Stdin = strings.NewReader(raw)
	out, err := cmd.Output()
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	if !json.Valid(out) {
		return "", errors.New("本机 PoB2 未返回有效数据，请检查引擎和角色版本")
	}
	if err != nil {
		var status struct{ Error string }
		if json.Unmarshal(out, &status) == nil && status.Error != "" {
			return "", errors.New(status.Error)
		}
		return "", errors.New("PoB2 计算失败")
	}
	return string(out), nil
}

// The standalone HTML never calls this endpoint. Do not enable it on a public interface.
func (a *AppService) registerJewelRank(mux *http.ServeMux, addr string) {
	host, _, err := net.SplitHostPort(addr)
	if err != nil || !net.ParseIP(host).IsLoopback() {
		return
	}
	mux.HandleFunc("/api/jewel-rank", func(w http.ResponseWriter, r *http.Request) {
		typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if r.Method != "POST" || typ != "application/json" || r.Host != addr || r.Header.Get("Origin") != "http://"+addr {
			http.Error(w, "local requests only", http.StatusForbidden)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, jewelLimit))
		if err != nil {
			http.Error(w, "请求过大", http.StatusRequestEntityTooLarge)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		result, err := a.JewelRank(r.Context(), string(body))
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		_, _ = io.WriteString(w, result)
	})
}
