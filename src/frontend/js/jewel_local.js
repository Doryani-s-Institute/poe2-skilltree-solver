(function(host) {
  "use strict";
  async function rank(q,progress,signal) {
    signal.throwIfAborted();
    progress("本机 PoB2 正在重算角色。大范围查询可能耗时较长，可随时取消。");
    let result;
    if (host.mygo?.call) {
      const stop = () => host.mygo.call("AppService.CancelJewelRank").catch(()=>{});
      signal.addEventListener("abort",stop,{once:true});
      try {
        result=JSON.parse(await host.mygo.call("AppService.JewelRank",JSON.stringify(q)));
      } finally {
        signal.removeEventListener("abort",stop);
      }
    } else {
      const r=await fetch("/api/jewel-rank",{method:"POST",headers:{"Content-Type":"application/json"},
        redirect:"error",body:JSON.stringify(q),signal});
      if (!r.headers.get("Content-Type")?.includes("application/json")) throw Error("请使用本机桌面版计算角色收益");
      result=await r.json();
    }
    signal.throwIfAborted();
    if (!result.ok) throw Error(result.error||"本机 PoB2 计算失败");
    return result;
  }
  host.rankLocalJewel=rank;
})(globalThis);
