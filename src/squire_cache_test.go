package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLocalSquireIdentity(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("POE2_POB_DATA_DIR", dir)
	path := filepath.Join(dir, "poe_api_response.json")
	a, b, c := strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)
	raw := `{"character":{"name":"PrivateName","level":93,"equipment":[{"id":"` + a + `"},{"id":"` + b + `"},{"id":"` + c + `"}],"squire":[{},{},{},{},{},{}]}}`
	set := func(v string) {
		if err := os.WriteFile(path, []byte(v), 0600); err != nil {
			t.Fatal(err)
		}
	}
	set(raw)
	service := new(AppService)
	stamp := service.SquireCacheStamp(context.Background())
	if stamp == "" {
		t.Fatal("missing cache stamp")
	}
	query := func(q string, want bool) {
		t.Helper()
		got, err := service.SquireEquipment(context.Background(), q)
		if (err == nil) != want || strings.Contains(got, "PrivateName") || strings.Contains(got, a) {
			t.Fatalf("unexpected match %v", err)
		}
	}
	query(`{"name":"other"}`, false)
	query(`{"name":"PrivateName"}`, true)
	query(`{"ids":["`+a+`","`+a+`","`+a+`"]}`, false)
	ids := `{"ids":["` + a + `","` + b + `","` + c + `"]}`
	query(ids, true)
	query(strings.Replace(ids, "{", `{"hash":"different",`, 1), false)
	set(strings.Replace(raw, "{", `{"partial":true,`, 1))
	query(ids, false)
	set(strings.Replace(raw, "{},", "", 1))
	query(ids, false)
	set("{}")
	query(ids, false)
	if service.SquireCacheStamp(context.Background()) == stamp {
		t.Fatal("changed cache not detected")
	}
	t.Setenv("POE2_POB_DATA_DIR", "relative")
	if service.SquireCacheStamp(context.Background()) != "" {
		t.Fatal("relative paths must not be probed")
	}
}
