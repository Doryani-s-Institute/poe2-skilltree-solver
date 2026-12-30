// node tests/manual/keystone_presence.cjs index.html (playwright-core and Edge)
// Synthetic Blink fixture. Fireball is bound to I. Blink follows the selected set.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

const fixture = `<PathOfBuilding2>
<Build targetVersion="0_1" characterLevelAutoMode="false" level="93" viewMode="TREE" className="Duelist" ascendClassName="Knight" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="1_0" classId="3" classInternalId="3" ascendClassId="2" ascendancyInternalId="Duelist2" nodes="59779,42350,61438,28510,45969,25374,53589,48670,51299,35265,31903,37258,28304,21762,28175,48026,20842,4661,20785,59915,7741,42500,59881,28556,16489,10909,48401,61312,21280,28050,63888,35901,27500,11825,54984,34015,48116,2582">
<Sockets><Socket nodeId="20785" itemId="1"/></Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1">
<Skill enabled="true" mainActiveSkill="1" set1="true" set2="false">
<Gem enabled="true" nameSpec="Fireball" gemId="Metadata/Items/Gem/SkillGemFireball" skillId="FireballPlayer" variantId="Fireball" level="15" quality="0"/>
</Skill><Skill enabled="true" mainActiveSkill="1" set1="true" set2="true"><Gem enabled="true" nameSpec="Blink" gemId="Metadata/Items/Gems/SkillGemBlinkReservation" skillId="BlinkReservationPlayer" variantId="BlinkReservation" level="15" quality="0"/></Skill></SkillSet></Skills>
<Items activeItemSet="1">
<Item id="1">
Rarity: UNIQUE
Flesh Crucible
Diamond
Limited to: 1
Implicits: 0
10% less Damage
Trusted Kinship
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
+100 to maximum Mana
+100 to maximum Energy Shield
+200 to Spirit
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
      const on = { nodes: { "41861": "0" }, choices: {} };
      const results = [];
      for (const set of [1, 2, 1]) {
        const full = xml.replace('weaponSet="1"', 'weaponSet="' + set + '"');
        const empty = full.replace("\nTrusted Kinship\n", "\n");
        if (empty === full) throw Error("Missing keystone line");
        const row = [];
        for (const input of [empty, full]) {
          for (const current of [initial, on, initial]) {
            const x = await PoB2Core.squire(input, null, null, null, "as-is",
              { initial, current, session });
            if (!x.ok) throw Error(x.error || "Calculation failed");
            if (x.weapon !== 1 || x.selected !== set) throw Error("Unexpected set " + x.weapon + "/" + x.selected);
            const { reserved, skills } = x.spirit;
            const blink = skills.find(s => s.skill_id === "BlinkReservationPlayer");
            row.push({ reserved, amount: blink.amount, efficiency: blink.efficiency_more, Str: x.player.Str });
          }
        }
        results.push(row);
      }
      return results;
    }, fixture);
    for (const [none, tree, undone, gear, both, restored] of rows) {
      assert.equal(none.reserved, 60);
      assert.equal(none.efficiency, 1);
      assert.deepEqual(gear, { reserved: 75, amount: 75, efficiency: 0.8, Str: none.Str });
      assert.deepEqual(tree, gear);
      assert.deepEqual(both, gear);
      assert.deepEqual(undone, none);
      assert.deepEqual(restored, gear);
    }
    assert.deepEqual(rows[1], rows[0]);
    assert.deepEqual(rows[2], rows[0]);
    console.log("PASS Trusted Kinship reservation, dual sources, undo and weapon sets");
  } finally {
    await browser.close();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
