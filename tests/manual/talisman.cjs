// Offline regression. Run with node tests/manual/talisman.cjs index.html.
// The tiny fixture uses only synthetic gear and two paths from the planner.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

function build({ node, grant, inactive, empty, radius } = {}) {
  const socketPath = "59779,42350,61438,28510,45969,25374,53589,48670,51299,35265,31903,37258,28304,21762,28175,48026,20842,4661,20785";
  const nearKeystone = "59779,42350,61438,28510,45969,25374,16168,54232,44659,36629,16725,27373,53405,17468,22616,51052,22558,55933,32194,49357,38856,50423,46358,30979,44733,1433,34840,29148,11679,61042,44344";
  const nodes = [...new Set((socketPath + "," + nearKeystone).split(","))].join(",") + (node ? ",39935" : "");
  const line = radius ? "Passives in Radius of Necromantic Talisman can be Allocated"
    : grant ? "Necromantic Talisman" : "";
  return `<PathOfBuilding2>
<Build targetVersion="0_1" characterLevelAutoMode="false" viewMode="TREE" level="93" className="Duelist" ascendClassName="Knight" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec classId="3" classInternalId="3" ascendancyInternalId="Duelist2" ascendClassId="2" treeVersion="1_0" nodes="${nodes}">
<Sockets><Socket nodeId="20785" itemId="${inactive ? 0 : 1}"/></Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1">
<Skill enabled="true" mainActiveSkill="1" set1="true" set2="true">
<Gem enabled="true" level="20" quality="0" nameSpec="Honourbound Blade"
 gemId="Metadata/Items/Gems/SkillGemHonourboundBlade" skillId="HonourboundBladeEmpowermentPlayer" variantId="HonourboundBlade"/>
</Skill></SkillSet></Skills>
<Items activeItemSet="1">
<Item id="1">
Rarity: UNIQUE
Flesh Crucible
Diamond
Limited to: 1
Implicits: 0
10% less Damage
${line}
Corrupted
</Item>
<Item id="2">
Rarity: RARE
Test Pendant
Gold Amulet
Implicits: 0
+40 to Strength
+100 to maximum Life
</Item>
<ItemSet id="1" weaponSet="1"><Slot name="Amulet" itemId="${empty ? 0 : 2}"/></ItemSet>
</Items></PathOfBuilding2>`;
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || "index.html")).href);
    const cases = [{}, { empty: true }, { grant: true }, { node: true },
      { grant: true, node: true }, { grant: true, inactive: true }, { radius: true }, {}];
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
    }, cases.map(build));
    const [normal, empty, grant, direct, both, inactive, radius, restored] = results;
    assert.ok(normal[0] > empty[0] && normal[1] > empty[1]);
    for (const value of [grant, direct, both]) assert.deepEqual(value, empty);
    for (const value of [inactive, radius, restored]) assert.deepEqual(value, normal);
    console.log("PASS Necromantic Talisman", results);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
