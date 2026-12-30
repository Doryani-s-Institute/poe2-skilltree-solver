(function (root) {
  'use strict';

  var DEFAULT_DELAY = 350;

  function create(options) {
    if (!options || typeof options !== 'object') {
      throw new TypeError('SquireLive.create: options object is required');
    }

    var delay = options.delay === undefined ? DEFAULT_DELAY : options.delay;
    var run = options.run;
    var notify = options.notify;

    if (typeof delay !== 'number' || !Number.isFinite(delay) || delay < 0) {
      throw new RangeError('SquireLive.create: delay must be a non-negative finite number');
    }
    if (typeof run !== 'function') {
      throw new TypeError('SquireLive.create: run must be a function');
    }
    if (typeof notify !== 'function') {
      throw new TypeError('SquireLive.create: notify must be a function');
    }

    var disposed = false;
    var state = 'idle';
    var activeKey = null;
    var currentToken = 0;
    var timerId = null;
    var activeController = null;

    function cancelActive() {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (activeController !== null) {
        var controller = activeController;
        activeController = null;
        controller.abort();
      }
    }

    function startRun(token, key, input) {
      if (disposed || token !== currentToken) {
        return;
      }

      var controller = new AbortController();
      activeController = controller;
      state = 'running';
      activeKey = key;
      notify({ state: 'running', key: key, value: undefined, error: undefined });

      if (disposed || token !== currentToken) {
        return;
      }

      var result;
      try {
        result = run(input, controller.signal);
      } catch (err) {
        if (disposed || token !== currentToken) {
          return;
        }
        if (activeController === controller) {
          activeController = null;
        }
        state = 'error';
        notify({ state: 'error', key: key, value: undefined, error: err });
        return;
      }

      Promise.resolve(result).then(
        function (value) {
          if (disposed || token !== currentToken || controller.signal.aborted) {
            return;
          }
          if (activeController === controller) {
            activeController = null;
          }
          state = 'ready';
          notify({ state: 'ready', key: key, value: value, error: undefined });
        },
        function (err) {
          if (disposed || token !== currentToken || controller.signal.aborted) {
            return;
          }
          if (activeController === controller) {
            activeController = null;
          }
          state = 'error';
          notify({ state: 'error', key: key, value: undefined, error: err });
        }
      );
    }

    function update(key, input, immediate) {
      if (disposed) {
        return;
      }
      if (typeof key !== 'string' || key.length === 0) {
        throw new TypeError('SquireLive.update: key must be a non-empty string');
      }

      var runNow = Boolean(immediate);

      if (key === activeKey) {
        if (state === 'running' || state === 'ready') {
          return;
        }
        if (state === 'pending') {
          if (!runNow) {
            return;
          }
          currentToken += 1;
          var flushToken = currentToken;
          cancelActive();
          if (disposed || flushToken !== currentToken) {
            return;
          }
          startRun(flushToken, key, input);
          return;
        }
      }

      currentToken += 1;
      var token = currentToken;
      cancelActive();
      if (disposed || token !== currentToken) {
        return;
      }

      if (runNow) {
        startRun(token, key, input);
        return;
      }

      state = 'pending';
      activeKey = key;
      notify({ state: 'pending', key: key, value: undefined, error: undefined });

      if (disposed || token !== currentToken) {
        return;
      }

      timerId = setTimeout(function () {
        if (disposed || token !== currentToken) {
          return;
        }
        timerId = null;
        startRun(token, key, input);
      }, delay);
    }

    function clear() {
      if (disposed) {
        return;
      }
      var wasIdle = state === 'idle' && timerId === null && activeController === null;
      currentToken += 1;
      var token = currentToken;
      state = 'idle';
      activeKey = null;
      cancelActive();
      if (wasIdle || disposed || token !== currentToken) {
        return;
      }
      notify({ state: 'idle', key: null, value: undefined, error: undefined });
    }

    function dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      currentToken += 1;
      state = 'idle';
      activeKey = null;
      cancelActive();
    }

    return Object.freeze({
      update: update,
      clear: clear,
      dispose: dispose,
    });
  }

  var api = Object.freeze({ create: create });
  root.SquireLive = api;

  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this);
