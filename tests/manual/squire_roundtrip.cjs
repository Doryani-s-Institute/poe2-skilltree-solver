// Manual offline regression: node tests/manual/squire_roundtrip.cjs build.xml gear.json
// User-owned fixtures stay outside the repository.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright-core");

(async()=>{
  const xml=fs.readFileSync(process.argv[2],"utf8");
  const gear=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try {
    const page=await browser.newPage({offline:true});
    await page.goto(pathToFileURL(path.resolve(__dirname,"../../index.html")).href);
    const [base,changed,restored]=await page.evaluate(async({xml,gear})=>{
      const spec=SquireTree.specOf(new DOMParser().parseFromString(xml,"application/xml"));
      const choices=SquireTree.readChoices(spec);
      const id=spec.getAttribute("nodes").split(",").find(id=>choices[id]==="str");
      if(!id)throw Error("Fixture needs an allocated Strength travel node");
      const initial={nodes:{[id]:"0"},choices};
      const edited={nodes:initial.nodes,choices:{...choices,[id]:"dex"}};
      const session=PoB2Core.squireSession();
      try {
        const results=[];
        for (const current of [initial,edited,initial]) {
          const x=await PoB2Core.squire(xml,gear,null,AbortSignal.timeout(150000),"as-is",{initial,current,session});
          if (!x.actor?.links?.squire_after)throw Error("Fixture needs a resolved Squire");
          // Compare pre-transfer skill damage as well as the linked panels.
          results.push({player:x.player,stats:x.actor.attributes,skills:x.actor.skills,
            owner:x.actor.links.player_after,squire:x.actor.links.squire_after});
        }
        return results;
      }finally{session.close()}
    },{xml,gear});
    assert.notEqual(base.player.Str,changed.player.Str);
    assert.deepEqual(restored,base);
    console.log("PASS original, edited and restored squire panels");
  }finally{await browser.close()}
})().catch(e=>{console.error(String(e.message).slice(0,180));process.exitCode=1});
