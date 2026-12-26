package main

import (
	"encoding/json"
	"io"
	"os"
	"slices"
	"testing"
)

func TestShareContext(t *testing.T) {
	lc, err := loadContext("../../..", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"--class", "2", "--preferred", "4739"}, {"--class", "10", "--required-sockets", "S01", "--preferred", "40318", "--remote-eligible", "40318"}} {
		if args[1] == "2" {
			p := t.TempDir() + "/req.json"
			if err := os.WriteFile(p, []byte(`{"classId":2,"extraStartNodes":["54447"],"preferred":["4739"]}`), 0600); err != nil {
				t.Fatal(err)
			}
			args = []string{"--req", p}
		}
		f, err := os.CreateTemp(t.TempDir(), "output")
		if err != nil {
			t.Fatal(err)
		}
		func() {
			old := os.Stdout
			defer func() { os.Stdout = old }()
			os.Stdout = f
			if cmdSolve(lc, args) != 0 {
				t.Fatal("solve failed")
			}
		}()
		if _, err = f.Seek(0, io.SeekStart); err != nil {
			t.Fatal(err)
		}
		var ans struct{ Poe2J2, Poe2P2 string }
		err = json.NewDecoder(f).Decode(&ans)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		for _, code := range []string{ans.Poe2J2, ans.Poe2P2} {
			pl, _, e := decodeAnyPlanCode(code)
			if e != nil {
				t.Fatal(e)
			}
			if pl.ClassID == 2 {
				if !slices.Equal(pl.ExtraStartNodes, []string{"54447"}) || !slices.Equal(pl.Allocated, []string{"4739"}) {
					t.Fatal(pl)
				}
			} else if !slices.Equal(pl.RequiredSockets, []string{"32763"}) || !slices.Equal(pl.RemoteOrigins, []string{"40318"}) {
				t.Fatal(pl)
			}
		}
	}
}
