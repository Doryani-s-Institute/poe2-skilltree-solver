"""PoB2 0.28.0 compatibility patch for both stock and squire calculations.

Apply to trusted engine sources only. Never allocate a synthetic tree node:
an item grant must not create a path, affect jewel radii or cost points.
"""


def patch_setup(source: str) -> str:
    """Defer the amulet's mods until active item grants are known."""
    def once(old, new):
        nonlocal source
        if source.count(old) != 1:
            raise ValueError("Unexpected PoB2 CalcSetup: " + old[:64])
        source = source.replace(old, new)

    source = source.replace("\r\n", "\n")
    once("wipeTable(env.talismanModList)", "env.talismanModList = nil")
    once("local charmEmpowerments = {}", """local pendingAmulet, amuletScale
        local charmEmpowerments = {}""")
    # Keep the original scale, bonded selection, and Spirit exclusion. Slot
    # validation, requirements and counts still execute in the normal order.
    begin = 'if item.type == "Amulet" and env.allocNodes[39935]'
    end = 'elseif (slotName == "Weapon 1" or slotName == "Weapon 2") and modDB.conditions["AffectedByEnergyBlade"] then'
    if source.count(begin) != 1 or source.count(end) != 1:
        raise ValueError("Unexpected PoB2 amulet routing")
    start = source.index(begin)
    stop = source.index(end, start)
    once(source[start:stop], '''if item.type == "Amulet" then
                    pendingAmulet, amuletScale = srcList, scale
                ''')
    once("env.charmEmpowerments = charmEmpowerments", '''if pendingAmulet then
            local node = env.allocNodes[39935]
            local transfer = node and node.dn == "Necromantic Talisman"
            -- Only mods actually accepted into the player's equipment DB
            -- qualify. Inactive sets and invalid or excess jewels never enter it.
            if not transfer then
                for _, name in ipairs(env.itemModDB:List(nil, "Keystone")) do
                    if name == "Necromantic Talisman" then
                        transfer = true
                        break
                    end
                end
            end
            if transfer then
                env.talismanModList = new("ModList"):ModList()
                env.talismanModList:ScaleAddList(pendingAmulet, amuletScale)
            else
                env.itemModDB:ScaleAddList(pendingAmulet, amuletScale)
            end
        end
        env.charmEmpowerments = charmEmpowerments''')
    # PoB applies the extra percentage separately after merging the tree.
    # Send that portion to the same actor, without duplicating flags/grants.
    once("modDB:ScaleAddMod(modCopy, amuletEffectMod)", '''if env.talismanModList then
                if amuletEffectMod ~= 0 and type(mod.value) == "number" then
                    env.talismanModList:ScaleAddMod(modCopy, amuletEffectMod)
                end
            else
                modDB:ScaleAddMod(modCopy, amuletEffectMod)
            end''')
    return source


def native_loader(engine, overlay=None):
    """Install the same fix in one private LuaJIT VM, before Launch.lua.

    Keep the squire's own manifest and loader active. It records which
    files were requested and forwards absolute overlay paths to loadfile.
    """
    from pathlib import Path
    import json

    name = "Modules/CalcSetup.lua"
    path = Path(overlay or engine) / name
    setup = patch_setup(path.read_text(encoding="utf-8-sig"))
    body = "local function loadSetup(...)\n" + setup + "\nend\n"
    if overlay:
        body += """local original = loadfile
function loadfile(file, ...)
    if file == %s then return loadSetup end
    return original(file, ...)
end
""" % json.dumps(path.as_posix(), ensure_ascii=False)
    else:
        body += 'package.preload["Modules.CalcSetup"] = loadSetup\n'
    return ("do\n" + body + "end\n").encode("utf8")
