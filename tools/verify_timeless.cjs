// Optional, local exhaustive regression with an external PoB2 PR #3194 directory.
const fs=require("node:fs"), assert=require("node:assert/strict"), z=require("node:zlib"), crypto=require("node:crypto");
const path=require("node:path");
require("../src/frontend/js/timeless_data.js");
require("../src/frontend/js/timeless.js");
const tree=require("../src/frontend/assets/tree_1_0.json");
const api=Timeless.create(tree,TimelessData);
const dir=process.argv[2];
for(const [type,file,digest] of [
  [6,"HeroicTragedy","fd5a5efea4f941033d3760e258252ff9d07a2f790ca20c37d573f2675bb8acd2"],
  [7,"UndyingHate","1d4810bc6d909a9947909662c928935433c54f35b2022488ce5736513fb7d953"]
]) {
  const zip=fs.readFileSync(path.join(dir,file+".zip"));
  assert.equal(crypto.createHash('sha256').update(zip).digest('hex'),digest);
  const b=z.inflateSync(zip);
  let pos=0, checked=0;
  const u8=()=>b[pos++], u16=()=>{pos+=2;return b.readUInt16LE(pos-2)};
  assert.equal(b.subarray(0,4).toString(),"TJL2");pos=4;
  assert.equal(u8(),type);
  const min=u16(), max=u16();
  const ids=Array.from({length:u8()},()=>{const n=u8();pos+=n;return b.subarray(pos-n,pos).toString()});
  assert.deepEqual(ids,api.pool(type).map(r=>r.id));
  const slots=Array.from({length:u8()},()=>({id:u16(),nodes:Array.from({length:u8()},u16)}));
  assert.deepEqual(slots.map(s=>s.id).sort(),api.sockets.map(s=>s.id).sort());
  const rng=new Timeless.Roller(), table=Timeless.steps(api.pool(type));
  for(const {id,nodes} of slots) {
    const ix=TimelessData.slots.indexOf(id);
    assert.deepEqual(api.lookup(type,min,id).map(r=>r.nodeId),[...nodes].sort((a,b)=>a-b));
    for(let seed=min; seed<=max; seed++) {
      const key=rng.socketKey(seed,type,ix);
      for(let i=0;i<nodes.length;i++) {
        const value=rng.roll(nodes[i],key,table)+1;
        const ref=b[pos+i*(max-min+1)+seed-min];
        if(value!==ref) throw Error(JSON.stringify({id,seed,type,node:nodes[i],value,ref}));
        checked++;
      }
    }
    pos+=nodes.length*(max-min+1);
  }
  assert.equal(pos,b.length);
  console.log(file,slots.length,min,max,checked,"matched");
}
