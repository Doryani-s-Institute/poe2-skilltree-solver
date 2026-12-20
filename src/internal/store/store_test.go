package store

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestStoreSaveDeleteAndPathTraversalGuard(t *testing.T) {
	tmp := t.TempDir()
	st := &Store{
		rootDir:  tmp,
		plansDir: filepath.Join(tmp, "plans"),
		trashDir: filepath.Join(tmp, "trash"),
		prefPath: filepath.Join(tmp, "preferences.json"),
	}
	for _, d := range []string{st.plansDir, st.trashDir} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}

	// Attempt path traversal ID in SavePlan: must be replaced with safe random ID inside plansDir
	saved, err := st.SavePlan(Plan{
		ID:        "../escape",
		Name:      "Safe Plan",
		ClassID:   2,
		Allocated: []string{"56651", "38143"},
	})
	if err != nil {
		t.Fatalf("SavePlan: %v", err)
	}
	if saved.ID == "../escape" || saved.ID == "" {
		t.Fatalf("expected sanitized ID, got %q", saved.ID)
	}
	if _, err := os.Stat(filepath.Join(st.plansDir, saved.ID+".json")); err != nil {
		t.Fatalf("expected plan file in plansDir: %v", err)
	}
	if err := st.DeletePlan(saved.ID); err != nil {
		t.Fatalf("DeletePlan: %v", err)
	}
	if err := st.DeletePlan("../escape"); err == nil {
		t.Fatalf("expected DeletePlan to reject path traversal id")
	}
}

func TestPlanCodeRoundTripWithExtraStartsAndWeaponSets(t *testing.T) {
	in := Plan{
		Name:            "萬兵之主三組",
		ClassID:         3,
		AscID:           "Duelist1",
		Allocated:       []string{"59915", "64678"},
		AscAllocated:    []string{"50042"},
		Preferred:       []string{"50884"},
		ExtraStartNodes: []string{"54447"},
		RequiredSockets: []string{"31683"},
		WeaponSets: map[string][]string{
			"1": {"1001", "1002"},
			"2": {"2001"},
			"3": {"3001", "3002", "3003"},
		},
		WeaponSetPreferred: map[string][]string{
			"1": {"1002"},
			"2": {"2001"},
			"3": {"3003"},
		},
	}
	code, err := EncodePlanCode(in)
	if err != nil {
		t.Fatalf("EncodePlanCode: %v", err)
	}
	out, err := DecodePlanCode(code)
	if err != nil {
		t.Fatalf("DecodePlanCode: %v", err)
	}
	if !reflect.DeepEqual(out.ExtraStartNodes, in.ExtraStartNodes) {
		t.Fatalf("ExtraStartNodes mismatch: got %v want %v", out.ExtraStartNodes, in.ExtraStartNodes)
	}
	if !reflect.DeepEqual(out.RequiredSockets, in.RequiredSockets) {
		t.Fatalf("RequiredSockets mismatch: got %v want %v", out.RequiredSockets, in.RequiredSockets)
	}
	if !reflect.DeepEqual(out.WeaponSets, in.WeaponSets) {
		t.Fatalf("WeaponSets mismatch: got %v want %v", out.WeaponSets, in.WeaponSets)
	}
	if !reflect.DeepEqual(out.WeaponSetPreferred, in.WeaponSetPreferred) {
		t.Fatalf("WeaponSetPreferred mismatch: got %v want %v", out.WeaponSetPreferred, in.WeaponSetPreferred)
	}
}

func TestPoBCodeRoundTrip(t *testing.T) {
	req := PoBExportRequest{
		BuildName:     "Ranger Test",
		ClassID:       2,
		AscendClassID: 1,
		ClassName:     "Ranger",
		AscendName:    "Deadeye",
		Nodes:         []string{"56651", "38143", "43746", "16460"},
		WeaponSets: map[string][]string{
			"1": {"28992"},
			"2": {"6772"},
			"3": {"24825"},
		},
	}
	code, err := EncodePoBCode(req)
	if err != nil {
		t.Fatalf("EncodePoBCode: %v", err)
	}
	got, err := DecodePoBInput(context.Background(), code)
	if err != nil {
		t.Fatalf("DecodePoBInput: %v", err)
	}
	if got.ClassID != 2 || got.AscendClassID != 1 || len(got.Nodes) != 4 {
		t.Fatalf("unexpected PoB decode: %+v", got)
	}
	if len(got.WeaponSets["3"]) != 1 || got.WeaponSets["3"][0] != "24825" {
		t.Fatalf("expected weaponSet3=[24825], got %+v", got.WeaponSets)
	}
}

func TestOfficialPoB2ChildWeaponSetElementsDecode(t *testing.T) {
	xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build level="94" targetVersion="0_1" className="Duelist" ascendClassName="Master at Arms"/>
  <Tree activeSpec="1">
    <Spec treeVersion="1_0" classId="3" ascendClassId="1" nodes="59915,32349,50042,19337,13708,42813">
      <WeaponSet1 nodes="19337"/>
      <WeaponSet2 nodes="13708"/>
      <WeaponSet3 nodes="42813"/>
    </Spec>
  </Tree>
</PathOfBuilding2>`
	got, err := DecodePoBInput(context.Background(), xmlInput)
	if err != nil {
		t.Fatalf("DecodePoBInput XML: %v", err)
	}
	if got.ClassID != 3 || got.AscendClassID != 1 || got.TreeVersion != "1_0" {
		t.Fatalf("unexpected header: %+v", got)
	}
	wantShared := []string{"59915", "32349", "50042"}
	if !reflect.DeepEqual(got.Nodes, wantShared) {
		t.Fatalf("expected shared Nodes=%v, got %v", wantShared, got.Nodes)
	}
	if !reflect.DeepEqual(got.WeaponSets["1"], []string{"19337"}) ||
		!reflect.DeepEqual(got.WeaponSets["2"], []string{"13708"}) ||
		!reflect.DeepEqual(got.WeaponSets["3"], []string{"42813"}) {
		t.Fatalf("unexpected WeaponSets: %+v", got.WeaponSets)
	}
}
