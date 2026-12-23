package solver

import (
	"regexp"
	"sort"
	"strings"
)

const maxAffinityBonusPerNode int64 = 2500

type NodeStats struct {
	EN []string `json:"en,omitempty"`
}

type statFeatures struct {
	templates []string
	phrases   []string
	tokens    []string
}

var (
	reNumTemplate = regexp.MustCompile(`[+-]?\d+(?:\.\d+)?%?`)
	reMultiSpace  = regexp.MustCompile(`\s+`)
	reWordSplit   = regexp.MustCompile(`[^a-z]+`)
)

var affinityStemMap = map[string]string{
	"ignites":      "ignite",
	"ignited":      "ignite",
	"igniting":     "ignite",
	"burns":        "burn",
	"burning":      "burn",
	"bleeds":       "bleed",
	"bleeding":     "bleed",
	"poisons":      "poison",
	"poisoned":     "poison",
	"poisoning":    "poison",
	"shocks":       "shock",
	"shocked":      "shock",
	"shocking":     "shock",
	"chills":       "chill",
	"chilled":      "chill",
	"chilling":     "chill",
	"freezes":      "freeze",
	"frozen":       "freeze",
	"freezing":     "freeze",
	"electrocutes": "electrocute",
	"electrocuted": "electrocute",
	"ailments":     "ailment",
	"grenades":     "grenade",
	"detonators":   "detonator",
	"attacks":      "attack",
	"spells":       "spell",
	"projectiles":  "projectile",
	"bolts":        "bolt",
	"crossbows":    "crossbow",
	"bows":         "bow",
	"minions":      "minion",
	"totems":       "totem",
	"warcries":     "warcry",
	"curses":       "curse",
	"flasks":       "flask",
	"charms":       "charm",
	"hits":         "hit",
	"hitting":      "hit",
	"crits":        "crit",
	"charges":      "charge",
	"allies":       "ally",
	"companions":   "companion",
	"traps":        "trap",
	"mines":        "mine",
	"marks":        "mark",
	"banners":      "banner",
	"hazards":      "hazard",
	"enemies":      "enemy",
	"skills":       "skill",
}

// Generic function/glue words ignored for both bigrams and single tokens.
var affinityGlueWords = map[string]bool{
	"you": true, "your": true, "with": true, "from": true, "for": true, "of": true, "to": true,
	"on": true, "in": true, "the": true, "a": true, "an": true, "and": true, "or": true, "by": true,
	"as": true, "if": true, "have": true, "has": true, "had": true, "are": true, "is": true,
	"be": true, "been": true, "being": true, "that": true, "this": true, "they": true, "them": true,
	"their": true, "it": true, "its": true, "at": true, "per": true, "up": true, "any": true,
	"all": true, "while": true, "when": true, "during": true, "recently": true, "past": true,
	"second": true, "seconds": true, "can": true, "cannot": true, "not": true, "no": true,
	"than": true, "into": true, "against": true, "within": true, "based": true, "equal": true,
	"equivalent": true, "also": true, "only": true, "each": true, "every": true, "different": true,
	"already": true, "inflict": true, "inflicted": true, "deal": true, "deals": true, "dealing": true,
	"gain": true, "gains": true, "gained": true, "increased": true, "reduced": true, "more": true,
	"less": true, "additional": true, "extra": true, "maximum": true, "minimum": true,
	"enemy": true, "skill": true, "hit": true, "damage": true, "chance": true, "effect": true,
	"effects": true, "rate": true, "value": true,
}

// Overly broad nouns that should only match via compound bigrams (e.g. "flammability_magnitude" vs "ailment_magnitude"),
// never as bare single tokens that could cross-boost unrelated mechanics.
var affinityBigramOnlyWords = map[string]bool{
	"magnitude": true,
	"duration":  true,
	"speed":     true,
	"recovery":  true,
	"time":      true,
	"threshold": true,
	"cost":      true,
	"limit":     true,
}

func extractNodeStatFeatures(n *NodeInfo) statFeatures {
	if n == nil || n.Stats == nil || len(n.Stats.EN) == 0 {
		return statFeatures{}
	}
	tplSet := make(map[string]bool)
	phrSet := make(map[string]bool)
	tokSet := make(map[string]bool)

	for _, raw := range n.Stats.EN {
		s := strings.ToLower(strings.TrimSpace(raw))
		if s == "" {
			continue
		}
		tpl := strings.TrimSpace(reMultiSpace.ReplaceAllString(reNumTemplate.ReplaceAllString(s, "#"), " "))
		if tpl != "" {
			tplSet[tpl] = true
		}

		parts := reWordSplit.Split(s, -1)
		filtered := make([]string, 0, len(parts))
		lineWords := make(map[string]bool, len(parts))
		for _, w := range parts {
			if len(w) <= 1 {
				continue
			}
			if st, ok := affinityStemMap[w]; ok {
				w = st
			}
			lineWords[w] = true
			if affinityGlueWords[w] {
				continue
			}
			filtered = append(filtered, w)
			if !affinityBigramOnlyWords[w] {
				tokSet[w] = true
			}
		}
		for i := 0; i+1 < len(filtered); i++ {
			phrSet[filtered[i]+"_"+filtered[i+1]] = true
		}

		// High-signal compound mechanic tags that span non-adjacent words in PoE2 English text
		if lineWords["ignite"] && lineWords["faster"] {
			phrSet["__faster_ignite"] = true
		}
		if lineWords["bleed"] && lineWords["faster"] {
			phrSet["__faster_bleed"] = true
		}
		if lineWords["poison"] && lineWords["faster"] {
			phrSet["__faster_poison"] = true
		}
		if lineWords["ailment"] && lineWords["faster"] {
			phrSet["__faster_ailment"] = true
		}
		if lineWords["flammability"] {
			phrSet["__flammability"] = true
		}
		if lineWords["damaging"] && lineWords["ailment"] && lineWords["magnitude"] {
			phrSet["__damaging_ailment_mag"] = true
		}
		if lineWords["ignite"] && lineWords["magnitude"] && !lineWords["flammability"] {
			phrSet["__ignite_mag"] = true
		}
		if lineWords["grenade"] && lineWords["cooldown"] {
			phrSet["__grenade_cd"] = true
		}
		if lineWords["grenade"] && lineWords["area"] {
			phrSet["__grenade_aoe"] = true
		}
		if lineWords["critical"] && (lineWords["bonus"] || lineWords["multiplier"]) {
			phrSet["__crit_bonus"] = true
		}
		if lineWords["critical"] && lineWords["chance"] {
			phrSet["__crit_chance"] = true
		}
	}

	out := statFeatures{
		templates: make([]string, 0, len(tplSet)),
		phrases:   make([]string, 0, len(phrSet)),
		tokens:    make([]string, 0, len(tokSet)),
	}
	for k := range tplSet {
		out.templates = append(out.templates, k)
	}
	for k := range phrSet {
		out.phrases = append(out.phrases, k)
	}
	for k := range tokSet {
		out.tokens = append(out.tokens, k)
	}
	return out
}

// ensureFeatureCache extracts and caches normalized stat features ONCE per node across the Graph lifetime,
// avoiding repeated regex parsing across all 4,476 nodes during multi-set & multi-seed solving.
func (g *Graph) ensureFeatureCache() {
	g.featOnce.Do(func() {
		n := len(g.NodeArr)
		g.cachedFeats = make([]statFeatures, n)
		for i, nd := range g.NodeArr {
			if nd != nil && !nd.RefOnly && nd.Stats != nil && len(nd.Stats.EN) > 0 {
				g.cachedFeats[i] = extractNodeStatFeatures(nd)
			}
		}
	})
}

// buildAffinityNodeCosts computes a strictly sub-PointUnit custom node cost map (< 2,500 bonus per node,
// well below PointUnit = 1,000,000 so it NEVER adds even 1 extra passive point) that prefers equal-point
// small passives whose stats align with the target notables in the same group (Main or Weapon Set k).
func (g *Graph) buildAffinityNodeCosts(targets map[string]bool) map[string]int64 {
	if len(targets) == 0 {
		return nil
	}
	g.ensureFeatureCache()
	tplCnt := make(map[string]int)
	phrCnt := make(map[string]int)
	tokCnt := make(map[string]int)
	hasAny := false

	for tid := range targets {
		idx, ok := g.NodeIdx[tid]
		if !ok {
			continue
		}
		f := g.cachedFeats[idx]
		for _, t := range f.templates {
			tplCnt[t]++
			hasAny = true
		}
		for _, p := range f.phrases {
			phrCnt[p]++
			hasAny = true
		}
		for _, tok := range f.tokens {
			tokCnt[tok]++
			hasAny = true
		}
	}
	if !hasAny {
		return nil
	}

	costs := make(map[string]int64, 512)
	for idx, n := range g.NodeArr {
		if n == nil || n.RefOnly || n.Kind != "small" || n.Attr {
			continue
		}
		nid := g.NodeList[idx]
		if targets[nid] {
			continue
		}
		f := g.cachedFeats[idx]
		if len(f.templates) == 0 && len(f.phrases) == 0 && len(f.tokens) == 0 {
			continue
		}
		var score int64
		for _, t := range f.templates {
			if c := tplCnt[t]; c > 0 {
				score += int64(c) * 600
			}
		}
		for _, p := range f.phrases {
			if c := phrCnt[p]; c > 0 {
				score += int64(c) * 180
			}
		}
		for _, tok := range f.tokens {
			if c := tokCnt[tok]; c > 0 {
				score += int64(c) * 70
			}
		}
		if score > maxAffinityBonusPerNode {
			score = maxAffinityBonusPerNode
		}
		if score > 0 {
			costs[nid] = PointUnit - score
		}
	}
	if len(costs) == 0 {
		return nil
	}
	return costs
}

// pruneDeadEndAttrLeaves iteratively removes degree-<=1 dead-end +5 Attribute travel leaves
// (such as leftover 2-node attribute tails from an earlier route) that are not protected targets,
// not touching any protected branch, and not conditional prerequisite gates for another kept node.
func (g *Graph) pruneDeadEndAttrLeaves(alloc map[string]bool, protected map[string]bool, roots map[string]bool) {
	if len(alloc) == 0 {
		return
	}
	condGates := make(map[string]bool)
	for id := range alloc {
		if n := g.Nodes[id]; n != nil && n.Unlock != nil && n.Unlock.Asc == "" {
			for _, gate := range n.Unlock.Nodes {
				condGates[gate] = true
			}
		}
	}
	for id := range protected {
		if n := g.Nodes[id]; n != nil && n.Unlock != nil && n.Unlock.Asc == "" {
			for _, gate := range n.Unlock.Nodes {
				condGates[gate] = true
			}
		}
	}
	for {
		removed := false
		ids := make([]string, 0, len(alloc))
		for id := range alloc {
			ids = append(ids, id)
		}
		sort.Strings(ids)
		for _, u := range ids {
			if roots[u] || protected[u] || condGates[u] {
				continue
			}
			n := g.Nodes[u]
			if n == nil || n.Kind != "small" || !n.Attr {
				continue
			}
			deg := 0
			for _, v := range g.Adj[u] {
				if roots[v] || alloc[v] || protected[v] {
					deg++
				}
			}
			if deg <= 1 {
				delete(alloc, u)
				removed = true
			}
		}
		if !removed {
			break
		}
	}
}
