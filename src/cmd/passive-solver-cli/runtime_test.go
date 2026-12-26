package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLocalResourcePrecedence(t *testing.T) {
	bin := filepath.Join(t.TempDir(), "test dir", "passive-solver")
	want := filepath.Join(bin, "resources")
	if localSolverDir(bin) != want {
		t.Fatal("missing local assets fell back to another checkout")
	}
	mixed := filepath.Join(t.TempDir(), "test dir", "Passive-Solver")
	if localSolverDir(mixed) != filepath.Join(mixed, "resources") {
		t.Fatal("case-variant deployed directory fell back to another checkout")
	}
	if err := os.MkdirAll(want, 0755); err != nil {
		t.Fatal(err)
	}
	if localSolverDir(bin) != want {
		t.Fatal("did not find local assets")
	}
	t.Setenv("POE2_PASSIVE_SOLVER_DIR", "override")
	if resolveSolverDir("") != "override" || resolveSolverDir("explicit") != "explicit" {
		t.Fatal("override precedence changed")
	}
}
