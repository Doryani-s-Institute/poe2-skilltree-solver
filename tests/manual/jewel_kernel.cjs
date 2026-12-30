// node tests/manual/jewel_kernel.cjs [index.html] with playwright-core and Edge
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function main() {
  const browser = await chromium.launch({channel:"msedge",headless:true});
  try {
    const page = await browser.newPage({offline:true});
    await page.addInitScript(() => {
      Object.defineProperty(navigator,"deviceMemory",{value:8});
      Object.defineProperty(navigator,"hardwareConcurrency",{value:8});
    });
    const events = [];
    page.on("worker", () => events.push("worker"));
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || "index.html")).href);
    const results = await page.evaluate(async build => {
      const core = PoB2Core;
      const q = {build,type:7,socket:"S05",min:30944,max:30977,
        overrides:JewelCatalogue.overrides.slice(0,2).map(m=>m.id).reverse()};
      core.prepareRank();
      const a = await core.rank({...q,sort:"dps"});
      const b = await core.rank({...q,sort:"ehp"});
      const c = await core.rank({...q,sort:"dps",min:30945});
      core.clearRankCache();
      const d = await core.rank({...q,sort:"ehp"});
      return [a,b,c,d];
    }, `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
<Build level="90" targetVersion="0_1" className="Monk" ascendClassName="None" mainSocketGroup="1"/>
<Tree activeSpec="1"><Spec treeVersion="1_0" classId="10" ascendClassId="0" nodes="44683,10364,55342,17248,53960,30555,4203,49046,8569,46034,41029,25557,4059,10382,48736,3251,61905,12778,4810,64996,7782,21984"><Sockets><Socket nodeId="21984" itemId="1"/></Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem nameSpec="Spark" level="1" quality="0" enabled="true"/></Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: UNIQUE
Heroic Tragedy
Timeless Jewel
Limited to: 1 Historic
Radius: Very Large
Implicits: 0
Remembrancing 184 songworthy deeds by the line of Vorana
Passives in radius are Conquered by the Kalguur
Historic

</Item><ItemSet id="1"/></Items><Config/>
</PathOfBuilding2>`);
    const [a,b,c,d] = results;
    assert.equal(a.total,34);
    assert.deepEqual(a.rows.find(r=>r.seed===30944).landings,[4810,33229]);
    assert.equal(b.reused,true);
    assert.deepEqual(b.rows,d.rows);
    assert.equal(c.total,33);
    assert.ok(!c.reused && !d.reused);
    assert.equal(events.length,3);
    console.log("PASS prewarm, dual ranking, cache isolation, clear and cold restart");
  } finally { await browser.close(); }
}
main().catch(err=>{ console.error(err);process.exitCode=1; });
