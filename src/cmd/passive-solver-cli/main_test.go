package main

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestHeadlessCLISelfTestAndContract(t *testing.T) {
	solverDir := filepath.Clean(filepath.Join("..", "..", ".."))
	lc, err := loadContext(solverDir, "")
	if err != nil {
		t.Fatalf("loadContext failed: %v", err)
	}
	sampleJ2, err := runSelfTest(lc)
	if err != nil {
		t.Fatalf("runSelfTest failed: %v", err)
	}
	if !strings.HasPrefix(sampleJ2, "POE2J2:") {
		t.Fatalf("expected POE2J2 sample code, got %q", sampleJ2)
	}
	// Verify S-code resolution dynamically against S01
	s01 := lc.CodeToID["S01"]
	if s01 == "" {
		t.Fatal("S01 missing from CodeToID")
	}
	if got := resolveNodeToken(lc, "s01"); got != s01 {
		t.Fatalf("expected s01 -> %s, got %s", s01, got)
	}
	if got := resolveNodeToken(lc, "#"+s01); got != s01 {
		t.Fatalf("expected #%s -> %s, got %s", s01, s01, got)
	}
}
