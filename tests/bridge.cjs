'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
async function run() {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const page = await browser.newPage({offline:true});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const file = path.resolve(__dirname,'../index.html');
    // Expose the closure only in the in-memory test page.
    const html = fs.readFileSync(file,'utf8').replace('function solveInBrowser(req) {',
      'window.routeProbe={state,solveInBrowser};function solveInBrowser(req) {');
    const probe = await browser.newPage({offline:true});
    probe.on('pageerror', err => errors.push(err.message));
    await probe.setContent(html);
    const cases = await probe.evaluate(() => {
      const {state,solveInBrowser} = window.routeProbe;
      const results = {};
      for (const kind of ['bridge','bypass','locked','disconnected','three','ordinary','nine']) {
        const count = kind === 'three' ? 4 : kind === 'nine' ? 10 : 3;
        const nodes = {};
        state.adj = new Map();
        for(let i=0;i<count;i++) {
          const id=String(i);
          nodes[id]={id,x:100*i,y:0,kind:i?'notable':'start'};
          state.adj.set(id,[]);
        }
        function link(a,b){state.adj.get(a).push(b);state.adj.get(b).push(a)}
        for(let i=1;i<count;i++) if(kind!=='disconnected'||i!==2) link(String(i-1),String(i));
        if(kind==='bypass') link('0','2');
        if(kind==='locked') nodes['1'].oracle=true;
        state.tree={nodes,maxPoints:123,classes:[{id:1,startNode:'0'}]};
        state.classById=new Map([[1,state.tree.classes[0]]]);
        state.startNodeSet=new Set(['0']);
        const req={classId:1,preferred:[],allocated:[],weaponSetPreferred:{'1':['1'],'2':['2']},
          weaponSetBudget:3,maxWeaponSets:2,mode:'min_points'};
        if(kind==='three'){req.maxWeaponSets=3;req.weaponSetPreferred['3']=['3']}
        if(kind==='ordinary'||kind==='nine'){req.weaponSetPreferred={};req.preferred=Object.keys(nodes).slice(1)}
        try {results[kind]=solveInBrowser(req)} catch(e){results[kind]={error:e.message,name:e.name}}
      }
      return results;
    });
    for (const [name,r] of Object.entries(cases)) console.log(name,r.error || [r.allocated,r.weaponSets,r.effectivePoints,r.exact]);
    assert.deepEqual(cases.bridge.allocated,['1']);
    assert.deepEqual(cases.bridge.weaponSets['2'],['2']);
    assert.equal(cases.bridge.effectivePoints,2);
    assert.equal(cases.bypass.effectivePoints,1);
    assert.deepEqual(cases.bypass.allocated,[]);
    assert.equal(cases.three.effectivePoints,3);
    for (const name of ['locked','disconnected']) assert.equal(cases[name].name,'Error');
    assert.equal(cases.ordinary.exact,true);
    assert.equal(cases.nine.exact,false);
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
