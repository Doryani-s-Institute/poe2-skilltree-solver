"""Join the pinned ranking SDK's split lookup tables to the live panel SDK.

Only one copy of the jewel catalogue, WASM and bulk game data ships. The
shared archive carries a few rank-only overrides for a private worker. Both
paths use the current keystone patches. Never ship an old VM heap: it would
restore the old CalcSetup/CalcPerform even after their files are patched.
"""
from pathlib import Path
import base64
import hashlib
import io
import json
import zipfile

from pob2_keystones import patch_setup, patch_perform


def join_ranking(core, bridge):
    folder = Path(__file__).parent / "rank_web"
    sdk = (bridge / "web/v4/pob2-core.js").read_bytes()
    if hashlib.sha256(sdk).hexdigest() != "298e24a2b84319d5b3f7f015d71a401c0fd75487b09a6d2c91fad895091ceea5":
        raise ValueError("Expected the audited v4 SDK")
    lib = sdk.decode("utf8")

    def field(text, tag):
        offset = text.index(tag, text.index(" const source=")) + len(tag)
        value, end = json.JSONDecoder().raw_decode(text, offset)
        return value, offset, end

    if core.partition("globalThis.JewelBlocks=")[1] == "":
        raise ValueError("Missing shared jewel catalogue")
    if core.split(" const source=")[0] != lib.split(" const source=")[0]:
        raise ValueError("Jewel catalogue or licence mismatch")
    for key in (", wasm=", ", order="):
        if field(core, key)[0] != field(lib, key)[0]:
            raise ValueError("Incompatible SDK " + key)
    stock, start, end = field(core, ", archive=")
    rank = field(lib, ", archive=")[0]
    output = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(stock))) as a, \
            zipfile.ZipFile(io.BytesIO(base64.b64decode(rank))) as r, \
            zipfile.ZipFile(output, "w") as dst:
        def put(name, data):
            mode = zipfile.ZIP_STORED if name.endswith(".zip") else zipfile.ZIP_DEFLATED
            dst.writestr(zipfile.ZipInfo(name), data, compress_type=mode)

        legacy = {"Data/TimelessJewelData/" + item + ".zip"
                  for item in ("UndyingHate", "HeroicTragedy")}
        if set(a.namelist()) - set(r.namelist()) != legacy:
            raise ValueError("Unexpected panel SDK inventory")
        for name in r.namelist():
            data = r.read(name)
            if name not in a.namelist():
                if not name.startswith(("Data/TimelessJewelData/UndyingHate/",
                                        "Data/TimelessJewelData/HeroicTragedy/")):
                    raise ValueError(name)
            elif name != "Modules/DataLegionLookUpTableHelper.lua":
                original = a.read(name)
                if name == "Modules/CalcSetup.lua":
                    data = patch_setup(data.decode()).encode()
                elif name == "Modules/CalcPerform.lua":
                    data = patch_perform(data.decode()).encode()
                if original != data and not name.startswith("squire/"):
                    put("rank/" + name, data)
                data = original
            put(name, data)
    packed = base64.b64encode(output.getvalue()).decode()
    core = core[:start] + json.dumps(packed) + core[end:]
    glue, marker, _ = field(lib, " const source=")[0].partition("async function runPoB(")
    if not marker:
        raise ValueError("Missing WASM runtime")
    read = lambda name: (folder / name).read_text(encoding="utf8")
    worker = glue + read("runtime.js") + "\n;\n" + read("worker.js")
    client = read("client.js").replace("__WORKER__", json.dumps(worker, ensure_ascii=False))
    point = " host.PoB2Core=Object.freeze({"
    if core.count(point) != 1:
        raise ValueError("Unexpected player SDK export")
    core = core.replace(point, client + "\n" + point)
    old = "  calc:(raw,progress,signal)=>run(raw,null,progress,signal),\n  rank:(q,progress,signal)=>run(q.build,query(q),progress,signal)"
    if core.count(old) != 1:
        raise ValueError("Unexpected ranking entry")
    return core.replace(old, "  ...ranking")
