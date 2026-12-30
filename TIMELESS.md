# PoE2 1.0 军团珠宝

在「军团珠宝 · 种子」里输入英雄悲劇、S05、6790。六个大点会显示在左侧，金圈标出覆盖范围，悬停大点可对照原效果和新效果。切换到「基石孔位」可以查看原有的覆盖列表。预览不会修改加点或将珠宝写进导出码。

「目标反查」按指定孔或全部 60 个孔查找。每个目标单独要求最低命中次数，命中总数降序，同分按插槽节点 ID 和种子升序，最多显示 100 条。结果涵盖范围内可用的基础大点，未要求当前角色已经点出。涂油专属点只在单查中展示。反查不评估路径开销、DPS、EHP、基石、貢禮或亵渎覆盖。

## 数据和核验

* 树版本 1_0。S05 对应 21984，底层 68 行插槽表中从零起算的索引为 20。只有 60 个普通插槽用于查询。范围按这版树的世界坐标 1260 计算，排除不祥珠宝插槽。
* [社区说明](https://github.com/FrZRyZe/poe2-timeless-jewels)与 [PoB2 #3195](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/issues/3195) 用于核对计算步骤、游戏权重和样例。JavaScript 根据算法说明独立编写。未使用第三方计算器源码或 Solved Exile 文件。
* [PoB2 #3194](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/pull/3194) 固定提交 1a9ef1c4e23e980e0373954262e57c0fb64362bd 提供校验基准。原始插槽顺序来自 TreeData/1_0/tree.lua。路径 src/frontend/js/timeless_data.js 保留 PoB 的 MIT 声明。基础种子查询独立计算。收益排序使用内嵌 PoB2 数据。
* 珠宝、大点名称和效果核对 [英雄悲劇](https://poe2db.tw/tw/Heroic_Tragedy)与[不朽恨意](https://poe2db.tw/tw/Undying_Hate)的繁、简、英文页面。游戏文本和资产归 Grinding Gear Games 所有。This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
* 运行 node tools/verify_timeless.cjs <PoB2 的 src/Data/TimelessJewelData 目录> 验证两个基准文件的 SHA-256、每孔大点集合和全部 24,250,000 项基础大点替换。校验针对固定版本的模拟结果，不代表游戏实测。换树、改权重或修改插槽行顺序时须重新校验。

## 亵渎与收益

选择「亵渎与收益」后可指定目标与亵渎落点。按命中数搜索无需角色。按 DPS 或 EHP 排序需要完整 PoB2 导入码或 XML，限当前角色已分配的孔，保留原装备和技能配置。若已有军团珠宝则使用原孔。撤销或换档后请核对输入框。

网页在浏览器内计算。桌面版可通过 POE2_POB_BRIDGE_DIR 指定安装军团模块的本地桥接目录。桥接路径由本机设置，查询不能指定要运行的程序。
