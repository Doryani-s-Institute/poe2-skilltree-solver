package solver

import "fmt"

// Reject inconsistent constraints before any mode can normalize them away.
func (g *Graph) validateRequest(r SolveRequest) error {
	start, ok := g.ClassStart[r.ClassID]
	if !ok || start == "" {
		return ErrInvalidClass
	}
	if r.Mode != "" && r.Mode != "min_points" && r.Mode != "max_jewels" {
		return fmt.Errorf("invalid mode %q", r.Mode)
	}
	if r.PointCap < 0 || r.WeaponSetBudget < 0 || r.MaxExtraPerJewel < 0 || r.Variation < 0 {
		return fmt.Errorf("budgets and variation cannot be negative")
	}
	if r.MaxWeaponSets != 0 && r.MaxWeaponSets != 2 && r.MaxWeaponSets != 3 {
		return fmt.Errorf("invalid maxWeaponSets %d", r.MaxWeaponSets)
	}
	for _, id := range r.RequiredSockets {
		if !g.IsNodeAllowed(id, start, r.AllowOracle) || g.Nodes[id].Kind != "jewel" {
			return fmt.Errorf("invalid required socket %q", id)
		}
	}
	for _, id := range r.ExtraStartNodes {
		if !g.StartNodes[id] {
			return fmt.Errorf("invalid extra start %q", id)
		}
	}
	for _, groups := range []map[string][]string{r.WeaponSetPreferred, r.WeaponSets} {
		for k, list := range groups {
			if (k != "1" && k != "2" && k != "3") || (r.MaxWeaponSets == 2 && k == "3" && len(list) > 0) {
				return fmt.Errorf("invalid or unavailable weapon set %q", k)
			}
			for _, id := range list {
				if !g.IsNodeAllowed(id, start, r.AllowOracle) || g.StartNodes[id] {
					return fmt.Errorf("invalid weapon set %s node %q", k, id)
				}
			}
		}
	}
	return nil
}
