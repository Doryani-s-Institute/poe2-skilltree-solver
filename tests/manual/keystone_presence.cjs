// node tests/manual/keystone_presence.cjs index.html (playwright-core and Edge)
// Synthetic parser probe. The conditional speed line is intentionally placed
// on a test pendant to isolate the flag from unrelated item modifiers.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

const fixture = `<PathOfBuilding2>
<Build targetVersion="0_1" characterLevelAutoMode="false" level="93" viewMode="TREE" className="Duelist" ascendClassName="Knight" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="1_0" classId="3" classInternalId="3" ascendClassId="2" ascendancyInternalId="Duelist2" nodes="59779,42350,61438,28510,45969,25374,53589,48670,51299,35265,31903,37258,28304,21762,28175,48026,20842,4661,20785,59915,7741,42500,59881,54417,49657,63526,48635,21755,56608,54282,52125,2847,54099">
<Sockets><Socket nodeId="20785" itemId="1"/></Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1">
<Skill enabled="true" mainActiveSkill="1" set1="true" set2="true">
<Gem enabled="true" nameSpec="Fireball" gemId="Metadata/Items/Gem/SkillGemFireball" skillId="FireballPlayer" variantId="Fireball" level="15" quality="0"/>
</Skill></SkillSet></Skills>
<Items activeItemSet="1">
<Item id="1">
Rarity: UNIQUE
Flesh Crucible
Diamond
Limited to: 1
Implicits: 0
10% less Damage
Iron Reflexes
Corrupted
</Item>
<Item id="2">
Rarity: RARE
Test Sceptre
Rattling Sceptre
Implicits: 0
+30 to Strength
</Item>
<Item id="3">
Rarity: RARE
Test Pendant
Gold Amulet
Implicits: 0
+50 to maximum Life
30% increased Attack, Cast and Movement Speed while you do not have Iron Reflexes
+100 to maximum Mana
+100 to maximum Energy Shield
+50 to Spirit
+500 to Evasion Rating
</Item>
<ItemSet id="1" weaponSet="1"><Slot name="Weapon 1 Swap" itemId="2"/><Slot name="Amulet" itemId="3"/></ItemSet>
</Items></PathOfBuilding2>`.replace(/\r/g, "");

async function main() {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || "index.html")).href);
    const rows = await page.evaluate(async xml => {
      const session = PoB2Core.squireSession();
      const initial = { nodes: {}, choices: {} };
      const on = { nodes: { "28492": "0" }, choices: {} };
      const results = [];
      for (const set of [1, 2, 1]) {
        const full = xml.replace('weaponSet="1"', 'weaponSet="' + set + '"');
        const empty = full.replace("\nIron Reflexes\n", "\n");
        if (empty === full) throw Error("Missing keystone line");
        const row = [];
        for (const input of [empty, full]) {
          for (const current of [initial, on, initial]) {
            const x = await PoB2Core.squire(input, null, null, null, "as-is",
              { initial, current, session });
            if (!x.ok) throw Error(x.error || "Calculation failed");
            const { MovementSpeedMod, Armour, Evasion, Str } = x.player;
            row.push({ MovementSpeedMod, Armour, Evasion, Str });
          }
        }
        results.push(row);
      }
      return results;
    }, fixture);
    for (const [none, tree, undone, gear, both, restored] of rows) {
      assert.ok(none.Evasion > 0 && none.MovementSpeedMod === 1.3);
      assert.ok(gear.Evasion === 0 && gear.Armour > none.Armour && gear.MovementSpeedMod === 1);
      assert.deepEqual(tree, gear, "Tree allocation must disable the negative condition");
      assert.deepEqual(both, gear);
      assert.deepEqual(undone, none);
      assert.deepEqual(restored, gear);
    }
    assert.equal(rows[1][0].Str - rows[0][0].Str, 30);
    assert.deepEqual(rows[2], rows[0]);
    console.log("PASS keystone presence, dual sources, undo and weapon sets");
  } finally {
    await browser.close();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
