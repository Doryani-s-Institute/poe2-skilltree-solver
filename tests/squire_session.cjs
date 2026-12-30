// Exercise context changes without distributing a real build or launching WASM.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../tools/squire_session.js"), "utf8");

function setup(deviceMemory) {
  const requests = [];
  let closed=0;
  class Worker {
    terminate() {closed++}
    postMessage({xml, query}) {
      requests.push([xml, query]);
      if (JSON.parse(xml).fail) {
        if(query.sq===1)queueMicrotask(()=>this.onmessage({data:{error:"failed player"}}));
        return; // the speculative actor is still running
      }
      const out = query.sq === 2
        ? {ok:true, index:query.index, weapon:query.weapon, xml}
        : JSON.parse(xml);
      queueMicrotask(() => this.onmessage({data:{out}}));
    }
  }
  const session = vm.runInNewContext(source + "\nsquireSession()", {
    navigator:{hardwareConcurrency:8, deviceMemory}, __MANIFEST__:{},
    Worker, Blob, URL, DOMException, source:"", order:[], archive:"", wasm:"",
    setTimeout, clearTimeout
  });
  return {session, requests, closed:()=>closed};
}

(async () => {
  const gear = {sq:1, slots:{}, level:90};
  const base = {ok:true, index:1, weapon:1, selected:1, level:90};
  const {session, requests, closed} = setup(8);
  const run = (patch, query=gear) => session.submit(JSON.stringify({...base,...patch}), query);
  try {
    assert.equal((await run({}, {sq:1})).actor, undefined);
    assert.equal(requests.length, 1);
    assert.equal((await run({})).actor.index, 1);
    const changed = await run({index:3, weapon:2, selected:2});
    assert.equal(changed.actor.index, 3);
    assert.equal(changed.actor.weapon, 2);
    assert.deepEqual(requests.filter(([,q])=>q.sq===2).map(([,q])=>q.index), [1,1,3]);
    assert.equal((await run({selected:2})).actor, undefined);
    assert.equal((await run({index:null})).actor, undefined);
    assert.equal((await run({level:91})).actor, undefined);
    assert.equal((await run({})).actor.weapon, 1);
    const before=closed();
    await assert.rejects(run({fail:true}), /failed player/);
    assert.equal(closed(),before+2);
    assert.equal((await run({})).actor.index,1);
  } finally {session.close()}

  const serial = setup(4);
  try {
    await serial.session.submit(JSON.stringify(base), gear);
    assert.equal(serial.requests.length, 1);
    assert.equal(serial.requests[0][1], gear);
    await serial.session.submit(JSON.stringify({...base,actor:{ok:false}}), gear);
    assert.equal(serial.closed(),1);
    assert.equal((await serial.session.submit(JSON.stringify(base),gear)).ok,true);
  } finally {serial.session.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
