/* PoE2 1.0.1 single-target Squire Impale + Bleed pure-JS event resolver.
 * Ported directly from tools/poe-kit/pob-bridge/pob_squire_events.py and
 * tools/poe-kit/pob-bridge/pob_impale_events.py.
 *
 * Boundaries:
 * - No DOM, no eval/Function, no network, no external dependencies.
 * - Exposes only globalThis.SquireCombat.resolve(model, events).
 * - Never infers weapon-set rotation, combined hits, AI behavior, or DPS.
 */
(function (root) {
  "use strict";

  // PoE2 1.0.1 Data/Misc.lua: BleedingHitDamagePercentPerMinute,
  // BaseBleedingDuration (non-player), BloodstainedMultiplierWhenMovingOrBleedingAggravated.
  const BLEED_RATE = 1800 / 6000;
  const DURATION = 8;
  const MOVING = 2;

  const DEFAULT_STORED_RATIO = 0.3;
  const DEFAULT_LIMIT = 20;
  const DEFAULT_RECOVERY_SECONDS = 4;
  const POISON_EXPLOSION_RATIO = 0.2;

  const MIN_EVENTS = 1;
  const MAX_RESOLVE_EVENTS = 256;
  const MAX_SIMULATE_EVENTS = 100000;
  const MAX_LIMIT = 10000;
  const MAX_STACKS_PER_EVENT = 10000;
  const MAX_PHYSICAL = 1e15;
  const MAX_STORED_RATIO = 100;
  const MAX_RECOVERY_SECONDS = 1e6;

  const EVENT_FIELDS = [
    "separate_hit",
    "skill",
    "hand",
    "physical",
    "hit",
    "poisoned",
    "ambushing",
    "moving",
    "aggravated",
    "other_can_impale",
  ];
  const EVENT_FIELD_SET = new Set(EVENT_FIELDS);
  const EVENT_BOOL_FIELDS = [
    "separate_hit",
    "hit",
    "poisoned",
    "ambushing",
    "moving",
    "aggravated",
    "other_can_impale",
  ];
  const REQUIRED_SIMULATE_KEYS = [
    "physical",
    "attack",
    "can_impale",
    "stacks",
    "hit",
  ];
  const SUPPORTED_TERM_CODES = new Set([
    "weapon_hit_impale_stacks",
    "weapon_ambush_hit_inflict_bleeding",
    "impale_extract_life_recovery",
    "impale_extract_disable_enemy_life_recovery",
  ]);
  const ALLOWED_HANDS = new Set(["Weapon 1", "Weapon 2"]);
  const ALLOWED_SKILL_STATES = new Set(["gear_unverified", "modeled"]);

  const SCOPE =
    "One target, separate immediate attacks. Each Ambush requires its own stealth break. " +
    "No combined hits. Recovery and denial treated as global on the extractor. " +
    "No expiry between hits. No other procs, conversion, magnitude modifiers or enemy mitigation. " +
    "Only the strongest active bleed counts. Aggravated applies to the newly inflicted bleed only. " +
    "Inclusion of extracted physical in bleed is a separate hypothesis. No AI rotation or DPS.";

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isPlainObject(value) {
    return (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.prototype.toString.call(value) === "[object Object]"
    );
  }

  function isPythonTruthy(value) {
    if (!value) {
      return false;
    }
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    if (isPlainObject(value)) {
      return Object.keys(value).length > 0;
    }
    return true;
  }

  function cleanZero(value) {
    return value === 0 ? 0 : value;
  }

  function validateBool(value, label) {
    if (typeof value !== "boolean") {
      throw new TypeError(label + " 必须为明确的布尔值");
    }
    return value;
  }

  function validateInt(value, label, minValue, maxValue) {
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      throw new TypeError(label + " 必须为安全整数（禁止布尔值、字符串或小数）");
    }
    if (value < minValue || value > maxValue) {
      throw new RangeError(
        label + " 必须在 " + minValue + " 到 " + maxValue + " 之间，当前为 " + value
      );
    }
    return cleanZero(value);
  }

  function validateFiniteNumber(value, label, options) {
    if (typeof value !== "number") {
      throw new TypeError(label + " 必须为有限数值（禁止布尔值或非数字类型）");
    }
    if (!Number.isFinite(value)) {
      throw new RangeError(label + " 必须为有限数值，当前为 " + String(value));
    }
    if (options.strictlyPositive && value <= 0) {
      throw new RangeError(label + " 必须大于 0，当前为 " + value);
    }
    if (options.minValue !== undefined && value < options.minValue) {
      throw new RangeError(label + " 不能小于 " + options.minValue + "，当前为 " + value);
    }
    if (options.maxValue !== undefined && value > options.maxValue) {
      throw new RangeError(label + " 不能大于 " + options.maxValue + "，当前为 " + value);
    }
    return cleanZero(value);
  }

  // Max-heap for O(log N) strongest Impale stack extraction.
  function heapPush(heap, value) {
    heap.push(value);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (heap[parent] >= heap[idx]) {
        break;
      }
      const tmp = heap[parent];
      heap[parent] = heap[idx];
      heap[idx] = tmp;
      idx = parent;
    }
  }

  function heapPop(heap) {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const len = heap.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let largest = idx;
        if (left < len && heap[left] > heap[largest]) {
          largest = left;
        }
        if (right < len && heap[right] > heap[largest]) {
          largest = right;
        }
        if (largest === idx) {
          break;
        }
        const tmp = heap[idx];
        heap[idx] = heap[largest];
        heap[largest] = tmp;
        idx = largest;
      }
    }
    return top;
  }

  function parseImpaleEvent(event, index) {
    if (!isPlainObject(event)) {
      throw new TypeError("第 " + index + " 条穿刺事件必须为对象");
    }

    const missing = [];
    for (let i = 0; i < REQUIRED_SIMULATE_KEYS.length; i += 1) {
      const key = REQUIRED_SIMULATE_KEYS[i];
      if (!hasOwn(event, key)) {
        missing.push(key);
      }
    }
    if (missing.length > 0) {
      throw new Error("第 " + index + " 条穿刺事件缺少必需字段: " + missing.join(", "));
    }

    const prefix = "第 " + index + " 条事件的 ";
    const physical = validateFiniteNumber(event.physical, prefix + "physical", {
      minValue: 0,
      maxValue: MAX_PHYSICAL,
    });
    const attack = validateBool(event.attack, prefix + "attack");
    const canImpale = validateBool(event.can_impale, prefix + "can_impale");
    const stacks = validateInt(event.stacks, prefix + "stacks", 0, MAX_STACKS_PER_EVENT);
    const hit = validateBool(event.hit, prefix + "hit");

    if (!canImpale && stacks !== 0) {
      throw new RangeError(
        prefix + "can_impale 为 false 时 stacks 必须为 0，当前为 " + stacks
      );
    }

    const poisoned = hasOwn(event, "poisoned")
      ? validateBool(event.poisoned, prefix + "poisoned")
      : false;
    const recoveryPct = hasOwn(event, "recovery_pct")
      ? validateFiniteNumber(event.recovery_pct, prefix + "recovery_pct", {
          minValue: 0,
          maxValue: 100,
        })
      : 0;
    const recoverySeconds = hasOwn(event, "recovery_seconds")
      ? validateFiniteNumber(event.recovery_seconds, prefix + "recovery_seconds", {
          strictlyPositive: true,
          maxValue: MAX_RECOVERY_SECONDS,
        })
      : DEFAULT_RECOVERY_SECONDS;
    const denyRecovery = hasOwn(event, "deny_recovery")
      ? validateBool(event.deny_recovery, prefix + "deny_recovery")
      : false;

    return {
      physical: physical,
      attack: attack,
      canImpale: canImpale,
      stacks: stacks,
      hit: hit,
      poisoned: poisoned,
      recoveryPct: recoveryPct,
      recoverySeconds: recoverySeconds,
      denyRecovery: denyRecovery,
    };
  }

  function simulate(events, storedRatio, limit) {
    const ratio = validateFiniteNumber(
      storedRatio === undefined ? DEFAULT_STORED_RATIO : storedRatio,
      "stored_ratio",
      { minValue: 0, maxValue: MAX_STORED_RATIO }
    );
    const maxStacks = validateInt(
      limit === undefined ? DEFAULT_LIMIT : limit,
      "limit",
      1,
      MAX_LIMIT
    );

    if (!Array.isArray(events)) {
      throw new TypeError("穿刺模拟事件序列必须为数组");
    }
    if (events.length > MAX_SIMULATE_EVENTS) {
      throw new RangeError("事件数量超过上限 " + MAX_SIMULATE_EVENTS);
    }

    const impaleHeap = [];
    let enemyRecoveryBlocked = false;
    const results = [];

    for (let index = 0; index < events.length; index += 1) {
      const ev = parseImpaleEvent(events[index], index);

      const before = impaleHeap.length;
      let extracted = 0;
      let storedEach = 0;
      let explosion = 0;
      let recoveryTotal = 0;
      let stepRecoverySeconds = 0;

      if (ev.hit) {
        if (ev.canImpale) {
          // 施加穿刺的手不得拔出已有穿刺层数。
          if (ev.stacks > 0) {
            if (before + ev.stacks > maxStacks) {
              throw new RangeError(
                "第 " +
                  index +
                  " 条事件会使穿刺层数从 " +
                  before +
                  " 增至 " +
                  (before + ev.stacks) +
                  "，超过上限 " +
                  maxStacks +
                  "；溢出替换策略未经验证，禁止猜测"
              );
            }
            storedEach = cleanZero(ev.physical * ratio);
            if (!Number.isFinite(storedEach)) {
              throw new RangeError("第 " + index + " 条事件计算出的 stored_each 非有限值");
            }
            for (let s = 0; s < ev.stacks; s += 1) {
              heapPush(impaleHeap, storedEach);
            }
          }
        } else if (ev.attack && impaleHeap.length > 0) {
          extracted = cleanZero(heapPop(impaleHeap));
          if (ev.poisoned) {
            explosion = cleanZero(extracted * POISON_EXPLOSION_RATIO);
            if (!Number.isFinite(explosion)) {
              throw new RangeError("第 " + index + " 条事件计算出的 explosion 非有限值");
            }
          }
          if (ev.recoveryPct > 0 && extracted > 0) {
            recoveryTotal = cleanZero(extracted * (ev.recoveryPct / 100));
            if (!Number.isFinite(recoveryTotal)) {
              throw new RangeError("第 " + index + " 条事件计算出的 recovery_total 非有限值");
            }
            if (recoveryTotal > 0) {
              stepRecoverySeconds = ev.recoverySeconds;
            }
          }
          if (ev.denyRecovery) {
            enemyRecoveryBlocked = true;
          }
        }
      }

      const after = impaleHeap.length;
      results.push({
        before: before,
        after: after,
        extracted: extracted,
        stored_each: storedEach,
        explosion: explosion,
        recovery_total: recoveryTotal,
        recovery_seconds: stepRecoverySeconds,
        enemy_recovery_blocked: enemyRecoveryBlocked,
      });
    }

    return results;
  }

  function resolve(model, events) {
    if (!Array.isArray(events) || events.length < MIN_EVENTS || events.length > MAX_RESOLVE_EVENTS) {
      throw new RangeError("事件列表必须为包含 1 到 256 条有序直接攻击事件的数组");
    }

    if (!isPlainObject(model)) {
      throw new TypeError("模型配置 model 必须为对象");
    }

    if (
      model.gear_status !== "ready" ||
      !isPythonTruthy(model.panel) ||
      !isPlainObject(model.gear) ||
      !hasOwn(model.gear, "Weapon 1") ||
      !hasOwn(model.gear, "Weapon 2")
    ) {
      throw new Error("需要已校验的双持配装（Weapon 1 与 Weapon 2）及静态面板数据");
    }

    const terms = hasOwn(model, "terms") ? model.terms : [];
    if (!Array.isArray(terms)) {
      throw new TypeError("模型词条 terms 必须为数组");
    }

    const stacks = new Map();
    const bleed = new Set();
    let hasRecovery = false;
    let recovery = 0;
    let seconds = DEFAULT_RECOVERY_SECONDS;
    let block = false;

    for (let i = 0; i < terms.length; i += 1) {
      const term = terms[i];
      if (!isPlainObject(term)) {
        throw new TypeError("第 " + i + " 条装备词条必须为对象");
      }
      if (term.recognized !== true) {
        throw new Error("存在未识别的装备词条（第 " + i + " 条）");
      }
      if (!hasOwn(term, "slot") || !hasOwn(term, "code") || typeof term.code !== "string") {
        throw new TypeError("第 " + i + " 条装备词条缺少有效的 slot 或 code");
      }

      const slot = term.slot;
      const code = term.code;
      if (code === "weapon_hit_impale_stacks") {
        if (typeof slot !== "string") {
          throw new TypeError("第 " + i + " 条穿刺词条的 slot 必须为字符串");
        }
        if (stacks.has(slot)) {
          throw new Error("武器槽位 " + slot + " 存在重复的穿刺层数来源");
        }
        if (typeof term.value !== "number" || !Number.isSafeInteger(term.value) || term.value <= 0) {
          throw new RangeError("穿刺层数必须为正整数");
        }
        stacks.set(slot, term.value);
      } else if (code === "weapon_ambush_hit_inflict_bleeding") {
        if (typeof slot !== "string") {
          throw new TypeError("第 " + i + " 条埋伏流血词条的 slot 必须为字符串");
        }
        bleed.add(slot);
      } else if (code === "impale_extract_life_recovery") {
        if (hasRecovery) {
          throw new Error("存在重复的穿刺拔出生命回复词条");
        }
        recovery = validateFiniteNumber(term.value, "穿刺拔出生命回复比例", {
          minValue: 0,
          maxValue: 100,
        });
        seconds = validateFiniteNumber(term.seconds, "穿刺拔出生命回复持续时间", {
          strictlyPositive: true,
          maxValue: MAX_RECOVERY_SECONDS,
        });
        hasRecovery = true;
      } else if (code === "impale_extract_disable_enemy_life_recovery") {
        block = true;
      }
    }

    if (stacks.size === 0 && bleed.size === 0) {
      throw new Error("未找到受支持的武器触发词条（至少需要穿刺或埋伏流血词条）");
    }

    if (!Array.isArray(model.skills)) {
      throw new TypeError("模型技能列表 skills 必须为数组");
    }

    const steps = [];
    for (let index = 0; index < events.length; index += 1) {
      const event = events[index];
      if (!isPlainObject(event)) {
        throw new TypeError("第 " + index + " 条事件必须为对象");
      }

      const missing = [];
      for (let f = 0; f < EVENT_FIELDS.length; f += 1) {
        const key = EVENT_FIELDS[f];
        if (!hasOwn(event, key)) {
          missing.push(key);
        }
      }
      const extra = [];
      const eventKeys = Object.keys(event);
      for (let k = 0; k < eventKeys.length; k += 1) {
        const key = eventKeys[k];
        if (!EVENT_FIELD_SET.has(key)) {
          extra.push(key);
        }
      }
      if (missing.length > 0 || extra.length > 0) {
        const parts = [];
        if (missing.length > 0) {
          parts.push("缺少字段: " + missing.join(", "));
        }
        if (extra.length > 0) {
          parts.push("包含额外字段: " + extra.join(", "));
        }
        throw new Error("第 " + index + " 条事件字段不匹配（" + parts.join("；") + "）");
      }

      for (let b = 0; b < EVENT_BOOL_FIELDS.length; b += 1) {
        const boolKey = EVENT_BOOL_FIELDS[b];
        validateBool(event[boolKey], "第 " + index + " 条事件的 " + boolKey);
      }

      if (!event.separate_hit) {
        throw new Error(
          "第 " + index + " 条事件：合并双手伤害无法拆分为有序独立攻击，禁止猜测双手轮转"
        );
      }

      const slot = event.hand;
      if (typeof slot !== "string" || !ALLOWED_HANDS.has(slot)) {
        throw new Error(
          "第 " + index + " 条事件必须明确指定单一武器手（Weapon 1 或 Weapon 2），禁止猜测双手轮转"
        );
      }

      const matches = [];
      for (let s = 0; s < model.skills.length; s += 1) {
        const candidate = model.skills[s];
        if (isPlainObject(candidate) && hasOwn(candidate, "id") && candidate.id === event.skill) {
          matches.push(candidate);
        }
      }
      if (matches.length !== 1) {
        throw new Error("第 " + index + " 条事件引用了未知或存在歧义的技能");
      }

      const skill = matches[0];
      const hasEmptyShortfall =
        isPlainObject(skill.shortfall) && Object.keys(skill.shortfall).length === 0;
      const hasConfirmedHand =
        Array.isArray(skill.attack_hands) && skill.attack_hands.indexOf(slot) !== -1;
      if (
        skill.hit !== true ||
        isPythonTruthy(skill.reason) ||
        !hasEmptyShortfall ||
        !hasConfirmedHand ||
        !ALLOWED_SKILL_STATES.has(skill.state)
      ) {
        throw new Error("第 " + index + " 条事件的攻击技能或对应武器手未通过确认");
      }

      if (event.other_can_impale) {
        throw new Error("第 " + index + " 条事件：其他穿刺来源需要显式触发模型，当前不支持");
      }

      const physical = validateFiniteNumber(
        event.physical,
        "第 " + index + " 条事件的 physical",
        { minValue: 0, maxValue: MAX_PHYSICAL }
      );

      steps.push({
        attack: true,
        hit: event.hit,
        physical: physical,
        can_impale: stacks.has(slot),
        stacks: stacks.has(slot) ? stacks.get(slot) : 0,
        poisoned: event.poisoned,
        recovery_pct: recovery,
        recovery_seconds: seconds,
        deny_recovery: block,
      });
    }

    const results = simulate(steps, DEFAULT_STORED_RATIO, DEFAULT_LIMIT);
    let normal = 0;
    let aggravated = 0;

    for (let index = 0; index < results.length; index += 1) {
      const row = results[index];
      const event = events[index];
      const slot = event.hand;
      const raw = event.hit ? cleanZero(event.physical) : 0;
      const eligible = event.hit && bleed.has(slot) && event.ambushing;
      const applied = raw > 0 && eligible;
      const perSec = applied ? cleanZero(raw * BLEED_RATE) : 0;
      // 移动或加剧流血最多翻倍（2x），不叠加为 4x。
      const factor = event.moving || event.aggravated ? MOVING : 1;

      if (event.aggravated) {
        aggravated = Math.max(aggravated, perSec);
      } else {
        normal = Math.max(normal, perSec);
      }

      const active = cleanZero(
        Math.max(MOVING * aggravated, normal * (event.moving ? MOVING : 1))
      );

      row.skill = event.skill;
      row.hand = slot;
      row.hit = event.hit;
      row.strongest_active_bleed_per_second = active;
      row.physical_before_mitigation = cleanZero(raw + row.extracted);
      row.bleed_applied = applied;
      row.base_bleed_per_second = perSec;
      row.bleed_per_second = cleanZero(perSec * factor);
      row.base_duration_seconds = applied ? DURATION : 0;
      row.bleed_if_unchanged = cleanZero(perSec * factor * DURATION);
      row.bleed_with_extracted_basis_per_second = eligible
        ? cleanZero((raw + row.extracted) * BLEED_RATE * factor)
        : 0;
    }

    const excludedTerms = [];
    for (let i = 0; i < terms.length; i += 1) {
      if (!SUPPORTED_TERM_CODES.has(terms[i].code)) {
        excludedTerms.push(terms[i].code);
      }
    }

    return {
      status: "conditional_events",
      steps: results,
      excluded_terms: excludedTerms,
      scope: SCOPE,
    };
  }

  root.SquireCombat = Object.freeze({
    resolve: resolve,
  });
})(
  typeof globalThis !== "undefined"
    ? globalThis
    : typeof self !== "undefined"
      ? self
      : this
);
