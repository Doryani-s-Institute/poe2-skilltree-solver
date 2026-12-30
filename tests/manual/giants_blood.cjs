// Offline regression. Run with node tests/manual/giants_blood.cjs index.html.
// The tiny fixture uses only synthetic gear and passive paths from the planner.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

function build({ node, grant, inactive, empty, radius, swap, unallocated, limited, shieldName = "Test Shield" } = {}) {
  const baseNodes = "59779,42350,61438,28510,45969,25374,53589,48670,51299,35265,31903,37258,28304,21762,28175,48026,20842,4661,20785,51561,62498,3446";
  const secondSocket = ",48568,26786,42250,16484,18923,24922,34201,20952,17702,58388,23343,45244,3775,23788";
  const nodes = (unallocated ? baseNodes.replace(",20785,", ",") : baseNodes)
    + (limited ? secondSocket : "") + (node ? ",32349" : "");
  const suffix = swap ? " Swap" : "";
  const line = radius ? "Passives in radius of Giant's Blood can be Allocated without being connected to your tree"
    : grant ? "Giant's Blood" : "";
  return `<PathOfBuilding2>
<Build targetVersion="0_1" characterLevelAutoMode="false" viewMode="TREE" level="93" className="Duelist" ascendClassName="Knight" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec classId="3" classInternalId="3" ascendancyInternalId="Duelist2" ascendClassId="2" treeVersion="1_0" nodes="${nodes}">
<Sockets><Socket nodeId="20785" itemId="${inactive ? 0 : limited ? 4 : 1}"/>
${limited ? '<Socket nodeId="23788" itemId="1"/>' : ""}</Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1">
<Skill enabled="true" mainActiveSkill="1" set1="true" set2="true">
<Gem enabled="true" level="20" quality="0" nameSpec="Honourbound Blade"
 gemId="Metadata/Items/Gems/SkillGemHonourboundBlade" skillId="HonourboundBladeEmpowermentPlayer" variantId="HonourboundBlade"/>
</Skill></SkillSet></Skills>
<Items activeItemSet="1">
<Item id="1">
Rarity: UNIQUE
${radius ? "From Nothing" : "Flesh Crucible"}
Diamond
Limited to: 1
${radius ? "Radius: Small" : ""}
Implicits: 0
${radius ? "" : "10% less Damage"}
${line}
Corrupted
</Item>
<Item id="2">
Rarity: NORMAL
Felled Greatclub
Implicits: 0
</Item>
<Item id="3">
Rarity: RARE
${shieldName}
Splintered Tower Shield
Implicits: 0
+40 to Strength
</Item>
${limited ? `<Item id="4">
Rarity: UNIQUE
Flesh Crucible
Diamond
Limited to: 1
Implicits: 0
10% less Damage
Resonance
Corrupted
</Item>` : ""}
<ItemSet id="1" weaponSet="${swap || 1}"><Slot name="Weapon 1${suffix}" itemId="2"/><Slot name="Weapon 2${suffix}" itemId="${empty ? 0 : 3}"/></ItemSet>
</Items></PathOfBuilding2>`;
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || "index.html")).href);
    const cases = [
      { empty: true },
      {},
      { node: true },
      { grant: true, inactive: true },
      { grant: true },
      { radius: true },
      { grant: true, node: true },
      { grant: true, shieldName: "Keep Shield" },
      { node: true, shieldName: "Direct Shield" },
      { grant: true, shieldName: "Switch Shield" },
      { shieldName: "Reset Shield" },
      { grant: true, unallocated: true },
      { grant: true, limited: true },
      { grant: true, swap: 2 },
      { grant: true, swap: 1 },
      { swap: 2 },
      { node: true, empty: true },
    ];
    const builds = cases.map(build);
    assert.equal(new Set(builds).size, builds.length);
    const results = await page.evaluate(async builds => {
      const session = PoB2Core.squireSession();
      const initial = { nodes: {}, choices: {} };
      const results = [];
      for (const xml of builds) {
        const x = await PoB2Core.squire(xml, null, null, null, "as-is",
          { initial, current: initial, session });
        if (!x.ok) throw new Error(x.error || "Missing result");
        results.push([x.player.Str, x.player.Life]);
      }
      return results;
    }, builds);
    const [
      empty,
      none,
      direct,
      inactive,
      grant,
      radius,
      both,
      keepGrant,
      keepDirect,
      switchGrant,
      restored,
      unallocated,
      limited,
      activeSwap,
      inactiveSwap,
      invalidSwap,
      directEmpty,
    ] = results;
    assert.ok(Number.isFinite(none[0]) && none[0] > 0);
    assert.ok(Number.isFinite(none[1]) && none[1] > 0);
    assert.ok(Number.isFinite(directEmpty[1]) && directEmpty[1] > 0);
    assert.deepEqual(empty, none);
    assert.equal(directEmpty[0], none[0]);
    assert.equal(direct[0], none[0] + 40);
    assert.ok(direct[1] > directEmpty[1]);
    for (const value of [grant, both, keepGrant, keepDirect, switchGrant, activeSwap]) {
      assert.deepEqual(value, direct);
    }
    assert.deepEqual(inactiveSwap, directEmpty);
    for (const value of [inactive, radius, restored, unallocated, limited, invalidSwap]) {
      assert.deepEqual(value, none);
    }
    console.log("PASS Giant's Blood", results);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
