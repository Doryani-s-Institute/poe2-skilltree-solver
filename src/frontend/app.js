/* PoE2 1.0 Character Passive Tree Optimal Route Solver v2 — Canvas, Jewel Simulation & Steiner UI */
(() => {
  "use strict";

  // ==================== Constants & PoE2 1.0 Calibrated Jewel Radii ====================
  const JEWEL_WORLD_MULT = 1.2; // Official PoB2 Misc.lua PassiveTreeJewelDistanceMultiplier = 1.2
  const GOLD = "#f2c14e";
  const ALLOC_GOLD = "#e9be5f";
  const CYAN = "#58d5e8";
  const LEGION_VIOLET = "#c084fc";
  const PALETTE = ["#8ce06c", "#52d3f2", "#f07aa6", "#b68cff", "#f59d56", "#4ce0b3"];

  // PoE2 1.0 Official Patch: all radius jewels lowered by 30% (1000->700, 1150->805, 1300->910, 1500->1050)
  // Note: Baryanic Leylines (+40%) ONLY applies to non-unique Time-Lost circular jewels (timeLost: true).
  const JEWEL_MODES = {
    legion:           { zh: "军团/永恒珠宝", tw: "軍團/永恆珠寶", en: "Legion / Timeless", inner: 0,    outer: 1050, timeLost: false, remote: false, isLegion: true },
    against_darkness: { zh: "力抗黑暗",     tw: "力抗黑暗",     en: "Against Darkness",  inner: 0,    outer: 700,  timeLost: false, remote: false },
    small:            { zh: "小 (失落)",    tw: "小 (失落)",    en: "Small (TL)",        inner: 0,    outer: 700,  timeLost: true,  remote: false },
    medium:           { zh: "中 (失落)",    tw: "中 (失落)",    en: "Medium (TL)",       inner: 0,    outer: 805,  timeLost: true,  remote: false },
    large:            { zh: "大 (失落)",    tw: "大 (失落)",    en: "Large (TL)",        inner: 0,    outer: 910,  timeLost: true,  remote: false },
    very_large:       { zh: "超大 (失落)",  tw: "超大 (失落)",  en: "V.Large (TL)",      inner: 0,    outer: 1050, timeLost: true,  remote: false },
    ring_vs:          { zh: "极小环",       tw: "極小環",       en: "V.Small Ring",      inner: 455,  outer: 665,  timeLost: false, remote: true },
    ring_s:           { zh: "小环",         tw: "小環",         en: "Small Ring",        inner: 560,  outer: 770,  timeLost: false, remote: true },
    ring_ms:          { zh: "中小环",       tw: "中至小環",     en: "Med-Small Ring",    inner: 665,  outer: 875,  timeLost: false, remote: true },
    ring_m:           { zh: "中环",         tw: "中環",         en: "Medium Ring",       inner: 770,  outer: 980,  timeLost: false, remote: true },
    ring_ml:          { zh: "中大环",       tw: "中至大環",     en: "Med-Large Ring",    inner: 875,  outer: 1085, timeLost: false, remote: true },
    ring_l:           { zh: "大环",         tw: "大環",         en: "Large Ring",        inner: 980,  outer: 1190, timeLost: false, remote: true },
    ring_vl:          { zh: "超大环",       tw: "超大環",       en: "V.Large Ring",      inner: 1155, outer: 1365, timeLost: false, remote: true },
    ring_massive:     { zh: "巨环",         tw: "巨環",         en: "Massive Ring",      inner: 1260, outer: 1470, timeLost: false, remote: true },
    from_nothing:     { zh: "從無到有",     tw: "從無到有",     en: "From Nothing",      inner: 0,    outer: 700,  timeLost: false, remote: true },
    entwined_realities: { zh: "虛實交織 (中805)", tw: "虛實交織 (中805)", en: "Entwined Realities (805)", inner: 0, outer: 805, timeLost: false, remote: true, nonKeystoneOnly: true },
  };
  const TIMELOST_KEYS = ["small", "medium", "large", "very_large"];
  const RING_KEYS = ["ring_vs", "ring_s", "ring_ms", "ring_m", "ring_ml", "ring_l", "ring_vl", "ring_massive"];
  function normalizeJewelMode(mode) {
    if (mode === "ring_ultra") return "ring_massive";
    return mode;
  }

  // ==================== i18n Dictionary ====================
  const UI_STRINGS = {
    zh: {
      snapshotTitle: "1.0 角色天赋树",
      snapItemMain: "PoE2 1.0 角色天赋树 (正式版)",
      snapItemSub: "瓦爾克拉斯征服者 · 4,476 主树节点 · 60 珠宝孔 · 全量隐藏天赋",
      aboutSnapBtn: "关于此快照与数据校验…",
      noAsc: "无升华",
      jumpAsc: "前往升华树",
      backMain: "返回主天赋树",
      oracleToggle: "天啟先知隱藏路線",
      legionBtnFmt: (n) => `军团珠宝 · 种子`,
      atdBtnFmt: (n) => `力抗黑暗圈 (${n})`,
      timelostBtnFmt: (n) => `時迭大點排行 (${n})`,
      cmBtn: "受控蛻變 (8環)",
      cmSortNotables: "按环内大点",
      cmSortSaved: "按净省点数",
      anointBtn: "項鏈塗油收益",
      hiddenBtnFmt: (u) => (u > 0 ? `隱藏天賦 (${u})` : "隱藏天賦"),
      ownedSocketsFmt: (n) => `已获孔位 ${n}`,
      ownedSocketsEmpty: "尚未点亮珠宝孔",
      tlSortTotal: "按大点最多",
      tlSortAlloc: "按已点大点",
      drawerMin: "收起 ▴",
      drawerExpand: "展开 ▾",
      sortAlloc: "按生效",
      sortMax: "按上限",
      sortNotable: "按核心",
      fromNothingBtn: "從無到有范围",
      switchOn: "开",
      switchOff: "关",
      quickSockets: "孔位",
      quickKeystones: "基石",
      planLibrary: "方案库",
      newBtn: "新建",
      importBtn: "导入",
      newPlanDefault: "新方案",
      unsaved: "尚未保存",
      saveBtn: "保存",
      renameBtn: "重命名",
      deleteBtn: "删除",
      moreBtn: "其它",
      dupPlan: "复制方案",
      copyCode: "复制方案码",
      copyLink: "复制分享链接",
      exportPng: "导出高清图片 (PNG)",
      openDataDir: "打开数据目录",
      preferredFmt: (n) => `偏爱 ${n}`,
      prefPopTitle: "偏爱的天赋",
      replanOnlyPref: "仅按偏爱重算",
      clearPref: "清空偏爱",
      autoGen: "自动生成",
      autoGenJewels: "生成寻孔路径",
      retryGenJewels: "换条寻孔路径",
      modeMinPts: "最少点数",
      modeMaxJewels: "◈ 寻孔新路径",
      cancelGen: "取消生成",
      genHint: "Ctrl + 左键标记偏爱；点击基石开关「從無到有」或点击珠宝孔配范围；可选「◈ 寻孔新路径」少点多拿孔。",
      searchPlaceholder: "搜索天赋、词条或孔位 S01",
      categoriesFmt: (n) => (n > 0 ? `类别 (${n})` : "类别"),
      catPopTitle: "天赋属性与流派类别",
      clearCat: "清空类别",
      resultsFmt: (n) => `${n} 个结果`,
      resPopTitle: "搜索结果",
      canvasHint: "拖动平移  滚轮缩放  点击基石开关從無到有  点击珠宝孔配范围",
      inspectorTitle: "天赋详情",
      pointsFmt: (u, m) => `${u} / ${m} 点`,
      ascPointsFmt: (u, m) => `${u} / ${m} 升华`,
      ptsShortFmt: (u) => `${u} 点`,
      resetBtn: "重置",
      strLbl: "力量",
      dexLbl: "敏捷",
      intLbl: "智慧",
      jwlLbl: "插槽",
      tabEffects: "效果",
      tabPicked: "已选",
      tabJewels: "珠宝",
      snapshotStatus: "PoE2 1.0 正式版离线快照",
      inspectorToggle: "详情栏",
      emptyPlans: "还没有已保存的方案。保存当前方案后，就能在这里切换。",
      emptyEffects: "分配天赋后，这里会汇总方案的效果。",
      emptyPicked: "还没有分配天赋。点击树上的节点，或按住 Ctrl + 左键标记偏爱后点击「自动生成」。",
      emptyPref: "在树图上按住 Ctrl 并单击天赋，或在珠宝孔/节点详情中添加偏爱。",
      emptyResults: "没有符合条件的天赋。试试其他搜索词、孔位编号（如 S03）或类别。",
      emptyJewels: "点击树上任意珠宝插槽（S01–S60）配置军团珠宝、失落时间或受控蜕变圆环；或右键任意基石开启「從無到有」隔空加点。",
      kindKeystone: "基石天赋",
      kindNotable: "核心天赋",
      kindJewel: "珠宝插槽",
      kindSmall: "小型天赋",
      kindStart: "职业起点",
      kindAscStart: "升华起点",
      refOnlyNote: "此节点为涂油专属参考天赋，无法直接连线分配。",
      oracleLockedNote: "需选择德魯伊并开启顶部「天啟先知隱藏路線」后方可分配。",
      pathCostFmt: (n) => `连接路径需要 ${n} 点`,
      remoteAllocHint: "点击直接隔空分配（消耗 1 点，无需连线）",
      cutCostFmt: (n) => (n > 1 ? `取消分配（连带移除 ${n} 点）` : "点击取消分配（移除 1 点）"),
      prefActiveHint: "★ 已设为偏爱，Ctrl + 左键取消",
      prefIdleHint: "Ctrl + 左键设为偏爱 · 右键查看详情",
      attrRightClickHint: "右键可切换 +5 力量 / 敏捷 / 智慧",
      socketClickHint: "左键打开珠宝范围配置 · Ctrl + 左键设为偏爱",
      keystoneClickHint: "左键打开「從無到有」范围开关与隔空加点 · Ctrl + 左键设为偏爱",
      markPref: "★ 设为偏爱",
      unmarkPref: "★ 取消偏爱",
      allocBtn: "分配天赋",
      unallocBtn: "取消分配",
      closeBtn: "关闭",
      stagePrep: "正在整理天赋…",
      stageSolve: "正在精确求解…",
      stageApply: "正在应用结果…",
      genToastFmt: (add, tot, exact) => `已自动生成${exact ? "最优" : "可行"}路线：新增 ${add} 点，共 ${tot} 点。可用 Ctrl+Z 撤销。`,
      replanToastFmt: (tot, exact) => `已按偏爱重算${exact ? "最优" : "可行"}路线，共 ${tot} 点。可用 Ctrl+Z 撤销。`,
      allPrefCovered: "当前加点已包含全部偏爱天赋，无需增加。",
      noPrefWarn: "请先按住 Ctrl + 左键标记至少 1 个偏爱天赋，再点击自动生成。",
      savedToast: "方案已保存。",
      deletedToast: "方案已移入本地 trash 文件夹。",
      codeCopiedToast: "方案码已复制，可在「导入」中粘贴还原。",
      linkCopiedToast: "分享链接已复制。",
      pngExportedFmt: (p) => `高清图片已导出：${p}`,
      resetConfirmTitle: "重置已分配的天赋？",
      resetConfirmDesc: "当前方案会清空所有已分配天赋点（保留偏爱标记与珠宝范围模拟）。你可以用 Ctrl+Z 撤销。",
      deleteConfirmTitle: (n) => `删除「${n}」？`,
      deleteConfirmDesc: "方案会移到数据目录的 trash 文件夹，可以从那里移回。",
      catGroups: {
        defense: "生存与防御",
        damage: "伤害类型",
        combat: "战斗流派",
        special: "机制与特殊节点",
      },
      pickedGroups: {
        anoint: "项链涂油 (不占天赋点)",
        keystone: "基石天赋",
        notable: "核心天赋",
        jewel: "珠宝插槽",
        remote: "隔空分配天赋",
        asc: "升华天赋",
        small: "属性与小型天赋",
        unallocPref: "尚未分配的偏爱天赋",
      },
    },
    tw: {
      snapshotTitle: "1.0 角色天賦樹",
      snapItemMain: "PoE2 1.0 角色天賦樹 (正式版)",
      snapItemSub: "瓦爾克拉斯征服者 · 4,476 主樹節點 · 60 珠寶孔 · 全量隱藏天賦",
      aboutSnapBtn: "關於此快照與資料校驗…",
      noAsc: "無升華",
      jumpAsc: "前往升華樹",
      backMain: "返回主天賦樹",
      oracleToggle: "天啟先知隱藏路線",
      legionBtnFmt: (n) => `軍團珠寶 · 種子`,
      atdBtnFmt: (n) => `力抗黑暗圈 (${n})`,
      timelostBtnFmt: (n) => `時迭大點排行 (${n})`,
      cmBtn: "受控蛻變 (8環)",
      cmSortNotables: "按環內大點",
      cmSortSaved: "按淨省點數",
      anointBtn: "項鏈塗油收益",
      hiddenBtnFmt: (u) => (u > 0 ? `隱藏天賦 (${u})` : "隱藏天賦"),
      ownedSocketsFmt: (n) => `已獲孔位 ${n}`,
      ownedSocketsEmpty: "尚未點亮珠寶孔",
      tlSortTotal: "按大點最多",
      tlSortAlloc: "按已點大點",
      drawerMin: "收起 ▴",
      drawerExpand: "展開 ▾",
      sortAlloc: "按生效",
      sortMax: "按上限",
      sortNotable: "按核心",
      fromNothingBtn: "從無到有範圍",
      switchOn: "開",
      switchOff: "關",
      quickSockets: "孔位",
      quickKeystones: "基石",
      planLibrary: "方案庫",
      newBtn: "新建",
      importBtn: "匯入",
      newPlanDefault: "新方案",
      unsaved: "尚未儲存",
      saveBtn: "儲存",
      renameBtn: "重新命名",
      deleteBtn: "刪除",
      moreBtn: "其它",
      dupPlan: "複製方案",
      copyCode: "複製方案碼",
      copyLink: "複製分享連結",
      exportPng: "匯出高清圖片 (PNG)",
      openDataDir: "開啟資料目錄",
      preferredFmt: (n) => `偏愛 ${n}`,
      prefPopTitle: "偏愛的天賦",
      replanOnlyPref: "僅按偏愛重算",
      clearPref: "清空偏愛",
      autoGen: "自動生成",
      autoGenJewels: "生成尋孔路徑",
      retryGenJewels: "換條尋孔路徑",
      modeMinPts: "最少點數",
      modeMaxJewels: "◈ 尋孔新路徑",
      cancelGen: "取消生成",
      genHint: "Ctrl + 左鍵標記偏愛；點擊基石開關「從無到有」或點擊珠寶孔配範圍；可選「◈ 尋孔新路徑」少點多拿孔。",
      searchPlaceholder: "搜尋天賦、詞條或孔位 S01",
      categoriesFmt: (n) => (n > 0 ? `類別 (${n})` : "類別"),
      catPopTitle: "天賦屬性與流派類別",
      clearCat: "清空類別",
      resultsFmt: (n) => `${n} 個結果`,
      resPopTitle: "搜尋結果",
      canvasHint: "拖曳平移  滾輪縮放  點擊基石開關從無到有  點擊珠寶孔配範圍",
      inspectorTitle: "天賦詳情",
      pointsFmt: (u, m) => `${u} / ${m} 點`,
      ascPointsFmt: (u, m) => `${u} / ${m} 升華`,
      ptsShortFmt: (u) => `${u} 點`,
      resetBtn: "重置",
      strLbl: "力量",
      dexLbl: "敏捷",
      intLbl: "智慧",
      jwlLbl: "插槽",
      tabEffects: "效果",
      tabPicked: "已選",
      tabJewels: "珠寶",
      snapshotStatus: "PoE2 1.0 正式版離線快照",
      inspectorToggle: "詳情欄",
      emptyPlans: "還沒有已儲存的方案。儲存目前方案後，就能在這裡切換。",
      emptyEffects: "配置天賦後，這裡會彙總方案的效果。",
      emptyPicked: "還沒有配置天賦。點擊樹上的節點，或按住 Ctrl + 左鍵標記偏愛後點擊「自動生成」。",
      emptyPref: "在樹圖上按住 Ctrl 並單擊天賦，或在珠寶孔/節點詳情中新增偏愛。",
      emptyResults: "沒有符合條件的天賦。試試其他搜尋詞、孔位編號（如 S03）或類別。",
      emptyJewels: "點擊樹上任意珠寶插槽（S01–S60）配置軍團珠寶、失落時間或受控蛻變圓環；或右鍵任意基石開啟「從無到有」隔空配點。",
      kindKeystone: "基石天賦",
      kindNotable: "核心天賦",
      kindJewel: "珠寶插槽",
      kindSmall: "小型天賦",
      kindStart: "職業起點",
      kindAscStart: "升華起點",
      refOnlyNote: "此節點為塗油專屬參考天賦，無法直接連線配置。",
      oracleLockedNote: "需選擇德魯伊並開啟頂部「天啟先知隱藏路線」後方可配置。",
      pathCostFmt: (n) => `連接路徑需要 ${n} 點`,
      remoteAllocHint: "點擊直接隔空配置（消耗 1 點，無需連線）",
      cutCostFmt: (n) => (n > 1 ? `取消配置（連帶移除 ${n} 點）` : "點擊取消配置（移除 1 點）"),
      prefActiveHint: "★ 已設為偏愛，Ctrl + 左鍵取消",
      prefIdleHint: "Ctrl + 左鍵設為偏愛 · 右鍵查看詳情",
      attrRightClickHint: "右鍵可切換 +5 力量 / 敏捷 / 智慧",
      socketClickHint: "左鍵開啟珠寶範圍配置 · Ctrl + 左鍵設為偏愛",
      keystoneClickHint: "左鍵開啟「從無到有」範圍開關與隔空配點 · Ctrl + 左鍵設為偏愛",
      markPref: "★ 設為偏愛",
      unmarkPref: "★ 取消偏愛",
      allocBtn: "配置天賦",
      unallocBtn: "取消配置",
      closeBtn: "關閉",
      stagePrep: "正在整理天賦…",
      stageSolve: "正在精確求解…",
      stageApply: "正在套用結果…",
      genToastFmt: (add, tot, exact) => `已自動生成${exact ? "最優" : "可行"}路線：新增 ${add} 點，共 ${tot} 點。可用 Ctrl+Z 復原。`,
      replanToastFmt: (tot, exact) => `已按偏愛重算${exact ? "最優" : "可行"}路線，共 ${tot} 點。可用 Ctrl+Z 復原。`,
      allPrefCovered: "目前配點已包含全部偏愛天賦，無需增加。",
      noPrefWarn: "請先按住 Ctrl + 左鍵標記至少 1 個偏愛天賦，再點擊自動生成。",
      savedToast: "方案已儲存。",
      deletedToast: "方案已移入本機 trash 資料夾。",
      codeCopiedToast: "方案碼已複製，可在「匯入」中貼上還原。",
      linkCopiedToast: "分享連結已複製。",
      pngExportedFmt: (p) => `高清圖片已匯出：${p}`,
      resetConfirmTitle: "重置已配置的天賦？",
      resetConfirmDesc: "目前方案會清空所有已配置天賦點（保留偏愛標記與珠寶範圍模擬）。你可以用 Ctrl+Z 復原。",
      deleteConfirmTitle: (n) => `刪除「${n}」？`,
      deleteConfirmDesc: "方案會移到資料目錄的 trash 資料夾，可以從那裡移回。",
      catGroups: {
        defense: "生存與防禦",
        damage: "傷害類型",
        combat: "戰鬥流派",
        special: "機制與特殊節點",
      },
      pickedGroups: {
        anoint: "項鏈塗油 (不佔天賦點)",
        keystone: "基石天賦",
        notable: "核心天賦",
        jewel: "珠寶插槽",
        remote: "隔空配置天賦",
        asc: "升華天賦",
        small: "能力與小型天賦",
        unallocPref: "尚未配置的偏愛天賦",
      },
    },
    en: {
      snapshotTitle: "1.0 Passive Tree",
      snapItemMain: "PoE2 1.0 Passive Skill Tree (Release)",
      snapItemSub: "Conquerors of Wraeclast · 4,476 main nodes · 60 sockets · Hidden Passives",
      aboutSnapBtn: "About This Snapshot…",
      noAsc: "No Ascendancy",
      jumpAsc: "Ascendancy",
      backMain: "Main Tree",
      oracleToggle: "Oracle Unseen Path",
      legionBtnFmt: (n) => `Timeless Jewels`,
      atdBtnFmt: (n) => `Against Darkness (${n})`,
      timelostBtnFmt: (n) => `Time-Lost Rank (${n})`,
      cmBtn: "Metamorphosis (8)",
      cmSortNotables: "Most Notables",
      cmSortSaved: "Net Saved",
      anointBtn: "Amulet Anoint",
      hiddenBtnFmt: (u) => (u > 0 ? `Hidden (${u})` : "Hidden Passives"),
      ownedSocketsFmt: (n) => `Sockets ${n}`,
      ownedSocketsEmpty: "No sockets allocated",
      tlSortTotal: "Most Notables",
      tlSortAlloc: "Allocated",
      drawerMin: "Min ▴",
      drawerExpand: "Show ▾",
      sortAlloc: "By Active",
      sortMax: "By Max",
      sortNotable: "By Notable",
      fromNothingBtn: "From Nothing",
      switchOn: "ON",
      switchOff: "OFF",
      quickSockets: "Sockets",
      quickKeystones: "Keystones",
      planLibrary: "Plans",
      newBtn: "New",
      importBtn: "Import",
      newPlanDefault: "New Plan",
      unsaved: "Unsaved",
      saveBtn: "Save",
      renameBtn: "Rename",
      deleteBtn: "Delete",
      moreBtn: "More",
      dupPlan: "Duplicate plan",
      copyCode: "Copy Plan Code",
      copyLink: "Copy Share Link",
      exportPng: "Export High-Res PNG",
      openDataDir: "Open Data Folder",
      preferredFmt: (n) => `Preferred ${n}`,
      prefPopTitle: "Preferred nodes",
      replanOnlyPref: "Replan from scratch",
      clearPref: "Clear preferred",
      autoGen: "Generate",
      autoGenJewels: "Find Jewel Route",
      retryGenJewels: "Alt Jewel Route",
      modeMinPts: "Min Points",
      modeMaxJewels: "◈ Jewel Route",
      cancelGen: "Cancel",
      genHint: "Ctrl + click preferred; click Keystones for From Nothing switch; use '◈ Jewel Route' for extra sockets.",
      searchPlaceholder: "Search nodes, stats, or S01",
      categoriesFmt: (n) => (n > 0 ? `Categories (${n})` : "Categories"),
      catPopTitle: "Categories",
      clearCat: "Clear categories",
      resultsFmt: (n) => `${n} results`,
      resPopTitle: "Search results",
      canvasHint: "Drag to pan · Scroll to zoom · Click Keystone/Socket for range · Right-click details",
      inspectorTitle: "Inspector",
      pointsFmt: (u, m) => `${u} / ${m} pts`,
      ascPointsFmt: (u, m) => `${u} / ${m} Asc`,
      ptsShortFmt: (u) => `${u} pts`,
      resetBtn: "Reset",
      strLbl: "STR",
      dexLbl: "DEX",
      intLbl: "INT",
      jwlLbl: "Jewels",
      tabEffects: "Effects",
      tabPicked: "Allocated",
      tabJewels: "Jewels",
      snapshotStatus: "PoE2 1.0 Release Snapshot",
      inspectorToggle: "Inspector",
      emptyPlans: "No saved plans yet. Save the current plan to switch between plans here.",
      emptyEffects: "Allocate nodes to see the plan's combined effects here.",
      emptyPicked: "No passives allocated yet. Click a node, or Ctrl+click preferred nodes and click Generate.",
      emptyPref: "Hold Ctrl and click passives on the tree, or mark them in node/socket popovers.",
      emptyResults: "No matching passives. Try another term, socket code (e.g. S03), or category.",
      emptyJewels: "Click any Jewel Socket (S01–S60) to configure Legion, Time-Lost, or Controlled Metamorphosis rings; or right-click any Keystone for From Nothing.",
      kindKeystone: "Keystone",
      kindNotable: "Notable",
      kindJewel: "Jewel Socket",
      kindSmall: "Small Passive",
      kindStart: "Class Start",
      kindAscStart: "Asc Start",
      refOnlyNote: "This node is for anoint reference only and cannot be path-allocated.",
      oracleLockedNote: "Requires Druid with 'Oracle Unseen Path' enabled at the top bar.",
      pathCostFmt: (n) => `Connecting path requires ${n} pts`,
      remoteAllocHint: "Click to allocate remotely (1 pt, disconnected)",
      cutCostFmt: (n) => (n > 1 ? `Click to unallocate (removes ${n} pts)` : "Click to unallocate (1 pt)"),
      prefActiveHint: "★ Marked as preferred (Ctrl + click to remove)",
      prefIdleHint: "Ctrl + click to mark preferred · Right-click for details",
      attrRightClickHint: "Right-click to switch +5 Str / Dex / Int",
      socketClickHint: "Click to configure jewel radius · Ctrl + click preferred",
      keystoneClickHint: "Click to toggle From Nothing range · Ctrl + click preferred",
      markPref: "★ Mark as preferred",
      unmarkPref: "★ Remove preferred",
      allocBtn: "Allocate",
      unallocBtn: "Unallocate",
      closeBtn: "Close",
      stagePrep: "Preparing the tree…",
      stageSolve: "Planning route…",
      stageApply: "Applying result…",
      genToastFmt: (add, tot, exact) => `Generated ${exact ? "optimal" : "feasible"} route: +${add} pts (${tot} total). Ctrl+Z to undo.`,
      replanToastFmt: (tot, exact) => `Replanned ${exact ? "optimal" : "feasible"} route for preferred nodes: ${tot} pts total. Ctrl+Z to undo.`,
      allPrefCovered: "Current allocation already includes all preferred nodes.",
      noPrefWarn: "Ctrl + Left-click at least 1 preferred node before generating.",
      savedToast: "Plan saved.",
      deletedToast: "Plan moved to local trash folder.",
      codeCopiedToast: "Plan code copied to clipboard.",
      linkCopiedToast: "Share link copied to clipboard.",
      pngExportedFmt: (p) => `Image exported: ${p}`,
      resetConfirmTitle: "Reset allocated passives?",
      resetConfirmDesc: "This clears all allocated points in the current plan (keeping preferred markers & jewel simulations). Undo with Ctrl+Z.",
      deleteConfirmTitle: (n) => `Delete "${n}"?`,
      deleteConfirmDesc: "The plan will be moved to the local trash folder.",
      catGroups: {
        defense: "Survival & Defence",
        damage: "Damage Types",
        combat: "Combat Styles",
        special: "Mechanics & Special",
      },
      pickedGroups: {
        anoint: "Amulet Anoint (0 pts)",
        keystone: "Keystones",
        notable: "Notables",
        jewel: "Jewel Sockets",
        remote: "Remotely Allocated",
        asc: "Ascendancy",
        small: "Attributes & Smalls",
        unallocPref: "Unallocated Preferred",
      },
    },
  };

  // ==================== Backend Adapter (MyGo Desktop / Local HTTP / Pure Browser Standalone) ====================
  const hasMyGo = typeof window.mygo !== "undefined" && typeof window.mygo.call === "function";
  let hasHttpApi = false;

  const Backend = {
    async init() {
      if (hasMyGo) return "mygo";
      if (!window.__INLINE_TREE_DATA__ && location.protocol.startsWith("http")) {
        try {
          const r = await fetch("/api/bootstrap", { method: "GET" });
          if (r.ok) {
            hasHttpApi = true;
            return "http";
          }
        } catch (_) {}
      }
      return "standalone";
    },

    async bootstrap() {
      if (hasMyGo) return await window.mygo.call("AppService.Bootstrap");
      if (hasHttpApi) {
        const r = await fetch("/api/bootstrap");
        return await r.json();
      }
      const plans = JSON.parse(localStorage.getItem("poe2_ps_plans_v2") || localStorage.getItem("poe2_ps_plans") || "[]");
      const preferences = Object.assign(
        {
          language: "zh-poe2",
          theme: "dark",
          uiScale: "auto",
          showBackground: true,
          backgroundBrightness: 0.58,
          unselectedBrightness: 0.85,
          showCategoryIcons: true,
          exportSize: 3840,
          showInspector: true,
          lastPlanId: "",
        },
        JSON.parse(localStorage.getItem("poe2_ps_prefs_v2") || localStorage.getItem("poe2_ps_prefs") || "{}")
      );
      return { plans, preferences, dataDir: "localStorage (Browser Offline)", appVersion: "31.0.0" };
    },

    async solve(req, graphHelper) {
      if (hasMyGo) return await window.mygo.call("AppService.Solve", req);
      if (hasHttpApi) {
        const r = await fetch("/api/solve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(req),
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Solve failed");
        return data;
      }
      return graphHelper.solveInBrowser(req);
    },

    async cancelSolve() {
      if (hasMyGo) return await window.mygo.call("AppService.CancelSolve");
      return true;
    },

    async savePlan(plan) {
      if (hasMyGo) return await window.mygo.call("AppService.SavePlan", plan);
      if (hasHttpApi) {
        const r = await fetch("/api/save-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(plan),
        });
        return await r.json();
      }
      const plans = JSON.parse(localStorage.getItem("poe2_ps_plans_v2") || "[]");
      const saved = Object.assign({}, plan, {
        id: plan.id || Math.random().toString(16).slice(2, 14),
        updatedAt: Math.floor(Date.now() / 1000),
      });
      const idx = plans.findIndex((p) => p.id === saved.id);
      if (idx >= 0) plans[idx] = saved;
      else plans.unshift(saved);
      plans.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      localStorage.setItem("poe2_ps_plans_v2", JSON.stringify(plans));
      return saved;
    },

    async deletePlan(id) {
      if (hasMyGo) return await window.mygo.call("AppService.DeletePlan", id);
      if (hasHttpApi) {
        const r = await fetch("/api/delete-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        return await r.json();
      }
      const plans = JSON.parse(localStorage.getItem("poe2_ps_plans_v2") || "[]").filter((p) => p.id !== id);
      localStorage.setItem("poe2_ps_plans_v2", JSON.stringify(plans));
      return plans;
    },

    async savePreferences(prefs) {
      if (hasMyGo) return await window.mygo.call("AppService.SavePreferences", prefs);
      if (hasHttpApi) {
        await fetch("/api/save-prefs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(prefs),
        });
        return;
      }
      localStorage.setItem("poe2_ps_prefs_v2", JSON.stringify(prefs));
    },

    async encodePlan(plan) {
      if (hasMyGo) return await window.mygo.call("AppService.EncodePlan", plan);
      if (hasHttpApi) {
        const r = await fetch("/api/encode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(plan),
        });
        const j = await r.json();
        return j.code;
      }
      const payload = {
        v: "1.0",
        n: plan.name,
        c: plan.classId,
        asc: plan.ascId || undefined,
        o: plan.allowOracle || undefined,
        bar: plan.baryanic || undefined,
        a: plan.allocated,
        ro: plan.remoteOrigins,
        sc: plan.solverContext || undefined,
        aa: plan.ascAllocated,
        p: plan.preferred,
        ch: plan.choices,
        jw: plan.activeJewels,
        an: plan.anointedNodeId || undefined,
        es: plan.extraStartNodes && plan.extraStartNodes.length > 0 ? plan.extraStartNodes : undefined,
        rs: plan.requiredSockets && plan.requiredSockets.length > 0 ? plan.requiredSockets : undefined,
        ws: plan.weaponSets || undefined,
        wsp: plan.weaponSetPreferred || undefined,
      };
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let bin = "";
      bytes.forEach((b) => (bin += String.fromCharCode(b)));
      return "POE2J2:" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    },

    async decodePlan(code) {
      let clean = (code || "").trim();
      const idx = clean.indexOf("#share=");
      if (idx !== -1) clean = clean.slice(idx + 7);
      const compressed = !hasMyGo && !hasHttpApi && /^POE2P[12]:/.test(clean);
      if (clean.startsWith("POE2J2:") || clean.startsWith("POE2J1:") || compressed) {
        if (clean.length > 250000) throw new Error("方案码过长");
        const b64 = clean.slice(7).replace(/-/g, "+").replace(/_/g, "/");
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        let raw = bytes;
        if (compressed) {
          const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
          const chunks = [];
          let size = 0;
          for (;;) {
            const {done,value} = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 2 * 1024 * 1024) {
              await reader.cancel();
              throw new Error("解压后方案过大");
            }
            chunks.push(value);
          }
          raw = await new Blob(chunks).arrayBuffer();
        }
        const sp = JSON.parse(new TextDecoder().decode(raw));
        if (sp.v && sp.v !== "1.0") throw new Error("方案版本不匹配");
        return {
          name: sp.n || "导入方案",
          version: "1.0",
          classId: sp.c ?? 7,
          ascId: sp.asc || "",
          allowOracle: !!sp.o,
          baryanic: !!sp.bar,
          allocated: sp.a || [],
          remoteOrigins: sp.ro || [],
          solverContext: sp.sc,
          ascAllocated: sp.aa || [],
          preferred: sp.p || [],
          choices: sp.ch || {},
          activeJewels: sp.jw || [],
          anointedNodeId: sp.an || "",
          extraStartNodes: sp.es || [],
          requiredSockets: sp.rs || [],
          weaponSets: sp.ws || undefined,
          weaponSetPreferred: sp.wsp || undefined,
        };
      }
      if (hasMyGo) return await window.mygo.call("AppService.DecodePlan", clean);
      if (hasHttpApi) {
        const r = await fetch("/api/decode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: clean }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Invalid code");
        return j;
      }
      throw new Error("不支持的方案码格式");
    },

    async importPoB(raw) {
      // The native plan decoder only returns tree fields. Full offline imports
      // also need the skill-group flag and attribute/ascendancy overrides.
      if (hasMyGo && (!window.Poe2PoBCodec || /pobb[.]in\//i.test(raw.trim().slice(0,32))))
        return await window.mygo.call("AppService.ImportPoB", raw);
      if (window.Poe2PoBCodec) return await window.Poe2PoBCodec.decodePoBInBrowser(raw);
      throw new Error("PoB2 解码模块未加载");
    },

    async exportPoB(req) {
      if (hasMyGo) return await window.mygo.call("AppService.ExportPoB", req);
      if (window.Poe2PoBCodec) return await window.Poe2PoBCodec.encodePoBInBrowser(req);
      throw new Error("PoB2 编码模块未加载");
    },

    async copyText(text) {
      if (hasMyGo) {
        try {
          await window.mygo.call("AppService.CopyText", text);
          return;
        } catch (_) {}
      }
      await navigator.clipboard.writeText(text);
    },

    async openDataFolder() {
      if (hasMyGo) return await window.mygo.call("AppService.OpenDataFolder");
    },

    async exportPNG(planName, dataUrl) {
      if (hasMyGo) {
        return await window.mygo.call("AppService.ExportPNG", { planName, dataUrl });
      }
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${(planName || "poe2-passive").replace(/[<>:"/\\|?*]/g, "_")}-poe2-1.0.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return { savedPath: a.download, canceled: false };
    },
  };

  // ==================== Application State ====================
  const state = {
    tree: null,
    adj: new Map(),           // main-tree adjacency
    edgeSegByPair: new Map(), // "minId|maxId" -> segment tuple
    ascAdj: new Map(),        // ascendancy adjacency
    ascSegsByBase: new Map(), // baseAscId -> segment tuples
    ascNodesByBase: new Map(),// baseAscId -> node ids
    startNodeSet: new Set(),
    classById: new Map(),
    catById: new Map(),
    sockets: [],              // sorted S01..S60
    keystones: [],
    anointNotables: [],
    sprites: { skills: null, skillsDisabled: null, frame: null, groupBg: null, ready: false },

    prefs: {
      language: "zh-poe2",
      defaultAttr: "auto",
      theme: "dark",
      uiScale: "auto",
      showBackground: true,
      backgroundBrightness: 0.58,
      unselectedBrightness: 0.85,
      showCategoryIcons: true,
      exportSize: 3840,
      showInspector: true,
      lastPlanId: "",
    },

    plans: [],
    currentPlan: {
      id: "",
      name: "新方案",
      version: "1.0",
      classId: 7, // Sorceress (女術者) default
      ascId: "",
      allowOracle: false,
      baryanic: false,
      allocated: new Set(),     // main-tree allocated (both connected and remote)
      remoteOrigins: new Set(), // subset of allocated that are remotely allocated
      ascAllocated: new Set(),  // ascendancy allocated node IDs
      preferred: new Set(),
      choices: {},              // nodeId -> "str" | "dex" | "int"
      activeJewels: new Map(),  // nodeId -> { nodeId, mode, color, visible }
      anointedNodeId: "",       // Amulet Anointed Notable ID (0 passive points)
      weaponSets: { "1": [], "2": [], "3": [] },
      weaponSetPreferred: { "1": [], "2": [], "3": [] },
    },
    savedSocketPrefs: new Map(),
    nextColorIdx: 0,
    dirty: false,
    inspectorTab: "effects", // "effects" | "picked" | "jewels"

    // Visual overlays & Popovers
    flags: {
      showSockets: false,
      showKeystones: false,
      showSmalls: false,
      legionShowcase: false,
      atdShowcase: false,
      timelostShowcase: false,
      cmShowcase: false,
      anointShowcase: false,
      hiddenShowcase: false,
      nearbyShowcase: false,
      legionMinimized: false,
      atdMinimized: false,
      timelostMinimized: false,
      cmMinimized: false,
      anointMinimized: false,
      hiddenMinimized: false,
      nearbyMinimized: false,
      showAllFromNothing: false,
      previewLockedHidden: true,
      previewOracleOverlay: false,
    },
    hiddenFromNothingIds: new Set(),
    atdRadiusNodesBySocket: new Map(), // socketId -> { notables: string[], smalls: string[], attrs: string[] }
    cmRingBucketCache: new Map(),      // `${socketId}|${ringKey}` -> { notables: string[], smalls: string[] }
    atdSortMode: "alloc",              // "alloc" | "max" | "notable"
    timelostSize: "large",             // "small" | "medium" | "large" | "very_large"
    timelostSortMode: "total",         // "total" | "alloc"
    cmRingFilter: "best",              // "best" | "ring_vs" .. "ring_massive"
    cmSortMode: "notables",            // "notables" | "saved"
    anointTab: "unalloc",              // "unalloc" | "alloc"
    anointFilterQuery: "",
    hiddenTab: "main",                 // "main" | "asc" | "blighted"
    hiddenOracleFilter: "",
    focusedHiddenNodeId: null,
    nearbyMaxHops: 3,
    nearbyFilter: "",
    nearbyPreviewPath: null,
    activeWeaponSet: "",               // "" (main tree) | "1" | "2" | "3" (Duelist1 Manifold Master #50042)
    genMode: "min_points",             // "min_points" | "max_jewels"
    maxExtraPerJewel: 5,               // 3..6 passive points per gained jewel socket (default 5 for macro detours!)
    maxJewelsVariation: 0,
    lastMaxJewelsSig: "",
    gainedJewelHighlightSet: new Set(),
    viewingAsc: false,
    focusedLegionSocketId: null,
    focusedAtdSocketId: null,
    focusedTimelostSocketId: null,
    focusedCmSocketId: null,
    focusedAnointNodeId: null,
    lastPointerX: 0,
    lastPointerY: 0,
    highlightedOverlapId: null,
    jewelPopoverNodeId: null,

    // Jewel Coverage Cache
    coverageByNode: new Map(), // nodeId -> Array<{ nodeId, mode, color }>
    perSourceStats: new Map(), // sourceNodeId -> { notables, smalls, keystones, overlaps, keystoneNames }
    overlappingNotables: [],
    coveredNotablesCount: 0,

    // Undo / Redo snapshots
    undoStack: [],
    redoStack: [],

    // Search & Category filter
    searchQuery: "",
    selectedCategories: new Set(),
    matchedNodes: [],
    matchedSet: new Set(),
    activeResultIdx: -1,

    // Canvas Camera & Pointer
    camera: { x: 0, y: 0, zoom: 0.045, minZoom: 0.014, maxZoom: 0.65 },
    camAnim: null,
    hoveredNodeId: null,
    hoverPreviewPath: [],
    hoverPreviewSet: new Set(),
    hoverPreviewRemote: false,
    hoverCutSet: new Set(),
    pulse: null,

    // Modal Context
    modalNodeId: null,
    nameModalMode: "rename",
    confirmCallback: null,
    solving: false,
  };

  // ==================== Language & Formatting Helpers ====================
  function uiDict() {
    const lang = state.prefs.language;
    if (lang === "zh-TW") return UI_STRINGS.tw;
    if (lang === "en") return UI_STRINGS.en;
    return UI_STRINGS.zh;
  }

  function dataLangKey() {
    const lang = state.prefs.language;
    if (lang === "zh-CN" || lang === "bilingual") return "cn";
    if (lang === "en") return "en";
    return "tw";
  }

  function isBilingual() {
    return state.prefs.language === "bilingual";
  }

  function formatBiName(nameObj) {
    if (!nameObj) return "";
    const dl = dataLangKey();
    const primary = nameObj[dl] || nameObj.tw || nameObj.en || "";
    if (isBilingual() && nameObj.en && nameObj.en !== primary) {
      return `${primary} (${nameObj.en})`;
    }
    return primary;
  }

  function formatBiStats(statsObj) {
    if (!statsObj) return [];
    const dl = dataLangKey();
    const primary = statsObj[dl] || statsObj.tw || statsObj.en || [];
    if (!isBilingual()) return primary;
    const enList = statsObj.en || [];
    if (enList.length === primary.length) {
      return primary.map((line, i) => (enList[i] && enList[i] !== line ? `${line}  [${enList[i]}]` : line));
    }
    return primary;
  }

  function modeLabel(modeKey) {
    const m = JEWEL_MODES[modeKey];
    if (!m) return modeKey;
    const lang = state.prefs.language;
    if (lang === "en") return m.en;
    if (lang === "zh-TW") return m.tw;
    return m.zh;
  }

  function hexAlpha(hex, a) {
    const h = (hex || "#58d5e8").replace("#", "");
    const r = parseInt(h.slice(0, 2), 16) || 88;
    const g = parseInt(h.slice(2, 4), 16) || 213;
    const b = parseInt(h.slice(4, 6), 16) || 232;
    return `rgba(${r},${g},${b},${a})`;
  }

  function pairKey(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  function getActiveClass() {
    return state.classById.get(state.currentPlan.classId) || state.tree.classes[0];
  }

  function getActiveAsc() {
    const cls = getActiveClass();
    if (!cls || !state.currentPlan.ascId) return null;
    return (cls.ascendancies || []).find((a) => a.id === state.currentPlan.ascId) || null;
  }

  function rawNodeById(nid) {
    return state.tree.nodes[nid] || (state.tree.ascNodes ? state.tree.ascNodes[nid] : null) || null;
  }

  function resolveNodeView(nid) {
    const base = rawNodeById(nid);
    if (!base) return null;
    const dl = dataLangKey();
    const cls = getActiveClass();
    const asc = getActiveAsc();

    if (base.kind === "start") {
      const isCur = cls && cls.startNode === nid;
      return {
        id: nid,
        x: base.x,
        y: base.y,
        kind: "start",
        isCurrentStart: isCur,
        name: isCur ? formatBiName(cls.name) : formatBiName(base.name),
        shortName: isCur ? (cls.name[dl] || cls.name.tw) : (base.name[dl] || base.name.tw),
        stats: [],
        flavour: [],
        icon: null,
        iconDis: null,
      };
    }

    if (base.attr) {
      const choiceId = state.currentPlan.choices[nid];
      const opt = state.tree.attributeOptions.find((o) => o.id === choiceId);
      if (opt && state.currentPlan.allocated.has(nid)) {
        return {
          id: nid,
          x: base.x,
          y: base.y,
          kind: "small",
          attr: true,
          choiceId: opt.id,
          choiceColor: opt.color,
          oracle: !!base.oracle,
          refOnly: !!base.refOnly,
          name: `${formatBiName(base.name)} (${opt.name[dl] || opt.name.tw})`,
          shortName: opt.name[dl] || opt.name.tw,
          stats: [opt.stat[dl] || opt.stat.tw],
          flavour: [],
          icon: opt.icon || base.icon,
          iconDis: base.iconDis || base.icon,
        };
      }
    }

    if (base.variants && base.variants.length > 0) {
      const vChoice = state.currentPlan.choices[nid];
      const vOv = vChoice && base.variants.includes(String(vChoice)) ? state.tree.overrides[String(vChoice)] : null;
      if (vOv) {
        const baseNm = formatBiName(base.name);
        const optNm = formatBiName(vOv.name);
        const dispNm = optNm && optNm !== baseNm ? `${baseNm} (${optNm})` : baseNm;
        return {
          id: nid,
          asc: base.asc || "",
          x: base.x,
          y: base.y,
          kind: base.kind,
          code: base.code || "",
          attr: false,
          oracle: !!base.oracle,
          condHidden: !!base.condHidden,
          unlock: base.unlock || null,
          variants: base.variants,
          variantChoiceId: String(vChoice),
          placeholder: !!base.placeholder,
          replacedByChoice: base.replacedByChoice || "",
          blighted: !!base.blighted,
          blightedJewel: !!base.blightedJewel,
          refOnly: !!base.refOnly,
          anoint: !!base.anoint,
          recipe: base.recipe || null,
          free: !!base.free,
          name: dispNm,
          shortName: vOv.name[dl] || vOv.name.tw || base.name[dl] || base.name.tw,
          stats: formatBiStats(vOv.stats),
          flavour: base.flavour ? base.flavour[dl] || base.flavour.tw || [] : [],
          icon: vOv.icon || base.icon,
          iconDis: vOv.iconDis || base.iconDis || vOv.icon || base.icon,
        };
      }
    }

    const ovId =
      (asc && asc.overrides && asc.overrides[nid]) ||
      (cls && cls.overrides && cls.overrides[nid]) ||
      null;
    const ov = ovId ? state.tree.overrides[String(ovId)] : null;
    if (ov) {
      return {
        id: nid,
        asc: base.asc || "",
        x: base.x,
        y: base.y,
        kind: ov.kind === "notable" ? "notable" : ov.kind === "keystone" ? "keystone" : base.kind,
        code: base.code || "",
        attr: !!base.attr,
        oracle: !!base.oracle,
        condHidden: !!base.condHidden,
        unlock: base.unlock || null,
        variants: base.variants || null,
        variantChoiceId: "",
        placeholder: !!base.placeholder,
        replacedByChoice: base.replacedByChoice || "",
        blighted: !!base.blighted,
        blightedJewel: !!base.blightedJewel,
        refOnly: !!base.refOnly,
        anoint: !!base.anoint,
        recipe: base.recipe || null,
        free: !!base.free,
        name: formatBiName(ov.name),
        shortName: ov.name[dl] || ov.name.tw,
        stats: formatBiStats(ov.stats),
        flavour: base.flavour ? base.flavour[dl] || base.flavour.tw || [] : [],
        icon: ov.icon || base.icon,
        iconDis: ov.iconDis || base.iconDis || ov.icon || base.icon,
      };
    }

    const codePrefix = base.code ? `${base.code} ` : "";
    return {
      id: nid,
      asc: base.asc || "",
      x: base.x,
      y: base.y,
      kind: base.kind,
      code: base.code || "",
      legionKeystones: base.legionKeystones || null,
      attr: !!base.attr,
      oracle: !!base.oracle,
      condHidden: !!base.condHidden,
      unlock: base.unlock || null,
      variants: base.variants || null,
      variantChoiceId: "",
      placeholder: !!base.placeholder,
      replacedByChoice: base.replacedByChoice || "",
      blighted: !!base.blighted,
      blightedJewel: !!base.blightedJewel,
      refOnly: !!base.refOnly,
      anoint: !!base.anoint,
      recipe: base.recipe || null,
      free: !!base.free,
      name: codePrefix + formatBiName(base.name),
      shortName: base.code || (base.name[dl] || base.name.tw || base.name.en),
      stats: formatBiStats(base.stats),
      flavour: base.flavour ? base.flavour[dl] || base.flavour.tw || [] : [],
      icon: base.icon,
      iconDis: base.iconDis || base.icon,
    };
  }

  function defaultAttrForClass(classId) {
    if (state.prefs.defaultAttr && state.prefs.defaultAttr !== "auto") {
      return state.prefs.defaultAttr;
    }
    const cls = state.classById.get(classId);
    if (!cls || !cls.base) return "int";
    const [s, d, i] = cls.base;
    if (s >= d && s >= i) return "str";
    if (d >= s && d >= i) return "dex";
    return "int";
  }

  // ==================== Jewel Radius Coverage & Remote Eligibility Engine ====================
  function effectiveRadii(modeKey) {
    const m = JEWEL_MODES[modeKey];
    if (!m) return { inner: 0, outer: 0, worldInner: 0, worldOuter: 0 };
    const boost = state.currentPlan.baryanic && m.timeLost;
    const outer = boost ? Math.round(m.outer * 1.4) : m.outer;
    return {
      inner: m.inner,
      outer,
      worldInner: m.inner * JEWEL_WORLD_MULT,
      worldOuter: outer * JEWEL_WORLD_MULT,
    };
  }

  function isNodeInsideRadii(srcNode, targetNode, radii) {
    if (!srcNode || !targetNode || srcNode.id === targetNode.id) return false;
    if (targetNode.asc || targetNode.kind === "start" || targetNode.refOnly) return false;
    const dx = targetNode.x - srcNode.x;
    const dy = targetNode.y - srcNode.y;
    const d2 = dx * dx + dy * dy;
    const in2 = radii.worldInner * radii.worldInner;
    const out2 = radii.worldOuter * radii.worldOuter;
    return d2 >= in2 && d2 <= out2;
  }

  function recomputeJewelCoverage() {
    state.coverageByNode.clear();
    state.perSourceStats.clear();

    const visibleSources = [];
    for (const src of state.currentPlan.activeJewels.values()) {
      const sNode = state.tree.nodes[src.nodeId];
      if (!sNode) continue;
      const radii = effectiveRadii(src.mode);
      state.perSourceStats.set(src.nodeId, {
        notables: 0,
        allocNotables: 0,
        smalls: 0,
        allocSmalls: 0,
        attrs: 0,
        keystones: 0,
        overlaps: 0,
        keystoneIds: [],
      });
      if (src.visible !== false) {
        visibleSources.push({ ...src, node: sNode, radii });
      }
    }

    // Druid1 #32905 虛實交織 (Entwined Realities): allocated Keystones grant Medium Radius 805 (World 966) remote allocation for Non-Keystones!
    if (isEntwinedRealitiesActive()) {
      const erRadii = effectiveRadii("entwined_realities");
      for (const ks of state.keystones) {
        if (!state.currentPlan.allocated.has(ks.id)) continue;
        visibleSources.push({
          nodeId: ks.id,
          mode: "entwined_realities",
          color: "#38bdf8",
          visible: true,
          virtual: true,
          node: ks,
          radii: erRadii,
        });
      }
    }

    if (visibleSources.length > 0) {
      const alloc = state.currentPlan.allocated;
      for (const nid in state.tree.nodes) {
        const n = state.tree.nodes[nid];
        if (!n || n.kind === "start" || n.refOnly) continue;
        if (!isNodeAllocatable(nid)) continue;
        const isOn = alloc.has(nid);
        let covList = null;
        for (let i = 0; i < visibleSources.length; i++) {
          const src = visibleSources[i];
          if (isNodeInsideRadii(src.node, n, src.radii)) {
            const m = JEWEL_MODES[src.mode];
            if (m && m.nonKeystoneOnly && n.kind === "keystone") continue;
            const excludesAttr = src.mode === "against_darkness" || (m && m.timeLost);
            if (!covList) covList = [];
            covList.push(src);
            const st = state.perSourceStats.get(src.nodeId);
            if (!st) continue;
            if (n.kind === "notable") {
              st.notables++;
              if (isOn) st.allocNotables++;
            } else if (n.kind === "small") {
              if (n.attr && excludesAttr) {
                st.attrs++;
              } else {
                st.smalls++;
                if (isOn) st.allocSmalls++;
              }
            } else if (n.kind === "keystone") {
              st.keystones++;
              st.keystoneIds.push(nid);
            }
          }
        }
        if (covList) state.coverageByNode.set(nid, covList);
      }
    }

    state.overlappingNotables = [];
    state.coveredNotablesCount = 0;
    for (const [nid, list] of state.coverageByNode.entries()) {
      const n = state.tree.nodes[nid];
      if (!n || n.kind !== "notable") continue;
      state.coveredNotablesCount++;
      if (list.length >= 2) {
        state.overlappingNotables.push({ nodeId: nid, sources: list });
        for (const src of list) {
          const st = state.perSourceStats.get(src.nodeId);
          if (st) st.overlaps++;
        }
      }
    }
    state.overlappingNotables.sort(
      (a, b) =>
        b.sources.length - a.sources.length ||
        resolveNodeView(a.nodeId).shortName.localeCompare(resolveNodeView(b.nodeId).shortName)
    );
  }

  // Exact PoE2 1.0 Against the Darkness (力抗黑暗, Small Radius 700 / World 840, non-boostable unique)
  // Per PoB2 ModParser.lua:7043, Notable mods apply to kind === "notable", and Small mods apply ONLY to
  // kind === "small" && !attr (+5 Attribute travel nodes are explicitly excluded by PoE2).
  // Uses pre-indexed candidate bucket per socket for O(1) (~20 node checks) 60-socket showcase rendering.
  function getAtdRadiusBucket(socketId) {
    let bucket = state.atdRadiusNodesBySocket.get(socketId);
    if (bucket) return bucket;
    const sNode = state.tree.nodes[socketId];
    if (!sNode || sNode.kind !== "jewel") return null;
    const worldR = 700 * JEWEL_WORLD_MULT; // 840.0
    const r2 = worldR * worldR;
    const notables = [];
    const smalls = [];
    const attrs = [];
    for (const nid in state.tree.nodes) {
      if (nid === socketId) continue;
      const n = state.tree.nodes[nid];
      if (!n || n.kind === "start" || n.refOnly) continue;
      const dx = n.x - sNode.x;
      const dy = n.y - sNode.y;
      if (dx * dx + dy * dy > r2) continue;
      if (n.kind === "notable") notables.push(nid);
      else if (n.kind === "small") {
        if (n.attr) attrs.push(nid);
        else smalls.push(nid);
      }
    }
    bucket = { notables, smalls, attrs };
    state.atdRadiusNodesBySocket.set(socketId, bucket);
    return bucket;
  }

  function computeAgainstDarknessStats(socketId) {
    const bucket = getAtdRadiusBucket(socketId);
    if (!bucket) return null;
    const worldR = 700 * JEWEL_WORLD_MULT; // 840.0
    const alloc = state.currentPlan.allocated;

    let allocNotables = 0;
    let totalNotables = 0;
    let allocSmalls = 0;
    let totalSmalls = 0;
    let allocAttrs = 0;
    let totalAttrs = 0;
    const validNodeSet = new Set();

    for (let i = 0; i < bucket.notables.length; i++) {
      const nid = bucket.notables[i];
      if (!isNodeAllocatable(nid)) continue;
      totalNotables++;
      validNodeSet.add(nid);
      if (alloc.has(nid)) allocNotables++;
    }
    for (let i = 0; i < bucket.smalls.length; i++) {
      const nid = bucket.smalls[i];
      if (!isNodeAllocatable(nid)) continue;
      totalSmalls++;
      validNodeSet.add(nid);
      if (alloc.has(nid)) allocSmalls++;
    }
    for (let i = 0; i < bucket.attrs.length; i++) {
      const nid = bucket.attrs[i];
      if (!isNodeAllocatable(nid)) continue;
      totalAttrs++;
      if (alloc.has(nid)) allocAttrs++;
    }

    return {
      socketId,
      worldR,
      allocNotables,
      totalNotables,
      allocSmalls,
      totalSmalls,
      allocTotal: allocNotables + allocSmalls,
      maxTotal: totalNotables + totalSmalls,
      allocAttrs,
      totalAttrs,
      validNodeSet,
    };
  }

  // Time-Lost Jewel (時迭珠寶: small 700 / medium 805 / large 910 / very_large 1050, boostable +40% by Baryanic Leylines)
  // Computes Core Notable count & Small Passive count inside the chosen Time-Lost radius for all 60 Jewel Sockets.
  function computeTimelostStats(socketId, sizeKey) {
    const sNode = state.tree.nodes[socketId];
    if (!sNode || sNode.kind !== "jewel") return null;
    const radii = effectiveRadii(sizeKey || state.timelostSize || "large");
    const r2 = radii.worldOuter * radii.worldOuter;
    const alloc = state.currentPlan.allocated;

    const notableIds = [];
    let allocNotables = 0;
    let totalSmalls = 0;
    let allocSmalls = 0;

    for (const nid in state.tree.nodes) {
      if (nid === socketId) continue;
      const n = state.tree.nodes[nid];
      if (!n || n.kind === "start" || n.refOnly) continue;
      if (!isNodeAllocatable(nid)) continue;
      const dx = n.x - sNode.x;
      const dy = n.y - sNode.y;
      if (dx * dx + dy * dy > r2) continue;
      const isOn = alloc.has(nid);
      if (n.kind === "notable") {
        notableIds.push(nid);
        if (isOn) allocNotables++;
      } else if (n.kind === "small" && !n.attr) {
        totalSmalls++;
        if (isOn) allocSmalls++;
      }
    }

    return {
      socketId,
      outer: radii.outer,
      worldR: radii.worldOuter,
      notableIds,
      totalNotables: notableIds.length,
      allocNotables,
      totalSmalls,
      allocSmalls,
    };
  }

  // ==================== Controlled Metamorphosis (受控的蛻變 8-Ring Annulus) & Amulet Anoint Engines ====================
  // Fast O(|V|+|E|) (~0.25 ms) multi-source BFS returning exact travel point cost from current connected tree to EVERY main node!
  function computeAllMainTravelDistances() {
    const base = connectedAllocatedBase();
    const dist = new Map();
    const q = [];
    for (const b of base) {
      dist.set(b, 0);
      q.push(b);
    }
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const du = dist.get(u);
      const nbrs = state.adj.get(u) || [];
      for (let i = 0; i < nbrs.length; i++) {
        const v = nbrs[i];
        if (dist.has(v) || !isNodeAllocatable(v)) continue;
        dist.set(v, du + 1);
        q.push(v);
      }
    }
    return dist;
  }

  function getCmRingBucket(socketId, ringKey) {
    const cacheKey = `${socketId}|${ringKey}`;
    let bucket = state.cmRingBucketCache.get(cacheKey);
    if (bucket) return bucket;
    const sNode = state.tree.nodes[socketId];
    const m = JEWEL_MODES[ringKey];
    if (!sNode || sNode.kind !== "jewel" || !m) return null;
    const wIn = m.inner * JEWEL_WORLD_MULT;
    const wOut = m.outer * JEWEL_WORLD_MULT;
    const in2 = wIn * wIn;
    const out2 = wOut * wOut;
    const notables = [];
    const smalls = [];
    for (const nid in state.tree.nodes) {
      if (nid === socketId) continue;
      const n = state.tree.nodes[nid];
      if (!n || n.kind === "start" || n.kind === "jewel" || n.refOnly) continue;
      const dx = n.x - sNode.x;
      const dy = n.y - sNode.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < in2 || d2 > out2) continue;
      if (n.kind === "notable") notables.push(nid);
      else if (n.kind === "small") smalls.push(nid);
    }
    bucket = { notables, smalls, inner: m.inner, outer: m.outer, worldInner: wIn, worldOuter: wOut };
    state.cmRingBucketCache.set(cacheKey, bucket);
    return bucket;
  }

  function computeControlledMetaStats(socketId, ringKey, travelDistMap = null) {
    const bucket = getCmRingBucket(socketId, ringKey);
    if (!bucket) return null;
    const alloc = state.currentPlan.allocated;
    const notableIds = [];
    let allocNotables = 0;
    let totalSmalls = 0;
    let allocSmalls = 0;
    let grossNotableSaved = 0;

    for (let i = 0; i < bucket.notables.length; i++) {
      const nid = bucket.notables[i];
      if (!isNodeAllocatable(nid)) continue;
      notableIds.push(nid);
      if (alloc.has(nid)) {
        allocNotables++;
      } else if (travelDistMap) {
        const d = travelDistMap.get(nid) || 0;
        if (d > 1) grossNotableSaved += d - 1;
      }
    }
    for (let i = 0; i < bucket.smalls.length; i++) {
      const nid = bucket.smalls[i];
      if (!isNodeAllocatable(nid)) continue;
      totalSmalls++;
      if (alloc.has(nid)) allocSmalls++;
    }

    const sockCost = alloc.has(socketId) ? 0 : travelDistMap ? (travelDistMap.get(socketId) ?? 99) : 0;
    const netSaved = Math.max(0, grossNotableSaved - sockCost);
    return {
      socketId,
      ringKey,
      inner: bucket.inner,
      outer: bucket.outer,
      worldInner: bucket.worldInner,
      worldOuter: bucket.worldOuter,
      notableIds,
      totalNotables: notableIds.length,
      allocNotables,
      totalSmalls,
      allocSmalls,
      sockCost,
      grossNotableSaved,
      netSaved,
    };
  }

  function computeBestControlledMetaForSocket(socketId, travelDistMap = null) {
    let best = null;
    for (let i = 0; i < RING_KEYS.length; i++) {
      const rk = RING_KEYS[i];
      const st = computeControlledMetaStats(socketId, rk, travelDistMap);
      if (!st) continue;
      if (!best) {
        best = st;
        continue;
      }
      if (state.cmSortMode === "saved") {
        if (
          st.netSaved > best.netSaved ||
          (st.netSaved === best.netSaved && st.totalNotables > best.totalNotables) ||
          (st.netSaved === best.netSaved && st.totalNotables === best.totalNotables && st.outer < best.outer)
        ) {
          best = st;
        }
      } else {
        if (
          st.totalNotables > best.totalNotables ||
          (st.totalNotables === best.totalNotables && st.netSaved > best.netSaved) ||
          (st.totalNotables === best.totalNotables && st.netSaved === best.netSaved && st.outer < best.outer)
        ) {
          best = st;
        }
      }
    }
    return best;
  }

  // Exact dead-end travel branch peeler: if an already-allocated Notable `notableId` is switched to Amulet Anoint
  // (so `notableId` no longer needs to be allocated on the tree, while keeping all OTHER Keystones, Jewel Sockets,
  // other Notables, and other ★ Preferred nodes connected), returns the exact Set of nodes `{notableId, ...travelSmalls}`
  // that can be refunded immediately!
  function computeAnointRefundNodes(notableId) {
    if (!state.currentPlan.allocated.has(notableId)) return new Set();
    if (state.currentPlan.remoteOrigins.has(notableId)) return new Set([notableId]);

    const sNode = currentStartNode();
    const conn = connectedAllocatedBase();
    if (!conn.has(notableId)) return new Set([notableId]);

    // First remove notableId and any pure downstream nodes disconnected from sNode when notableId is cut
    const cutDirect = computeCutNodes(notableId);
    // Check if cutting notableId would disconnect another Keystone, Jewel Socket, other Notable, or other Preferred node!
    for (const cid of cutDirect) {
      if (cid === notableId) continue;
      const cn = state.tree.nodes[cid];
      if (!cn) continue;
      if (
        cn.kind === "keystone" ||
        cn.kind === "jewel" ||
        cn.kind === "notable" ||
        state.currentPlan.preferred.has(cid)
      ) {
        // notableId is an internal bridge on a branch leading to another important anchor -> cannot cut!
        return new Set();
      }
    }

    // Now iteratively peel upstream degree-1 leaf travel small/attribute nodes that ONLY led to notableId!
    const remain = new Set();
    for (const id of conn) {
      if (!cutDirect.has(id)) remain.add(id);
    }
    const refund = new Set(cutDirect);
    let peeled = true;
    while (peeled) {
      peeled = false;
      for (const cand of Array.from(remain)) {
        if (cand === sNode) continue;
        const cn = state.tree.nodes[cand];
        if (!cn) continue;
        // Never peel other Notables, Keystones, Jewel Sockets, or user-marked ★ Preferred nodes
        if (
          cn.kind === "keystone" ||
          cn.kind === "jewel" ||
          cn.kind === "notable" ||
          state.currentPlan.preferred.has(cand)
        ) {
          continue;
        }
        // Count remaining connected neighbors in `remain`
        let deg = 0;
        const nbrs = state.adj.get(cand) || [];
        for (let i = 0; i < nbrs.length; i++) {
          if (remain.has(nbrs[i])) deg++;
        }
        if (deg <= 1) {
          remain.delete(cand);
          refund.add(cand);
          peeled = true;
        }
      }
    }
    return refund;
  }

  function emotionInfo(token) {
    const map = (state.tree && state.tree.anointEmotions) || {};
    return map[token] || { rank: 0, tier: 1, color: "#94a3b8", tw: token, cn: token, en: token, short: { tw: token, cn: token, en: token } };
  }

  function formatAnointRecipePillsHtml(recipe, compact = true) {
    if (!recipe || !recipe.length) return "";
    const dl = dataLangKey();
    return recipe
      .map((tok) => {
        const em = emotionInfo(tok);
        const full = em[dl] || em.tw || tok;
        const sh = compact ? `T${em.tier} ${(em.short && (em.short[dl] || em.short.tw)) || full}` : full;
        return `<span class="emotion-pill" style="color:${em.color};border-color:${hexAlpha(em.color, 0.45)}" title="${escapeHtml(full)}">${escapeHtml(sh)}</span>`;
      })
      .join("");
  }

  function formatAnointRecipeText(recipe) {
    if (!recipe || !recipe.length) return "";
    const dl = dataLangKey();
    return recipe
      .map((tok) => {
        const em = emotionInfo(tok);
        return em[dl] || em.tw || tok;
      })
      .join(" + ");
  }

  function renderAgainstDarknessCardHtml(atd, extraClass = "") {
    if (!atd) return "";
    const lang = state.prefs.language;
    if (lang === "en") {
      return `
        <div class="atd-benefit-box ${extraClass}">
          <div class="atd-head">
            <span>◈ Against the Darkness Benefit</span>
            <small>Small 700 (World 840)</small>
          </div>
          <div class="atd-grid">
            <div class="atd-metric">
              <span class="atd-metric-lbl">Allocated Benefit</span>
              <span class="atd-metric-val"><b class="gold">${atd.allocTotal}</b> pts</span>
              <span class="atd-metric-sub">Notable <b>${atd.allocNotables}</b> · Small <b>${atd.allocSmalls}</b></span>
            </div>
            <div class="atd-metric">
              <span class="atd-metric-lbl">Max Radius Potential</span>
              <span class="atd-metric-val"><b class="cyan">${atd.maxTotal}</b> pts</span>
              <span class="atd-metric-sub">Notable <b>${atd.totalNotables}</b> · Small <b>${atd.totalSmalls}</b></span>
            </div>
          </div>
          ${atd.totalAttrs > 0 ? `<div class="atd-note">Excludes ${atd.totalAttrs} +5 Attribute travel node(s) in radius (not counted as Small in PoE2).</div>` : ""}
        </div>
      `;
    }
    if (lang === "zh-TW") {
      return `
        <div class="atd-benefit-box ${extraClass}">
          <div class="atd-head">
            <span>◈ 力抗黑暗 天賦收益</span>
            <small>小半徑 700 (世界 840)</small>
          </div>
          <div class="atd-grid">
            <div class="atd-metric">
              <span class="atd-metric-lbl">目前配點生效收益</span>
              <span class="atd-metric-val"><b class="gold">${atd.allocTotal}</b> 點天賦</span>
              <span class="atd-metric-sub">核心 <b>${atd.allocNotables}</b> 點 · 小點 <b>${atd.allocSmalls}</b> 點</span>
            </div>
            <div class="atd-metric">
              <span class="atd-metric-lbl">圈內滿配上限收益</span>
              <span class="atd-metric-val"><b class="cyan">${atd.maxTotal}</b> 點天賦</span>
              <span class="atd-metric-sub">核心 <b>${atd.totalNotables}</b> 點 · 小點 <b>${atd.totalSmalls}</b> 點</span>
            </div>
          </div>
          ${atd.totalAttrs > 0 ? `<div class="atd-note">註：已按遊戲機制排除圈內 ${atd.totalAttrs} 個 +5 能力旅行點（其中已點 ${atd.allocAttrs} 個）。</div>` : ""}
        </div>
      `;
    }
    return `
      <div class="atd-benefit-box ${extraClass}">
        <div class="atd-head">
          <span>◈ 力抗黑暗 天赋收益</span>
          <small>小半径 700 (世界 840)</small>
        </div>
        <div class="atd-grid">
          <div class="atd-metric">
            <span class="atd-metric-lbl">当前已点生效收益</span>
            <span class="atd-metric-val"><b class="gold">${atd.allocTotal}</b> 点天赋</span>
            <span class="atd-metric-sub">核心 <b>${atd.allocNotables}</b> 点 · 小点 <b>${atd.allocSmalls}</b> 点</span>
          </div>
          <div class="atd-metric">
            <span class="atd-metric-lbl">圈内满配上限收益</span>
            <span class="atd-metric-val"><b class="cyan">${atd.maxTotal}</b> 点天赋</span>
            <span class="atd-metric-sub">核心 <b>${atd.totalNotables}</b> 点 · 小点 <b>${atd.totalSmalls}</b> 点</span>
          </div>
        </div>
        ${atd.totalAttrs > 0 ? `<div class="atd-note">注：已按游戏机制剔除圈内 ${atd.totalAttrs} 个 +5 属性旅行点（其中已点 ${atd.allocAttrs} 个）。</div>` : ""}
      </div>
    `;
  }

  // Exact PoE2 1.0 From Nothing (從無到有, Small Radius 700 / World 840, non-boostable unique)
  // Per PoB2 PassiveTree.lua:371, passives in radius excluding the anchor Keystone itself, refOnly, and Jewel Sockets
  // can be allocated without connection to the tree.
  function computeFromNothingStats(keystoneId) {
    const kNode = state.tree.nodes[keystoneId];
    if (!kNode || kNode.kind !== "keystone") return null;
    const worldR = 700 * JEWEL_WORLD_MULT; // 840.0
    const r2 = worldR * worldR;
    const alloc = state.currentPlan.allocated;

    const notableIds = [];
    let allocNotables = 0;
    let totalSmalls = 0;
    let allocSmalls = 0;
    const validNodeSet = new Set();

    for (const nid in state.tree.nodes) {
      if (nid === keystoneId) continue;
      const n = state.tree.nodes[nid];
      if (!n || n.kind === "start" || n.kind === "jewel" || n.refOnly) continue;
      if (!isNodeAllocatable(nid)) continue;
      const dx = n.x - kNode.x;
      const dy = n.y - kNode.y;
      if (dx * dx + dy * dy > r2) continue;

      validNodeSet.add(nid);
      const isOn = alloc.has(nid);
      if (n.kind === "notable") {
        notableIds.push(nid);
        if (isOn) allocNotables++;
      } else {
        totalSmalls++;
        if (isOn) allocSmalls++;
      }
    }

    notableIds.sort((a, b) => resolveNodeView(a).shortName.localeCompare(resolveNodeView(b).shortName));
    return {
      keystoneId,
      worldR,
      notableIds,
      allocNotables,
      totalNotables: notableIds.length,
      allocSmalls,
      totalSmalls,
      validNodeSet,
    };
  }

  function isKeystoneFromNothingShown(ksId) {
    const act = state.currentPlan.activeJewels.get(ksId);
    if (act && act.mode === "from_nothing") {
      return act.visible !== false;
    }
    if (state.flags.showAllFromNothing && !state.hiddenFromNothingIds.has(ksId)) {
      return true;
    }
    return false;
  }

  function toggleAllFromNothing(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.showAllFromNothing;
    state.flags.showAllFromNothing = next;
    if (next) {
      state.hiddenFromNothingIds.clear();
    }
    refreshAllUI();
  }

  function toggleIndividualKeystoneFromNothing(ksId) {
    const currentlyShown = isKeystoneFromNothingShown(ksId);
    if (currentlyShown) {
      if (state.currentPlan.activeJewels.get(ksId)?.mode === "from_nothing") {
        removeJewelConfig(ksId);
      }
      if (state.flags.showAllFromNothing) {
        state.hiddenFromNothingIds.add(ksId);
      }
      refreshAllUI();
      if (state.jewelPopoverNodeId === ksId) renderJewelPopover();
    } else {
      state.hiddenFromNothingIds.delete(ksId);
      setJewelConfig(ksId, "from_nothing");
    }
  }

  function renderFromNothingCardHtml(fn) {
    if (!fn) return "";
    const lang = state.prefs.language;
    const shown = isKeystoneFromNothingShown(fn.keystoneId);
    const names = fn.notableIds.map((id) => resolveNodeView(id)?.shortName || id).join("、");
    if (lang === "en") {
      return `
        <div class="fn-benefit-box">
          <div class="fn-benefit-head">
            <span>◆ From Nothing Range (${shown ? "ON" : "Preview"})</span>
            <small>Small 700 (World 840)</small>
          </div>
          <div class="fn-benefit-names">
            Notables <b>${fn.allocNotables}/${fn.totalNotables}</b> · Smalls <b>${fn.allocSmalls}/${fn.totalSmalls}</b>
            ${names ? `<br><span style="color:#fde68a">Covers: ${escapeHtml(names)}</span>` : ""}
          </div>
        </div>
      `;
    }
    if (lang === "zh-TW") {
      return `
        <div class="fn-benefit-box">
          <div class="fn-benefit-head">
            <span>◆ 從無到有 範圍 (${shown ? "已開啟" : "懸浮預覽"})</span>
            <small>小半徑 700 (世界 840)</small>
          </div>
          <div class="fn-benefit-names">
            圈內核心 <b>${fn.allocNotables}/${fn.totalNotables}</b> 點 · 小點 <b>${fn.allocSmalls}/${fn.totalSmalls}</b> 點
            ${names ? `<br><span style="color:#fde68a">覆蓋核心：${escapeHtml(names)}</span>` : ""}
          </div>
        </div>
      `;
    }
    return `
      <div class="fn-benefit-box">
        <div class="fn-benefit-head">
          <span>◆ 從無到有 范围 (${shown ? "已开启" : "悬浮预览"})</span>
          <small>小半径 700 (世界 840)</small>
        </div>
        <div class="fn-benefit-names">
          圈内核心 <b>${fn.allocNotables}/${fn.totalNotables}</b> 点 · 小点 <b>${fn.allocSmalls}/${fn.totalSmalls}</b> 点
          ${names ? `<br><span style="color:#fde68a">覆盖核心：${escapeHtml(names)}</span>` : ""}
        </div>
      </div>
    `;
  }

  function canNodeAllocateRemotely(nid) {
    const n = state.tree.nodes[nid];
    if (!n || n.kind === "start" || n.kind === "jewel" || n.refOnly) return false;
    if (!isNodeAllocatable(nid)) return false;
    if (state.currentPlan.solverContext?.remoteEligible?.includes(nid)) return true;
    const cov = state.coverageByNode.get(nid);
    if (!cov) return false;
    for (const src of cov) {
      const m = JEWEL_MODES[src.mode];
      if (m && m.remote) return true;
    }
    return false;
  }

  function collectRemoteSolverInputs() {
    const remoteEligible = [];
    const requiredSocketsSet = new Set(state.currentPlan.requiredSockets || []);
    for (const id of state.currentPlan.solverContext?.remoteEligible || []) {
      if (canNodeAllocateRemotely(id)) remoteEligible.push(id);
    }
    const pref = state.currentPlan.preferred;
    const remOrig = state.currentPlan.remoteOrigins;

    for (const [nid, cov] of state.coverageByNode.entries()) {
      const n = state.tree.nodes[nid];
      if (!n || n.kind === "start" || n.kind === "jewel" || !isNodeAllocatable(nid)) continue;
      let elig = false;
      for (const src of cov) {
        const m = JEWEL_MODES[src.mode];
        if (m && m.remote) {
          elig = true;
          // If a Controlled Metamorphosis ring is relied upon by a Preferred or RemoteAllocated node,
          // ensure its Jewel Socket is connected on the tree!
          if (src.mode !== "from_nothing" && src.mode !== "entwined_realities" && !src.virtual && (pref.has(nid) || remOrig.has(nid))) {
            requiredSocketsSet.add(src.nodeId);
          }
        }
      }
      if (elig) remoteEligible.push(nid);
    }

    return {
      remoteAllocated: Array.from(remOrig),
      remoteEligible: [...new Set(remoteEligible)],
      requiredSockets: Array.from(requiredSocketsSet),
    };
  }

  // ==================== Graph Connectivity, Conditional Hidden Passives & Reconciliation ====================
  function currentStartNode() {
    const cls = getActiveClass();
    return cls ? cls.startNode : "54447";
  }

  function isEntwinedRealitiesActive() {
    if (state.currentPlan.classId !== 11) return false;
    const asc = getActiveAsc();
    return !!(asc && asc.baseAscId === "Druid1" && state.currentPlan.ascAllocated.has("32905"));
  }

  function getActiveExtraStartClasses() {
    const res = [];
    const primaryStart = currentStartNode();
    const seenStarts = new Set([primaryStart]);
    for (const id of state.currentPlan.solverContext?.extraStartNodes || []) {
      const cls = state.tree.classes.find(c => c.startNode === id);
      if (cls && !seenStarts.has(id)) {
        seenStarts.add(id);
        res.push(cls);
      }
    }
    // 1. Ranger3 (追獵者 Pathfinder) #16433 道路探求者 -> #12795 女術者之道 (class 7) / #57253 戰士之道 (class 6)
    const asc = getActiveAsc();
    if (asc && asc.baseAscId === "Ranger3" && state.currentPlan.ascAllocated.has("16433")) {
      const ch = String(state.currentPlan.choices["16433"] || "");
      const targetCid = ch === "12795" ? 7 : ch === "57253" ? 6 : -1;
      if (targetCid >= 0) {
        const cObj = state.classById.get(targetCid);
        if (cObj && !seenStarts.has(cObj.startNode)) {
          seenStarts.add(cObj.startNode);
          res.push(cObj);
        }
      }
    }
    // 2. Unique Jewel 人格分裂 (Split Personality): __splitStartClass
    const spRaw = state.currentPlan.choices.__splitStartClass;
    if (spRaw !== undefined && spRaw !== null && spRaw !== "") {
      const spCid = parseInt(String(spRaw), 10);
      if (!Number.isNaN(spCid) && spCid >= 0 && state.classById.has(spCid)) {
        const cObj = state.classById.get(spCid);
        if (cObj && !seenStarts.has(cObj.startNode)) {
          seenStarts.add(cObj.startNode);
          res.push(cObj);
        }
      }
    }
    return res;
  }

  function getActiveRootNodes() {
    const roots = [currentStartNode()];
    for (const ec of getActiveExtraStartClasses()) {
      if (ec && ec.startNode && !roots.includes(ec.startNode)) roots.push(ec.startNode);
    }
    return roots;
  }

  function isOracleActive() {
    if (state.currentPlan.classId !== 11) return false;
    if (state.currentPlan.allowOracle) return true;
    const asc = getActiveAsc();
    return !!(asc && asc.baseAscId === "Druid1" && state.currentPlan.ascAllocated.has("5571"));
  }

  function isMainCondSatisfied(nid, allocSet = state.currentPlan.allocated) {
    const n = state.tree?.nodes?.[nid];
    if (!n || !n.unlock || n.unlock.asc || !n.unlock.nodes || n.unlock.nodes.length === 0) return true;
    if (!allocSet) return false;
    for (let i = 0; i < n.unlock.nodes.length; i++) {
      if (!allocSet.has(String(n.unlock.nodes[i]))) return false;
    }
    return true;
  }

  function findVariantParentNodeId(baseAscId, effectId) {
    const ids = state.ascNodesByBase.get(baseAscId) || [];
    const target = String(effectId);
    for (let i = 0; i < ids.length; i++) {
      const an = state.tree.ascNodes[ids[i]];
      if (an && an.variants && an.variants.includes(target)) return ids[i];
    }
    return "";
  }

  function isAscCondSatisfied(nid, ascAllocSet = state.currentPlan.ascAllocated) {
    const an = state.tree?.ascNodes?.[nid];
    if (!an) return false;
    if (an.placeholder) return false;
    if (!an.unlock || !an.unlock.nodes || an.unlock.nodes.length === 0) return true;
    for (let i = 0; i < an.unlock.nodes.length; i++) {
      const g = String(an.unlock.nodes[i]);
      if (state.tree.ascNodes && state.tree.ascNodes[g]) {
        if (!ascAllocSet.has(g)) return false;
      } else {
        const pId = findVariantParentNodeId(an.asc, g);
        if (!pId || !ascAllocSet.has(pId) || String(state.currentPlan.choices[pId] || "") !== g) return false;
      }
    }
    return true;
  }

  function isAscNodeVisibleOnCanvas(nid) {
    const an = state.tree?.ascNodes?.[nid];
    const asc = getActiveAsc();
    if (!an || !asc || an.asc !== asc.baseAscId) return false;
    if (an.replacedByChoice) {
      return !state.currentPlan.choices[an.replacedByChoice];
    }
    if (an.unlock && an.unlock.nodes && an.unlock.nodes.length > 0) {
      const g0 = String(an.unlock.nodes[0]);
      if (!(state.tree.ascNodes && state.tree.ascNodes[g0])) {
        const pId = findVariantParentNodeId(an.asc, g0);
        return !!(pId && String(state.currentPlan.choices[pId] || "") === g0);
      }
      return isAscCondSatisfied(nid) || !!state.flags.previewLockedHidden || !!state.flags.hiddenShowcase;
    }
    return true;
  }

  function isMainCondSatisfiedForWeaponSet(nid, setKey) {
    if (!setKey || !state.currentPlan?.weaponSets?.[setKey]?.length) {
      return isMainCondSatisfied(nid, state.currentPlan.allocated);
    }
    const unionSet = new Set([...state.currentPlan.allocated, ...state.currentPlan.weaponSets[setKey]]);
    return isMainCondSatisfied(nid, unionSet);
  }

  function isMainCondSatisfiedAny(nid) {
    if (isMainCondSatisfied(nid, state.currentPlan.allocated)) return true;
    const ws = state.currentPlan?.weaponSets;
    if (!ws) return false;
    const maxSets = window.Poe2WeaponSets ? window.Poe2WeaponSets.getCapabilities(state.currentPlan).maxSets : 2;
    for (const k of ["1", "2", "3"]) {
      if (k === "3" && maxSets < 3) continue;
      if (Array.isArray(ws[k]) && ws[k].length > 0 && isMainCondSatisfiedForWeaponSet(nid, k)) return true;
    }
    return false;
  }

  function isMainNodeVisibleOnCanvas(nid) {
    const n = state.tree?.nodes?.[nid];
    if (!n || n.kind === "start") return false;
    if (n.oracle) return isOracleActive() || !!state.flags.previewOracleOverlay;
    if (n.condHidden) return isMainCondSatisfiedAny(nid) || !!state.flags.previewLockedHidden || !!state.flags.hiddenShowcase;
    return true;
  }

  function isNodeStaticAllowed(nid) {
    const n = state.tree?.nodes?.[nid];
    if (!n || n.refOnly) return false;
    const sNode = currentStartNode();
    if (nid !== sNode && state.startNodeSet.has(nid)) return false;
    if (n.oracle && !isOracleActive()) return false;
    return true;
  }

  function isNodeAllocatable(nid) {
    return isNodeStaticAllowed(nid) && isMainCondSatisfied(nid);
  }

  function connectedAllocatedBase(allocSet = state.currentPlan.allocated) {
    const roots = getActiveRootNodes();
    const base = new Set(roots);
    const q = [...roots];
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const nbrs = state.adj.get(u) || [];
      for (let i = 0; i < nbrs.length; i++) {
        const v = nbrs[i];
        if (!base.has(v) && allocSet.has(v) && isNodeStaticAllowed(v) && isMainCondSatisfied(v, allocSet)) {
          base.add(v);
          q.push(v);
        }
      }
    }
    return base;
  }

  function reconcileAllocations() {
    // Reconcile Ascendancy allocations first (since Druid1 #5571 unlocks Oracle!)
    const asc = getActiveAsc();
    if (!asc || !asc.startNodeId) {
      state.currentPlan.ascAllocated.clear();
    } else {
      for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        for (const id of Array.from(state.currentPlan.ascAllocated)) {
          if (id === asc.startNodeId || !isAscCondSatisfied(id, state.currentPlan.ascAllocated)) {
            state.currentPlan.ascAllocated.delete(id);
            changed = true;
          }
        }
        const ascConn = new Set([asc.startNodeId]);
        const aq = [asc.startNodeId];
        for (let h = 0; h < aq.length; h++) {
          const u = aq[h];
          for (const nb of state.ascAdj.get(u) || []) {
            const nbNode = state.tree.ascNodes[nb];
            if (!nbNode || nbNode.asc !== asc.baseAscId) continue;
            if (!ascConn.has(nb) && state.currentPlan.ascAllocated.has(nb) && isAscCondSatisfied(nb, state.currentPlan.ascAllocated)) {
              ascConn.add(nb);
              aq.push(nb);
            }
          }
        }
        for (const id of Array.from(state.currentPlan.ascAllocated)) {
          if (!ascConn.has(id)) {
            state.currentPlan.ascAllocated.delete(id);
            changed = true;
          }
        }
        if (!changed) break;
      }
      if (state.currentPlan.classId === 11 && asc.baseAscId === "Druid1" && state.currentPlan.ascAllocated.has("5571")) {
        state.currentPlan.allowOracle = true;
      }
    }

    const activeRootSet = new Set(getActiveRootNodes());
    for (let pass = 0; pass < 6; pass++) {
      recomputeJewelCoverage();
      let changed = false;
      for (const nid of Array.from(state.currentPlan.allocated)) {
        if (activeRootSet.has(nid) || !isNodeStaticAllowed(nid) || !isMainCondSatisfied(nid, state.currentPlan.allocated)) {
          state.currentPlan.allocated.delete(nid);
          state.currentPlan.remoteOrigins.delete(nid);
          changed = true;
        }
      }
      const conn = connectedAllocatedBase(state.currentPlan.allocated);
      for (const nid of Array.from(state.currentPlan.allocated)) {
        if (conn.has(nid)) {
          state.currentPlan.remoteOrigins.delete(nid);
        } else if (state.currentPlan.remoteOrigins.has(nid) && canNodeAllocateRemotely(nid)) {
          // Remains validly allocated via From Nothing / Controlled Metamorphosis
        } else {
          state.currentPlan.allocated.delete(nid);
          state.currentPlan.remoteOrigins.delete(nid);
          changed = true;
        }
      }
      if (!changed) break;
    }

    // Reconcile Weapon Set I / II / III allocations (strict disjointness, conditional gates, maxSets & connectivity to connected main tree)
    if (window.Poe2WeaponSets && state.currentPlan) {
      const caps = window.Poe2WeaponSets.getCapabilities(state.currentPlan);
      const ws = window.Poe2WeaponSets.ensureWeaponSetsMap(state.currentPlan);
      if (caps.maxSets < 3) {
        ws["3"] = [];
        if (state.activeWeaponSet === "3") state.activeWeaponSet = "";
      }
      const connMain = connectedAllocatedBase(state.currentPlan.allocated);
      const claimedPrev = new Set([...activeRootSet, ...state.currentPlan.allocated]);
      for (const k of ["1", "2", "3"]) {
        if (k === "3" && caps.maxSets < 3) continue;
        let curSet = new Set(
          (ws[k] || []).filter((id) => {
            const nd = state.tree?.nodes?.[id];
            return nd && !claimedPrev.has(id) && isNodeStaticAllowed(id) && !window.Poe2WeaponSets.isGlobalOnlyKind(nd.kind);
          })
        );
        for (let pass = 0; pass < 4 && curSet.size > 0; pass++) {
          let ch = false;
          const unionCond = new Set([...connMain, ...curSet]);
          for (const id of Array.from(curSet)) {
            if (!isMainCondSatisfied(id, unionCond)) {
              curSet.delete(id);
              ch = true;
            }
          }
          const vis = new Set(connMain);
          const q = Array.from(connMain);
          for (let h = 0; h < q.length; h++) {
            const u = q[h];
            for (const v of state.adj.get(u) || []) {
              if (curSet.has(v) && !vis.has(v)) {
                vis.add(v);
                q.push(v);
              }
            }
          }
          for (const id of Array.from(curSet)) {
            if (!vis.has(id)) {
              curSet.delete(id);
              ch = true;
            }
          }
          if (!ch) break;
        }
        ws[k] = (ws[k] || []).filter((id) => curSet.has(id));
        for (const id of ws[k]) claimedPrev.add(id);
      }
    }
    recomputeJewelCoverage();
  }

  function edgeGeoTieJS(aId, bId) {
    const na = rawNodeById(aId);
    const nb = rawNodeById(bId);
    if (!na || !nb) return 30;
    return Math.max(1, Math.min(500, Math.round(Math.hypot(na.x - nb.x, na.y - nb.y) * 0.1)));
  }

  // Smooth Dijkstra shortest path (1,000,000 per passive point + Euclidean tie-breaker)
  function shortestPathTo(targetId, simAllocOpt = null, simAscAllocOpt = null) {
    const ascNode = state.tree.ascNodes ? state.tree.ascNodes[targetId] : null;
    if (ascNode) {
      const asc = getActiveAsc();
      const ascAlloc = simAscAllocOpt || state.currentPlan.ascAllocated;
      if (!asc || ascNode.asc !== asc.baseAscId || targetId === asc.startNodeId) return null;
      if (!isAscCondSatisfied(targetId, ascAlloc)) return null;
      if (ascAlloc.has(targetId)) return [];
      const base = new Set([asc.startNodeId, ...ascAlloc]);
      const dist = new Map();
      const prev = new Map();
      const pq = [];
      const pushPQ = (id, d) => {
        pq.push({ id, d });
        let i = pq.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (pq[p].d <= pq[i].d) break;
          [pq[p], pq[i]] = [pq[i], pq[p]];
          i = p;
        }
      };
      const popPQ = () => {
        const top = pq[0];
        const last = pq.pop();
        if (pq.length > 0) {
          pq[0] = last;
          let i = 0;
          while (true) {
            let l = i * 2 + 1, r = l + 1, m = i;
            if (l < pq.length && pq[l].d < pq[m].d) m = l;
            if (r < pq.length && pq[r].d < pq[m].d) m = r;
            if (m === i) break;
            [pq[i], pq[m]] = [pq[m], pq[i]];
            i = m;
          }
        }
        return top;
      };
      for (const b of base) {
        dist.set(b, 0);
        pushPQ(b, 0);
      }
      while (pq.length > 0) {
        const cur = popPQ();
        if (cur.d !== dist.get(cur.id)) continue;
        if (cur.id === targetId) break;
        for (const v of state.ascAdj.get(cur.id) || []) {
          const vn = state.tree.ascNodes[v];
          if (!vn || vn.asc !== asc.baseAscId || !isAscCondSatisfied(v, ascAlloc)) continue;
          const step = (vn.free ? 0 : 1000000) + edgeGeoTieJS(cur.id, v);
          const cand = cur.d + step;
          if (!dist.has(v) || cand < dist.get(v)) {
            dist.set(v, cand);
            prev.set(v, cur.id);
            pushPQ(v, cand);
          }
        }
      }
      if (!dist.has(targetId)) return null;
      const path = [];
      let cur = targetId;
      while (!base.has(cur)) {
        path.push(cur);
        cur = prev.get(cur);
      }
      path.reverse();
      return path;
    }

    const activeAlloc = simAllocOpt || state.currentPlan.allocated;
    if (!isNodeStaticAllowed(targetId) || !isMainCondSatisfied(targetId, activeAlloc)) return null;
    const base = connectedAllocatedBase(activeAlloc);
    if (base.has(targetId)) return [];

    const dist = new Map();
    const prev = new Map();
    const pq = [];
    const pushPQ = (id, d) => {
      pq.push({ id, d });
      let i = pq.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (pq[p].d <= pq[i].d) break;
        [pq[p], pq[i]] = [pq[i], pq[p]];
        i = p;
      }
    };
    const popPQ = () => {
      const top = pq[0];
      const last = pq.pop();
      if (pq.length > 0) {
        pq[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1, r = l + 1, m = i;
          if (l < pq.length && pq[l].d < pq[m].d) m = l;
          if (r < pq.length && pq[r].d < pq[m].d) m = r;
          if (m === i) break;
          [pq[i], pq[m]] = [pq[m], pq[i]];
          i = m;
        }
      }
      return top;
    };

    for (const b of base) {
      dist.set(b, 0);
      pushPQ(b, 0);
    }
    let found = false;
    while (pq.length > 0) {
      const cur = popPQ();
      if (cur.d !== dist.get(cur.id)) continue;
      if (cur.id === targetId) {
        found = true;
        break;
      }
      const nbrs = state.adj.get(cur.id) || [];
      for (let i = 0; i < nbrs.length; i++) {
        const v = nbrs[i];
        if (!isNodeStaticAllowed(v) || !isMainCondSatisfied(v, activeAlloc)) continue;
        const cand = cur.d + 1000000 + edgeGeoTieJS(cur.id, v);
        if (!dist.has(v) || cand < dist.get(v)) {
          dist.set(v, cand);
          prev.set(v, cur.id);
          pushPQ(v, cand);
        }
      }
    }
    if (!found) return null;
    const path = [];
    let cur = targetId;
    while (!base.has(cur)) {
      path.push(cur);
      cur = prev.get(cur);
    }
    path.reverse();
    return path;
  }

  // Computes exact step-by-step path to satisfy all missing prerequisite gates + allocate targetId in 1 click!
  function computeConditionalUnlockPlan(targetId) {
    const ascNode = state.tree?.ascNodes?.[targetId];
    if (ascNode) {
      const asc = getActiveAsc();
      if (!asc || ascNode.asc !== asc.baseAscId || ascNode.placeholder) return null;
      if (!ascNode.unlock || !ascNode.unlock.nodes || ascNode.unlock.nodes.length === 0) return null;
      // Only multi-gate Ascendancy nodes (like Huntress2 #28254 聖潔一統) can auto-path gates directly
      for (const g of ascNode.unlock.nodes) {
        if (!state.tree.ascNodes[String(g)]) return null;
      }
      const simAsc = new Set(state.currentPlan.ascAllocated);
      const added = [];
      const missingGates = [];
      for (const rawG of ascNode.unlock.nodes) {
        const g = String(rawG);
        if (!simAsc.has(g)) {
          missingGates.push(g);
          const p = shortestPathTo(g, null, simAsc);
          if (!p) return null;
          for (const x of p) {
            if (!simAsc.has(x)) {
              simAsc.add(x);
              added.push(x);
            }
          }
        }
      }
      if (!simAsc.has(targetId)) {
        const pT = shortestPathTo(targetId, null, simAsc);
        if (!pT) return null;
        for (const x of pT) {
          if (!simAsc.has(x)) {
            simAsc.add(x);
            added.push(x);
          }
        }
      }
      return { addedNodes: added, missingGates, isAsc: true };
    }

    const n = state.tree?.nodes?.[targetId];
    if (!n || !n.condHidden || !isNodeStaticAllowed(targetId)) return null;
    // Build topological order of transitive prerequisite gates (e.g. #20677 -> #10451 -> #49819)
    const topo = [];
    const seen = new Set();
    const visit = (id) => {
      if (seen.has(id)) return;
      seen.add(id);
      const nd = state.tree.nodes[id];
      if (nd && nd.unlock && !nd.unlock.asc && nd.unlock.nodes) {
        for (const g of nd.unlock.nodes) visit(String(g));
      }
      topo.push(id);
    };
    visit(targetId);

    const simAlloc = new Set(state.currentPlan.allocated);
    const added = [];
    const missingGates = [];
    for (const stepTarget of topo) {
      if (stepTarget !== targetId && !simAlloc.has(stepTarget)) {
        missingGates.push(stepTarget);
      }
      if (simAlloc.has(stepTarget)) continue;
      const p = shortestPathTo(stepTarget, simAlloc, null);
      if (!p) return null;
      for (const x of p) {
        if (!simAlloc.has(x)) {
          simAlloc.add(x);
          added.push(x);
        }
      }
    }
    return { addedNodes: added, missingGates, isAsc: false };
  }

  function computeCutNodes(cutNodeId) {
    if (state.tree.ascNodes && state.tree.ascNodes[cutNodeId]) {
      if (!state.currentPlan.ascAllocated.has(cutNodeId)) return new Set();
      const asc = getActiveAsc();
      if (!asc) return new Set([cutNodeId]);
      const remain = new Set();
      for (const a of state.currentPlan.ascAllocated) {
        if (a !== cutNodeId) remain.add(a);
      }
      for (let pass = 0; pass < 4; pass++) {
        let ch = false;
        for (const a of Array.from(remain)) {
          if (!isAscCondSatisfied(a, remain)) {
            remain.delete(a);
            ch = true;
          }
        }
        const conn = new Set([asc.startNodeId]);
        const q = [asc.startNodeId];
        for (let h = 0; h < q.length; h++) {
          const u = q[h];
          for (const v of state.ascAdj.get(u) || []) {
            if (remain.has(v) && !conn.has(v)) {
              conn.add(v);
              q.push(v);
            }
          }
        }
        for (const a of Array.from(remain)) {
          if (!conn.has(a)) {
            remain.delete(a);
            ch = true;
          }
        }
        if (!ch) break;
      }
      const removed = new Set();
      for (const a of state.currentPlan.ascAllocated) {
        if (!remain.has(a)) removed.add(a);
      }
      return removed;
    }

    if (!state.currentPlan.allocated.has(cutNodeId)) return new Set();
    const roots = getActiveRootNodes();
    const remain = new Set();
    for (const a of state.currentPlan.allocated) {
      if (a !== cutNodeId) remain.add(a);
    }
    for (let pass = 0; pass < 6; pass++) {
      let ch = false;
      for (const a of Array.from(remain)) {
        if (!isNodeStaticAllowed(a) || !isMainCondSatisfied(a, remain)) {
          remain.delete(a);
          ch = true;
        }
      }
      const conn = new Set(roots);
      const q = [...roots];
      for (let h = 0; h < q.length; h++) {
        const u = q[h];
        const nbrs = state.adj.get(u) || [];
        for (let i = 0; i < nbrs.length; i++) {
          const v = nbrs[i];
          if (remain.has(v) && !conn.has(v) && !state.currentPlan.remoteOrigins.has(v)) {
            conn.add(v);
            q.push(v);
          }
        }
      }
      for (const a of Array.from(remain)) {
        if (state.currentPlan.remoteOrigins.has(a) && canNodeAllocateRemotely(a) && isMainCondSatisfied(a, remain)) continue;
        if (!conn.has(a)) {
          remain.delete(a);
          ch = true;
        }
      }
      if (!ch) break;
    }
    const removed = new Set();
    for (const a of state.currentPlan.allocated) {
      if (!remain.has(a)) removed.add(a);
    }
    return removed;
  }

  function computeWeaponSetCutNodes(setKey, cutNodeId) {
    const ws = state.currentPlan?.weaponSets;
    const list = (ws && ws[setKey]) || [];
    if (!list.includes(cutNodeId)) return new Set();
    const connMain = connectedAllocatedBase(state.currentPlan.allocated);
    const remain = new Set(list.filter((x) => x !== cutNodeId));
    for (let pass = 0; pass < 4 && remain.size > 0; pass++) {
      let ch = false;
      const condUnion = new Set([...connMain, ...remain]);
      for (const a of Array.from(remain)) {
        if (!isNodeStaticAllowed(a) || !isMainCondSatisfied(a, condUnion)) {
          remain.delete(a);
          ch = true;
        }
      }
      const vis = new Set(connMain);
      const q = Array.from(connMain);
      for (let h = 0; h < q.length; h++) {
        const u = q[h];
        for (const v of state.adj.get(u) || []) {
          if (remain.has(v) && !vis.has(v)) {
            vis.add(v);
            q.push(v);
          }
        }
      }
      for (const a of Array.from(remain)) {
        if (!vis.has(a)) {
          remain.delete(a);
          ch = true;
        }
      }
      if (!ch) break;
    }
    const removed = new Set();
    for (const a of list) {
      if (!remain.has(a)) removed.add(a);
    }
    return removed;
  }

  // Pure-JS Node-Weighted Multi-Seed Smooth SPH + Remote Allocation + Jewel-Seeking Mode (standalone HTML parity)
  function solveCoreInBrowser(req, customCosts = null, forbidSet = null) {
    const t0 = performance.now();
    const cls = state.classById.get(req.classId);
    if (!cls) throw new Error("Invalid class");
    const sNode = cls.startNode;
    const rootSet = new Set([sNode, ...(req.extraStartNodes || []).filter((es) => state.startNodeSet.has(es))]);
    const allowNode = (nid) => {
      const n = state.tree.nodes[nid];
      if (!n || n.refOnly) return false;
      if (!rootSet.has(nid) && state.startNodeSet.has(nid)) return false;
      if (n.oracle && !req.allowOracle) return false;
      return true;
    };

    const remoteElig = new Set((req.remoteEligible || []).filter((r) => !rootSet.has(r) && allowNode(r)));
    const prefSet = new Set();
    for (const p of req.preferred || []) {
      if (rootSet.has(p)) continue;
      if (!allowNode(p)) throw new Error(uiDict().oracleLockedNote);
      prefSet.add(p);
    }
    for (const rs of req.requiredSockets || []) {
      if (!rootSet.has(rs) && allowNode(rs)) {
        prefSet.add(rs);
        remoteElig.delete(rs);
      }
    }
    // Transitively expand main-tree conditional prerequisite gate Notables!
    const expQ = Array.from(prefSet);
    for (let h = 0; h < expQ.length; h++) {
      const nd = state.tree.nodes[expQ[h]];
      if (nd && nd.unlock && !nd.unlock.asc && nd.unlock.nodes) {
        for (const rawG of nd.unlock.nodes) {
          const g = String(rawG);
          if (!rootSet.has(g) && !prefSet.has(g)) {
            if (!allowNode(g)) throw new Error(uiDict().oracleLockedNote);
            prefSet.add(g);
            expQ.push(g);
          }
        }
      }
    }

    const baseRoot = new Set(rootSet);
    const mustRemoteOrConnect = new Set();
    const extraTerms = new Set();
    let initialCount = 0;
    const plannedSet = new Set([...rootSet, ...prefSet]);

    if (req.keepAllocated) {
      const allocSet = new Set([
        ...(req.allocated || []),
        ...(req.remoteAllocated || []),
      ].filter((a) => !rootSet.has(a) && allowNode(a)));
      let prunedCond = true;
      while (prunedCond) {
        prunedCond = false;
        const comb = new Set([...prefSet, ...allocSet]);
        for (const a of Array.from(allocSet)) {
          if (!isMainCondSatisfied(a, comb)) {
            allocSet.delete(a);
            prunedCond = true;
          }
        }
      }
      for (const a of allocSet) plannedSet.add(a);
      const q = Array.from(rootSet);
      for (let h = 0; h < q.length; h++) {
        const u = q[h];
        for (const v of state.adj.get(u) || []) {
          if (allocSet.has(v) && !baseRoot.has(v)) {
            baseRoot.add(v);
            q.push(v);
          }
        }
      }
      initialCount = baseRoot.size - rootSet.size;
      for (const a of allocSet) {
        if (!baseRoot.has(a)) {
          if (remoteElig.has(a)) {
            mustRemoteOrConnect.add(a);
            initialCount++;
          } else {
            extraTerms.add(a);
          }
        }
      }
    }

    for (const p of prefSet) {
      if (baseRoot.has(p)) continue;
      if (remoteElig.has(p)) mustRemoteOrConnect.add(p);
      else extraTerms.add(p);
    }

    const finalize = (connTree, exact) => {
      const allAlloc = new Set();
      for (const x of connTree) if (!rootSet.has(x)) allAlloc.add(x);
      for (const r of mustRemoteOrConnect) if (!rootSet.has(r)) allAlloc.add(r);
      if (req.keepAllocated && window.Poe2BrowserSolver && typeof window.Poe2BrowserSolver.pruneDeadEndAttrLeaves === "function") {
        const postProt = new Set([...prefSet, ...mustRemoteOrConnect]);
        window.Poe2BrowserSolver.pruneDeadEndAttrLeaves(state.tree, state.adj, allAlloc, postProt, rootSet);
      }
      const connVis = new Set(rootSet);
      const fq = Array.from(rootSet);
      for (let h = 0; h < fq.length; h++) {
        const u = fq[h];
        for (const v of state.adj.get(u) || []) {
          if (allAlloc.has(v) && !connVis.has(v)) {
            connVis.add(v);
            fq.push(v);
          }
        }
      }
      const out = Array.from(allAlloc);
      const remOut = out.filter((x) => !connVis.has(x));
      let jCnt = 0;
      for (const id of out) {
        const nd = state.tree.nodes[id];
        if (nd && nd.kind === "jewel" && !nd.refOnly) jCnt++;
      }
      return {
        allocated: out,
        remoteAllocated: remOut,
        addedPoints: Math.max(0, out.length - initialCount),
        totalPoints: out.length,
        totalJewels: jCnt,
        baselinePoints: out.length,
        baselineJewels: jCnt,
        mode: "min_points",
        exact,
        elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      };
    };

    const terms = Array.from(extraTerms);
    if (terms.length === 0) return finalize(baseRoot, true);

    if (!customCosts && prefSet.size > 0 && window.Poe2BrowserSolver && typeof window.Poe2BrowserSolver.buildAffinityNodeCosts === "function") {
      customCosts = window.Poe2BrowserSolver.buildAffinityNodeCosts(state.tree, prefSet);
    }

    const nodeCost = (nid) => (customCosts && customCosts.has(nid) ? customCosts.get(nid) : 1000000);
    const solverOpts = {
      mustKeep: new Set([...baseRoot, ...terms]),
      rootSet,
      baseRoot,
      mustRemoteOrConnect,
      adj: state.adj,
      allowNode: (v) => allowNode(v) && !(forbidSet && forbidSet.has(v) && !baseRoot.has(v)),
      isCondOk: (v) => isMainCondSatisfied(v, plannedSet),
      nodeCost,
      edgeGeoTie: edgeGeoTieJS,
    };

    // Exact Dreyfus-Wagner DP for <= 8 non-root terminals in browser (global optimum!)
    if (window.Poe2BrowserSolver && terms.length <= 8) {
      const exactTree = window.Poe2BrowserSolver.solveExactSmallInBrowser(terms, solverOpts);
      if (exactTree) {
        window.Poe2BrowserSolver.pruneRedundantCostAware(exactTree, solverOpts.mustKeep, rootSet, state.adj, nodeCost);
        return finalize(exactTree, true);
      }
    }
    let termSeeds = terms;
    if (terms.length > 28) {
      termSeeds = [];
      const step = (terms.length - 1) / 27;
      for (let i = 0; i < 28; i++) termSeeds.push(terms[Math.round(i * step)]);
    }
    const seeds = ["__ROOT__", ...Array.from(new Set(termSeeds))];
    let bestTree = null;
    let bestScore = Infinity;

    for (const seed of seeds) {
      const inTree = new Set(seed === "__ROOT__" ? baseRoot : [seed]);
      const rem = new Set(terms.filter((t) => !inTree.has(t)));
      let needRoot = seed !== "__ROOT__";

      while (rem.size > 0 || needRoot) {
        const dist = new Map();
        const prev = new Map();
        const pq = [];
        const pushPQ = (id, d) => {
          pq.push({ id, d });
          let i = pq.length - 1;
          while (i > 0) {
            const p = (i - 1) >> 1;
            if (pq[p].d <= pq[i].d) break;
            [pq[p], pq[i]] = [pq[i], pq[p]];
            i = p;
          }
        };
        const popPQ = () => {
          const top = pq[0];
          const last = pq.pop();
          if (pq.length > 0) {
            pq[0] = last;
            let i = 0;
            while (true) {
              let l = i * 2 + 1, r = l + 1, m = i;
              if (l < pq.length && pq[l].d < pq[m].d) m = l;
              if (r < pq.length && pq[r].d < pq[m].d) m = r;
              if (m === i) break;
              [pq[i], pq[m]] = [pq[m], pq[i]];
              i = m;
            }
          }
          return top;
        };
        for (const t of inTree) {
          dist.set(t, 0);
          pushPQ(t, 0);
        }
        let hit = null;
        while (pq.length > 0) {
          const cur = popPQ();
          if (cur.d !== dist.get(cur.id)) continue;
          if (!inTree.has(cur.id) && (rem.has(cur.id) || (needRoot && baseRoot.has(cur.id)))) {
            hit = cur.id;
            break;
          }
          for (const v of state.adj.get(cur.id) || []) {
            if (!allowNode(v) || (forbidSet && forbidSet.has(v) && !baseRoot.has(v)) || !isMainCondSatisfied(v, plannedSet)) continue;
            const ptCost = inTree.has(v) || baseRoot.has(v) || mustRemoteOrConnect.has(v) ? 0 : nodeCost(v);
            const cand = cur.d + ptCost + edgeGeoTieJS(cur.id, v);
            if (!dist.has(v) || cand < dist.get(v)) {
              dist.set(v, cand);
              prev.set(v, cur.id);
              pushPQ(v, cand);
            }
          }
        }
        if (!hit) throw new Error("有偏爱天赋无法连接到起点，原加点保持不变。");
        if (rem.has(hit)) rem.delete(hit);
        if (needRoot && baseRoot.has(hit)) {
          needRoot = false;
          for (const b of baseRoot) inTree.add(b);
        }
        let cur = hit;
        while (prev.has(cur)) {
          inTree.add(cur);
          cur = prev.get(cur);
        }
        inTree.add(hit);
      }

      const mustKeep = new Set([...baseRoot, ...terms]);
      let changed = true;
      while (changed) {
        changed = false;
        const cands = Array.from(inTree)
          .filter((cand) => !mustKeep.has(cand))
          .sort((a, b) => nodeCost(b) - nodeCost(a));
        for (const cand of cands) {
          inTree.delete(cand);
          const vis = new Set(rootSet);
          const q = Array.from(rootSet);
          for (let h = 0; h < q.length; h++) {
            const u = q[h];
            for (const v of state.adj.get(u) || []) {
              if (inTree.has(v) && !vis.has(v)) {
                vis.add(v);
                q.push(v);
              }
            }
          }
          let ok = true;
          for (const mk of mustKeep) {
            if (!vis.has(mk)) {
              ok = false;
              break;
            }
          }
          if (ok) changed = true;
          else inTree.add(cand);
        }
      }

      let weightedScore = 0;
      for (const x of inTree) {
        if (!rootSet.has(x) && !mustRemoteOrConnect.has(x)) weightedScore += nodeCost(x);
      }
      if (!bestTree || weightedScore < bestScore) {
        bestScore = weightedScore;
        bestTree = inTree;
      }
    }

    if (window.Poe2BrowserSolver) {
      window.Poe2BrowserSolver.optimizeKeyPathExchange(bestTree, solverOpts);
      window.Poe2BrowserSolver.optimizeKeyVertexRelocation(bestTree, solverOpts);
      window.Poe2BrowserSolver.optimizeKeyPathExchange(bestTree, solverOpts);
      window.Poe2BrowserSolver.pruneRedundantCostAware(bestTree, solverOpts.mustKeep, rootSet, state.adj, nodeCost);
    }

    return finalize(bestTree, terms.length <= 2);
  }

  function solveMaxJewelsInBrowser(req) {
    const t0 = performance.now();
    const cls = state.classById.get(req.classId);
    if (!cls) throw new Error("Invalid class");
    const sNode = cls.startNode;
    const rootSet = new Set([sNode, ...(req.extraStartNodes || []).filter((es) => state.startNodeSet.has(es))]);
    const maxExtra = Math.max(1, Math.min(7, Number(req.maxExtraPerJewel) || 5));
    const variation = Number(req.variation) || 0;
    const allowNode = (nid) => {
      const n = state.tree.nodes[nid];
      if (!n || n.refOnly) return false;
      if (!rootSet.has(nid) && state.startNodeSet.has(nid)) return false;
      if (n.oracle && !req.allowOracle) return false;
      return true;
    };

    const anchorSet = new Set();
    for (const p of req.preferred || []) {
      if (!rootSet.has(p) && allowNode(p)) anchorSet.add(p);
    }
    for (const rs of req.requiredSockets || []) {
      if (!rootSet.has(rs) && allowNode(rs)) anchorSet.add(rs);
    }
    if (anchorSet.size === 0) {
      for (const a of req.allocated || []) {
        const n = state.tree.nodes[a];
        if (n && !rootSet.has(a) && allowNode(a) && (n.kind === "keystone" || n.kind === "notable" || n.kind === "jewel")) {
          anchorSet.add(a);
        }
      }
    }
    const ancQ = Array.from(anchorSet);
    for (let h = 0; h < ancQ.length; h++) {
      const nd = state.tree.nodes[ancQ[h]];
      if (nd && nd.unlock && !nd.unlock.asc && nd.unlock.nodes) {
        for (const rawG of nd.unlock.nodes) {
          const g = String(rawG);
          if (!rootSet.has(g) && allowNode(g) && !anchorSet.has(g)) {
            anchorSet.add(g);
            ancQ.push(g);
          }
        }
      }
    }
    const anchors = Array.from(anchorSet).sort();
    const allowMaxJ = (nid) => allowNode(nid) && isMainCondSatisfied(nid, anchorSet);

    const baseReq = {
      classId: req.classId,
      allowOracle: req.allowOracle,
      extraStartNodes: req.extraStartNodes,
      keepAllocated: false,
      preferred: anchors,
      remoteEligible: req.remoteEligible,
      requiredSockets: req.requiredSockets,
    };
    const baseRes = solveCoreInBrowser(baseReq, null);
    const pointCap = Number(req.pointCap) || state.tree.maxPoints || 123;
    if (baseRes.totalPoints > pointCap) throw new Error(`寻孔基线需要 ${baseRes.totalPoints} 点，超出预算 ${pointCap} 点`);

    const baseJewelsSet = new Set(
      baseRes.allocated.filter((id) => {
        const n = state.tree.nodes[id];
        return n && n.kind === "jewel" && !n.refOnly;
      })
    );
    const baseTravelSet = new Set(
      baseRes.allocated.filter((id) => !rootSet.has(id) && !anchorSet.has(id))
    );

    const allSockets = [];
    for (const nid in state.tree.nodes) {
      const n = state.tree.nodes[nid];
      if (n && n.kind === "jewel" && allowMaxJ(nid)) allSockets.push(nid);
    }
    allSockets.sort();
    const jewelTieCosts = new Map();
    for (const sid of allSockets) jewelTieCosts.set(sid, 996000);

    const jewelDist = new Map();
    const bq = [];
    for (const sid of allSockets) {
      jewelDist.set(sid, 0);
      bq.push(sid);
    }
    for (let h = 0; h < bq.length; h++) {
      const u = bq[h];
      const du = jewelDist.get(u);
      if (du >= 7) continue;
      for (const v of state.adj.get(u) || []) {
        if (allowMaxJ(v) && !jewelDist.has(v)) {
          jewelDist.set(v, du + 1);
          bq.push(v);
        }
      }
    }

    const multiBFS = (seeds, maxHop) => {
      const dMap = new Map();
      const pMap = new Map();
      const q = Array.from(seeds).sort();
      for (const s of q) dMap.set(s, 0);
      for (let h = 0; h < q.length; h++) {
        const u = q[h];
        const du = dMap.get(u);
        if (maxHop > 0 && du >= maxHop) continue;
        for (const v of state.adj.get(u) || []) {
          if (allowMaxJ(v) && !dMap.has(v)) {
            dMap.set(v, du + 1);
            pMap.set(v, u);
            q.push(v);
          }
        }
      }
      return { dMap, pMap };
    };

    const sockDist = new Map();
    const sockPrev = new Map();
    const sockNear = new Map();
    for (const sid of allSockets) {
      const { dMap, pMap } = multiBFS([sid], 14);
      sockDist.set(sid, dMap);
      sockPrev.set(sid, pMap);
      sockNear.set(sid, Array.from(dMap.keys()));
    }

    const makeCosts = (profile) => {
      if (profile === 0) return null;
      const m = new Map();
      const jMult = [0.11, 0.33, 0.50, 0.64, 0.77, 0.87, 0.94, 0.98];
      for (const nid in state.tree.nodes) {
        const n = state.tree.nodes[nid];
        if (!n || n.refOnly) continue;
        const rad = Math.hypot(n.x, n.y);
        let cf = 1.0;
        if (profile === 1) {
          if (rad < 5100) cf = 1.75;
          else if (rad >= 5300) cf = 0.78;
        } else if (profile === 2) {
          if (rad < 5100) cf = 1.75;
          else if (rad >= 5300) cf = 0.78;
          if (baseTravelSet.has(nid)) cf *= 2.25;
        } else if (profile === 3) {
          if (rad < 5400) cf = 2.10;
          else if (rad < 7200) cf = 1.25;
          else cf = 0.68;
          if (baseTravelSet.has(nid)) cf *= 2.10;
        } else if (profile === 4) {
          if (rad < 5200) cf = 1.85;
          else if (rad >= 5400) cf = 0.76;
          if (baseTravelSet.has(nid)) cf *= 1.90;
          const sec = (Math.floor((Math.atan2(n.y, n.x) + Math.PI) / (Math.PI / 3)) + variation + 1) % 6;
          cf *= sec % 2 === 0 ? 0.74 : 1.38;
        }
        if (jewelDist.has(nid)) cf *= jMult[jewelDist.get(nid)];
        if (variation > 0 && profile !== 4) {
          const sec = (Math.floor((Math.atan2(n.y, n.x) + Math.PI) / (Math.PI / 3)) + variation + profile) % 6;
          if (sec % 3 === 0) cf *= 0.88;
          else if (sec % 3 === 1) cf *= 1.12;
        }
        const c = Math.max(95000, Math.min(3600000, Math.round(cf * 1000000)));
        if (c !== 1000000) m.set(nid, c);
      }
      return m;
    };

    const harvestHop = Math.max(5, maxExtra + 1);

    const augmentAndTighten = (initRes, varShift) => {
      const remSet = new Set(initRes.remoteAllocated || []);
      let connTree = new Set(rootSet);
      for (const a of initRes.allocated) if (!remSet.has(a)) connTree.add(a);
      let curTotalPts = initRes.allocated.length;

      for (let iter = 0; iter < 36; iter++) {
        const remBudget = pointCap - curTotalPts;
        if (remBudget < 0) break;
        const candidates = [];
        const { dMap: dT, pMap: pT } = multiBFS(connTree, harvestHop * 2);

        for (const sid of allSockets) {
          if (connTree.has(sid) || !dT.has(sid)) continue;
          const h = dT.get(sid);
          if (h <= 0 || h > harvestHop || h > remBudget) continue;
          const nt = new Set(connTree);
          let effPts = 0;
          for (let cur = sid; cur && !connTree.has(cur); cur = pT.get(cur)) {
            nt.add(cur);
            if (!remSet.has(cur)) effPts++;
          }
          if (effPts <= harvestHop && effPts <= remBudget) {
            candidates.push({
              sockets: [sid],
              newTree: nt,
              ratioKey: (effPts * 1000000 + edgeGeoTieJS(sNode, sid)) * 2,
            });
          }
        }

        for (let i = 0; i < allSockets.length; i++) {
          const s1 = allSockets[i];
          if (connTree.has(s1)) continue;
          const ds1 = sockDist.get(s1);
          const ps1 = sockPrev.get(s1);
          for (const w of sockNear.get(s1)) {
            if (!dT.has(w) || dT.get(w) + ds1.get(w) > maxExtra * 2) continue;
            for (let j = i + 1; j < allSockets.length; j++) {
              const s2 = allSockets[j];
              if (connTree.has(s2)) continue;
              const ds2 = sockDist.get(s2);
              if (!ds2.has(w) || dT.get(w) + ds1.get(w) + ds2.get(w) > maxExtra * 2) continue;
              const nt = new Set(connTree);
              for (let cur = w; cur && !connTree.has(cur); cur = pT.get(cur)) nt.add(cur);
              for (let cur = w; cur; cur = ps1.get(cur)) {
                nt.add(cur);
                if (cur === s1) break;
              }
              const ps2 = sockPrev.get(s2);
              for (let cur = w; cur; cur = ps2.get(cur)) {
                nt.add(cur);
                if (cur === s2) break;
              }
              let effPts = 0;
              for (const k of nt) if (!connTree.has(k) && !remSet.has(k)) effPts++;
              if (effPts > 0 && effPts <= maxExtra * 2 && effPts <= remBudget) {
                candidates.push({
                  sockets: [s1, s2],
                  newTree: nt,
                  ratioKey: effPts * 1000000 + edgeGeoTieJS(s1, s2),
                });
              }
            }
          }
        }

        // Exact 3-terminal Steiner trunk-segment rerouting
        const special = new Set(rootSet);
        for (const a of anchors) if (connTree.has(a)) special.add(a);
        for (const sid of allSockets) if (connTree.has(sid)) special.add(sid);
        const tAdj = new Map();
        for (const u of connTree) {
          const nbs = (state.adj.get(u) || []).filter((v) => connTree.has(v));
          tAdj.set(u, nbs);
          if (nbs.length !== 2) special.add(u);
        }
        const visEdge = new Set();
        for (const u of Array.from(special).sort()) {
          for (const nb of tAdj.get(u) || []) {
            const ek = pairKey(u, nb);
            if (visEdge.has(ek)) continue;
            visEdge.add(ek);
            const internal = new Set();
            let prevU = u, cur = nb, valid = true;
            while (!special.has(cur)) {
              internal.add(cur);
              const nxt = (tAdj.get(cur) || []).find((w) => w !== prevU);
              if (!nxt) { valid = false; break; }
              visEdge.add(pairKey(cur, nxt));
              prevU = cur;
              cur = nxt;
            }
            if (!valid || internal.size < 1) continue;
            const remTree = new Set(Array.from(connTree).filter((k) => !internal.has(k)));
            const compA = new Set([u]);
            const cq = [u];
            for (let h = 0; h < cq.length; h++) {
              for (const y of state.adj.get(cq[h]) || []) {
                if (remTree.has(y) && !compA.has(y)) {
                  compA.add(y);
                  cq.push(y);
                }
              }
            }
            const compB = new Set(Array.from(remTree).filter((k) => !compA.has(k)));
            if (compB.size === 0) continue;
            const savedL = internal.size;
            const hopCap = savedL + maxExtra + 3;
            const { dMap: dA, pMap: pA } = multiBFS(compA, hopCap);
            const { dMap: dB, pMap: pB } = multiBFS(compB, hopCap);
            for (const sid of allSockets) {
              if (connTree.has(sid)) continue;
              const ds = sockDist.get(sid);
              const ps = sockPrev.get(sid);
              let bestVal = 999999, bestW = null;
              for (const w of sockNear.get(sid)) {
                if (!dA.has(w) || !dB.has(w)) continue;
                const val = dA.get(w) + dB.get(w) + ds.get(w) - 1 - savedL;
                if (val < bestVal) { bestVal = val; bestW = w; }
              }
              if (!bestW || bestVal > maxExtra + 2) continue;
              const nt = new Set(remTree);
              for (let x = bestW; x && !compA.has(x); x = pA.get(x)) nt.add(x);
              for (let x = bestW; x && !compB.has(x); x = pB.get(x)) nt.add(x);
              for (let x = bestW; x; x = ps.get(x)) { nt.add(x); if (x === sid) break; }
              let newPts = 0, oldPts = 0;
              for (const k of nt) if (!rootSet.has(k) && !remSet.has(k)) newPts++;
              for (const k of connTree) if (!rootSet.has(k) && !remSet.has(k)) oldPts++;
              let netPts = newPts - oldPts;
              if (netPts <= maxExtra && netPts <= remBudget) {
                if (netPts < 0) netPts = 0;
                candidates.push({
                  sockets: [sid],
                  newTree: nt,
                  ratioKey: (netPts * 1000000 + edgeGeoTieJS(u, sid)) * 2,
                });
              }
            }
          }
        }

        if (candidates.length === 0) break;
        candidates.sort((a, b) => a.ratioKey - b.ratioKey || a.sockets[0].localeCompare(b.sockets[0]));
        let pickIdx = 0;
        if (varShift > 0 && candidates.length > 1) {
          let tieCnt = 1;
          while (tieCnt < candidates.length && candidates[tieCnt].ratioKey - candidates[0].ratioKey <= 2050000) tieCnt++;
          pickIdx = varShift % tieCnt;
        }
        connTree = candidates[pickIdx].newTree;
        let connPts = 0;
        for (const k of connTree) if (!rootSet.has(k) && !remSet.has(k)) connPts++;
        curTotalPts = connPts + remSet.size;
      }

      const keptBaseSockets = new Set();
      const extraSockets = new Set();
      for (const k of connTree) {
        const n = state.tree.nodes[k];
        if (n && n.kind === "jewel" && !n.refOnly && !anchorSet.has(k)) {
          if (baseJewelsSet.has(k)) keptBaseSockets.add(k);
          else extraSockets.add(k);
        }
      }
      const solveForExtras = (extras) =>
        solveCoreInBrowser(
          {
            classId: req.classId,
            allowOracle: req.allowOracle,
            extraStartNodes: req.extraStartNodes,
            keepAllocated: false,
            preferred: Array.from(new Set([...anchors, ...keptBaseSockets, ...extras])),
            remoteEligible: req.remoteEligible,
            requiredSockets: req.requiredSockets,
          },
          jewelTieCosts
        );

      const peelSubtree = (srcSet, keepSet) => {
        const parent = new Map();
        const order = [];
        for (const r of rootSet) {
          parent.set(r, "");
          order.push(r);
        }
        for (let h = 0; h < order.length; h++) {
          const u = order[h];
          for (const v of state.adj.get(u) || []) {
            if (srcSet.has(v) && !parent.has(v)) {
              parent.set(v, u);
              order.push(v);
            }
          }
        }
        const need = new Set(rootSet);
        for (const k of keepSet) if (parent.has(k)) need.add(k);
        for (let i = order.length - 1; i >= 0; i--) {
          const u = order[i];
          const pu = parent.get(u);
          if (need.has(u) && pu) need.add(pu);
        }
        return need;
      };

      const buildKeep = (extras, skip) => {
        const kp = new Set(rootSet);
        for (const a of anchors) if (!remSet.has(a)) kp.add(a);
        for (const b of baseJewelsSet) if (!remSet.has(b)) kp.add(b);
        for (const s of extras) if (s !== skip && !remSet.has(s)) kp.add(s);
        return kp;
      };

      const pruneFast = (treeSet) => {
        let pruned = false;
        let cur = peelSubtree(treeSet, buildKeep(extraSockets, ""));
        while (extraSockets.size > 0) {
          let nonRootCnt = 0;
          for (const k of cur) if (!rootSet.has(k)) nonRootCnt++;
          const curPts = nonRootCnt + remSet.size;
          let jCnt = 0;
          for (const k of cur) {
            const nd = state.tree.nodes[k];
            if (nd && nd.kind === "jewel" && !nd.refOnly) jCnt++;
          }
          const addedJwls = jCnt - baseJewelsSet.size;
          const addedPts = curPts - baseRes.totalPoints;
          if (curPts <= pointCap && (addedJwls <= 0 || addedPts <= addedJwls * maxExtra)) break;
          let worst = null, bestSaved = -999999, bestNext = null;
          for (const s of Array.from(extraSockets).sort()) {
            const sub = peelSubtree(cur, buildKeep(extraSockets, s));
            const saved = cur.size - sub.size;
            if (saved > bestSaved) { bestSaved = saved; worst = s; bestNext = sub; }
          }
          if (!worst) break;
          extraSockets.delete(worst);
          cur = bestNext;
          pruned = true;
        }
        return pruned;
      };

      pruneFast(connTree);
      let tightRes = solveForExtras(extraSockets);
      if (
        extraSockets.size > 0 &&
        (tightRes.totalPoints > pointCap ||
          (tightRes.totalJewels > baseJewelsSet.size &&
            tightRes.totalPoints - baseRes.totalPoints > (tightRes.totalJewels - baseJewelsSet.size) * maxExtra))
      ) {
        const tConn = new Set(rootSet);
        const tRem = new Set(tightRes.remoteAllocated || []);
        for (const a of tightRes.allocated) if (!tRem.has(a)) tConn.add(a);
        if (pruneFast(tConn)) tightRes = solveForExtras(extraSockets);
      }

      // Post-tighten multi-hop harvest & at-cap expensive-for-cheap socket upgrade (up to 6 rounds)
      for (let polish = 0; polish < 6; polish++) {
        const tSet = new Set(rootSet);
        const tRem = new Set(tightRes.remoteAllocated || []);
        for (const a of tightRes.allocated) if (!tRem.has(a)) tSet.add(a);
        const curJwls = tightRes.totalJewels;
        const remB = pointCap - tightRes.totalPoints;
        const { dMap: dPost } = multiBFS(tSet, harvestHop);

        let bestAdd = "", bestH = 999;
        for (const sid of allSockets) {
          if (tSet.has(sid) || !dPost.has(sid)) continue;
          const h = dPost.get(sid);
          if (h >= 1 && h <= harvestHop && h <= remB) {
            const newAddedJwls = curJwls + 1 - baseJewelsSet.size;
            const newAddedPts = tightRes.totalPoints + h - baseRes.totalPoints;
            if ((newAddedJwls <= 0 || newAddedPts <= newAddedJwls * maxExtra) && h < bestH) {
              bestH = h;
              bestAdd = sid;
            }
          }
        }
        if (bestAdd) {
          extraSockets.add(bestAdd);
          const trNext = solveForExtras(extraSockets);
          if (
            trNext.totalPoints <= pointCap &&
            trNext.totalJewels > curJwls &&
            (trNext.totalJewels <= baseJewelsSet.size ||
              trNext.totalPoints - baseRes.totalPoints <= (trNext.totalJewels - baseJewelsSet.size) * maxExtra)
          ) {
            tightRes = trNext;
            continue;
          }
          extraSockets.delete(bestAdd);
        }

        if (extraSockets.size > 0) {
          const cheapSocks = allSockets
            .filter((sid) => !tSet.has(sid) && dPost.has(sid) && dPost.get(sid) >= 1 && dPost.get(sid) <= 3)
            .sort((a, b) => dPost.get(a) - dPost.get(b) || a.localeCompare(b));
          if (cheapSocks.length > 0) {
            const curPeel = peelSubtree(tSet, buildKeep(extraSockets, ""));
            let worstS = "", bestSaved = 0;
            for (const s of extraSockets) {
              const sub = peelSubtree(curPeel, buildKeep(extraSockets, s));
              const sv = curPeel.size - sub.size;
              if (sv > bestSaved || (sv === bestSaved && s > worstS)) {
                bestSaved = sv;
                worstS = s;
              }
            }
            if (worstS && bestSaved >= 3) {
              let swapped = false;
              if (cheapSocks.length >= 2 && dPost.get(cheapSocks[0]) + dPost.get(cheapSocks[1]) <= bestSaved + remB) {
                const [s1, s2] = [cheapSocks[0], cheapSocks[1]];
                extraSockets.delete(worstS);
                extraSockets.add(s1);
                extraSockets.add(s2);
                const trSwap = solveForExtras(extraSockets);
                if (
                  trSwap.totalPoints <= pointCap &&
                  trSwap.totalJewels > curJwls &&
                  (trSwap.totalJewels <= baseJewelsSet.size ||
                    trSwap.totalPoints - baseRes.totalPoints <= (trSwap.totalJewels - baseJewelsSet.size) * maxExtra)
                ) {
                  tightRes = trSwap;
                  swapped = true;
                } else {
                  extraSockets.delete(s1);
                  extraSockets.delete(s2);
                  extraSockets.add(worstS);
                }
              }
              if (!swapped && dPost.get(cheapSocks[0]) <= bestSaved - 2) {
                const s1 = cheapSocks[0];
                extraSockets.delete(worstS);
                extraSockets.add(s1);
                const trSwap = solveForExtras(extraSockets);
                if (trSwap.totalPoints <= tightRes.totalPoints - 2 && trSwap.totalJewels >= curJwls) {
                  tightRes = trSwap;
                  swapped = true;
                } else {
                  extraSockets.delete(s1);
                  extraSockets.add(worstS);
                }
              }
              if (swapped) continue;
            }
          }
        }
        break;
      }
      return tightRes;
    };

    const pool = [];
    const seenSig = new Map();
    for (let prof = 0; prof < 5; prof++) {
      const trunk = prof === 0 ? baseRes : solveCoreInBrowser(baseReq, makeCosts(prof));
      const cand = augmentAndTighten(trunk, prof);
      if (cand.totalPoints > pointCap) continue;
      const sList = cand.allocated
        .filter((id) => {
          const nd = state.tree.nodes[id];
          return nd && nd.kind === "jewel" && !nd.refOnly;
        })
        .sort();
      let shared = 0;
      for (const a of cand.allocated) if (baseTravelSet.has(a)) shared++;
      const sig = sList.join(",");
      const entry = { res: cand, jewels: cand.totalJewels, points: cand.totalPoints, shared, sig };
      if (seenSig.has(sig)) {
        const idx = seenSig.get(sig);
        if (entry.points < pool[idx].points || (entry.points === pool[idx].points && entry.shared < pool[idx].shared)) {
          pool[idx] = entry;
        }
      } else {
        seenSig.set(sig, pool.length);
        pool.push(entry);
      }
    }

    let bestFinal = baseRes;
    if (pool.length > 0) {
      pool.sort((a, b) => b.jewels - a.jewels || a.points - b.points || a.shared - b.shared);
      const gainedPool = pool.filter((e) => e.jewels > baseJewelsSet.size);
      if (gainedPool.length > 0) {
        bestFinal = gainedPool[variation > 0 ? variation % gainedPool.length : 0].res;
      } else {
        bestFinal = pool[0].res;
      }
    }
    const gained = bestFinal.allocated
      .filter((id) => {
        const n = state.tree.nodes[id];
        return n && n.kind === "jewel" && !n.refOnly && !baseJewelsSet.has(id);
      })
      .sort();

    return {
      allocated: bestFinal.allocated,
      remoteAllocated: bestFinal.remoteAllocated,
      addedPoints: bestFinal.totalPoints - baseRes.totalPoints,
      totalPoints: bestFinal.totalPoints,
      exact: false, // The socket search is heuristic.
      mode: "max_jewels",
      baselinePoints: baseRes.totalPoints,
      baselineJewels: baseJewelsSet.size,
      totalJewels: bestFinal.totalJewels,
      gainedJewels: gained,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  }

  function validateSolveRequest(req) {
    if (req.mode && !["min_points","max_jewels"].includes(req.mode)) throw new Error("无效的求解模式");
    for (const key of ["pointCap","weaponSetBudget","maxExtraPerJewel","variation"]) {
      if (req[key] != null && (!Number.isInteger(req[key]) || req[key] < 0)) throw new Error("无效参数 " + key);
    }
    if (![0,2,3].includes(req.maxWeaponSets ?? 0)) throw new Error("武器组数量应为 2 或 3");
    const valid = id => {
      const n = state.tree.nodes[id];
      return n && !n.refOnly && !state.startNodeSet.has(id) && (!n.oracle || req.allowOracle);
    };
    for (const id of req.requiredSockets || []) {
      if (!valid(id) || state.tree.nodes[id].kind !== "jewel") throw new Error("无效的必选珠宝孔 " + id);
    }
    for (const id of req.extraStartNodes || []) {
      if (!state.startNodeSet.has(id)) throw new Error("无效的额外起点 " + id);
    }
    for (const groups of [req.weaponSetPreferred,req.weaponSets]) {
      for (const [k, list] of Object.entries(groups || {})) {
        if (!["1","2","3"].includes(k) || (k === "3" && req.maxWeaponSets === 2 && list?.length)) {
          throw new Error("不可用的武器组 " + k);
        }
        for (const id of list || []) if (!valid(id)) throw new Error("无效的武器组节点 " + id);
      }
    }
  }

  function solveInBrowser(req) {
    validateSolveRequest(req);
    const cap = Number(req.pointCap) || state.tree.maxPoints || 123;
    const res = solveRouteInBrowser(req);
    const used = res.effectivePoints ?? res.totalPoints;
    if (used > cap) throw new Error(`路线需要 ${used} 点，超出预算 ${cap} 点`);
    return res;
  }

  function solveRouteInBrowser(req) {
    if (window.Poe2WeaponSets && window.Poe2WeaponSets.hasWeaponSetTargets(req)) {
      return window.Poe2WeaponSets.solveWeaponSetsInBrowser(req, {
        tree: state.tree,
        adj: state.adj,
        classById: state.classById,
        startNodeSet: state.startNodeSet,
        edgeGeoTie: edgeGeoTieJS,
        solveCore: (subReq, fb, customCosts) => solveCoreInBrowser(subReq, customCosts || null, fb || null),
        solveMaxJewels: (subReq) => solveMaxJewelsInBrowser(subReq),
      });
    }
    if (req.mode === "max_jewels") return solveMaxJewelsInBrowser(req);
    return solveCoreInBrowser(req, null);
  }

  // ==================== Undo / Redo History ====================
  function serializeJewelsArray() {
    const out = [];
    for (const j of state.currentPlan.activeJewels.values()) {
      out.push({ nodeId: j.nodeId, mode: j.mode, color: j.color, visible: j.visible !== false });
    }
    return out;
  }

  function cloneWeaponSetRecord(rec) {
    return {
      "1": Array.isArray(rec?.["1"]) ? rec["1"].slice() : [],
      "2": Array.isArray(rec?.["2"]) ? rec["2"].slice() : [],
      "3": Array.isArray(rec?.["3"]) ? rec["3"].slice() : [],
    };
  }

  function snapshotPlanState() {
    return {
      requiredSockets: Array.from(state.currentPlan.requiredSockets || []),
      classId: state.currentPlan.classId,
      ascId: state.currentPlan.ascId,
      allowOracle: state.currentPlan.allowOracle,
      baryanic: state.currentPlan.baryanic,
      allocated: Array.from(state.currentPlan.allocated),
      remoteOrigins: Array.from(state.currentPlan.remoteOrigins),
      solverContext: state.currentPlan.solverContext,
      ascAllocated: Array.from(state.currentPlan.ascAllocated),
      preferred: Array.from(state.currentPlan.preferred),
      weaponSets: cloneWeaponSetRecord(state.currentPlan.weaponSets),
      weaponSetPreferred: cloneWeaponSetRecord(state.currentPlan.weaponSetPreferred),
      choices: Object.assign({}, state.currentPlan.choices),
      activeJewels: serializeJewelsArray(),
      anointedNodeId: state.currentPlan.anointedNodeId || "",
    };
  }

  function pushUndo() {
    state.undoStack.push(snapshotPlanState());
    if (state.undoStack.length > 80) state.undoStack.shift();
    state.redoStack.length = 0;
    updateHistoryButtons();
  }

  function applySnapshot(snap) {
    state.currentPlan.classId = snap.classId;
    state.currentPlan.ascId = snap.ascId || "";
    state.currentPlan.allowOracle = !!snap.allowOracle;
    state.currentPlan.baryanic = !!snap.baryanic;
    state.currentPlan.allocated = new Set(snap.allocated || []);
    state.currentPlan.remoteOrigins = new Set(snap.remoteOrigins || []);
    state.currentPlan.solverContext = snap.solverContext;
    state.currentPlan.requiredSockets = new Set(snap.requiredSockets || []);
    state.currentPlan.ascAllocated = new Set(snap.ascAllocated || []);
    state.currentPlan.preferred = new Set(snap.preferred || []);
    state.currentPlan.weaponSets = cloneWeaponSetRecord(snap.weaponSets);
    state.currentPlan.weaponSetPreferred = cloneWeaponSetRecord(snap.weaponSetPreferred);
    state.currentPlan.choices = Object.assign({}, snap.choices || {});
    state.currentPlan.activeJewels = new Map();
    for (const j of snap.activeJewels || []) {
      const mode = normalizeJewelMode(j.mode);
      if (JEWEL_MODES[mode]) {
        state.currentPlan.activeJewels.set(j.nodeId, Object.assign({}, j, { mode }));
      }
    }
    state.currentPlan.anointedNodeId = snap.anointedNodeId || "";
    state.dirty = true;
    reconcileAllocations();
    recomputeSearch();
    refreshAllUI();
  }

  function undo() {
    if (state.undoStack.length === 0) return;
    state.redoStack.push(snapshotPlanState());
    const snap = state.undoStack.pop();
    applySnapshot(snap);
    updateHistoryButtons();
  }

  function redo() {
    if (state.redoStack.length === 0) return;
    state.undoStack.push(snapshotPlanState());
    const snap = state.redoStack.pop();
    applySnapshot(snap);
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    document.getElementById("btnUndo").disabled = state.undoStack.length === 0;
    document.getElementById("btnRedo").disabled = state.redoStack.length === 0;
  }

  // ==================== Stat Aggregation & Category Keyword Highlighting ====================
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightStatHtml(text) {
    if (!state.prefs.showCategoryIcons) return escapeHtml(text);
    const dl = dataLangKey();
    const pairs = [];
    for (const cat of state.tree.categories) {
      const kws = cat.keywords[dl] || cat.keywords.tw || [];
      for (const kw of kws) {
        if (kw && kw.length >= 2) pairs.push({ kw, color: cat.color });
      }
    }
    pairs.sort((a, b) => b.kw.length - a.kw.length);

    const used = new Uint8Array(text.length);
    const spans = [];
    const lowerText = text.toLowerCase();
    for (const { kw, color } of pairs) {
      const lkw = kw.toLowerCase();
      let pos = 0;
      while (true) {
        const idx = lowerText.indexOf(lkw, pos);
        if (idx === -1) break;
        pos = idx + lkw.length;
        let overlap = false;
        for (let i = idx; i < idx + lkw.length; i++) {
          if (used[i]) {
            overlap = true;
            break;
          }
        }
        if (!overlap) {
          for (let i = idx; i < idx + lkw.length; i++) used[i] = 1;
          spans.push({ start: idx, end: idx + lkw.length, color });
        }
      }
    }
    if (spans.length === 0) return escapeHtml(text);
    spans.sort((a, b) => a.start - b.start);
    let html = "";
    let cur = 0;
    for (const sp of spans) {
      if (sp.start > cur) html += escapeHtml(text.slice(cur, sp.start));
      html += `<span style="color:${sp.color};font-weight:600">${escapeHtml(text.slice(sp.start, sp.end))}</span>`;
      cur = sp.end;
    }
    if (cur < text.length) html += escapeHtml(text.slice(cur));
    return html;
  }

  function aggregateEffects() {
    const groups = new Map();
    const cls = getActiveClass();
    let str = cls ? cls.base[0] : 0;
    let dex = cls ? cls.base[1] : 0;
    let intel = cls ? cls.base[2] : 0;
    let jewels = 0;

    const activeWsList =
      state.activeWeaponSet && state.currentPlan.weaponSets && Array.isArray(state.currentPlan.weaponSets[state.activeWeaponSet])
        ? state.currentPlan.weaponSets[state.activeWeaponSet]
        : [];
    const allAllocIds = [
      ...Array.from(state.currentPlan.allocated),
      ...activeWsList.filter((id) => !state.currentPlan.allocated.has(id)),
      ...Array.from(state.currentPlan.ascAllocated),
    ];
    const anId = state.currentPlan.anointedNodeId;
    if (anId && !state.currentPlan.allocated.has(anId) && state.tree.nodes[anId]) {
      allAllocIds.push(anId);
    }

    for (const nid of allAllocIds) {
      const isAsc = !!(state.tree.ascNodes && state.tree.ascNodes[nid]);
      const isFreeAnoint = nid === anId && !state.currentPlan.allocated.has(nid);
      if (!isAsc && !isFreeAnoint && !isNodeAllocatable(nid)) continue;
      const nv = resolveNodeView(nid);
      if (!nv) continue;
      if (nv.kind === "jewel") jewels++;

      if (nv.attr && !state.currentPlan.choices[nid]) {
        state.currentPlan.choices[nid] = defaultAttrForClass(state.currentPlan.classId);
      }
      const nvFinal = nv.attr ? resolveNodeView(nid) : nv;
      const rawBase = rawNodeById(nid);
      const statLines = rawBase && nv.attr
        ? nvFinal.stats
        : (rawBase ? (rawBase.stats[dataLangKey()] || rawBase.stats.tw || []) : nvFinal.stats);

      // Use resolved override stats when overridden
      const useLines = nvFinal.stats;

      for (let li = 0; li < useLines.length; li++) {
        const line = useLines[li];
        const rawLine = statLines[li] || line;
        const numMatch = rawLine.match(/\+\s*(\d+)/);
        if (numMatch) {
          const val = parseInt(numMatch[1], 10);
          if (/全能力|所有属性|all Attributes/i.test(rawLine) && !/需求|Requirement/i.test(rawLine)) {
            str += val;
            dex += val;
            intel += val;
          } else if (/力量|Strength/i.test(rawLine) && !/需求|Requirement/i.test(rawLine)) {
            str += val;
          } else if (/敏捷|Dexterity/i.test(rawLine) && !/需求|Requirement/i.test(rawLine)) {
            dex += val;
          } else if (/智慧|Intelligence/i.test(rawLine) && !/需求|Requirement/i.test(rawLine)) {
            intel += val;
          }
        }

        const cleanLine = isBilingual() ? line.split("  [")[0] : line;
        const nums = [];
        const tpl = cleanLine.replace(/[+-]?\d+(?:\.\d+)?/g, (m) => {
          nums.push(parseFloat(m));
          return m.startsWith("+") ? "+#" : "#";
        });
        if (nums.length > 0 && nums.length <= 2) {
          const entry = groups.get(tpl);
          if (!entry) {
            groups.set(tpl, {
              tpl,
              sums: nums.slice(),
              isFloat: nums.map((x) => !Number.isInteger(x)),
              count: 1,
              rawSample: cleanLine,
              nodeIds: [nid],
            });
          } else {
            for (let i = 0; i < nums.length; i++) entry.sums[i] += nums[i];
            entry.count++;
            entry.nodeIds.push(nid);
          }
        } else {
          const key = "RAW::" + cleanLine;
          const entry = groups.get(key);
          if (!entry) {
            groups.set(key, { tpl: null, count: 1, rawSample: cleanLine, nodeIds: [nid] });
          } else {
            entry.count++;
            entry.nodeIds.push(nid);
          }
        }
      }
    }

    const rows = [];
    for (const g of groups.values()) {
      let text = g.rawSample;
      if (g.tpl && g.count > 1) {
        let idx = 0;
        text = g.tpl.replace(/\+#|#/g, (tok) => {
          const v = g.sums[idx];
          const formatted = g.isFloat[idx] ? Number(v.toFixed(2)) : Math.round(v);
          idx++;
          if (tok === "+#" && formatted >= 0) return "+" + formatted;
          return String(formatted);
        });
      }
      rows.push({ text, count: g.count, nodeIds: g.nodeIds });
    }

    const filtering = isEffectFilteringActive();
    rows.sort((a, b) => {
      if (filtering) {
        const ma = effectMatchesActiveFilter(a);
        const mb = effectMatchesActiveFilter(b);
        if (ma !== mb) return ma ? -1 : 1;
      }
      return b.count - a.count || a.text.localeCompare(b.text);
    });

    return { rows, str, dex, intel, jewels };
  }

  function isFilteringActive() {
    return state.searchQuery.length > 0 || state.selectedCategories.size > 0;
  }

  function isEffectFilteringActive() {
    if (state.searchQuery.length > 0) return true;
    for (const cid of state.selectedCategories) {
      if (cid !== "jewel" && cid !== "keystone") return true;
    }
    return false;
  }

  function effectMatchesActiveFilter(effRow) {
    if (!isEffectFilteringActive()) return true;
    const q = state.searchQuery.toLowerCase();
    if (q && effRow.text.toLowerCase().includes(q)) return true;
    for (const nid of effRow.nodeIds) {
      if (state.matchedSet.has(nid)) return true;
    }
    return false;
  }

  // ==================== Search & Category Filtering ====================
  function recomputeSearch() {
    const q = state.searchQuery.trim().toLowerCase();
    const cats = state.selectedCategories;
    state.matchedNodes = [];
    state.matchedSet.clear();

    if (!q && cats.size === 0) {
      state.activeResultIdx = -1;
      updateSearchControlsUI();
      requestDraw();
      return;
    }

    for (const nid of Object.keys(state.tree.nodes)) {
      const base = state.tree.nodes[nid];
      if (!base || base.kind === "start") continue;
      if (base.oracle && !(isOracleActive() || state.flags.previewOracleOverlay)) continue;

      if (cats.size > 0) {
        const nCats = state.tree.nodeCategories[nid] || [];
        let hitCat = false;
        for (const c of cats) {
          if (nCats.includes(c)) {
            hitCat = true;
            break;
          }
        }
        if (!hitCat) continue;
      }

      if (q) {
        const nv = resolveNodeView(nid);
        const recTxt = base.recipe ? formatAnointRecipeText(base.recipe) : "";
        const hay = (
          (base.code || "") +
          "\n" +
          nv.name +
          "\n" +
          nv.stats.join("\n") +
          "\n" +
          recTxt +
          "\n" +
          (base.name.tw || "") +
          "\n" +
          (base.name.cn || "") +
          "\n" +
          (base.name.en || "") +
          "\n" +
          (base.stats.cn || []).join("\n") +
          "\n" +
          (base.stats.en || []).join("\n")
        ).toLowerCase();
        if (!hay.includes(q)) continue;
      }

      state.matchedNodes.push(nid);
      state.matchedSet.add(nid);
    }

    // Also search active Ascendancy nodes (and their variantEffects!) when keyword q is provided
    const activeAsc = getActiveAsc();
    if (q && cats.size === 0 && activeAsc && state.tree.ascNodes) {
      for (const aid of state.ascNodesByBase.get(activeAsc.baseAscId) || []) {
        const abase = state.tree.ascNodes[aid];
        if (!abase || abase.kind === "asc_start" || abase.placeholder) continue;
        const nv = resolveNodeView(aid);
        let varTxt = "";
        if (abase.variants && state.tree.overrides) {
          for (const vid of abase.variants) {
            const ov = state.tree.overrides[String(vid)];
            if (ov) {
              varTxt += `\n${ov.name?.tw || ""}\n${ov.name?.cn || ""}\n${ov.name?.en || ""}\n${(ov.stats?.tw || []).join("\n")}\n${(ov.stats?.en || []).join("\n")}`;
            }
          }
        }
        const hay = (
          nv.name +
          "\n" +
          nv.stats.join("\n") +
          "\n" +
          (abase.name?.tw || "") +
          "\n" +
          (abase.name?.cn || "") +
          "\n" +
          (abase.name?.en || "") +
          "\n" +
          (abase.stats?.cn || []).join("\n") +
          "\n" +
          (abase.stats?.en || []).join("\n") +
          varTxt
        ).toLowerCase();
        if (!hay.includes(q)) continue;
        state.matchedNodes.push(aid);
        state.matchedSet.add(aid);
      }
    }

    const rank = { keystone: 0, asc_notable: 1, jewel: 1, notable: 2, asc_small: 3, small: 3 };
    state.matchedNodes.sort((a, b) => {
      const na = resolveNodeView(a);
      const nb = resolveNodeView(b);
      if (!!na.refOnly !== !!nb.refOnly) return na.refOnly ? 1 : -1;
      return (rank[na.kind] ?? 9) - (rank[nb.kind] ?? 9) || na.name.localeCompare(nb.name);
    });

    state.activeResultIdx = state.matchedNodes.length > 0 ? 0 : -1;
    updateSearchControlsUI();
    renderInspector();
    requestDraw();
  }

  function stepSearchResult(delta) {
    if (state.matchedNodes.length === 0) return;
    state.activeResultIdx =
      (state.activeResultIdx + delta + state.matchedNodes.length) % state.matchedNodes.length;
    const nid = state.matchedNodes[state.activeResultIdx];
    locateNode(nid, true);
    updateSearchControlsUI();
  }

  // ==================== Jewel Actions & Anchored Popover ====================
  function setJewelConfig(nodeId, mode) {
    pushUndo();
    const existing = state.currentPlan.activeJewels.get(nodeId);
    const pref = state.savedSocketPrefs.get(nodeId);
    let color;
    if (mode === "from_nothing") {
      color = GOLD;
    } else if (mode === "legion") {
      color = existing?.color || pref?.color || LEGION_VIOLET;
    } else {
      color = existing?.color || pref?.color || PALETTE[state.nextColorIdx++ % PALETTE.length];
    }
    state.currentPlan.activeJewels.set(nodeId, { nodeId, mode, color, visible: true });
    state.savedSocketPrefs.set(nodeId, { mode, color });
    state.dirty = true;
    reconcileAllocations();
    refreshAllUI();
    if (state.jewelPopoverNodeId === nodeId) renderJewelPopover();
  }

  function setJewelColor(nodeId, color) {
    const existing = state.currentPlan.activeJewels.get(nodeId);
    if (!existing) return;
    pushUndo();
    existing.color = color;
    const pref = state.savedSocketPrefs.get(nodeId) || {};
    state.savedSocketPrefs.set(nodeId, { ...pref, color });
    state.dirty = true;
    recomputeJewelCoverage();
    refreshAllUI();
    if (state.jewelPopoverNodeId === nodeId) renderJewelPopover();
  }

  function toggleJewelVisibility(nodeId) {
    const existing = state.currentPlan.activeJewels.get(nodeId);
    if (!existing) return;
    pushUndo();
    existing.visible = existing.visible === false;
    state.dirty = true;
    reconcileAllocations();
    refreshAllUI();
    if (state.jewelPopoverNodeId === nodeId) renderJewelPopover();
  }

  function removeJewelConfig(nodeId) {
    if (!state.currentPlan.activeJewels.has(nodeId)) return;
    pushUndo();
    state.currentPlan.activeJewels.delete(nodeId);
    state.dirty = true;
    reconcileAllocations();
    refreshAllUI();
    if (state.jewelPopoverNodeId === nodeId) renderJewelPopover();
  }

  function openJewelPopover(nodeId) {
    const n = state.tree.nodes[nodeId];
    if (!n || (n.kind !== "jewel" && n.kind !== "keystone")) return;
    state.jewelPopoverNodeId = nodeId;
    document.getElementById("hoverCard").classList.add("hidden");
    renderJewelPopover();
    positionJewelPopover();
  }

  function closeJewelPopover() {
    state.jewelPopoverNodeId = null;
    document.getElementById("jewelPopover").classList.add("hidden");
  }

  function positionJewelPopover() {
    const pop = document.getElementById("jewelPopover");
    if (!state.jewelPopoverNodeId) {
      pop.classList.add("hidden");
      return;
    }
    const n = state.tree.nodes[state.jewelPopoverNodeId];
    if (!n) {
      closeJewelPopover();
      return;
    }
    const vp = document.getElementById("treeViewport");
    const sp = worldToScreen(n.x, n.y);
    const pw = pop.offsetWidth || 316;
    const ph = pop.offsetHeight || 290;
    let lx = sp.x + 24;
    let ly = sp.y - ph * 0.35;
    if (lx + pw > vp.clientWidth - 12) lx = Math.max(12, sp.x - pw - 24);
    if (ly + ph > vp.clientHeight - 12) ly = vp.clientHeight - ph - 12;
    if (ly < 12) ly = 12;
    pop.style.left = `${Math.round(lx)}px`;
    pop.style.top = `${Math.round(ly)}px`;
  }

  function renderJewelPopover() {
    const pop = document.getElementById("jewelPopover");
    const nid = state.jewelPopoverNodeId;
    if (!nid) {
      pop.classList.add("hidden");
      return;
    }
    const base = state.tree.nodes[nid];
    const nv = resolveNodeView(nid);
    if (!base || !nv) return;

    const active = state.currentPlan.activeJewels.get(nid);
    const isAlloc = state.currentPlan.allocated.has(nid);
    const isPref = state.currentPlan.preferred.has(nid);
    const path = !isAlloc ? shortestPathTo(nid) : null;
    const pathCostTxt = isAlloc ? "取消分配此孔" : path ? `分配此孔 (+${path.length}点)` : "无法直连";

    if (base.kind === "keystone") {
      const fnShown = isKeystoneFromNothingShown(nid);
      const fnStats = computeFromNothingStats(nid);
      const notableRows = fnStats && fnStats.notableIds.length > 0
        ? fnStats.notableIds.map((tnId) => {
            const tnv = resolveNodeView(tnId);
            const tAlloc = state.currentPlan.allocated.has(tnId);
            const tPref = !!(window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, tnId) : state.currentPlan.preferred.has(tnId));
            return `
              <div class="ks-notable-row">
                <div class="ks-notable-info" data-jp-fn-locate="${tnId}" title="定位到此核心天赋">
                  <div class="ks-notable-name">${tAlloc ? "✓ " : ""}${escapeHtml(tnv?.shortName || tnId)}</div>
                  <div class="ks-notable-stat">${escapeHtml((tnv?.stats || [])[0] || "")}</div>
                </div>
                <div class="ks-notable-btns">
                  <button type="button" class="legion-mini-btn ${tAlloc ? "active-ring" : ""}" data-jp-fn-alloc="${tnId}" title="开启從無到有并消耗 1 点隔空点亮/取消">${tAlloc ? "已点亮" : "隔空点亮"}</button>
                  <button type="button" class="legion-mini-btn ${tPref ? "active-star" : ""}" data-jp-fn-pref="${tnId}" title="标记为 ★ 偏爱">${tPref ? prefStarButtonLabel(tnId) : "☆"}</button>
                </div>
              </div>
            `;
          }).join("")
        : `<div class="muted-small">圈内无核心天赋</div>`;

      pop.innerHTML = `
        <div class="jp-head">
          <span class="jp-title" style="color:${GOLD}">◆ ${escapeHtml(nv.shortName)}</span>
          <button type="button" class="modal-close" data-jp-close>×</button>
        </div>
        <div class="jp-quick-actions">
          <button type="button" class="ctrl-btn small flex-1 ${isAlloc ? "danger-btn" : "primary-gold"}" data-jp-alloc>${escapeHtml(isAlloc ? "取消分配基石" : path ? `分配基石 (+${path.length}点)` : "分配基石")}</button>
          <button type="button" class="ctrl-btn small ${isPref ? "active-outline" : ""}" data-jp-pref>${isPref ? "★ 已偏爱" : "★ 设为偏爱"}</button>
        </div>
        <div class="ks-fn-switch-card ${fnShown ? "active" : ""}">
          <div class="ks-fn-switch-row" data-jp-fn-switch>
            <div class="ks-fn-switch-text">
              <span class="ks-fn-switch-title">显示「從無到有」范围开关</span>
              <span class="ks-fn-switch-sub">小半径 700 (世界 840) · 核心 ${fnStats ? `${fnStats.allocNotables}/${fnStats.totalNotables}` : "0"} · 小点 ${fnStats ? `${fnStats.allocSmalls}/${fnStats.totalSmalls}` : "0"}</span>
            </div>
            <button type="button" class="ks-switch-btn ${fnShown ? "on" : ""}" aria-pressed="${fnShown ? "true" : "false"}" title="单独开关此基石的從無到有范围与隔空加点"></button>
          </div>
          <div>
            <div class="jp-sec-label" style="margin-top:2px;">圈内可隔空核心天赋 (${fnStats ? fnStats.totalNotables : 0})</div>
            <div class="ks-notable-list">${notableRows}</div>
          </div>
        </div>
      `;
      pop.classList.remove("hidden");
      return;
    }

    // Jewel Socket Popover
    const wrappedKs = (base.legionKeystones || []).map((w) => resolveNodeView(w.id)?.shortName || w.id);
    const legionHint = wrappedKs.length > 0
      ? `可征服基石：${wrappedKs.join(" + ")}`
      : "1050 (无基石落入圈内)";

    const tlBtns = TIMELOST_KEYS.map((k) => {
      const r = effectiveRadii(k);
      const act = active && active.mode === k ? "active" : "";
      return `<button type="button" class="jp-mode-btn ${act}" data-jp-mode="${k}">${escapeHtml(JEWEL_MODES[k].zh.replace(" (失落)", ""))}<small>${r.outer}</small></button>`;
    }).join("");

    const ringBtns = RING_KEYS.map((k) => {
      const m = JEWEL_MODES[k];
      const act = active && active.mode === k ? "active" : "";
      const cmSt = computeControlledMetaStats(nid, k);
      const nCnt = cmSt ? cmSt.totalNotables : 0;
      const lbl = modeLabel(k);
      const nUnit = state.prefs.language === "en" ? "N" : "大点";
      return `<button type="button" class="jp-mode-btn ${act}" data-jp-mode="${k}">${escapeHtml(lbl)}<small>${m.inner}-${m.outer} · ${nCnt}${nUnit}</small></button>`;
    }).join("");

    let activeCmListHtml = "";
    if (active && RING_KEYS.includes(active.mode)) {
      const cmActiveSt = computeControlledMetaStats(nid, active.mode);
      if (cmActiveSt) {
        const cmRows = cmActiveSt.notableIds.length
          ? cmActiveSt.notableIds
              .map((tnId) => {
                const tnv = resolveNodeView(tnId);
                const tAlloc = state.currentPlan.allocated.has(tnId);
                const tPref = !!(window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, tnId) : state.currentPlan.preferred.has(tnId));
                return `
                  <div class="ks-notable-row">
                    <div class="ks-notable-info" data-jp-fn-locate="${tnId}" title="定位到此核心天赋">
                      <div class="ks-notable-name">${tAlloc ? "✓ " : ""}${escapeHtml(tnv?.shortName || tnId)}</div>
                      <div class="ks-notable-stat">${escapeHtml((tnv?.stats || [])[0] || "")}</div>
                    </div>
                    <div class="ks-notable-btns">
                      <button type="button" class="legion-mini-btn ${tAlloc ? "active-ring" : ""}" data-jp-cm-alloc="${tnId}" title="消耗 1 点直接隔空点亮/取消此环内核心">${tAlloc ? "已点亮" : "隔空点亮"}</button>
                      <button type="button" class="legion-mini-btn ${tPref ? "active-star" : ""}" data-jp-fn-pref="${tnId}" title="标记为 ★ 偏爱">${tPref ? prefStarButtonLabel(tnId) : "☆"}</button>
                    </div>
                  </div>
                `;
              })
              .join("")
          : `<div class="muted-small">当前圆环档位内无核心天赋</div>`;
        activeCmListHtml = `
          <div>
            <div class="jp-sec-label">环内可隔空核心天赋 (${cmActiveSt.allocNotables}/${cmActiveSt.totalNotables})</div>
            <div class="ks-notable-list">${cmRows}</div>
          </div>
        `;
      }
    }

    const swatches = [...PALETTE, LEGION_VIOLET].map((c) => {
      const act = active && active.color === c ? "active" : "";
      return `<button type="button" class="jp-swatch ${act}" style="background:${c}" data-jp-color="${c}"></button>`;
    }).join("");

    const st = state.perSourceStats.get(nid);
    const coveredKsNames = st && st.keystoneIds.length > 0
      ? st.keystoneIds.map((id) => resolveNodeView(id)?.shortName || id).join("、")
      : "";
    const atd = computeAgainstDarknessStats(nid);

    pop.innerHTML = `
      <div class="jp-head">
        <span class="jp-title">◎ ${escapeHtml(base.code || "Socket")} 珠宝插槽</span>
        <button type="button" class="modal-close" data-jp-close>×</button>
      </div>
      <div class="jp-quick-actions">
        <button type="button" class="ctrl-btn small flex-1 ${isAlloc ? "danger-btn" : "primary-gold"}" data-jp-alloc>${escapeHtml(pathCostTxt)}</button>
        <button type="button" class="ctrl-btn small ${isPref ? "active-outline" : ""}" data-jp-pref>${isPref ? "★ 已偏爱" : "★ 设为偏爱"}</button>
      </div>
      ${renderAgainstDarknessCardHtml(atd, "jp-atd-box")}
      <div>
        <div class="jp-sec-label">1.0 传奇范围珠宝（全局 -30% · 不受巴雅地脉影响）</div>
        <div class="jp-mode-grid">
          <button type="button" class="jp-mode-btn legion-preset ${active?.mode === "legion" ? "active" : ""}" data-jp-mode="legion">
            <span>◈ 军团/永恒珠宝 (英雄悲劇 / 不朽恨意)</span>
            <small>${escapeHtml(legionHint)}</small>
          </button>
          <button type="button" class="jp-mode-btn ${active?.mode === "against_darkness" ? "active" : ""}" style="grid-column:span 4;display:flex;justify-content:space-between;padding:4px 8px;" data-jp-mode="against_darkness">
            <span>力抗黑暗 (Against the Darkness)</span>
            <small>生效 ${atd ? atd.allocTotal : 0}/${atd ? atd.maxTotal : 0} 点 · 小 700</small>
          </button>
        </div>
      </div>
      <div>
        <div class="jp-sec-label" style="display:flex;justify-content:space-between;align-items:center;">
          <span>失落的时间珠宝 (非传奇圆形)</span>
          <label style="font-weight:500;cursor:pointer;color:#7ee7f7;display:inline-flex;align-items:center;gap:4px;">
            <input type="checkbox" data-jp-baryanic ${state.currentPlan.baryanic ? "checked" : ""}> 巴雅地脉 +40%
          </label>
        </div>
        <div class="jp-mode-grid">${tlBtns}</div>
      </div>
      <div>
        <div class="jp-sec-label">受控的蛻變 (Controlled Metamorphosis · 环内可隔空加点)</div>
        <div class="jp-mode-grid">${ringBtns}</div>
      </div>
      ${activeCmListHtml}
      ${active ? `
        <div class="jp-swatches">
          <div class="jp-swatch-list">${swatches}</div>
          <div style="display:flex;gap:4px;">
            <button type="button" class="ctrl-btn small" data-jp-vis>${active.visible === false ? "显示" : "隐藏"}</button>
            <button type="button" class="ctrl-btn small danger-btn" data-jp-clear>移除</button>
          </div>
        </div>
        <div class="jp-stats-bar">
          <div>核心 <b>${st ? st.allocNotables : 0}/${st ? st.notables : 0}</b> · 小点 <b>${st ? st.allocSmalls : 0}/${st ? st.smalls : 0}</b> · 多重重叠 <b>${st ? st.overlaps : 0}</b></div>
          ${coveredKsNames ? `<div style="color:${GOLD}">◈ 包裹基石：<b>${escapeHtml(coveredKsNames)}</b></div>` : ""}
        </div>
      ` : ""}
    `;
    pop.classList.remove("hidden");
  }

  // ==================== Canvas Rendering & Viewport Camera ====================
  const canvas = document.getElementById("treeCanvas");
  const ctx = canvas.getContext("2d");
  let rafPending = false;

  function requestDraw() {
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame((now) => {
        rafPending = false;
        if (state.camAnim) state.camAnim(now);
        drawCanvas();
        if (state.jewelPopoverNodeId) positionJewelPopover();
      });
    }
  }

  function animateCameraTo(tx, ty, tZoom, ms = 320) {
    const sx = state.camera.x;
    const sy = state.camera.y;
    const sz = state.camera.zoom;
    const t0 = performance.now();
    state.camAnim = (now) => {
      const p = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      state.camera.x = sx + (tx - sx) * e;
      state.camera.y = sy + (ty - sy) * e;
      state.camera.zoom = sz + (tZoom - sz) * e;
      if (p < 1) requestDraw();
      else state.camAnim = null;
    };
    requestDraw();
  }

  function computeWebUIScale(vw, vh, mode) {
    if (mode && mode !== "auto") {
      const parsed = parseFloat(mode);
      if (Number.isFinite(parsed) && parsed >= 0.65 && parsed <= 1.25) return parsed;
    }
    const rx = Math.max(0.4, (vw || 1920) / 1920);
    const ry = Math.max(0.4, (vh || 960) / 960);
    const s = 0.92 * Math.pow(Math.min(rx, ry), 0.54);
    return Math.max(0.72, Math.min(1.12, s));
  }

  function getActiveWebUIScale() {
    if (hasMyGo) return 1;
    return computeWebUIScale(window.innerWidth, window.innerHeight, state.prefs.uiScale || "auto");
  }

  function applyWebUIScale() {
    const root = document.documentElement;
    root.setAttribute("data-runtime", hasMyGo ? "desktop" : "web");
    if (hasMyGo) {
      root.style.removeProperty("--web-ui-scale");
      return 1;
    }
    const s = getActiveWebUIScale();
    root.style.setProperty("--web-ui-scale", s.toFixed(3));
    return s;
  }

  function resizeCanvas() {
    const vp = document.getElementById("treeViewport");
    if (!vp) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(100, vp.clientWidth);
    const h = Math.max(100, vp.clientHeight);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    requestDraw();
  }

  function fitTreeToViewport(animate = false, fullOverview = false) {
    if (!state.tree) return;
    state.viewingAsc = false;
    updateAscJumpButton();
    const vp = document.getElementById("treeViewport");
    const w = Math.max(200, vp.clientWidth);
    const h = Math.max(200, vp.clientHeight);
    const [minX, minY, maxX, maxY] = state.tree.bounds;
    const treeW = maxX - minX;
    const treeH = maxY - minY;
    const fitZoom = Math.min(w / treeW, h / treeH) * 0.94;
    state.camera.minZoom = Math.min(0.012, fitZoom * 0.65);

    let targetZoom, tx, ty;
    const hasExpandedDrawer =
      (state.flags.legionShowcase && !state.flags.legionMinimized) ||
      (state.flags.atdShowcase && !state.flags.atdMinimized) ||
      (state.flags.timelostShowcase && !state.flags.timelostMinimized) ||
      (state.flags.cmShowcase && !state.flags.cmMinimized) ||
      (state.flags.anointShowcase && !state.flags.anointMinimized) ||
      (state.flags.hiddenShowcase && !state.flags.hiddenMinimized);
    const hasAnyShowcase =
      state.flags.legionShowcase ||
      state.flags.atdShowcase ||
      state.flags.timelostShowcase ||
      state.flags.cmShowcase ||
      state.flags.hiddenShowcase;
    if (fullOverview || hasAnyShowcase) {
      const uiScale = getActiveWebUIScale();
      const baseDrawerPad = hasMyGo ? 185 : Math.round(160 * uiScale);
      const baseShift = hasMyGo ? 155 : Math.round(135 * uiScale);
      const drawerPad = hasExpandedDrawer ? baseDrawerPad : 0;
      const availW = Math.max(260, w - drawerPad * 2);
      targetZoom = Math.min(availW / treeW, h / treeH) * 0.95;
      tx = (minX + maxX) / 2 - (hasExpandedDrawer ? baseShift / targetZoom : 0);
      ty = (minY + maxY) / 2;
    } else {
      targetZoom = Math.max(fitZoom * 1.4, 0.032);
      const cls = getActiveClass();
      tx = cls ? cls.startX * 0.55 : 0;
      ty = cls ? cls.startY * 0.55 : 0;
    }

    if (animate) animateCameraTo(tx, ty, targetZoom);
    else {
      state.camera.x = tx;
      state.camera.y = ty;
      state.camera.zoom = targetZoom;
      requestDraw();
    }
  }

  function focusAscendancyIsland() {
    const asc = getActiveAsc();
    if (!asc) return;
    state.viewingAsc = true;
    updateAscJumpButton();
    const vp = document.getElementById("treeViewport");
    const w = Math.max(240, vp.clientWidth);
    const h = Math.max(240, vp.clientHeight);
    const targetZoom = Math.min(0.22, Math.max(0.085, Math.min(w / (asc.radius * 2.3), h / (asc.radius * 2.3))));
    animateCameraTo(asc.cx, asc.cy, targetZoom);
  }

  function screenToWorld(sx, sy) {
    const vp = document.getElementById("treeViewport");
    return {
      x: state.camera.x + (sx - vp.clientWidth / 2) / state.camera.zoom,
      y: state.camera.y + (sy - vp.clientHeight / 2) / state.camera.zoom,
    };
  }

  function worldToScreen(wx, wy) {
    const vp = document.getElementById("treeViewport");
    return {
      x: vp.clientWidth / 2 + (wx - state.camera.x) * state.camera.zoom,
      y: vp.clientHeight / 2 + (wy - state.camera.y) * state.camera.zoom,
    };
  }

  function zoomAtScreen(sx, sy, factor) {
    state.camAnim = null;
    const before = screenToWorld(sx, sy);
    const nextZoom = Math.max(state.camera.minZoom, Math.min(state.camera.maxZoom, state.camera.zoom * factor));
    state.camera.zoom = nextZoom;
    const vp = document.getElementById("treeViewport");
    state.camera.x = before.x - (sx - vp.clientWidth / 2) / nextZoom;
    state.camera.y = before.y - (sy - vp.clientHeight / 2) / nextZoom;
    requestDraw();
  }

  function locateNode(nid, zoomInIfFar = false) {
    const n = rawNodeById(nid);
    if (!n) return;
    if (n.asc) {
      state.viewingAsc = true;
      updateAscJumpButton();
    }
    const targetZoom = zoomInIfFar && state.camera.zoom < 0.085 ? 0.105 : state.camera.zoom;
    state.pulse = { nodeId: nid, startMs: performance.now() };
    animateCameraTo(n.x, n.y, targetZoom, 280);
  }

  function nodeWorldRadius(kind) {
    if (kind === "keystone") return 112;
    if (kind === "jewel") return 84;
    if (kind === "notable") return 82;
    if (kind === "asc_start") return 94;
    if (kind === "start") return 110;
    return 52;
  }

  const SPATIAL_CELL = 320;

  function buildSpatialIndexAndRenderCaches(treeData) {
    const grid = new Map();
    const insertNode = (nid, n, isAsc) => {
      if (!n) return;
      const cx = Math.floor(n.x / SPATIAL_CELL);
      const cy = Math.floor(n.y / SPATIAL_CELL);
      const key = `${cx},${cy}`;
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push({ id: nid, node: n, isAsc });
    };
    for (const nid in treeData.nodes) insertNode(nid, treeData.nodes[nid], false);
    if (treeData.ascNodes) {
      for (const nid in treeData.ascNodes) insertNode(nid, treeData.ascNodes[nid], true);
    }
    state.spatialGrid = grid;

    // Pre-partition main segments by flag (0=std, 1=oracle, 2=condHidden) and precompute arc geometry once!
    const stdSegs = [];
    const oracleSegs = [];
    const condHiddenSegs = [];
    const arcCache = new WeakMap();
    const precomputeSeg = (seg, dict) => {
      if (!seg[2] || seg[2] === 0) return;
      const a = dict[seg[0]];
      const b = dict[seg[1]];
      if (!a || !b) return;
      const ox = seg[3];
      const oy = seg[4];
      const r = Math.hypot(a.x - ox, a.y - oy);
      const ang1 = Math.atan2(a.y - oy, a.x - ox);
      const ang2 = Math.atan2(b.y - oy, b.x - ox);
      let diff = ((ang2 - ang1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(Math.abs(diff) - Math.PI) < 0.03) {
        diff = seg[2] > 0 ? Math.PI : -Math.PI;
      }
      arcCache.set(seg, { ox, oy, r, ang1, endAng: ang1 + diff, ccw: diff < 0 });
    };
    for (let i = 0; i < treeData.segments.length; i++) {
      const seg = treeData.segments[i];
      precomputeSeg(seg, treeData.nodes);
      if (seg[5] === 1) oracleSegs.push(seg);
      else if (seg[5] === 2) condHiddenSegs.push(seg);
      else stdSegs.push(seg);
    }
    for (const seg of treeData.ascSegments || []) {
      precomputeSeg(seg, treeData.ascNodes || {});
    }
    state.stdSegs = stdSegs;
    state.oracleSegs = oracleSegs;
    state.condHiddenSegs = condHiddenSegs;
    state.segArcCache = arcCache;
  }

  function hitTestNode(wx, wy) {
    if (!state.tree) return null;
    const pad = Math.max(0, 6 / state.camera.zoom - 12);
    const maxR = 112 + pad;
    let bestId = null;
    let bestD2 = Infinity;

    const testEntry = (nid, n, isAscDict) => {
      if (isAscDict) {
        if (!isAscNodeVisibleOnCanvas(nid)) return;
      } else {
        if (n.kind === "start") {
          if (nid !== currentStartNode()) return;
        } else if (!isMainNodeVisibleOnCanvas(nid)) {
          return;
        }
      }
      const r = nodeWorldRadius(n.kind) + pad;
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (Math.abs(dx) > r || Math.abs(dy) > r) return;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r * r && d2 < bestD2) {
        bestD2 = d2;
        bestId = nid;
      }
    };

    if (state.spatialGrid) {
      const minCx = Math.floor((wx - maxR) / SPATIAL_CELL);
      const maxCx = Math.floor((wx + maxR) / SPATIAL_CELL);
      const minCy = Math.floor((wy - maxR) / SPATIAL_CELL);
      const maxCy = Math.floor((wy + maxR) / SPATIAL_CELL);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const bucket = state.spatialGrid.get(`${cx},${cy}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const it = bucket[i];
            testEntry(it.id, it.node, it.isAsc);
          }
        }
      }
      return bestId;
    }

    for (const nid in state.tree.nodes) testEntry(nid, state.tree.nodes[nid], false);
    if (state.tree.ascNodes) {
      for (const nid in state.tree.ascNodes) testEntry(nid, state.tree.ascNodes[nid], true);
    }
    return bestId;
  }

  // Exact (ox, oy) arc tracer using precomputed arc geometry (zero per-frame trig/sqrt overhead!)
  function traceSegment(c, seg, dict) {
    const a = dict[seg[0]];
    const b = dict[seg[1]];
    if (!a || !b) return;
    if (seg[2] && seg[2] !== 0) {
      const cached = state.segArcCache && state.segArcCache.get(seg);
      if (cached) {
        c.moveTo(a.x, a.y);
        c.arc(cached.ox, cached.oy, cached.r, cached.ang1, cached.endAng, cached.ccw);
        return;
      }
      const ox = seg[3];
      const oy = seg[4];
      const r = Math.hypot(a.x - ox, a.y - oy);
      const ang1 = Math.atan2(a.y - oy, a.x - ox);
      const ang2 = Math.atan2(b.y - oy, b.x - ox);
      let diff = ((ang2 - ang1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(Math.abs(diff) - Math.PI) < 0.03) {
        diff = seg[2] > 0 ? Math.PI : -Math.PI;
      }
      c.moveTo(a.x, a.y);
      c.arc(ox, oy, r, ang1, ang1 + diff, diff < 0);
    } else {
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
    }
  }

  function drawSpriteRect(c, img, rect, wx, wy, w, h) {
    if (!img || !rect) return false;
    c.drawImage(img, rect[0], rect[1], rect[2], rect[3], wx - w / 2, wy - h / 2, w, h);
    return true;
  }

  function getFrameKey(nv, isAlloc, canAlloc) {
    if (nv.oracle) {
      if (nv.kind === "notable") return isAlloc ? "OracleFrameNotableAllocated" : "OracleFrameNotableUnallocated";
      return isAlloc ? "OracleFrameAllocated" : "OracleFrameUnallocated";
    }
    if (nv.kind === "keystone") {
      return isAlloc ? "KeystoneFrameAllocated" : canAlloc ? "KeystoneFrameCanAllocate" : "KeystoneFrameUnallocated";
    }
    if (nv.kind === "jewel") {
      return isAlloc ? "JewelFrameAllocated" : canAlloc ? "JewelFrameCanAllocate" : "JewelFrameUnallocated";
    }
    if (nv.kind === "asc_start") return "AscendancyStartNode";
    if (nv.asc) {
      if (nv.kind === "notable") {
        return isAlloc ? "AscendancyFrameNotableAllocated" : canAlloc ? "AscendancyFrameNotableCanAllocate" : "AscendancyFrameNotableUnallocated";
      }
      return isAlloc ? "AscendancyFrameNormalAllocated" : canAlloc ? "AscendancyFrameNormalCanAllocate" : "AscendancyFrameNormalUnallocated";
    }
    if (nv.kind === "notable") {
      if (nv.anoint || nv.refOnly) {
        return isAlloc ? "BlightedNotableFrameAllocated" : canAlloc ? "BlightedNotableFrameCanAllocate" : "BlightedNotableFrameUnallocated";
      }
      return isAlloc ? "NotableFrameAllocated" : canAlloc ? "NotableFrameCanAllocate" : "NotableFrameUnallocated";
    }
    return isAlloc ? "PSSkillFrameActive" : canAlloc ? "PSSkillFrameHighlighted" : "PSSkillFrame";
  }

  function drawWorldTag(c, wx, wy, text, color, zoom) {
    const fontSize = Math.max(115, Math.min(255, 11.2 / zoom));
    c.save();
    c.font = `600 ${Math.round(fontSize)}px "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif`;
    const padX = fontSize * 0.46;
    const tw = c.measureText(text).width;
    const bw = tw + padX * 2;
    const bh = fontSize * 1.42;
    c.fillStyle = "rgba(10, 14, 20, 0.90)";
    c.strokeStyle = hexAlpha(color, 0.62);
    c.lineWidth = Math.max(9, 1.05 / zoom);
    c.beginPath();
    if (typeof c.roundRect === "function") {
      c.roundRect(wx - bw / 2, wy - bh / 2, bw, bh, fontSize * 0.32);
    } else {
      c.rect(wx - bw / 2, wy - bh / 2, bw, bh);
    }
    c.fill();
    c.stroke();
    c.fillStyle = color;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, wx, wy + fontSize * 0.04);
    c.restore();
  }

  function paintTreeScene(targetCtx, viewW, viewH, dpr, cam, opts = {}) {
    if (!state.tree) return;
    const showOracle = isOracleActive() || !!state.flags.previewOracleOverlay;
    const cls = getActiveClass();
    const asc = getActiveAsc();
    const sNode = currentStartNode();
    const alloc = state.currentPlan.allocated;
    const remOrig = state.currentPlan.remoteOrigins;
    const ascAlloc = state.currentPlan.ascAllocated;
    const pref = state.currentPlan.preferred;
    const filtering = !opts.isExport && isFilteringActive();
    const legionMode = state.flags.legionShowcase;
    const atdMode = state.flags.atdShowcase;
    const tlMode = state.flags.timelostShowcase;
    const cmMode = state.flags.cmShowcase;
    const hiddenMode = state.flags.hiddenShowcase;
    const anointedId = state.currentPlan.anointedNodeId || "";
    const unselAlpha = state.prefs.unselectedBrightness * (filtering ? 0.45 : legionMode || atdMode || tlMode || cmMode || hiddenMode ? 0.72 : 1.0);

    targetCtx.save();
    targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clean slate dark backdrop matching poe2-1.0-skilltree-bilingual_fix_1 (1).html — ZERO fake background circles!
    targetCtx.fillStyle = "#090c10";
    targetCtx.fillRect(0, 0, viewW, viewH);
    const bgGrad = targetCtx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.5,
      80,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.72
    );
    bgGrad.addColorStop(0, "#0f141c");
    bgGrad.addColorStop(1, "#07090d");
    targetCtx.fillStyle = bgGrad;
    targetCtx.fillRect(0, 0, viewW, viewH);

    // World Transform
    targetCtx.save();
    targetCtx.translate(viewW / 2, viewH / 2);
    targetCtx.scale(cam.zoom, cam.zoom);
    targetCtx.translate(-cam.x, -cam.y);

    const viewHalfW = viewW / 2 / cam.zoom + 600;
    const viewHalfH = viewH / 2 / cam.zoom + 600;
    const minVX = cam.x - viewHalfW;
    const maxVX = cam.x + viewHalfW;
    const minVY = cam.y - viewHalfH;
    const maxVY = cam.y + viewHalfH;
    const inView = (x, y, pad = 220) =>
      x >= minVX - pad && x <= maxVX + pad && y >= minVY - pad && y <= maxVY + pad;

    // 1. Center Class Wheel (official MainCircle sprite) & 6 subtle radial sector guides
    if (state.prefs.showBackground && state.prefs.backgroundBrightness > 0.02 && inView(0, 0, 2200)) {
      const bgRect = state.tree.groupBg && state.tree.groupBg["startNode:MainCircle"];
      if (state.sprites.groupBg && bgRect) {
        targetCtx.save();
        targetCtx.globalAlpha = Math.min(1, state.prefs.backgroundBrightness);
        drawSpriteRect(targetCtx, state.sprites.groupBg, bgRect, 0, 0, 3150, 3150);
        targetCtx.restore();
      } else {
        targetCtx.beginPath();
        targetCtx.arc(0, 0, 1480, 0, Math.PI * 2);
        targetCtx.strokeStyle = "#25303d";
        targetCtx.lineWidth = 34;
        targetCtx.stroke();
      }
      targetCtx.save();
      targetCtx.strokeStyle = `rgba(130, 152, 178, ${(0.12 * state.prefs.backgroundBrightness).toFixed(3)})`;
      targetCtx.lineWidth = 18;
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        targetCtx.beginPath();
        targetCtx.moveTo(Math.cos(ang) * 1650, Math.sin(ang) * 1650);
        targetCtx.lineTo(Math.cos(ang) * 12400, Math.sin(ang) * 12400);
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // 2. Active Ascendancy Island Backdrop Medallion
    if (asc && inView(asc.cx, asc.cy, asc.radius + 350)) {
      targetCtx.save();
      const g = targetCtx.createRadialGradient(asc.cx, asc.cy, 80, asc.cx, asc.cy, asc.radius);
      g.addColorStop(0, "rgba(34, 28, 20, 0.92)");
      g.addColorStop(0.84, "rgba(18, 22, 30, 0.88)");
      g.addColorStop(1, "rgba(12, 16, 22, 0)");
      targetCtx.fillStyle = g;
      targetCtx.beginPath();
      targetCtx.arc(asc.cx, asc.cy, asc.radius, 0, Math.PI * 2);
      targetCtx.fill();

      targetCtx.strokeStyle = "rgba(242, 193, 78, 0.34)";
      targetCtx.lineWidth = 22;
      targetCtx.beginPath();
      targetCtx.arc(asc.cx, asc.cy, asc.radius - 110, 0, Math.PI * 2);
      targetCtx.stroke();

      targetCtx.fillStyle = "rgba(242, 193, 78, 0.88)";
      targetCtx.font = '700 180px "Segoe UI", "Microsoft YaHei UI", sans-serif';
      targetCtx.textAlign = "center";
      targetCtx.textBaseline = "bottom";
      const ascTitle = asc[dataLangKey()] || asc.tw || asc.en;
      targetCtx.fillText(ascTitle, asc.cx, asc.cy - asc.radius + 80);
      targetCtx.restore();
    }

    // 3. Draw Edges (batched crisp single-stroke passes!)
    const mainNodesDict = state.tree.nodes;
    const ascNodesDict = state.tree.ascNodes || {};
    const mainSegs = state.tree.segments;
    const ascSegs = asc ? state.ascSegsByBase.get(asc.baseAscId) || [] : [];
    const isConnAlloc = (id) => alloc.has(id) && !remOrig.has(id);

    const wsCaps = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getCapabilities(state.currentPlan)
      : { maxSets: 2, budget: 24 };
    const wsRawMap = (state.currentPlan && state.currentPlan.weaponSets) || {};
    const wsSetByKey = {
      "1": new Set((wsRawMap["1"] || []).filter((id) => !alloc.has(id))),
      "2": new Set((wsRawMap["2"] || []).filter((id) => !alloc.has(id))),
      "3": wsCaps.maxSets >= 3 ? new Set((wsRawMap["3"] || []).filter((id) => !alloc.has(id))) : new Set(),
    };
    const wsAllocByNode = new Map();
    for (const k of ["1", "2", "3"]) {
      for (const wid of wsSetByKey[k]) {
        if (!wsAllocByNode.has(wid)) wsAllocByNode.set(wid, k);
      }
    }
    const segWeaponSetOwner = (u, v) => {
      const ku = wsAllocByNode.get(u) || "";
      const kv = wsAllocByNode.get(v) || "";
      if (ku && ku === kv) return ku;
      if (ku && isConnAlloc(v)) return ku;
      if (kv && isConnAlloc(u)) return kv;
      return "";
    };

    // 3a. Unallocated standard edges (uses pre-partitioned stdSegs / oracleSegs / condHiddenSegs!)
    const stdSegs = state.stdSegs || mainSegs;
    const oracleSegs = state.oracleSegs || [];
    const condSegs = state.condHiddenSegs || [];

    targetCtx.lineCap = "round";
    targetCtx.beginPath();
    for (let i = 0; i < stdSegs.length; i++) {
      const seg = stdSegs[i];
      if (seg[5]) continue;
      const a = mainNodesDict[seg[0]];
      const b = mainNodesDict[seg[1]];
      if (!a || !b) continue;
      if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
      if ((isConnAlloc(seg[0]) && isConnAlloc(seg[1])) || segWeaponSetOwner(seg[0], seg[1])) continue;
      traceSegment(targetCtx, seg, mainNodesDict);
    }
    for (let i = 0; i < ascSegs.length; i++) {
      const seg = ascSegs[i];
      if (!isAscNodeVisibleOnCanvas(seg[0]) || !isAscNodeVisibleOnCanvas(seg[1])) continue;
      const a = ascNodesDict[seg[0]];
      const b = ascNodesDict[seg[1]];
      if (!a || !b) continue;
      if ((a.condHidden && !isAscCondSatisfied(seg[0])) || (b.condHidden && !isAscCondSatisfied(seg[1]))) continue;
      if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
      traceSegment(targetCtx, seg, ascNodesDict);
    }
    targetCtx.strokeStyle = "#2d3745";
    targetCtx.lineWidth = Math.max(9, 0.92 / cam.zoom);
    targetCtx.stroke();

    // 3a-oracle. Oracle Unseen Path unallocated edges
    if (showOracle && oracleSegs.length > 0) {
      targetCtx.beginPath();
      for (let i = 0; i < oracleSegs.length; i++) {
        const seg = oracleSegs[i];
        const a = mainNodesDict[seg[0]];
        const b = mainNodesDict[seg[1]];
        if (!a || !b) continue;
        if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
        if ((isConnAlloc(seg[0]) && isConnAlloc(seg[1])) || segWeaponSetOwner(seg[0], seg[1])) continue;
        traceSegment(targetCtx, seg, mainNodesDict);
      }
      targetCtx.strokeStyle = "rgba(88, 213, 232, 0.36)";
      targetCtx.lineWidth = Math.max(9, 0.95 / cam.zoom);
      targetCtx.stroke();
    }

    // 3a-condHidden. Main-Tree & Ascendancy Conditional Hidden Cluster edges (unlocked = bright mystical violet-emerald; locked preview = dashed amethyst)
    if (condSegs.length > 0 || ascSegs.length > 0) {
      // Pass 1: Unlocked conditional unallocated edges
      targetCtx.beginPath();
      for (let i = 0; i < condSegs.length; i++) {
        const seg = condSegs[i];
        if (!isMainCondSatisfiedAny(seg[0]) || !isMainCondSatisfiedAny(seg[1])) continue;
        if ((isConnAlloc(seg[0]) && isConnAlloc(seg[1])) || segWeaponSetOwner(seg[0], seg[1])) continue;
        const a = mainNodesDict[seg[0]];
        const b = mainNodesDict[seg[1]];
        if (!a || !b) continue;
        if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
        traceSegment(targetCtx, seg, mainNodesDict);
      }
      targetCtx.strokeStyle = "rgba(167, 139, 250, 0.78)";
      targetCtx.lineWidth = Math.max(11, 1.25 / cam.zoom);
      targetCtx.stroke();

      // Pass 2: Locked preview conditional edges (dashed amethyst)
      if (state.flags.previewLockedHidden || hiddenMode) {
        targetCtx.save();
        targetCtx.beginPath();
        for (let i = 0; i < condSegs.length; i++) {
          const seg = condSegs[i];
          if (isMainCondSatisfiedAny(seg[0]) && isMainCondSatisfiedAny(seg[1])) continue;
          const a = mainNodesDict[seg[0]];
          const b = mainNodesDict[seg[1]];
          if (!a || !b) continue;
          if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
          traceSegment(targetCtx, seg, mainNodesDict);
        }
        for (let i = 0; i < ascSegs.length; i++) {
          const seg = ascSegs[i];
          if (!isAscNodeVisibleOnCanvas(seg[0]) || !isAscNodeVisibleOnCanvas(seg[1])) continue;
          const a = ascNodesDict[seg[0]];
          const b = ascNodesDict[seg[1]];
          if (!a || !b) continue;
          if (!((a.condHidden && !isAscCondSatisfied(seg[0])) || (b.condHidden && !isAscCondSatisfied(seg[1])))) continue;
          if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
          traceSegment(targetCtx, seg, ascNodesDict);
        }
        targetCtx.strokeStyle = "rgba(192, 132, 252, 0.46)";
        targetCtx.lineWidth = Math.max(10, 1.15 / cam.zoom);
        targetCtx.setLineDash([36, 28]);
        targetCtx.stroke();
        targetCtx.restore();
      }
    }

    // 3b. Entry lines for active primary class start + any active secondary start (道路探求者 / 人格分裂)!
    const extraStartClasses = getActiveExtraStartClasses();
    const allStartClasses = cls ? [cls, ...extraStartClasses] : extraStartClasses;
    const cutActive = !opts.isExport && state.hoverCutSet.size > 0;
    for (let sci = 0; sci < allStartClasses.length; sci++) {
      const sCls = allStartClasses[sci];
      if (!sCls || !sCls.entryIds) continue;
      targetCtx.beginPath();
      for (const eid of sCls.entryIds) {
        if (isConnAlloc(eid) || wsAllocByNode.has(eid)) continue;
        const en = mainNodesDict[eid];
        if (!en) continue;
        targetCtx.moveTo(sCls.startX, sCls.startY);
        targetCtx.lineTo(en.x, en.y);
      }
      targetCtx.strokeStyle = sci === 0 ? "rgba(242, 193, 78, 0.42)" : "rgba(56, 189, 248, 0.55)";
      targetCtx.lineWidth = Math.max(10, 1.15 / cam.zoom);
      targetCtx.stroke();

      targetCtx.beginPath();
      for (const eid of sCls.entryIds) {
        if (!isConnAlloc(eid)) continue;
        const en = mainNodesDict[eid];
        if (!en) continue;
        targetCtx.moveTo(sCls.startX, sCls.startY);
        targetCtx.lineTo(en.x, en.y);
      }
      targetCtx.strokeStyle = ALLOC_GOLD;
      targetCtx.lineWidth = Math.max(14, 1.7 / cam.zoom);
      targetCtx.stroke();
    }

    // 3c. Allocated connected edges (crisp batched gold stroke + subtle aura; rose-red on cut preview)
    const traceAllAlloc = (onlyCut) => {
      for (let i = 0; i < mainSegs.length; i++) {
        const seg = mainSegs[i];
        if (seg[5] === 1 && !showOracle) continue;
        if (seg[5] === 2 && (!isMainCondSatisfied(seg[0]) || !isMainCondSatisfied(seg[1]))) continue;
        if (!isConnAlloc(seg[0]) || !isConnAlloc(seg[1])) continue;
        const isCut = cutActive && (state.hoverCutSet.has(seg[0]) || state.hoverCutSet.has(seg[1]));
        if (isCut !== onlyCut) continue;
        traceSegment(targetCtx, seg, mainNodesDict);
      }
      if (asc) {
        for (let i = 0; i < ascSegs.length; i++) {
          const seg = ascSegs[i];
          if (!isAscNodeVisibleOnCanvas(seg[0]) || !isAscNodeVisibleOnCanvas(seg[1])) continue;
          const aOk = ascAlloc.has(seg[0]) || seg[0] === asc.startNodeId;
          const bOk = ascAlloc.has(seg[1]) || seg[1] === asc.startNodeId;
          if (!aOk || !bOk) continue;
          const isCut = cutActive && (state.hoverCutSet.has(seg[0]) || state.hoverCutSet.has(seg[1]));
          if (isCut !== onlyCut) continue;
          traceSegment(targetCtx, seg, ascNodesDict);
        }
      }
    };

    // Subtle single-pass aura then crisp core
    targetCtx.beginPath();
    traceAllAlloc(false);
    targetCtx.strokeStyle = "rgba(233, 190, 95, 0.22)";
    targetCtx.lineWidth = Math.max(28, 3.2 / cam.zoom);
    targetCtx.stroke();

    targetCtx.beginPath();
    traceAllAlloc(false);
    targetCtx.strokeStyle = ALLOC_GOLD;
    targetCtx.lineWidth = Math.max(14, 1.68 / cam.zoom);
    targetCtx.stroke();

    if (cutActive) {
      targetCtx.beginPath();
      traceAllAlloc(true);
      targetCtx.strokeStyle = "#ed7988";
      targetCtx.lineWidth = Math.max(15, 1.85 / cam.zoom);
      targetCtx.stroke();
    }

    // 3c-ws. Weapon Set I / II / III Allocated Curved Edges (following exact orbit arcs & class-start entries underneath node icons!)
    if (window.Poe2WeaponSets) {
      for (const k of ["1", "2", "3"]) {
        const setIds = wsSetByKey[k];
        if (!setIds || setIds.size === 0) continue;
        const meta = window.Poe2WeaponSets.SET_META[k];
        const condSetK = new Set([...alloc, ...setIds]);
        const traceWsSet = (onlyCut) => {
          for (let sci = 0; sci < allStartClasses.length; sci++) {
            const sCls = allStartClasses[sci];
            if (!sCls || !sCls.entryIds) continue;
            for (const eid of sCls.entryIds) {
              if (!setIds.has(eid)) continue;
              const isCut = cutActive && state.hoverCutSet.has(eid);
              if (isCut !== onlyCut) continue;
              const en = mainNodesDict[eid];
              if (!en) continue;
              targetCtx.moveTo(sCls.startX, sCls.startY);
              targetCtx.lineTo(en.x, en.y);
            }
          }
          for (let i = 0; i < mainSegs.length; i++) {
            const seg = mainSegs[i];
            if (seg[5] === 1 && !showOracle) continue;
            if (seg[5] === 2 && (!isMainCondSatisfied(seg[0], condSetK) || !isMainCondSatisfied(seg[1], condSetK))) continue;
            if (segWeaponSetOwner(seg[0], seg[1]) !== k) continue;
            const a = mainNodesDict[seg[0]];
            const b = mainNodesDict[seg[1]];
            if (!a || !b) continue;
            if (!inView(a.x, a.y, 1300) && !inView(b.x, b.y, 1300)) continue;
            const isCut = cutActive && (state.hoverCutSet.has(seg[0]) || state.hoverCutSet.has(seg[1]));
            if (isCut !== onlyCut) continue;
            traceSegment(targetCtx, seg, mainNodesDict);
          }
        };

        targetCtx.beginPath();
        traceWsSet(false);
        targetCtx.strokeStyle = hexAlpha(meta.color, 0.24);
        targetCtx.lineWidth = Math.max(28, 3.2 / cam.zoom);
        targetCtx.stroke();

        targetCtx.beginPath();
        traceWsSet(false);
        targetCtx.strokeStyle = meta.color;
        targetCtx.lineWidth = Math.max(15, 1.82 / cam.zoom);
        targetCtx.stroke();

        if (cutActive) {
          targetCtx.beginPath();
          traceWsSet(true);
          targetCtx.strokeStyle = "#ed7988";
          targetCtx.lineWidth = Math.max(16, 1.95 / cam.zoom);
          targetCtx.stroke();
        }
      }
    }

    // 3d. Hover shortest-path preview & Nearby Notable path preview (dashed curved lines along exact passive-tree segments)
    const activeWsKey = state.activeWeaponSet || "";
    const activeWsSet = activeWsKey && wsSetByKey[activeWsKey] ? wsSetByKey[activeWsKey] : null;
    const tracePathAlongTreeSegments = (path) => {
      for (let i = 0; i < path.length; i++) {
        const cur = path[i];
        const isAsc = !!(ascNodesDict && ascNodesDict[cur]);
        if (i > 0) {
          const prev = path[i - 1];
          const seg = state.edgeSegByPair.get(pairKey(cur, prev));
          if (seg) traceSegment(targetCtx, seg, isAsc ? ascNodesDict : mainNodesDict);
        } else if (!isAsc) {
          // Connect first path step to nearest connected allocated / active-weapon-set neighbor or active class start
          let linked = false;
          for (const nb of state.adj.get(cur) || []) {
            if (isConnAlloc(nb) || (activeWsSet && activeWsSet.has(nb))) {
              const seg = state.edgeSegByPair.get(pairKey(cur, nb));
              if (seg) {
                traceSegment(targetCtx, seg, mainNodesDict);
                linked = true;
                break;
              }
            }
          }
          if (!linked) {
            for (const sCls of allStartClasses) {
              if (sCls && sCls.entryIds && sCls.entryIds.includes(cur)) {
                const cn = mainNodesDict[cur];
                if (cn) {
                  targetCtx.moveTo(sCls.startX, sCls.startY);
                  targetCtx.lineTo(cn.x, cn.y);
                }
                break;
              }
            }
          }
        } else if (asc) {
          for (const nb of state.ascAdj.get(cur) || []) {
            if (nb === asc.startNodeId || ascAlloc.has(nb)) {
              const seg = state.edgeSegByPair.get(pairKey(cur, nb));
              if (seg) {
                traceSegment(targetCtx, seg, ascNodesDict);
                break;
              }
            }
          }
        }
      }
    };

    if (!opts.isExport && state.hoverPreviewPath.length > 0 && !state.hoverPreviewRemote) {
      targetCtx.save();
      targetCtx.beginPath();
      tracePathAlongTreeSegments(state.hoverPreviewPath);
      const wsMetaPrev = activeWsKey && window.Poe2WeaponSets ? window.Poe2WeaponSets.SET_META[activeWsKey] : null;
      targetCtx.strokeStyle = wsMetaPrev ? hexAlpha(wsMetaPrev.border, 0.88) : "rgba(242, 193, 78, 0.80)";
      targetCtx.lineWidth = Math.max(13, 1.55 / cam.zoom);
      targetCtx.setLineDash([44, 34]);
      targetCtx.stroke();
      targetCtx.restore();
    }

    if (!opts.isExport && state.nearbyPreviewPath && state.nearbyPreviewPath.length > 0) {
      targetCtx.save();
      targetCtx.beginPath();
      tracePathAlongTreeSegments(state.nearbyPreviewPath);
      targetCtx.strokeStyle = "#fde047";
      targetCtx.lineWidth = Math.max(16, 2.15 / cam.zoom);
      targetCtx.setLineDash([42, 24]);
      targetCtx.stroke();
      targetCtx.restore();
    }

    // 4a. Active Jewel & From Nothing Radius Rings (below node icons so icons stay razor-sharp!)
    for (const src of state.currentPlan.activeJewels.values()) {
      if (src.visible === false) continue;
      const sn = mainNodesDict[src.nodeId];
      if (!sn) continue;
      const { worldInner, worldOuter } = effectiveRadii(src.mode);
      if (!inView(sn.x, sn.y, worldOuter + 240)) continue;

      targetCtx.save();
      if (worldInner > 0) {
        targetCtx.beginPath();
        targetCtx.arc(sn.x, sn.y, worldOuter, 0, Math.PI * 2, false);
        targetCtx.arc(sn.x, sn.y, worldInner, 0, Math.PI * 2, true);
        targetCtx.fillStyle = hexAlpha(src.color, 0.065);
        targetCtx.fill("evenodd");

        targetCtx.beginPath();
        targetCtx.arc(sn.x, sn.y, worldOuter, 0, Math.PI * 2);
        targetCtx.strokeStyle = src.color;
        targetCtx.lineWidth = Math.max(11, 1.4 / cam.zoom);
        targetCtx.stroke();

        targetCtx.beginPath();
        targetCtx.arc(sn.x, sn.y, worldInner, 0, Math.PI * 2);
        targetCtx.strokeStyle = hexAlpha(src.color, 0.82);
        targetCtx.lineWidth = Math.max(9, 1.05 / cam.zoom);
        targetCtx.setLineDash([54, 42]);
        targetCtx.stroke();
      } else {
        targetCtx.beginPath();
        targetCtx.arc(sn.x, sn.y, worldOuter, 0, Math.PI * 2);
        targetCtx.fillStyle = hexAlpha(src.color, 0.055);
        targetCtx.fill();
        targetCtx.strokeStyle = src.color;
        targetCtx.lineWidth = Math.max(11, 1.45 / cam.zoom);
        if (src.mode === "from_nothing") targetCtx.setLineDash([70, 52]);
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // 4a-entwined. Druid1 #32905 虛實交織 (Entwined Realities: Medium Radius 805 / World 966 around all allocated Keystones!)
    if (isEntwinedRealitiesActive()) {
      const erWorldR = 805 * JEWEL_WORLD_MULT; // 966.0
      for (const ks of state.keystones) {
        if (!alloc.has(ks.id) || !inView(ks.x, ks.y, erWorldR + 240)) continue;
        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.arc(ks.x, ks.y, erWorldR, 0, Math.PI * 2);
        targetCtx.fillStyle = "rgba(56, 189, 248, 0.055)";
        targetCtx.fill();
        targetCtx.strokeStyle = "rgba(56, 189, 248, 0.86)";
        targetCtx.lineWidth = Math.max(12, 1.45 / cam.zoom);
        targetCtx.setLineDash([62, 44]);
        targetCtx.stroke();
        targetCtx.restore();
      }
    }

    // 4a-global-fn. Global "显示全部從無到有范围" (700 / world 840) overlay across all 38 Keystones (respecting per-keystone mute switch)
    const globalFnNotableSet = new Set();
    if (state.flags.showAllFromNothing) {
      const fnWorldR = 700 * JEWEL_WORLD_MULT; // 840
      const fnR2 = fnWorldR * fnWorldR;
      for (const ks of state.keystones) {
        if (ks.oracle && !showOracle) continue;
        if (!isKeystoneFromNothingShown(ks.id)) continue;
        const actJ = state.currentPlan.activeJewels.get(ks.id);
        const alreadyDrawn = actJ && actJ.visible !== false && actJ.mode === "from_nothing";
        if (!alreadyDrawn && inView(ks.x, ks.y, fnWorldR + 240)) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(ks.x, ks.y, fnWorldR, 0, Math.PI * 2);
          targetCtx.fillStyle = "rgba(242, 193, 78, 0.048)";
          targetCtx.fill();
          targetCtx.strokeStyle = "rgba(242, 193, 78, 0.78)";
          targetCtx.lineWidth = Math.max(11, 1.38 / cam.zoom);
          targetCtx.setLineDash([64, 46]);
          targetCtx.stroke();
          targetCtx.restore();
        }
        for (const nid in mainNodesDict) {
          if (nid === ks.id) continue;
          const nd = mainNodesDict[nid];
          if (!nd || nd.kind !== "notable" || nd.refOnly) continue;
          const dx = nd.x - ks.x;
          const dy = nd.y - ks.y;
          if (dx * dx + dy * dy <= fnR2) globalFnNotableSet.add(nid);
        }
      }
    }

    // 4a-preview. Live Against the Darkness (力抗黑暗 700) & From Nothing (從無到有 700) hover/popover preview circles!
    let previewAtd = null;
    let previewFn = null;
    if (!opts.isExport) {
      const candSockId =
        state.hoveredNodeId && mainNodesDict[state.hoveredNodeId]?.kind === "jewel"
          ? state.hoveredNodeId
          : state.jewelPopoverNodeId && mainNodesDict[state.jewelPopoverNodeId]?.kind === "jewel"
          ? state.jewelPopoverNodeId
          : null;
      if (candSockId) {
        previewAtd = computeAgainstDarknessStats(candSockId);
        const curActive = state.currentPlan.activeJewels.get(candSockId);
        const alreadyDrawingAtd = curActive && curActive.visible !== false && curActive.mode === "against_darkness";
        const sn = mainNodesDict[candSockId];
        if (previewAtd && sn && !alreadyDrawingAtd && inView(sn.x, sn.y, previewAtd.worldR + 240)) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(sn.x, sn.y, previewAtd.worldR, 0, Math.PI * 2);
          targetCtx.fillStyle = "rgba(88, 213, 232, 0.045)";
          targetCtx.fill();
          targetCtx.strokeStyle = "rgba(88, 213, 232, 0.78)";
          targetCtx.lineWidth = Math.max(10, 1.35 / cam.zoom);
          targetCtx.setLineDash([46, 34]);
          targetCtx.stroke();
          targetCtx.restore();
        }
      }

      const candKsId =
        state.hoveredNodeId && mainNodesDict[state.hoveredNodeId]?.kind === "keystone"
          ? state.hoveredNodeId
          : state.jewelPopoverNodeId && mainNodesDict[state.jewelPopoverNodeId]?.kind === "keystone"
          ? state.jewelPopoverNodeId
          : null;
      if (candKsId) {
        previewFn = computeFromNothingStats(candKsId);
        const alreadyShown = isKeystoneFromNothingShown(candKsId);
        const kn = mainNodesDict[candKsId];
        if (previewFn && kn && !alreadyShown && inView(kn.x, kn.y, previewFn.worldR + 240)) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(kn.x, kn.y, previewFn.worldR, 0, Math.PI * 2);
          targetCtx.fillStyle = "rgba(242, 193, 78, 0.055)";
          targetCtx.fill();
          targetCtx.strokeStyle = "rgba(242, 193, 78, 0.86)";
          targetCtx.lineWidth = Math.max(11, 1.45 / cam.zoom);
          targetCtx.setLineDash([56, 40]);
          targetCtx.stroke();
          targetCtx.restore();
        }
      }
    }

    // 4b. Dedicated Top-Button Showcase: All 17 Legion-Keystone Jewel Sockets & Wrapped Keystone Beams!
    const legionSocketSet = new Set();
    const legionKeystoneSet = new Set();
    if (legionMode && showSeedTab && seedPreview) {
      const center = mainNodesDict[seedPreview.socket];
      if (center) {
        legionSocketSet.add(seedPreview.socket);
        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.arc(center.x, center.y, state.tree.jewelConfig.legionWorldRadius, 0, Math.PI*2);
        targetCtx.fillStyle = "rgba(208,155,86,0.1)";
        targetCtx.fill();
        targetCtx.strokeStyle = GOLD;
        targetCtx.lineWidth = Math.max(12, 1.5/cam.zoom);
        targetCtx.stroke();
        targetCtx.restore();
      }
    }
    if (legionMode && !showSeedTab && state.tree.jewelConfig && state.tree.jewelConfig.legionSockets) {
      const worldR = state.tree.jewelConfig.legionWorldRadius || 1260;
      for (const ls of state.tree.jewelConfig.legionSockets) {
        legionSocketSet.add(ls.socketId);
        for (const k of ls.keystones) legionKeystoneSet.add(k.id);
        if (!inView(ls.x, ls.y, worldR + 300)) continue;
        const isFoc = state.focusedLegionSocketId === ls.socketId || state.hoveredNodeId === ls.socketId;

        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.arc(ls.x, ls.y, worldR, 0, Math.PI * 2);
        targetCtx.fillStyle = isFoc ? "rgba(192, 132, 252, 0.11)" : "rgba(168, 85, 247, 0.045)";
        targetCtx.fill();
        targetCtx.strokeStyle = isFoc ? "#f5d0fe" : "rgba(192, 132, 252, 0.78)";
        targetCtx.lineWidth = Math.max(isFoc ? 18 : 12, (isFoc ? 2.1 : 1.35) / cam.zoom);
        targetCtx.stroke();

        // Connector beam from socket to each wrapped Keystone
        for (const k of ls.keystones) {
          const kn = mainNodesDict[k.id];
          if (!kn) continue;
          targetCtx.beginPath();
          targetCtx.moveTo(ls.x, ls.y);
          targetCtx.lineTo(kn.x, kn.y);
          targetCtx.strokeStyle = isFoc ? GOLD : "rgba(242, 193, 78, 0.72)";
          targetCtx.lineWidth = Math.max(12, 1.45 / cam.zoom);
          targetCtx.setLineDash([48, 34]);
          targetCtx.stroke();
        }
        targetCtx.restore();
      }
    }

    // 4c. Dedicated Top-Button Showcase: All 60 Jewel Sockets' Against the Darkness (力抗黑暗 700 / World 840) Circles!
    const atdStatsBySocket = new Map();
    const atdShowcaseNotableSet = new Set();
    const atdShowcaseAllocSmallSet = new Set();
    if (atdMode) {
      const atdWorldR = 700 * JEWEL_WORLD_MULT; // 840
      for (const sNode of state.sockets) {
        if (sNode.oracle && !showOracle) continue;
        const sid = sNode.id;
        const atd = computeAgainstDarknessStats(sid);
        if (!atd) continue;
        atdStatsBySocket.set(sid, atd);

        const bucket = getAtdRadiusBucket(sid);
        if (bucket) {
          for (let i = 0; i < bucket.notables.length; i++) {
            const nid = bucket.notables[i];
            if (isNodeAllocatable(nid)) atdShowcaseNotableSet.add(nid);
          }
          for (let i = 0; i < bucket.smalls.length; i++) {
            const nid = bucket.smalls[i];
            if (alloc.has(nid) && isNodeAllocatable(nid)) atdShowcaseAllocSmallSet.add(nid);
          }
        }

        const actJ = state.currentPlan.activeJewels.get(sid);
        const alreadyDrawn = actJ && actJ.visible !== false && actJ.mode === "against_darkness";
        if (alreadyDrawn || !inView(sNode.x, sNode.y, atdWorldR + 260)) continue;

        const isFoc = state.focusedAtdSocketId === sid || state.hoveredNodeId === sid;
        const hasActivePts = atd.allocTotal > 0;

        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.arc(sNode.x, sNode.y, atdWorldR, 0, Math.PI * 2);
        targetCtx.fillStyle = isFoc
          ? "rgba(88, 213, 232, 0.12)"
          : hasActivePts
          ? "rgba(242, 193, 78, 0.06)"
          : "rgba(88, 213, 232, 0.038)";
        targetCtx.fill();
        targetCtx.strokeStyle = isFoc
          ? "#a5f3fc"
          : hasActivePts
          ? "rgba(242, 193, 78, 0.85)"
          : "rgba(88, 213, 232, 0.72)";
        targetCtx.lineWidth = Math.max(isFoc ? 17 : 10, (isFoc ? 2.0 : hasActivePts ? 1.45 : 1.2) / cam.zoom);
        if (!isFoc) targetCtx.setLineDash([52, 36]);
        targetCtx.stroke();
        targetCtx.restore();
      }
    }

    // 4d. Dedicated Top-Button Showcase: All 60 Jewel Sockets' Time-Lost (時迭珠寶) Circles & Notable Density!
    const tlStatsBySocket = new Map();
    const tlShowcaseNotableSet = new Set();
    if (tlMode) {
      const tlRadii = effectiveRadii(state.timelostSize || "large");
      const tlWorldR = tlRadii.worldOuter;
      for (const sNode of state.sockets) {
        if (sNode.oracle && !showOracle) continue;
        const sid = sNode.id;
        const tl = computeTimelostStats(sid, state.timelostSize);
        if (!tl) continue;
        tlStatsBySocket.set(sid, tl);
        for (let i = 0; i < tl.notableIds.length; i++) {
          tlShowcaseNotableSet.add(tl.notableIds[i]);
        }

        const actJ = state.currentPlan.activeJewels.get(sid);
        const alreadyDrawn = actJ && actJ.visible !== false && actJ.mode === state.timelostSize;
        if (alreadyDrawn || !inView(sNode.x, sNode.y, tlWorldR + 260)) continue;

        const isFoc = state.focusedTimelostSocketId === sid || state.hoveredNodeId === sid;
        const isHighDensity = tl.totalNotables >= 7;

        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.arc(sNode.x, sNode.y, tlWorldR, 0, Math.PI * 2);
        targetCtx.fillStyle = isFoc
          ? "rgba(74, 222, 128, 0.12)"
          : isHighDensity
          ? "rgba(74, 222, 128, 0.055)"
          : "rgba(52, 211, 153, 0.032)";
        targetCtx.fill();
        targetCtx.strokeStyle = isFoc
          ? "#bbf7d0"
          : isHighDensity
          ? "rgba(74, 222, 128, 0.88)"
          : "rgba(52, 211, 153, 0.62)";
        targetCtx.lineWidth = Math.max(isFoc ? 17 : 10, (isFoc ? 2.0 : isHighDensity ? 1.48 : 1.15) / cam.zoom);
        if (!isFoc) targetCtx.setLineDash([56, 38]);
        targetCtx.stroke();
        targetCtx.restore();
      }
    }

    // 4e. Dedicated Top-Button Showcase: Controlled Metamorphosis (受控的蛻變 8-Ring Annulus)
    const cmStatsBySocket = new Map();
    const cmShowcaseNotableSet = new Set();
    if (cmMode) {
      const travelMap = state.cmSortMode === "saved" ? computeAllMainTravelDistances() : null;
      for (const sNode of state.sockets) {
        if (sNode.oracle && !showOracle) continue;
        const sid = sNode.id;
        const cm =
          state.cmRingFilter === "best"
            ? computeBestControlledMetaForSocket(sid, travelMap)
            : computeControlledMetaStats(sid, state.cmRingFilter, travelMap);
        if (!cm || cm.totalNotables === 0) continue;
        cmStatsBySocket.set(sid, cm);
        for (let i = 0; i < cm.notableIds.length; i++) {
          cmShowcaseNotableSet.add(cm.notableIds[i]);
        }

        const actJ = state.currentPlan.activeJewels.get(sid);
        const alreadyDrawn = actJ && actJ.visible !== false && actJ.mode === cm.ringKey;
        if (alreadyDrawn || !inView(sNode.x, sNode.y, cm.worldOuter + 260)) continue;

        const isFoc = state.focusedCmSocketId === sid || state.hoveredNodeId === sid;
        // In "best" overview, draw full double-ring annulus for focused/hovered or top-density (>=4 Notables) sockets so 60 double-rings stay razor clean!
        if (!isFoc && state.cmRingFilter === "best" && cm.totalNotables < 4) continue;

        targetCtx.save();
        if (isFoc || cm.totalNotables >= 5) {
          targetCtx.beginPath();
          targetCtx.arc(sNode.x, sNode.y, cm.worldOuter, 0, Math.PI * 2, false);
          targetCtx.arc(sNode.x, sNode.y, cm.worldInner, 0, Math.PI * 2, true);
          targetCtx.fillStyle = isFoc ? "rgba(251, 146, 60, 0.12)" : "rgba(251, 146, 60, 0.045)";
          targetCtx.fill("evenodd");
        }

        targetCtx.beginPath();
        targetCtx.arc(sNode.x, sNode.y, cm.worldOuter, 0, Math.PI * 2);
        targetCtx.strokeStyle = isFoc ? "#fed7aa" : "rgba(251, 146, 60, 0.82)";
        targetCtx.lineWidth = Math.max(isFoc ? 17 : 10, (isFoc ? 2.0 : 1.32) / cam.zoom);
        if (!isFoc) targetCtx.setLineDash([56, 38]);
        targetCtx.stroke();

        targetCtx.beginPath();
        targetCtx.arc(sNode.x, sNode.y, cm.worldInner, 0, Math.PI * 2);
        targetCtx.strokeStyle = isFoc ? "rgba(254, 215, 170, 0.88)" : "rgba(244, 114, 182, 0.58)";
        targetCtx.lineWidth = Math.max(isFoc ? 12 : 8, (isFoc ? 1.45 : 1.0) / cam.zoom);
        targetCtx.setLineDash([40, 34]);
        targetCtx.stroke();
        targetCtx.restore();
      }
    }

    // 4f. Conditional Hidden Passive Gate Connector Beams (when hovering/focusing a conditional hidden node or in Hidden Showcase!)
    const activeCondFocusId =
      (state.hoveredNodeId && rawNodeById(state.hoveredNodeId)?.condHidden ? state.hoveredNodeId : null) ||
      (hiddenMode && state.focusedHiddenNodeId && rawNodeById(state.focusedHiddenNodeId)?.condHidden ? state.focusedHiddenNodeId : null);
    if (!opts.isExport && (activeCondFocusId || (hiddenMode && state.hiddenTab === "main"))) {
      const clusters = state.tree.hiddenCatalog?.mainClusters || [];
      targetCtx.save();
      for (const cl of clusters) {
        const isFoc = activeCondFocusId && (cl.nodeIds.includes(activeCondFocusId) || cl.notableId === activeCondFocusId);
        if (!isFoc && !(hiddenMode && state.hiddenTab === "main")) continue;
        const hn = mainNodesDict[cl.notableId];
        if (!hn) continue;
        for (const gid of cl.gateIds) {
          const gn = mainNodesDict[gid];
          if (!gn) continue;
          if (!inView(hn.x, hn.y, 2600) && !inView(gn.x, gn.y, 2600)) continue;
          const met = alloc.has(gid);
          targetCtx.beginPath();
          targetCtx.moveTo(hn.x, hn.y);
          targetCtx.lineTo(gn.x, gn.y);
          targetCtx.strokeStyle = met
            ? (isFoc ? "rgba(52, 211, 153, 0.85)" : "rgba(52, 211, 153, 0.42)")
            : (isFoc ? "rgba(192, 132, 252, 0.85)" : "rgba(167, 139, 250, 0.28)");
          targetCtx.lineWidth = Math.max(isFoc ? 14 : 9, (isFoc ? 1.75 : 1.05) / cam.zoom);
          targetCtx.setLineDash([44, 34]);
          targetCtx.stroke();
        }
      }
      if (activeCondFocusId && ascNodesDict[activeCondFocusId]?.unlock?.nodes) {
        const hn = ascNodesDict[activeCondFocusId];
        for (const rawG of hn.unlock.nodes) {
          const gn = ascNodesDict[String(rawG)];
          if (!gn) continue;
          const met = ascAlloc.has(String(rawG));
          targetCtx.beginPath();
          targetCtx.moveTo(hn.x, hn.y);
          targetCtx.lineTo(gn.x, gn.y);
          targetCtx.strokeStyle = met ? "rgba(52, 211, 153, 0.85)" : "rgba(192, 132, 252, 0.85)";
          targetCtx.lineWidth = Math.max(13, 1.65 / cam.zoom);
          targetCtx.setLineDash([38, 28]);
          targetCtx.stroke();
        }
      }
      targetCtx.restore();
    }

    // 5. Render Nodes (Main Tree + Active Ascendancy Island)
    const detailed = cam.zoom >= 0.027 || opts.isExport;
    const frames = state.tree.frames;
    const spReady = state.sprites.ready;
    const frameScale = 1.92; // Exact sleeker PoE2 0.5x sprite framing from poe2-1.0-skilltree-bilingual_fix_1

    const prefGroupByNode = new Map();
    for (const pid of pref) prefGroupByNode.set(pid, "main");
    if (window.Poe2WeaponSets && state.currentPlan) {
      const wspRec = state.currentPlan.weaponSetPreferred || {};
      for (const k of ["1", "2", "3"]) {
        if (k === "3" && wsCaps.maxSets < 3) continue;
        for (const pid of wspRec[k] || []) {
          if (!prefGroupByNode.has(pid)) prefGroupByNode.set(pid, k);
        }
      }
    }

    const drawNodesFromDict = (dict, isAscDict) => {
      for (const nid in dict) {
        const base = dict[nid];
        if (base.kind === "start") continue;
        if (isAscDict) {
          if (!isAscNodeVisibleOnCanvas(nid)) continue;
        } else {
          if (!isMainNodeVisibleOnCanvas(nid)) continue;
        }
        if (!inView(base.x, base.y, 280)) continue;

        const wsSetKey = !isAscDict ? wsAllocByNode.get(nid) || "" : "";
        const isWsAlloc = !!wsSetKey;
        const isCondNode = !!base.condHidden;
        const isCondMet = isCondNode
          ? (isAscDict
              ? isAscCondSatisfied(nid)
              : wsSetKey
              ? isMainCondSatisfiedForWeaponSet(nid, wsSetKey)
              : activeWsKey
              ? isMainCondSatisfiedForWeaponSet(nid, activeWsKey)
              : isMainCondSatisfiedAny(nid))
          : true;
        const isLockedCond = isCondNode && !isCondMet;

        const isAlloc = isAscDict
          ? ascAlloc.has(nid) || (asc && nid === asc.startNodeId)
          : alloc.has(nid);
        const isRemote = !isAscDict && remOrig.has(nid);
        const prefGroup = !isAscDict ? prefGroupByNode.get(nid) || "" : "";
        const isPref = !!prefGroup;
        const isMatch = filtering && state.matchedSet.has(nid);
        const isPrev = !opts.isExport && state.hoverPreviewSet.has(nid);
        const isHover = !opts.isExport && state.hoveredNodeId === nid;
        const isLegionHighlight = legionMode && (legionSocketSet.has(nid) || legionKeystoneSet.has(nid));
        const cov = !isAscDict ? state.coverageByNode.get(nid) : null;

        const nv = resolveNodeView(nid);
        const r = nodeWorldRadius(nv.kind);

        // Determine adjacent canAllocate highlight frame (only if condition is met!)
        let canAlloc = isPrev && isCondMet;
        if (!isAlloc && !isWsAlloc && !canAlloc && detailed && !nv.refOnly && isCondMet && !nv.placeholder) {
          if (isAscDict) {
            for (const nb of state.ascAdj.get(nid) || []) {
              if (ascAlloc.has(nb) || (asc && nb === asc.startNodeId)) {
                canAlloc = true;
                break;
              }
            }
          } else if (activeWsKey && window.Poe2WeaponSets && window.Poe2WeaponSets.isGlobalOnlyKind(nv.kind)) {
            canAlloc = false;
          } else if (allStartClasses.some((sc) => sc && sc.entryIds && sc.entryIds.includes(nid))) {
            canAlloc = true;
          } else {
            for (const nb of state.adj.get(nid) || []) {
              if (isConnAlloc(nb) || (activeWsSet && activeWsSet.has(nb))) {
                canAlloc = true;
                break;
              }
            }
          }
        }

        const isAtdHighlight =
          atdMode && !isAscDict && (nv.kind === "jewel" || atdShowcaseNotableSet.has(nid) || atdShowcaseAllocSmallSet.has(nid));
        const isTlHighlight =
          tlMode && !isAscDict && (nv.kind === "jewel" || tlShowcaseNotableSet.has(nid));
        const isCmHighlight =
          cmMode && !isAscDict && (nv.kind === "jewel" || cmShowcaseNotableSet.has(nid));
        const isHiddenHighlight =
          hiddenMode && (isCondNode || (state.hiddenTab === "blighted" && nv.blighted) || (state.hiddenTab === "asc" && nv.oracle && nv.kind === "notable"));
        const isAnointed = !isAscDict && anointedId === nid;
        const important =
          isAlloc || isWsAlloc || isPref || isAnointed || isMatch || isPrev || isLegionHighlight || isAtdHighlight || isTlHighlight || isCmHighlight || isHiddenHighlight ||
          (isCondNode && isCondMet) ||
          state.currentPlan.activeJewels.has(nid) ||
          (!isAscDict && nv.kind === "keystone" && isKeystoneFromNothingShown(nid)) ||
          globalFnNotableSet.has(nid) ||
          (cov && cov.length > 0 && nv.kind === "notable");
        targetCtx.globalAlpha = isLockedCond && !isHover && !isPref && !isHiddenHighlight
          ? Math.max(0.55, unselAlpha * 0.78)
          : (important ? 1.0 : Math.max(0.22, unselAlpha));

        if (detailed && spReady) {
          const iconImg = isAlloc || isWsAlloc
            ? state.sprites.skills
            : (state.sprites.skillsDisabled || state.sprites.skills);
          const iconRect = isAlloc || isWsAlloc ? nv.icon : (nv.iconDis || nv.icon);
          const fk = getFrameKey(nv, isAlloc || isWsAlloc, canAlloc);
          const frameRect = frames[fk];

          // Dark backing circle
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 0.94, 0, Math.PI * 2);
          targetCtx.fillStyle = isAlloc || isWsAlloc ? "#1d1810" : "#0f141b";
          targetCtx.fill();

          if (iconImg && iconRect && nv.kind !== "jewel") {
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.arc(base.x, base.y, r * 0.78, 0, Math.PI * 2);
            targetCtx.clip();
            drawSpriteRect(targetCtx, iconImg, iconRect, base.x, base.y, r * 1.62, r * 1.62);
            targetCtx.restore();
          } else if (nv.blightedJewel) {
            // Custom sinister amethyst-cyan diamond jewel emblem for #11184 澤洛克之贈 (Zarokh's Gift)
            targetCtx.save();
            targetCtx.beginPath();
            const dr = r * 0.52;
            targetCtx.moveTo(base.x, base.y - dr);
            targetCtx.lineTo(base.x + dr * 0.82, base.y);
            targetCtx.lineTo(base.x, base.y + dr);
            targetCtx.lineTo(base.x - dr * 0.82, base.y);
            targetCtx.closePath();
            targetCtx.fillStyle = isAnointed ? "#38bdf8" : "#9333ea";
            targetCtx.fill();
            targetCtx.strokeStyle = "#f0abfc";
            targetCtx.lineWidth = 7;
            targetCtx.stroke();
            targetCtx.restore();
          }

          if (state.sprites.frame && frameRect) {
            drawSpriteRect(
              targetCtx,
              state.sprites.frame,
              frameRect,
              base.x,
              base.y,
              frameRect[2] * frameScale,
              frameRect[3] * frameScale
            );
          } else {
            targetCtx.beginPath();
            targetCtx.arc(base.x, base.y, r, 0, Math.PI * 2);
            targetCtx.strokeStyle = isAlloc ? ALLOC_GOLD : "#465466";
            targetCtx.lineWidth = 8;
            targetCtx.stroke();
          }
        } else {
          // Crisp LOD at extreme macro zoom
          const wsLodMeta = isWsAlloc && window.Poe2WeaponSets ? window.Poe2WeaponSets.SET_META[wsSetKey] : null;
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * (nv.kind === "small" ? 0.78 : 0.92), 0, Math.PI * 2);
          targetCtx.fillStyle = isAlloc
            ? ALLOC_GOLD
            : wsLodMeta
            ? wsLodMeta.color
            : nv.kind === "keystone"
            ? "#8c6b2e"
            : nv.kind === "jewel"
            ? "#173644"
            : nv.kind === "notable"
            ? "#2c3747"
            : "#1b232e";
          targetCtx.fill();
          if (nv.kind !== "small" || isAlloc || isWsAlloc || isLegionHighlight) {
            targetCtx.strokeStyle = isAlloc
              ? "#ffe094"
              : wsLodMeta
              ? wsLodMeta.border
              : nv.kind === "jewel"
              ? CYAN
              : nv.kind === "keystone"
              ? "#d9a745"
              : "#536275";
            targetCtx.lineWidth = nv.kind === "small" ? 7 : 10;
            targetCtx.stroke();
          }
        }

        targetCtx.globalAlpha = 1.0;

        // Weapon Set I / II / III allocated rim ring (crisp outer collar so skill icon stays 100% sharp!)
        if (isWsAlloc && window.Poe2WeaponSets) {
          const wsNodeMeta = window.Poe2WeaponSets.SET_META[wsSetKey];
          if (wsNodeMeta) {
            const isWsCut = cutActive && state.hoverCutSet.has(nid);
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.arc(base.x, base.y, r * 1.08, 0, Math.PI * 2);
            targetCtx.strokeStyle = isWsCut ? "#ed7988" : wsNodeMeta.color;
            targetCtx.lineWidth = Math.max(9, 1.45 / cam.zoom);
            targetCtx.stroke();
            targetCtx.restore();
          }
        }

        // Generic +5 Attribute allocated color rim & label (力/敏/智)
        if (nv.attr && (isAlloc || isWsAlloc) && nv.choiceColor) {
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.04, 0, Math.PI * 2);
          targetCtx.strokeStyle = nv.choiceColor;
          targetCtx.lineWidth = Math.max(7, 1.08 / cam.zoom);
          targetCtx.stroke();
          if (cam.zoom >= 0.048) {
            targetCtx.fillStyle = nv.choiceColor;
            targetCtx.font = '700 42px "Segoe UI", "Microsoft YaHei UI", sans-serif';
            targetCtx.textAlign = "center";
            targetCtx.textBaseline = "middle";
            const lbl =
              state.prefs.language === "en"
                ? nv.choiceId.toUpperCase()[0]
                : nv.choiceId === "str"
                ? "力"
                : nv.choiceId === "dex"
                ? "敏"
                : "智";
            targetCtx.fillText(lbl, base.x, base.y + r * 1.44);
          }
        }

        if (legionMode && showSeedTab && seedPreview?.rows.has(nid) && !isAscDict) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r*1.26, 0, Math.PI*2);
          targetCtx.strokeStyle = GOLD;
          targetCtx.lineWidth = Math.max(10, 1.7/cam.zoom);
          targetCtx.stroke();
          targetCtx.restore();
        }

        // Remote allocation dashed gold halo (From Nothing / Controlled Metamorphosis)
        if (isRemote) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.2, 0, Math.PI * 2);
          targetCtx.strokeStyle = GOLD;
          targetCtx.lineWidth = Math.max(9, 1.2 / cam.zoom);
          targetCtx.setLineDash([32, 24]);
          targetCtx.stroke();
          targetCtx.restore();
        }

        // Jewel Socket Overlay (cyan/active/legion/atd/timelost/gained ring + S01 code tag)
        if (nv.kind === "jewel" && !isAscDict) {
          const activeJ = state.currentPlan.activeJewels.get(nid);
          const isLegSock = legionSocketSet.has(nid);
          const atdStat = atdStatsBySocket.get(nid);
          const isAtdSock = atdMode && !!atdStat;
          const tlStat = tlStatsBySocket.get(nid);
          const isTlSock = tlMode && !!tlStat;
          const cmStat = cmStatsBySocket.get(nid);
          const isCmSock = cmMode && !!cmStat;
          const isGained = !opts.isExport && state.gainedJewelHighlightSet.has(nid);
          if (isAlloc || state.flags.showSockets || activeJ || isLegSock || isAtdSock || isTlSock || isCmSock || isGained || isHover) {
            const col = activeJ
              ? activeJ.color
              : isLegSock
              ? LEGION_VIOLET
              : isCmSock
              ? "#fb923c"
              : isTlSock
              ? tlStat.totalNotables >= 7
                ? "#4ade80"
                : "#34d399"
              : isGained
              ? "#4ade80"
              : isAtdSock && atdStat.allocTotal > 0
              ? GOLD
              : isAlloc
              ? ALLOC_GOLD
              : CYAN;
            targetCtx.beginPath();
            targetCtx.arc(base.x, base.y, r * (isGained ? 1.24 : 1.14), 0, Math.PI * 2);
            targetCtx.strokeStyle = activeJ || isLegSock || isAtdSock || isTlSock || isCmSock || isGained || isAlloc ? col : hexAlpha(CYAN, 0.78);
            targetCtx.lineWidth = Math.max(9, (activeJ || isLegSock || isAtdSock || isTlSock || isCmSock || isGained || isAlloc ? 1.7 : 1.08) / cam.zoom);
            targetCtx.stroke();
            if (activeJ || isLegSock || isAtdSock || isTlSock || isCmSock || isGained) {
              targetCtx.beginPath();
              targetCtx.arc(base.x, base.y, r * 0.38, 0, Math.PI * 2);
              targetCtx.fillStyle = col;
              targetCtx.fill();
            }
            if (nv.code && (isAlloc || activeJ || isLegSock || isAtdSock || isTlSock || isCmSock || isGained || isHover || state.flags.showSockets || cam.zoom >= 0.048)) {
              const ksCnt = base.legionKeystones ? base.legionKeystones.length : 0;
              let tagTxt = nv.code;
              if (isLegSock && ksCnt > 1) tagTxt = `${nv.code} ×${ksCnt}`;
              else if (isCmSock) {
                const unit = state.prefs.language === "en" ? "N" : "大点";
                tagTxt = `${nv.code} · ${modeLabel(cmStat.ringKey)} ${cmStat.totalNotables}${unit}`;
              } else if (isTlSock) {
                const unit = state.prefs.language === "en" ? "N" : "大点";
                tagTxt = tlStat.allocNotables > 0
                  ? `${nv.code} · ${tlStat.allocNotables}/${tlStat.totalNotables}${unit}`
                  : `${nv.code} · ${tlStat.totalNotables}${unit}`;
              } else if (isAtdSock) {
                tagTxt = atdStat.allocTotal > 0
                  ? `${nv.code} · ${atdStat.allocTotal}/${atdStat.maxTotal}`
                  : `${nv.code} (${atdStat.maxTotal})`;
              } else if (isGained) {
                tagTxt = `★ ${nv.code}`;
              }
              const tagCol = activeJ
                ? col
                : isLegSock
                ? "#f5d0fe"
                : isCmSock
                ? "#fed7aa"
                : isTlSock
                ? tlStat.totalNotables >= 7
                  ? "#bbf7d0"
                  : "#86efac"
                : isGained
                ? "#86efac"
                : isAtdSock && atdStat.allocTotal > 0
                ? GOLD
                : isAlloc
                ? GOLD
                : "#a5f3fc";
              drawWorldTag(targetCtx, base.x, base.y - r * 1.55, tagTxt, tagCol, cam.zoom);
            }
          }
        }

        // Keystone Diamond Crest & Name Tag
        if (nv.kind === "keystone") {
          const fnShown = !isAscDict && isKeystoneFromNothingShown(nid);
          const isLegKs = legionKeystoneSet.has(nid);
          if (state.flags.showKeystones || fnShown || isLegKs || isHover) {
            const dR = r * 1.22;
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.moveTo(base.x, base.y - dR);
            targetCtx.lineTo(base.x + dR, base.y);
            targetCtx.lineTo(base.x, base.y + dR);
            targetCtx.lineTo(base.x - dR, base.y);
            targetCtx.closePath();
            targetCtx.strokeStyle = fnShown || isLegKs ? GOLD : "rgba(218, 170, 74, 0.72)";
            targetCtx.lineWidth = Math.max(10, (fnShown || isLegKs ? 1.65 : 1.1) / cam.zoom);
            targetCtx.stroke();
            targetCtx.restore();
            if (fnShown || isLegKs || isHover || cam.zoom >= 0.05) {
              drawWorldTag(targetCtx, base.x, base.y - dR - 42, nv.shortName, fnShown || isLegKs ? GOLD : "#e8cf91", cam.zoom);
            }
          }
        }

        // Multi-Color Segmented Jewel Coverage Ring + Overlap Count Badge (2+)
        if (cov && cov.length > 0 && (nv.kind === "notable" || (nv.kind === "small" && state.flags.showSmalls))) {
          const ringR = r * (nv.kind === "notable" ? 1.18 : 1.12);
          const lw = Math.max(nv.kind === "notable" ? 11 : 7, (nv.kind === "notable" ? 1.6 : 1.1) / cam.zoom);
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, ringR, 0, Math.PI * 2);
          targetCtx.strokeStyle = "#070a0e";
          targetCtx.lineWidth = lw + Math.max(6, 0.9 / cam.zoom);
          targetCtx.stroke();

          const step = (Math.PI * 2) / cov.length;
          for (let i = 0; i < cov.length; i++) {
            targetCtx.beginPath();
            targetCtx.arc(base.x, base.y, ringR, -Math.PI / 2 + i * step, -Math.PI / 2 + (i + 1) * step);
            targetCtx.strokeStyle = cov[i].color;
            targetCtx.lineWidth = lw;
            targetCtx.stroke();
          }

          if (cov.length >= 2 && nv.kind === "notable") {
            const bx = base.x + ringR * 0.78;
            const by = base.y - ringR * 0.78;
            const br = Math.max(48, 7.2 / cam.zoom);
            targetCtx.beginPath();
            targetCtx.arc(bx, by, br, 0, Math.PI * 2);
            targetCtx.fillStyle = "#f3f6f9";
            targetCtx.fill();
            targetCtx.strokeStyle = "#090c10";
            targetCtx.lineWidth = Math.max(7, 1.15 / cam.zoom);
            targetCtx.stroke();
            targetCtx.fillStyle = "#090c10";
            targetCtx.font = `700 ${Math.round(br * 1.3)}px ui-monospace, Consolas, monospace`;
            targetCtx.textAlign = "center";
            targetCtx.textBaseline = "middle";
            targetCtx.fillText(String(cov.length), bx, by + br * 0.05);
          }
        }

        // Search / Category Match Beacon
        if (isMatch) {
          const isCur = state.matchedNodes[state.activeResultIdx] === nid;
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.36, 0, Math.PI * 2);
          targetCtx.strokeStyle = isCur ? "#ff6b6b" : "#ffe066";
          targetCtx.lineWidth = Math.max(12, (isCur ? 2.1 : 1.55) / cam.zoom);
          targetCtx.stroke();
        }

        // Highlighted overlap from Inspector hover
        if (!opts.isExport && state.highlightedOverlapId === nid) {
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.5, 0, Math.PI * 2);
          targetCtx.strokeStyle = "#ffffff";
          targetCtx.lineWidth = Math.max(14, 2.0 / cam.zoom);
          targetCtx.stroke();
        }

        // Live Against the Darkness / From Nothing preview node highlights
        if (previewAtd && !isAscDict && previewAtd.validNodeSet.has(nid)) {
          const pRingR = r * (nv.kind === "notable" ? 1.24 : 1.15);
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, pRingR, 0, Math.PI * 2);
          if (isAlloc) {
            targetCtx.strokeStyle = GOLD;
            targetCtx.lineWidth = Math.max(nv.kind === "notable" ? 13 : 9, (nv.kind === "notable" ? 1.75 : 1.25) / cam.zoom);
          } else if (nv.kind === "notable") {
            targetCtx.strokeStyle = "rgba(88, 213, 232, 0.62)";
            targetCtx.lineWidth = Math.max(9, 1.2 / cam.zoom);
            targetCtx.setLineDash([28, 22]);
          } else {
            targetCtx.strokeStyle = "rgba(88, 213, 232, 0.35)";
            targetCtx.lineWidth = Math.max(6, 0.9 / cam.zoom);
          }
          targetCtx.stroke();
          targetCtx.restore();
        } else if (!isAscDict && cmMode && cmShowcaseNotableSet.has(nid)) {
          const pRingR = r * 1.24;
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, pRingR, 0, Math.PI * 2);
          targetCtx.strokeStyle = isAlloc ? GOLD : "rgba(251, 146, 60, 0.85)";
          targetCtx.lineWidth = Math.max(11, 1.45 / cam.zoom);
          if (!isAlloc) targetCtx.setLineDash([30, 22]);
          targetCtx.stroke();
          targetCtx.restore();
        } else if (!isAscDict && tlMode && tlShowcaseNotableSet.has(nid)) {
          const pRingR = r * 1.24;
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, pRingR, 0, Math.PI * 2);
          targetCtx.strokeStyle = isAlloc ? GOLD : "rgba(74, 222, 128, 0.82)";
          targetCtx.lineWidth = Math.max(11, 1.45 / cam.zoom);
          if (!isAlloc) targetCtx.setLineDash([30, 22]);
          targetCtx.stroke();
          targetCtx.restore();
        } else if (!isAscDict && atdMode && (atdShowcaseNotableSet.has(nid) || atdShowcaseAllocSmallSet.has(nid))) {
          const pRingR = r * (nv.kind === "notable" ? 1.22 : 1.13);
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, pRingR, 0, Math.PI * 2);
          targetCtx.strokeStyle = isAlloc ? GOLD : "rgba(88, 213, 232, 0.58)";
          targetCtx.lineWidth = Math.max(nv.kind === "notable" ? 10 : 7, (nv.kind === "notable" ? 1.35 : 0.95) / cam.zoom);
          if (!isAlloc) targetCtx.setLineDash([28, 22]);
          targetCtx.stroke();
          targetCtx.restore();
        } else if (!isAscDict && ((previewFn && previewFn.validNodeSet.has(nid)) || globalFnNotableSet.has(nid))) {
          if (nv.kind === "notable" || (previewFn && nv.kind === "small")) {
            const pRingR = r * (nv.kind === "notable" ? 1.22 : 1.14);
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.arc(base.x, base.y, pRingR, 0, Math.PI * 2);
            targetCtx.strokeStyle = nv.kind === "notable" ? "rgba(242, 193, 78, 0.78)" : "rgba(242, 193, 78, 0.36)";
            targetCtx.lineWidth = Math.max(nv.kind === "notable" ? 10 : 6, (nv.kind === "notable" ? 1.35 : 0.85) / cam.zoom);
            if (!isAlloc) targetCtx.setLineDash([30, 22]);
            targetCtx.stroke();
            targetCtx.restore();
          }
        }

        // Amulet Anointed Notable Sky-Gold Crest & Tag (0 passive points!)
        if (isAnointed) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.32, 0, Math.PI * 2);
          targetCtx.strokeStyle = "#38bdf8";
          targetCtx.lineWidth = Math.max(13, 1.85 / cam.zoom);
          targetCtx.stroke();
          targetCtx.restore();
          const anTag = state.prefs.language === "en" ? `💧 Anoint: ${nv.shortName}` : `💧 塗油：${nv.shortName}`;
          drawWorldTag(targetCtx, base.x, base.y - r * 1.65, anTag, "#fde047", cam.zoom);
        }

        // Conditional Hidden Passive Halo, Lock Badge 🔒 (when locked) & Unlocked Glow (when condition met)
        if (isCondNode) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.24, 0, Math.PI * 2);
          if (isLockedCond) {
            targetCtx.strokeStyle = state.focusedHiddenNodeId === nid || isHover ? "#f0abfc" : "rgba(192, 132, 252, 0.86)";
            targetCtx.lineWidth = Math.max(10, 1.38 / cam.zoom);
            targetCtx.setLineDash([28, 22]);
            targetCtx.stroke();
          } else if (!isAlloc) {
            targetCtx.strokeStyle = "#34d399";
            targetCtx.lineWidth = Math.max(11, 1.55 / cam.zoom);
            targetCtx.stroke();
          }
          targetCtx.restore();

          if (isLockedCond && nv.kind !== "small") {
            const lx = base.x + r * 0.74;
            const ly = base.y - r * 0.74;
            const lr = Math.max(25, 6.8 / cam.zoom);
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.arc(lx, ly, lr, 0, Math.PI * 2);
            targetCtx.fillStyle = "#1e1633";
            targetCtx.fill();
            targetCtx.strokeStyle = "#c084fc";
            targetCtx.lineWidth = Math.max(5, 1.0 / cam.zoom);
            targetCtx.stroke();
            // Padlock vector icon so it renders identically on all OSes without emoji font jitter
            const bodyW = lr * 0.92;
            const bodyH = lr * 0.74;
            targetCtx.beginPath();
            targetCtx.arc(lx, ly - bodyH * 0.25, bodyW * 0.34, Math.PI, 0, false);
            targetCtx.strokeStyle = "#e9d5ff";
            targetCtx.lineWidth = Math.max(4, lr * 0.16);
            targetCtx.stroke();
            targetCtx.fillStyle = "#e9d5ff";
            targetCtx.fillRect(lx - bodyW * 0.46, ly - bodyH * 0.18, bodyW * 0.92, bodyH * 0.78);
            targetCtx.restore();
          }

          if (nv.kind !== "small" && (hiddenMode || state.focusedHiddenNodeId === nid || (isCondMet && !isAlloc && cam.zoom >= 0.055))) {
            const tagPrefix = isAlloc ? "✓ " : isLockedCond ? "🔒 " : "🔓 ";
            const tagColor = isAlloc ? GOLD : isLockedCond ? "#e9d5ff" : "#6ee7b7";
            drawWorldTag(targetCtx, base.x, base.y - r * 1.62, tagPrefix + nv.shortName, tagColor, cam.zoom);
          }
        } else if (hiddenMode && state.hiddenTab === "blighted" && nv.blighted && !isAnointed) {
          drawWorldTag(targetCtx, base.x, base.y - r * 1.58, `💧 ${nv.shortName}`, "#c4b5fd", cam.zoom);
        }

        // Hover Ring
        if (isHover) {
          targetCtx.beginPath();
          targetCtx.arc(base.x, base.y, r * 1.15, 0, Math.PI * 2);
          targetCtx.strokeStyle = "#ffffffcc";
          targetCtx.lineWidth = Math.max(8, 1.15 / cam.zoom);
          targetCtx.stroke();
        }

        // Preferred Star Badge ★ at bottom-right rim (Gold for Shared Main, Coral/Emerald/Sky + I/II/III for Weapon Sets!)
        if (isPref) {
          const wsMeta = prefGroup !== "main" && window.Poe2WeaponSets ? window.Poe2WeaponSets.SET_META[prefGroup] : null;
          const bx = base.x + r * 0.72;
          const by = base.y + r * 0.72;
          const br = Math.max(26, 7.4 / cam.zoom);
          targetCtx.beginPath();
          targetCtx.arc(bx, by, br, 0, Math.PI * 2);
          targetCtx.fillStyle = wsMeta ? "#101520" : "#181612";
          targetCtx.fill();
          targetCtx.lineWidth = Math.max(5, 1.15 / cam.zoom);
          targetCtx.strokeStyle = wsMeta ? wsMeta.color : "#e0bd82";
          targetCtx.stroke();
          drawStar(targetCtx, bx, by, 5, br * 0.68, br * 0.32, wsMeta ? wsMeta.border : "#f6d588");
          if (wsMeta) {
            targetCtx.save();
            const pillR = Math.max(18, 5.1 / cam.zoom);
            const px = base.x - r * 0.72;
            const py = base.y + r * 0.72;
            targetCtx.beginPath();
            targetCtx.arc(px, py, pillR, 0, Math.PI * 2);
            targetCtx.fillStyle = "#101520";
            targetCtx.fill();
            targetCtx.lineWidth = Math.max(4, 0.95 / cam.zoom);
            targetCtx.strokeStyle = wsMeta.color;
            targetCtx.stroke();
            targetCtx.fillStyle = wsMeta.border;
            targetCtx.font = `700 ${Math.round(pillR * 1.15)}px ui-monospace, Consolas, sans-serif`;
            targetCtx.textAlign = "center";
            targetCtx.textBaseline = "middle";
            targetCtx.fillText(wsMeta.short, px, py + pillR * 0.04);
            targetCtx.restore();
          }
        }
      }
    };

    drawNodesFromDict(mainNodesDict, false);
    if (asc) drawNodesFromDict(ascNodesDict, true);

    // 5b. Nearby Notable Target Node Highlight Rings (path segments already traced along curved arcs in Step 3d)
    if (!opts.isExport && state.nearbyPreviewPath && state.nearbyPreviewPath.length > 0) {
      targetCtx.save();
      targetCtx.strokeStyle = "#fde047";
      targetCtx.lineWidth = Math.max(16, 2.2 / cam.zoom);
      targetCtx.setLineDash([36, 22]);
      for (let i = 0; i < state.nearbyPreviewPath.length; i++) {
        const u = state.nearbyPreviewPath[i];
        const nu = mainNodesDict[u];
        if (!nu) continue;
        targetCtx.beginPath();
        targetCtx.arc(nu.x, nu.y, i === state.nearbyPreviewPath.length - 1 ? 80 : 44, 0, Math.PI * 2);
        targetCtx.stroke();
      }
      targetCtx.restore();
    }

    // 6. Active Class Start Anchor Emblem + Secondary Jump Start Emblems (道路探求者 / 人格分裂)
    for (let sci = 0; sci < allStartClasses.length; sci++) {
      const sCls = allStartClasses[sci];
      if (!sCls || !inView(sCls.startX, sCls.startY, 450)) continue;
      const sCol = sci === 0 ? GOLD : "#38bdf8";
      targetCtx.beginPath();
      targetCtx.arc(sCls.startX, sCls.startY, 122, 0, Math.PI * 2);
      targetCtx.fillStyle = sci === 0 ? "rgba(242, 193, 78, 0.18)" : "rgba(56, 189, 248, 0.22)";
      targetCtx.fill();
      targetCtx.strokeStyle = sCol;
      targetCtx.lineWidth = Math.max(11, 1.45 / cam.zoom);
      targetCtx.stroke();
      const baseLbl = sCls.name[dataLangKey()] || sCls.name.tw;
      const clsLbl = sci === 0 ? baseLbl : (state.prefs.language === "en" ? `⚡ 2nd Start: ${baseLbl}` : `⚡ 第二起點：${baseLbl}`);
      drawWorldTag(targetCtx, sCls.startX, sCls.startY, clsLbl, sCol, cam.zoom);
    }

    // 7. Locate Node Pulse Ripple Animation
    if (!opts.isExport && state.pulse) {
      const pn = rawNodeById(state.pulse.nodeId);
      const dt = performance.now() - state.pulse.startMs;
      if (pn && dt < 1500) {
        const t = (dt % 750) / 750;
        const pr = 85 + t * 300;
        targetCtx.beginPath();
        targetCtx.arc(pn.x, pn.y, pr, 0, Math.PI * 2);
        targetCtx.lineWidth = Math.max(20, 2.8 / cam.zoom);
        targetCtx.strokeStyle = `rgba(246, 213, 136, ${(1 - t).toFixed(3)})`;
        targetCtx.stroke();
        requestDraw();
      } else {
        state.pulse = null;
      }
    }

    targetCtx.restore();
    targetCtx.restore();
  }

  function drawStar(c, cx, cy, spikes, outerR, innerR, color) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    c.beginPath();
    c.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      c.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      c.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  function drawCanvas() {
    const vp = document.getElementById("treeViewport");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    paintTreeScene(ctx, vp.clientWidth, vp.clientHeight, dpr, state.camera, { isExport: false });
  }

  // ==================== High-Res 4K / 2K PNG Export ====================
  async function exportHighResPNG() {
    const d = uiDict();
    showToast("正在渲染高清图片…");
    const maxDim = Number(state.prefs.exportSize) || 3840;
    const sNode = currentStartNode();

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const focusIds = new Set([sNode, ...state.currentPlan.allocated, ...state.currentPlan.preferred]);
    const expCaps = window.Poe2WeaponSets ? window.Poe2WeaponSets.getCapabilities(state.currentPlan) : { maxSets: 2 };
    for (const k of ["1", "2", "3"]) {
      if (k === "3" && expCaps.maxSets < 3) continue;
      for (const wid of (state.currentPlan.weaponSets && state.currentPlan.weaponSets[k]) || []) focusIds.add(wid);
      for (const pid of (state.currentPlan.weaponSetPreferred && state.currentPlan.weaponSetPreferred[k]) || []) focusIds.add(pid);
    }
    for (const src of state.currentPlan.activeJewels.values()) focusIds.add(src.nodeId);

    if (focusIds.size <= 1 || state.flags.legionShowcase) {
      [minX, minY, maxX, maxY] = state.tree.bounds;
    } else {
      for (const id of focusIds) {
        const n = state.tree.nodes[id];
        if (!n) continue;
        const extra = state.currentPlan.activeJewels.has(id)
          ? effectiveRadii(state.currentPlan.activeJewels.get(id).mode).worldOuter
          : 0;
        minX = Math.min(minX, n.x - extra);
        maxX = Math.max(maxX, n.x + extra);
        minY = Math.min(minY, n.y - extra);
        maxY = Math.max(maxY, n.y + extra);
      }
      const pad = 1150;
      minX -= pad;
      minY -= pad;
      maxX += pad;
      maxY += pad;
    }

    const spanW = Math.max(2400, maxX - minX);
    const spanH = Math.max(1800, maxY - minY);
    let outW, outH;
    if (spanW >= spanH) {
      outW = maxDim;
      outH = Math.max(1080, Math.round((spanH / spanW) * maxDim));
    } else {
      outH = maxDim;
      outW = Math.max(1080, Math.round((spanW / spanH) * maxDim));
    }

    const off = document.createElement("canvas");
    off.width = outW;
    off.height = outH;
    const octx = off.getContext("2d");
    const exportCam = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      zoom: Math.min(outW / spanW, outH / spanH) * 0.94,
    };

    paintTreeScene(octx, outW, outH, 1, exportCam, { isExport: true });

    const cls = getActiveClass();
    const asc = getActiveAsc();
    const dl = dataLangKey();
    const clsName = cls ? cls.name[dl] || cls.name.tw : "";
    const ascName = asc ? ` · ${asc[dl] || asc.tw}` : "";
    const fontScale = outW / 1920;
    const expWsSum = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getSummary(state.currentPlan)
      : { totalEffectivePts: state.currentPlan.allocated.size, mainPts: state.currentPlan.allocated.size, maxSetPts: 0, s1: 0, s2: 0, s3: 0 };
    const hasWSLegend = expWsSum.maxSetPts > 0;
    const titleText = `${state.currentPlan.name} · ${clsName}${ascName}`;
    const ptsCaption = hasWSLegend
      ? `${expWsSum.totalEffectivePts}/${state.tree.maxPoints} pts (主樹 ${expWsSum.mainPts} + 武器組 ${expWsSum.maxSetPts})`
      : `${state.currentPlan.allocated.size}/${state.tree.maxPoints} pts`;
    const subText = `PoE2 1.0 · ${ptsCaption} · Jewels ${state.currentPlan.activeJewels.size} · iAhri制作,b站:iAhri進軍`;

    const titleFont = `bold ${Math.round(24 * fontScale)}px "Segoe UI", "Microsoft YaHei UI", sans-serif`;
    const subFont = `${Math.round(17 * fontScale)}px "Segoe UI", "Microsoft YaHei UI", sans-serif`;
    const legFont = `600 ${Math.round(15 * fontScale)}px "Segoe UI", "Microsoft YaHei UI", sans-serif`;

    octx.font = titleFont;
    const w1 = octx.measureText(titleText).width;
    octx.font = subFont;
    const w2 = octx.measureText(subText).width;
    const boxX = 28 * fontScale;
    const boxY = 24 * fontScale;
    const boxW = Math.min(outW - boxX * 2, Math.max(540 * fontScale, Math.max(w1, w2) + 44 * fontScale));
    const boxH = (hasWSLegend ? 110 : 80) * fontScale;

    octx.save();
    octx.fillStyle = "rgba(12, 16, 22, 0.90)";
    octx.strokeStyle = "#756549";
    octx.lineWidth = 2 * fontScale;
    octx.beginPath();
    if (typeof octx.roundRect === "function") {
      octx.roundRect(boxX, boxY, boxW, boxH, 10 * fontScale);
    } else {
      octx.rect(boxX, boxY, boxW, boxH);
    }
    octx.fill();
    octx.stroke();

    octx.fillStyle = "#f4e3c1";
    octx.font = titleFont;
    octx.fillText(titleText, boxX + 20 * fontScale, boxY + 34 * fontScale);
    octx.fillStyle = "#e9be5f";
    octx.font = subFont;
    octx.fillText(subText, boxX + 20 * fontScale, boxY + 62 * fontScale);

    if (hasWSLegend && window.Poe2WeaponSets) {
      const legendItems = [{ color: ALLOC_GOLD, label: `主樹 ${expWsSum.mainPts}` }];
      if (expWsSum.s1 > 0) legendItems.push({ color: window.Poe2WeaponSets.SET_META["1"].color, label: `武器組 I ${expWsSum.s1}` });
      if (expWsSum.s2 > 0) legendItems.push({ color: window.Poe2WeaponSets.SET_META["2"].color, label: `武器組 II ${expWsSum.s2}` });
      if (expWsSum.s3 > 0) legendItems.push({ color: window.Poe2WeaponSets.SET_META["3"].color, label: `武器組 III ${expWsSum.s3}` });
      octx.font = legFont;
      let lx = boxX + 22 * fontScale;
      const ly = boxY + 90 * fontScale;
      for (const item of legendItems) {
        octx.fillStyle = item.color;
        octx.beginPath();
        octx.arc(lx + 5 * fontScale, ly - 5 * fontScale, 5.5 * fontScale, 0, Math.PI * 2);
        octx.fill();
        octx.fillStyle = "#e2e8f0";
        octx.fillText(item.label, lx + 16 * fontScale, ly);
        lx += octx.measureText(item.label).width + 34 * fontScale;
      }
    }
    octx.restore();

    const dataUrl = off.toDataURL("image/png");
    try {
      const res = await Backend.exportPNG(state.currentPlan.name, dataUrl);
      if (res && !res.canceled && res.savedPath) {
        showToast(d.pngExportedFmt(res.savedPath));
      } else {
        showToast("");
      }
    } catch (err) {
      showError(String(err.message || err));
    }
  }

  // ==================== Hover Card & Node Click Interaction ====================
  function kindLabel(kind) {
    const d = uiDict();
    if (kind === "keystone") return d.kindKeystone;
    if (kind === "notable") return d.kindNotable;
    if (kind === "jewel") return d.kindJewel;
    if (kind === "asc_start") return d.kindAscStart;
    if (kind === "start") return d.kindStart;
    return d.kindSmall;
  }

  function updateHoverState(nid, clientX, clientY) {
    state.lastPointerX = clientX;
    state.lastPointerY = clientY;
    const hc = document.getElementById("hoverCard");
    if (!nid || !state.tree) {
      if (state.hoveredNodeId !== null) {
        state.hoveredNodeId = null;
        state.hoverPreviewPath = [];
        state.hoverPreviewSet.clear();
        state.hoverPreviewRemote = false;
        state.hoverCutSet.clear();
        hc.classList.add("hidden");
        requestDraw();
      }
      return;
    }

    if (nid !== state.hoveredNodeId) {
      state.hoveredNodeId = nid;
      state.hoverPreviewPath = [];
      state.hoverPreviewSet.clear();
      state.hoverPreviewRemote = false;
      state.hoverCutSet.clear();

      const sNode = currentStartNode();
      const isAsc = !!(state.tree.ascNodes && state.tree.ascNodes[nid]);
      const isAlloc = isAsc ? state.currentPlan.ascAllocated.has(nid) : state.currentPlan.allocated.has(nid);
      const actWs = !isAsc && state.activeWeaponSet ? state.activeWeaponSet : "";
      const wsOwner = !isAsc && !isAlloc && window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodeWeaponSet(state.currentPlan, nid) : "";
      const rawHoverNode = rawNodeById(nid);
      let lockedUnlockPlan = null;

      if (nid !== sNode) {
        if (isAsc) {
          if (isAlloc) {
            state.hoverCutSet = computeCutNodes(nid);
          } else if (rawHoverNode?.condHidden && !isAscCondSatisfied(nid)) {
            lockedUnlockPlan = computeConditionalUnlockPlan(nid);
            if (lockedUnlockPlan && lockedUnlockPlan.addedNodes.length > 0) {
              state.hoverPreviewPath = lockedUnlockPlan.addedNodes;
              for (const x of lockedUnlockPlan.addedNodes) state.hoverPreviewSet.add(x);
            }
          } else {
            const p = shortestPathTo(nid);
            if (p) {
              state.hoverPreviewPath = p;
              for (const x of p) state.hoverPreviewSet.add(x);
            }
          }
        } else if (actWs && window.Poe2WeaponSets) {
          if (wsOwner === actWs) {
            state.hoverCutSet = computeWeaponSetCutNodes(actWs, nid);
          } else if (!isAlloc && !wsOwner) {
            if (rawHoverNode?.condHidden && !isMainCondSatisfiedForWeaponSet(nid, actWs) && isNodeStaticAllowed(nid)) {
              lockedUnlockPlan = computeConditionalUnlockPlan(nid);
              if (lockedUnlockPlan && lockedUnlockPlan.addedNodes.length > 0) {
                state.hoverPreviewPath = lockedUnlockPlan.addedNodes;
                for (const x of lockedUnlockPlan.addedNodes) state.hoverPreviewSet.add(x);
              }
            } else if (
              rawHoverNode &&
              !window.Poe2WeaponSets.isGlobalOnlyKind(rawHoverNode.kind) &&
              isNodeStaticAllowed(nid) &&
              isMainCondSatisfiedForWeaponSet(nid, actWs)
            ) {
              const p = window.Poe2WeaponSets.shortestPathInSet(actWs, nid, {
                plan: state.currentPlan,
                tree: state.tree,
                rootSet: new Set(getActiveRootNodes()),
                connectedMain: connectedAllocatedBase(state.currentPlan.allocated),
                adj: state.adj,
                allowNode: isNodeStaticAllowed,
                isCondOk: (v, condSet) => isMainCondSatisfied(v, condSet || state.currentPlan.allocated),
                edgeGeoTie: edgeGeoTieJS,
              });
              if (p && p.length > 0) {
                state.hoverPreviewPath = p;
                for (const x of p) state.hoverPreviewSet.add(x);
              }
            }
          }
        } else if (isAlloc) {
          state.hoverCutSet = computeCutNodes(nid);
        } else if (rawHoverNode?.condHidden && !isMainCondSatisfied(nid) && isNodeStaticAllowed(nid)) {
          lockedUnlockPlan = computeConditionalUnlockPlan(nid);
          if (lockedUnlockPlan && lockedUnlockPlan.addedNodes.length > 0) {
            state.hoverPreviewPath = lockedUnlockPlan.addedNodes;
            for (const x of lockedUnlockPlan.addedNodes) state.hoverPreviewSet.add(x);
          }
        } else if (isNodeAllocatable(nid)) {
          const p = shortestPathTo(nid);
          if ((!p || p.length > 1) && canNodeAllocateRemotely(nid)) {
            state.hoverPreviewPath = [nid];
            state.hoverPreviewSet.add(nid);
            state.hoverPreviewRemote = true;
          } else if (p) {
            state.hoverPreviewPath = p;
            for (const x of p) state.hoverPreviewSet.add(x);
          }
        }
      }

      const nv = resolveNodeView(nid);
      const d = uiDict();
      let badgeCls = "kind-badge";
      if (nv.kind === "keystone") badgeCls += " keystone";
      else if (nv.kind === "jewel") badgeCls += " jewel";
      else if (nv.condHidden) badgeCls += " cond-hidden";
      else if (nv.oracle) badgeCls += " oracle";

      const statsHtml = (nv.stats || []).map((s) => `<div>${highlightStatHtml(s)}</div>`).join("");
      const atdHtml = nv.kind === "jewel" && !isAsc ? renderAgainstDarknessCardHtml(computeAgainstDarknessStats(nid)) : "";
      const fnHtml = nv.kind === "keystone" && !isAsc ? renderFromNothingCardHtml(computeFromNothingStats(nid)) : "";
      let anointHtml = "";
      if (!isAsc && nv.recipe && nv.recipe.length > 0) {
        const isCurAnoint = state.currentPlan.anointedNodeId === nid;
        let saveHint = "";
        if (isCurAnoint) {
          saveHint = state.prefs.language === "en" ? "✓ Active Amulet Anoint (0 pts)" : "✓ 当前已设为项链涂油（免连线 0 点生效）";
        } else if (isAlloc) {
          const refSet = computeAnointRefundNodes(nid);
          saveHint =
            refSet.size > 0
              ? (state.prefs.language === "en" ? `Switch to Anoint: refunds ${refSet.size} pt(s)` : `改为项链涂油可退回 ${refSet.size} 点过路天赋`)
              : (state.prefs.language === "en" ? "Allocated on main branch" : "当前位于主干连线上");
        } else if (wsOwner && window.Poe2WeaponSets) {
          const wsCutCnt = computeWeaponSetCutNodes(wsOwner, nid).size;
          const wsShort = window.Poe2WeaponSets.SET_META[wsOwner]?.short || wsOwner;
          saveHint =
            state.prefs.language === "en"
              ? `Allocated in Set ${wsShort} (Anoint saves ${wsCutCnt} WS pt)`
              : `已分配于組 ${wsShort}（改为涂油可退回組 ${wsShort} ${wsCutCnt} 点）`;
        } else if (nv.refOnly) {
          saveHint = state.prefs.language === "en" ? "Anoint-exclusive Notable" : "涂油专属核心天赋";
        } else if (actWs && state.hoverPreviewPath.length > 0 && window.Poe2WeaponSets) {
          const wsShort = window.Poe2WeaponSets.SET_META[actWs]?.short || actWs;
          saveHint =
            state.prefs.language === "en"
              ? `Anoint saves ${state.hoverPreviewPath.length} Set ${wsShort} pt(s)`
              : `项链涂油可省武器組 ${wsShort} ${state.hoverPreviewPath.length} 点`;
        } else if (!actWs && state.hoverPreviewPath.length > 0) {
          saveHint =
            state.prefs.language === "en"
              ? `Anoint saves ${state.hoverPreviewPath.length} travel pt(s)`
              : `项链涂油可省 ${state.hoverPreviewPath.length} 点过路天赋`;
        }
        anointHtml = `
          <div class="hc-anoint-box">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px;">
              <b style="color:#7dd3fc">${state.prefs.language === "en" ? "💧 Amulet Anoint" : "💧 項鏈塗油配方"}</b>
              ${saveHint ? `<span style="color:#fde047;font-weight:700">${escapeHtml(saveHint)}</span>` : ""}
            </div>
            <div class="emotion-pills-row">${formatAnointRecipePillsHtml(nv.recipe, false)}</div>
          </div>
        `;
      }
      let condUnlockHtml = "";
      if (nv.condHidden && nv.unlock && nv.unlock.nodes && nv.unlock.nodes.length > 0) {
        const isEn = state.prefs.language === "en";
        const condMet = isAsc ? isAscCondSatisfied(nid) : isMainCondSatisfied(nid);
        const gateBadges = nv.unlock.nodes
          .map((rawG) => {
            const g = String(rawG);
            if (isAsc && !state.tree.ascNodes[g]) {
              const ov = state.tree.overrides[g];
              const pId = findVariantParentNodeId(nv.asc, g);
              const met = pId && state.currentPlan.ascAllocated.has(pId) && String(state.currentPlan.choices[pId] || "") === g;
              const nm = ov ? formatBiName(ov.name) : g;
              return `<span class="hidden-gate-pill ${met ? "met" : ""}">${met ? "✓" : "✗"} ${escapeHtml(nm)}</span>`;
            }
            const gnv = resolveNodeView(g);
            const met = isAsc ? state.currentPlan.ascAllocated.has(g) : state.currentPlan.allocated.has(g);
            return `<span class="hidden-gate-pill ${met ? "met" : ""}">${met ? "✓" : "✗"} ${escapeHtml(gnv?.shortName || g)}</span>`;
          })
          .join("");
        const actionTxt = condMet
          ? (isEn ? "🔓 Condition met — ready to allocate!" : "🔓 前置条件已全部达成，可直接点亮！")
          : lockedUnlockPlan && lockedUnlockPlan.addedNodes.length > 0
          ? (isEn
              ? `🔒 Hidden Passive — Click to allocate gates + unlock (+${lockedUnlockPlan.addedNodes.length} pts)`
              : `🔒 条件隐藏天赋 — 左键一键连同前置点亮（共需 +${lockedUnlockPlan.addedNodes.length} 点）`)
          : (isEn ? "🔒 Hidden Passive — Requires prerequisite passives" : "🔒 达成下列前置条件后显现并解锁");
        condUnlockHtml = `
          <div class="hc-unlock-box ${condMet ? "unlocked" : ""}">
            <div style="font-weight:700;color:${condMet ? "#6ee7b7" : "#e9d5ff"}">${escapeHtml(actionTxt)}</div>
            <div class="hidden-gates-row">${gateBadges}</div>
          </div>
        `;
      }

      const metaLines = [];

      if (nv.placeholder && nv.replacedByChoice) {
        const pNv = resolveNodeView(nv.replacedByChoice);
        metaLines.push(
          `<div style="color:#c4b5fd;font-weight:700">${
            state.prefs.language === "en"
              ? `Click to choose a Warband on "${pNv?.shortName || "Lessons in War"}" to reveal 4 hidden Notables`
              : `左键点击选择「${pNv?.shortName || "戰爭教訓"}」军团分支（紅刃 / 啞風 / 布琳洛特）以揭露 4 个隐藏核心天赋`
          }</div>`
        );
      } else if (nv.variants && nv.variants.length > 0) {
        metaLines.push(
          `<div style="color:#fde68a;font-weight:700">${
            state.prefs.language === "en"
              ? `Multi-choice Ascendancy (${nv.variants.length} variants) — Click / Right-click to choose effect`
              : `升华多选分支（共 ${nv.variants.length} 项效果）— 左键/右键选择或切换效果`
          }</div>`
        );
      }

      const preview = state.flags.legionShowcase && showSeedTab && !isAsc && seedPreview?.rows.get(nid);
      if (preview) {
        metaLines.unshift('<div style="color:#ffda82">种子 ' + seedPreview.seed + ' · ' +
          escapeHtml(preview.name) + '<br>' + escapeHtml(preview.text) + '</div>');
      }
      if (nv.kind === "jewel" && nv.legionKeystones && nv.legionKeystones.length > 0) {
        const ksText = nv.legionKeystones
          .map((w) => `${resolveNodeView(w.id)?.shortName || w.id} (${w.distBase}/1050)`)
          .join(" + ");
        metaLines.push(`<div style="color:${LEGION_VIOLET};font-weight:700">◈ 军团珠宝可包裹基石：${escapeHtml(ksText)}</div>`);
      }

      if (nv.refOnly) {
        metaLines.push(`<div>${escapeHtml(d.refOnlyNote)}</div>`);
      } else if (nv.oracle && !isOracleActive()) {
        metaLines.push(`<div>${escapeHtml(d.oracleLockedNote)}</div>`);
      } else if (!nv.placeholder && nid !== sNode && nv.kind !== "asc_start") {
        if (nv.kind === "jewel" && !isAsc) {
          metaLines.push(`<div style="color:${CYAN}">${escapeHtml(d.socketClickHint)}</div>`);
        } else if (nv.kind === "keystone" && !isAsc) {
          metaLines.push(`<div style="color:${GOLD}">${escapeHtml(d.keystoneClickHint)}</div>`);
        }
        if (isAlloc) {
          if (actWs) {
            metaLines.push(`<div style="color:var(--gold)">✓ 已分配于共享主天赋树（切回「主樹」可取消分配）</div>`);
          } else {
            metaLines.push(`<div class="cut-line">${escapeHtml(d.cutCostFmt(state.hoverCutSet.size))}</div>`);
          }
          if (nv.attr) metaLines.push(`<div>${escapeHtml(d.attrRightClickHint)}</div>`);
        } else if (wsOwner && window.Poe2WeaponSets) {
          const wMeta = window.Poe2WeaponSets.SET_META[wsOwner];
          if (actWs === wsOwner) {
            metaLines.push(`<div class="cut-line" style="color:${wMeta.border}">取消将退回${escapeHtml(wMeta.fullLabel)} ${state.hoverCutSet.size} 点</div>`);
          } else if (!actWs) {
            metaLines.push(
              `<div style="color:${wMeta.border}">✓ 当前属于${escapeHtml(wMeta.fullLabel)}（左键提入共享主树${
                state.hoverPreviewPath.length > 0 ? `需 ${state.hoverPreviewPath.length} 点` : ""
              } · 切至${escapeHtml(wMeta.label)}可取消）</div>`
            );
          } else {
            metaLines.push(`<div style="color:${wMeta.border}">已被${escapeHtml(wMeta.fullLabel)}占用（武器组之间节点互斥，切回主树可提为共享点）</div>`);
          }
          if (nv.attr) metaLines.push(`<div>${escapeHtml(d.attrRightClickHint)}</div>`);
        } else if (actWs && window.Poe2WeaponSets?.isGlobalOnlyKind(nv.kind)) {
          metaLines.push(`<div style="color:var(--gold)">基石与珠宝插槽须由共享主树分配（Ctrl + 左键可设为主树偏爱）</div>`);
        } else if (lockedUnlockPlan && lockedUnlockPlan.addedNodes.length > 0) {
          // Already detailed in condUnlockHtml
        } else if (state.hoverPreviewRemote) {
          metaLines.push(`<div class="cost-line">${escapeHtml(d.remoteAllocHint)}</div>`);
        } else if (state.hoverPreviewPath.length > 0) {
          if (actWs && window.Poe2WeaponSets) {
            const wMeta = window.Poe2WeaponSets.SET_META[actWs];
            metaLines.push(
              `<div class="cost-line" style="color:${wMeta.border}">${escapeHtml(wMeta.fullLabel)}连接路径需要 ${state.hoverPreviewPath.length} 点</div>`
            );
          } else {
            metaLines.push(`<div class="cost-line">${escapeHtml(d.pathCostFmt(state.hoverPreviewPath.length))}</div>`);
          }
        }
        if (!isAsc) {
          const pGrp = window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, nid) : (state.currentPlan.preferred.has(nid) ? "main" : "");
          const actMode = state.activeWeaponSet || "main";
          const actLabel = actMode === "main" ? "主树" : `武器組 ${window.Poe2WeaponSets?.SET_META[actMode]?.short || actMode}`;
          let pText = d.prefIdleHint;
          if (pGrp === "main") {
            pText = actMode === "main" ? d.prefActiveHint : `★ 已设为主树共享偏爱（Ctrl + 左键可移至${actLabel}偏爱）`;
          } else if (pGrp) {
            const gShort = window.Poe2WeaponSets?.SET_META[pGrp]?.short || pGrp;
            pText = pGrp === actMode
              ? `★ 已设为武器組 ${gShort} 偏爱（Ctrl + 左键取消）`
              : `★ 已设为武器組 ${gShort} 偏爱（Ctrl + 左键移至${actLabel}偏爱）`;
          } else if (actMode !== "main") {
            pText = `Ctrl + 左键设为「${actLabel} ★ 偏爱」 · 右键查看详情`;
          }
          metaLines.push(`<div class="pref-line">${escapeHtml(pText)}</div>`);
        }
      }

      hc.innerHTML = `
        <div class="hc-top">
          <span class="hc-title">${escapeHtml(nv.name || "#" + nid)}</span>
          <span class="${badgeCls}">${escapeHtml(nv.condHidden ? (state.prefs.language === "en" ? "Hidden " + kindLabel(nv.kind) : "隐藏" + kindLabel(nv.kind)) : kindLabel(nv.kind))}</span>
        </div>
        ${statsHtml ? `<div class="hc-stats">${statsHtml}</div>` : ""}
        ${condUnlockHtml}
        ${atdHtml}
        ${fnHtml}
        ${anointHtml}
        ${metaLines.length ? `<div class="hc-meta">${metaLines.join("")}</div>` : ""}
      `;
      hc.classList.toggle("hidden", state.jewelPopoverNodeId === nid);
      requestDraw();
    } else if (state.jewelPopoverNodeId === nid) {
      hc.classList.add("hidden");
    }

    const vp = document.getElementById("treeViewport");
    const rect = vp.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const cw = hc.offsetWidth || 280;
    const ch = hc.offsetHeight || 120;
    let tx = lx + 16;
    let ty = ly + 16;
    if (tx + cw > vp.clientWidth - 10) tx = Math.max(10, lx - cw - 16);
    if (ty + ch > vp.clientHeight - 10) ty = Math.max(10, ly - ch - 16);
    hc.style.left = `${Math.round(tx)}px`;
    hc.style.top = `${Math.round(ty)}px`;
  }

  function unlockAndAllocateConditionalNode(nid) {
    const plan = computeConditionalUnlockPlan(nid);
    if (!plan || plan.addedNodes.length === 0) return false;
    const nv = resolveNodeView(nid);
    pushUndo();
    if (plan.isAsc) {
      for (const p of plan.addedNodes) state.currentPlan.ascAllocated.add(p);
    } else {
      const defAttr = defaultAttrForClass(state.currentPlan.classId);
      for (const p of plan.addedNodes) {
        state.currentPlan.allocated.add(p);
        state.currentPlan.remoteOrigins.delete(p);
        if (state.tree.nodes[p]?.attr && !state.currentPlan.choices[p]) {
          state.currentPlan.choices[p] = defAttr;
        }
      }
    }
    reconcileAllocations();
    state.dirty = true;
    state.hoveredNodeId = null;
    refreshAllUI();
    showToast(
      state.prefs.language === "en"
        ? `Unlocked & allocated hidden passive "${nv?.shortName || nid}" (+${plan.addedNodes.length} pts)!`
        : `已达成前置条件并点亮隐藏天赋「${nv?.shortName || nid}」（共新增 +${plan.addedNodes.length} 点）！可用 Ctrl+Z 撤销。`
    );
    return true;
  }

  function allocateOrUnallocateNode(nid) {
    const sNode = currentStartNode();
    if (!nid || nid === sNode) return;
    const nv = resolveNodeView(nid);
    if (!nv || nv.refOnly || nv.kind === "asc_start") return;

    // Ascendancy node
    if (nv.asc) {
      const asc = getActiveAsc();
      if (!asc || nv.asc !== asc.baseAscId) return;
      if (nv.placeholder && nv.replacedByChoice) {
        openNodeDetailsModal(nv.replacedByChoice);
        return;
      }
      if (state.currentPlan.ascAllocated.has(nid)) {
        const cut = computeCutNodes(nid);
        if (cut.size > 0) {
          pushUndo();
          for (const c of cut) state.currentPlan.ascAllocated.delete(c);
          reconcileAllocations();
          state.dirty = true;
          state.hoveredNodeId = null;
          refreshAllUI();
        }
      } else {
        if (nv.condHidden && !isAscCondSatisfied(nid)) {
          unlockAndAllocateConditionalNode(nid);
          return;
        }
        const path = shortestPathTo(nid);
        if (!path || path.length === 0) return;
        pushUndo();
        for (const p of path) state.currentPlan.ascAllocated.add(p);
        if (asc.baseAscId === "Druid1" && state.currentPlan.ascAllocated.has("5571") && !state.currentPlan.allowOracle) {
          state.currentPlan.allowOracle = true;
          showToast(
            state.prefs.language === "en"
              ? 'Allocated "The Unseen Path" — 176 Oracle hidden passives unlocked on main tree!'
              : "已点亮「未見之道」，主天赋树 176 点天啟先知隐藏路线已自动解锁！"
          );
        }
        reconcileAllocations();
        state.dirty = true;
        state.hoveredNodeId = null;
        refreshAllUI();
        if (nv.variants && nv.variants.length > 0 && !state.currentPlan.choices[nid]) {
          openNodeDetailsModal(nid);
        }
      }
      return;
    }

    const activeSetForCond = state.activeWeaponSet || "";
    const condSatisfiedNow = activeSetForCond ? isMainCondSatisfiedForWeaponSet(nid, activeSetForCond) : isMainCondSatisfied(nid);
    if (nv.condHidden && !condSatisfiedNow && isNodeStaticAllowed(nid)) {
      unlockAndAllocateConditionalNode(nid);
      return;
    }

    if (!isNodeStaticAllowed(nid) || !condSatisfiedNow) {
      showError(uiDict().oracleLockedNote);
      return;
    }

    if (state.activeWeaponSet && window.Poe2WeaponSets) {
      const setKey = state.activeWeaponSet;
      const wsMap = window.Poe2WeaponSets.ensureWeaponSetsMap(state.currentPlan);
      const caps = window.Poe2WeaponSets.getCapabilities(state.currentPlan);
      if (setKey === "3" && caps.maxSets < 3) {
        showToast("武器組 III 為決鬥者 · 萬兵之主限定，請先將升華切換為「萬兵之主」。");
        return;
      }
      if (state.currentPlan.allocated.has(nid)) {
        showToast("此節點屬於共享主天賦樹；切回「主樹」模式可取消。");
        return;
      }
      const rawTarget = state.tree.nodes[nid];
      if (rawTarget && window.Poe2WeaponSets.isGlobalOnlyKind(rawTarget.kind)) {
        showToast("基石與珠寶插槽在 PoE2 中必須由共享主樹分配，請切回「主樹」點亮或按 Ctrl + 左鍵設為主樹偏愛。");
        return;
      }
      const ownArr = wsMap[setKey];
      if (ownArr.includes(nid)) {
        const cut = computeWeaponSetCutNodes(setKey, nid);
        if (cut.size > 0) {
          pushUndo();
          wsMap[setKey] = ownArr.filter((x) => !cut.has(x));
          reconcileAllocations();
          state.dirty = true;
          state.hoveredNodeId = null;
          refreshAllUI();
        }
        return;
      }
      const path = window.Poe2WeaponSets.shortestPathInSet(setKey, nid, {
        plan: state.currentPlan,
        tree: state.tree,
        rootSet: new Set(getActiveRootNodes()),
        connectedMain: connectedAllocatedBase(state.currentPlan.allocated),
        adj: state.adj,
        allowNode: isNodeStaticAllowed,
        isCondOk: (v, condSet) => isMainCondSatisfied(v, condSet || state.currentPlan.allocated),
        edgeGeoTie: edgeGeoTieJS,
      });
      if (!path || path.length === 0) {
        showToast("該節點已被其他武器組佔用或無法從當前主樹/本武器組連通。");
        return;
      }
      if (ownArr.length + path.length > caps.budget) {
        showToast(`武器組 ${window.Poe2WeaponSets.SET_META[setKey]?.short || setKey} 超出點數上限（${ownArr.length + path.length}/${caps.budget}）`);
        return;
      }
      pushUndo();
      const defAttr = defaultAttrForClass(state.currentPlan.classId);
      for (const p of path) {
        if (!wsMap[setKey].includes(p)) wsMap[setKey].push(p);
        if (state.tree.nodes[p]?.attr && !state.currentPlan.choices[p]) {
          state.currentPlan.choices[p] = defAttr;
        }
      }
      reconcileAllocations();
      state.dirty = true;
      state.hoveredNodeId = null;
      refreshAllUI();
      return;
    }

    if (state.currentPlan.allocated.has(nid)) {
      const cut = computeCutNodes(nid);
      if (cut.size > 0) {
        pushUndo();
        for (const c of cut) {
          state.currentPlan.allocated.delete(c);
          state.currentPlan.remoteOrigins.delete(c);
        }
        reconcileAllocations();
        if (window.Poe2WeaponSets && state.currentPlan.weaponSets) {
          const rSet = new Set(getAllStartNodes());
          for (const k of ["1", "2", "3"]) {
            window.Poe2WeaponSets.pruneDisconnectedInSet(k, {
              allocated: Array.from(state.currentPlan.allocated),
              weaponSets: state.currentPlan.weaponSets,
            }, rSet, state.adj);
          }
        }
        state.dirty = true;
        state.hoveredNodeId = null;
        refreshAllUI();
      }
    } else {
      const path = shortestPathTo(nid);
      const defAttr = defaultAttrForClass(state.currentPlan.classId);
      if ((!path || path.length > 1) && canNodeAllocateRemotely(nid)) {
        pushUndo();
        state.currentPlan.allocated.add(nid);
        state.currentPlan.remoteOrigins.add(nid);
        if (state.tree.nodes[nid]?.attr && !state.currentPlan.choices[nid]) {
          state.currentPlan.choices[nid] = defAttr;
        }
        reconcileAllocations();
        state.dirty = true;
        state.hoveredNodeId = null;
        refreshAllUI();
        return;
      }
      if (!path || path.length === 0) return;
      pushUndo();
      for (const p of path) {
        state.currentPlan.allocated.add(p);
        state.currentPlan.remoteOrigins.delete(p);
        if (state.tree.nodes[p]?.attr && !state.currentPlan.choices[p]) {
          state.currentPlan.choices[p] = defAttr;
        }
      }
      reconcileAllocations();
      state.dirty = true;
      state.hoveredNodeId = null;
      refreshAllUI();
    }
  }

  function handleNodeClick(nid, ctrlKey) {
    const sNode = currentStartNode();
    if (!nid || nid === sNode) return;
    const nv = resolveNodeView(nid);
    if (!nv || nv.refOnly || nv.kind === "asc_start") return;

    if (ctrlKey && !nv.asc) {
      togglePreferredNode(nid);
      return;
    }

    // Left-clicking a main-tree Jewel Socket OR Keystone opens its anchored Control Popover
    // (Keystone Popover provides individual From Nothing ON/OFF switch + 1-click Allocate & Prefer!)
    if ((nv.kind === "jewel" || nv.kind === "keystone") && !nv.asc) {
      openJewelPopover(nid);
      return;
    }

    // Left-clicking a Duelist1 Warband placeholder or an already-allocated multi-variant Ascendancy node opens its Variant Picker!
    if (nv.asc && nv.placeholder && nv.replacedByChoice) {
      closeJewelPopover();
      openNodeDetailsModal(nv.replacedByChoice);
      return;
    }
    if (nv.asc && nv.variants && nv.variants.length > 0 && state.currentPlan.ascAllocated.has(nid)) {
      closeJewelPopover();
      openNodeDetailsModal(nid);
      return;
    }

    closeJewelPopover();
    allocateOrUnallocateNode(nid);
  }

  function togglePreferredNode(nid, explicitGroup = undefined) {
    const base = state.tree.nodes[nid];
    if (!base || base.kind === "start" || base.refOnly) return;
    if (!window.Poe2WeaponSets) {
      pushUndo();
      if (state.currentPlan.preferred.has(nid)) state.currentPlan.preferred.delete(nid);
      else state.currentPlan.preferred.add(nid);
      state.dirty = true;
      state.hoveredNodeId = null;
      refreshAllUI();
      if (state.jewelPopoverNodeId === nid) renderJewelPopover();
      return;
    }

    let targetGroup = explicitGroup !== undefined ? explicitGroup : (state.activeWeaponSet || "main");
    if (targetGroup === "3") {
      const caps = window.Poe2WeaponSets.getCapabilities(state.currentPlan);
      if (caps.maxSets < 3) {
        showToast("武器組 III 為決鬥者 · 萬兵之主限定（選擇「萬兵之主」升華即默認解鎖第 3 組 + 30 點上限）。");
        return;
      }
    }

    let promotedGlobal = false;
    if ((targetGroup === "1" || targetGroup === "2" || targetGroup === "3") && window.Poe2WeaponSets.isGlobalOnlyKind(base.kind)) {
      targetGroup = "main";
      promotedGlobal = true;
    }

    const curGroup = window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, nid);
    const nextGroup = targetGroup === "" || curGroup === targetGroup ? "" : targetGroup;

    pushUndo();
    window.Poe2WeaponSets.setNodePreferredGroup(state.currentPlan, nid, nextGroup);
    state.dirty = true;
    state.hoveredNodeId = null;
    refreshAllUI();
    if (state.jewelPopoverNodeId === nid) renderJewelPopover();

    const nv = resolveNodeView(nid);
    if (promotedGlobal && nextGroup === "main") {
      showToast(`基石與珠寶插槽在 PoE2 中為全局共享節點，已將「${nv?.shortName || nid}」設為主樹 ★ 偏愛。`);
    } else if (nextGroup === "1" || nextGroup === "2" || nextGroup === "3") {
      const meta = window.Poe2WeaponSets.SET_META[nextGroup];
      showToast(`已將「${nv?.shortName || nid}」設為 ${meta.fullLabel} ★ 偏愛`);
    }
  }

  function extractAllocatedAsPreferred() {
    if (!window.Poe2WeaponSets) return;
    const ws = window.Poe2WeaponSets.ensureWeaponSetsMap(state.currentPlan);
    const mainTargets = [];
    for (const id of state.currentPlan.allocated) {
      const nd = state.tree.nodes[id];
      if (nd && !nd.refOnly && (nd.kind === "keystone" || nd.kind === "notable" || nd.kind === "jewel")) {
        mainTargets.push(id);
      }
    }
    const wsTargets = { "1": [], "2": [], "3": [] };
    let wsCnt = 0;
    for (const k of ["1", "2", "3"]) {
      for (const id of ws[k] || []) {
        const nd = state.tree.nodes[id];
        if (nd && !nd.refOnly && nd.kind === "notable") {
          wsTargets[k].push(id);
          wsCnt++;
        }
      }
    }
    if (mainTargets.length === 0 && wsCnt === 0) {
      showToast("当前尚未点亮任何核心大点、基石或珠宝孔可供提取。");
      return;
    }
    pushUndo();
    state.currentPlan.preferred = new Set(mainTargets);
    state.currentPlan.weaponSetPreferred = {
      "1": Array.from(new Set(wsTargets["1"])),
      "2": Array.from(new Set(wsTargets["2"])),
      "3": Array.from(new Set(wsTargets["3"])),
    };
    state.dirty = true;
    refreshAllUI();
    showToast(
      `已从当前加点提取偏爱：主树 ${mainTargets.length} 个` +
        (wsCnt > 0 ? ` · 組I ${wsTargets["1"].length} / 組II ${wsTargets["2"].length}${wsTargets["3"].length > 0 ? ` / 組III ${wsTargets["3"].length}` : ""}` : "") +
        "！可点击「仅按偏爱重算」优化路线。"
    );
  }

  // ==================== Auto-Generate Optimal Route (Steiner, Multi-Weapon-Set & Jewel-Seeking Solver) ====================
  async function runAutoGenerate(keepAllocated = true) {
    const d = uiDict();
    if (state.solving) return;
    const isMaxJewels = state.genMode === "max_jewels";
    const prefCounts = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getPreferredCounts(state.currentPlan)
      : { total: state.currentPlan.preferred.size, wsTotal: 0 };
    if (prefCounts.total === 0 && !state.currentPlan.requiredSockets?.size && (!isMaxJewels || state.currentPlan.allocated.size === 0)) {
      showError(d.noPrefWarn);
      return;
    }
    hideError();
    closeAllPopovers();
    closeJewelPopover();

    state.solving = true;
    document.getElementById("genIdleRow").classList.add("hidden");
    document.getElementById("genBusyRow").classList.remove("hidden");
    document.getElementById("genProgressFill").style.width = "12%";
    document.getElementById("lblGenStage").textContent = d.stagePrep;

    try {
      reconcileAllocations();
      const remInputs = collectRemoteSolverInputs();
      const prefArr = Array.from(state.currentPlan.preferred).sort();
      const caps = window.Poe2WeaponSets
        ? window.Poe2WeaponSets.getCapabilities(state.currentPlan)
        : { maxSets: 2, budget: 24 };
      const wspClean = {
        "1": ((state.currentPlan.weaponSetPreferred && state.currentPlan.weaponSetPreferred["1"]) || []).slice().sort(),
        "2": ((state.currentPlan.weaponSetPreferred && state.currentPlan.weaponSetPreferred["2"]) || []).slice().sort(),
        "3": caps.maxSets >= 3 ? ((state.currentPlan.weaponSetPreferred && state.currentPlan.weaponSetPreferred["3"]) || []).slice().sort() : [],
      };
      const wsClean = {
        "1": ((state.currentPlan.weaponSets && state.currentPlan.weaponSets["1"]) || []).slice(),
        "2": ((state.currentPlan.weaponSets && state.currentPlan.weaponSets["2"]) || []).slice(),
        "3": caps.maxSets >= 3 ? ((state.currentPlan.weaponSets && state.currentPlan.weaponSets["3"]) || []).slice() : [],
      };
      // Smart KeepAllocated: if the current tree has NO unstarred manual major nodes (notable/keystone/jewel)
      // beyond preferred/weaponSetPreferred/requiredSockets, run a clean global replan so removing stars or
      // tweaking weapon sets never leaves stale dead-end +5 Attribute stubs or outdated travel branches behind.
      let effectiveKeepAllocated = isMaxJewels ? false : !!keepAllocated;
      if (effectiveKeepAllocated) {
        const allPrefSet = new Set([
          ...prefArr,
          ...wspClean["1"],
          ...wspClean["2"],
          ...wspClean["3"],
          ...(remInputs.requiredSockets || []),
          ...state.currentPlan.remoteOrigins,
        ]);
        let hasUnstarredMajor = false;
        const checkMajor = (id) => {
          if (allPrefSet.has(id)) return false;
          const nd = state.tree.nodes[id];
          return !!(nd && (nd.kind === "notable" || nd.kind === "keystone" || nd.kind === "jewel"));
        };
        for (const a of state.currentPlan.allocated) {
          if (checkMajor(a)) {
            hasUnstarredMajor = true;
            break;
          }
        }
        if (!hasUnstarredMajor) {
          for (const k of ["1", "2", "3"]) {
            for (const wid of wsClean[k]) {
              if (checkMajor(wid)) {
                hasUnstarredMajor = true;
                break;
              }
            }
            if (hasUnstarredMajor) break;
          }
        }
        if (!hasUnstarredMajor) {
          effectiveKeepAllocated = false;
        }
      }

      const hasWsTargets =
        wspClean["1"].length > 0 ||
        wspClean["2"].length > 0 ||
        wspClean["3"].length > 0 ||
        (effectiveKeepAllocated && !isMaxJewels && (wsClean["1"].length > 0 || wsClean["2"].length > 0 || wsClean["3"].length > 0));

      let variation = 0;
      if (isMaxJewels) {
        const sig = `${state.currentPlan.classId}|${state.maxExtraPerJewel}|${prefArr.join(",")}|${wspClean["1"].join(",")}|${wspClean["2"].join(",")}|${wspClean["3"].join(",")}`;
        if (sig === state.lastMaxJewelsSig && state.currentPlan.allocated.size > 0) {
          state.maxJewelsVariation = (state.maxJewelsVariation + 1) % 6;
        } else {
          state.maxJewelsVariation = 0;
          state.lastMaxJewelsSig = sig;
        }
        variation = state.maxJewelsVariation;
      } else {
        state.maxJewelsVariation = 0;
        state.lastMaxJewelsSig = "";
      }

      const req = {
        classId: state.currentPlan.classId,
        extraStartNodes: getActiveExtraStartClasses().map((c) => c.startNode),
        allowOracle: isOracleActive(),
        keepAllocated: effectiveKeepAllocated,
        allocated: Array.from(state.currentPlan.allocated).filter((x) => !state.currentPlan.remoteOrigins.has(x)),
        preferred: prefArr,
        weaponSets: hasWsTargets ? wsClean : undefined,
        weaponSetPreferred: hasWsTargets ? wspClean : undefined,
        weaponSetBudget: caps.budget,
        maxWeaponSets: caps.maxSets,
        remoteAllocated: remInputs.remoteAllocated,
        remoteEligible: remInputs.remoteEligible,
        requiredSockets: remInputs.requiredSockets,
        mode: isMaxJewels ? "max_jewels" : "min_points",
        maxExtraPerJewel: state.maxExtraPerJewel,
        pointCap: state.tree.maxPoints || 123,
        variation,
      };

      const res = await Backend.solve(req, { solveInBrowser });
      // Check the actual post-reconciliation allocation before touching history.
      if (res.weaponSets) {
        const original = state.currentPlan;
        const trial = {...original, allocated:new Set(res.allocated || []),
          remoteOrigins:new Set(res.remoteAllocated || []), ascAllocated:new Set(original.ascAllocated),
          weaponSets:cloneWeaponSetRecord(res.weaponSets)};
        const matches = (ids, set) => ids.length === set.size && ids.every(id => set.has(id));
        try {
          state.currentPlan = trial;
          reconcileAllocations();
          const byGroup = ["1","2","3"].every(k =>
            matches(res.weaponSets[k] || [], new Set(trial.weaponSets[k])) &&
            (req.weaponSetPreferred?.[k] || []).every(id => trial.allocated.has(id) || trial.weaponSets[k].includes(id)));
          if (!byGroup || !matches(res.allocated || [], trial.allocated) ||
              ![...req.preferred,...req.requiredSockets].every(id => trial.allocated.has(id))) {
            throw new Error("应用后会丢失天赋或武器组目标，已保留原方案。");
          }
        } finally {
          state.currentPlan = original;
          recomputeJewelCoverage();
        }
      }
      const prevSet = state.currentPlan.allocated;
      const resArr = res.allocated || [];
      let changed = resArr.length !== prevSet.size;
      if (!changed) {
        for (const id of resArr) {
          if (!prevSet.has(id)) {
            changed = true;
            break;
          }
        }
      }
      if (!changed && res.weaponSets) {
        for (const k of ["1", "2", "3"]) {
          const oldW = (state.currentPlan.weaponSets && state.currentPlan.weaponSets[k]) || [];
          const newW = res.weaponSets[k] || [];
          if (oldW.length !== newW.length || newW.some((x) => !oldW.includes(x))) {
            changed = true;
            break;
          }
        }
      }

      const applySolvedWeaponSetsAndChoices = () => {
        if (res.weaponSets) {
          state.currentPlan.weaponSets = {
            "1": Array.isArray(res.weaponSets["1"]) ? res.weaponSets["1"].slice() : [],
            "2": Array.isArray(res.weaponSets["2"]) ? res.weaponSets["2"].slice() : [],
            "3": Array.isArray(res.weaponSets["3"]) ? res.weaponSets["3"].slice() : [],
          };
        } else if (!effectiveKeepAllocated && window.Poe2WeaponSets) {
          // Replanning strictly from preferred with zero weapon-set targets: clear stale non-preferred weapon-set allocations
          state.currentPlan.weaponSets = { "1": [], "2": [], "3": [] };
        }
        const defAttr = defaultAttrForClass(state.currentPlan.classId);
        for (const a of state.currentPlan.allocated) {
          if (state.tree.nodes[a]?.attr && !state.currentPlan.choices[a]) {
            state.currentPlan.choices[a] = defAttr;
          }
        }
        for (const k of ["1", "2", "3"]) {
          for (const wid of (state.currentPlan.weaponSets && state.currentPlan.weaponSets[k]) || []) {
            if (state.tree.nodes[wid]?.attr && !state.currentPlan.choices[wid]) {
              state.currentPlan.choices[wid] = defAttr;
            }
          }
        }
      };

      if (isMaxJewels) {
        const gained = res.gainedJewels || [];
        state.gainedJewelHighlightSet = new Set(gained);
        if (changed || !keepAllocated) {
          pushUndo();
          state.currentPlan.allocated = new Set(resArr);
          state.currentPlan.remoteOrigins = new Set(res.remoteAllocated || []);
          applySolvedWeaponSetsAndChoices();
          reconcileAllocations();
          state.dirty = true;
          refreshAllUI();
        }
        const extraJwls = (res.totalJewels ?? 0) - (res.baselineJewels ?? 0);
        const extraPts = (res.totalPoints ?? 0) - (res.baselinePoints ?? res.totalPoints ?? 0);
        const effSuffix = res.maxWeaponSetPoints > 0 ? `（含武器組總生效 ${res.effectivePoints} 點）` : "";
        if (extraJwls > 0) {
          const codes = gained.map((id) => state.tree.nodes[id]?.code || id).join(", ");
          const avg = (extraPts / extraJwls).toFixed(1);
          if (gained[0]) state.pulse = { nodeId: gained[0], startMs: performance.now() };
          requestDraw();
          showToast(
            `已生成寻孔新路径${variation > 0 ? ` (方案 #${variation + 1})` : ""}：主树 ${res.totalPoints} 点${effSuffix}、拿下 ${res.totalJewels} 个珠宝孔（较最短路线 +${extraPts} 点多拿 +${extraJwls} 孔，均 ${avg} 点/孔：${codes}）！`
          );
        } else {
          showToast(
            `在 ≤${state.maxExtraPerJewel}点/孔 阈值下暂无额外顺路珠宝孔（当前主树 ${res.totalPoints} 点${effSuffix} / ${res.totalJewels || 0} 孔）；可将阈值调至 ≤4点/孔 或 ≤5点/孔 再试！`
          );
        }
      } else {
        state.gainedJewelHighlightSet.clear();
        if (!effectiveKeepAllocated || res.addedPoints > 0 || changed) {
          pushUndo();
          state.currentPlan.allocated = new Set(resArr);
          state.currentPlan.remoteOrigins = new Set(res.remoteAllocated || []);
          applySolvedWeaponSetsAndChoices();
          reconcileAllocations();
          state.dirty = true;
          refreshAllUI();
          if (hasWsTargets && res.weaponSets) {
            const w1 = (res.weaponSets["1"] || []).length;
            const w2 = (res.weaponSets["2"] || []).length;
            const w3 = (res.weaponSets["3"] || []).length;
            const wsDetail = `主树 ${res.totalPoints} 点 + 組I ${w1}/${caps.budget} · 組II ${w2}/${caps.budget}${caps.maxSets >= 3 ? ` · 組III ${w3}/${caps.budget}` : ""}`;
            showToast(`已找到主干与武器组的可行路线：总生效 ${res.effectivePoints || res.totalPoints} 点（${wsDetail}）！Ctrl+Z 可撤销。`);
          } else {
            showToast(effectiveKeepAllocated ? d.genToastFmt(res.addedPoints, res.totalPoints, res.exact) : d.replanToastFmt(res.totalPoints, res.exact));
          }
        } else {
          showToast(d.allPrefCovered);
        }
      }
    } catch (err) {
      const msg = String(err.message || err);
      if (!/canceled/i.test(msg)) showError(msg);
    } finally {
      state.solving = false;
      document.getElementById("genBusyRow").classList.add("hidden");
      document.getElementById("genIdleRow").classList.remove("hidden");
    }
  }

  // ==================== Dedicated Top-Button Showcases: Legion, Against the Darkness & Time-Lost (Minimizable Left Drawers) ====================
  function syncDrawerMinimizeDOM() {
    const d = uiDict();
    const legDr = document.getElementById("legionDrawer");
    const atdDr = document.getElementById("atdDrawer");
    const tlDr = document.getElementById("timelostDrawer");
    if (legDr) {
      legDr.classList.toggle("minimized", !!state.flags.legionMinimized);
      const btn = document.getElementById("btnMinLegionDrawer");
      if (btn) btn.textContent = state.flags.legionMinimized ? d.drawerExpand : d.drawerMin;
    }
    if (atdDr) {
      atdDr.classList.toggle("minimized", !!state.flags.atdMinimized);
      const btn = document.getElementById("btnMinAtdDrawer");
      if (btn) btn.textContent = state.flags.atdMinimized ? d.drawerExpand : d.drawerMin;
    }
    if (tlDr) {
      tlDr.classList.toggle("minimized", !!state.flags.timelostMinimized);
      const btn = document.getElementById("btnMinTimelostDrawer");
      if (btn) btn.textContent = state.flags.timelostMinimized ? d.drawerExpand : d.drawerMin;
    }
    const cmDr = document.getElementById("cmDrawer");
    if (cmDr) {
      cmDr.classList.toggle("minimized", !!state.flags.cmMinimized);
      const btn = document.getElementById("btnMinCmDrawer");
      if (btn) btn.textContent = state.flags.cmMinimized ? d.drawerExpand : d.drawerMin;
    }
    const anDr = document.getElementById("anointDrawer");
    if (anDr) {
      anDr.classList.toggle("minimized", !!state.flags.anointMinimized);
      const btn = document.getElementById("btnMinAnointDrawer");
      if (btn) btn.textContent = state.flags.anointMinimized ? d.drawerExpand : d.drawerMin;
    }
    const hidDr = document.getElementById("hiddenDrawer");
    if (hidDr) {
      hidDr.classList.toggle("minimized", !!state.flags.hiddenMinimized);
      const btn = document.getElementById("btnMinHiddenDrawer");
      if (btn) btn.textContent = state.flags.hiddenMinimized ? d.drawerExpand : d.drawerMin;
    }
    const nbDr = document.getElementById("nearbyDrawer");
    if (nbDr) {
      nbDr.classList.toggle("minimized", !!state.flags.nearbyMinimized);
      const btn = document.getElementById("btnMinNearbyDrawer");
      if (btn) btn.textContent = state.flags.nearbyMinimized ? d.drawerExpand : d.drawerMin;
    }
  }

  function toggleDrawerMinimize(which, forceVal) {
    if (which === "legion") {
      state.flags.legionMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.legionMinimized;
    } else if (which === "atd") {
      state.flags.atdMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.atdMinimized;
    } else if (which === "timelost") {
      state.flags.timelostMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.timelostMinimized;
    } else if (which === "cm") {
      state.flags.cmMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.cmMinimized;
    } else if (which === "anoint") {
      state.flags.anointMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.anointMinimized;
    } else if (which === "hidden") {
      state.flags.hiddenMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.hiddenMinimized;
    } else if (which === "nearby") {
      state.flags.nearbyMinimized =
        typeof forceVal === "boolean" ? forceVal : !state.flags.nearbyMinimized;
    }
    syncDrawerMinimizeDOM();
    if (!state.viewingAsc && state.camera.zoom <= 0.045) {
      fitTreeToViewport(true, true);
    } else {
      requestDraw();
    }
  }

  let timelessPanel, rankPanel, rankActive=false;
  let rankBuild="";
  function mountRanking(api,root) {
    const native=hasMyGo && !!window.rankLocalJewel;
    const local=native || !!window.PoB2Core;
    const byId=new Map(JewelCatalogue.sockets.map(s=>[s.id,s]));
    return mountJewelRank(root,{
      sockets:api.sockets, pool:api.pool, overrides:JewelCatalogue.overrides, startAbyss:true,
      nodes:id=>byId.get(id).nodes.map(n=>({id:n,name:JewelCatalogue.names[n]+(state.tree.nodes[n].refOnly?"（仅涂油）":"")+" · "+n})),
      local, wasm:!native && local, build:()=>rankBuild,
      run:(q,progress,signal)=>q.sort==="hits"?JewelSearch.search(q,progress,signal):
        native ? window.rankLocalJewel(q,progress,signal) : JewelSearch.rank(q,progress,signal),
      clear:()=>{ if (rankActive) api.preview(null,null,null); },
      preview:(q,row)=>JewelSearch.preview(api,q,row)
    });
  }
  let showSeedTab = true;
  let seedPreview = null;
  function setupTimeless() {
    const byId = id => document.getElementById(id);
    const panel = byId("timelessPanel");
    const rankRoot=byId("rankPanel");
    const tab = (seeds,rank=false) => {
      rankActive=rank;
      rankRoot.hidden=!rank;
      byId("showJewelRank").setAttribute("aria-pressed", String(rank));
      if (!rank) rankPanel?.cancel();
      seedPreview=null;
      byId("showSeeds").setAttribute("aria-pressed", String(seeds));
      byId("showKeystones").setAttribute("aria-pressed", String(!seeds && !rank));
      showSeedTab = seeds || rank;
      byId("lblLegionBadge").textContent = showSeedTab ? "◈ 军团珠宝" : "◈ 军团基石孔";
      byId("lblLegionSub").textContent = showSeedTab ? "60 个孔位 · 38,800 个种子" : "17 个孔位覆盖 18 处基石";
      panel.hidden = !seeds;
      requestDraw();
      byId("legionDrawerBody").classList.toggle("show-seeds", showSeedTab);
      if (!seeds) timelessPanel?.cancel();
      else timelessPanel?.refresh();
    };
    byId("showJewelRank").addEventListener("click", () => tab(false,true));
    byId("showSeeds").addEventListener("click", () => tab(true));
    byId("showKeystones").addEventListener("click", () => tab(false));
    tab(true);
    try {
      const api = Timeless.create(state.tree, TimelessData, {
        allocated: id => state.currentPlan.allocated.has(String(id)),
        name: id => {
          const n = state.tree.nodes[id];
          return n.name.tw + (n.refOnly ? "（仅涂油）" : "");
        },
        focus: (sid, nid) => {
          const id = String(nid ?? sid), node = state.tree.nodes[id];
          if (!node) return;
          state.focusedLegionSocketId = String(sid);
          state.pulse = {nodeId:id, startMs:performance.now()};
          const zoom = Math.max(state.camera.zoom, 0.105);
          const offset = Math.min(180, window.innerWidth * 0.16);
          animateCameraTo(node.x-offset/zoom, node.y, zoom, 320);
          requestDraw();
        }
      });
      api.center = sid => api.focus(sid);
      api.preview = (socket, seed, rows) => {
        seedPreview = rows ? {socket:String(socket), seed, rows:new Map(rows.map(r => [String(r.nodeId), r]))} : null;
        requestDraw();
      };
      timelessPanel = mountTimeless(panel, api);
      rankPanel = mountRanking(api,rankRoot);
    } catch (error) {
      panel.textContent = "军团珠宝查询不可用。" + error.message;
    }
  }

  function toggleLegionShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.legionShowcase;
    state.flags.legionShowcase = next;
    if (next) {
      if (!timelessPanel) setupTimeless();
      if (!rankActive) timelessPanel?.refresh();
    } else { timelessPanel?.cancel(); rankPanel?.cancel(); }
    document.getElementById("btnLegionKeystones").classList.toggle("active", next);
    document.getElementById("legionDrawer").classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers();
      syncDrawerMinimizeDOM();
      renderLegionDrawer();
      if (state.viewingAsc || state.camera.zoom > 0.065) {
        fitTreeToViewport(true, true);
      } else {
        requestDraw();
      }
    } else {
      state.focusedLegionSocketId = null;
      requestDraw();
    }
  }

  function toggleAtdShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.atdShowcase;
    state.flags.atdShowcase = next;
    document.getElementById("btnAtdShowcase").classList.toggle("active", next);
    document.getElementById("atdDrawer").classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers();
      syncDrawerMinimizeDOM();
      renderAtdDrawer();
      if (state.viewingAsc || state.camera.zoom > 0.065) {
        fitTreeToViewport(true, true);
      } else {
        requestDraw();
      }
    } else {
      state.focusedAtdSocketId = null;
      requestDraw();
    }
  }

  function renderLegionDrawer() {
    if (!state.flags.legionShowcase || !state.tree) return;
    const listEl = document.getElementById("legionSocketList");
    const legionSockets = (state.tree.jewelConfig && state.tree.jewelConfig.legionSockets) || [];

    listEl.innerHTML = legionSockets
      .map((ls) => {
        const sid = ls.socketId;
        const isAlloc = state.currentPlan.allocated.has(sid);
        const isPref = state.currentPlan.preferred.has(sid);
        const actJ = state.currentPlan.activeJewels.get(sid);
        const hasLegionRing = actJ && actJ.mode === "legion";
        const foc = state.focusedLegionSocketId === sid ? "focused" : "";

        const ksNames = ls.keystones
          .map((k) => resolveNodeView(k.id)?.shortName || k.id)
          .join(" + ");
        const minBase = ls.keystones.length > 0 ? ls.keystones[0].distBase : 0;
        const path = !isAlloc ? shortestPathTo(sid) : [];
        const costTxt = isAlloc ? "✓ 已分配" : path ? `+${path.length} 点可达` : "";

        return `
          <div class="legion-row ${foc}" data-legion-locate="${sid}">
            <span class="legion-code-pill">${escapeHtml(ls.code)}</span>
            <div class="legion-row-main">
              <div class="legion-ks-names">${escapeHtml(ksNames)}${ls.keystones.length > 1 ? " [双基石]" : ""}</div>
              <div class="legion-ks-meta">
                <span>距离 ${minBase} / 1050</span>
                <span style="color:${isAlloc ? "#4ade80" : "#7ee7f7"}">${escapeHtml(costTxt)}</span>
              </div>
            </div>
            <div class="legion-row-actions">
              <button type="button" class="legion-mini-btn ${hasLegionRing ? "active-ring" : ""}" data-legion-ring="${sid}" title="在此孔套用/移除军团珠宝范围圈">军团圈</button>
              <button type="button" class="legion-mini-btn ${isPref ? "active-star" : ""}" data-legion-pref="${sid}" title="标记为 ★ 偏爱节点供自动生成路线">★</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderAtdDrawer() {
    if (!state.flags.atdShowcase || !state.tree) return;
    const d = uiDict();
    const listEl = document.getElementById("atdSocketList");
    const sortBtn = document.getElementById("btnAtdSortMode");
    if (sortBtn) {
      sortBtn.textContent =
        state.atdSortMode === "max"
          ? d.sortMax
          : state.atdSortMode === "notable"
          ? d.sortNotable
          : d.sortAlloc;
    }

    const showOracle = state.currentPlan.classId === 11 && state.currentPlan.allowOracle;
    const items = [];
    for (const sNode of state.sockets) {
      if (sNode.oracle && !showOracle) continue;
      const atd = computeAgainstDarknessStats(sNode.id);
      if (atd) items.push({ sNode, atd });
    }

    items.sort((a, b) => {
      if (state.atdSortMode === "max") {
        return (
          b.atd.maxTotal - a.atd.maxTotal ||
          b.atd.totalNotables - a.atd.totalNotables ||
          b.atd.allocTotal - a.atd.allocTotal ||
          (a.sNode.code || "").localeCompare(b.sNode.code || "")
        );
      }
      if (state.atdSortMode === "notable") {
        return (
          b.atd.totalNotables - a.atd.totalNotables ||
          b.atd.allocNotables - a.atd.allocNotables ||
          b.atd.maxTotal - a.atd.maxTotal ||
          (a.sNode.code || "").localeCompare(b.sNode.code || "")
        );
      }
      // Default "alloc": active allocated points desc -> max potential desc -> notables desc
      return (
        b.atd.allocTotal - a.atd.allocTotal ||
        b.atd.allocNotables - a.atd.allocNotables ||
        b.atd.maxTotal - a.atd.maxTotal ||
        b.atd.totalNotables - a.atd.totalNotables ||
        (a.sNode.code || "").localeCompare(b.sNode.code || "")
      );
    });

    const activeSocketsWithBenefit = items.filter((x) => x.atd.allocTotal > 0).length;
    const badgeEl = document.getElementById("lblAtdBadge");
    if (badgeEl) {
      badgeEl.textContent =
        activeSocketsWithBenefit > 0
          ? `◎ 1.0 力抗黑暗圈 (${items.length} · 有收益 ${activeSocketsWithBenefit})`
          : `◎ 1.0 力抗黑暗圈 (${items.length})`;
    }

    listEl.innerHTML = items
      .map(({ sNode, atd }) => {
        const sid = sNode.id;
        const isAlloc = state.currentPlan.allocated.has(sid);
        const isPref = state.currentPlan.preferred.has(sid);
        const actJ = state.currentPlan.activeJewels.get(sid);
        const hasAtdRing = actJ && actJ.mode === "against_darkness";
        const foc = state.focusedAtdSocketId === sid ? "focused" : "";
        const path = !isAlloc ? shortestPathTo(sid) : [];
        const costTxt = isAlloc ? "✓ 已分配" : path ? `+${path.length} 点可达` : "";
        const titleColor = atd.allocTotal > 0 ? GOLD : "#a5f3fc";

        return `
          <div class="legion-row ${foc}" data-atd-locate="${sid}">
            <span class="legion-code-pill">${escapeHtml(sNode.code || sid)}</span>
            <div class="legion-row-main">
              <div class="legion-ks-names" style="color:${titleColor}">
                生效 ${atd.allocTotal} 点 / 满配 ${atd.maxTotal} 点
              </div>
              <div class="legion-ks-meta">
                <span>核心 ${atd.allocNotables}/${atd.totalNotables} · 小点 ${atd.allocSmalls}/${atd.totalSmalls}</span>
                <span style="color:${isAlloc ? "#4ade80" : "#7ee7f7"}">${escapeHtml(costTxt)}</span>
              </div>
            </div>
            <div class="legion-row-actions">
              <button type="button" class="legion-mini-btn ${hasAtdRing ? "active-ring" : ""}" data-atd-ring="${sid}" title="在此孔单独锁定/移除力抗黑暗范围圈">力抗圈</button>
              <button type="button" class="legion-mini-btn ${isPref ? "active-star" : ""}" data-atd-pref="${sid}" title="标记为 ★ 偏爱节点供自动生成路线">★</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function toggleTimelostShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.timelostShowcase;
    state.flags.timelostShowcase = next;
    document.getElementById("btnTimelostShowcase").classList.toggle("active", next);
    document.getElementById("timelostDrawer").classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers();
      syncDrawerMinimizeDOM();
      renderTimelostDrawer();
      if (state.viewingAsc || state.camera.zoom > 0.065) {
        fitTreeToViewport(true, true);
      } else {
        requestDraw();
      }
    } else {
      state.focusedTimelostSocketId = null;
      requestDraw();
    }
  }

  function renderTimelostDrawer() {
    if (!state.flags.timelostShowcase || !state.tree) return;
    const d = uiDict();
    const listEl = document.getElementById("timelostSocketList");
    const sortBtn = document.getElementById("btnTlSortMode");
    if (sortBtn) {
      sortBtn.textContent = state.timelostSortMode === "alloc" ? d.tlSortAlloc : d.tlSortTotal;
    }

    // Update live radius labels on the 4 size pills & Baryanic +40% toggle!
    const radSmall = effectiveRadii("small").outer;
    const radMed = effectiveRadii("medium").outer;
    const radLarge = effectiveRadii("large").outer;
    const radVLarge = effectiveRadii("very_large").outer;
    document.getElementById("lblTlRadSmall").textContent = String(radSmall);
    document.getElementById("lblTlRadMed").textContent = String(radMed);
    document.getElementById("lblTlRadLarge").textContent = String(radLarge);
    document.getElementById("lblTlRadVLarge").textContent = String(radVLarge);
    document.querySelectorAll("#tlSizePills [data-tl-size]").forEach((b) => {
      b.classList.toggle("active", b.dataset.tlSize === state.timelostSize);
    });
    document.getElementById("btnTlBaryanic").classList.toggle("active", !!state.currentPlan.baryanic);

    const curRad = effectiveRadii(state.timelostSize).outer;
    const sizeLabelMap =
      state.prefs.language === "en"
        ? { small: "S", medium: "M", large: "L", very_large: "VL" }
        : { small: "小", medium: "中", large: "大", very_large: "超大" };
    const szName = sizeLabelMap[state.timelostSize] || "大";

    const showOracle = state.currentPlan.classId === 11 && state.currentPlan.allowOracle;
    const items = [];
    for (const sNode of state.sockets) {
      if (sNode.oracle && !showOracle) continue;
      const tl = computeTimelostStats(sNode.id, state.timelostSize);
      if (tl) items.push({ sNode, tl });
    }

    items.sort((a, b) => {
      if (state.timelostSortMode === "alloc") {
        return (
          b.tl.allocNotables - a.tl.allocNotables ||
          b.tl.totalNotables - a.tl.totalNotables ||
          b.tl.totalSmalls - a.tl.totalSmalls ||
          (a.sNode.code || "").localeCompare(b.sNode.code || "")
        );
      }
      // Primary requirement: sort by MOST Core Notables in radius ("按范围内大点最多进行排序")!
      return (
        b.tl.totalNotables - a.tl.totalNotables ||
        b.tl.allocNotables - a.tl.allocNotables ||
        b.tl.totalSmalls - a.tl.totalSmalls ||
        (a.sNode.code || "").localeCompare(b.sNode.code || "")
      );
    });

    const maxNotableTop = items.length > 0 ? items[0].tl.totalNotables : 0;
    const badgeEl = document.getElementById("lblTimelostBadge");
    if (badgeEl) {
      badgeEl.textContent =
        state.prefs.language === "en"
          ? `❖ Time-Lost (${szName} ${curRad} · Top ${maxNotableTop}N)`
          : `❖ 時迭大點排行 (${szName}${curRad}${state.currentPlan.baryanic ? "+巴雅" : ""} · 最高${maxNotableTop}大點)`;
    }

    listEl.innerHTML = items
      .map(({ sNode, tl }, rankIdx) => {
        const sid = sNode.id;
        const isAlloc = state.currentPlan.allocated.has(sid);
        const isPref = state.currentPlan.preferred.has(sid);
        const actJ = state.currentPlan.activeJewels.get(sid);
        const hasTlRing = actJ && actJ.mode === state.timelostSize;
        const foc = state.focusedTimelostSocketId === sid ? "focused" : "";
        const path = !isAlloc ? shortestPathTo(sid) : [];
        const costTxt = isAlloc ? "✓ 已分配" : path ? `+${path.length} 点可达` : "";
        const notablePreview = tl.notableIds
          .slice(0, 4)
          .map((id) => resolveNodeView(id)?.shortName || id)
          .join("、");
        const moreTxt = tl.notableIds.length > 4 ? ` 等${tl.notableIds.length}个` : "";
        const titleColor = rankIdx < 5 ? "#86efac" : tl.allocNotables > 0 ? GOLD : "#dbeafe";

        return `
          <div class="legion-row ${foc}" data-tl-locate="${sid}" title="${escapeHtml(tl.notableIds.map((id) => resolveNodeView(id)?.shortName || id).join("、"))}">
            <span class="legion-code-pill">${escapeHtml(sNode.code || sid)}</span>
            <div class="legion-row-main">
              <div class="legion-ks-names" style="color:${titleColor}">
                圈内大点 ${tl.totalNotables} 个${tl.allocNotables > 0 ? ` (已点 ${tl.allocNotables})` : ""} · 小点 ${tl.totalSmalls}
              </div>
              <div class="legion-ks-meta">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:142px;">${escapeHtml(notablePreview + moreTxt)}</span>
                <span style="color:${isAlloc ? "#4ade80" : "#7ee7f7"};flex-shrink:0;">${escapeHtml(costTxt)}</span>
              </div>
            </div>
            <div class="legion-row-actions">
              <button type="button" class="legion-mini-btn ${hasTlRing ? "active-ring" : ""}" data-tl-ring="${sid}" title="在此孔锁定当前大小 (${szName} ${curRad}) 的時迭范围圈">時迭圈</button>
              <button type="button" class="legion-mini-btn ${isPref ? "active-star" : ""}" data-tl-pref="${sid}" title="标记为 ★ 偏爱节点供自动生成路线">★</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Top Owned Jewel Sockets & Active Amulet Anoint Live Strip ("上方顯示你已經獲得的孔位")
  function renderOwnedSocketsBar() {
    const bar = document.getElementById("ownedSocketsBar");
    if (!bar || !state.tree) return;
    const d = uiDict();
    const alloc = state.currentPlan.allocated;
    const owned = [];
    for (const sNode of state.sockets) {
      if (alloc.has(sNode.id)) owned.push(sNode);
    }

    const parts = [];
    if (owned.length === 0) {
      parts.push(
        `<span class="owned-sockets-label empty">◈ ${escapeHtml(d.ownedSocketsFmt(0))} · <small>${escapeHtml(d.ownedSocketsEmpty)}</small></span>`
      );
    } else {
      parts.push(`<span class="owned-sockets-label">◈ ${escapeHtml(d.ownedSocketsFmt(owned.length))}</span>`);
      for (const sNode of owned) {
        const actJ = state.currentPlan.activeJewels.get(sNode.id);
        const dotColor = actJ ? actJ.color : CYAN;
        const modeTag = actJ ? `<span class="owned-socket-mode">${escapeHtml(modeLabel(actJ.mode))}</span>` : "";
        const tip = actJ
          ? `${sNode.code} · 已配置 ${modeLabel(actJ.mode)}（点击定位并打开插槽配置）`
          : `${sNode.code} · 已点亮珠宝插槽（点击定位并打开插槽配置）`;
        parts.push(
          `<button type="button" class="owned-socket-chip ${actJ ? "has-jewel" : ""}" data-owned-socket="${sNode.id}" title="${escapeHtml(tip)}">` +
            `<span class="owned-socket-dot" style="background:${dotColor}"></span>` +
            `<span>${escapeHtml(sNode.code || sNode.id)}</span>` +
            `${modeTag}` +
          `</button>`
        );
      }
    }

    const anId = state.currentPlan.anointedNodeId;
    if (anId && state.tree.nodes[anId]) {
      const anv = resolveNodeView(anId);
      const recTxt = anv?.recipe ? formatAnointRecipeText(anv.recipe) : "";
      const anLbl = state.prefs.language === "en" ? `💧 Anoint: ${anv?.shortName || anId}` : `💧 塗油：${anv?.shortName || anId}`;
      parts.push(
        `<button type="button" class="owned-anoint-chip" data-owned-anoint="${anId}" title="${escapeHtml(`${anLbl}${recTxt ? ` (${recTxt})` : ""}`)}">${escapeHtml(anLbl)}</button>`
      );
    }

    bar.innerHTML = parts.join("");
  }

  // Controlled Metamorphosis (受控的蛻變 8-Ring Annulus) Showcase & Best-Ring Ranking Drawer
  function toggleCmShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.cmShowcase;
    state.flags.cmShowcase = next;
    document.getElementById("btnCmShowcase").classList.toggle("active", next);
    document.getElementById("cmDrawer").classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers();
      syncDrawerMinimizeDOM();
      renderCmDrawer();
      if (state.viewingAsc || state.camera.zoom > 0.065) {
        fitTreeToViewport(true, true);
      } else {
        requestDraw();
      }
    } else {
      state.focusedCmSocketId = null;
      requestDraw();
    }
  }

  function renderCmDrawer() {
    if (!state.flags.cmShowcase || !state.tree) return;
    const d = uiDict();
    const listEl = document.getElementById("cmSocketList");
    const sortBtn = document.getElementById("btnCmSortMode");
    if (sortBtn) {
      sortBtn.textContent = state.cmSortMode === "saved" ? d.cmSortSaved : d.cmSortNotables;
    }
    document.querySelectorAll("#cmRingPills [data-cm-ring]").forEach((b) => {
      const rk = b.dataset.cmRing;
      b.classList.toggle("active", rk === state.cmRingFilter);
      if (rk !== "best" && JEWEL_MODES[rk]) {
        const m = JEWEL_MODES[rk];
        const shortLbl = state.prefs.language === "en"
          ? m.en.replace(" Ring", "")
          : (state.prefs.language === "zh-TW" ? m.tw : m.zh);
        b.innerHTML = `${escapeHtml(shortLbl)}<small>${m.inner}-${m.outer}</small>`;
      }
    });

    const showOracle = state.currentPlan.classId === 11 && state.currentPlan.allowOracle;
    const travelMap = computeAllMainTravelDistances();
    const items = [];
    for (const sNode of state.sockets) {
      if (sNode.oracle && !showOracle) continue;
      const cm =
        state.cmRingFilter === "best"
          ? computeBestControlledMetaForSocket(sNode.id, travelMap)
          : computeControlledMetaStats(sNode.id, state.cmRingFilter, travelMap);
      if (cm) items.push({ sNode, cm });
    }

    items.sort((a, b) => {
      if (state.cmSortMode === "saved") {
        return (
          b.cm.netSaved - a.cm.netSaved ||
          b.cm.totalNotables - a.cm.totalNotables ||
          a.cm.sockCost - b.cm.sockCost ||
          (a.sNode.code || "").localeCompare(b.sNode.code || "")
        );
      }
      return (
        b.cm.totalNotables - a.cm.totalNotables ||
        b.cm.netSaved - a.cm.netSaved ||
        b.cm.allocNotables - a.cm.allocNotables ||
        (a.sNode.code || "").localeCompare(b.sNode.code || "")
      );
    });

    const topNotables = items.length > 0 ? items[0].cm.totalNotables : 0;
    const filterTitle =
      state.cmRingFilter === "best"
        ? (state.prefs.language === "en" ? "Best of 8" : "全8档最优")
        : `${modeLabel(state.cmRingFilter)} ${JEWEL_MODES[state.cmRingFilter].inner}-${JEWEL_MODES[state.cmRingFilter].outer}`;
    const badgeEl = document.getElementById("lblCmBadge");
    if (badgeEl) {
      badgeEl.textContent =
        state.prefs.language === "en"
          ? `◯ Metamorphosis (${filterTitle} · Top ${topNotables}N)`
          : `◯ 受控的蛻變 (${filterTitle} · 最高${topNotables}大点)`;
    }

    listEl.innerHTML = items
      .map(({ sNode, cm }, rankIdx) => {
        const sid = sNode.id;
        const isAlloc = state.currentPlan.allocated.has(sid);
        const isPref = state.currentPlan.preferred.has(sid);
        const actJ = state.currentPlan.activeJewels.get(sid);
        const hasThisRing = actJ && actJ.mode === cm.ringKey;
        const foc = state.focusedCmSocketId === sid ? "focused" : "";
        const costTxt = isAlloc ? "✓ 已分配" : cm.sockCost < 99 ? `+${cm.sockCost} 点可达` : "";
        const ringLbl = `${modeLabel(cm.ringKey)} (${cm.inner}-${cm.outer})`;
        const notablePreview = cm.notableIds
          .slice(0, 4)
          .map((id) => resolveNodeView(id)?.shortName || id)
          .join("、");
        const moreTxt = cm.notableIds.length > 4 ? ` 等${cm.notableIds.length}个` : "";
        const titleColor = rankIdx < 5 ? "#fed7aa" : cm.allocNotables > 0 ? GOLD : "#f1f5f9";

        return `
          <div class="legion-row ${foc}" data-cm-locate="${sid}" title="${escapeHtml(cm.notableIds.map((id) => resolveNodeView(id)?.shortName || id).join("、"))}">
            <span class="legion-code-pill">${escapeHtml(sNode.code || sid)}</span>
            <div class="legion-row-main">
              <div class="legion-ks-names" style="color:${titleColor}">
                ${escapeHtml(ringLbl)} · 环内 ${cm.totalNotables} 大点${cm.netSaved > 0 ? ` (最多净省 ${cm.netSaved} 点)` : ""}
              </div>
              <div class="legion-ks-meta">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px;">${escapeHtml(notablePreview ? notablePreview + moreTxt : "环内无核心天赋")}</span>
                <span style="color:${isAlloc ? "#4ade80" : "#7ee7f7"};flex-shrink:0;">${escapeHtml(costTxt)}</span>
              </div>
            </div>
            <div class="legion-row-actions">
              <button type="button" class="legion-mini-btn ${hasThisRing ? "active-ring" : ""}" data-cm-apply="${sid}" data-cm-mode="${cm.ringKey}" title="在此孔套用「${escapeHtml(ringLbl)}」以便环内核心 1 点隔空分配">${hasThisRing ? "已套用" : "套用此环"}</button>
              <button type="button" class="legion-mini-btn ${isPref ? "active-star" : ""}" data-cm-pref="${sid}" title="标记此插槽为 ★ 偏爱">★</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Amulet Anoint (項鏈塗油收益) Point-Saving Benefit Ranking & Liquid Emotion Recipes Drawer
  function toggleAnointShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.anointShowcase;
    state.flags.anointShowcase = next;
    document.getElementById("btnAnointShowcase").classList.toggle("active", next);
    document.getElementById("anointDrawer").classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers();
      syncDrawerMinimizeDOM();
      renderAnointDrawer();
      requestDraw();
    } else {
      state.focusedAnointNodeId = null;
      requestDraw();
    }
  }

  function setAnointNode(nid) {
    const nextId = nid && state.tree.nodes[nid] ? String(nid) : "";
    if (nextId === (state.currentPlan.anointedNodeId || "")) return;
    pushUndo();
    state.currentPlan.anointedNodeId = nextId;
    state.dirty = true;
    refreshAllUI();
    if (nextId) {
      const nv = resolveNodeView(nextId);
      const recTxt = nv?.recipe ? formatAnointRecipeText(nv.recipe) : "";
      showToast(
        state.prefs.language === "en"
          ? `Amulet Anoint set: ${nv?.shortName || nextId} (0 passive pts · ${recTxt})`
          : `已设为项链涂油：${nv?.shortName || nextId}（不占天赋点 · 配方：${recTxt}）`
      );
    } else {
      showToast(state.prefs.language === "en" ? "Cleared Amulet Anoint." : "已清除项链涂油。");
    }
  }

  function switchAllocatedToAnointAndRefund(nid) {
    if (!nid || !state.tree.nodes[nid]) return;
    const refund = computeAnointRefundNodes(nid);
    pushUndo();
    state.currentPlan.anointedNodeId = String(nid);
    // If nid was marked preferred, unmark it so user doesn't re-route to an already-anointed Notable by accident
    if (window.Poe2WeaponSets) window.Poe2WeaponSets.setNodePreferredGroup(state.currentPlan, nid, "");
    else state.currentPlan.preferred.delete(nid);
    for (const cid of refund) {
      state.currentPlan.allocated.delete(cid);
      state.currentPlan.remoteOrigins.delete(cid);
    }
    reconcileAllocations();
    state.dirty = true;
    refreshAllUI();
    const nv = resolveNodeView(nid);
    showToast(
      state.prefs.language === "en"
        ? `Switched ${nv?.shortName || nid} to Amulet Anoint and refunded ${refund.size} passive pt(s)! (Ctrl+Z to undo)`
        : `已将「${nv?.shortName || nid}」改为项链涂油，并自动退回 ${refund.size} 点过路天赋！（Ctrl+Z 可撤销）`
    );
  }

  function renderAnointDrawer() {
    if (!state.flags.anointShowcase || !state.tree) return;
    const isEn = state.prefs.language === "en";
    const activeBox = document.getElementById("anointActiveBox");
    const listEl = document.getElementById("anointNotableList");

    const btnTabUnalloc = document.getElementById("btnAnointTabUnalloc");
    const btnTabAlloc = document.getElementById("btnAnointTabAlloc");
    // Count allocated anointable notables
    let allocNotableCnt = 0;
    for (const id of state.currentPlan.allocated) {
      const n = state.tree.nodes[id];
      if (n && n.kind === "notable" && n.recipe) allocNotableCnt++;
    }
    if (btnTabUnalloc && btnTabAlloc) {
      btnTabUnalloc.textContent = isEn ? "Unallocated · Pts Saved" : "未点直涂 · 省点排行";
      btnTabAlloc.textContent = isEn
        ? `Allocated (${allocNotableCnt}) · Refund`
        : `已点改涂 (${allocNotableCnt}) · 退点排行`;
      btnTabUnalloc.classList.toggle("active", state.anointTab !== "alloc");
      btnTabAlloc.classList.toggle("active", state.anointTab === "alloc");
    }

    const travelMap = computeAllMainTravelDistances();

    // 1. Active Amulet Anoint Header Card
    const curAnointId = state.currentPlan.anointedNodeId;
    if (curAnointId && state.tree.nodes[curAnointId]) {
      const anv = resolveNodeView(curAnointId);
      const alsoOnTree = state.currentPlan.allocated.has(curAnointId);
      const savedPts = alsoOnTree
        ? computeAnointRefundNodes(curAnointId).size
        : anv.refOnly
        ? -1
        : (travelMap.get(curAnointId) ?? 0);
      const savedTxt = alsoOnTree
        ? (isEn ? `(Also allocated on tree · can refund ${savedPts} pts)` : `（树上亦已点亮 · 可退 ${savedPts} 点）`)
        : savedPts < 0
        ? (isEn ? "(Anoint-exclusive · 0 pts)" : "（涂油专属 · 0 天赋点）")
        : (isEn ? `(Saves ${savedPts} travel pts · 0 pts used)` : `（免连线直享 · 省下 ${savedPts} 点过路天赋）`);
      activeBox.innerHTML = `
        <div class="anoint-active-card">
          <div style="min-width:0;flex:1;cursor:pointer;" data-anoint-locate="${curAnointId}">
            <div style="font-weight:700;color:#fde047;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              💧 ${escapeHtml(anv?.name || curAnointId)} <small style="color:#7dd3fc;font-weight:600;">${escapeHtml(savedTxt)}</small>
            </div>
            <div style="color:#cbd5e1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:1px;">
              ${escapeHtml((anv?.stats || [])[0] || "")}
            </div>
            <div class="emotion-pills-row">${formatAnointRecipePillsHtml(anv?.recipe, false)}</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">
            ${alsoOnTree && savedPts > 0 ? `<button type="button" class="legion-mini-btn active-ring" data-anoint-refund="${curAnointId}">退 ${savedPts} 点</button>` : ""}
            <button type="button" class="legion-mini-btn" data-anoint-clear>${isEn ? "Clear" : "清除"}</button>
          </div>
        </div>
      `;
    } else {
      activeBox.innerHTML = `
        <div style="color:#94a3b8;">
          ${isEn
            ? "No Amulet Anoint active. Pick a high-cost Notable below to simulate 0-point anointing & view its 3× Liquid Emotion recipe."
            : "当前未设置项链涂油。在下方点击「涂油」可 0 点免连线激活核心天赋，或把远端分支已点核心改为涂油退回过路点。"}
        </div>
      `;
    }

    // 2. Filter & Rank Notables
    const q = (state.anointFilterQuery || "").trim().toLowerCase();
    const showOracle = state.currentPlan.classId === 11 && state.currentPlan.allowOracle;
    const rows = [];

    if (state.anointTab === "alloc") {
      for (const nid of state.currentPlan.allocated) {
        const base = state.tree.nodes[nid];
        if (!base || base.kind !== "notable" || !base.recipe) continue;
        const nv = resolveNodeView(nid);
        if (q) {
          const hay = `${nv.name}\n${nv.stats.join("\n")}\n${formatAnointRecipeText(base.recipe)}\n${base.name.en || ""}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        const refundSet = computeAnointRefundNodes(nid);
        rows.push({ nid, base, nv, savedPts: refundSet.size, isExclusive: false, isAlloc: true });
      }
      rows.sort((a, b) => b.savedPts - a.savedPts || a.nv.shortName.localeCompare(b.nv.shortName));
    } else {
      for (let i = 0; i < state.anointNotables.length; i++) {
        const base = state.anointNotables[i];
        const nid = base.id;
        if (state.currentPlan.allocated.has(nid)) continue;
        if (base.oracle && !showOracle) continue;
        const nv = resolveNodeView(nid);
        if (q) {
          const hay = `${nv.name}\n${nv.stats.join("\n")}\n${formatAnointRecipeText(base.recipe)}\n${base.name.en || ""}\n${(base.stats.en || []).join("\n")}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        const isExclusive = !!base.refOnly;
        const savedPts = isExclusive ? 999 : (travelMap.get(nid) ?? 0);
        rows.push({ nid, base, nv, savedPts, isExclusive, isAlloc: false });
      }
      // Put real pathable notables with highest travel points saved first, followed by anoint-exclusive notables (or all matching when searching!)
      rows.sort((a, b) => {
        if (a.isExclusive !== b.isExclusive) return a.isExclusive ? 1 : -1;
        return b.savedPts - a.savedPts || a.nv.shortName.localeCompare(b.nv.shortName);
      });
    }

    const badgeEl = document.getElementById("lblAnointBadge");
    if (badgeEl) {
      if (state.anointTab === "alloc") {
        const maxRef = rows.length > 0 ? rows[0].savedPts : 0;
        badgeEl.textContent = isEn
          ? `💧 Anoint Refund (${rows.length} · Up to -${maxRef} pts)`
          : `💧 已点改涂退点 (${rows.length} 个 · 最高省 ${maxRef} 点)`;
      } else {
        const firstPathable = rows.find((r) => !r.isExclusive);
        const maxSave = firstPathable ? firstPathable.savedPts : 0;
        badgeEl.textContent = isEn
          ? `💧 Amulet Anoint (${rows.length} · Saves up to ${maxSave} pts)`
          : `💧 項鏈塗油收益 (${rows.length} 个 · 最高省 ${maxSave} 点)`;
      }
    }

    if (rows.length === 0) {
      listEl.innerHTML = `<div class="empty-hint" style="padding:14px 10px;">${
        state.anointTab === "alloc"
          ? (isEn ? "No allocated Notables match. Allocate passives or switch to 'Unallocated · Pts Saved'." : "当前还没有已分配的可涂油核心天赋（或无匹配筛选词）；可切回「未点直涂 · 省点排行」。")
          : (isEn ? "No matching anointable Notables." : "没有匹配该筛选词的可涂油核心天赋。")
      }</div>`;
      return;
    }

    // Render top 120 matching rows for instant 60fps DOM updates (all 959 searchable via inputAnointFilter!)
    const slice = rows.slice(0, 120);
    listEl.innerHTML = slice
      .map((r) => {
        const isCur = state.currentPlan.anointedNodeId === r.nid;
        const foc = state.focusedAnointNodeId === r.nid ? "focused" : "";
        const fullStats = (r.nv.stats || []).join(" | ");
        let saveBadgeHtml = "";
        if (r.isAlloc) {
          saveBadgeHtml =
            r.savedPts > 0
              ? `<span class="anoint-save-badge">${isEn ? `-${r.savedPts} pts` : `可退 ${r.savedPts} 点`}</span>`
              : `<span class="anoint-save-badge" style="opacity:0.55">${isEn ? "0 pt (trunk)" : "主干 0 点"}</span>`;
        } else if (r.isExclusive) {
          saveBadgeHtml = `<span class="anoint-save-badge exclusive">${isEn ? "Exclusive" : "涂油专属"}</span>`;
        } else {
          saveBadgeHtml = `<span class="anoint-save-badge">${isEn ? `Saves ${r.savedPts}` : `省 ${r.savedPts} 点`}</span>`;
        }

        const actionBtn = r.isAlloc
          ? r.savedPts > 0
            ? `<button type="button" class="legion-mini-btn active-ring" data-anoint-refund="${r.nid}" title="将此核心改为项链涂油并自动退回 ${r.savedPts} 点分支天赋">${isEn ? `Anoint -${r.savedPts}` : `改涂退${r.savedPts}点`}</button>`
            : `<button type="button" class="legion-mini-btn ${isCur ? "active-ring" : ""}" data-anoint-set="${r.nid}">${isCur ? (isEn ? "Active" : "已涂油") : (isEn ? "Anoint" : "涂油")}</button>`
          : `<button type="button" class="legion-mini-btn ${isCur ? "active-ring" : ""}" data-anoint-set="${r.nid}" title="设为项链涂油（免连线 0 点获得效果）">${isCur ? (isEn ? "Active" : "已涂油") : (isEn ? "Anoint" : "涂油")}</button>`;

        return `
          <div class="legion-row ${foc}" data-anoint-locate="${r.nid}" title="${escapeHtml(`${r.nv.name}\n${(r.nv.stats || []).join("\n")}\n配方：${formatAnointRecipeText(r.base.recipe)}`)}">
            ${saveBadgeHtml}
            <div class="legion-row-main">
              <div class="legion-ks-names" style="color:${isCur ? "#fde047" : "#e2e8f0"}">${escapeHtml(r.nv.shortName)}</div>
              <div class="legion-ks-meta" style="display:block;">
                <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#94a3b8;">${escapeHtml(fullStats)}</div>
                <div class="emotion-pills-row">${formatAnointRecipePillsHtml(r.base.recipe, true)}</div>
              </div>
            </div>
            <div class="legion-row-actions">
              ${actionBtn}
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ==================== V8: Conditional & Hidden Passives Showcase Drawer (👁 隱藏天賦) ====================
  function countActiveHiddenPassives() {
    if (!state.tree || !state.tree.hiddenCatalog) return 0;
    let cnt = 0;
    for (const cl of state.tree.hiddenCatalog.mainClusters || []) {
      if (state.currentPlan.allocated.has(cl.notableId)) cnt++;
    }
    if (isOracleActive()) {
      for (const oid of state.tree.hiddenCatalog.oracle?.notableIds || []) {
        if (state.currentPlan.allocated.has(oid)) cnt++;
      }
    }
    if (state.currentPlan.ascAllocated.has("28254")) cnt++;
    for (const vid of ["52449", "15479", "29066", "15234", "40578", "26959", "54987", "38214", "2349", "5252", "9029", "62321"]) {
      if (state.currentPlan.ascAllocated.has(vid)) cnt++;
    }
    if (state.currentPlan.anointedNodeId && state.tree.nodes[state.currentPlan.anointedNodeId]?.blighted) {
      cnt++;
    }
    return cnt;
  }

  function toggleHiddenShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.hiddenShowcase;
    state.flags.hiddenShowcase = next;
    const btn = document.getElementById("btnHiddenShowcase");
    if (btn) btn.classList.toggle("active", next);
    const dr = document.getElementById("hiddenDrawer");
    if (dr) dr.classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers();
      syncDrawerMinimizeDOM();
      renderHiddenDrawer();
      if (state.hiddenTab !== "asc" && (state.viewingAsc || state.camera.zoom > 0.075)) {
        fitTreeToViewport(true, true);
      } else {
        requestDraw();
      }
    } else {
      state.focusedHiddenNodeId = null;
      requestDraw();
    }
  }

  function selectAscVariantChoice(nodeId, effectId, ensureClassAndAsc = null) {
    pushUndo();
    if (ensureClassAndAsc) {
      if (state.currentPlan.classId !== ensureClassAndAsc.classId) {
        state.currentPlan.classId = ensureClassAndAsc.classId;
        state.currentPlan.ascAllocated.clear();
        if (ensureClassAndAsc.classId !== 11) state.currentPlan.allowOracle = false;
      }
      if (state.currentPlan.ascId !== ensureClassAndAsc.ascId) {
        state.currentPlan.ascId = ensureClassAndAsc.ascId;
        state.currentPlan.ascAllocated.clear();
      }
    }
    state.currentPlan.choices[nodeId] = String(effectId);
    if (!state.currentPlan.ascAllocated.has(nodeId)) {
      const p = shortestPathTo(nodeId);
      if (p) {
        for (const x of p) state.currentPlan.ascAllocated.add(x);
      }
    }
    reconcileAllocations();
    state.dirty = true;
    recomputeSearch();
    refreshAllUI();
  }

  function renderHiddenDrawer() {
    const dr = document.getElementById("hiddenDrawer");
    if (!dr || !state.tree || !state.tree.hiddenCatalog) return;
    const cat = state.tree.hiddenCatalog;
    const isEn = state.prefs.language === "en";
    const isTw = state.prefs.language === "zh-TW";

    const badgeEl = document.getElementById("lblHiddenBadge");
    const subEl = document.getElementById("lblHiddenSub");
    const prevBtn = document.getElementById("btnHiddenPreviewSwitch");
    const tabMain = document.getElementById("btnHiddenTabMain");
    const tabAsc = document.getElementById("btnHiddenTabAsc");
    const tabBlight = document.getElementById("btnHiddenTabBlighted");

    const unlockedMainCnt = (cat.mainClusters || []).filter((c) => isMainCondSatisfied(c.notableId)).length;
    const allocMainCnt = (cat.mainClusters || []).filter((c) => state.currentPlan.allocated.has(c.notableId)).length;

    if (badgeEl) {
      badgeEl.textContent = isEn
        ? `👁 PoE2 1.0 Hidden Passives (${allocMainCnt}/9 Main Active)`
        : isTw
        ? `👁 1.0 條件與隱藏天賦 (主樹已解鎖 ${unlockedMainCnt}/9)`
        : `👁 1.0 条件与隐藏天赋 (主树已解锁 ${unlockedMainCnt}/9)`;
    }
    if (subEl) {
      subEl.textContent = isEn
        ? "9 Main Clusters (15 pts) · Oracle 176 / Warband 12 / Sacred Unity · 18 Blighted"
        : isTw
        ? "達成前置條件顯現 · 主樹 9 組(15點) / 升華 3 類 / 塗油專屬 18 個"
        : "达成前置条件显现 · 主树 9 组(15点) / 升华 3 类 / 涂油专属 18 个";
    }
    if (prevBtn) {
      prevBtn.classList.toggle("active-outline", !!state.flags.previewLockedHidden);
      prevBtn.textContent = isEn
        ? `Preview Locked: ${state.flags.previewLockedHidden ? "ON" : "OFF"}`
        : `预览未解锁: ${state.flags.previewLockedHidden ? "开" : "关"}`;
    }
    if (tabMain) {
      tabMain.classList.toggle("active", state.hiddenTab === "main");
      tabMain.textContent = isEn ? "Main Tree (9)" : isTw ? "主樹條件 (9組)" : "主树条件 (9组)";
    }
    if (tabAsc) {
      tabAsc.classList.toggle("active", state.hiddenTab === "asc");
      tabAsc.textContent = isEn ? "Ascendancy (3)" : isTw ? "升華隱藏 (先知/軍團)" : "升华隐藏 (先知/軍團)";
    }
    if (tabBlight) {
      tabBlight.classList.toggle("active", state.hiddenTab === "blighted");
      tabBlight.textContent = isEn ? "Anoint-Only (18)" : isTw ? "塗油專屬 (18)" : "涂油专属 (18)";
    }

    const listEl = document.getElementById("hiddenPassiveList");
    if (!listEl) return;

    if (state.hiddenTab === "main") {
      const cards = (cat.mainClusters || [])
        .map((cl) => {
          const nid = cl.notableId;
          const nv = resolveNodeView(nid);
          const isAlloc = state.currentPlan.allocated.has(nid);
          const condMet = isMainCondSatisfied(nid);
          const isPref = !!(window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, nid) : state.currentPlan.preferred.has(nid));
          const foc = state.focusedHiddenNodeId === nid ? "focused" : "";
          const stateCls = isAlloc ? "is-allocated" : condMet ? "is-unlocked" : "";
          const chainCls = cl.chainFrom ? "is-chained" : "";

          let metCnt = 0;
          const gatePills = cl.gateIds
            .map((gid) => {
              const gAlloc = state.currentPlan.allocated.has(gid);
              if (gAlloc) metCnt++;
              const gnv = resolveNodeView(gid);
              return `<span class="hidden-gate-pill ${gAlloc ? "met" : ""}" data-hidden-locate-gate="${gid}" title="${isEn ? "Click to locate prerequisite Notable" : "点击定位此条件前置核心天赋"}">${gAlloc ? "✓" : "✗"} ${escapeHtml(gnv?.shortName || gid)}</span>`;
            })
            .join("");

          let statusHtml = "";
          if (isAlloc) {
            statusHtml = `<span class="hidden-status-pill allocated">${isEn ? "✓ Allocated" : "✓ 已点亮"}</span>`;
          } else if (condMet) {
            statusHtml = `<span class="hidden-status-pill unlocked">${isEn ? "🔓 Unlocked" : "🔓 已解锁"}</span>`;
          } else {
            statusHtml = `<span class="hidden-status-pill locked">🔒 ${metCnt}/${cl.gateIds.length}</span>`;
          }

          let unlockBtnLabel = "";
          if (isAlloc) {
            unlockBtnLabel = isEn ? "Unallocate" : "取消点亮";
          } else if (condMet) {
            const p = shortestPathTo(nid);
            const pts = p ? p.length : 1;
            unlockBtnLabel = isEn ? `Allocate (+${pts})` : `直接点亮 (+${pts}点)`;
          } else {
            const plan = computeConditionalUnlockPlan(nid);
            const pts = plan ? plan.addedNodes.length : 0;
            unlockBtnLabel = pts > 0
              ? (isEn ? `1-Click Unlock (+${pts})` : `一键解锁并点亮 (+${pts}点)`)
              : (isEn ? "Unlock" : "一键解锁");
          }

          const clusterSub = cl.nodeIds.length > 1
            ? `<small style="color:#c4b5fd">${isEn ? `(${cl.nodeIds.length} nodes)` : `(含 ${cl.nodeIds.length - 1} 小点共 ${cl.nodeIds.length} 点)`}</small>`
            : "";
          const chainTag = cl.chainFrom
            ? `<span style="color:#c084fc;font-size:11px;">↳ ${isEn ? "Stage 2 Chain:" : "二阶连锁："}</span>`
            : "";

          return `
            <div class="hidden-cluster-card ${stateCls} ${chainCls} ${foc}" data-hidden-locate="${nid}">
              <div class="hidden-card-top">
                <div class="hidden-card-title">${chainTag}<span>${escapeHtml(nv?.shortName || nid)}</span>${clusterSub}</div>
                ${statusHtml}
              </div>
              <div class="hidden-card-stats">${(nv?.stats || []).map((s) => escapeHtml(s)).join(" · ")}</div>
              <div class="hidden-gates-row">
                <span class="hidden-gate-label">${isEn ? "Requires:" : "达成条件："}</span>
                ${gatePills}
              </div>
              <div class="hidden-card-actions">
                <button type="button" class="legion-mini-btn ${isAlloc ? "active-ring" : ""}" data-hidden-unlock="${nid}">${escapeHtml(unlockBtnLabel)}</button>
                <button type="button" class="legion-mini-btn ${isPref ? "active-star" : ""}" data-hidden-pref="${nid}" title="${isEn ? "Mark Preferred (Auto-Generate automatically includes all prerequisites!)" : "设为 ★ 偏爱（「自动生成」将自动连同全部前置条件求解最优路线！）"}">${isPref ? (isEn ? "★ Preferred" : "★ 已偏爱") : (isEn ? "☆ Prefer" : "☆ 偏爱")}</button>
              </div>
            </div>
          `;
        })
        .join("");

      listEl.innerHTML = cards;
      return;
    }

    if (state.hiddenTab === "asc") {
      const orInfo = cat.oracle || { classId: 11, ascId: "Druid1", gateNodeId: "5571", totalNodes: 176, notableIds: [] };
      const oracleUnlocked = isOracleActive();
      const qOr = (state.hiddenOracleFilter || "").trim().toLowerCase();
      const filteredOracleNotables = (orInfo.notableIds || []).filter((oid) => {
        if (!qOr) return true;
        const onv = resolveNodeView(oid);
        const rawO = state.tree.nodes[oid];
        const hay = `${onv?.name || ""}\n${(onv?.stats || []).join("\n")}\n${rawO?.name?.tw || ""}\n${rawO?.name?.en || ""}`.toLowerCase();
        return hay.includes(qOr);
      });

      const oracleRows = filteredOracleNotables
        .slice(0, 42)
        .map((oid) => {
          const onv = resolveNodeView(oid);
          const oAlloc = state.currentPlan.allocated.has(oid);
          const oPref = !!(window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, oid) : state.currentPlan.preferred.has(oid));
          return `
            <div class="ks-notable-row" data-hidden-locate="${oid}">
              <div class="ks-notable-info">
                <div class="ks-notable-name" style="color:${oAlloc ? GOLD : "#7dd3fc"}">${oAlloc ? "✓ " : ""}${escapeHtml(onv?.shortName || oid)}</div>
                <div class="ks-notable-stat">${escapeHtml((onv?.stats || [])[0] || "")}</div>
              </div>
              <div class="ks-notable-btns">
                ${oracleUnlocked ? `<button type="button" class="legion-mini-btn ${oPref ? "active-star" : ""}" data-hidden-pref="${oid}">${oPref ? "★" : "☆"}</button>` : ""}
              </div>
            </div>
          `;
        })
        .join("");

      // Warband Duelist1 Card
      const wbEntry = (cat.ascClusters || []).find((x) => x.type === "warband_choice");
      const wbClassId = wbEntry ? wbEntry.classId : 3;
      const curWbChoice =
        state.currentPlan.classId === wbClassId && state.currentPlan.ascId === "Duelist1"
          ? String(state.currentPlan.choices["635"] || "")
          : "";
      const wbVariants = wbEntry?.variants || [];
      const wbBtnsHtml = wbVariants
        .map((v) => {
          const ov = state.tree.overrides[v.effectId];
          const nm = ov ? formatBiName(ov.name) : v.effectId;
          const act = curWbChoice === v.effectId ? "active" : "";
          return `<button type="button" class="warband-pill-btn ${act}" data-hidden-warband="${v.effectId}" data-wb-class="${wbClassId}">${escapeHtml(nm)} (4)</button>`;
        })
        .join("");

      const activeWbObj = wbVariants.find((v) => v.effectId === curWbChoice) || wbVariants[0];
      const wbNodesHtml = (activeWbObj?.nodeIds || [])
        .map((wnId) => {
          const wnv = resolveNodeView(wnId);
          const wAlloc = curWbChoice === activeWbObj.effectId && state.currentPlan.ascAllocated.has(wnId);
          return `
            <div class="ks-notable-row" data-hidden-asc-node="${wnId}" data-wb-eff="${activeWbObj.effectId}" data-wb-class="${wbClassId}">
              <div class="ks-notable-info">
                <div class="ks-notable-name" style="color:${wAlloc ? GOLD : "#fde68a"}">${wAlloc ? "✓ " : ""}${escapeHtml(wnv?.shortName || wnId)}</div>
                <div class="ks-notable-stat">${escapeHtml((wnv?.stats || [])[0] || "")}</div>
              </div>
              <div class="ks-notable-btns">
                <button type="button" class="legion-mini-btn ${wAlloc ? "active-ring" : ""}" data-hidden-alloc-wb="${wnId}" data-wb-eff="${activeWbObj.effectId}" data-wb-class="${wbClassId}">${wAlloc ? (isEn ? "Active" : "已点亮") : (isEn ? "Unlock" : "点亮")}</button>
              </div>
            </div>
          `;
        })
        .join("");

      // Huntress2 #28254 Sacred Unity Card
      const huEntry = (cat.ascClusters || []).find((x) => x.type === "multi_gate");
      const huClassId = huEntry ? huEntry.classId : 2;
      const isHuntress2 = state.currentPlan.classId === huClassId && state.currentPlan.ascId === "Huntress2";
      const suAlloc = isHuntress2 && state.currentPlan.ascAllocated.has("28254");
      const suNv = resolveNodeView("28254");
      const suGatePills = ["41401", "62743", "46070"]
        .map((gid) => {
          const met = isHuntress2 && state.currentPlan.ascAllocated.has(gid);
          const gnv = resolveNodeView(gid);
          return `<span class="hidden-gate-pill ${met ? "met" : ""}">${met ? "✓" : "✗"} ${escapeHtml(gnv?.shortName || gid)}</span>`;
        })
        .join("");

      listEl.innerHTML = `
        <div class="hidden-cluster-card ${oracleUnlocked ? "is-unlocked" : ""}">
          <div class="hidden-card-top">
            <div class="hidden-card-title"><span>🔮 ${isEn ? "Druid · Oracle: The Unseen Path" : "德魯伊 · 天啟先知：未見之道"}</span></div>
            <span class="hidden-status-pill ${oracleUnlocked ? "unlocked" : "locked"}">${oracleUnlocked ? (isEn ? "Unlocked (176)" : "已解锁 176 点") : (isEn ? "176 Nodes / 42 Notables" : "176点 / 42核心")}</span>
          </div>
          <div class="hidden-card-stats">${isEn ? 'Allocating "The Unseen Path" (#5571) on Oracle reveals 176 hidden main-tree passives (42 Notables).' : "在德魯伊升华「天啟先知」点亮核心「未見之道 (#5571)」后，主天赋树显现 176 个专属隐藏节点（含 42 个核心大点）。"}</div>
          <div class="hidden-card-actions" style="justify-content:space-between;flex-wrap:wrap;">
            <button type="button" class="legion-mini-btn ${state.flags.previewOracleOverlay ? "active-ring" : ""}" data-hidden-oracle-preview>${
              isEn
                ? `Canvas Overlay: ${state.flags.previewOracleOverlay ? "ON" : "OFF"}`
                : `跨职业画布预览: ${state.flags.previewOracleOverlay ? "开" : "关"}`
            }</button>
            <button type="button" class="legion-mini-btn ${oracleUnlocked ? "active-ring" : ""}" data-hidden-oracle-activate data-oracle-class="${orInfo.classId}">${
              oracleUnlocked
                ? (isEn ? "✓ Active on Druid" : "✓ 已激活天啟先知")
                : (isEn ? "Switch to Oracle & Unlock" : "切换天啟先知并一键解锁")
            }</button>
          </div>
          <input id="inputOracleHiddenFilter" type="text" class="anoint-filter-input" value="${escapeHtml(state.hiddenOracleFilter)}" placeholder="${isEn ? "Filter 42 Oracle hidden Notables…" : "筛选 42 个天啟先知隐藏核心大点…"}" autocomplete="off" spellcheck="false">
          <div class="oracle-sub-list">${oracleRows}</div>
        </div>

        <div class="hidden-cluster-card ${curWbChoice ? "is-unlocked" : ""}">
          <div class="hidden-card-top">
            <div class="hidden-card-title"><span>⚔️ ${isEn ? "Duelist · Lessons in War (12 Hidden)" : "決鬥者 · 戰爭教訓（三軍團 12 個隱藏核心）"}</span></div>
            <span class="hidden-status-pill ${curWbChoice ? "unlocked" : "locked"}">${curWbChoice ? (isEn ? "Revealed" : "已揭露 4 点") : "3 × 4"}</span>
          </div>
          <div class="hidden-card-stats">${isEn ? "Choosing Redblade, Mutewind, or Brinerot on Lessons in War (#635) replaces the 4 Warband placeholders with 4 hidden Warband Notables:" : "在升华「戰爭教訓 (#635)」选择紅刃、啞風或布琳洛特军团后，上方 4 个军团占位槽将揭露对应的 4 个专属隐藏核心天赋："}</div>
          <div class="warband-pill-grid">${wbBtnsHtml}</div>
          <div class="oracle-sub-list" style="max-height:155px;">${wbNodesHtml}</div>
        </div>

        <div class="hidden-cluster-card ${suAlloc ? "is-allocated" : ""}">
          <div class="hidden-card-top">
            <div class="hidden-card-title"><span>🦅 ${escapeHtml(suNv?.shortName || "聖潔一統")}</span><small style="color:#c4b5fd">${isEn ? "(Huntress · Ritualist/Spirit)" : "(女獵手 · 靈魂行者)"}</small></div>
            <span class="hidden-status-pill ${suAlloc ? "allocated" : "locked"}">${suAlloc ? (isEn ? "✓ Allocated" : "✓ 已点亮") : (isEn ? "3 Spirit Gates" : "需 3 灵兽核心")}</span>
          </div>
          <div class="hidden-card-stats">${(suNv?.stats || []).map((s) => escapeHtml(s)).join(" · ")}</div>
          <div class="hidden-gates-row">${suGatePills}</div>
          <div class="hidden-card-actions">
            <button type="button" class="legion-mini-btn ${suAlloc ? "active-ring" : ""}" data-hidden-sacred-unity data-hu-class="${huClassId}">${
              suAlloc
                ? (isEn ? "Locate on Ascendancy" : "定位升华节点")
                : (isEn ? "Switch & 1-Click Unlock (7/8 Asc)" : "前往并一键集齐三灵兽解锁 (7/8升华)")
            }</button>
          </div>
        </div>
      `;
      return;
    }

    // Tab 3: 18 Blighted Anoint-Exclusive Hidden Notables (including #11184 澤洛克之贈 Zarokh's Gift!)
    const blightedCards = (cat.blightedIds || [])
      .map((bid) => {
        const bnv = resolveNodeView(bid);
        const rawB = state.tree.nodes[bid];
        const isAn = state.currentPlan.anointedNodeId === bid;
        const foc = state.focusedHiddenNodeId === bid ? "focused" : "";
        return `
          <div class="hidden-cluster-card ${isAn ? "is-allocated" : ""} ${foc}" data-hidden-locate="${bid}">
            <div class="hidden-card-top">
              <div class="hidden-card-title">
                <span>${rawB?.blightedJewel ? "💎 " : "💧 "}${escapeHtml(bnv?.shortName || bid)}</span>
                ${rawB?.blightedJewel ? `<small style="color:#f0abfc">${isEn ? "(3× T4 Sinister Socket)" : "(3×T4 不祥珠寶插槽)"}</small>` : ""}
              </div>
              <span class="hidden-status-pill ${isAn ? "allocated" : "locked"}">${isAn ? (isEn ? "✓ Anointed" : "✓ 已涂油") : (isEn ? "Anoint Only" : "涂油专属")}</span>
            </div>
            <div class="hidden-card-stats">${(bnv?.stats || []).map((s) => escapeHtml(s)).join(" · ")}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
              <div class="emotion-pills-row">${formatAnointRecipePillsHtml(rawB?.recipe || [], true)}</div>
              <button type="button" class="legion-mini-btn ${isAn ? "active-ring" : ""}" data-hidden-anoint="${bid}">${isAn ? (isEn ? "Clear" : "取消涂油") : (isEn ? "💧 Anoint" : "💧 设为涂油")}</button>
            </div>
          </div>
        `;
      })
      .join("");
    listEl.innerHTML = blightedCards;
  }

  // F2 Instant Toggle Between English ("en") and Traditional Chinese ("zh-TW")
  function toggleLanguageF2() {
    const nextLang = state.prefs.language === "en" ? "zh-TW" : "en";
    state.prefs.language = nextLang;
    const sel = document.getElementById("selLanguage");
    if (sel) sel.value = nextLang;
    Backend.savePreferences(state.prefs);
    recomputeSearch();
    refreshAllUI();

    // Immediately re-render any open Node Details Modal or live Hover Card right under cursor!
    if (state.modalNodeId && !document.getElementById("modalNode").classList.contains("hidden")) {
      openNodeDetailsModal(state.modalNodeId);
    }
    if (state.hoveredNodeId) {
      const hId = state.hoveredNodeId;
      state.hoveredNodeId = null;
      updateHoverState(hId, state.lastPointerX, state.lastPointerY);
    }
    showToast(
      nextLang === "en"
        ? "Language: English (Press F2 for 繁體中文)"
        : "已切換為：繁體中文（按 F2 切換 English）"
    );
  }

  // ==================== UI Rendering ====================
  function applyTheme() {
    let th = state.prefs.theme || "dark";
    if (th === "system") {
      th = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    document.documentElement.setAttribute("data-theme", th);
    document.querySelectorAll("#themeSegment .seg-opt").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeVal === state.prefs.theme);
    });
  }

  function updateAscJumpButton() {
    const d = uiDict();
    const asc = getActiveAsc();
    const btn = document.getElementById("btnJumpAsc");
    if (!asc) {
      btn.classList.add("hidden");
      return;
    }
    btn.classList.remove("hidden");
    btn.classList.toggle("active", state.viewingAsc);
    btn.textContent = state.viewingAsc ? d.backMain : d.jumpAsc;
  }

  function renderStaticLabels() {
    const d = uiDict();
    const legCnt = (state.tree?.jewelConfig?.legionSockets || []).length || 17;
    const sockCnt = state.sockets.length || 60;
    document.getElementById("lblSnapshotTitle").textContent = d.snapshotTitle;
    document.getElementById("lblSnapItemMain").textContent = d.snapItemMain;
    document.getElementById("lblSnapItemSub").textContent = d.snapItemSub;
    document.getElementById("lblAboutSnapBtn").textContent = d.aboutSnapBtn;
    document.getElementById("lblOracleToggle").textContent = d.oracleToggle;
    document.getElementById("lblLegionBtn").textContent = d.legionBtnFmt(legCnt);
    document.getElementById("lblAtdBtn").textContent = d.atdBtnFmt(sockCnt);
    document.getElementById("lblTimelostBtn").textContent = d.timelostBtnFmt(sockCnt);
    document.getElementById("lblCmBtn").textContent = d.cmBtn;
    document.getElementById("lblAnointBtn").textContent = d.anointBtn;
    const hidBtn = document.getElementById("btnHiddenShowcase");
    if (hidBtn) {
      document.getElementById("lblHiddenBtn").textContent = d.hiddenBtnFmt(countActiveHiddenPassives());
      hidBtn.classList.toggle("active", state.flags.hiddenShowcase);
    }
    document.getElementById("btnLegionKeystones").classList.toggle("active", state.flags.legionShowcase);
    document.getElementById("btnAtdShowcase").classList.toggle("active", state.flags.atdShowcase);
    document.getElementById("btnTimelostShowcase").classList.toggle("active", state.flags.timelostShowcase);
    document.getElementById("btnCmShowcase").classList.toggle("active", state.flags.cmShowcase);
    document.getElementById("btnAnointShowcase").classList.toggle("active", state.flags.anointShowcase);
    const f2Btn = document.getElementById("btnLangF2");
    if (f2Btn) {
      f2Btn.classList.toggle("en-active", state.prefs.language === "en");
      document.getElementById("lblLangF2").textContent =
        state.prefs.language === "en" ? "EN ⇄ 繁 (F2)" : "繁 ⇄ EN (F2)";
    }
    syncDrawerMinimizeDOM();
    document.getElementById("lblFromNothingBtn").textContent = d.fromNothingBtn;
    document.getElementById("lblFromNothingSwitch").textContent = state.flags.showAllFromNothing ? d.switchOn : d.switchOff;
    document.getElementById("btnFromNothingAll").classList.toggle("active", state.flags.showAllFromNothing);
    document.getElementById("btnFromNothingAll").setAttribute("aria-pressed", state.flags.showAllFromNothing ? "true" : "false");
    document.getElementById("lblQuickSockets").textContent = d.quickSockets;
    document.getElementById("lblQuickKeystones").textContent = d.quickKeystones;
    document.getElementById("btnQuickSockets").classList.toggle("active", state.flags.showSockets);
    document.getElementById("btnQuickKeystones").classList.toggle("active", state.flags.showKeystones);

    document.getElementById("lblPlanLibrary").textContent = d.planLibrary;
    document.getElementById("btnNewPlan").textContent = d.newBtn;
    document.getElementById("btnImportPlan").textContent = d.importBtn;
    document.getElementById("lblDirtyBadge").textContent = d.unsaved;
    document.getElementById("btnSavePlan").textContent = d.saveBtn;
    document.getElementById("btnRenamePlan").textContent = d.renameBtn;
    document.getElementById("btnDeletePlan").textContent = d.deleteBtn;
    document.getElementById("lblMoreBtn").textContent = d.moreBtn;
    document.getElementById("menuDuplicatePlan").textContent = d.dupPlan;
    document.getElementById("menuCopyCode").textContent = d.copyCode;
    document.getElementById("menuCopyLink").textContent = d.copyLink;
    document.getElementById("menuExportPNG").textContent = d.exportPng;
    document.getElementById("menuOpenDataDir").textContent = d.openDataDir;
    document.getElementById("shareCopyCode").textContent = d.copyCode;
    document.getElementById("shareCopyLink").textContent = d.copyLink;
    document.getElementById("shareExportPNG").textContent = d.exportPng;
    document.getElementById("lblPrefPopTitle").textContent = d.prefPopTitle;
    document.getElementById("btnReplanOnlyPref").textContent = d.replanOnlyPref;
    document.getElementById("btnClearPreferred").textContent = d.clearPref;
    document.getElementById("btnModeMinPts").textContent = d.modeMinPts;
    document.getElementById("btnModeMaxJewels").textContent = d.modeMaxJewels;
    document.getElementById("btnModeMinPts").classList.toggle("active", state.genMode !== "max_jewels");
    document.getElementById("btnModeMaxJewels").classList.toggle("active", state.genMode === "max_jewels");
    document.getElementById("selJewelBudget").classList.toggle("hidden", state.genMode !== "max_jewels");
    document.getElementById("selJewelBudget").value = String(state.maxExtraPerJewel);
    const curPrefSig = `${state.currentPlan.classId}|${state.maxExtraPerJewel}|${Array.from(state.currentPlan.preferred).sort().join(",")}`;
    const canRetryVar = state.genMode === "max_jewels" && state.lastMaxJewelsSig === curPrefSig && state.currentPlan.allocated.size > 0;
    document.getElementById("btnGenerate").textContent =
      state.genMode === "max_jewels" ? (canRetryVar ? d.retryGenJewels : d.autoGenJewels) : d.autoGen;
    document.getElementById("btnCancelGenerate").textContent = d.cancelGen;
    document.getElementById("lblGenHint").textContent = d.genHint;
    document.getElementById("inputSearch").placeholder = d.searchPlaceholder;
    document.getElementById("lblCatPopTitle").textContent = d.catPopTitle;
    document.getElementById("btnClearCategories").textContent = d.clearCat;
    document.getElementById("lblResPopTitle").textContent = d.resPopTitle;
    document.getElementById("lblCanvasHint").textContent = d.canvasHint;
    document.getElementById("lblInspectorTitle").textContent = d.inspectorTitle;
    document.getElementById("btnResetTree").textContent = d.resetBtn;
    document.getElementById("lblChipStr").textContent = d.strLbl;
    document.getElementById("lblChipDex").textContent = d.dexLbl;
    document.getElementById("lblChipInt").textContent = d.intLbl;
    document.getElementById("lblChipJwl").textContent = d.jwlLbl;
    document.getElementById("tabEffects").textContent = d.tabEffects;
    document.getElementById("tabPicked").textContent = d.tabPicked;
    document.getElementById("tabJewels").textContent =
      state.currentPlan.activeJewels.size > 0 ? `${d.tabJewels} (${state.currentPlan.activeJewels.size})` : d.tabJewels;
    document.getElementById("lblSnapshotStatus").textContent = d.snapshotStatus;
    document.getElementById("btnToggleInspector").textContent = d.inspectorToggle;
  }

  function renderClassAndAscBar() {
    const d = uiDict();
    const dl = dataLangKey();
    const cls = getActiveClass();
    document.getElementById("lblCurrentClass").textContent = cls
      ? (cls.name[dl] || cls.name.tw) + (cls.wip ? " (WIP)" : "")
      : "";

    const asc = getActiveAsc();
    document.getElementById("lblCurrentAsc").textContent = asc ? (asc[dl] || asc.tw || asc.en) : d.noAsc;
    updateAscJumpButton();

    const oracleBtn = document.getElementById("btnOracleToggle");
    if (state.currentPlan.classId === 11) {
      oracleBtn.classList.remove("hidden");
      oracleBtn.classList.toggle("active", !!state.currentPlan.allowOracle);
    } else {
      oracleBtn.classList.add("hidden");
    }

    const popCls = document.getElementById("popClasses");
    popCls.innerHTML = state.tree.classes
      .map((c) => {
        const nm = formatBiName(c.name) + (c.wip ? " (WIP)" : "");
        const ascNames = (c.ascendancies || []).map((a) => a[dl] || a.tw).join(" / ");
        const active = c.id === state.currentPlan.classId ? "active" : "";
        return `
          <button type="button" class="pop-item ${active}" data-select-class="${c.id}">
            <span class="pop-check">${active ? "✓" : ""}</span>
            <div class="pop-item-col">
              <span><b>${escapeHtml(nm)}</b> <small style="margin-left:6px">力${c.base[0]} / 敏${c.base[1]} / 智${c.base[2]}</small></span>
              ${ascNames ? `<small>${escapeHtml(ascNames)}</small>` : ""}
            </div>
          </button>
        `;
      })
      .join("");

    const popAsc = document.getElementById("popAscendancies");
    const ascItems = [
      `<button type="button" class="pop-item ${!asc ? "active" : ""}" data-select-asc="">
        <span class="pop-check">${!asc ? "✓" : ""}</span>
        <span>${escapeHtml(d.noAsc)}</span>
      </button>`,
      ...((cls && cls.ascendancies) || []).map((a) => {
        const act = asc && asc.id === a.id ? "active" : "";
        const label = isBilingual() && a.en ? `${a[dl] || a.tw} (${a.en})` : (a[dl] || a.tw || a.en);
        return `
          <button type="button" class="pop-item ${act}" data-select-asc="${escapeHtml(a.id)}">
            <span class="pop-check">${act ? "✓" : ""}</span>
            <span>${escapeHtml(label)}</span>
          </button>
        `;
      }),
    ];
    popAsc.innerHTML = ascItems.join("");
  }

  function formatTimestamp(ts) {
    if (!ts) return "";
    const dt = new Date(ts * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }

  function renderPlanSidebar() {
    const d = uiDict();
    const dl = dataLangKey();
    const listEl = document.getElementById("planList");

    document.getElementById("lblCurrentPlanName").textContent = state.currentPlan.name || d.newPlanDefault;
    document.getElementById("lblDirtyBadge").classList.toggle("hidden", !state.dirty);
    document.getElementById("btnDeletePlan").disabled = !state.currentPlan.id;

    if (state.plans.length === 0) {
      listEl.innerHTML = `<div class="empty-hint">${escapeHtml(d.emptyPlans)}</div>`;
      return;
    }

    listEl.innerHTML = state.plans
      .map((pl) => {
        const isAct = pl.id === state.currentPlan.id;
        const pSum = window.Poe2WeaponSets
          ? window.Poe2WeaponSets.getSummary(isAct ? state.currentPlan : pl)
          : {
              totalEffectivePts: isAct ? state.currentPlan.allocated.size : (pl.allocated || []).length,
              mainPts: isAct ? state.currentPlan.allocated.size : (pl.allocated || []).length,
              maxSetPts: 0,
            };
        const pts = pSum.totalEffectivePts;
        const over = pts > state.tree.maxPoints ? "over" : "";
        const cls = state.classById.get(isAct ? state.currentPlan.classId : pl.classId);
        const clsName = cls ? cls.name[dl] || cls.name.tw : "";
        const ptsTxt =
          pSum.maxSetPts > 0
            ? `${d.ptsShortFmt(pts)} (主${pSum.mainPts}+組${pSum.maxSetPts})`
            : d.ptsShortFmt(pts);
        return `
          <div class="plan-card ${isAct ? "active" : ""}" data-plan-id="${escapeHtml(pl.id)}">
            <div class="plan-card-top">
              <span class="plan-card-name">${escapeHtml(isAct ? state.currentPlan.name : pl.name)}</span>
              <span class="plan-card-class">${escapeHtml(clsName)}</span>
            </div>
            <div class="plan-card-meta">
              <span class="plan-card-pts ${over}">${escapeHtml(ptsTxt)}</span>
              <span>${escapeHtml(formatTimestamp(pl.updatedAt))}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderCategoriesPopover() {
    const d = uiDict();
    const dl = dataLangKey();
    document.getElementById("lblCategoriesBtn").textContent = d.categoriesFmt(state.selectedCategories.size);

    const grouped = { defense: [], damage: [], combat: [], special: [] };
    for (const c of state.tree.categories) {
      (grouped[c.group] || grouped.special).push(c);
    }

    const container = document.getElementById("categoriesContainer");
    container.innerHTML = Object.entries(grouped)
      .map(([gk, items]) => {
        const chips = items
          .map((c) => {
            const checked = state.selectedCategories.has(c.id) ? "checked" : "";
            const nm = c.name[dl] || c.name.tw;
            return `
              <button type="button" class="cat-chip ${checked}" data-cat-id="${c.id}">
                <span class="cat-dot" style="background:${c.color}"></span>
                <span>${escapeHtml(nm)}</span>
                <span class="cat-cnt">${c.count}</span>
              </button>
            `;
          })
          .join("");
        return `
          <div>
            <div class="cat-group-title">${escapeHtml(d.catGroups[gk] || gk)}</div>
            <div class="cat-chip-list">${chips}</div>
          </div>
        `;
      })
      .join("");
  }

  function renderPreferredPopover() {
    const d = uiDict();
    const counts = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getPreferredCounts(state.currentPlan)
      : { main: state.currentPlan.preferred.size, p1: 0, p2: 0, p3: 0, wsTotal: 0, total: state.currentPlan.preferred.size };
    const caps = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getCapabilities(state.currentPlan)
      : { maxSets: 2, budget: 24 };

    const btnPrefEl = document.getElementById("btnPreferred");
    if (btnPrefEl) {
      btnPrefEl.classList.toggle("ws-pref-1", state.activeWeaponSet === "1");
      btnPrefEl.classList.toggle("ws-pref-2", state.activeWeaponSet === "2");
      btnPrefEl.classList.toggle("ws-pref-3", state.activeWeaponSet === "3");
    }
    let btnLabel = d.preferredFmt(counts.total);
    if (counts.wsTotal > 0) {
      const parts = [`主${counts.main}`, `I:${counts.p1}`, `II:${counts.p2}`];
      if (caps.maxSets >= 3 || counts.p3 > 0) parts.push(`III:${counts.p3}`);
      btnLabel = `${d.preferredFmt(counts.total)} (${parts.join("·")})`;
    } else if (state.activeWeaponSet) {
      const short = window.Poe2WeaponSets?.SET_META[state.activeWeaponSet]?.short || state.activeWeaponSet;
      btnLabel = `${d.preferredFmt(counts.total)} · 組${short}`;
    }
    document.getElementById("lblPreferredCount").textContent = btnLabel;

    const modeBarEl = document.getElementById("prefTargetModeBar");
    if (modeBarEl) {
      const curMode = state.activeWeaponSet || "";
      modeBarEl.innerHTML = `
        <span>Ctrl+左键标星目标：</span>
        <div class="pref-target-pills">
          <button type="button" class="pref-mode-pill pm-main ${curMode === "" ? "active" : ""}" data-pref-mode="">主树(${counts.main})</button>
          <button type="button" class="pref-mode-pill pm-1 ${curMode === "1" ? "active" : ""}" data-pref-mode="1">組I(${counts.p1})</button>
          <button type="button" class="pref-mode-pill pm-2 ${curMode === "2" ? "active" : ""}" data-pref-mode="2">組II(${counts.p2})</button>
          <button type="button" class="pref-mode-pill pm-3 ${curMode === "3" ? "active" : ""} ${caps.maxSets < 3 ? "locked" : ""}" data-pref-mode="3">組III${caps.maxSets < 3 ? "🔒" : ""}(${counts.p3})</button>
        </div>
      `;
    }

    const listEl = document.getElementById("preferredList");
    if (counts.total === 0) {
      listEl.innerHTML = `<div class="empty-hint">${escapeHtml(d.emptyPref)}</div>`;
      return;
    }

    const wsp = (state.currentPlan && state.currentPlan.weaponSetPreferred) || {};
    const wsAlloc = (state.currentPlan && state.currentPlan.weaponSets) || {};
    const groups = [
      { key: "main", title: "★ 主树共享偏爱（所有武器组生效）", color: "var(--gold)", ids: Array.from(state.currentPlan.preferred) },
      { key: "1", title: "★ 武器組 I 专属偏爱", color: "#f87171", ids: wsp["1"] || [] },
      { key: "2", title: "★ 武器組 II 专属偏爱", color: "#34d399", ids: wsp["2"] || [] },
      { key: "3", title: `★ 武器組 III 专属偏爱${caps.maxSets < 3 ? "（需選擇萬兵之主升華）" : ""}`, color: "#60a5fa", ids: wsp["3"] || [] },
    ];

    const htmlSections = [];
    for (const grp of groups) {
      const items = grp.ids.map((nid) => resolveNodeView(nid)).filter(Boolean);
      if (items.length === 0) continue;
      const rowsHtml = items
        .map((nv) => {
          const isAlloc =
            grp.key === "main"
              ? state.currentPlan.allocated.has(nv.id)
              : Array.isArray(wsAlloc[grp.key]) && wsAlloc[grp.key].includes(nv.id);
          const allocBadge = isAlloc ? "✓ " : "";
          const isGlobal = window.Poe2WeaponSets && window.Poe2WeaponSets.isGlobalOnlyKind(nv.kind);
          const moveBtns = isGlobal
            ? ""
            : `<span class="pref-move-pills">
                <button type="button" class="pref-mv-btn ${grp.key === "main" ? "cur-main" : ""}" data-move-pref="${nv.id}" data-move-to="main" title="移至主树共享偏爱">主</button>
                <button type="button" class="pref-mv-btn ${grp.key === "1" ? "cur-1" : ""}" data-move-pref="${nv.id}" data-move-to="1" title="移至武器組 I 偏爱">I</button>
                <button type="button" class="pref-mv-btn ${grp.key === "2" ? "cur-2" : ""}" data-move-pref="${nv.id}" data-move-to="2" title="移至武器組 II 偏爱">II</button>
                ${caps.maxSets >= 3 || grp.key === "3" ? `<button type="button" class="pref-mv-btn ${grp.key === "3" ? "cur-3" : ""}" data-move-pref="${nv.id}" data-move-to="3" title="移至武器組 III 偏爱">III</button>` : ""}
              </span>`;
          return `
            <div class="picked-item" data-locate-node="${nv.id}">
              <div class="picked-item-main">
                <div class="picked-item-name" style="color:${grp.color}">${allocBadge}${escapeHtml(nv.name)}</div>
                <div class="picked-item-sub">${escapeHtml((nv.stats || [])[0] || kindLabel(nv.kind))}</div>
              </div>
              <div class="picked-item-btns">
                ${moveBtns}
                <button type="button" class="mini-icon-btn" data-unprefer-node="${nv.id}" title="取消偏爱">×</button>
              </div>
            </div>
          `;
        })
        .join("");
      htmlSections.push(`<div class="pref-group-hdr" style="color:${grp.color}"><span>${escapeHtml(grp.title)}</span><span>${items.length}</span></div>${rowsHtml}`);
    }
    listEl.innerHTML = htmlSections.join("");
  }

  function prefStarButtonClass(nid) {
    const grp = window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, nid) : (state.currentPlan.preferred.has(nid) ? "main" : "");
    if (grp === "1") return "star-on star-ws-1";
    if (grp === "2") return "star-on star-ws-2";
    if (grp === "3") return "star-on star-ws-3";
    if (grp === "main") return "star-on";
    return "";
  }

  function prefStarButtonLabel(nid) {
    const grp = window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, nid) : "";
    if (grp === "1") return "★I";
    if (grp === "2") return "★II";
    if (grp === "3") return "★III";
    return "★";
  }

  function updateSearchControlsUI() {
    const d = uiDict();
    document.getElementById("btnClearSearch").classList.toggle("hidden", state.searchQuery.length === 0);
    const nav = document.getElementById("searchResultControls");
    if (!isFilteringActive()) {
      nav.classList.add("hidden");
      return;
    }
    nav.classList.remove("hidden");
    document.getElementById("lblResultsCount").textContent = d.resultsFmt(state.matchedNodes.length);
    document.getElementById("lblResPopSub").textContent =
      state.matchedNodes.length > 0 ? `${state.activeResultIdx + 1} / ${state.matchedNodes.length}` : "";

    const listEl = document.getElementById("resultsList");
    if (state.matchedNodes.length === 0) {
      listEl.innerHTML = `<div class="empty-hint">${escapeHtml(d.emptyResults)}</div>`;
      return;
    }
    listEl.innerHTML = state.matchedNodes
      .slice(0, 120)
      .map((nid, idx) => {
        const nv = resolveNodeView(nid);
        const act = idx === state.activeResultIdx ? "background:var(--gold-bg-soft);" : "";
        const starCls = prefStarButtonClass(nid);
        return `
          <div class="picked-item" style="${act}" data-result-idx="${idx}" data-locate-node="${nid}">
            <div class="picked-item-main">
              <div class="picked-item-name">${escapeHtml(nv.name)} <small style="color:var(--text-dim)">(${escapeHtml(kindLabel(nv.kind))})</small></div>
              <div class="picked-item-sub">${escapeHtml((nv.stats || [])[0] || "")}</div>
            </div>
            <div class="picked-item-btns">
              ${nv.refOnly || nv.asc ? "" : `<button type="button" class="mini-icon-btn ${starCls}" data-prefer-toggle="${nid}" title="切换当前组偏爱">${prefStarButtonLabel(nid)}</button>`}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderJewelsTabView() {
    const d = uiDict();
    const jEl = document.getElementById("jewelsView");
    const activeList = Array.from(state.currentPlan.activeJewels.values());

    const flagsHtml = `
      <div class="jtab-section">
        <div class="jtab-flags">
          <button type="button" class="jtab-flag-btn ${state.flags.showSockets ? "active" : ""}" data-jflag="showSockets">
            <span>显示全部孔位</span><small>60</small>
          </button>
          <button type="button" class="jtab-flag-btn ${state.flags.showKeystones ? "active" : ""}" data-jflag="showKeystones">
            <span>显示全部基石</span><small>38</small>
          </button>
          <button type="button" class="jtab-flag-btn ${state.flags.showSmalls ? "active" : ""}" data-jflag="showSmalls">
            <span>高亮覆盖小点</span><small>${state.flags.showSmalls ? "开" : "关"}</small>
          </button>
          <button type="button" class="jtab-flag-btn ${state.currentPlan.baryanic ? "active" : ""}" data-jflag="baryanic">
            <span>巴雅地脉 +40%</span><small>${state.currentPlan.baryanic ? "开" : "关"}</small>
          </button>
          <button type="button" class="jtab-flag-btn ${state.flags.showAllFromNothing ? "active" : ""}" style="grid-column:span 2;" data-jflag="showAllFromNothing">
            <span>◆ 显示全部基石「從無到有」范围 (38)</span><small>${state.flags.showAllFromNothing ? "开" : "关"}</small>
          </button>
        </div>
        <button type="button" class="ctrl-btn small" data-jopen-legion style="border-color:rgba(192,132,252,0.45);color:#e9d5ff;">
          ◈ ${state.flags.legionShowcase ? "隐藏全图 17 个军团基石孔" : "查看全图 17 个军团基石孔"}
        </button>
        <button type="button" class="ctrl-btn small" data-jopen-atd style="border-color:rgba(88,213,232,0.45);color:#a5f3fc;">
          ◎ ${state.flags.atdShowcase ? "隐藏全图 60 个力抗黑暗收益圈" : "查看全图 60 个力抗黑暗收益圈"}
        </button>
        <button type="button" class="ctrl-btn small" data-jopen-timelost style="border-color:rgba(74,222,128,0.45);color:#bbf7d0;">
          ❖ ${state.flags.timelostShowcase ? "隐藏全图 60 个時迭大點排行圈" : "查看全图 60 个時迭大點排行圈"}
        </button>
        <button type="button" class="ctrl-btn small" data-jopen-cm style="border-color:rgba(251,146,60,0.48);color:#fed7aa;">
          ◯ ${state.flags.cmShowcase ? "隐藏受控的蛻變 8 档圆环排行" : "查看受控的蛻變 8 档圆环排行"}
        </button>
        <button type="button" class="ctrl-btn small" data-jopen-anoint style="border-color:rgba(56,189,248,0.48);color:#bae6fd;">
          💧 ${state.flags.anointShowcase ? "隐藏项链涂油省点收益排行" : "查看项链涂油省点收益排行"}
        </button>
        <button type="button" class="ctrl-btn small" data-jopen-hidden style="border-color:rgba(167,139,250,0.5);color:#ddd6fe;">
          👁 ${state.flags.hiddenShowcase ? "隐藏全图条件与隐藏天赋面板" : "查看全图条件与隐藏天赋 (主树9组 / 先知 / 军团)"}
        </button>
      </div>
    `;

    // V9: Secondary Start Jump (人格分裂 Split Personality / 追獵者 道路探求者) & 虛實交織 status card
    const dl = dataLangKey();
    const curStart = currentStartNode();
    const curSplitRaw = state.currentPlan.choices.__splitStartClass;
    const curSplitCid = curSplitRaw !== undefined && curSplitRaw !== null && curSplitRaw !== "" ? parseInt(String(curSplitRaw), 10) : -1;
    const wheelGroups = new Map();
    for (const c of state.tree.classes || []) {
      if (!wheelGroups.has(c.startNode)) {
        wheelGroups.set(c.startNode, { startNode: c.startNode, repId: c.id, names: [] });
      }
      const g = wheelGroups.get(c.startNode);
      if (!c.wip) g.repId = c.id;
      const nm = c.name[dl] || c.name.tw;
      if (!g.names.includes(nm)) g.names.push(nm);
    }
    const splitPills = [
      `<button type="button" class="legion-mini-btn ${curSplitCid < 0 ? "active-ring" : ""}" data-jsplit-class="">无</button>`,
      ...Array.from(wheelGroups.values())
        .filter((wg) => wg.startNode !== curStart)
        .map((wg) => {
          const isSel = curSplitCid >= 0 && state.classById.get(curSplitCid)?.startNode === wg.startNode;
          const lbl = wg.names.slice(0, 2).join("/");
          return `<button type="button" class="legion-mini-btn ${isSel ? "active-ring" : ""}" data-jsplit-class="${wg.repId}" title="模拟传奇珠宝「人格分裂 (Split Personality)」：允许直接从 ${escapeHtml(lbl)} 起点配置天赋">${escapeHtml(lbl)}</button>`;
        }),
    ].join("");
    const entwinedOn = isEntwinedRealitiesActive();
    const extraStarts = getActiveExtraStartClasses();
    const jumpMechanicHtml = `
      <div class="jtab-section">
        <div class="picked-group-hdr" style="padding-top:2px;">⚡ 跨起点与升华隔空跳点 (人格分裂 / 道路探求者 / 虛實交織)</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;padding:2px 2px 4px;">${splitPills}</div>
        ${
          extraStarts.length > 0
            ? `<div class="muted-small" style="color:#5eead4;padding:0 2px;">✓ 已启用跨职业第二起点：${escapeHtml(extraStarts.map((ec) => ec.name[dl] || ec.name.tw).join(" + "))}（可直接点击该起点出口或纳入最优路线）</div>`
            : ""
        }
        ${
          entwinedOn
            ? `<div class="muted-small" style="color:#6ee7b7;padding:2px 2px 0;">✓ 天啟先知「虛實交織」已激活：所有已配置基石天赋自动开启 805 中圈免连线隔空跳点</div>`
            : ""
        }
      </div>
    `;

    let activeHtml = "";
    if (activeList.length === 0) {
      activeHtml = `<div class="empty-hint">${escapeHtml(d.emptyJewels)}</div>`;
    } else {
      const cards = activeList
        .map((j) => {
          const nv = resolveNodeView(j.nodeId);
          const r = effectiveRadii(j.mode);
          const st = state.perSourceStats.get(j.nodeId) || { notables: 0, allocNotables: 0, smalls: 0, allocSmalls: 0, keystones: 0, overlaps: 0, keystoneIds: [] };
          const radTxt = r.inner > 0 ? `${r.inner}-${r.outer}` : `${r.outer}`;
          const ksInfo = st.keystoneIds.length > 0
            ? ` · 基石: ${st.keystoneIds.map((id) => resolveNodeView(id)?.shortName || id).join("+")}`
            : "";
          return `
            <div class="jtab-card" data-jlocate="${j.nodeId}">
              <span class="jtab-dot" style="background:${j.color};opacity:${j.visible === false ? 0.3 : 1}"></span>
              <div class="picked-item-main">
                <div class="picked-item-name">${escapeHtml(nv ? nv.shortName : j.nodeId)} · ${escapeHtml(modeLabel(j.mode))} <small style="color:var(--text-dim)">(${radTxt})</small></div>
                <div class="picked-item-sub">核心 ${st.allocNotables ?? 0}/${st.notables} · 小点 ${st.allocSmalls ?? 0}/${st.smalls} · 重叠 ${st.overlaps}${escapeHtml(ksInfo)}</div>
              </div>
              <div class="picked-item-btns">
                <button type="button" class="mini-icon-btn" data-jedit="${j.nodeId}" title="编辑范围">⚙</button>
                <button type="button" class="mini-icon-btn" data-jvis="${j.nodeId}" title="切换显示">${j.visible === false ? "○" : "●"}</button>
                <button type="button" class="mini-icon-btn" data-jdel="${j.nodeId}" title="移除">×</button>
              </div>
            </div>
          `;
        })
        .join("");
      activeHtml = `
        <div class="jtab-section">
          <div class="picked-group-hdr" style="display:flex;justify-content:space-between;padding-top:2px;">
            <span>已激活范围 (${activeList.length}) · 覆盖核心 ${state.coveredNotablesCount}</span>
            <button type="button" class="text-link-btn danger" data-jclear-all>全部清空</button>
          </div>
          ${cards}
        </div>
      `;
    }

    let overlapHtml = "";
    if (state.overlappingNotables.length > 0) {
      const ovRows = state.overlappingNotables
        .map((ov) => {
          const nv = resolveNodeView(ov.nodeId);
          const dots = ov.sources
            .map((s) => `<span class="jtab-dot" style="background:${s.color};display:inline-block;margin-right:3px;"></span>`)
            .join("");
          return `
            <div class="picked-item" data-joverlap="${ov.nodeId}" data-jlocate="${ov.nodeId}">
              <div class="picked-item-main">
                <div class="picked-item-name">${dots}${escapeHtml(nv ? nv.name : ov.nodeId)} <small style="color:${GOLD}">×${ov.sources.length}</small></div>
                <div class="picked-item-sub">${escapeHtml((nv?.stats || [])[0] || "")}</div>
              </div>
            </div>
          `;
        })
        .join("");
      overlapHtml = `
        <div class="jtab-section">
          <div class="picked-group-hdr">多重珠宝重叠核心 (${state.overlappingNotables.length})</div>
          ${ovRows}
        </div>
      `;
    }

    const verifyNote = `
      <div style="padding:8px 4px;">
        <div class="jtab-verify-note">
          <b>1.0 珠宝数据校验：</b>主树连通珠宝孔 <b>60</b> 个（S01–S60）；1.0 补丁全部范围珠宝半径统一降低 <b>30%</b>（世界坐标系数 <b>×1.2</b>）：小 700 / 中 805 / 大 910 / 军团超大 1050（世界 1260）。受控的蛻變共 8 档圆环（极小 455-665 / 小 560-770 / 中小 665-875 / 中 770-980 / 中大 875-1085 / 大 980-1190 / 超大 1155-1365 / 巨 1260-1470）。
        </div>
      </div>
    `;

    jEl.innerHTML = flagsHtml + jumpMechanicHtml + activeHtml + overlapHtml + verifyNote;
  }

  function renderInspector() {
    const d = uiDict();
    const panel = document.getElementById("inspectorPanel");
    const btnToggle = document.getElementById("btnToggleInspector");
    panel.classList.toggle("hidden", !state.prefs.showInspector);
    btnToggle.classList.toggle("active-outline", !!state.prefs.showInspector);

    const usedPts = state.currentPlan.allocated.size;
    const wsSum = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getSummary({
          ascId: state.currentPlan.ascId,
          ascAllocated: Array.from(state.currentPlan.ascAllocated),
          allocated: Array.from(state.currentPlan.allocated),
          weaponSets: state.currentPlan.weaponSets,
        })
      : { totalEffectivePts: usedPts, maxSetPts: 0 };
    const maxPts = state.tree.maxPoints;
    const counterEl = document.getElementById("lblPointCounter");
    counterEl.textContent =
      wsSum.maxSetPts > 0
        ? `${d.pointsFmt(wsSum.totalEffectivePts, maxPts)} (含武器組 ${wsSum.maxSetPts})`
        : d.pointsFmt(usedPts, maxPts);
    counterEl.classList.toggle("over", wsSum.totalEffectivePts > maxPts);
    if (state.currentPlan.solverContext) {
      counterEl.textContent += " · 外部条件";
      counterEl.title = "沿用导入的跳点或额外起点，未验证装备和升华来源。重置天赋可清除。";
    } else {
      counterEl.removeAttribute("title");
    }

    const asc = getActiveAsc();
    const ascCounterEl = document.getElementById("lblAscCounter");
    if (asc) {
      const ascUsed = state.currentPlan.ascAllocated.size;
      const ascMax = state.tree.maxAscPoints || 8;
      ascCounterEl.classList.remove("hidden");
      ascCounterEl.textContent = d.ascPointsFmt(ascUsed, ascMax);
      ascCounterEl.classList.toggle("over", ascUsed > ascMax);
    } else {
      ascCounterEl.classList.add("hidden");
    }

    const agg = aggregateEffects();
    document.getElementById("valStr").textContent = agg.str;
    document.getElementById("valDex").textContent = agg.dex;
    document.getElementById("valInt").textContent = agg.intel;
    document.getElementById("valJewel").textContent =
      state.currentPlan.activeJewels.size > 0
        ? `${agg.jewels} (${state.currentPlan.activeJewels.size})`
        : String(agg.jewels);

    const effEl = document.getElementById("effectsView");
    const pickEl = document.getElementById("pickedView");
    const jwlEl = document.getElementById("jewelsView");
    document.getElementById("tabEffects").classList.toggle("active", state.inspectorTab === "effects");
    document.getElementById("tabPicked").classList.toggle("active", state.inspectorTab === "picked");
    document.getElementById("tabJewels").classList.toggle("active", state.inspectorTab === "jewels");
    effEl.classList.toggle("hidden", state.inspectorTab !== "effects");
    pickEl.classList.toggle("hidden", state.inspectorTab !== "picked");
    jwlEl.classList.toggle("hidden", state.inspectorTab !== "jewels");

    if (state.inspectorTab === "jewels") {
      renderJewelsTabView();
      return;
    }

    // 1. Effects View
    const wsBannerHtml =
      wsSum.maxSetPts > 0 || state.activeWeaponSet
        ? `<div class="effects-ws-banner">${
            state.activeWeaponSet
              ? `当前统计：<b style="color:${window.Poe2WeaponSets?.SET_META[state.activeWeaponSet]?.color || "var(--gold)"}">共享主树 + 武器組 ${window.Poe2WeaponSets?.SET_META[state.activeWeaponSet]?.short || state.activeWeaponSet}</b>（切换上方组别查看各套武器总属性）`
              : `当前统计：<b>仅共享主树</b>（点击上方 組I / 組II${wsSum.maxSets >= 3 ? " / 組III" : ""} 可叠加查看对应武器组完整属性）`
          }</div>`
        : "";
    if (agg.rows.length === 0) {
      effEl.innerHTML = wsBannerHtml + `<div class="empty-hint">${escapeHtml(d.emptyEffects)}</div>`;
    } else {
      const filtering = isEffectFilteringActive();
      effEl.innerHTML =
        wsBannerHtml +
        agg.rows
          .map((r) => {
            const dim = filtering && !effectMatchesActiveFilter(r) ? "dimmed" : "";
            const cnt = r.count > 1 ? `<span class="effect-count">×${r.count}</span>` : "";
            return `<div class="effect-row ${dim}" data-locate-node="${r.nodeIds[0]}"><span>${highlightStatHtml(r.text)}</span>${cnt}</div>`;
          })
          .join("");
    }

    // 2. Picked View
    const anId = state.currentPlan.anointedNodeId;
    const prefCounts = window.Poe2WeaponSets
      ? window.Poe2WeaponSets.getPreferredCounts(state.currentPlan)
      : { total: state.currentPlan.preferred.size };
    if (usedPts === 0 && wsSum.maxSetPts === 0 && !anId && state.currentPlan.ascAllocated.size === 0 && prefCounts.total === 0) {
      pickEl.innerHTML = `<div class="empty-hint">${escapeHtml(d.emptyPicked)}</div>`;
      return;
    }

    const buckets = {
      anoint: [],
      keystone: [],
      notable: [],
      jewel: [],
      ws1: [],
      ws2: [],
      ws3: [],
      remote: [],
      asc: [],
      small: [],
      unallocPref: [],
    };
    if (anId && state.tree.nodes[anId]) {
      const anv = resolveNodeView(anId);
      if (anv) buckets.anoint.push(anv);
    }
    for (const nid of state.currentPlan.allocated) {
      const nv = resolveNodeView(nid);
      if (!nv) continue;
      if (state.currentPlan.remoteOrigins.has(nid)) buckets.remote.push(nv);
      else if (nv.kind === "keystone") buckets.keystone.push(nv);
      else if (nv.kind === "notable") buckets.notable.push(nv);
      else if (nv.kind === "jewel") buckets.jewel.push(nv);
      else buckets.small.push(nv);
    }
    const wsRec = state.currentPlan.weaponSets || {};
    for (const k of ["1", "2", "3"]) {
      if (k === "3" && (wsSum.maxSets || 2) < 3) continue;
      for (const nid of wsRec[k] || []) {
        const nv = resolveNodeView(nid);
        if (nv) buckets[`ws${k}`].push(nv);
      }
    }
    for (const nid of state.currentPlan.ascAllocated) {
      const nv = resolveNodeView(nid);
      if (nv) buckets.asc.push(nv);
    }
    for (const nid of state.currentPlan.preferred) {
      if (!state.currentPlan.allocated.has(nid)) {
        const nv = resolveNodeView(nid);
        if (nv) buckets.unallocPref.push(nv);
      }
    }
    const wspRec = state.currentPlan.weaponSetPreferred || {};
    for (const k of ["1", "2", "3"]) {
      if (k === "3" && (wsSum.maxSets || 2) < 3) continue;
      const allocSetK = new Set(wsRec[k] || []);
      for (const nid of wspRec[k] || []) {
        if (!allocSetK.has(nid) && !state.currentPlan.allocated.has(nid)) {
          const nv = resolveNodeView(nid);
          if (nv) buckets.unallocPref.push(nv);
        }
      }
    }

    const bucketLabels = Object.assign({}, d.pickedGroups, {
      ws1: "武器組 I 天赋",
      ws2: "武器組 II 天赋",
      ws3: "武器組 III 天赋",
    });

    const sectionsHtml = [];
    for (const [bk, arr] of Object.entries(buckets)) {
      if (arr.length === 0) continue;
      arr.sort((a, b) => a.name.localeCompare(b.name));
      const itemsHtml = arr
        .map((nv) => {
          const isAnointGroup = bk === "anoint";
          const wsOwner = bk === "ws1" ? "1" : bk === "ws2" ? "2" : bk === "ws3" ? "3" : "";
          const starCls = prefStarButtonClass(nv.id);
          const isAlloc = nv.asc
            ? state.currentPlan.ascAllocated.has(nv.id)
            : wsOwner
            ? true
            : state.currentPlan.allocated.has(nv.id);
          const nameColor =
            wsOwner && window.Poe2WeaponSets ? `style="color:${window.Poe2WeaponSets.SET_META[wsOwner].color}"` : "";
          const subTxt = isAnointGroup && nv.recipe
            ? `${formatAnointRecipeText(nv.recipe)} · ${(nv.stats || [])[0] || ""}`
            : ((nv.stats || [])[0] || kindLabel(nv.kind));
          return `
            <div class="picked-item" data-locate-node="${nv.id}">
              <div class="picked-item-main">
                <div class="picked-item-name" ${nameColor}>${isAnointGroup ? "💧 " : ""}${escapeHtml(nv.name)}</div>
                <div class="picked-item-sub">${escapeHtml(subTxt)}</div>
              </div>
              <div class="picked-item-btns">
                ${isAnointGroup
                  ? `<button type="button" class="mini-icon-btn" data-clear-anoint title="清除项链涂油">×</button>`
                  : `${(nv.attr && isAlloc) || nv.kind === "jewel" || nv.kind === "keystone" ? `<button type="button" class="mini-icon-btn" data-inspect-node="${nv.id}" title="配置/详情">⚙</button>` : ""}
                     ${!nv.asc ? `<button type="button" class="mini-icon-btn ${starCls}" data-prefer-toggle="${nv.id}" title="切换偏爱">${prefStarButtonLabel(nv.id)}</button>` : ""}
                     ${isAlloc ? `<button type="button" class="mini-icon-btn" data-cut-node="${nv.id}" data-cut-ws="${wsOwner}" title="取消分配">×</button>` : ""}`
                }
              </div>
            </div>
          `;
        })
        .join("");
      sectionsHtml.push(`<div class="picked-group-hdr">${escapeHtml(bucketLabels[bk] || bk)} (${arr.length})</div>${itemsHtml}`);
    }
    pickEl.innerHTML = sectionsHtml.join("");
  }

  function getExtraStartNodes() {
    return getActiveExtraStartClasses().map((c) => c.startNode);
  }

  function getAllStartNodes() {
    return [currentStartNode(), ...getExtraStartNodes()].filter(Boolean);
  }

  function renderWeaponSetBar() {
    if (!window.Poe2WeaponSets || !state.currentPlan) return;
    const sum = window.Poe2WeaponSets.getSummary({
      ascId: state.currentPlan.ascId,
      ascAllocated: Array.from(state.currentPlan.ascAllocated),
      allocated: Array.from(state.currentPlan.allocated),
      preferred: state.currentPlan.preferred,
      weaponSets: state.currentPlan.weaponSets,
      weaponSetPreferred: state.currentPlan.weaponSetPreferred,
    });
    const btnMain = document.querySelector('#weaponSetBar [data-ws-mode=""]');
    const btn1 = document.querySelector('#weaponSetBar [data-ws-mode="1"]');
    const btn2 = document.querySelector('#weaponSetBar [data-ws-mode="2"]');
    const btn3 = document.getElementById("btnWs3");
    const bud = document.getElementById("lblWsBudget");

    if (btnMain) {
      btnMain.innerHTML = sum.pMain > 0 ? `主樹 <span class="ws-pref-star">★${sum.pMain}</span>` : "主樹";
    }
    if (btn1) {
      btn1.innerHTML = `組I <span class="ws-cnt" id="lblWsCnt1">${sum.s1}</span>${sum.p1 > 0 ? `<span class="ws-pref-star">★${sum.p1}</span>` : ""}`;
    }
    if (btn2) {
      btn2.innerHTML = `組II <span class="ws-cnt" id="lblWsCnt2">${sum.s2}</span>${sum.p2 > 0 ? `<span class="ws-pref-star">★${sum.p2}</span>` : ""}`;
    }
    if (bud) bud.textContent = `${sum.maxSetPts}/${sum.budget}`;
    if (btn3) {
      btn3.classList.toggle("locked", sum.maxSets < 3);
      const star3 = sum.p3 > 0 ? `<span class="ws-pref-star">★${sum.p3}</span>` : "";
      btn3.innerHTML = sum.maxSets >= 3
        ? `組III <span class="ws-cnt" id="lblWsCnt3">${sum.s3}</span>${star3}`
        : `組III🔒 <span class="ws-cnt" id="lblWsCnt3">${sum.s3}</span>${star3}`;
    }
    if (state.activeWeaponSet === "3" && sum.maxSets < 3) {
      state.activeWeaponSet = "";
    }
    document.querySelectorAll("#weaponSetBar [data-ws-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.wsMode === state.activeWeaponSet);
    });
    const hintEl = document.getElementById("lblGenHint");
    if (hintEl) {
      if (state.activeWeaponSet) {
        const meta = window.Poe2WeaponSets.SET_META[state.activeWeaponSet];
        hintEl.textContent = `当前编辑「${meta.fullLabel}」：左键分配本组节点，Ctrl + 左键设为「${meta.label} ★ 偏爱」；点击「自动生成」联合规划主干与各武器组路线。`;
      } else {
        hintEl.textContent = uiDict().genHint;
      }
    }
  }

  function toggleNearbyShowcase(forceVal) {
    const next = typeof forceVal === "boolean" ? forceVal : !state.flags.nearbyShowcase;
    state.flags.nearbyShowcase = next;
    const btn = document.getElementById("btnNearbyShowcase");
    if (btn) btn.classList.toggle("active", next);
    const dr = document.getElementById("nearbyDrawer");
    if (dr) dr.classList.toggle("hidden", !next);
    if (!next) {
      state.nearbyPreviewPath = null;
      requestDraw();
      return;
    }
    state.flags.nearbyMinimized = false;
    syncDrawerMinimizeDOM();
    renderNearbyDrawer();
    requestDraw();
  }

  function renderNearbyDrawer() {
    if (!state.flags.nearbyShowcase || !state.tree || !window.Poe2NearbyNotables) return;
    const listEl = document.getElementById("nearbyNotableList");
    if (!listEl) return;
    const rootSet = new Set(getAllStartNodes());
    const wsKey = state.activeWeaponSet || "";
    const wsRec = state.currentPlan.weaponSets || {};
    const baseAlloc = wsKey
      ? new Set([...state.currentPlan.allocated, ...(wsRec[wsKey] || [])])
      : state.currentPlan.allocated;
    const forbidOther = new Set();
    if (wsKey) {
      for (const k of ["1", "2", "3"]) {
        if (k !== wsKey) {
          for (const id of wsRec[k] || []) forbidOther.add(id);
        }
      }
    }
    const hits = window.Poe2NearbyNotables.computeNearbyNotables(
      {
        tree: state.tree,
        adj: state.adj,
        rootSet,
        allocatedSet: baseAlloc,
        forbidSet: wsKey ? forbidOther : null,
        excludeKeystones: !!wsKey,
        allowNode: isNodeAllocatable,
        isCondOk: (v) => isMainCondSatisfied(v, baseAlloc),
        resolveView: resolveNodeView,
      },
      state.nearbyMaxHops,
      state.nearbyFilter
    );
    const subEl = document.getElementById("lblNearbySub");
    const scopeTxt = wsKey ? `主树+組${window.Poe2WeaponSets?.SET_META[wsKey]?.short || wsKey}` : "当前主树";
    if (subEl) subEl.textContent = `${scopeTxt} ≤${state.nearbyMaxHops} 点内找到 ${hits.length} 个未点${wsKey ? "核心" : "核心/基石"}`;
    if (hits.length === 0) {
      listEl.innerHTML = `<div class="muted-small" style="padding:12px;text-align:center;">暂无符合条件的顺路大点，可调大点数上限或清空筛选词。</div>`;
      return;
    }
    const maxShow = 60;
    listEl.innerHTML = hits
      .slice(0, maxShow)
      .map((item) => {
        const pGrp = window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, item.id) : (state.currentPlan.preferred.has(item.id) ? "main" : "");
        const targetGrp = wsKey || "main";
        const isSameGrp = pGrp === targetGrp;
        const prefTxt = isSameGrp
          ? `★ 已偏爱${pGrp !== "main" ? `(${window.Poe2WeaponSets?.SET_META[pGrp]?.short})` : ""}`
          : wsKey
          ? `☆ 标組${window.Poe2WeaponSets?.SET_META[wsKey]?.short}偏爱`
          : "☆ 标偏爱";
        const statPreview = (item.stats || []).slice(0, 2).join(" · ");
        return `
          <div class="nearby-item" data-nearby-id="${item.id}" data-nearby-path="${item.path.join(",")}">
            <div class="nearby-item-top">
              <span class="nearby-item-name ${item.kind}">${escapeHtml(item.name)}</span>
              <span class="nearby-hop-pill">+${item.hops} 点</span>
            </div>
            <div class="nearby-item-stats">${escapeHtml(statPreview)}</div>
            <div class="nearby-item-actions">
              <button type="button" class="ctrl-btn small primary-gold" data-nearby-alloc="${item.id}">一键点亮${wsKey ? `(組${window.Poe2WeaponSets?.SET_META[wsKey]?.short})` : ""} (+${item.hops})</button>
              <button type="button" class="ctrl-btn small" data-nearby-pref="${item.id}">${escapeHtml(prefTxt)}</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function convertPoBResultToPlan(pob) {
    // Map PoB2 classId / className to tree_1_0 class
    let cls = state.classById.get(pob.classId);
    if (!cls && pob.className) {
      const target = pob.className.toLowerCase();
      cls = state.tree.classes.find((c) => (c.name.en || "").toLowerCase() === target);
    }
    if (!cls) cls = state.classById.get(2) || state.tree.classes[0];

    let ascId = "";
    if (cls && Array.isArray(cls.ascendancies) && cls.ascendancies.length > 0) {
      if (pob.ascendName && pob.ascendName !== "None") {
        const an = pob.ascendName.toLowerCase();
        const found = cls.ascendancies.find((a) => (a.en || "").toLowerCase() === an);
        if (found) ascId = found.id;
      }
      if (!ascId && pob.ascendClassId > 0 && pob.ascendClassId <= cls.ascendancies.length) {
        ascId = cls.ascendancies[pob.ascendClassId - 1].id;
      }
    }

    const ws = { "1": [], "2": [], "3": [] };
    const wsClaimed = new Set();
    const promotedGlobals = new Set();
    if (pob.weaponSets) {
      for (const k of ["1", "2", "3"]) {
        if (Array.isArray(pob.weaponSets[k])) {
          for (const rawS of pob.weaponSets[k]) {
            const s = String(rawS);
            const nd = state.tree.nodes[s];
            if (!nd || s === cls.startNode || nd.refOnly) continue;
            if (nd.kind === "keystone" || nd.kind === "jewel") {
              promotedGlobals.add(s);
              continue;
            }
            if (!wsClaimed.has(s)) {
              wsClaimed.add(s);
              ws[k].push(s);
            }
          }
        }
      }
    }
    const allocSet = new Set();
    const ascAllocated = [];
    for (const nid of pob.nodes || []) {
      const s = String(nid);
      if (state.tree.nodes[s] && s !== cls.startNode && !wsClaimed.has(s)) allocSet.add(s);
      else if (state.tree.ascNodes && state.tree.ascNodes[s]) ascAllocated.push(s);
    }
    for (const g of promotedGlobals) allocSet.add(g);
    const allocated = Array.from(allocSet);
    const defAttr = defaultAttrForClass(cls.id);
    const choices = {...pob.choices};
    for (const id of [...allocated, ...ws["1"], ...ws["2"], ...ws["3"]]) {
      if (state.tree.nodes[id]?.attr && !choices[id]) choices[id] = defAttr;
    }
    return {
      id: "",
      name: pob.buildName || "PoB2 导入方案",
      version: "1.0",
      classId: cls.id,
      ascId,
      allowOracle: ascId === "Druid1" && ascAllocated.includes("5571"),
      baryanic: false,
      allocated,
      remoteOrigins: [],
      ascAllocated,
      preferred: [],
      choices,
      activeJewels: [],
      anointedNodeId: "",
      weaponSets: ws,
      weaponSetPreferred: { "1": [], "2": [], "3": [] },
    };
  }

  function refreshAllUI() {
    window.squirePanels?.change(state.currentPlan);
    renderStaticLabels();
    renderClassAndAscBar();
    renderOwnedSocketsBar();
    renderPlanSidebar();
    renderCategoriesPopover();
    renderPreferredPopover();
    updateSearchControlsUI();
    renderInspector();
    if (state.flags.legionShowcase) { renderLegionDrawer(); if (!rankActive) timelessPanel?.refresh(); }
    if (state.flags.atdShowcase) renderAtdDrawer();
    if (state.flags.timelostShowcase) renderTimelostDrawer();
    if (state.flags.cmShowcase) renderCmDrawer();
    if (state.flags.anointShowcase) renderAnointDrawer();
    if (state.flags.hiddenShowcase) renderHiddenDrawer();
    if (state.flags.nearbyShowcase) renderNearbyDrawer();
    renderWeaponSetBar();
    if (state.jewelPopoverNodeId) renderJewelPopover();
    updateHistoryButtons();
    requestDraw();
  }

  // ==================== Modals & Popovers ====================
  function closeAllPopovers() {
    document.querySelectorAll(".popover-menu").forEach((el) => el.classList.add("hidden"));
  }

  function togglePopover(id) {
    const el = document.getElementById(id);
    const wasHidden = el.classList.contains("hidden");
    closeAllPopovers();
    if (wasHidden) el.classList.remove("hidden");
  }

  function openModal(modalId) {
    closeAllPopovers();
    closeJewelPopover();
    document.getElementById("modalBackdrop").classList.remove("hidden");
    document.querySelectorAll("#modalBackdrop .modal-card").forEach((m) => {
      m.classList.toggle("hidden", m.id !== modalId);
    });
  }

  function closeModal() {
    document.getElementById("modalBackdrop").classList.add("hidden");
    document.querySelectorAll("#modalBackdrop .modal-card").forEach((m) => m.classList.add("hidden"));
    state.modalNodeId = null;
    state.confirmCallback = null;
  }

  function openNodeDetailsModal(nid) {
    const nv = resolveNodeView(nid);
    if (!nv || nv.kind === "start" || nv.kind === "asc_start") return;
    state.modalNodeId = nid;
    const d = uiDict();
    const dl = dataLangKey();

    document.getElementById("nodeModalKind").textContent = kindLabel(nv.kind);
    document.getElementById("nodeModalTitle").textContent = nv.name || "#" + nid;
    document.getElementById("nodeModalSub").textContent = `Node ID: ${nid}${nv.code ? ` · Socket ${nv.code}` : ""}`;

    const statsEl = document.getElementById("nodeModalStats");
    statsEl.innerHTML = (nv.stats || []).length
      ? nv.stats.map((s) => `<div>${highlightStatHtml(s)}</div>`).join("")
      : `<div class="muted-small">${escapeHtml(kindLabel(nv.kind))}</div>`;

    const attrSec = document.getElementById("nodeModalAttrSection");
    if (nv.attr) {
      attrSec.classList.remove("hidden");
      const curChoice = state.currentPlan.choices[nid] || defaultAttrForClass(state.currentPlan.classId);
      document.getElementById("nodeAttrButtons").innerHTML = state.tree.attributeOptions
        .map((opt) => {
          const sel = opt.id === curChoice ? "selected" : "";
          return `<button type="button" class="attr-opt-btn ${sel}" style="color:${opt.color}" data-pick-attr="${opt.id}">${escapeHtml(opt.name[dl] || opt.name.tw)}</button>`;
        })
        .join("");
    } else {
      attrSec.classList.add("hidden");
    }

    // Ascendancy Multi-Variant Effect Picker (e.g. Duelist1 #635 戰爭教訓 Redblade / Mutewind / Brinerot & all 15 variantEffects nodes!)
    const varSec = document.getElementById("nodeModalVariantSection");
    if (varSec) {
      if (nv.variants && nv.variants.length > 0) {
        varSec.classList.remove("hidden");
        const curV = String(state.currentPlan.choices[nid] || "");
        document.getElementById("lblChooseVariant").textContent =
          state.prefs.language === "en"
            ? `Choose Ascendancy Variant (${nv.variants.length} options)`
            : `选择升华分支效果（共 ${nv.variants.length} 项 · 点击立即切换）`;
        document.getElementById("nodeVariantButtons").innerHTML = nv.variants
          .map((effId) => {
            const ov = state.tree.overrides[String(effId)];
            if (!ov) return "";
            const sel = String(effId) === curV ? "selected" : "";
            const optTitle = formatBiName(ov.name);
            const optStats = formatBiStats(ov.stats);
            return `
              <button type="button" class="variant-opt-card ${sel}" data-pick-variant="${effId}">
                <div class="variant-opt-title">${sel ? "✓ " : ""}${escapeHtml(optTitle)}</div>
                <div class="variant-opt-stats">${optStats.map((s) => highlightStatHtml(s)).join("<br>")}</div>
              </button>
            `;
          })
          .join("");
      } else {
        varSec.classList.add("hidden");
      }
    }

    // Conditional Hidden Passive Prerequisite Checklist & 1-Click Unlock Section in Modal
    const unlockSec = document.getElementById("nodeModalUnlockSection");
    if (unlockSec) {
      if (nv.condHidden && nv.unlock && nv.unlock.nodes && nv.unlock.nodes.length > 0) {
        unlockSec.classList.remove("hidden");
        const isEn = state.prefs.language === "en";
        const condMet = nv.asc ? isAscCondSatisfied(nid) : isMainCondSatisfied(nid);
        const uPlan = !condMet ? computeConditionalUnlockPlan(nid) : null;
        const gatePills = nv.unlock.nodes
          .map((rawG) => {
            const g = String(rawG);
            if (nv.asc && !state.tree.ascNodes[g]) {
              const ov = state.tree.overrides[g];
              const pId = findVariantParentNodeId(nv.asc, g);
              const met = pId && state.currentPlan.ascAllocated.has(pId) && String(state.currentPlan.choices[pId] || "") === g;
              return `<span class="hidden-gate-pill ${met ? "met" : ""}">${met ? "✓" : "✗"} ${escapeHtml(ov ? formatBiName(ov.name) : g)}</span>`;
            }
            const gnv = resolveNodeView(g);
            const met = nv.asc ? state.currentPlan.ascAllocated.has(g) : state.currentPlan.allocated.has(g);
            return `<span class="hidden-gate-pill ${met ? "met" : ""}" data-modal-locate-gate="${g}">${met ? "✓" : "✗"} ${escapeHtml(gnv?.shortName || g)}</span>`;
          })
          .join("");
        unlockSec.innerHTML = `
          <div class="attr-picker-label">${isEn ? "👁 Hidden Passive Unlock Condition" : "👁 隐藏天赋出现与解锁条件"}</div>
          <div class="hidden-gates-row" style="margin-bottom:8px;">${gatePills}</div>
          ${
            !condMet && uPlan && uPlan.addedNodes.length > 0
              ? `<button type="button" class="ctrl-btn primary-gold" data-modal-unlock-cond>🔓 ${
                  isEn
                    ? `1-Click Allocate Gates & Unlock (+${uPlan.addedNodes.length} pts)`
                    : `一键连同前置条件全部点亮（共需 +${uPlan.addedNodes.length} 点）`
                }</button>`
              : ""
          }
        `;
      } else {
        unlockSec.classList.add("hidden");
      }
    }

    const jwlSec = document.getElementById("nodeModalJewelSection");
    if (!nv.asc && (nv.kind === "keystone" || nv.kind === "jewel")) {
      jwlSec.classList.remove("hidden");
      if (nv.kind === "keystone") {
        const fnOn = state.currentPlan.activeJewels.get(nid)?.mode === "from_nothing";
        jwlSec.innerHTML = `
          <div class="attr-picker-label">從無到有 (From Nothing · 半径 700 · 圈内可直接隔空加点)</div>
          <button type="button" class="ctrl-btn ${fnOn ? "danger-btn" : "primary-gold"}" data-modal-toggle-fn>
            ${fnOn ? "关闭「從無到有」隔空加点范围" : "开启「從無到有」隔空加点范围"}
          </button>
        `;
      } else {
        jwlSec.innerHTML = `
          <div class="attr-picker-label">珠宝范围模拟（军团珠宝 / 力抗黑暗 / 失落时间 / 受控蜕变）</div>
          <button type="button" class="ctrl-btn primary-gold" data-modal-open-jpop>打开此插槽珠宝配置面板</button>
        `;
      }
    } else if (!nv.asc && nv.recipe && nv.recipe.length > 0) {
      jwlSec.classList.remove("hidden");
      const isAn = state.currentPlan.anointedNodeId === nid;
      const isTreeAlloc = state.currentPlan.allocated.has(nid);
      const refCnt = isTreeAlloc ? computeAnointRefundNodes(nid).size : 0;
      jwlSec.innerHTML = `
        <div class="attr-picker-label">💧 項鏈塗油配方（液態情感 · 0 天赋点生效）</div>
        <div class="emotion-pills-row" style="margin-bottom:8px;">${formatAnointRecipePillsHtml(nv.recipe, false)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="ctrl-btn ${isAn ? "danger-btn" : "primary-gold"}" data-modal-toggle-anoint>
            ${isAn ? "清除此项链涂油" : "💧 设为项链涂油（免连线 0 点生效）"}
          </button>
          ${isTreeAlloc && refCnt > 0 ? `<button type="button" class="ctrl-btn primary-gold" data-modal-refund-anoint>改为项链涂油并退回 ${refCnt} 点</button>` : ""}
        </div>
      `;
    } else {
      jwlSec.classList.add("hidden");
    }

    const flavEl = document.getElementById("nodeModalFlavour");
    if (nv.flavour && nv.flavour.length > 0) {
      flavEl.classList.remove("hidden");
      flavEl.innerHTML = nv.flavour.map(escapeHtml).join("<br>");
    } else {
      flavEl.classList.add("hidden");
    }

    const btnPref = document.getElementById("btnModalPrefer");
    btnPref.style.display = nv.refOnly || nv.asc ? "none" : "";
    const modalPrefGrp = window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodePreferredGroup(state.currentPlan, nid) : (state.currentPlan.preferred.has(nid) ? "main" : "");
    const modalActGrp = state.activeWeaponSet || "main";
    if (modalPrefGrp === modalActGrp) {
      btnPref.textContent = modalPrefGrp === "main" ? d.unmarkPref : `★ 取消組${window.Poe2WeaponSets?.SET_META[modalPrefGrp]?.short}偏爱`;
    } else if (modalActGrp !== "main" && !(window.Poe2WeaponSets && window.Poe2WeaponSets.isGlobalOnlyKind(nv.kind))) {
      btnPref.textContent = `★ 设为組${window.Poe2WeaponSets?.SET_META[modalActGrp]?.short}偏爱`;
    } else {
      btnPref.textContent = modalPrefGrp ? `★ 改为主树偏爱` : d.markPref;
    }

    const btnAlloc = document.getElementById("btnModalAlloc");
    const modalWsOwner = !nv.asc && window.Poe2WeaponSets ? window.Poe2WeaponSets.getNodeWeaponSet(state.currentPlan, nid) : "";
    const canUnlockCond = nv.condHidden && !(nv.asc ? isAscCondSatisfied(nid) : isMainCondSatisfiedAny(nid)) && !!computeConditionalUnlockPlan(nid);
    if (nv.refOnly || nv.placeholder || (!nv.asc && !modalWsOwner && !isNodeStaticAllowed(nid) && !canUnlockCond)) {
      btnAlloc.style.display = "none";
    } else {
      btnAlloc.style.display = "";
      const isAlloc = nv.asc ? state.currentPlan.ascAllocated.has(nid) : state.currentPlan.allocated.has(nid);
      const isAnyAlloc = isAlloc || !!modalWsOwner;
      if (canUnlockCond && !isAnyAlloc) {
        const uPlan = computeConditionalUnlockPlan(nid);
        btnAlloc.textContent =
          state.prefs.language === "en"
            ? `Unlock (+${uPlan.addedNodes.length} pts)`
            : `一键达成并点亮 (+${uPlan.addedNodes.length}点)`;
      } else if (modalWsOwner && !isAlloc && window.Poe2WeaponSets) {
        btnAlloc.textContent = `取消分配 (${window.Poe2WeaponSets.SET_META[modalWsOwner]?.label || modalWsOwner})`;
      } else {
        btnAlloc.textContent = isAlloc ? d.unallocBtn : d.allocBtn;
      }
      btnAlloc.classList.toggle("danger-btn", isAnyAlloc);
      btnAlloc.classList.toggle("primary-gold", !isAnyAlloc);
    }

    openModal("modalNode");
  }

  function openConfirmModal(title, desc, okText, isDanger, onConfirm) {
    document.getElementById("confirmModalTitle").textContent = title;
    document.getElementById("confirmModalDesc").textContent = desc;
    const btnOk = document.getElementById("btnConfirmOk");
    btnOk.textContent = okText;
    btnOk.classList.toggle("danger-btn", !!isDanger);
    btnOk.classList.toggle("primary-gold", !isDanger);
    state.confirmCallback = onConfirm;
    openModal("modalConfirm");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("lblStatusToast");
    el.textContent = msg || "";
    clearTimeout(toastTimer);
    if (msg) {
      toastTimer = setTimeout(() => {
        el.textContent = "";
      }, 6500);
    }
  }

  function showError(msg) {
    document.getElementById("errorBannerText").textContent = msg;
    document.getElementById("errorBanner").classList.remove("hidden");
  }

  function hideError() {
    document.getElementById("errorBanner").classList.add("hidden");
  }

  // ==================== Plan CRUD Operations ====================
  function serializeCurrentPlan() {
    return {
      id: state.currentPlan.id,
      name: state.currentPlan.name,
      version: "1.0",
      classId: state.currentPlan.classId,
      ascId: state.currentPlan.ascId || "",
      allowOracle: !!state.currentPlan.allowOracle,
      baryanic: !!state.currentPlan.baryanic,
      allocated: Array.from(state.currentPlan.allocated),
      remoteOrigins: Array.from(state.currentPlan.remoteOrigins),
      solverContext: state.currentPlan.solverContext,
      ascAllocated: Array.from(state.currentPlan.ascAllocated),
      preferred: Array.from(state.currentPlan.preferred),
      choices: Object.assign({}, state.currentPlan.choices),
      activeJewels: serializeJewelsArray(),
      anointedNodeId: state.currentPlan.anointedNodeId || "",
      extraStartNodes: getExtraStartNodes(),
      requiredSockets: Array.from(state.currentPlan.requiredSockets || []),
      weaponSets: cloneWeaponSetRecord(state.currentPlan.weaponSets),
      weaponSetPreferred: cloneWeaponSetRecord(state.currentPlan.weaponSetPreferred),
    };
  }

  let importedCharacter = "";
  window.squireImportedBuild = () => importedCharacter;
  let importedTree = null;
  function bindCharacter(raw) {
    importedCharacter=raw;
    rankBuild=raw;
    rankPanel?.setBuild(raw);
    importedTree=SquireTree.capture(state.currentPlan);
    window.squirePanels.attach(raw,state.currentPlan);
  }
  window.squireCanvas = {
    plan:()=>state.currentPlan,
    initial:()=>importedTree,
    load(pob,source){
      if(state.dirty)throw Error("请保存当前方案，再载入新角色。");
      const plan=convertPoBResultToPlan(pob);
      if(window.Poe2WeaponSets.getCapabilities(plan).maxSets<3 && plan.weaponSets["3"].length)
        throw Error("当前角色未解锁武器组 III。");
      loadPlanIntoWorkspace(plan,true,true);
      bindCharacter(source);
    }
  };
  function loadPlanIntoWorkspace(pl, markDirty = false, keepInputs = false) {
    if(!keepInputs)window.squirePanels?.unbind();
    importedCharacter = "";
    rankBuild="";
    rankPanel?.setBuild("");
    importedTree = null;
    const jMap = new Map();
    for (const j of pl.activeJewels || []) {
      const mode = j ? normalizeJewelMode(j.mode) : "";
      if (j && j.nodeId && JEWEL_MODES[mode]) {
        jMap.set(j.nodeId, {
          nodeId: j.nodeId,
          mode,
          color: j.color || PALETTE[0],
          visible: j.visible !== false,
        });
      }
    }
    const mainPrefSet = new Set((pl.preferred || []).map(String));
    const wspLoaded = { "1": [], "2": [], "3": [] };
    const wspSeen = new Set(mainPrefSet);
    for (const k of ["1", "2", "3"]) {
      for (const rawId of (pl.weaponSetPreferred && pl.weaponSetPreferred[k]) || []) {
        const s = String(rawId || "");
        const nd = state.tree.nodes[s];
        if (!nd || nd.refOnly || nd.kind === "start") continue;
        if (nd.kind === "keystone" || nd.kind === "jewel") {
          mainPrefSet.add(s);
          wspSeen.add(s);
          continue;
        }
        if (!wspSeen.has(s)) {
          wspSeen.add(s);
          wspLoaded[k].push(s);
        }
      }
    }
    state.currentPlan = {
      id: pl.id || "",
      name: pl.name || uiDict().newPlanDefault,
      version: "1.0",
      classId: typeof pl.classId === "number" ? pl.classId : 7,
      ascId: pl.ascId || "",
      allowOracle: !!pl.allowOracle,
      baryanic: !!pl.baryanic,
      allocated: new Set(pl.allocated || []),
      remoteOrigins: new Set(pl.remoteOrigins || []),
      solverContext: pl.solverContext,
      ascAllocated: new Set(pl.ascAllocated || []),
      preferred: mainPrefSet,
      choices: Object.assign({}, pl.choices || {}),
      activeJewels: jMap,
      anointedNodeId: pl.anointedNodeId && state.tree.nodes[pl.anointedNodeId] ? String(pl.anointedNodeId) : "",
      extraStartNodes: Array.isArray(pl.extraStartNodes) ? pl.extraStartNodes.slice() : [],
      requiredSockets: new Set(pl.requiredSockets || []),
      weaponSets: cloneWeaponSetRecord(pl.weaponSets),
      weaponSetPreferred: wspLoaded,
    };
    state.activeWeaponSet = "";
    state.dirty = markDirty;
    state.undoStack.length = 0;
    state.redoStack.length = 0;
    closeJewelPopover();
    reconcileAllocations();
    state.prefs.lastPlanId = state.currentPlan.id;
    Backend.savePreferences(state.prefs);
    recomputeSearch();
    refreshAllUI();
  }

  async function saveCurrentPlan() {
    try {
      const saved = await Backend.savePlan(serializeCurrentPlan());
      state.currentPlan.id = saved.id;
      state.currentPlan.name = saved.name;
      state.dirty = false;
      const idx = state.plans.findIndex((p) => p.id === saved.id);
      if (idx >= 0) state.plans[idx] = saved;
      else state.plans.unshift(saved);
      state.plans.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      state.prefs.lastPlanId = saved.id;
      await Backend.savePreferences(state.prefs);
      refreshAllUI();
      showToast(uiDict().savedToast);
    } catch (err) {
      showError(String(err.message || err));
    }
  }

  // ==================== Event Wiring ====================
  function bindEvents() {
    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".dropdown-wrap")) closeAllPopovers();
      if (
        state.jewelPopoverNodeId &&
        !e.target.closest("#jewelPopover") &&
        e.target !== canvas
      ) {
        closeJewelPopover();
      }
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", closeModal);
    });
    document.getElementById("modalBackdrop").addEventListener("pointerdown", (e) => {
      if (e.target.id === "modalBackdrop") closeModal();
    });
    document.getElementById("btnDismissError").addEventListener("click", hideError);

    // Top Header Dropdowns & Toggles
    document.getElementById("btnSnapshotMenu").addEventListener("click", () => togglePopover("popSnapshot"));
    document.getElementById("btnAboutSnapshot").addEventListener("click", () => openModal("modalSettings"));
    document.getElementById("btnClassSelect").addEventListener("click", () => togglePopover("popClasses"));
    document.getElementById("btnAscSelect").addEventListener("click", () => togglePopover("popAscendancies"));

    document.getElementById("popClasses").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-class]");
      if (!btn) return;
      const nextClassId = parseInt(btn.dataset.selectClass, 10);
      closeAllPopovers();
      if (nextClassId === state.currentPlan.classId) return;

      pushUndo();
      state.currentPlan.classId = nextClassId;
      state.currentPlan.solverContext = undefined;
      state.currentPlan.ascId = "";
      state.currentPlan.ascAllocated.clear();
      state.viewingAsc = false;
      if (nextClassId !== 11) state.currentPlan.allowOracle = false;

      reconcileAllocations();
      state.dirty = true;
      recomputeSearch();
      refreshAllUI();
      const cls = getActiveClass();
      if (cls) animateCameraTo(cls.startX * 0.55, cls.startY * 0.55, state.camera.zoom, 280);
    });

    document.getElementById("popAscendancies").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-asc]");
      if (!btn) return;
      const nextAsc = btn.dataset.selectAsc || "";
      closeAllPopovers();
      if (nextAsc === state.currentPlan.ascId) return;

      pushUndo();
      const prevBase = getActiveAsc()?.baseAscId || "";
      state.currentPlan.ascId = nextAsc;
      const nextBase = getActiveAsc()?.baseAscId || "";
      if (prevBase !== nextBase) state.currentPlan.ascAllocated.clear();
      reconcileAllocations();
      state.dirty = true;
      refreshAllUI();
      if (nextAsc && state.viewingAsc) focusAscendancyIsland();
      else if (!nextAsc && state.viewingAsc) fitTreeToViewport(true, false);
    });

    document.getElementById("btnJumpAsc").addEventListener("click", () => {
      if (state.viewingAsc) fitTreeToViewport(true, false);
      else focusAscendancyIsland();
    });

    document.getElementById("btnOracleToggle").addEventListener("click", () => {
      pushUndo();
      state.currentPlan.allowOracle = !state.currentPlan.allowOracle;
      reconcileAllocations();
      state.dirty = true;
      recomputeSearch();
      refreshAllUI();
    });

    // Dedicated Top Buttons: Legion-Keystone, Against the Darkness Showcase & From Nothing All-Keystones Switch!
    document.getElementById("btnLegionKeystones").addEventListener("click", () => {
      toggleLegionShowcase();
    });
    document.getElementById("btnAtdShowcase").addEventListener("click", () => {
      toggleAtdShowcase();
    });
    document.getElementById("btnTimelostShowcase").addEventListener("click", () => {
      toggleTimelostShowcase();
    });
    document.getElementById("btnCmShowcase").addEventListener("click", () => {
      toggleCmShowcase();
    });
    document.getElementById("btnFromNothingAll").addEventListener("click", () => {
      toggleAllFromNothing();
    });
    document.getElementById("btnAnointShowcase").addEventListener("click", () => {
      toggleAnointShowcase();
    });
    document.getElementById("btnHiddenShowcase").addEventListener("click", () => {
      toggleHiddenShowcase();
    });
    document.getElementById("btnNearbyShowcase").addEventListener("click", () => {
      toggleNearbyShowcase();
    });
    document.getElementById("btnMinNearbyDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("nearby");
    });
    document.getElementById("btnCloseNearbyDrawer").addEventListener("click", () => {
      toggleNearbyShowcase(false);
    });
    document.getElementById("nearbyHopTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-nearby-hops]");
      if (!btn) return;
      state.nearbyMaxHops = parseInt(btn.dataset.nearbyHops, 10) || 3;
      document.querySelectorAll("#nearbyHopTabs [data-nearby-hops]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderNearbyDrawer();
    });
    document.getElementById("inputNearbyFilter").addEventListener("input", (e) => {
      state.nearbyFilter = e.target.value || "";
      renderNearbyDrawer();
    });
    const nbListEl = document.getElementById("nearbyNotableList");
    nbListEl.addEventListener("mouseover", (e) => {
      const item = e.target.closest("[data-nearby-path]");
      if (!item) return;
      const p = (item.dataset.nearbyPath || "").split(",").filter(Boolean);
      state.nearbyPreviewPath = p.length > 0 ? p : null;
      requestDraw();
    });
    nbListEl.addEventListener("mouseleave", () => {
      if (state.nearbyPreviewPath) {
        state.nearbyPreviewPath = null;
        requestDraw();
      }
    });
    nbListEl.addEventListener("click", (e) => {
      const allocBtn = e.target.closest("[data-nearby-alloc]");
      if (allocBtn) {
        e.stopPropagation();
        allocateOrUnallocateNode(allocBtn.dataset.nearbyAlloc);
        state.nearbyPreviewPath = null;
        return;
      }
      const prefBtn = e.target.closest("[data-nearby-pref]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.nearbyPref);
        return;
      }
      const item = e.target.closest("[data-nearby-id]");
      if (item) locateNode(item.dataset.nearbyId, true);
    });
    document.getElementById("weaponSetBar").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ws-mode]");
      if (!btn) return;
      const mode = btn.dataset.wsMode;
      if (mode === "3" && window.Poe2WeaponSets) {
        const caps = window.Poe2WeaponSets.getCapabilities(state.currentPlan);
        if (caps.maxSets < 3) {
          showToast("武器組 III 為決鬥者 · 萬兵之主限定（選擇「萬兵之主」升華即默認擁有第 3 組武器套裝 + 30 點上限；女巫獵人默認 124 點上限）。");
          return;
        }
      }
      state.activeWeaponSet = mode;
      refreshAllUI();
      showToast(mode ? `已切換至「武器套裝組 ${mode === "1" ? "I" : mode === "2" ? "II" : "III"}」模式（左鍵配點 · Ctrl+左鍵設本組 ★ 偏愛）` : "已切回共享主天賦樹模式（左鍵配點 · Ctrl+左鍵設主樹共享 ★ 偏愛）");
    });
    document.getElementById("btnLangF2").addEventListener("click", () => {
      toggleLanguageF2();
    });

    // Top Owned Sockets & Active Anoint Strip Click Events
    document.getElementById("ownedSocketsBar").addEventListener("click", (e) => {
      const sockBtn = e.target.closest("[data-owned-socket]");
      if (sockBtn) {
        const sid = sockBtn.dataset.ownedSocket;
        locateNode(sid, true);
        setTimeout(() => openJewelPopover(sid), 80);
        return;
      }
      const anBtn = e.target.closest("[data-owned-anoint]");
      if (anBtn) {
        locateNode(anBtn.dataset.ownedAnoint, true);
        if (!state.flags.anointShowcase) toggleAnointShowcase(true);
      }
    });

    // Left Showcase Drawers: Minimize / Expand, Sort, Fit-All & Close
    document.getElementById("btnMinLegionDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("legion");
    });
    document.getElementById("btnMinAtdDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("atd");
    });
    document.getElementById("btnMinTimelostDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("timelost");
    });
    document.getElementById("btnMinCmDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("cm");
    });
    document.getElementById("btnMinAnointDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("anoint");
    });
    document.getElementById("btnMinHiddenDrawer").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDrawerMinimize("hidden");
    });
    document.getElementById("leftShowcaseStack").addEventListener("click", (e) => {
      const titleToggle = e.target.closest("[data-toggle-min]");
      if (titleToggle) {
        const which = titleToggle.dataset.toggleMin;
        if (
          (which === "legion" && state.flags.legionMinimized) ||
          (which === "atd" && state.flags.atdMinimized) ||
          (which === "timelost" && state.flags.timelostMinimized) ||
          (which === "cm" && state.flags.cmMinimized) ||
          (which === "anoint" && state.flags.anointMinimized) ||
          (which === "hidden" && state.flags.hiddenMinimized) ||
          (which === "nearby" && state.flags.nearbyMinimized)
        ) {
          toggleDrawerMinimize(which, false);
        }
      }
    });

    document.getElementById("btnCloseLegionDrawer").addEventListener("click", () => {
      toggleLegionShowcase(false);
    });
    document.getElementById("btnLegionFitAll").addEventListener("click", () => {
      fitTreeToViewport(true, true);
    });

    document.getElementById("btnCloseAtdDrawer").addEventListener("click", () => {
      toggleAtdShowcase(false);
    });
    document.getElementById("btnAtdFitAll").addEventListener("click", () => {
      fitTreeToViewport(true, true);
    });
    document.getElementById("btnAtdSortMode").addEventListener("click", () => {
      const modes = ["alloc", "max", "notable"];
      state.atdSortMode = modes[(modes.indexOf(state.atdSortMode) + 1) % modes.length];
      renderAtdDrawer();
    });
    document.getElementById("atdSocketList").addEventListener("click", (e) => {
      const ringBtn = e.target.closest("[data-atd-ring]");
      if (ringBtn) {
        e.stopPropagation();
        const sid = ringBtn.dataset.atdRing;
        const cur = state.currentPlan.activeJewels.get(sid);
        if (cur && cur.mode === "against_darkness") removeJewelConfig(sid);
        else setJewelConfig(sid, "against_darkness");
        return;
      }
      const prefBtn = e.target.closest("[data-atd-pref]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.atdPref);
        return;
      }
      const row = e.target.closest("[data-atd-locate]");
      if (row) {
        const sid = row.dataset.atdLocate;
        state.focusedAtdSocketId = sid;
        renderAtdDrawer();
        const sn = state.tree.nodes[sid];
        if (sn) {
          state.pulse = { nodeId: sid, startMs: performance.now() };
          const xOffset = state.flags.atdMinimized ? 0 : 160 / 0.085;
          animateCameraTo(sn.x - xOffset, sn.y, Math.max(state.camera.zoom, 0.085), 320);
        }
      }
    });

    // Time-Lost (時迭珠寶) Drawer Events: Size Picker, Baryanic +40%, Sort, Fit, Ring & Prefer
    document.getElementById("btnCloseTimelostDrawer").addEventListener("click", () => {
      toggleTimelostShowcase(false);
    });
    document.getElementById("btnTlFitAll").addEventListener("click", () => {
      fitTreeToViewport(true, true);
    });
    document.getElementById("btnTlSortMode").addEventListener("click", () => {
      state.timelostSortMode = state.timelostSortMode === "total" ? "alloc" : "total";
      renderTimelostDrawer();
    });
    document.getElementById("tlSizePills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tl-size]");
      if (!btn) return;
      state.timelostSize = btn.dataset.tlSize;
      renderTimelostDrawer();
      requestDraw();
    });
    document.getElementById("btnTlBaryanic").addEventListener("click", () => {
      pushUndo();
      state.currentPlan.baryanic = !state.currentPlan.baryanic;
      state.dirty = true;
      reconcileAllocations();
      refreshAllUI();
    });
    document.getElementById("timelostSocketList").addEventListener("click", (e) => {
      const ringBtn = e.target.closest("[data-tl-ring]");
      if (ringBtn) {
        e.stopPropagation();
        const sid = ringBtn.dataset.tlRing;
        const cur = state.currentPlan.activeJewels.get(sid);
        if (cur && cur.mode === state.timelostSize) removeJewelConfig(sid);
        else setJewelConfig(sid, state.timelostSize);
        return;
      }
      const prefBtn = e.target.closest("[data-tl-pref]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.tlPref);
        return;
      }
      const row = e.target.closest("[data-tl-locate]");
      if (row) {
        const sid = row.dataset.tlLocate;
        state.focusedTimelostSocketId = sid;
        renderTimelostDrawer();
        const sn = state.tree.nodes[sid];
        if (sn) {
          state.pulse = { nodeId: sid, startMs: performance.now() };
          const xOffset = state.flags.timelostMinimized ? 0 : 160 / 0.085;
          animateCameraTo(sn.x - xOffset, sn.y, Math.max(state.camera.zoom, 0.085), 320);
        }
      }
    });
    // Controlled Metamorphosis (受控的蛻變 8-Ring) Drawer Events
    document.getElementById("btnCloseCmDrawer").addEventListener("click", () => {
      toggleCmShowcase(false);
    });
    document.getElementById("btnCmFitAll").addEventListener("click", () => {
      fitTreeToViewport(true, true);
    });
    document.getElementById("btnCmSortMode").addEventListener("click", () => {
      state.cmSortMode = state.cmSortMode === "notables" ? "saved" : "notables";
      renderCmDrawer();
      requestDraw();
    });
    document.getElementById("cmRingPills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cm-ring]");
      if (!btn) return;
      state.cmRingFilter = btn.dataset.cmRing;
      renderCmDrawer();
      requestDraw();
    });
    document.getElementById("cmSocketList").addEventListener("click", (e) => {
      const applyBtn = e.target.closest("[data-cm-apply]");
      if (applyBtn) {
        e.stopPropagation();
        const sid = applyBtn.dataset.cmApply;
        const rk = applyBtn.dataset.cmMode;
        const cur = state.currentPlan.activeJewels.get(sid);
        if (cur && cur.mode === rk) removeJewelConfig(sid);
        else setJewelConfig(sid, rk);
        return;
      }
      const prefBtn = e.target.closest("[data-cm-pref]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.cmPref);
        return;
      }
      const row = e.target.closest("[data-cm-locate]");
      if (row) {
        const sid = row.dataset.cmLocate;
        state.focusedCmSocketId = sid;
        renderCmDrawer();
        const sn = state.tree.nodes[sid];
        if (sn) {
          state.pulse = { nodeId: sid, startMs: performance.now() };
          const xOffset = state.flags.cmMinimized ? 0 : 170 / 0.085;
          animateCameraTo(sn.x - xOffset, sn.y, Math.max(state.camera.zoom, 0.085), 320);
        }
      }
    });

    // Amulet Anoint (項鏈塗油收益) Drawer Events
    document.getElementById("btnCloseAnointDrawer").addEventListener("click", () => {
      toggleAnointShowcase(false);
    });
    document.getElementById("anointModeTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-anoint-tab]");
      if (!btn) return;
      state.anointTab = btn.dataset.anointTab;
      renderAnointDrawer();
    });
    document.getElementById("inputAnointFilter").addEventListener("input", (e) => {
      state.anointFilterQuery = e.target.value || "";
      renderAnointDrawer();
    });
    const handleAnointListClick = (e) => {
      const setBtn = e.target.closest("[data-anoint-set]");
      if (setBtn) {
        e.stopPropagation();
        const nid = setBtn.dataset.anointSet;
        if (state.currentPlan.anointedNodeId === nid) setAnointNode("");
        else setAnointNode(nid);
        return;
      }
      const refBtn = e.target.closest("[data-anoint-refund]");
      if (refBtn) {
        e.stopPropagation();
        switchAllocatedToAnointAndRefund(refBtn.dataset.anointRefund);
        return;
      }
      if (e.target.closest("[data-anoint-clear]")) {
        e.stopPropagation();
        setAnointNode("");
        return;
      }
      const row = e.target.closest("[data-anoint-locate]");
      if (row) {
        const nid = row.dataset.anointLocate;
        state.focusedAnointNodeId = nid;
        renderAnointDrawer();
        const nd = state.tree.nodes[nid];
        if (nd) {
          state.pulse = { nodeId: nid, startMs: performance.now() };
          const xOffset = state.flags.anointMinimized ? 0 : 180 / 0.11;
          animateCameraTo(nd.x - xOffset, nd.y, Math.max(state.camera.zoom, 0.11), 320);
        }
      }
    };
    document.getElementById("anointActiveBox").addEventListener("click", handleAnointListClick);
    document.getElementById("anointNotableList").addEventListener("click", handleAnointListClick);

    // Conditional & Hidden Passives (👁 隱藏天賦) Drawer Events
    document.getElementById("btnCloseHiddenDrawer").addEventListener("click", () => {
      toggleHiddenShowcase(false);
    });
    document.getElementById("btnHiddenFitAll").addEventListener("click", () => {
      fitTreeToViewport(true, true);
    });
    document.getElementById("btnHiddenPreviewSwitch").addEventListener("click", () => {
      state.flags.previewLockedHidden = !state.flags.previewLockedHidden;
      renderHiddenDrawer();
      requestDraw();
    });
    document.getElementById("hiddenModeTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-hidden-tab]");
      if (!btn) return;
      state.hiddenTab = btn.dataset.hiddenTab;
      renderHiddenDrawer();
      requestDraw();
    });
    document.getElementById("hiddenPassiveList").addEventListener("input", (e) => {
      if (e.target.id === "inputOracleHiddenFilter") {
        state.hiddenOracleFilter = e.target.value || "";
        const pos = e.target.selectionStart || state.hiddenOracleFilter.length;
        renderHiddenDrawer();
        const inp = document.getElementById("inputOracleHiddenFilter");
        if (inp) {
          inp.focus();
          try { inp.setSelectionRange(pos, pos); } catch (_) {}
        }
      }
    });
    document.getElementById("hiddenPassiveList").addEventListener("click", (e) => {
      const gatePill = e.target.closest("[data-hidden-locate-gate]");
      if (gatePill) {
        e.stopPropagation();
        const gid = gatePill.dataset.hiddenLocateGate;
        const gn = rawNodeById(gid);
        if (gn) {
          state.pulse = { nodeId: gid, startMs: performance.now() };
          const xOffset = state.flags.hiddenMinimized ? 0 : 185 / 0.105;
          animateCameraTo(gn.x - xOffset, gn.y, Math.max(state.camera.zoom, 0.105), 300);
        }
        return;
      }
      const unlockBtn = e.target.closest("[data-hidden-unlock]");
      if (unlockBtn) {
        e.stopPropagation();
        const nid = unlockBtn.dataset.hiddenUnlock;
        allocateOrUnallocateNode(nid);
        if (state.tree.nodes[nid]) {
          state.focusedHiddenNodeId = nid;
          const nd = state.tree.nodes[nid];
          state.pulse = { nodeId: nid, startMs: performance.now() };
          const xOffset = state.flags.hiddenMinimized ? 0 : 185 / 0.095;
          animateCameraTo(nd.x - xOffset, nd.y, Math.max(state.camera.zoom, 0.095), 300);
        }
        return;
      }
      const prefBtn = e.target.closest("[data-hidden-pref]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.hiddenPref);
        return;
      }
      const anointBtn = e.target.closest("[data-hidden-anoint]");
      if (anointBtn) {
        e.stopPropagation();
        const bid = anointBtn.dataset.hiddenAnoint;
        if (state.currentPlan.anointedNodeId === bid) setAnointNode("");
        else setAnointNode(bid);
        return;
      }
      if (e.target.closest("[data-hidden-oracle-preview]")) {
        e.stopPropagation();
        state.flags.previewOracleOverlay = !state.flags.previewOracleOverlay;
        recomputeSearch();
        renderHiddenDrawer();
        requestDraw();
        return;
      }
      const orActBtn = e.target.closest("[data-hidden-oracle-activate]");
      if (orActBtn) {
        e.stopPropagation();
        const orCls = parseInt(orActBtn.dataset.oracleClass, 10) || 11;
        pushUndo();
        if (state.currentPlan.classId !== orCls) {
          state.currentPlan.classId = orCls;
          state.currentPlan.ascAllocated.clear();
        }
        state.currentPlan.ascId = "Druid1";
        state.currentPlan.allowOracle = true;
        const p5571 = shortestPathTo("5571");
        if (p5571) {
          for (const x of p5571) state.currentPlan.ascAllocated.add(x);
        }
        reconcileAllocations();
        state.dirty = true;
        recomputeSearch();
        refreshAllUI();
        fitTreeToViewport(true, true);
        showToast(
          state.prefs.language === "en"
            ? 'Activated Druid · Oracle ("The Unseen Path") — 176 hidden passives unlocked!'
            : "已切换至德魯伊「天啟先知」并点亮「未見之道」，主树 176 点隐藏路线已开启！"
        );
        return;
      }
      const wbPill = e.target.closest("[data-hidden-warband]");
      if (wbPill) {
        e.stopPropagation();
        const effId = wbPill.dataset.hiddenWarband;
        const wbCls = parseInt(wbPill.dataset.wbClass, 10) || 3;
        selectAscVariantChoice("635", effId, { classId: wbCls, ascId: "Duelist1" });
        focusAscendancyIsland();
        return;
      }
      const wbAllocBtn = e.target.closest("[data-hidden-alloc-wb]");
      if (wbAllocBtn) {
        e.stopPropagation();
        const wnId = wbAllocBtn.dataset.hiddenAllocWb;
        const effId = wbAllocBtn.dataset.wbEff;
        const wbCls = parseInt(wbAllocBtn.dataset.wbClass, 10) || 3;
        if (
          state.currentPlan.classId !== wbCls ||
          state.currentPlan.ascId !== "Duelist1" ||
          String(state.currentPlan.choices["635"] || "") !== String(effId) ||
          !state.currentPlan.ascAllocated.has("635")
        ) {
          selectAscVariantChoice("635", effId, { classId: wbCls, ascId: "Duelist1" });
        }
        allocateOrUnallocateNode(wnId);
        focusAscendancyIsland();
        return;
      }
      const wbRow = e.target.closest("[data-hidden-asc-node]");
      if (wbRow) {
        const wnId = wbRow.dataset.hiddenAscNode;
        const effId = wbRow.dataset.wbEff;
        const wbCls = parseInt(wbRow.dataset.wbClass, 10) || 3;
        if (
          state.currentPlan.classId !== wbCls ||
          state.currentPlan.ascId !== "Duelist1" ||
          String(state.currentPlan.choices["635"] || "") !== String(effId)
        ) {
          selectAscVariantChoice("635", effId, { classId: wbCls, ascId: "Duelist1" });
        }
        focusAscendancyIsland();
        state.pulse = { nodeId: wnId, startMs: performance.now() };
        requestDraw();
        return;
      }
      const suBtn = e.target.closest("[data-hidden-sacred-unity]");
      if (suBtn) {
        e.stopPropagation();
        const huCls = parseInt(suBtn.dataset.huClass, 10) || 2;
        if (state.currentPlan.classId !== huCls || state.currentPlan.ascId !== "Huntress2") {
          pushUndo();
          state.currentPlan.classId = huCls;
          state.currentPlan.ascId = "Huntress2";
          state.currentPlan.ascAllocated.clear();
          if (huCls !== 11) state.currentPlan.allowOracle = false;
          reconcileAllocations();
          state.dirty = true;
          refreshAllUI();
        }
        if (!state.currentPlan.ascAllocated.has("28254")) {
          unlockAndAllocateConditionalNode("28254");
        }
        focusAscendancyIsland();
        state.pulse = { nodeId: "28254", startMs: performance.now() };
        requestDraw();
        return;
      }
      const card = e.target.closest("[data-hidden-locate]");
      if (card && e.target.id !== "inputOracleHiddenFilter") {
        const nid = card.dataset.hiddenLocate;
        state.focusedHiddenNodeId = nid;
        const nd = rawNodeById(nid);
        if (nd && nd.oracle && !isOracleActive() && !state.flags.previewOracleOverlay) {
          state.flags.previewOracleOverlay = true;
        }
        renderHiddenDrawer();
        if (nd) {
          state.pulse = { nodeId: nid, startMs: performance.now() };
          const xOffset = state.flags.hiddenMinimized ? 0 : 185 / 0.105;
          animateCameraTo(nd.x - xOffset, nd.y, Math.max(state.camera.zoom, 0.105), 320);
        }
      }
    });

    document.getElementById("legionSocketList").addEventListener("click", (e) => {
      const ringBtn = e.target.closest("[data-legion-ring]");
      if (ringBtn) {
        e.stopPropagation();
        const sid = ringBtn.dataset.legionRing;
        const cur = state.currentPlan.activeJewels.get(sid);
        if (cur && cur.mode === "legion") removeJewelConfig(sid);
        else setJewelConfig(sid, "legion");
        return;
      }
      const prefBtn = e.target.closest("[data-legion-pref]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.legionPref);
        return;
      }
      const row = e.target.closest("[data-legion-locate]");
      if (row) {
        const sid = row.dataset.legionLocate;
        state.focusedLegionSocketId = sid;
        renderLegionDrawer();
        const sn = state.tree.nodes[sid];
        if (sn) {
          state.pulse = { nodeId: sid, startMs: performance.now() };
          animateCameraTo(sn.x - 160 / 0.085, sn.y, Math.max(state.camera.zoom, 0.085), 320);
        }
      }
    });

    document.getElementById("btnQuickSockets").addEventListener("click", () => {
      state.flags.showSockets = !state.flags.showSockets;
      refreshAllUI();
    });
    document.getElementById("btnQuickKeystones").addEventListener("click", () => {
      state.flags.showKeystones = !state.flags.showKeystones;
      refreshAllUI();
    });

    document.getElementById("btnOpenSettings").addEventListener("click", () => openModal("modalSettings"));

    // Canvas-Anchored Jewel Popover Events
    document.getElementById("jewelPopover").addEventListener("click", (e) => {
      const nid = state.jewelPopoverNodeId;
      if (!nid) return;
      if (e.target.closest("[data-jp-close]")) {
        closeJewelPopover();
        return;
      }
      if (e.target.closest("[data-jp-alloc]")) {
        allocateOrUnallocateNode(nid);
        renderJewelPopover();
        return;
      }
      if (e.target.closest("[data-jp-pref]")) {
        togglePreferredNode(nid);
        return;
      }
      if (e.target.closest("[data-jp-fn-switch]")) {
        toggleIndividualKeystoneFromNothing(nid);
        return;
      }
      const fnAllocBtn = e.target.closest("[data-jp-fn-alloc]");
      if (fnAllocBtn) {
        const tnId = fnAllocBtn.dataset.jpFnAlloc;
        if (!state.currentPlan.allocated.has(tnId)) {
          // Ensure this Keystone's From Nothing remote-allocation mode is active before remote-allocating!
          if (state.currentPlan.activeJewels.get(nid)?.mode !== "from_nothing") {
            state.hiddenFromNothingIds.delete(nid);
            setJewelConfig(nid, "from_nothing");
          }
        }
        allocateOrUnallocateNode(tnId);
        renderJewelPopover();
        return;
      }
      const cmAllocBtn = e.target.closest("[data-jp-cm-alloc]");
      if (cmAllocBtn) {
        allocateOrUnallocateNode(cmAllocBtn.dataset.jpCmAlloc);
        renderJewelPopover();
        return;
      }
      const fnPrefBtn = e.target.closest("[data-jp-fn-pref]");
      if (fnPrefBtn) {
        togglePreferredNode(fnPrefBtn.dataset.jpFnPref);
        renderJewelPopover();
        return;
      }
      const fnLoc = e.target.closest("[data-jp-fn-locate]");
      if (fnLoc) {
        locateNode(fnLoc.dataset.jpFnLocate, true);
        return;
      }
      const modeBtn = e.target.closest("[data-jp-mode]");
      if (modeBtn) {
        const m = modeBtn.dataset.jpMode;
        const cur = state.currentPlan.activeJewels.get(nid);
        if (cur && cur.mode === m) removeJewelConfig(nid);
        else setJewelConfig(nid, m);
        return;
      }
      const colBtn = e.target.closest("[data-jp-color]");
      if (colBtn) {
        setJewelColor(nid, colBtn.dataset.jpColor);
        return;
      }
      if (e.target.closest("[data-jp-vis]")) {
        toggleJewelVisibility(nid);
        return;
      }
      if (e.target.closest("[data-jp-clear]")) {
        removeJewelConfig(nid);
      }
    });
    document.getElementById("jewelPopover").addEventListener("change", (e) => {
      if (e.target.matches("[data-jp-baryanic]")) {
        pushUndo();
        state.currentPlan.baryanic = e.target.checked;
        state.dirty = true;
        reconcileAllocations();
        refreshAllUI();
      }
    });

    // Plan Library Sidebar
    document.getElementById("btnNewPlan").addEventListener("click", () => {
      loadPlanIntoWorkspace(
        {
          id: "",
          name: uiDict().newPlanDefault,
          classId: state.currentPlan.classId,
          ascId: "",
          allowOracle: false,
          baryanic: false,
          allocated: [],
          remoteOrigins: [],
          ascAllocated: [],
          preferred: [],
          choices: {},
          activeJewels: [],
        },
        false
      );
    });

    document.getElementById("btnImportPlan").addEventListener("click", () => {
      document.getElementById("inputImportCode").value = "";
      document.getElementById("importErrorText").classList.add("hidden");
      openModal("modalImport");
      setTimeout(() => document.getElementById("inputImportCode").focus(), 40);
    });

    document.getElementById("btnConfirmImport").addEventListener("click", async () => {
      const raw = document.getElementById("inputImportCode").value;
      const errEl = document.getElementById("importErrorText");
      try {
        let decoded, fullCharacter=false;
        if (window.Poe2PoBCodec && window.Poe2PoBCodec.isPoBInput(raw)) {
          showToast("正在解析 PoB2 導入碼 / pobb.in…");
          const pob = await Backend.importPoB(raw);
          fullCharacter=pob.fullCharacter;
          decoded = convertPoBResultToPlan(pob);
        } else {
          decoded = await Backend.decodePlan(raw);
        }
        if (window.Poe2WeaponSets && window.Poe2WeaponSets.getCapabilities(decoded).maxSets < 3 &&
            (decoded.weaponSets?.["3"]?.length || decoded.weaponSetPreferred?.["3"]?.length)) {
          throw new Error("导入方案含武器组 III，缺少解锁该组的升华配置。");
        }
        decoded.id = "";
        const saved = await Backend.savePlan(decoded);
        state.plans.unshift(saved);
        loadPlanIntoWorkspace(saved, false);
        if(fullCharacter && !/pobb[.]in\//i.test(raw.trim().slice(0,32))) bindCharacter(raw);
        closeModal();
        showToast(uiDict().savedToast);
      } catch (err) {
        errEl.textContent = "导入失败（方案码或 PoB2 格式不正确）：" + String(err.message || err);
        errEl.classList.remove("hidden");
      }
    });

    document.getElementById("planList").addEventListener("click", (e) => {
      const card = e.target.closest("[data-plan-id]");
      if (!card) return;
      const pid = card.dataset.planId;
      if (pid === state.currentPlan.id) return;
      const target = state.plans.find((p) => p.id === pid);
      if (target) loadPlanIntoWorkspace(target, false);
    });

    // Plan Header Actions
    document.getElementById("btnSavePlan").addEventListener("click", () => {
      if (!state.currentPlan.id && state.currentPlan.name === uiDict().newPlanDefault) {
        state.nameModalMode = "saveNew";
        document.getElementById("nameModalTitle").textContent = "保存方案";
        document.getElementById("inputPlanName").value = state.currentPlan.name;
        openModal("modalName");
        setTimeout(() => {
          const inp = document.getElementById("inputPlanName");
          inp.focus();
          inp.select();
        }, 40);
      } else {
        saveCurrentPlan();
      }
    });

    document.getElementById("btnRenamePlan").addEventListener("click", () => {
      state.nameModalMode = "rename";
      document.getElementById("nameModalTitle").textContent = "重命名方案";
      document.getElementById("inputPlanName").value = state.currentPlan.name;
      openModal("modalName");
      setTimeout(() => {
        const inp = document.getElementById("inputPlanName");
        inp.focus();
        inp.select();
      }, 40);
    });

    document.getElementById("btnConfirmName").addEventListener("click", () => {
      const val = document.getElementById("inputPlanName").value.trim();
      if (!val) return;
      state.currentPlan.name = val;
      closeModal();
      saveCurrentPlan();
    });
    document.getElementById("inputPlanName").addEventListener("keydown", (e) => {
      if (e.key === "Enter") document.getElementById("btnConfirmName").click();
    });

    document.getElementById("btnDeletePlan").addEventListener("click", () => {
      if (!state.currentPlan.id) return;
      const d = uiDict();
      openConfirmModal(
        d.deleteConfirmTitle(state.currentPlan.name),
        d.deleteConfirmDesc,
        d.deleteBtn,
        true,
        async () => {
          const delId = state.currentPlan.id;
          state.plans = await Backend.deletePlan(delId);
          closeModal();
          showToast(d.deletedToast);
          if (state.plans.length > 0) {
            loadPlanIntoWorkspace(state.plans[0], false);
          } else {
            loadPlanIntoWorkspace({ id: "", name: d.newPlanDefault, classId: 7, allocated: [], preferred: [] }, false);
          }
        }
      );
    });

    document.getElementById("btnConfirmOk").addEventListener("click", () => {
      if (state.confirmCallback) state.confirmCallback();
    });

    document.getElementById("btnMoreMenu").addEventListener("click", () => togglePopover("popMoreMenu"));
    document.getElementById("btnCanvasShare").addEventListener("click", () => togglePopover("popCanvasShare"));

    document.getElementById("menuDuplicatePlan").addEventListener("click", async () => {
      closeAllPopovers();
      const copy = serializeCurrentPlan();
      copy.id = "";
      copy.name = copy.name + " (副本)";
      const saved = await Backend.savePlan(copy);
      state.plans.unshift(saved);
      loadPlanIntoWorkspace(saved, false);
      showToast(uiDict().savedToast);
    });

    const doCopyCode = async (asLink) => {
      closeAllPopovers();
      try {
        const code = await Backend.encodePlan(serializeCurrentPlan());
        const shareBase =
          location.protocol.startsWith("http") && !hasHttpApi
            ? `${location.origin}${location.pathname}`
            : "https://doryani-s-institute.github.io/poe2-skilltree-solver/";
        const text = asLink ? `${shareBase}#share=${encodeURIComponent(code)}` : code;
        await Backend.copyText(text);
        showToast(asLink ? uiDict().linkCopiedToast : uiDict().codeCopiedToast);
      } catch (err) {
        showError(String(err.message || err));
      }
    };
    document.getElementById("menuCopyCode").addEventListener("click", () => doCopyCode(false));
    document.getElementById("shareCopyCode").addEventListener("click", () => doCopyCode(false));
    document.getElementById("menuCopyLink").addEventListener("click", () => doCopyCode(true));
    document.getElementById("shareCopyLink").addEventListener("click", () => doCopyCode(true));
    document.getElementById("menuExportPoB").addEventListener("click", async () => {
      closeAllPopovers();
      try {
        const cls = getActiveClass();
        const asc = getActiveAsc();
        let ascIdx = 0;
        if (cls && asc && Array.isArray(cls.ascendancies)) {
          const i = cls.ascendancies.findIndex((a) => a.id === asc.id);
          if (i >= 0) ascIdx = i + 1;
        }
        const allNodes = [
          ...Array.from(state.currentPlan.allocated),
          ...Array.from(state.currentPlan.ascAllocated),
        ];
        const code = await Backend.exportPoB({
          buildName: state.currentPlan.name,
          classId: state.currentPlan.classId,
          ascendClassId: ascIdx,
          className: (cls && cls.name && cls.name.en) || "Ranger",
          ascendName: (asc && asc.en) || "None",
          nodes: allNodes,
          weaponSets: state.currentPlan.weaponSets || {},
        });
        await Backend.copyText(code);
        showToast("已复制 PoB2 导入码到剪贴板！");
      } catch (err) {
        showError("导出 PoB2 失败：" + String(err.message || err));
      }
    });
    document.getElementById("menuExportPNG").addEventListener("click", () => {
      closeAllPopovers();
      exportHighResPNG();
    });
    document.getElementById("shareExportPNG").addEventListener("click", () => {
      closeAllPopovers();
      exportHighResPNG();
    });
    document.getElementById("menuOpenDataDir").addEventListener("click", () => {
      closeAllPopovers();
      Backend.openDataFolder();
    });
    document.getElementById("btnSettingsOpenDir").addEventListener("click", () => Backend.openDataFolder());

    // Preferred, Generation Mode & Auto-Generate
    document.getElementById("btnPreferred").addEventListener("click", () => togglePopover("popPreferred"));
    document.getElementById("genModeBar").addEventListener("click", (e) => {
      const opt = e.target.closest("[data-gen-mode]");
      if (!opt) return;
      const nextMode = opt.dataset.genMode === "max_jewels" ? "max_jewels" : "min_points";
      if (nextMode !== state.genMode) {
        state.genMode = nextMode;
        state.maxJewelsVariation = 0;
        state.lastMaxJewelsSig = "";
        refreshAllUI();
      }
    });
    document.getElementById("selJewelBudget").addEventListener("change", (e) => {
      state.maxExtraPerJewel = Math.max(2, Math.min(6, parseInt(e.target.value, 10) || 5));
      state.maxJewelsVariation = 0;
      state.lastMaxJewelsSig = "";
      refreshAllUI();
    });
    document.getElementById("btnGenerate").addEventListener("click", () => runAutoGenerate(true));
    document.getElementById("btnExtractPreferred").addEventListener("click", () => extractAllocatedAsPreferred());
    document.getElementById("btnReplanOnlyPref").addEventListener("click", () => runAutoGenerate(false));
    document.getElementById("btnCancelGenerate").addEventListener("click", () => Backend.cancelSolve());
    document.getElementById("btnClearPreferred").addEventListener("click", () => {
      const counts = window.Poe2WeaponSets
        ? window.Poe2WeaponSets.getPreferredCounts(state.currentPlan)
        : { total: state.currentPlan.preferred.size };
      if (counts.total === 0) return;
      pushUndo();
      if (state.activeWeaponSet && state.currentPlan.weaponSetPreferred && (state.currentPlan.weaponSetPreferred[state.activeWeaponSet] || []).length > 0) {
        const k = state.activeWeaponSet;
        state.currentPlan.weaponSetPreferred[k] = [];
        showToast(`已清空「武器組 ${window.Poe2WeaponSets?.SET_META[k]?.short || k}」偏爱（再点一次可清空其余组偏爱）`);
      } else {
        state.currentPlan.preferred.clear();
        state.currentPlan.weaponSetPreferred = { "1": [], "2": [], "3": [] };
      }
      state.dirty = true;
      refreshAllUI();
    });
    document.getElementById("prefTargetModeBar").addEventListener("click", (e) => {
      const pill = e.target.closest("[data-pref-mode]");
      if (!pill) return;
      const mode = pill.dataset.prefMode || "";
      if (mode === "3" && window.Poe2WeaponSets) {
        const caps = window.Poe2WeaponSets.getCapabilities(state.currentPlan);
        if (caps.maxSets < 3) {
          showToast("武器組 III 為決鬥者 · 萬兵之主「多重大師 (#50042)」限定！");
          return;
        }
      }
      state.activeWeaponSet = mode;
      refreshAllUI();
    });
    document.getElementById("preferredList").addEventListener("click", (e) => {
      const mv = e.target.closest("[data-move-pref]");
      if (mv) {
        e.stopPropagation();
        togglePreferredNode(mv.dataset.movePref, mv.dataset.moveTo);
        return;
      }
      const unp = e.target.closest("[data-unprefer-node]");
      if (unp) {
        e.stopPropagation();
        togglePreferredNode(unp.dataset.unpreferNode, "");
        return;
      }
      const loc = e.target.closest("[data-locate-node]");
      if (loc) locateNode(loc.dataset.locateNode, true);
    });

    // Search & Category Filters
    const inputSearch = document.getElementById("inputSearch");
    inputSearch.addEventListener("input", () => {
      state.searchQuery = inputSearch.value;
      recomputeSearch();
    });
    inputSearch.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        stepSearchResult(e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") {
        inputSearch.value = "";
        state.searchQuery = "";
        recomputeSearch();
        inputSearch.blur();
      }
    });
    document.getElementById("btnClearSearch").addEventListener("click", () => {
      inputSearch.value = "";
      state.searchQuery = "";
      recomputeSearch();
    });

    document.getElementById("btnCategories").addEventListener("click", () => togglePopover("popCategories"));
    document.getElementById("btnClearCategories").addEventListener("click", () => {
      state.selectedCategories.clear();
      renderCategoriesPopover();
      recomputeSearch();
    });
    document.getElementById("categoriesContainer").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-cat-id]");
      if (!chip) return;
      const cid = chip.dataset.catId;
      if (state.selectedCategories.has(cid)) state.selectedCategories.delete(cid);
      else state.selectedCategories.add(cid);
      renderCategoriesPopover();
      recomputeSearch();
    });

    document.getElementById("btnResultsList").addEventListener("click", () => togglePopover("popResults"));
    document.getElementById("btnPrevResult").addEventListener("click", () => stepSearchResult(-1));
    document.getElementById("btnNextResult").addEventListener("click", () => stepSearchResult(1));
    document.getElementById("resultsList").addEventListener("click", (e) => {
      const prefBtn = e.target.closest("[data-prefer-toggle]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.preferToggle);
        return;
      }
      const row = e.target.closest("[data-locate-node]");
      if (row) {
        if (row.dataset.resultIdx) state.activeResultIdx = parseInt(row.dataset.resultIdx, 10);
        locateNode(row.dataset.locateNode, true);
        updateSearchControlsUI();
      }
    });

    // Inspector Tabs
    document.getElementById("tabEffects").addEventListener("click", () => {
      state.inspectorTab = "effects";
      renderInspector();
    });
    document.getElementById("tabPicked").addEventListener("click", () => {
      state.inspectorTab = "picked";
      renderInspector();
    });
    document.getElementById("tabJewels").addEventListener("click", () => {
      state.inspectorTab = "jewels";
      renderInspector();
    });

    document.getElementById("btnResetTree").addEventListener("click", () => {
      const wsSum = window.Poe2WeaponSets ? window.Poe2WeaponSets.getSummary(state.currentPlan) : { maxSetPts: 0 };
      if (state.currentPlan.allocated.size === 0 && wsSum.maxSetPts === 0 && state.currentPlan.ascAllocated.size === 0) return;
      const d = uiDict();
      openConfirmModal(d.resetConfirmTitle, d.resetConfirmDesc, d.resetBtn, true, () => {
        pushUndo();
        state.currentPlan.allocated.clear();
        state.currentPlan.remoteOrigins.clear();
        state.currentPlan.solverContext = undefined;
        state.currentPlan.requiredSockets.clear();
        state.currentPlan.ascAllocated.clear();
        state.currentPlan.weaponSets = { "1": [], "2": [], "3": [] };
        state.dirty = true;
        closeModal();
        refreshAllUI();
      });
    });

    document.getElementById("btnToggleInspector").addEventListener("click", () => {
      state.prefs.showInspector = !state.prefs.showInspector;
      Backend.savePreferences(state.prefs);
      renderInspector();
      resizeCanvas();
    });

    document.getElementById("effectsView").addEventListener("click", (e) => {
      const row = e.target.closest("[data-locate-node]");
      if (row) locateNode(row.dataset.locateNode, true);
    });

    document.getElementById("pickedView").addEventListener("click", (e) => {
      const inspBtn = e.target.closest("[data-inspect-node]");
      if (inspBtn) {
        e.stopPropagation();
        const nid = inspBtn.dataset.inspectNode;
        const nv = resolveNodeView(nid);
        if (nv && (nv.kind === "jewel" || nv.kind === "keystone") && !nv.asc) {
          locateNode(nid, true);
          openJewelPopover(nid);
        } else {
          openNodeDetailsModal(nid);
        }
        return;
      }
      const prefBtn = e.target.closest("[data-prefer-toggle]");
      if (prefBtn) {
        e.stopPropagation();
        togglePreferredNode(prefBtn.dataset.preferToggle);
        return;
      }
      const cutBtn = e.target.closest("[data-cut-node]");
      if (cutBtn) {
        e.stopPropagation();
        const prevWs = state.activeWeaponSet;
        if (cutBtn.dataset.cutWs) state.activeWeaponSet = cutBtn.dataset.cutWs;
        else state.activeWeaponSet = "";
        allocateOrUnallocateNode(cutBtn.dataset.cutNode);
        state.activeWeaponSet = prevWs;
        refreshAllUI();
        return;
      }
      if (e.target.closest("[data-clear-anoint]")) {
        e.stopPropagation();
        setAnointNode("");
        return;
      }
      const row = e.target.closest("[data-locate-node]");
      if (row) locateNode(row.dataset.locateNode, true);
    });

    // Inspector Jewels Tab Events
    const jewelsViewEl = document.getElementById("jewelsView");
    jewelsViewEl.addEventListener("click", (e) => {
      const flagBtn = e.target.closest("[data-jflag]");
      if (flagBtn) {
        const f = flagBtn.dataset.jflag;
        if (f === "baryanic") {
          pushUndo();
          state.currentPlan.baryanic = !state.currentPlan.baryanic;
          state.dirty = true;
          reconcileAllocations();
        } else if (f === "showAllFromNothing") {
          toggleAllFromNothing();
          return;
        } else {
          state.flags[f] = !state.flags[f];
        }
        refreshAllUI();
        return;
      }
      if (e.target.closest("[data-jopen-legion]")) {
        toggleLegionShowcase();
        renderInspector();
        return;
      }
      if (e.target.closest("[data-jopen-atd]")) {
        toggleAtdShowcase();
        renderInspector();
        return;
      }
      if (e.target.closest("[data-jopen-timelost]")) {
        toggleTimelostShowcase();
        renderInspector();
        return;
      }
      if (e.target.closest("[data-jopen-cm]")) {
        toggleCmShowcase();
        renderInspector();
        return;
      }
      if (e.target.closest("[data-jopen-anoint]")) {
        toggleAnointShowcase();
        renderInspector();
        return;
      }
      if (e.target.closest("[data-jopen-hidden]")) {
        toggleHiddenShowcase();
        renderInspector();
        return;
      }
      const splitBtn = e.target.closest("[data-jsplit-class]");
      if (splitBtn) {
        pushUndo();
        const val = splitBtn.dataset.jsplitClass;
        if (!val) {
          delete state.currentPlan.choices.__splitStartClass;
        } else {
          state.currentPlan.choices.__splitStartClass = String(val);
        }
        state.dirty = true;
        reconcileAllocations();
        refreshAllUI();
        return;
      }
      if (e.target.closest("[data-jclear-all]")) {
        if (state.currentPlan.activeJewels.size === 0) return;
        pushUndo();
        state.currentPlan.activeJewels.clear();
        state.dirty = true;
        reconcileAllocations();
        refreshAllUI();
        return;
      }
      const editBtn = e.target.closest("[data-jedit]");
      if (editBtn) {
        e.stopPropagation();
        const nid = editBtn.dataset.jedit;
        locateNode(nid, true);
        setTimeout(() => openJewelPopover(nid), 60);
        return;
      }
      const visBtn = e.target.closest("[data-jvis]");
      if (visBtn) {
        e.stopPropagation();
        toggleJewelVisibility(visBtn.dataset.jvis);
        return;
      }
      const delBtn = e.target.closest("[data-jdel]");
      if (delBtn) {
        e.stopPropagation();
        removeJewelConfig(delBtn.dataset.jdel);
        return;
      }
      const loc = e.target.closest("[data-jlocate]");
      if (loc) locateNode(loc.dataset.jlocate, true);
    });
    jewelsViewEl.addEventListener("pointerover", (e) => {
      const ov = e.target.closest("[data-joverlap]");
      const next = ov ? ov.dataset.joverlap : null;
      if (next !== state.highlightedOverlapId) {
        state.highlightedOverlapId = next;
        requestDraw();
      }
    });
    jewelsViewEl.addEventListener("pointerleave", () => {
      if (state.highlightedOverlapId !== null) {
        state.highlightedOverlapId = null;
        requestDraw();
      }
    });

    // Node Details Modal buttons
    document.getElementById("btnModalPrefer").addEventListener("click", () => {
      if (!state.modalNodeId) return;
      togglePreferredNode(state.modalNodeId);
      openNodeDetailsModal(state.modalNodeId);
    });
    document.getElementById("btnModalAlloc").addEventListener("click", () => {
      if (!state.modalNodeId) return;
      const nid = state.modalNodeId;
      const wsOwner =
        !state.currentPlan.allocated.has(nid) && window.Poe2WeaponSets
          ? window.Poe2WeaponSets.getNodeWeaponSet(state.currentPlan, nid)
          : "";
      closeModal();
      if (wsOwner) {
        const prevWs = state.activeWeaponSet;
        state.activeWeaponSet = wsOwner;
        allocateOrUnallocateNode(nid);
        state.activeWeaponSet = prevWs;
        refreshAllUI();
      } else {
        allocateOrUnallocateNode(nid);
      }
    });
    document.getElementById("nodeAttrButtons").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pick-attr]");
      if (!btn || !state.modalNodeId) return;
      pushUndo();
      state.currentPlan.choices[state.modalNodeId] = btn.dataset.pickAttr;
      const alreadyOwned =
        state.currentPlan.allocated.has(state.modalNodeId) ||
        !!(window.Poe2WeaponSets && window.Poe2WeaponSets.getNodeWeaponSet(state.currentPlan, state.modalNodeId));
      if (!alreadyOwned && isNodeAllocatable(state.modalNodeId)) {
        allocateOrUnallocateNode(state.modalNodeId);
        state.currentPlan.choices[state.modalNodeId] = btn.dataset.pickAttr;
      }
      state.dirty = true;
      refreshAllUI();
      openNodeDetailsModal(state.modalNodeId);
    });
    document.getElementById("nodeVariantButtons").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pick-variant]");
      if (!btn || !state.modalNodeId) return;
      const nid = state.modalNodeId;
      selectAscVariantChoice(nid, btn.dataset.pickVariant);
      openNodeDetailsModal(nid);
    });
    document.getElementById("nodeModalUnlockSection").addEventListener("click", (e) => {
      if (!state.modalNodeId) return;
      const nid = state.modalNodeId;
      const gatePill = e.target.closest("[data-modal-locate-gate]");
      if (gatePill) {
        const gid = gatePill.dataset.modalLocateGate;
        closeModal();
        locateNode(gid, true);
        return;
      }
      if (e.target.closest("[data-modal-unlock-cond]")) {
        closeModal();
        unlockAndAllocateConditionalNode(nid);
      }
    });
    document.getElementById("nodeModalJewelSection").addEventListener("click", (e) => {
      if (!state.modalNodeId) return;
      const nid = state.modalNodeId;
      if (e.target.closest("[data-modal-toggle-fn]")) {
        const cur = state.currentPlan.activeJewels.get(nid);
        if (cur && cur.mode === "from_nothing") removeJewelConfig(nid);
        else setJewelConfig(nid, "from_nothing");
        openNodeDetailsModal(nid);
      } else if (e.target.closest("[data-modal-open-jpop]")) {
        closeModal();
        openJewelPopover(nid);
      } else if (e.target.closest("[data-modal-toggle-anoint]")) {
        if (state.currentPlan.anointedNodeId === nid) setAnointNode("");
        else setAnointNode(nid);
        openNodeDetailsModal(nid);
      } else if (e.target.closest("[data-modal-refund-anoint]")) {
        closeModal();
        switchAllocatedToAnointAndRefund(nid);
      }
    });

    // Canvas Floating Controls
    document.getElementById("btnZoomIn").addEventListener("click", () => {
      const vp = document.getElementById("treeViewport");
      zoomAtScreen(vp.clientWidth / 2, vp.clientHeight / 2, 1.28);
    });
    document.getElementById("btnZoomOut").addEventListener("click", () => {
      const vp = document.getElementById("treeViewport");
      zoomAtScreen(vp.clientWidth / 2, vp.clientHeight / 2, 1 / 1.28);
    });
    document.getElementById("btnZoomFit").addEventListener("click", () => fitTreeToViewport(true, true));
    document.getElementById("btnUndo").addEventListener("click", undo);
    document.getElementById("btnRedo").addEventListener("click", redo);

    // Canvas Pointer & Wheel Events
    let dragging = false;
    let dragMoved = false;
    let downX = 0, downY = 0, camStartX = 0, camStartY = 0;

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button === 2) return;
      if (e.button !== 0) return;
      state.camAnim = null;
      dragging = true;
      dragMoved = false;
      downX = e.clientX;
      downY = e.clientY;
      camStartX = state.camera.x;
      camStartY = state.camera.y;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      const vp = document.getElementById("treeViewport");
      const rect = vp.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (dragging) {
        const dx = e.clientX - downX;
        const dy = e.clientY - downY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
        if (dragMoved) {
          state.camera.x = camStartX - dx / state.camera.zoom;
          state.camera.y = camStartY - dy / state.camera.zoom;
          updateHoverState(null, e.clientX, e.clientY);
          requestDraw();
          return;
        }
      }

      const wpt = screenToWorld(sx, sy);
      const hit = hitTestNode(wpt.x, wpt.y);
      canvas.style.cursor = hit ? "pointer" : dragging ? "grabbing" : "grab";
      updateHoverState(hit, e.clientX, e.clientY);
    });

    canvas.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch (_) {}
      if (!dragMoved && e.button === 0) {
        const vp = document.getElementById("treeViewport");
        const rect = vp.getBoundingClientRect();
        const wpt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        const hit = hitTestNode(wpt.x, wpt.y);
        if (hit) handleNodeClick(hit, e.ctrlKey || e.metaKey);
        else closeJewelPopover();
      }
    });

    canvas.addEventListener("pointerleave", () => {
      if (!dragging) updateHoverState(null, 0, 0);
    });

    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const vp = document.getElementById("treeViewport");
      const rect = vp.getBoundingClientRect();
      const wpt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const hit = hitTestNode(wpt.x, wpt.y);
      if (!hit) return;
      const base = rawNodeById(hit);
      if (base && base.kind === "keystone" && !base.asc) {
        openJewelPopover(hit);
      } else {
        openNodeDetailsModal(hit);
      }
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const vp = document.getElementById("treeViewport");
        const rect = vp.getBoundingClientRect();
        const factor = Math.pow(1.0014, -e.deltaY);
        zoomAtScreen(e.clientX - rect.left, e.clientY - rect.top, factor);
      },
      { passive: false }
    );

    // Settings controls
    document.getElementById("selLanguage").addEventListener("change", (e) => {
      state.prefs.language = e.target.value;
      Backend.savePreferences(state.prefs);
      recomputeSearch();
      refreshAllUI();
    });
    document.getElementById("selDefaultAttr").addEventListener("change", (e) => {
      state.prefs.defaultAttr = e.target.value;
      Backend.savePreferences(state.prefs);
    });
    document.getElementById("themeSegment").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-theme-val]");
      if (!btn) return;
      state.prefs.theme = btn.dataset.themeVal;
      applyTheme();
      Backend.savePreferences(state.prefs);
    });
    const selUiScaleEl = document.getElementById("selUiScale");
    if (selUiScaleEl) {
      selUiScaleEl.addEventListener("change", (e) => {
        state.prefs.uiScale = e.target.value || "auto";
        applyWebUIScale();
        resizeCanvas();
        Backend.savePreferences(state.prefs);
      });
    }
    document.getElementById("chkShowBg").addEventListener("change", (e) => {
      state.prefs.showBackground = e.target.checked;
      Backend.savePreferences(state.prefs);
      requestDraw();
    });
    document.getElementById("rngBgBright").addEventListener("input", (e) => {
      const v = parseInt(e.target.value, 10);
      document.getElementById("valBgBright").textContent = v + "%";
      state.prefs.backgroundBrightness = v / 100;
      Backend.savePreferences(state.prefs);
      requestDraw();
    });
    document.getElementById("rngUnselBright").addEventListener("input", (e) => {
      const v = parseInt(e.target.value, 10);
      document.getElementById("valUnselBright").textContent = v + "%";
      state.prefs.unselectedBrightness = v / 100;
      Backend.savePreferences(state.prefs);
      requestDraw();
    });
    document.getElementById("chkCatHighlight").addEventListener("change", (e) => {
      state.prefs.showCategoryIcons = e.target.checked;
      Backend.savePreferences(state.prefs);
      renderInspector();
    });
    document.getElementById("selExportSize").addEventListener("change", (e) => {
      state.prefs.exportSize = parseInt(e.target.value, 10);
      Backend.savePreferences(state.prefs);
    });

    // Global Keyboard Shortcuts
    window.addEventListener("keydown", (e) => {
      const inInput = e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT";
      const mod = e.ctrlKey || e.metaKey;

      if (e.key === "F2") {
        e.preventDefault();
        toggleLanguageF2();
        return;
      }
      if (e.key === "Escape") {
        if (state.solving) {
          Backend.cancelSolve();
        }
        closeAllPopovers();
        closeJewelPopover();
        closeModal();
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.getElementById("btnSavePlan").click();
        return;
      }
      if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        document.getElementById("btnNewPlan").click();
        return;
      }
      if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        const inp = document.getElementById("inputSearch");
        inp.focus();
        inp.select();
        return;
      }
      if (!inInput && e.key === "/") {
        e.preventDefault();
        const inp = document.getElementById("inputSearch");
        inp.focus();
        inp.select();
        return;
      }
      if (!inInput && mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (!inInput && mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (!inInput && e.key === "0") {
        fitTreeToViewport(true, true);
      }
    });

    window.addEventListener("resize", () => {
      applyWebUIScale();
      resizeCanvas();
    });
    if (typeof ResizeObserver !== "undefined") {
      const vpEl = document.getElementById("treeViewport");
      if (vpEl) {
        const ro = new ResizeObserver(() => resizeCanvas());
        ro.observe(vpEl);
      }
    }

    if (hasMyGo && typeof window.mygo.on === "function") {
      window.mygo.on("solve:progress", (p) => {
        if (!state.solving) return;
        const d = uiDict();
        const stg = p.stage === "preparing" ? d.stagePrep : p.stage === "applying" ? d.stageApply : d.stageSolve;
        const mins = Math.floor((p.elapsedSec || 0) / 60);
        const secs = String((p.elapsedSec || 0) % 60).padStart(2, "0");
        document.getElementById("genProgressFill").style.width = `${Math.round(p.percent || 10)}%`;
        document.getElementById("lblGenStage").textContent = `${stg} ${Math.round(p.percent || 0)}% · ${mins}:${secs}`;
      });
    }
  }

  // ==================== Startup Bootstrap ====================
  async function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  async function startApp() {
    await Backend.init();
    const treeData = window.__INLINE_TREE_DATA__
      ? window.__INLINE_TREE_DATA__
      : await (await fetch("assets/tree_1_0.json")).json();

    state.tree = treeData;
    for (const c of treeData.classes) {
      state.classById.set(c.id, c);
      if (c.startNode) state.startNodeSet.add(c.startNode);
    }
    for (const cat of treeData.categories) {
      state.catById.set(cat.id, cat);
    }
    for (const nid in treeData.nodes) {
      const n = treeData.nodes[nid];
      if (n.kind === "start") state.startNodeSet.add(nid);
      else if (n.kind === "jewel" && !n.refOnly) state.sockets.push(n);
      else if (n.kind === "keystone" && !n.refOnly) state.keystones.push(n);
      if (n.recipe && n.recipe.length > 0) state.anointNotables.push(n);
      state.adj.set(nid, []);
    }
    state.sockets.sort((a, b) => (a.code || "").localeCompare(b.code || ""));

    for (const [a, b] of treeData.edges) {
      if (state.adj.has(a) && state.adj.has(b)) {
        state.adj.get(a).push(b);
        state.adj.get(b).push(a);
      }
    }
    for (const seg of treeData.segments) {
      state.edgeSegByPair.set(pairKey(seg[0], seg[1]), seg);
    }

    // Index Ascendancy nodes, logical edges (including hideConnection multi-choice options!) & visible segments
    for (const nid in treeData.ascNodes || {}) {
      const an = treeData.ascNodes[nid];
      state.ascAdj.set(nid, []);
      if (!state.ascNodesByBase.has(an.asc)) state.ascNodesByBase.set(an.asc, []);
      state.ascNodesByBase.get(an.asc).push(nid);
    }
    if (treeData.ascEdges && treeData.ascEdges.length > 0) {
      for (const [a, b] of treeData.ascEdges) {
        if (state.ascAdj.has(a) && state.ascAdj.has(b)) {
          state.ascAdj.get(a).push(b);
          state.ascAdj.get(b).push(a);
        }
      }
    }
    for (const seg of treeData.ascSegments || []) {
      const [a, b, , , , baseId] = seg;
      if ((!treeData.ascEdges || treeData.ascEdges.length === 0) && state.ascAdj.has(a) && state.ascAdj.has(b)) {
        state.ascAdj.get(a).push(b);
        state.ascAdj.get(b).push(a);
      }
      state.edgeSegByPair.set(pairKey(a, b), seg);
      if (!state.ascSegsByBase.has(baseId)) state.ascSegsByBase.set(baseId, []);
      state.ascSegsByBase.get(baseId).push(seg);
    }
    buildSpatialIndexAndRenderCaches(treeData);

    const boot = await Backend.bootstrap();
    if (boot.preferences) Object.assign(state.prefs, boot.preferences);
    state.plans = boot.plans || [];

    document.getElementById("selLanguage").value = state.prefs.language || "zh-poe2";
    document.getElementById("selDefaultAttr").value = state.prefs.defaultAttr || "auto";
    document.getElementById("chkShowBg").checked = !!state.prefs.showBackground;
    const bgPct = Math.round((state.prefs.backgroundBrightness ?? 0.58) * 100);
    const unselPct = Math.round((state.prefs.unselectedBrightness ?? 0.85) * 100);
    document.getElementById("rngBgBright").value = bgPct;
    document.getElementById("valBgBright").textContent = bgPct + "%";
    document.getElementById("rngUnselBright").value = unselPct;
    document.getElementById("valUnselBright").textContent = unselPct + "%";
    document.getElementById("chkCatHighlight").checked = state.prefs.showCategoryIcons !== false;
    document.getElementById("selExportSize").value = String(state.prefs.exportSize || 3840);
    const selUiScaleBoot = document.getElementById("selUiScale");
    if (selUiScaleBoot) selUiScaleBoot.value = state.prefs.uiScale || "auto";
    applyWebUIScale();
    applyTheme();

    let initPlan =
      state.plans.find((p) => p.id === state.prefs.lastPlanId) ||
      state.plans[0] || {
        id: "",
        name: uiDict().newPlanDefault,
        classId: 7,
        ascId: "",
        allowOracle: false,
        baryanic: false,
        allocated: [],
        remoteOrigins: [],
        ascAllocated: [],
        preferred: [],
        choices: {},
        activeJewels: [],
      };

    if (location.hash && location.hash.startsWith("#share=")) {
      try {
        const rawShare = decodeURIComponent(location.hash.slice(7)).trim();
        if (rawShare) {
          const sharedPlan = await Backend.decodePlan(rawShare);
          if (sharedPlan) {
            sharedPlan.id = "";
            initPlan = sharedPlan;
          }
        }
      } catch (e) {
        console.warn("Failed to decode #share hash:", e);
      }
    }

    bindEvents();
    resizeCanvas();
    loadPlanIntoWorkspace(initPlan, false);
    fitTreeToViewport(false, false);

    // Load all 4 official sprite sheets asynchronously
    try {
      const skillsSrc = window.__INLINE_SKILLS_WEBP__ || "assets/skills.webp";
      const skillsDisSrc = window.__INLINE_SKILLS_DISABLED_WEBP__ || "assets/skills-disabled.webp";
      const frameSrc = window.__INLINE_FRAME_WEBP__ || "assets/frame.webp";
      const groupBgSrc = window.__INLINE_GROUP_BG_WEBP__ || "assets/group-background.webp";
      const [skImg, skDisImg, frImg, bgImg] = await Promise.all([
        loadImage(skillsSrc),
        loadImage(skillsDisSrc),
        loadImage(frameSrc),
        loadImage(groupBgSrc),
      ]);
      state.sprites.skills = skImg;
      state.sprites.skillsDisabled = skDisImg;
      state.sprites.frame = frImg;
      state.sprites.groupBg = bgImg;
      state.sprites.ready = true;
      requestDraw();
    } catch (err) {
      console.warn("Sprite load fallback to vector mode:", err);
    }
  }

  startApp().catch((err) => {
    console.error(err);
    showError("初始化失败：" + String(err.message || err));
  });
})();
