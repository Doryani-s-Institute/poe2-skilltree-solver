package store

import (
	"bytes"
	"compress/zlib"
	"context"
	"encoding/base64"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type PoBImportResult struct {
	BuildName     string              `json:"buildName"`
	ClassID       int                 `json:"classId"`
	AscendClassID int                 `json:"ascendClassId"`
	ClassName     string              `json:"className"`
	AscendName    string              `json:"ascendName"`
	Nodes         []string            `json:"nodes"`
	WeaponSets    map[string][]string `json:"weaponSets,omitempty"`
	TreeVersion   string              `json:"treeVersion,omitempty"`
}

type PoBExportRequest struct {
	BuildName     string              `json:"buildName"`
	ClassID       int                 `json:"classId"`
	AscendClassID int                 `json:"ascendClassId"`
	ClassName     string              `json:"className"`
	AscendName    string              `json:"ascendName"`
	Nodes         []string            `json:"nodes"`
	WeaponSets    map[string][]string `json:"weaponSets,omitempty"`
}

var pobbinURLRe = regexp.MustCompile(`(?i)(?:https?://)?(?:www\.)?pobb\.in/([A-Za-z0-9_-]{4,32})`)

type pobWeaponSetElem struct {
	Nodes string `xml:"nodes,attr"`
}

type pobXMLRoot struct {
	Build struct {
		ClassName       string `xml:"className,attr"`
		AscendClassName string `xml:"ascendClassName,attr"`
	} `xml:"Build"`
	Tree struct {
		ActiveSpec int `xml:"activeSpec,attr"`
		Specs      []struct {
			Title         string           `xml:"title,attr"`
			TreeVersion   string           `xml:"treeVersion,attr"`
			ClassID       string           `xml:"classId,attr"`
			AscendClassID string           `xml:"ascendClassId,attr"`
			Nodes         string           `xml:"nodes,attr"`
			WeaponSet1    string           `xml:"weaponSet1,attr"`
			WeaponSet2    string           `xml:"weaponSet2,attr"`
			WeaponSet3    string           `xml:"weaponSet3,attr"`
			WS1Elem       pobWeaponSetElem `xml:"WeaponSet1"`
			WS2Elem       pobWeaponSetElem `xml:"WeaponSet2"`
			WS3Elem       pobWeaponSetElem `xml:"WeaponSet3"`
		} `xml:"Spec"`
	} `xml:"Tree"`
}

func fetchPoBBinRaw(ctx context.Context, id string) (string, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	url := "https://pobb.in/" + id + "/raw"
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "poe2-passive-solver/19")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("failed to fetch pobb.in/%s: %w", id, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("pobb.in/%s returned HTTP %d", id, resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(body)), nil
}

func inflatePoBBase64(rawCode string) ([]byte, error) {
	cleaned := strings.Map(func(r rune) rune {
		if r == ' ' || r == '\n' || r == '\r' || r == '\t' {
			return -1
		}
		return r
	}, rawCode)
	// Standard PoB codes use URL-safe base64 (- and _), sometimes with or without padding.
	cleaned = strings.ReplaceAll(cleaned, "+", "-")
	cleaned = strings.ReplaceAll(cleaned, "/", "_")
	cleaned = strings.TrimRight(cleaned, "=")
	comp, err := base64.RawURLEncoding.DecodeString(cleaned)
	if err != nil {
		return nil, fmt.Errorf("invalid PoB base64: %w", err)
	}
	zr, err := zlib.NewReader(bytes.NewReader(comp))
	if err != nil {
		return nil, fmt.Errorf("invalid PoB zlib stream: %w", err)
	}
	defer zr.Close()
	return io.ReadAll(io.LimitReader(zr, 8*1024*1024))
}

func parseNodeListCSV(s string) []string {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	parts := strings.Split(s, ",")
	seen := make(map[string]bool, len(parts))
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		id := strings.TrimSpace(p)
		if id != "" && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

func DecodePoBInput(ctx context.Context, input string) (*PoBImportResult, error) {
	s := strings.TrimSpace(input)
	if s == "" {
		return nil, errors.New("empty PoB input")
	}
	if m := pobbinURLRe.FindStringSubmatch(s); len(m) == 2 {
		raw, err := fetchPoBBinRaw(ctx, m[1])
		if err != nil {
			return nil, err
		}
		s = raw
	}
	var xmlBytes []byte
	if strings.HasPrefix(s, "<") {
		xmlBytes = []byte(s)
	} else {
		dec, err := inflatePoBBase64(s)
		if err != nil {
			return nil, err
		}
		xmlBytes = dec
	}

	var doc pobXMLRoot
	if err := xml.Unmarshal(xmlBytes, &doc); err != nil {
		return nil, fmt.Errorf("invalid PoB XML: %w", err)
	}
	if len(doc.Tree.Specs) == 0 {
		return nil, errors.New("PoB XML contains no <Tree><Spec>")
	}
	specIdx := doc.Tree.ActiveSpec - 1
	if specIdx < 0 || specIdx >= len(doc.Tree.Specs) {
		specIdx = 0
	}
	spec := doc.Tree.Specs[specIdx]
	cid, _ := strconv.Atoi(strings.TrimSpace(spec.ClassID))
	aid, _ := strconv.Atoi(strings.TrimSpace(spec.AscendClassID))
	name := strings.TrimSpace(spec.Title)
	if name == "" {
		if doc.Build.AscendClassName != "" && doc.Build.AscendClassName != "None" {
			name = "PoB · " + doc.Build.AscendClassName
		} else if doc.Build.ClassName != "" {
			name = "PoB · " + doc.Build.ClassName
		} else {
			name = "PoB 导入方案"
		}
	}

	mergeCSV := func(a, b string) []string {
		if strings.TrimSpace(a) == "" {
			return parseNodeListCSV(b)
		}
		if strings.TrimSpace(b) == "" {
			return parseNodeListCSV(a)
		}
		return parseNodeListCSV(a + "," + b)
	}
	ws := map[string][]string{}
	wsMembership := make(map[string]bool, 96)
	for _, entry := range []struct {
		key     string
		elemCSV string
		attrCSV string
	}{
		{"1", spec.WS1Elem.Nodes, spec.WeaponSet1},
		{"2", spec.WS2Elem.Nodes, spec.WeaponSet2},
		{"3", spec.WS3Elem.Nodes, spec.WeaponSet3},
	} {
		rawWS := mergeCSV(entry.elemCSV, entry.attrCSV)
		if len(rawWS) == 0 {
			continue
		}
		dedup := make([]string, 0, len(rawWS))
		for _, id := range rawWS {
			if !wsMembership[id] {
				wsMembership[id] = true
				dedup = append(dedup, id)
			}
		}
		if len(dedup) > 0 {
			ws[entry.key] = dedup
		}
	}
	if len(ws) == 0 {
		ws = nil
	}

	// Official PoB2 includes all WeaponSet1/2/3 node IDs inside <Spec nodes="..."> as well.
	// Subtract WeaponSet1/2/3 IDs from Nodes so Nodes holds shared main + ascendancy passives
	// and WeaponSets["1"/"2"/"3"] holds each set's exclusive passives cleanly.
	rawNodes := parseNodeListCSV(spec.Nodes)
	sharedNodes := make([]string, 0, len(rawNodes))
	for _, id := range rawNodes {
		if !wsMembership[id] {
			sharedNodes = append(sharedNodes, id)
		}
	}

	return &PoBImportResult{
		BuildName:     name,
		ClassID:       cid,
		AscendClassID: aid,
		ClassName:     strings.TrimSpace(doc.Build.ClassName),
		AscendName:    strings.TrimSpace(doc.Build.AscendClassName),
		Nodes:         sharedNodes,
		WeaponSets:    ws,
		TreeVersion:   strings.TrimSpace(spec.TreeVersion),
	}, nil
}

func EncodePoBCode(req PoBExportRequest) (string, error) {
	// Official PoB2 1.0 (<Spec treeVersion="1_0" nodes="...">) expects Spec.nodes to include
	// all shared + ascendancy + weapon-set node IDs, and stores per-set assignments in
	// child elements <WeaponSet1 nodes="..."/>, <WeaponSet2 nodes="..."/>, <WeaponSet3 nodes="..."/>.
	nodeSeen := make(map[string]bool, len(req.Nodes)+64)
	var nodes []string
	for _, rawID := range req.Nodes {
		id := strings.TrimSpace(rawID)
		if id != "" && !nodeSeen[id] {
			nodeSeen[id] = true
			nodes = append(nodes, id)
		}
	}
	var wsChildren strings.Builder
	for _, k := range []string{"1", "2", "3"} {
		if len(req.WeaponSets[k]) > 0 {
			seenSet := make(map[string]bool, len(req.WeaponSets[k]))
			var cp []string
			for _, rawID := range req.WeaponSets[k] {
				id := strings.TrimSpace(rawID)
				if id == "" || seenSet[id] {
					continue
				}
				seenSet[id] = true
				cp = append(cp, id)
				if !nodeSeen[id] {
					nodeSeen[id] = true
					nodes = append(nodes, id)
				}
			}
			if len(cp) > 0 {
				sort.Strings(cp)
				wsChildren.WriteString(fmt.Sprintf(`<WeaponSet%s nodes="%s"/>`, k, strings.Join(cp, ",")))
			}
		}
	}
	sort.Strings(nodes)
	title := strings.TrimSpace(req.BuildName)
	if title == "" {
		title = "PoE2 Passive Solver"
	}
	clsName := strings.TrimSpace(req.ClassName)
	if clsName == "" {
		clsName = "Ranger"
	}
	ascName := strings.TrimSpace(req.AscendName)
	if ascName == "" {
		ascName = "None"
	}

	esc := func(v string) string {
		var b bytes.Buffer
		_ = xml.EscapeText(&b, []byte(v))
		return b.String()
	}

	specXML := fmt.Sprintf(
		`<Spec title="%s" treeVersion="1_0" classId="%d" ascendClassId="%d" nodes="%s"/>`,
		esc(title), req.ClassID, req.AscendClassID, strings.Join(nodes, ","),
	)
	if wsChildren.Len() > 0 {
		specXML = fmt.Sprintf(
			`<Spec title="%s" treeVersion="1_0" classId="%d" ascendClassId="%d" nodes="%s">%s</Spec>`,
			esc(title), req.ClassID, req.AscendClassID, strings.Join(nodes, ","), wsChildren.String(),
		)
	}

	xmlStr := fmt.Sprintf(
		`<?xml version="1.0" encoding="UTF-8"?>`+"\n"+
			`<PathOfBuilding2>`+
			`<Build level="100" targetVersion="0_1" className="%s" ascendClassName="%s"/>`+
			`<Tree activeSpec="1">%s</Tree>`+
			`</PathOfBuilding2>`,
		esc(clsName), esc(ascName), specXML,
	)

	var buf bytes.Buffer
	zw := zlib.NewWriter(&buf)
	if _, err := zw.Write([]byte(xmlStr)); err != nil {
		return "", err
	}
	if err := zw.Close(); err != nil {
		return "", err
	}
	return base64.URLEncoding.EncodeToString(buf.Bytes()), nil
}
