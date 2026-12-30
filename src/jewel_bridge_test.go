package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestJewelLocalOnly(t *testing.T) {
	const addr = "127.0.0.1:18889"
	svc := new(AppService)
	t.Setenv("POE2_POB_BRIDGE_DIR", "relative")
	if _, err := svc.JewelRank(context.Background(), "{}"); err == nil {
		t.Fatal("relative path executed")
	}
	if _, err := svc.JewelRank(context.Background(), "{"); err == nil {
		t.Fatal("bad JSON")
	}
	for _, c := range []struct {
		listen, host, origin, typ string
		status                    int
	}{
		{addr, addr, "http://" + addr, "application/json", 400},
		{addr, addr, "https://example.org", "application/json", 403},
		{addr, "example.org", "http://" + addr, "application/json", 403},
		{addr, addr, "http://" + addr, "text/plain", 403},
		{"0.0.0.0:18889", addr, "http://" + addr, "application/json", 404},
	} {
		mux := http.NewServeMux()
		svc.registerJewelRank(mux, c.listen)
		r := httptest.NewRequest("POST", "http://"+c.host+"/api/jewel-rank", strings.NewReader("{}"))
		r.Header.Set("Origin", c.origin)
		r.Header.Set("Content-Type", c.typ)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, r)
		if rec.Code != c.status {
			t.Errorf("%+v got %d", c, rec.Code)
		}
	}
}
