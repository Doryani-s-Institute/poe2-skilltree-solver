(function (globalScope) {
  'use strict';

  const DEFAULT_LIMIT = 6;
  const NUMERIC_ID_RE = /^(0|[1-9]\d*)$/;
  const INVALID = Symbol('invalid');

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function readOwnDataProp(obj, key) {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc || !desc.enumerable || !('value' in desc)) {
      return INVALID;
    }
    return desc.value;
  }

  function normalizeIdStringMap(mapObj) {
    if (!isPlainObject(mapObj) || Object.getOwnPropertySymbols(mapObj).length !== 0) {
      return null;
    }
    const keys = Object.getOwnPropertyNames(mapObj);
    const entries = [];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (!NUMERIC_ID_RE.test(key) || !Number.isSafeInteger(Number(key))) {
        return null;
      }
      const value = readOwnDataProp(mapObj, key);
      if (typeof value !== 'string') {
        return null;
      }
      entries.push([key, value]);
    }
    entries.sort(function (a, b) {
      return Number(a[0]) - Number(b[0]);
    });
    return entries;
  }

  function serializeSnapshot(snapshot) {
    try {
      if (!isPlainObject(snapshot) || Object.getOwnPropertySymbols(snapshot).length !== 0) {
        return null;
      }
      if (Object.getOwnPropertyNames(snapshot).length !== 4) {
        return null;
      }
      const classId = readOwnDataProp(snapshot, 'classId');
      const ascId = readOwnDataProp(snapshot, 'ascId');
      const nodesObj = readOwnDataProp(snapshot, 'nodes');
      const choicesObj = readOwnDataProp(snapshot, 'choices');
      if (
        typeof classId !== 'number' ||
        !Number.isSafeInteger(classId) ||
        typeof ascId !== 'string'
      ) {
        return null;
      }
      const nodes = normalizeIdStringMap(nodesObj);
      const choices = normalizeIdStringMap(choicesObj);
      if (nodes === null || choices === null) {
        return null;
      }
      return JSON.stringify([classId === 0 ? 0 : classId, ascId, nodes, choices]);
    } catch (_) {
      return null;
    }
  }

  function cloneJsonValue(value, seen) {
    if (value === null) {
      return null;
    }
    const type = typeof value;
    if (type === 'string' || type === 'boolean') {
      return value;
    }
    if (type === 'number') {
      return Number.isFinite(value) ? (value === 0 ? 0 : value) : INVALID;
    }
    if (type !== 'object' || seen.has(value)) {
      return INVALID;
    }
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        if (
          Object.getPrototypeOf(value) !== Array.prototype ||
          Object.getOwnPropertySymbols(value).length !== 0
        ) {
          return INVALID;
        }
        if (Object.getOwnPropertyNames(value).length !== value.length + 1) {
          return INVALID;
        }
        const copy = new Array(value.length);
        for (let i = 0; i < value.length; i += 1) {
          const item = readOwnDataProp(value, String(i));
          if (item === INVALID) {
            return INVALID;
          }
          const clonedItem = cloneJsonValue(item, seen);
          if (clonedItem === INVALID) {
            return INVALID;
          }
          copy[i] = clonedItem;
        }
        return copy;
      }
      if (!isPlainObject(value) || Object.getOwnPropertySymbols(value).length !== 0) {
        return INVALID;
      }
      const keys = Object.getOwnPropertyNames(value);
      const copy = {};
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        const prop = readOwnDataProp(value, key);
        if (prop === INVALID) {
          return INVALID;
        }
        const clonedProp = cloneJsonValue(prop, seen);
        if (clonedProp === INVALID) {
          return INVALID;
        }
        Object.defineProperty(copy, key, {
          value: clonedProp,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return copy;
    } finally {
      seen.delete(value);
    }
  }

  function cloneJsonData(value) {
    try {
      return cloneJsonValue(value, new Set());
    } catch (_) {
      return INVALID;
    }
  }

  function create(limit) {
    const maxEntries = limit === undefined
      ? DEFAULT_LIMIT
      : (typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0 ? limit : 0);
    const store = new Map();

    return {
      get: function get(snapshot) {
        if (maxEntries <= 0) {
          return undefined;
        }
        const key = serializeSnapshot(snapshot);
        if (key === null || !store.has(key)) {
          return undefined;
        }
        const cached = store.get(key);
        store.delete(key);
        store.set(key, cached);
        const cloned = cloneJsonData(cached);
        return cloned === INVALID ? undefined : cloned;
      },

      put: function put(snapshot, result) {
        if (maxEntries <= 0) {
          return;
        }
        const key = serializeSnapshot(snapshot);
        if (key === null) {
          return;
        }
        const cloned = cloneJsonData(result);
        if (cloned === INVALID) {
          store.delete(key);
          return;
        }
        if (store.has(key)) {
          store.delete(key);
        } else if (store.size >= maxEntries) {
          const oldestKey = store.keys().next().value;
          store.delete(oldestKey);
        }
        store.set(key, cloned);
      },

      clear: function clear() {
        store.clear();
      },
    };
  }

  const api = Object.freeze({ create: create });
  if (globalScope && typeof globalScope === 'object') {
    globalScope.SquireCache = api;
  }
  if (typeof module !== 'undefined' && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
