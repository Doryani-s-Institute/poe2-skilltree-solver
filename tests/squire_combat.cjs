"use strict";

const assert = require("node:assert/strict");

// Browser IIFE attaches only globalThis.SquireCombat.resolve(model, events).
require("../src/frontend/js/squire_combat.js");

const EXPECTED_SCOPE =
  "One target, separate immediate attacks. Each Ambush requires its own stealth break. " +
  "No combined hits. Recovery and denial treated as global on the extractor. " +
  "No expiry between hits. No other procs, conversion, magnitude modifiers or enemy mitigation. " +
  "Only the strongest active bleed counts. Aggravated applies to the newly inflicted bleed only. " +
  "Inclusion of extracted physical in bleed is a separate hypothesis. No AI rotation or DPS.";

const EXPECTED_STEP_KEYS = [
  "after",
  "base_bleed_per_second",
  "base_duration_seconds",
  "before",
  "bleed_applied",
  "bleed_if_unchanged",
  "bleed_per_second",
  "bleed_with_extracted_basis_per_second",
  "enemy_recovery_blocked",
  "explosion",
  "extracted",
  "hand",
  "hit",
  "physical_before_mitigation",
  "recovery_seconds",
  "recovery_total",
  "skill",
  "stored_each",
  "strongest_active_bleed_per_second",
];

function assertClose(actual, expected, label) {
  assert.strictEqual(typeof actual, "number", (label || "value") + " must be number");
  assert.ok(
    Math.abs(actual - expected) <= 1e-12,
    (label || "value") + ": expected " + expected + ", got " + actual
  );
  if (expected === 0) {
    assert.ok(!Object.is(actual, -0), (label || "value") + " must not be -0");
  }
}

function assertChineseThrows(fn, pattern, label) {
  assert.throws(
    fn,
    (err) => {
      assert.ok(err instanceof Error, (label || "error") + " must be Error");
      assert.ok(
        /[\u4e00-\u9fff]/.test(err.message),
        (label || "error") + " must contain Chinese message, got: " + err.message
      );
      if (pattern) {
        assert.match(err.message, pattern, (label || "error") + " message mismatch");
      }
      return true;
    },
    label
  );
}

function makeModel(overrides) {
  const base = {
    gear_status: "ready",
    panel: { physical_min: 50, physical_max: 150 },
    gear: {
      "Weapon 1": { name: "Synthetic Impale Sword" },
      "Weapon 2": { name: "Synthetic Ambush Dagger" },
    },
    terms: [
      { slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 2, recognized: true },
      { slot: "Weapon 2", code: "weapon_ambush_hit_inflict_bleeding", recognized: true },
      { slot: "Weapon 2", code: "impale_extract_life_recovery", value: 10, seconds: 4, recognized: true },
      { slot: "Weapon 2", code: "impale_extract_disable_enemy_life_recovery", recognized: true },
      { slot: "Weapon 1", code: "unmodeled_flavour_bonus", recognized: true },
    ],
    skills: [
      {
        id: "slash_main",
        hit: true,
        reason: "",
        shortfall: {},
        attack_hands: ["Weapon 1"],
        state: "modeled",
      },
      {
        id: "ambush_off",
        hit: true,
        reason: null,
        shortfall: {},
        attack_hands: ["Weapon 2"],
        state: "gear_unverified",
      },
      {
        id: "dual_strike_sep",
        hit: true,
        reason: "",
        shortfall: {},
        attack_hands: ["Weapon 1", "Weapon 2"],
        state: "modeled",
      },
    ],
  };
  return Object.assign(base, overrides || {});
}

function makeEvent(overrides) {
  return Object.assign(
    {
      separate_hit: true,
      skill: "slash_main",
      hand: "Weapon 1",
      physical: 100,
      hit: true,
      poisoned: false,
      ambushing: false,
      moving: false,
      aggravated: false,
      other_can_impale: false,
    },
    overrides || {}
  );
}

const tests = [];
function test(name, fn) {
  tests.push({ name: name, fn: fn });
}

test("IIFE only exposes globalThis.SquireCombat.resolve", () => {
  assert.ok(globalThis.SquireCombat && typeof globalThis.SquireCombat === "object");
  assert.deepStrictEqual(Object.keys(globalThis.SquireCombat), ["resolve"]);
  assert.deepStrictEqual(Object.getOwnPropertyNames(globalThis.SquireCombat), ["resolve"]);
  assert.strictEqual(typeof globalThis.SquireCombat.resolve, "function");
  assert.strictEqual(Object.isFrozen(globalThis.SquireCombat), true);
  assert.strictEqual(globalThis.simulate, undefined);
});

test("core impale + bleed resolution: applier never extracts, strongest extracted first, poison/recovery/denial persist", () => {
  const model = makeModel();
  const events = [
    // Step 0: Weapon 1 stores 2 stacks of 30
    makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 100 }),
    // Step 1: Weapon 1 hits again -> applier hand MUST NOT extract, stores 2 stacks of 60
    makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 200 }),
    // Step 2: Weapon 2 ambush hits poisoned target -> extracts strongest (60), applies bleed
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 100,
      poisoned: true,
      ambushing: true,
      moving: false,
      aggravated: false,
    }),
    // Step 3: Weapon 2 misses while target moving -> no extract, denial persists, active bleed doubles
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 500,
      hit: false,
      poisoned: true,
      ambushing: true,
      moving: true,
      aggravated: false,
    }),
    // Step 4: Weapon 2 non-ambush hit, not poisoned -> extracts second 60, no bleed/explosion
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 100,
      poisoned: false,
      ambushing: false,
      moving: false,
      aggravated: false,
    }),
    // Step 5: Weapon 2 extracts next strongest (30)
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 100,
      poisoned: false,
      ambushing: false,
      moving: false,
      aggravated: false,
    }),
  ];

  const modelSnapshot = JSON.stringify(model);
  const eventsSnapshot = JSON.stringify(events);
  const out = globalThis.SquireCombat.resolve(model, events);

  assert.strictEqual(JSON.stringify(model), modelSnapshot, "model must not be mutated");
  assert.strictEqual(JSON.stringify(events), eventsSnapshot, "events must not be mutated");

  assert.strictEqual(out.status, "conditional_events");
  assert.strictEqual(out.scope, EXPECTED_SCOPE);
  assert.deepStrictEqual(out.excluded_terms, ["unmodeled_flavour_bonus"]);
  assert.strictEqual(out.steps.length, 6);

  for (const row of out.steps) {
    assert.deepStrictEqual(Object.keys(row).sort(), EXPECTED_STEP_KEYS);
  }

  // Step 0
  assert.strictEqual(out.steps[0].before, 0);
  assert.strictEqual(out.steps[0].after, 2);
  assertClose(out.steps[0].stored_each, 30);
  assertClose(out.steps[0].extracted, 0);
  assertClose(out.steps[0].explosion, 0);
  assertClose(out.steps[0].recovery_total, 0);
  assertClose(out.steps[0].recovery_seconds, 0);
  assert.strictEqual(out.steps[0].enemy_recovery_blocked, false);
  assertClose(out.steps[0].physical_before_mitigation, 100);
  assert.strictEqual(out.steps[0].bleed_applied, false);
  assert.strictEqual(out.steps[0].base_duration_seconds, 0);
  assertClose(out.steps[0].bleed_with_extracted_basis_per_second, 0);

  // Step 1: applier hand does not extract
  assert.strictEqual(out.steps[1].before, 2);
  assert.strictEqual(out.steps[1].after, 4);
  assertClose(out.steps[1].stored_each, 60);
  assertClose(out.steps[1].extracted, 0);
  assert.strictEqual(out.steps[1].enemy_recovery_blocked, false);

  // Step 2: strongest stack (60) extracted, poison explosion, recovery, denial, bleed
  assert.strictEqual(out.steps[2].before, 4);
  assert.strictEqual(out.steps[2].after, 3);
  assertClose(out.steps[2].stored_each, 0);
  assertClose(out.steps[2].extracted, 60);
  assertClose(out.steps[2].explosion, 12);
  assertClose(out.steps[2].recovery_total, 6);
  assertClose(out.steps[2].recovery_seconds, 4);
  assert.strictEqual(out.steps[2].enemy_recovery_blocked, true);
  assertClose(out.steps[2].physical_before_mitigation, 160);
  assert.strictEqual(out.steps[2].bleed_applied, true);
  assertClose(out.steps[2].base_bleed_per_second, 30);
  assertClose(out.steps[2].bleed_per_second, 30);
  assert.strictEqual(out.steps[2].base_duration_seconds, 8);
  assertClose(out.steps[2].bleed_if_unchanged, 240);
  assertClose(out.steps[2].strongest_active_bleed_per_second, 30);
  assertClose(out.steps[2].bleed_with_extracted_basis_per_second, 48);

  // Step 3: miss while moving
  assert.strictEqual(out.steps[3].before, 3);
  assert.strictEqual(out.steps[3].after, 3);
  assertClose(out.steps[3].extracted, 0);
  assertClose(out.steps[3].explosion, 0);
  assertClose(out.steps[3].recovery_total, 0);
  assertClose(out.steps[3].recovery_seconds, 0);
  assert.strictEqual(out.steps[3].enemy_recovery_blocked, true);
  assert.strictEqual(out.steps[3].hit, false);
  assertClose(out.steps[3].physical_before_mitigation, 0);
  assert.strictEqual(out.steps[3].bleed_applied, false);
  assertClose(out.steps[3].strongest_active_bleed_per_second, 60);
  assertClose(out.steps[3].bleed_with_extracted_basis_per_second, 0);

  // Step 4: second 60 extracted
  assert.strictEqual(out.steps[4].before, 3);
  assert.strictEqual(out.steps[4].after, 2);
  assertClose(out.steps[4].extracted, 60);
  assertClose(out.steps[4].explosion, 0);
  assertClose(out.steps[4].recovery_total, 6);
  assertClose(out.steps[4].recovery_seconds, 4);
  assert.strictEqual(out.steps[4].bleed_applied, false);
  assertClose(out.steps[4].strongest_active_bleed_per_second, 30);
  assertClose(out.steps[4].bleed_with_extracted_basis_per_second, 0);

  // Step 5: lower 30 stack extracted after both 60 stacks are gone
  assert.strictEqual(out.steps[5].before, 2);
  assert.strictEqual(out.steps[5].after, 1);
  assertClose(out.steps[5].extracted, 30);
  assertClose(out.steps[5].recovery_total, 3);
  assertClose(out.steps[5].recovery_seconds, 4);
});

test("moving and aggravated bleed cap at 2x and track strongest active bleed", () => {
  const model = makeModel({
    terms: [
      { slot: "Weapon 2", code: "weapon_ambush_hit_inflict_bleeding", recognized: true },
    ],
  });
  const events = [
    // Both moving and aggravated -> factor is 2 (never 4)
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 100,
      ambushing: true,
      moving: true,
      aggravated: true,
    }),
    // Stronger normal bleed (base 45) while stationary -> aggravated 30*2=60 still beats 45*1
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 150,
      ambushing: true,
      moving: false,
      aggravated: false,
    }),
    // Moving without new bleed -> normal 45*2=90 beats aggravated 30*2=60
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 50,
      ambushing: false,
      moving: true,
      aggravated: false,
    }),
    // Aggravated flag on non-bleed hit applies only to newly inflicted bleed -> stationary back to 60
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 50,
      ambushing: false,
      moving: false,
      aggravated: true,
    }),
  ];

  const out = globalThis.SquireCombat.resolve(model, events);
  assertClose(out.steps[0].base_bleed_per_second, 30);
  assertClose(out.steps[0].bleed_per_second, 60);
  assertClose(out.steps[0].bleed_if_unchanged, 480);
  assertClose(out.steps[0].strongest_active_bleed_per_second, 60);
  assertClose(out.steps[0].bleed_with_extracted_basis_per_second, 60);

  assertClose(out.steps[1].base_bleed_per_second, 45);
  assertClose(out.steps[1].bleed_per_second, 45);
  assertClose(out.steps[1].strongest_active_bleed_per_second, 60);

  assert.strictEqual(out.steps[2].bleed_applied, false);
  assertClose(out.steps[2].strongest_active_bleed_per_second, 90);

  assert.strictEqual(out.steps[3].bleed_applied, false);
  assertClose(out.steps[3].strongest_active_bleed_per_second, 60);
});

test("zero direct physical branch: bleed not applied, extracted hypothesis still computed, zero-stack extraction skips recovery", () => {
  const model = makeModel();
  const events = [
    // Store 2 stacks of 30
    makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 100 }),
    // Ambush hit with physical === 0 extracts 30: bleed_applied=false, but extracted basis hypothesis is non-zero
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: -0,
      ambushing: true,
      moving: true,
      aggravated: false,
    }),
  ];

  const out = globalThis.SquireCombat.resolve(model, events);
  const step1 = out.steps[1];
  assertClose(step1.extracted, 30);
  assertClose(step1.physical_before_mitigation, 30);
  assert.strictEqual(step1.bleed_applied, false);
  assertClose(step1.base_bleed_per_second, 0);
  assertClose(step1.bleed_per_second, 0);
  assert.strictEqual(step1.base_duration_seconds, 0);
  assertClose(step1.bleed_if_unchanged, 0);
  assertClose(step1.strongest_active_bleed_per_second, 0);
  assertClose(step1.bleed_with_extracted_basis_per_second, 18);

  // Zero-damage impale stack extraction: no recovery, denial still activates
  const zeroStackEvents = [
    makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 0 }),
    makeEvent({
      skill: "ambush_off",
      hand: "Weapon 2",
      physical: 0,
      poisoned: true,
      ambushing: true,
    }),
  ];
  const zeroOut = globalThis.SquireCombat.resolve(model, zeroStackEvents);
  assert.strictEqual(zeroOut.steps[0].after, 2);
  assertClose(zeroOut.steps[0].stored_each, 0);
  assert.strictEqual(zeroOut.steps[1].before, 2);
  assert.strictEqual(zeroOut.steps[1].after, 1);
  assertClose(zeroOut.steps[1].extracted, 0);
  assertClose(zeroOut.steps[1].explosion, 0);
  assertClose(zeroOut.steps[1].recovery_total, 0);
  assertClose(zeroOut.steps[1].recovery_seconds, 0);
  assert.strictEqual(zeroOut.steps[1].enemy_recovery_blocked, true);
  assert.strictEqual(zeroOut.steps[1].bleed_applied, false);
  assertClose(zeroOut.steps[1].bleed_with_extracted_basis_per_second, 0);
});

test("boundary lengths (1 and 256) and exact impale stack limit 20", () => {
  const model = makeModel();

  // Single event
  const one = globalThis.SquireCombat.resolve(model, [makeEvent()]);
  assert.strictEqual(one.steps.length, 1);
  assert.strictEqual(one.steps[0].after, 2);

  // Exactly 20 stacks allowed, extract 2, add 2 back to 20
  const limitEvents = [];
  for (let i = 0; i < 10; i += 1) {
    limitEvents.push(makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 100 }));
  }
  limitEvents.push(makeEvent({ skill: "ambush_off", hand: "Weapon 2", physical: 50 }));
  limitEvents.push(makeEvent({ skill: "ambush_off", hand: "Weapon 2", physical: 50 }));
  limitEvents.push(makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 200 }));
  const limitOut = globalThis.SquireCombat.resolve(model, limitEvents);
  assert.strictEqual(limitOut.steps[9].after, 20);
  assert.strictEqual(limitOut.steps[11].after, 18);
  assert.strictEqual(limitOut.steps[12].after, 20);

  // 256 events allowed
  const maxEvents = [];
  for (let i = 0; i < 256; i += 1) {
    maxEvents.push(makeEvent({ hit: false }));
  }
  const maxOut = globalThis.SquireCombat.resolve(model, maxEvents);
  assert.strictEqual(maxOut.steps.length, 256);
});

test("rejects impale stack overflow above 20", () => {
  const model = makeModel();
  const overflowEvents = [];
  for (let i = 0; i < 11; i += 1) {
    overflowEvents.push(makeEvent({ skill: "slash_main", hand: "Weapon 1", physical: 100 }));
  }
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(model, overflowEvents),
    /上限 20/,
    "22 stacks overflow"
  );

  const singleBurstModel = makeModel({
    terms: [
      { slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 21, recognized: true },
    ],
  });
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(singleBurstModel, [makeEvent()]),
    /上限 20/,
    "21 stacks single hit overflow"
  );
});

test("rejects invalid event count, extra/missing keys, non-boolean, non-finite, combined hit, hand guessing, and other_can_impale", () => {
  const model = makeModel();

  assertChineseThrows(() => globalThis.SquireCombat.resolve(model, []), /1 到 256/, "empty events");
  assertChineseThrows(() => globalThis.SquireCombat.resolve(model, null), /1 到 256/, "null events");
  const tooMany = Array.from({ length: 257 }, () => makeEvent({ hit: false }));
  assertChineseThrows(() => globalThis.SquireCombat.resolve(model, tooMany), /1 到 256/, "257 events");

  // Extra key
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(model, [makeEvent({ extra_key: 1 })]),
    /额外字段/,
    "extra key"
  );

  // Missing key
  const missingEvent = makeEvent();
  delete missingEvent.ambushing;
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(model, [missingEvent]),
    /缺少字段/,
    "missing key"
  );

  // Non-boolean flags
  for (const flag of ["separate_hit", "hit", "poisoned", "ambushing", "moving", "aggravated", "other_can_impale"]) {
    assertChineseThrows(
      () => globalThis.SquireCombat.resolve(model, [makeEvent({ [flag]: 1 })]),
      /布尔值/,
      "non-bool " + flag
    );
  }

  // Combined hit (no rotation guessing)
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(model, [makeEvent({ separate_hit: false })]),
    /合并双手/,
    "separate_hit false"
  );

  // Invalid hand
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(model, [makeEvent({ hand: "Both" })]),
    /单一武器手/,
    "invalid hand"
  );

  // Other impale source
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(model, [makeEvent({ other_can_impale: true })]),
    /其他穿刺来源/,
    "other_can_impale true"
  );

  // Invalid physical values
  for (const badPhys of [-1, NaN, Infinity, -Infinity, "100", true, 1e16]) {
    assertChineseThrows(
      () => globalThis.SquireCombat.resolve(model, [makeEvent({ physical: badPhys })]),
      /physical/,
      "bad physical " + String(badPhys)
    );
  }
});

test("rejects invalid model loadout, terms, and unconfirmed skills", () => {
  const validEvents = [makeEvent()];

  assertChineseThrows(() => globalThis.SquireCombat.resolve(null, validEvents), /对象/, "null model");
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(makeModel({ gear_status: "pending" }), validEvents),
    /双持配装/,
    "gear_status not ready"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(makeModel({ panel: {} }), validEvents),
    /静态面板/,
    "empty panel"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(makeModel({ gear: { "Weapon 1": {} } }), validEvents),
    /双持配装/,
    "missing Weapon 2"
  );

  // Terms checks
  assertChineseThrows(
    () =>
      globalThis.SquireCombat.resolve(
        makeModel({
          terms: [{ slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 2, recognized: false }],
        }),
        validEvents
      ),
    /未识别/,
    "unrecognized term"
  );
  assertChineseThrows(
    () =>
      globalThis.SquireCombat.resolve(
        makeModel({
          terms: [
            { slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 2, recognized: true },
            { slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 3, recognized: true },
          ],
        }),
        validEvents
      ),
    /重复的穿刺层数来源/,
    "duplicate impale slot"
  );
  for (const badStacks of [0, -2, 1.5, true, "2", NaN, Infinity]) {
    assertChineseThrows(
      () =>
        globalThis.SquireCombat.resolve(
          makeModel({
            terms: [{ slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: badStacks, recognized: true }],
          }),
          validEvents
        ),
      /正整数/,
      "bad impale stack value " + String(badStacks)
    );
  }
  assertChineseThrows(
    () =>
      globalThis.SquireCombat.resolve(
        makeModel({
          terms: [
            { slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 2, recognized: true },
            { slot: "Weapon 2", code: "impale_extract_life_recovery", value: 10, seconds: 4, recognized: true },
            { slot: "Weapon 2", code: "impale_extract_life_recovery", value: 5, seconds: 4, recognized: true },
          ],
        }),
        validEvents
      ),
    /重复的穿刺拔出生命回复/,
    "duplicate recovery"
  );
  assertChineseThrows(
    () =>
      globalThis.SquireCombat.resolve(
        makeModel({
          terms: [
            { slot: "Weapon 1", code: "weapon_hit_impale_stacks", value: 2, recognized: true },
            { slot: "Weapon 2", code: "impale_extract_life_recovery", value: 10, seconds: 0, recognized: true },
          ],
        }),
        validEvents
      ),
    /大于 0/,
    "zero recovery seconds"
  );
  assertChineseThrows(
    () =>
      globalThis.SquireCombat.resolve(
        makeModel({
          terms: [{ slot: "Weapon 2", code: "impale_extract_disable_enemy_life_recovery", recognized: true }],
        }),
        validEvents
      ),
    /未找到受支持的武器触发词条/,
    "no weapon trigger"
  );

  // Skill confirmation checks
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(modelWithSkillOverrides({ id: "other" }), validEvents),
    /未知或存在歧义/,
    "unknown skill"
  );
  assertChineseThrows(
    () =>
      globalThis.SquireCombat.resolve(
        makeModel({
          skills: [
            { id: "slash_main", hit: true, reason: "", shortfall: {}, attack_hands: ["Weapon 1"], state: "modeled" },
            { id: "slash_main", hit: true, reason: "", shortfall: {}, attack_hands: ["Weapon 1"], state: "modeled" },
          ],
        }),
        validEvents
      ),
    /未知或存在歧义/,
    "ambiguous skill"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(modelWithSkillOverrides({ hit: false }), validEvents),
    /未通过确认/,
    "skill hit false"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(modelWithSkillOverrides({ reason: "missing weapon" }), validEvents),
    /未通过确认/,
    "skill reason non-empty"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(modelWithSkillOverrides({ shortfall: { str: 12 } }), validEvents),
    /未通过确认/,
    "skill shortfall non-empty"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(modelWithSkillOverrides({ attack_hands: ["Weapon 2"] }), validEvents),
    /未通过确认/,
    "hand not in attack_hands"
  );
  assertChineseThrows(
    () => globalThis.SquireCombat.resolve(modelWithSkillOverrides({ state: "unsupported" }), validEvents),
    /未通过确认/,
    "skill state unsupported"
  );
});

function modelWithSkillOverrides(skillOverrides) {
  const model = makeModel();
  model.skills[0] = Object.assign({}, model.skills[0], skillOverrides);
  return model;
}

for (const item of tests) {
  item.fn();
}
console.log("PASS " + tests.length + " squire_combat tests");
