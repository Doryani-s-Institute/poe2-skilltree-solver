/* PoE2 Passive Solver — Modular PoB2 / pobb.in Bidirectional Codec (v16)
 * Works 100% offline in modern browsers via native DecompressionStream/CompressionStream("deflate"),
 * and seamlessly delegates to Go backend ImportPoB/ExportPoB when running in desktop EXE.
 * Supports official PoB2 1.0 <WeaponSet1/2/3 nodes="..."/> child elements as well as legacy attributes.
 */
(function (global) {
  "use strict";

  const POBBIN_RE = /(?:https?:\/\/)?(?:www\.)?pobb\.in\/([A-Za-z0-9_-]{4,32})/i;

  function isPoBInput(raw) {
    const s = String(raw || "").trim();
    if (!s) return false;
    if (/^POE2[PJ][12]:/i.test(s) || s.includes("#share=")) return false;
    if (POBBIN_RE.test(s)) return true;
    if (s.startsWith("<PathOfBuilding") || s.startsWith("<?xml")) return true;
    return s.length >= 24 && /^[A-Za-z0-9+/_=\-\s]+$/.test(s);
  }

  function b64UrlToBytes(b64) {
    let s = b64.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4 !== 0) s += "=";
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64Url(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_");
  }

  async function zlibInflate(bytes) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("当前浏览器不支持原生 zlib 解压，请使用桌面版 EXE 导入 PoB2 代码。");
    }
    const ds = new DecompressionStream("deflate");
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const resp = new Response(ds.readable);
    return await resp.text();
  }

  async function zlibDeflate(text) {
    if (typeof CompressionStream === "undefined") {
      throw new Error("当前浏览器不支持原生 zlib 压缩，请使用桌面版 EXE 导出 PoB2 代码。");
    }
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    writer.write(new TextEncoder().encode(text));
    writer.close();
    const resp = new Response(cs.readable);
    return new Uint8Array(await resp.arrayBuffer());
  }

  function parseCSVNodes(str) {
    if (!str) return [];
    const seen = new Set();
    const out = [];
    for (const part of String(str).split(",")) {
      const id = part.trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function parsePoBXML(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) {
      throw new Error("PoB XML 格式解析失败。");
    }
    const rootEl = doc.documentElement;
    const buildEl =
      doc.querySelector("PathOfBuilding2 > Build, PathOfBuilding > Build") ||
      (rootEl ? Array.from(rootEl.children).find((el) => el.tagName === "Build") : null);
    const treeEl =
      doc.querySelector("PathOfBuilding2 > Tree, PathOfBuilding > Tree") ||
      (rootEl ? Array.from(rootEl.children).find((el) => el.tagName === "Tree") : null);
    const specs = treeEl ? Array.from(treeEl.children).filter((el) => el.tagName === "Spec") : [];
    if (specs.length === 0) {
      throw new Error("PoB 代码中未找到 <Tree><Spec> 天赋树配置。");
    }
    let activeIdx = parseInt((treeEl && treeEl.getAttribute("activeSpec")) || "1", 10) - 1;
    if (isNaN(activeIdx) || activeIdx < 0 || activeIdx >= specs.length) activeIdx = 0;
    const spec = specs[activeIdx];
    const classId = parseInt(spec.getAttribute("classId") || "0", 10) || 0;
    const ascendClassId = parseInt(spec.getAttribute("ascendClassId") || "0", 10) || 0;
    const className = (buildEl && buildEl.getAttribute("className")) || "";
    const ascendName = (buildEl && buildEl.getAttribute("ascendClassName")) || "";
    const title = (spec.getAttribute("title") || "").trim();
    const buildName =
      title ||
      (ascendName && ascendName !== "None"
        ? `PoB · ${ascendName}`
        : className
        ? `PoB · ${className}`
        : "PoB 导入方案");

    const weaponSets = {};
    const wsMembership = new Set();
    for (const k of ["1", "2", "3"]) {
      const childEl = spec.querySelector(`WeaponSet${k}`);
      const childCsv = childEl ? childEl.getAttribute("nodes") || "" : "";
      const attrCsv = spec.getAttribute(`weaponSet${k}`) || "";
      const merged = parseCSVNodes([childCsv, attrCsv].filter(Boolean).join(","));
      if (merged.length > 0) {
        weaponSets[k] = merged;
        for (const id of merged) wsMembership.add(id);
      }
    }

    // Official PoB2 includes all WeaponSet1/2/3 node IDs inside <Spec nodes="..."> too.
    // Subtract them so `nodes` holds shared main + ascendancy passives cleanly.
    const rawNodes = parseCSVNodes(spec.getAttribute("nodes"));
    const sharedNodes = rawNodes.filter((id) => !wsMembership.has(id));

    return {
      buildName,
      fullCharacter:!!rootEl.querySelector("Skills") && rootEl.tagName==="PathOfBuilding2",
      choices:global.SquireTree?.readChoices(spec)||{},
      classId,
      ascendClassId,
      className,
      ascendName,
      nodes: sharedNodes,
      weaponSets: Object.keys(weaponSets).length > 0 ? weaponSets : undefined,
      treeVersion: spec.getAttribute("treeVersion") || "",
    };
  }

  async function decodePoBInBrowser(input) {
    let s = String(input || "").trim();
    if (!s) throw new Error("请输入 PoB2 导入码或 pobb.in 链接。");
    const m = s.match(POBBIN_RE);
    if (m) {
      const resp = await fetch(`https://pobb.in/${m[1]}/raw`);
      if (!resp.ok) throw new Error(`拉取 pobb.in/${m[1]} 失败 (HTTP ${resp.status})，请直接粘贴原始 PoB2 导入码。`);
      s = (await resp.text()).trim();
    }
    const xmlText = s.startsWith("<") ? s : await zlibInflate(b64UrlToBytes(s));
    return parsePoBXML(xmlText);
  }

  function escXML(v) {
    return String(v || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function encodePoBInBrowser(req) {
    const nodeSet = new Set((req.nodes || []).map((x) => String(x).trim()).filter(Boolean));
    const wsChildren = [];
    for (const k of ["1", "2", "3"]) {
      const list = ((req.weaponSets && req.weaponSets[k]) || []).map((x) => String(x).trim()).filter(Boolean);
      if (list.length > 0) {
        const uniq = Array.from(new Set(list)).sort();
        for (const id of uniq) nodeSet.add(id);
        wsChildren.push(`<WeaponSet${k} nodes="${uniq.join(",")}"/>`);
      }
    }
    const nodes = Array.from(nodeSet).sort();
    const specHeader = `<Spec title="${escXML(req.buildName || "PoE2 Passive Solver")}" treeVersion="1_0" classId="${req.classId || 0}" ascendClassId="${req.ascendClassId || 0}" nodes="${nodes.join(",")}"`;
    const specXml = wsChildren.length > 0 ? `${specHeader}>${wsChildren.join("")}</Spec>` : `${specHeader}/>`;
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<PathOfBuilding2>` +
      `<Build level="100" targetVersion="0_1" className="${escXML(req.className || "Ranger")}" ascendClassName="${escXML(req.ascendName || "None")}"/>` +
      `<Tree activeSpec="1">${specXml}</Tree>` +
      `</PathOfBuilding2>`;
    const comp = await zlibDeflate(xml);
    return bytesToB64Url(comp);
  }

  global.Poe2PoBCodec = {
    isPoBInput,
    decodePoBInBrowser,
    encodePoBInBrowser,
  };
})(window);
