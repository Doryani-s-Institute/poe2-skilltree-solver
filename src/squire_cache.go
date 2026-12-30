package main

import (
	"bytes"
	"context"
	"crypto/sha1" // PoB's Import.lastCharacterHash format
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// Only a local installation or a build flag can choose the cache directory.
// The webview supplies identity hints, never a path or a URL.
var bundledPoBData string

type gearIdentity struct {
	Hash string   `json:"hash"`
	Name string   `json:"name"`
	IDs  []string `json:"ids"`
}

func squireCachePath() string {
	dir := os.Getenv("POE2_POB_DATA_DIR")
	if dir == "" {
		dir = bundledPoBData
	}
	if !filepath.IsAbs(dir) {
		return ""
	}
	return filepath.Join(dir, "poe_api_response.json")
}

func squireStamp(info os.FileInfo) string {
	return strconv.FormatInt(info.ModTime().UnixNano(), 10) + ":" + strconv.FormatInt(info.Size(), 10)
}

// Poll only metadata. The matching and validation in localSquire still apply on refresh.
func (a *AppService) SquireCacheStamp(ctx context.Context) string {
	info, err := os.Stat(squireCachePath())
	if err != nil || !info.Mode().IsRegular() {
		return ""
	}
	return squireStamp(info)
}

func (a *AppService) SquireEquipment(ctx context.Context, raw string) (string, error) {
	path := squireCachePath()
	if path == "" {
		return "", errors.New("未配置 PoB2 缓存目录")
	}
	return localSquire(path, raw)
}

func localSquire(path, raw string) (string, error) {
	var q gearIdentity
	if len(raw) > 16384 || json.Unmarshal([]byte(raw), &q) != nil {
		return "", errors.New("角色标识无效")
	}
	missing := errors.New("请在本机 PoB2 重新导入该角色的装备与技能，再点重新计算。")
	f, err := os.Open(path)
	if err != nil {
		return "", missing
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 4<<20 {
		return "", missing
	}
	data, err := io.ReadAll(io.LimitReader(f, (4<<20)+1))
	if err != nil || int64(len(data)) != info.Size() {
		return "", missing
	}
	var result struct {
		Partial, Historical bool
		Character           struct {
			Name                string
			Level               int
			Partial, Historical bool
			Equipment           []struct{ ID string }
			Squire              []json.RawMessage
		}
	}
	if json.Unmarshal(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}), &result) != nil {
		return "", missing
	}
	c := result.Character
	if c.Name == "" || c.Level < 1 || c.Level > 100 || c.Partial || c.Historical || result.Partial || result.Historical || len(c.Squire) != 6 {
		return "", missing
	}
	sum := sha1.Sum([]byte(c.Name))
	hash := hex.EncodeToString(sum[:])
	if q.Hash != "" && !strings.EqualFold(q.Hash, hash) || q.Name != "" && !strings.EqualFold(q.Name, c.Name) {
		return "", missing
	}
	ids := make(map[string]bool)
	for _, item := range c.Equipment {
		if len(item.ID) == 64 {
			ids[item.ID] = true
		}
	}
	matches := 0
	for _, id := range q.IDs {
		if ids[id] {
			matches++
			delete(ids, id)
		}
	}
	if q.Hash == "" && q.Name == "" && matches < 3 {
		return "", missing
	}
	out, err := json.Marshal(map[string]any{"level": c.Level, "squire": c.Squire, "date": info.ModTime().Format("2006-01-02 15:04"), "matched": matches, "stamp": squireStamp(info)})
	return string(out), err
}
