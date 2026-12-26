import base64
import json
import math
import os
import re
import shutil
import argparse
from pathlib import Path

def build_tw_to_cn_converter():
    """Build accurate Traditional -> Simplified converter using Windows LCMapStringEx (with clean fallback)."""
    win_convert = None
    if os.name == "nt":
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            LCMAP_SIMPLIFIED_CHINESE = 0x02000000

            def _win_tw_to_cn(s: str) -> str:
                if not s:
                    return ""
                n = kernel32.LCMapStringEx("zh-CN", LCMAP_SIMPLIFIED_CHINESE, s, -1, None, 0, None, None, 0)
                if n <= 0:
                    return s
                buf = ctypes.create_unicode_buffer(n)
                kernel32.LCMapStringEx("zh-CN", LCMAP_SIMPLIFIED_CHINESE, s, -1, buf, n, None, None, 0)
                return buf.value

            if _win_tw_to_cn("護甲傷害") == "护甲伤害":
                win_convert = _win_tw_to_cn
        except Exception:
            win_convert = None

    char_map = {}

    extra_pairs = (
        "與与為为對对於于從从將将會会個个們们這这時时過过進进還还並并點点擊击傷伤護护閃闪盾盾"
        "體体靈灵魂魂術术師师戰战鬥斗獵猎遊游俠侠傭佣僧僧侶侣聖圣騎骑蠻蛮決决斷断驍骁萬万潛潜"
        "薩萨啟启風风織织門门亞亚儀仪禮礼智智軍军團团古古武武祈祈侍侍天天狂狂徒徒獄狱巫巫淵渊"
        "銳锐追追泰泰鐵铁匠匠奇奇塔塔弗弗專专精精類类雙双持持劍剑斧斧錘锤杖杖匕匕首首爪爪槍枪"
        "矛矛弩弩十字弓弓箭箭袋袋頭头盔盔胸胸甲甲手手套套靴靴子子腰腰帶带項项链链戒戒指指珠珠宝寶"
        "插插槽槽藥药劑剂圖图騰腾陷陷阱阱地地雷雷戰战吼吼詛诅咒咒印印記记光光環环捷捷精精魂魂"
        "保保留留消消耗耗效效用用冷冷卻却恢恢复復速速度度範范围圍區区域域投投射射物物連连锁锁"
        "穿穿透透分分裂裂返返回回爆爆炸炸暴暴擊击命命中中格格擋挡招招架架閃闪避避護护甲甲抗抗性性"
        "火火焰焰冰冰冷冷閃闪电電混混沌沌物物理理元元素素點点燃燃冰冰緩缓冰冰凍冻感感電电流流血血"
        "中中毒毒暈晕眩眩擊击退退致致盲盲嘲嘲諷讽恐恐懼惧魅魅惑惑凋凋零零腐腐化化褻亵瀆渎獻献祭祭"
        "瀕濒死死低低血血滿滿血血近近期期存存在在包包围圍榮荣耀耀盛盛怒怒狂狂怒怒球球耐耐力力"
        "暴暴擊击球球能量球變变形形狼狼熊熊龍龙鷲鹫獸兽召召唤唤物物復复活活骷骷髏髅殭僵尸屍幽幽靈灵"
        "魔魔像像荊荆棘棘反反射射偷偷取取秒秒回回充充能能開始始延延迟遲轉转换換獲获得得額额外外"
        "總总增增加加減减少少更更多多更更少少機机率率幸幸运運不幸運雙双倍倍三三倍倍累累积積強强度度"
        "層层數数上上限限下下限限持持续續時間间間距距離离移移动動攻攻击擊施施法法技技能能寶宝石石"
        "等級级級品品质質插插孔孔連连接接武武器器套套装裝副副手手主主手手空空手手無武装裝盾盾牌牌"
        "法法器器焦焦点點權权杖杖長长杖杖細细劍剑巨巨劍剑戰战錘锤雙双手手單单手手遠远程程近近戰战"
        "打打击擊猛猛擊击順顺劈劈引引导導持持续續吟吟唱唱觸触发發元元素素異异常常狀状态態負负面面"
        "減减益益增增益益護护體体守守护護屏屏障障壓压制制穿穿刺刺破破甲甲碎碎裂裂印印記记標标记記"
        "獵猎首首傳传奇奇稀稀有有魔魔法法普普通通物物品品數数量量稀稀有有度度金金幣币經经验驗"
        "視视野野照照明明隱隐匿匿潛潜行行暗暗影影黑黑暗暗殘残影影幻幻象象分分身身連连擊击終终結结"
        "處处決决斬斩殺杀吸吸收收犧牺牲牲奉奉献獻鮮鲜血血生生命命魔魔力力能能量量護护盾盾"
        "賦赋予予視视为為視视作作無无視视穿穿透透抵抵抗抗免免疫疫減减免免承承受受造造成成"
        "敵敌人人友友方方隊队友友怪怪物物首首領领頭头目目菁菁英英群群體体單单一一隨随机機"
        "選选择擇文文明明傳传统統學学习習解解锁鎖神神器器卡卡魯鲁瓦瓦爾尔永永恒恆帝帝国國"
        "奧奥瑞瑞亞亚馬马拉拉克克絲丝艾艾茲兹麥麦卡卡古古蘭兰荒荒林林妖妖精精祭祭祀祀裂裂痕痕"
        "譫谵妄妄探探險险深深淵渊神神廟庙異异界界輿舆圖图換换界界石石碑碑牌牌"
        "澤泽洛洛克克贈赠禮礼毀毁滅灭鋸锯齒齿碎碎片片亂乱世世原原始始死死者者飛飞龍龙鱗鳞片片"
        "震震天天哭哭喊喊承承傳传均均衡衡鐵铁匠匠傑杰作作內内裡里奇奇塔塔弗弗"
        "獨独自自一一無无二二僅仅當当若若則则每每額额外外並并且且或或者者但但是是卻却仍仍然然"
        "已已經经經正正在在將将会會可可以以能能够夠必必须須只只能能不不能能無无法法不不會会"
        "開开启啟關关闭閉鎖锁定定解解除除移移除除消消耗耗獲获得得失失去去保保留留恢恢复復"
        "變变化化轉转化化替替换換複复制製重重复復疊叠加加擴扩散散傳传染染爆爆发發引引爆爆"
        "湧涌飢饥餓饿創创傷伤昇升華华語语滅灭終终異异體体駐驻術术側侧獨独創创冥盟約约堅坚"
    )
    for i in range(0, len(extra_pairs), 2):
        ct, cc = extra_pairs[i], extra_pairs[i + 1]
        if ct != cc and ct not in char_map:
            char_map[ct] = cc

    trans_table = str.maketrans(char_map)

    phrase_fixes = [
        ("昇华", "升华"),
        ("什麽", "什么"),
        ("什麼", "什么"),
        ("女术者", "魔巫"),
        ("女猎人", "女猎手"),
        ("僧侣", "武僧"),
        ("裂痕", "裂隙"),
        ("能力值", "属性"),
        ("冰冷", "冰霜"),
    ]

    def to_cn(text: str) -> str:
        if not text:
            return ""
        out = win_convert(text) if win_convert is not None else text.translate(trans_table)
        for a, b in phrase_fixes:
            out = out.replace(a, b)
        return out

    return to_cn


KEYWORD_RE = re.compile(r"\[([^\]|]+)\|([^\]]+)\]|\[([^\]]+)\]")


def strip_markup(s: str) -> str:
    if not s:
        return ""
    s = s.replace("<underline>", "").replace("</underline>", "")
    s = re.sub(r"<[^>]+>", "", s)

    def repl(m):
        if m.group(2) is not None:
            return m.group(2)
        return m.group(3) or ""

    return KEYWORD_RE.sub(repl, s).strip()


def strip_list(lst):
    if not lst:
        return []
    out = []
    for item in lst:
        cleaned = strip_markup(str(item))
        for line in cleaned.splitlines():
            line = line.strip()
            if line:
                out.append(line)
    return out


def norm_en_stats(lst):
    return " | ".join(re.sub(r"\s+", " ", s.strip().lower()) for s in lst if s.strip())


def clock_angle(x, y):
    a = math.atan2(x, -y)
    if a < 0:
        a += 2.0 * math.pi
    return a


CATEGORIES = [
    {"id": "life", "group": "defense", "tw": "生命", "cn": "生命", "en": "Life", "color": "#ef4444",
     "kw_tw": ["生命", "偷取", "秒回"], "kw_cn": ["生命", "偷取", "秒回"], "kw_en": ["Life", "Leech", "Regenerate"]},
    {"id": "es", "group": "defense", "tw": "能量護盾", "cn": "能量护盾", "en": "Energy Shield", "color": "#38bdf8",
     "kw_tw": ["能量護盾", "護盾充能"], "kw_cn": ["能量护盾", "护盾充能"], "kw_en": ["Energy Shield", "Recharge"]},
    {"id": "mana", "group": "defense", "tw": "魔力与精魂", "cn": "魔力与精魂", "en": "Mana & Spirit", "color": "#3b82f6",
     "kw_tw": ["魔力", "精魂", "保留", "消耗"], "kw_cn": ["魔力", "精魂", "保留", "消耗"], "kw_en": ["Mana", "Spirit", "Reservation", "Cost"]},
    {"id": "armour", "group": "defense", "tw": "護甲", "cn": "护甲", "en": "Armour", "color": "#d97706",
     "kw_tw": ["護甲"], "kw_cn": ["护甲"], "kw_en": ["Armour"]},
    {"id": "evasion", "group": "defense", "tw": "閃避", "cn": "闪避", "en": "Evasion", "color": "#22c55e",
     "kw_tw": ["閃避", "偏斜"], "kw_cn": ["闪避", "偏斜"], "kw_en": ["Evasion", "Deflect"]},
    {"id": "block", "group": "defense", "tw": "格擋与招架", "cn": "格挡与招架", "en": "Block & Parry", "color": "#eab308",
     "kw_tw": ["格擋", "招架", "持盾"], "kw_cn": ["格挡", "招架", "持盾"], "kw_en": ["Block", "Parry", "Shield"]},
    {"id": "res", "group": "defense", "tw": "抗性与減傷", "cn": "抗性与减伤", "en": "Resistances", "color": "#a78bfa",
     "kw_tw": ["抗性", "元素抗性", "最大火焰抗性", "最大冰冷抗性", "最大閃電抗性"], "kw_cn": ["抗性", "元素抗性"], "kw_en": ["Resistance", "Resistances"]},

    {"id": "phys", "group": "damage", "tw": "物理", "cn": "物理", "en": "Physical", "color": "#c2b9a7",
     "kw_tw": ["物理", "破甲", "穿刺"], "kw_cn": ["物理", "破甲", "穿刺"], "kw_en": ["Physical", "Armour Break", "Impale"]},
    {"id": "fire", "group": "damage", "tw": "火焰", "cn": "火焰", "en": "Fire", "color": "#f97316",
     "kw_tw": ["火焰", "點燃", "燃燒"], "kw_cn": ["火焰", "点燃", "燃烧"], "kw_en": ["Fire", "Ignite", "Burning"]},
    {"id": "cold", "group": "damage", "tw": "冰冷", "cn": "冰霜", "en": "Cold", "color": "#60a5fa",
     "kw_tw": ["冰冷", "冰凍", "冰緩"], "kw_cn": ["冰霜", "冰冷", "冰冻", "冰缓"], "kw_en": ["Cold", "Freeze", "Chill"]},
    {"id": "lightning", "group": "damage", "tw": "閃電", "cn": "闪电", "en": "Lightning", "color": "#facc15",
     "kw_tw": ["閃電", "感電", "觸電"], "kw_cn": ["闪电", "感电", "触电"], "kw_en": ["Lightning", "Shock", "Electrocute"]},
    {"id": "chaos", "group": "damage", "tw": "混沌", "cn": "混沌", "en": "Chaos", "color": "#c084fc",
     "kw_tw": ["混沌", "凋零"], "kw_cn": ["混沌", "凋零"], "kw_en": ["Chaos", "Wither"]},

    {"id": "attack", "group": "combat", "tw": "攻擊与近戰", "cn": "攻击与近战", "en": "Attack & Melee", "color": "#f87171",
     "kw_tw": ["攻擊", "近戰", "命中", "武器"], "kw_cn": ["攻击", "近战", "命中", "武器"], "kw_en": ["Attack", "Melee", "Accuracy", "Weapon"]},
    {"id": "proj", "group": "combat", "tw": "投射物", "cn": "投射物", "en": "Projectiles", "color": "#4ade80",
     "kw_tw": ["投射物", "弓", "十字弓", "箭"], "kw_cn": ["投射物", "弓", "十字弓", "弩", "箭"], "kw_en": ["Projectile", "Projectiles", "Bow", "Crossbow"]},
    {"id": "spell", "group": "combat", "tw": "法術", "cn": "法术", "en": "Spells", "color": "#818cf8",
     "kw_tw": ["法術", "施法速度"], "kw_cn": ["法术", "施法速度"], "kw_en": ["Spell", "Spells", "Cast Speed"]},
    {"id": "crit", "group": "combat", "tw": "暴擊", "cn": "暴击", "en": "Critical", "color": "#fbbf24",
     "kw_tw": ["暴擊"], "kw_cn": ["暴击"], "kw_en": ["Critical"]},
    {"id": "minion", "group": "combat", "tw": "召喚物", "cn": "召唤物", "en": "Minions", "color": "#34d399",
     "kw_tw": ["召喚物", "友方", "存在範圍"], "kw_cn": ["召唤物", "友方", "存在范围"], "kw_en": ["Minion", "Minions", "Allies", "Presence"]},
    {"id": "totem_warcry", "group": "combat", "tw": "圖騰与戰吼", "cn": "图腾与战吼", "en": "Totems & Warcries", "color": "#fb923c",
     "kw_tw": ["圖騰", "戰吼", "強化攻擊"], "kw_cn": ["图腾", "战吼", "强化攻击"], "kw_en": ["Totem", "Warcry", "Warcries", "Empowered"]},
    {"id": "trap_shadow", "group": "combat", "tw": "陷阱与暗影", "cn": "陷阱与暗影", "en": "Traps & Stealth", "color": "#2dd4bf",
     "kw_tw": ["陷阱", "匕首", "潛行", "黑暗"], "kw_cn": ["陷阱", "匕首", "潜行", "黑暗"], "kw_en": ["Trap", "Traps", "Dagger", "Stealth", "Darkness"]},
    {"id": "shapeshift", "group": "combat", "tw": "變形与自然", "cn": "变形与自然", "en": "Shapeshift", "color": "#a3e635",
     "kw_tw": ["變形"], "kw_cn": ["变形"], "kw_en": ["Shapeshift"]},

    {"id": "ailment", "group": "special", "tw": "流血与中毒", "cn": "流血与中毒", "en": "Bleed & Poison", "color": "#f43f5e",
     "kw_tw": ["流血", "中毒", "異常狀態", "加劇"], "kw_cn": ["流血", "中毒", "异常状态", "加剧"], "kw_en": ["Bleed", "Bleeding", "Poison", "Ailment", "Aggravate"]},
    {"id": "stun_rage", "group": "special", "tw": "暈眩与盛怒", "cn": "眩晕与盛怒", "en": "Stun & Rage", "color": "#e879f9",
     "kw_tw": ["暈眩", "盛怒", "榮耀", "球"], "kw_cn": ["眩晕", "晕眩", "盛怒", "荣耀", "球"], "kw_en": ["Stun", "Rage", "Glory", "Charge", "Charges"]},
    {"id": "speed_flask", "group": "special", "tw": "速度与藥劑", "cn": "速度与药剂", "en": "Speed & Flasks", "color": "#67e8f9",
     "kw_tw": ["移動速度", "冷卻", "藥劑", "護符"], "kw_cn": ["移动速度", "冷却", "药剂", "护符"], "kw_en": ["Movement Speed", "Cooldown", "Flask", "Charm"]},
    {"id": "jewel", "group": "special", "tw": "珠寶插槽", "cn": "珠宝插槽", "en": "Jewel Sockets", "color": "#58d5e8",
     "kw_tw": ["珠寶插槽"], "kw_cn": ["珠宝插槽"], "kw_en": ["Jewel Socket"]},
    {"id": "keystone", "group": "special", "tw": "關鍵天賦", "cn": "关键天赋", "en": "Keystones", "color": "#f2c14e",
     "kw_tw": [], "kw_cn": [], "kw_en": []},
]


def main(argv=None):
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Rebuild passive tree data from local source snapshots.")
    parser.add_argument("--input-dir", type=Path, required=True, help="directory containing the TW and US JSON files and WebP sprites")
    parser.add_argument("--reference-html", type=Path, required=True, help="bilingual HTML with tree and sprite data")
    parser.add_argument("--output-dir", type=Path, default=root / "src/frontend/assets")
    args = parser.parse_args(argv)
    source_dir = args.input_dir.resolve()
    assets_dir = args.output_dir.resolve()
    if source_dir == assets_dir:
        parser.error("input and output directories must differ")
    for item in [args.reference_html, *(source_dir / name for name in
                 ("passive_10_tw.json", "passive_10_us.json", "skills.webp", "frame.webp"))]:
        if not item.is_file():
            parser.error(f"missing input: {item}")
    to_cn = build_tw_to_cn_converter()

    with open(os.path.join(source_dir, "passive_10_tw.json"), encoding="utf-8") as f:
        tw_raw = json.load(f)
    with open(os.path.join(source_dir, "passive_10_us.json"), encoding="utf-8") as f:
        us_raw = json.load(f)

    # Load reference bilingual HTML sprite URIs & disabled sprite coords + official Simplified Chinese translations
    with open(args.reference_html, encoding="utf-8") as f:
        ref_html = f.read()
    dec = json.JSONDecoder()
    ref_td, _ = dec.raw_decode(ref_html, re.search(r"window\.__TREE_DATA__\s*=\s*\{", ref_html).end() - 1)
    ref_sp, _ = dec.raw_decode(ref_html, re.search(r"window\.__SPRITE_DATA_URIS__\s*=\s*\{", ref_html).end() - 1)

    # Copy live active & frame sprites, and write disabled & groupBg sprites
    assets_dir.mkdir(parents=True, exist_ok=True)
    for fn in ["skills.webp", "frame.webp"]:
        shutil.copyfile(os.path.join(source_dir, fn), os.path.join(assets_dir, fn))
    for sp_key, out_fn in [("skillsDisabled", "skills-disabled.webp"), ("groupBg", "group-background.webp")]:
        b64 = ref_sp[sp_key].split(",", 1)[1]
        with open(os.path.join(assets_dir, out_fn), "wb") as wf:
            wf.write(base64.b64decode(b64))

    coords_normal = tw_raw["sprites"]["normalActive"]["0.5"]["coords"]
    coords_notable = tw_raw["sprites"]["notableActive"]["0.5"]["coords"]
    coords_keystone = tw_raw["sprites"]["keystoneActive"]["0.5"]["coords"]
    raw_frame_coords = tw_raw["sprites"]["frame"]["0.5"]["coords"]
    dis_icon_map = ref_td["sprites"]["disabledIcons"]
    group_bg_map = ref_td["sprites"]["groupBg"]

    # Normalize frame dictionary to [x, y, w, h] lists (unprefixed keys: KeystoneFrameAllocated, etc.)
    frames_out = {}
    for k, c in raw_frame_coords.items():
        short_k = k.split(":", 1)[-1]
        frames_out[short_k] = [c["x"], c["y"], c["w"], c["h"]]
    for k, rect in ref_td["sprites"]["frame"].items():
        short_k = k.split(":", 1)[-1]
        if short_k not in frames_out:
            frames_out[short_k] = rect

    def get_active_icon_rect(icon_path, kind):
        if not icon_path:
            return None
        ic = icon_path.replace("https://cdn.poe2db.tw/image/", "")
        pool = coords_normal
        if kind == "keystone":
            pool = coords_keystone
        elif kind in ("notable", "jewel"):
            pool = coords_notable
        c = pool.get(ic) or coords_notable.get(ic) or coords_normal.get(ic) or coords_keystone.get(ic)
        if not c:
            return None
        return [c["x"], c["y"], c["w"], c["h"]]

    def get_disabled_icon_rect(icon_path, kind):
        if not icon_path:
            return None
        ic = icon_path.replace("https://cdn.poe2db.tw/image/", "")
        if kind in ("small", "normal") and ("normal:" + ic) in dis_icon_map:
            return dis_icon_map["normal:" + ic]
        if kind in ("notable", "jewel") and ("notable:" + ic) in dis_icon_map:
            return dis_icon_map["notable:" + ic]
        if kind == "keystone" and ("keystone:" + ic) in dis_icon_map:
            return dis_icon_map["keystone:" + ic]
        return dis_icon_map.get(ic) or dis_icon_map.get("normal:" + ic) or dis_icon_map.get("notable:" + ic)

    ref_nodes = ref_td.get("nodes", {})
    ref_overrides = ref_td.get("overrides", {})

    def pick_cn_name(ntw, nen, ref_obj):
        if ref_obj and ref_obj.get("nZh") and ref_obj.get("nEn", "").strip().lower() == nen.strip().lower():
            return ref_obj["nZh"]
        return to_cn(ntw)

    def pick_cn_stats(stw, sen, ref_obj):
        if ref_obj and ref_obj.get("sZh") is not None and norm_en_stats(ref_obj.get("sEn", [])) == norm_en_stats(sen):
            return list(ref_obj["sZh"])
        return [to_cn(x) for x in stw]

    tw_nodes = tw_raw["nodes"]
    us_nodes = us_raw["nodes"]
    groups = tw_raw["groups"]

    # Find startNode for each class index
    class_to_start = {}
    for nid, n in tw_nodes.items():
        if "classStartIndex" in n:
            idxs = n["classStartIndex"] if isinstance(n["classStartIndex"], list) else [n["classStartIndex"]]
            for ci in idxs:
                class_to_start[int(ci)] = str(nid)

    # Build skillOverrides dictionary (trilingual + active/disabled icon rects)
    overrides_out = {}
    tw_so = tw_raw.get("skillOverrides", {})
    us_so = us_raw.get("skillOverrides", {})
    for oid, ov_tw in tw_so.items():
        ov_us = us_so.get(oid, ov_tw)
        kind = "notable" if ov_tw.get("isNotable") else ("keystone" if ov_tw.get("isKeystone") else "small")
        ntw = strip_markup(ov_tw.get("name", ""))
        nen = strip_markup(ov_us.get("name", ""))
        stw = strip_list(ov_tw.get("stats", []))
        sen = strip_list(ov_us.get("stats", []))
        ref_ov = ref_overrides.get(str(oid))
        ic_act = get_active_icon_rect(ov_tw.get("icon", ""), kind)
        ic_dis = get_disabled_icon_rect(ov_tw.get("icon", ""), kind)
        rec = {
            "name": {"tw": ntw, "cn": pick_cn_name(ntw, nen, ref_ov), "en": nen},
            "stats": {"tw": stw, "cn": pick_cn_stats(stw, sen, ref_ov), "en": sen},
            "kind": kind,
        }
        if ic_act:
            rec["icon"] = ic_act
        if ic_dis:
            rec["iconDis"] = ic_dis
        overrides_out[str(oid)] = rec

    # Collect main-tree node IDs & released Ascendancy subtrees
    released_base_asc = set()
    for ctw in tw_raw["classes"]:
        for atw in ctw.get("ascendancies", []):
            an_tw = strip_markup(atw.get("name", ""))
            aid = atw.get("id", "")
            if an_tw and an_tw != "WIP" and aid:
                base_aid = aid[:-1] if aid.endswith("b") and aid[:-1] else aid
                released_base_asc.add(aid)
                released_base_asc.add(base_aid)

    actual_asc_names = set(n.get("ascendancyName") for n in tw_nodes.values() if n.get("ascendancyName"))
    released_base_asc = released_base_asc & actual_asc_names

    main_ids = set()
    asc_ids_by_base = {b: [] for b in sorted(released_base_asc)}
    for nid, n in tw_nodes.items():
        if nid == "root":
            continue
        if n.get("isMastery") or n.get("isOnlyImage"):
            continue
        if "x" not in n or "y" not in n:
            continue
        asc_nm = n.get("ascendancyName")
        if asc_nm:
            if asc_nm in asc_ids_by_base:
                asc_ids_by_base[asc_nm].append(str(nid))
            continue
        # Skip disconnected virtual Voices blank jewel slots (Sinister Jewel Socket x5 with no recipe),
        # while keeping #11184 澤洛克之贈 (Zarokh's Gift, anoint-exclusive hidden passive with 3x T4 recipe)
        if n.get("isBlighted") and n.get("isJewelSocket") and not n.get("recipe"):
            continue
        main_ids.add(str(nid))

    # Build Ascendancy nodes & geometry metadata
    asc_nodes_out = {}
    asc_meta_by_base = {}
    for base_aid, nlist in asc_ids_by_base.items():
        xs, ys = [], []
        start_id = ""
        for nid in sorted(nlist, key=lambda s: int(s) if s.isdigit() else 0):
            ntw_obj = tw_nodes[nid]
            nus_obj = us_nodes.get(nid, ntw_obj)
            x = round(float(ntw_obj["x"]), 2)
            y = round(float(ntw_obj["y"]), 2)
            xs.append(x)
            ys.append(y)
            is_asc_start = bool(ntw_obj.get("isAscendancyStart"))
            if is_asc_start:
                start_id = nid
            kind = (
                "asc_start" if is_asc_start
                else "jewel" if ntw_obj.get("isJewelSocket")
                else "keystone" if ntw_obj.get("isKeystone")
                else "notable" if ntw_obj.get("isNotable")
                else "small"
            )
            ntw = strip_markup(ntw_obj.get("name", ""))
            nen = strip_markup(nus_obj.get("name", ""))
            if not is_asc_start and not ntw and not nen:
                continue
            stw = strip_list(ntw_obj.get("stats", []))
            sen = strip_list(nus_obj.get("stats", []))
            ref_n = ref_nodes.get(nid)
            rec = {
                "id": nid,
                "asc": base_aid,
                "x": x,
                "y": y,
                "kind": kind,
                "name": {"tw": ntw, "cn": pick_cn_name(ntw, nen, ref_n), "en": nen},
                "stats": {"tw": stw, "cn": pick_cn_stats(stw, sen, ref_n), "en": sen},
            }
            ic_act = get_active_icon_rect(ntw_obj.get("icon", ""), kind)
            ic_dis = get_disabled_icon_rect(ntw_obj.get("icon", ""), kind)
            if ic_act:
                rec["icon"] = ic_act
            if ic_dis:
                rec["iconDis"] = ic_dis
            if not is_asc_start and not stw and not ntw_obj.get("isJewelSocket") and not ntw_obj.get("isMultipleChoiceOption") and not ntw_obj.get("variantEffects"):
                rec["free"] = True
            uc_asc = ntw_obj.get("unlockConstraint")
            if uc_asc:
                rec["unlock"] = {
                    "asc": str(uc_asc.get("ascendancy") or ""),
                    "nodes": [str(x) for x in (uc_asc.get("nodes") or [])],
                }
                rec["condHidden"] = True
            ve_asc = ntw_obj.get("variantEffects")
            if ve_asc and isinstance(ve_asc, list):
                vlist = [str(e["effect"]) for e in ve_asc if isinstance(e, dict) and e.get("effect")]
                if vlist:
                    rec["variants"] = vlist
            if nid in ("36093", "2714", "56149", "65349"):
                rec["replacedByChoice"] = "635"
                rec["placeholder"] = True
                rec.pop("free", None)
            asc_nodes_out[nid] = rec
        if xs:
            cx = round((min(xs) + max(xs)) / 2.0, 1)
            cy = round((min(ys) + max(ys)) / 2.0, 1)
            max_r = max(math.hypot(x - cx, y - cy) for x, y in zip(xs, ys))
            asc_meta_by_base[base_aid] = {
                "startNodeId": start_id,
                "cx": cx,
                "cy": cy,
                "radius": round(max_r + 360.0, 1),
            }

    # Build main-tree nodes
    nodes_out = {}
    min_x, min_y, max_x, max_y = 1e9, 1e9, -1e9, -1e9
    cat_nodes = {c["id"]: [] for c in CATEGORIES}
    node_cats = {}

    for nid in sorted(main_ids, key=lambda x: int(x) if x.isdigit() else 0):
        ntw_obj = tw_nodes[nid]
        nus_obj = us_nodes.get(nid, ntw_obj)
        x = round(float(ntw_obj["x"]), 2)
        y = round(float(ntw_obj["y"]), 2)
        min_x = min(min_x, x)
        max_x = max(max_x, x)
        min_y = min(min_y, y)
        max_y = max(max_y, y)

        is_start = "classStartIndex" in ntw_obj
        is_ks = bool(ntw_obj.get("isKeystone"))
        is_blighted = bool(ntw_obj.get("isBlighted"))
        is_raw_jewel = bool(ntw_obj.get("isJewelSocket"))
        is_jewel = is_raw_jewel and not is_blighted
        is_notable = bool(ntw_obj.get("isNotable")) or is_blighted
        is_attr = bool(ntw_obj.get("isGenericAttribute"))
        uc_main = ntw_obj.get("unlockConstraint")
        is_oracle = bool(uc_main and uc_main.get("ascendancy") == "Druid1")
        is_cond_hidden = bool(uc_main and not is_oracle)

        if is_start:
            kind = "start"
        elif is_ks:
            kind = "keystone"
        elif is_jewel:
            kind = "jewel"
        elif is_notable:
            kind = "notable"
        else:
            kind = "small"

        ntw = strip_markup(ntw_obj.get("name", ""))
        nen = strip_markup(nus_obj.get("name", ""))
        ref_n = ref_nodes.get(nid)
        ncn = "珠宝插槽" if is_jewel else pick_cn_name(ntw, nen, ref_n)
        if is_jewel:
            ntw = "珠寶插槽"
            nen = "Jewel Socket"
        stw = strip_list(ntw_obj.get("stats", []))
        sen = strip_list(nus_obj.get("stats", []))
        scn = pick_cn_stats(stw, sen, ref_n)
        ftw = strip_list(ntw_obj.get("flavourText", []))
        fen = strip_list(nus_obj.get("flavourText", []))
        fcn = [to_cn(s) for s in ftw]

        icon_act = get_active_icon_rect(ntw_obj.get("icon", ""), "notable" if kind == "jewel" else kind)
        icon_dis = get_disabled_icon_rect(ntw_obj.get("icon", ""), "notable" if kind == "jewel" else kind)

        matched_cats = []
        if not is_start:
            hay_tw = ntw + "\n" + "\n".join(stw)
            hay_en = (nen + "\n" + "\n".join(sen)).lower()
            for c in CATEGORIES:
                cid = c["id"]
                if cid == "keystone":
                    if is_ks:
                        matched_cats.append(cid)
                elif cid == "jewel":
                    if is_jewel:
                        matched_cats.append(cid)
                else:
                    if any(kw in hay_tw for kw in c["kw_tw"]) or any(kw.lower() in hay_en for kw in c["kw_en"]):
                        matched_cats.append(cid)
            for cid in matched_cats:
                cat_nodes[cid].append(nid)
            if matched_cats:
                node_cats[nid] = matched_cats

        rec = {
            "id": nid,
            "x": x,
            "y": y,
            "kind": kind,
            "name": {"tw": ntw, "cn": ncn, "en": nen},
            "stats": {"tw": stw, "cn": scn, "en": sen},
        }
        if ftw or fen:
            rec["flavour"] = {"tw": ftw, "cn": fcn, "en": fen}
        if icon_act:
            rec["icon"] = icon_act
        if icon_dis:
            rec["iconDis"] = icon_dis
        if is_attr:
            rec["attr"] = True
        if uc_main:
            rec["unlock"] = {
                "asc": str(uc_main.get("ascendancy") or ""),
                "nodes": [str(x) for x in (uc_main.get("nodes") or [])],
            }
        if is_oracle:
            rec["oracle"] = True
        if is_cond_hidden:
            rec["condHidden"] = True
        if is_blighted:
            rec["refOnly"] = True
            rec["anoint"] = True
            rec["blighted"] = True
            if is_raw_jewel:
                rec["blightedJewel"] = True
        raw_recipe = ntw_obj.get("recipe") or nus_obj.get("recipe")
        if raw_recipe and isinstance(raw_recipe, list):
            rec["recipe"] = [str(tok) for tok in raw_recipe]
        if is_start:
            rec["startClasses"] = ntw_obj["classStartIndex"] if isinstance(ntw_obj["classStartIndex"], list) else [ntw_obj["classStartIndex"]]

        nodes_out[nid] = rec

    # Assign stable clock-angle socket codes S01..S60 & precompute PoE2 1.0 Legion/Timeless Jewel Keystone coverage
    # PoE2 1.0 Patch: all radius jewels lowered by 30%.
    # Timeless/Legion Jewels (Heroic Tragedy / Undying Hate): raw base 1500 * 0.7 = 1050 -> world 1050 * 1.2 = 1260.0
    LEGION_BASE_RADIUS = 1050
    JEWEL_WORLD_MULT = 1.2
    LEGION_WORLD_RADIUS = LEGION_BASE_RADIUS * JEWEL_WORLD_MULT  # 1260.0

    main_sockets = [n for n in nodes_out.values() if n["kind"] == "jewel" and not n.get("refOnly")]
    main_sockets.sort(key=lambda s: (round(clock_angle(s["x"], s["y"]), 6), round(math.hypot(s["x"], s["y"]), 2)))
    main_keystones = [n for n in nodes_out.values() if n["kind"] == "keystone" and not n.get("refOnly")]

    legion_sockets_out = []
    for idx, sock in enumerate(main_sockets, 1):
        code = f"S{idx:02d}"
        sock["code"] = code
        wrapped = []
        for ks in main_keystones:
            wdist = math.hypot(ks["x"] - sock["x"], ks["y"] - sock["y"])
            if wdist <= LEGION_WORLD_RADIUS:
                bdist = round(wdist / JEWEL_WORLD_MULT, 1)
                wrapped.append({
                    "id": ks["id"],
                    "distWorld": round(wdist, 1),
                    "distBase": bdist,
                })
        wrapped.sort(key=lambda w: w["distWorld"])
        if wrapped:
            sock["legionKeystones"] = wrapped
            legion_sockets_out.append({
                "socketId": sock["id"],
                "code": code,
                "x": sock["x"],
                "y": sock["y"],
                "keystones": wrapped,
            })

    # Helper to compute exact (isArc, ox, oy) for any pair (a, b)
    def pair_key(a, b):
        ia = int(a) if a.isdigit() else hash(a)
        ib = int(b) if b.isdigit() else hash(b)
        return (a, b) if (ia, a) < (ib, b) else (b, a)

    conn_meta = {}
    for nid, n in tw_nodes.items():
        for c in n.get("connections") or []:
            tid = str(c.get("id", c.get("to", "")))
            fid = str(c.get("from", nid))
            if not tid or fid == tid or fid not in tw_nodes or tid not in tw_nodes:
                continue
            pk = pair_key(fid, tid)
            prev = conn_meta.get(pk)
            if prev is None or ("orbitX" in c and "orbitX" not in prev) or (c.get("orbit", 0) != 0 and prev.get("orbit", 0) == 0):
                conn_meta[pk] = c

    def build_segment_tuple(a_id, b_id):
        v = tw_nodes[a_id]
        u = tw_nodes[b_id]
        pk = pair_key(a_id, b_id)
        c = conn_meta.get(pk)
        uca = v.get("unlockConstraint")
        ucb = u.get("unlockConstraint")
        if (uca and uca.get("ascendancy") == "Druid1") or (ucb and ucb.get("ascendancy") == "Druid1"):
            oracle_flag = 1
        elif uca or ucb:
            oracle_flag = 2
        else:
            oracle_flag = 0

        if c and c.get("orbit", 0) != 0 and "orbitX" in c and "orbitY" in c:
            return [a_id, b_id, abs(int(c["orbit"])), round(float(c["orbitX"]), 1), round(float(c["orbitY"]), 1), oracle_flag]

        if v.get("group") is not None and v.get("group") == u.get("group") and v.get("orbit", 0) == u.get("orbit", 0) and v.get("orbit", 0) > 0:
            grp = groups.get(str(v["group"])) or (groups[v["group"]] if isinstance(v["group"], int) and v["group"] < len(groups) else None)
            if grp:
                gx, gy = float(grp["x"]), float(grp["y"])
                a1 = math.atan2(float(v["y"]) - gy, float(v["x"]) - gx)
                a2 = math.atan2(float(u["y"]) - gy, float(u["x"]) - gx)
                diff = ((a2 - a1 + 3.0 * math.pi) % (2.0 * math.pi)) - math.pi
                # Exclude 180-degree diameter chords across an empty cluster center,
                # UNLESS a real allocatable node sits at (gx, gy) (e.g. Group 1296 Notable 62431),
                # where 180-deg same-orbit must sweep as a semicircle spiral!
                if abs(abs(diff) - math.pi) >= 0.02:
                    return [a_id, b_id, int(v["orbit"]), round(gx, 1), round(gy, 1), oracle_flag]
                center_occupied = any(
                    cnid in nodes_out and cnid not in (a_id, b_id) and math.hypot(nodes_out[cnid]["x"] - gx, nodes_out[cnid]["y"] - gy) < 32.0
                    for cnid in (grp.get("nodes") or [])
                )
                if center_occupied:
                    # Choose semicircle direction (CW=+orbit vs CCW=-orbit from a_id to b_id)
                    # that maximizes smooth tangent continuity with connected inner spiral arcs!
                    best_sign = -1
                    for cand_nid, other_nid, sgn_flip in ((a_id, b_id, 1), (b_id, a_id, -1)):
                        cn_obj = tw_nodes[cand_nid]
                        for cc in cn_obj.get("connections") or []:
                            if cc.get("orbit", 0) != 0 and "orbitX" in cc and str(cc.get("to", cc.get("id", ""))) not in (a_id, b_id):
                                cox, coy = float(cc["orbitX"]), float(cc["orbitY"])
                                tid = str(cc.get("to", cc.get("id", "")))
                                if tid in tw_nodes:
                                    tn = tw_nodes[tid]
                                    ca1 = math.atan2(float(cn_obj["y"]) - coy, float(cn_obj["x"]) - cox)
                                    ca2 = math.atan2(float(tn["y"]) - coy, float(tn["x"]) - cox)
                                    cdiff = ((ca2 - ca1 + 3.0 * math.pi) % (2.0 * math.pi)) - math.pi
                                    # Outgoing tangent from cand_nid toward tid:
                                    csign = 1.0 if cdiff > 0 else -1.0
                                    tx_out = -math.sin(ca1) * csign
                                    ty_out = math.cos(ca1) * csign
                                    # Incoming tangent at cand_nid from semicircle (a_id -> b_id with +pi vs -pi):
                                    ang_cand = math.atan2(float(cn_obj["y"]) - gy, float(cn_obj["x"]) - gx)
                                    # If segment sweeps +pi from a_id to b_id, arriving at b_id has tangent (-sin(ang), cos(ang)),
                                    # arriving at a_id (i.e. b_id->a_id) has opposite tangent:
                                    arr_dir = 1.0 if cand_nid == b_id else -1.0
                                    dot_pos = (-math.sin(ang_cand) * arr_dir) * tx_out + (math.cos(ang_cand) * arr_dir) * ty_out
                                    best_sign = 1 if dot_pos >= 0 else -1
                    return [a_id, b_id, best_sign * int(v["orbit"]), round(gx, 1), round(gy, 1), oracle_flag]

        return [a_id, b_id, 0, 0, 0, oracle_flag]

    # Collect raw main-tree undirected pairs, filtering out patched collinear skip-node bug edges
    # (e.g. PoE2 1.0.0c fixed Greatsword wheel Group 528 ghost shortcut #37084 <-> #58815 that skipped 3 blade smalls).
    raw_main_pairs = set()
    for nid in sorted(main_ids, key=lambda x: int(x) if x.isdigit() else 0):
        o = tw_nodes[nid]
        nbrs = set(str(x) for x in (o.get("out") or [])) | set(str(x) for x in (o.get("in") or []))
        for c in o.get("connections") or []:
            tid = str(c.get("id", c.get("to", "")))
            if tid:
                nbrs.add(tid)
        for nb in nbrs:
            if nb in main_ids and nb != nid:
                raw_main_pairs.add(pair_key(nid, nb))

    # Detect and strip collinear straight-line ghost edges that pass directly across >=2 intermediate non-start nodes
    collinear_removed = []
    for pk in sorted(raw_main_pairs):
        a_id, b_id = pk
        na, nb = nodes_out[a_id], nodes_out[b_id]
        if na["kind"] == "start" or nb["kind"] == "start":
            continue
        seg_probe = build_segment_tuple(a_id, b_id)
        if seg_probe[2] != 0:
            continue
        ax, ay, bx, by = na["x"], na["y"], nb["x"], nb["y"]
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy
        if l2 < 1e-3:
            continue
        passed = []
        for mid_id in main_ids:
            if mid_id == a_id or mid_id == b_id:
                continue
            mn = nodes_out[mid_id]
            if mn["kind"] == "start":
                continue
            t = ((mn["x"] - ax) * dx + (mn["y"] - ay) * dy) / l2
            if 0.05 < t < 0.95:
                px, py = ax + t * dx, ay + t * dy
                if math.hypot(mn["x"] - px, mn["y"] - py) < 20.0:
                    passed.append(mid_id)
        if len(passed) >= 2:
            collinear_removed.append((pk, passed))
    for pk, passed in collinear_removed:
        raw_main_pairs.discard(pk)
        print(f"Filtered collinear cross-node bug edge {pk[0]} <-> {pk[1]} (crossed {len(passed)} nodes: {passed})")

    # Build main-tree undirected edges & render segments
    edges_out = []
    segments_out = []
    start_neighbors = {}

    for pk in sorted(raw_main_pairs, key=lambda p: (int(p[0]) if p[0].isdigit() else 0, int(p[1]) if p[1].isdigit() else 0)):
        edges_out.append([pk[0], pk[1]])
        if nodes_out[pk[0]]["kind"] == "start":
            start_neighbors.setdefault(pk[0], []).append(pk[1])
        elif nodes_out[pk[1]]["kind"] == "start":
            start_neighbors.setdefault(pk[1], []).append(pk[0])
        elif not (tw_nodes[pk[0]].get("hideConnection") or tw_nodes[pk[1]].get("hideConnection")):
            segments_out.append(build_segment_tuple(pk[0], pk[1]))

    # Build Ascendancy undirected edges & visible segments (respecting official GGG hideConnection=True)
    asc_id_set = set(asc_nodes_out.keys())
    seen_asc_pairs = set()
    asc_edges_out = []
    asc_segments_out = []
    for nid in sorted(asc_id_set, key=lambda x: int(x) if x.isdigit() else 0):
        o = tw_nodes[nid]
        nbrs = set(str(x) for x in (o.get("out") or [])) | set(str(x) for x in (o.get("in") or []))
        for c in o.get("connections") or []:
            tid = str(c.get("id", c.get("to", "")))
            if tid:
                nbrs.add(tid)
        for nb in sorted(nbrs, key=lambda x: int(x) if x.isdigit() else 0):
            if nb not in asc_id_set or nb == nid:
                continue
            if asc_nodes_out[nid]["asc"] != asc_nodes_out[nb]["asc"]:
                continue
            pk = pair_key(nid, nb)
            if pk in seen_asc_pairs:
                continue
            seen_asc_pairs.add(pk)
            asc_edges_out.append([pk[0], pk[1], asc_nodes_out[nid]["asc"]])
            if tw_nodes[pk[0]].get("hideConnection") or tw_nodes[pk[1]].get("hideConnection"):
                continue
            seg = build_segment_tuple(pk[0], pk[1])
            seg[5] = asc_nodes_out[nid]["asc"]
            asc_segments_out.append(seg)

    # Build playable classes order: 10 official 1.0 classes first, then 2 WIP classes
    playable_order = [7, 1, 2, 8, 3, 9, 4, 10, 6, 11, 0, 5]
    wip_set = {0, 5}
    classes_out = []
    for ci in playable_order:
        ctw = tw_raw["classes"][ci]
        cus = us_raw["classes"][ci]
        ntw = strip_markup(ctw.get("name", ""))
        nen = strip_markup(cus.get("name", ""))
        ncn = to_cn(ntw)
        raw_pairs = ctw.get("overridePairs") or {}
        pairs = {str(k): str(v) for k, v in raw_pairs.items()} if isinstance(raw_pairs, dict) else {}

        sn_id = class_to_start.get(ci, "")
        sn_obj = nodes_out.get(sn_id, {"x": 0.0, "y": 0.0})
        entries = sorted(start_neighbors.get(sn_id, []), key=lambda x: int(x) if x.isdigit() else 0)

        asc_list = []
        for atw, aus in zip(ctw.get("ascendancies", []), cus.get("ascendancies", [])):
            an_tw = strip_markup(atw.get("name", ""))
            an_en = strip_markup(aus.get("name", ""))
            aid = atw.get("id", "")
            if an_tw and an_tw != "WIP" and aid:
                base_aid = aid if aid in asc_meta_by_base else (aid[:-1] if aid.endswith("b") and aid[:-1] in asc_meta_by_base else "")
                meta = asc_meta_by_base.get(base_aid, {"startNodeId": "", "cx": 0.0, "cy": 0.0, "radius": 1600.0})
                raw_apairs = atw.get("overridePairs") or {}
                apairs = {str(k): str(v) for k, v in raw_apairs.items()} if isinstance(raw_apairs, dict) else {}
                asc_rec = {
                    "id": aid,
                    "baseAscId": base_aid,
                    "tw": an_tw,
                    "cn": to_cn(an_tw),
                    "en": an_en,
                    "startNodeId": meta["startNodeId"],
                    "cx": meta["cx"],
                    "cy": meta["cy"],
                    "radius": meta["radius"],
                }
                if apairs:
                    asc_rec["overrides"] = apairs
                asc_list.append(asc_rec)

        classes_out.append({
            "id": ci,
            "wip": ci in wip_set,
            "startNode": sn_id,
            "startX": sn_obj["x"],
            "startY": sn_obj["y"],
            "entryIds": entries,
            "name": {"tw": ntw, "cn": ncn, "en": nen},
            "base": [ctw.get("base_str", 0), ctw.get("base_dex", 0), ctw.get("base_int", 0)],
            "overrides": pairs,
            "ascendancies": asc_list,
        })

    attribute_options = [
        {
            "id": "str",
            "overrideId": "26297",
            "name": {"tw": "+5 力量", "cn": "+5 力量", "en": "+5 to Strength"},
            "stat": {"tw": "+5 力量", "cn": "+5 力量", "en": "+5 to Strength"},
            "color": "#e66a5c",
            "icon": overrides_out.get("26297", {}).get("icon"),
        },
        {
            "id": "dex",
            "overrideId": "14927",
            "name": {"tw": "+5 敏捷", "cn": "+5 敏捷", "en": "+5 to Dexterity"},
            "stat": {"tw": "+5 敏捷", "cn": "+5 敏捷", "en": "+5 to Dexterity"},
            "color": "#5cd68d",
            "icon": overrides_out.get("14927", {}).get("icon"),
        },
        {
            "id": "int",
            "overrideId": "57022",
            "name": {"tw": "+5 智慧", "cn": "+5 智慧", "en": "+5 to Intelligence"},
            "stat": {"tw": "+5 智慧", "cn": "+5 智慧", "en": "+5 to Intelligence"},
            "color": "#69a8ff",
            "icon": overrides_out.get("57022", {}).get("icon"),
        },
    ]

    categories_out = []
    for c in CATEGORIES:
        categories_out.append({
            "id": c["id"],
            "group": c["group"],
            "name": {"tw": c["tw"], "cn": c["cn"], "en": c["en"]},
            "color": c["color"],
            "keywords": {"tw": c["kw_tw"], "cn": c["kw_cn"], "en": c["kw_en"]},
            "count": len(cat_nodes[c["id"]]),
        })

    jewel_config = {
        "worldMult": JEWEL_WORLD_MULT,
        "patchReduction": 0.7,
        "legionBaseRadius": LEGION_BASE_RADIUS,
        "legionWorldRadius": LEGION_WORLD_RADIUS,
        "legionJewels": [
            {
                "id": "heroic_tragedy",
                "name": {"tw": "英雄悲劇", "cn": "英雄的悲歌", "en": "Heroic Tragedy"},
                "faction": {"tw": "卡爾葛 (Vorana / Medved / Olroth)", "cn": "卡古兰 (沃拉娜 / 梅德韦德 / 奥尔罗斯)", "en": "Kalguur (Vorana / Medved / Olroth)"},
                "baseRadius": 1050,
            },
            {
                "id": "undying_hate",
                "name": {"tw": "不朽恨意", "cn": "不朽之恨", "en": "Undying Hate"},
                "faction": {"tw": "深淵族 (Amanamu / Ulaman / Kurgal / Tecrod / Kulemak)", "cn": "深渊族 (阿玛纳姆 / 乌拉曼 / 库尔加尔 / 特克罗德 / 库勒马克)", "en": "Abyssals (Amanamu / Ulaman / Kurgal / Tecrod / Kulemak)"},
                "baseRadius": 1050,
            },
        ],
        "legionSockets": legion_sockets_out,
    }

    anoint_emotions = {
        "DilutedLiquidIre": {"rank": 1, "tier": 1, "color": "#9ca3af", "tw": "稀釋的液態憤怒", "cn": "稀释的液化愤怒", "en": "Diluted Liquid Ire", "short": {"tw": "憤怒", "cn": "愤怒", "en": "Ire"}},
        "DilutedLiquidGuilt": {"rank": 2, "tier": 1, "color": "#9ca3af", "tw": "稀釋的液態罪惡", "cn": "稀释的液化内疚", "en": "Diluted Liquid Guilt", "short": {"tw": "罪惡", "cn": "内疚", "en": "Guilt"}},
        "DilutedLiquidGreed": {"rank": 3, "tier": 1, "color": "#a8a29e", "tw": "稀釋的液態貪婪", "cn": "稀释的液化贪婪", "en": "Diluted Liquid Greed", "short": {"tw": "貪婪", "cn": "贪婪", "en": "Greed"}},
        "LiquidParanoia": {"rank": 4, "tier": 2, "color": "#60a5fa", "tw": "液態偏執", "cn": "液化偏执", "en": "Liquid Paranoia", "short": {"tw": "偏執", "cn": "偏执", "en": "Paranoia"}},
        "LiquidEnvy": {"rank": 5, "tier": 2, "color": "#34d399", "tw": "液態忌妒", "cn": "液化嫉妒", "en": "Liquid Envy", "short": {"tw": "忌妒", "cn": "嫉妒", "en": "Envy"}},
        "LiquidDisgust": {"rank": 6, "tier": 2, "color": "#a3e635", "tw": "液態厭惡", "cn": "液化憎恶", "en": "Liquid Disgust", "short": {"tw": "厭惡", "cn": "憎恶", "en": "Disgust"}},
        "LiquidDespair": {"rank": 7, "tier": 2, "color": "#818cf8", "tw": "液態絕望", "cn": "液化绝望", "en": "Liquid Despair", "short": {"tw": "絕望", "cn": "绝望", "en": "Despair"}},
        "ConcentratedLiquidFear": {"rank": 8, "tier": 3, "color": "#c084fc", "tw": "濃縮液態恐懼", "cn": "浓缩的液化恐惧", "en": "Concentrated Liquid Fear", "short": {"tw": "恐懼", "cn": "恐惧", "en": "Fear"}},
        "ConcentratedLiquidSuffering": {"rank": 9, "tier": 3, "color": "#fb923c", "tw": "濃縮液態苦難", "cn": "浓缩的液化痛苦", "en": "Concentrated Liquid Suffering", "short": {"tw": "苦難", "cn": "痛苦", "en": "Suffering"}},
        "ConcentratedLiquidIsolation": {"rank": 10, "tier": 3, "color": "#f472b6", "tw": "濃縮液態孤立", "cn": "浓缩的液化孤独", "en": "Concentrated Liquid Isolation", "short": {"tw": "孤立", "cn": "孤独", "en": "Isolation"}},
        "PotentLiquidContempt": {"rank": 11, "tier": 4, "color": "#facc15", "tw": "增幅液態怨恨", "cn": "强效的液化轻蔑", "en": "Potent Liquid Contempt", "short": {"tw": "怨恨", "cn": "轻蔑", "en": "Contempt"}},
        "PotentLiquidFerocity": {"rank": 12, "tier": 4, "color": "#f87171", "tw": "增幅液態蔑視", "cn": "强效的液化凶残", "en": "Potent Liquid Ferocity", "short": {"tw": "蔑視", "cn": "凶残", "en": "Ferocity"}},
        "PotentLiquidMelancholy": {"rank": 13, "tier": 4, "color": "#38bdf8", "tw": "增幅液態憂鬱", "cn": "强效的液化悲哀", "en": "Potent Liquid Melancholy", "short": {"tw": "憂鬱", "cn": "悲哀", "en": "Melancholy"}},
    }

    # Build structured Hidden / Conditional Passives Catalog (PoE2 1.0)
    asc_to_class_id = {}
    for c_entry in classes_out:
        for a_entry in c_entry.get("ascendancies", []):
            asc_to_class_id[a_entry["id"]] = c_entry["id"]
            if a_entry.get("baseAscId"):
                asc_to_class_id.setdefault(a_entry["baseAscId"], c_entry["id"])

    cond_by_key = {}
    for nid, nrec in nodes_out.items():
        if not nrec.get("condHidden"):
            continue
        gates = tuple(nrec["unlock"]["nodes"])
        cond_by_key.setdefault(gates, []).append(nid)

    main_hidden_clusters = []
    for gates, member_ids in cond_by_key.items():
        member_ids_sorted = sorted(
            member_ids,
            key=lambda x: (0 if nodes_out[x]["kind"] in ("keystone", "notable") else 1, int(x) if x.isdigit() else 0),
        )
        notable_id = member_ids_sorted[0]
        chain_from = ""
        for g in gates:
            if g in nodes_out and nodes_out[g].get("condHidden"):
                chain_from = g
                break
        main_hidden_clusters.append({
            "notableId": notable_id,
            "nodeIds": member_ids_sorted,
            "gateIds": list(gates),
            "chainFrom": chain_from,
            "x": nodes_out[notable_id]["x"],
            "y": nodes_out[notable_id]["y"],
        })
    main_hidden_clusters.sort(
        key=lambda c: (1 if c["chainFrom"] else 0, round(clock_angle(c["x"], c["y"]), 4))
    )
    # Keep Stage 2 (#49819 沉默誡律) immediately right after Stage 1 (#10451 兄弟會的教誨)!
    ordered_main_clusters = []
    chained_map = {}
    for c in main_hidden_clusters:
        if c["chainFrom"]:
            chained_map.setdefault(c["chainFrom"], []).append(c)
    for c in main_hidden_clusters:
        if c["chainFrom"]:
            continue
        ordered_main_clusters.append(c)
        for ch in chained_map.get(c["notableId"], []):
            ordered_main_clusters.append(ch)

    oracle_all_ids = [nid for nid, nrec in nodes_out.items() if nrec.get("oracle")]
    oracle_notable_ids = sorted(
        [nid for nid in oracle_all_ids if nodes_out[nid]["kind"] in ("keystone", "notable")],
        key=lambda x: round(clock_angle(nodes_out[x]["x"], nodes_out[x]["y"]), 4),
    )

    blighted_ids = sorted(
        [nid for nid, nrec in nodes_out.items() if nrec.get("blighted")],
        key=lambda x: (0 if nodes_out[x].get("blightedJewel") else 1, round(clock_angle(nodes_out[x]["x"], nodes_out[x]["y"]), 4)),
    )

    hidden_catalog = {
        "mainClusters": ordered_main_clusters,
        "oracle": {
            "classId": asc_to_class_id.get("Druid1", 11),
            "ascId": "Druid1",
            "gateNodeId": "5571",
            "totalNodes": len(oracle_all_ids),
            "notableIds": oracle_notable_ids,
        },
        "ascClusters": [
            {
                "type": "multi_gate",
                "classId": asc_to_class_id.get("Huntress2", 2),
                "ascId": "Huntress2",
                "notableId": "28254",
                "gateIds": ["41401", "62743", "46070"],
            },
            {
                "type": "warband_choice",
                "classId": asc_to_class_id.get("Duelist1", 4),
                "ascId": "Duelist1",
                "choiceNodeId": "635",
                "placeholderIds": ["36093", "2714", "56149", "65349"],
                "variants": [
                    {"effectId": "19007", "nodeIds": ["52449", "15479", "29066", "15234"]},
                    {"effectId": "19993", "nodeIds": ["40578", "26959", "54987", "38214"]},
                    {"effectId": "20051", "nodeIds": ["2349", "5252", "9029", "62321"]},
                ],
            },
        ],
        "blightedIds": blighted_ids,
    }

    bundle = {
        "version": "1.0",
        "gameVersion": "PoE2 1.0.0 (Conquerors of Wraeclast)",
        "maxPoints": 123,
        "maxAscPoints": 8,
        "bounds": [math.floor(min_x - 600), math.floor(min_y - 600), math.ceil(max_x + 600), math.ceil(max_y + 600)],
        "frames": frames_out,
        "groupBg": group_bg_map,
        "attributeOptions": attribute_options,
        "anointEmotions": anoint_emotions,
        "hiddenCatalog": hidden_catalog,
        "classes": classes_out,
        "overrides": overrides_out,
        "categories": categories_out,
        "nodeCategories": node_cats,
        "jewelConfig": jewel_config,
        "nodes": nodes_out,
        "edges": edges_out,
        "segments": segments_out,
        "ascNodes": asc_nodes_out,
        "ascEdges": asc_edges_out,
        "ascSegments": asc_segments_out,
    }

    out_json = os.path.join(assets_dir, "tree_1_0.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))

    sz = os.path.getsize(out_json)
    arc_cnt = sum(1 for s in segments_out if s[2] != 0)
    anoint_cnt = sum(1 for n in nodes_out.values() if n.get("recipe"))
    print(f"Wrote {out_json}: {sz} bytes ({sz/1024/1024:.2f} MB)")
    print(f"Main Nodes: {len(nodes_out)}, Sockets: {len(main_sockets)}, Keystones: {len(main_keystones)}, Anointable Notables: {anoint_cnt}, Legion-Keystone Sockets: {len(legion_sockets_out)}")
    print(f"Hidden Catalog: MainConditionalClusters={len(ordered_main_clusters)} ({sum(len(c['nodeIds']) for c in ordered_main_clusters)} nodes), Oracle={len(oracle_all_ids)} ({len(oracle_notable_ids)} notables), Blighted={len(blighted_ids)}")
    print(f"Main Edges: {len(edges_out)}, Main Segments: {len(segments_out)} (curved={arc_cnt}, straight={len(segments_out)-arc_cnt})")
    print(f"Ascendancy Islands: {len(asc_meta_by_base)}, Asc Nodes: {len(asc_nodes_out)}, Asc Segments: {len(asc_segments_out)}")
    for fn in ["skills.webp", "skills-disabled.webp", "frame.webp", "group-background.webp"]:
        fp = os.path.join(assets_dir, fn)
        print(f"  Asset {fn:24s}: {os.path.getsize(fp):8d} bytes")


if __name__ == "__main__":
    main()
