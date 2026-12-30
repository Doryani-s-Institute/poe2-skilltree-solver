  squire:async(raw,gear,progress,signal,variant="as-is",live=null)=>{
   let xml=await character(raw,signal);
   const q={sq:1};
   const auto=host.SquireGear ? await host.SquireGear.resolve(xml,gear,live?.equipment) : {};
   if(auto.slots)Object.assign(q,{slots:auto.slots,xml_set:auto.set,level:auto.level});
   if(auto.gear)gear=auto.gear;
   if(gear&&!auto.slots){
    if(gear.schema!=="pob-bridge.squire.v1"||gear.partial||gear.historical||!Array.isArray(gear.squire)||gear.squire.length!==6)
      throw Error("请使用配套的完整六件侍从装备快照。");
    const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n")))),n=>n.toString(16).padStart(2,"0")).join("");
    if(await digest(xml)!==gear.xml_sha256 && !(raw.trim().startsWith("<")&&await digest(raw)===gear.xml_sha256))
      throw Error("装备快照与这份角色不匹配。请使用原始 XML 与配套 JSON。");
    const slots={"MercenaryCompanionWeapon":"Weapon 1","MercenaryCompanionOffhand":"Weapon 2","MercenaryCompanionHelm":"Helmet","MercenaryCompanionBodyArmour":"Body Armour","MercenaryCompanionGloves":"Gloves","MercenaryCompanionBoots":"Boots"};
    q.slots={};const ids=new Set();
    for(const item of gear.squire){
     const key=slots[item?.inventoryId];
     if(!Object.hasOwn(slots,item?.inventoryId)||q.slots[key]||!item.id||ids.has(item.id)||typeof item.baseType!=="string"||!Number.isInteger(item.frameType)||item.identified===false)
       throw Error("装备部位冲突或物品数据不完整。");
     ids.add(item.id);q.slots[key]=item;
    }
    q.level=Number(new DOMParser().parseFromString(xml,"application/xml").querySelector("Build").getAttribute("level"));
    if(gear.level!=null&&gear.level!==q.level)throw Error("快照与角色等级不匹配。");
   }
   // Authenticate the unmodified role before applying the in-memory tree delta.
   signal?.throwIfAborted();
   if(live)xml=host.SquireTree.apply(xml,live.initial,live.current);
   const execute=async text=>{
    const value=await (live?live.session.submit(text,q,progress,signal):run(text,q,progress,signal));
    if(auto.note)value.equipmentNote=auto.note;
    if(auto.levelWarning)value.equipmentWarning=auto.levelWarning;
    if(typeof auto.stamp==="string")value.equipmentStamp=auto.stamp;
    return value;
   };
   if(!variant||variant==="as-is")return execute(xml);
   const doc=new DOMParser().parseFromString(xml,"application/xml"),items=doc.querySelector("Items"),skills=doc.querySelector("Skills");
   const active=(parent,tag,attr)=>[...parent.children].find(e=>e.tagName===tag&&e.getAttribute("id")===(parent.getAttribute(attr)||"1"))||parent;
   if(!items||!skills)throw Error("缺少角色装备或技能组");
   const set=active(items,"ItemSet","activeItemSet"),gset=active(skills,"SkillSet","activeSkillSet");
   const remove=(slot)=>{
    const ref=[...set.children].find(e=>e.tagName==="Slot"&&e.getAttribute("name")===slot);
    if(!Number(ref?.getAttribute("itemId")))throw Error("该装备栏已为空。");
    ref.setAttribute("itemId","0");
   };
   if(["shoes","both"].includes(variant))remove("Boots");
   if(["armour","both"].includes(variant))remove("Body Armour");
   if(["armour","both","flags"].includes(variant)){
    const build=doc.querySelector("Build"),groups=[...gset.children].filter(e=>e.tagName==="Skill"),main=groups[Number(build.getAttribute("mainSocketGroup")||1)-1];
    const targets=groups.filter(e=>e.getAttribute("slot")==="Body Armour"&&e.getAttribute("source")&&
      (variant!=="flags"||e.querySelector("Gem")?.getAttribute("skillId")==="EnduringLegacyReservationPlayer"));
    if(variant==="flags"&&!targets.length)throw Error("未找到胸甲赋予的傳承堅決。");
    if(targets.includes(main))throw Error("当前主技能来自胸甲，请先在 PoB 改选主技能。");
    for(const g of targets)if(variant==="flags")g.setAttribute("enabled","false");else g.remove();
    if(main)build.setAttribute("mainSocketGroup",String(groups.filter(g=>g.parentNode===gset).indexOf(main)+1));
   }
   return execute(new XMLSerializer().serializeToString(doc));
  },
