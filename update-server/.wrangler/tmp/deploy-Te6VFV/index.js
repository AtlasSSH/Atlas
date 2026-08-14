var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __publicField = (obj, key, value) => {
  __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  return value;
};

// node_modules/unenv/dist/runtime/_internal/utils.mjs
function createNotImplementedError(name) {
  return new Error(`[unenv] ${name} is not implemented yet!`);
}
__name(createNotImplementedError, "createNotImplementedError");
function notImplemented(name) {
  const fn = /* @__PURE__ */ __name(() => {
    throw createNotImplementedError(name);
  }, "fn");
  return Object.assign(fn, { __unenv__: true });
}
__name(notImplemented, "notImplemented");
function notImplementedClass(name) {
  return class {
    __unenv__ = true;
    constructor() {
      throw new Error(`[unenv] ${name} is not implemented yet!`);
    }
  };
}
__name(notImplementedClass, "notImplementedClass");

// node_modules/unenv/dist/runtime/node/internal/perf_hooks/performance.mjs
var _timeOrigin = globalThis.performance?.timeOrigin ?? Date.now();
var _performanceNow = globalThis.performance?.now ? globalThis.performance.now.bind(globalThis.performance) : () => Date.now() - _timeOrigin;
var nodeTiming = {
  name: "node",
  entryType: "node",
  startTime: 0,
  duration: 0,
  nodeStart: 0,
  v8Start: 0,
  bootstrapComplete: 0,
  environment: 0,
  loopStart: 0,
  loopExit: 0,
  idleTime: 0,
  uvMetricsInfo: {
    loopCount: 0,
    events: 0,
    eventsWaiting: 0
  },
  detail: void 0,
  toJSON() {
    return this;
  }
};
var PerformanceEntry = class {
  __unenv__ = true;
  detail;
  entryType = "event";
  name;
  startTime;
  constructor(name, options) {
    this.name = name;
    this.startTime = options?.startTime || _performanceNow();
    this.detail = options?.detail;
  }
  get duration() {
    return _performanceNow() - this.startTime;
  }
  toJSON() {
    return {
      name: this.name,
      entryType: this.entryType,
      startTime: this.startTime,
      duration: this.duration,
      detail: this.detail
    };
  }
};
__name(PerformanceEntry, "PerformanceEntry");
var PerformanceMark = /* @__PURE__ */ __name(class PerformanceMark2 extends PerformanceEntry {
  entryType = "mark";
  constructor() {
    super(...arguments);
  }
  get duration() {
    return 0;
  }
}, "PerformanceMark");
var PerformanceMeasure = class extends PerformanceEntry {
  entryType = "measure";
};
__name(PerformanceMeasure, "PerformanceMeasure");
var PerformanceResourceTiming = class extends PerformanceEntry {
  entryType = "resource";
  serverTiming = [];
  connectEnd = 0;
  connectStart = 0;
  decodedBodySize = 0;
  domainLookupEnd = 0;
  domainLookupStart = 0;
  encodedBodySize = 0;
  fetchStart = 0;
  initiatorType = "";
  name = "";
  nextHopProtocol = "";
  redirectEnd = 0;
  redirectStart = 0;
  requestStart = 0;
  responseEnd = 0;
  responseStart = 0;
  secureConnectionStart = 0;
  startTime = 0;
  transferSize = 0;
  workerStart = 0;
  responseStatus = 0;
};
__name(PerformanceResourceTiming, "PerformanceResourceTiming");
var PerformanceObserverEntryList = class {
  __unenv__ = true;
  getEntries() {
    return [];
  }
  getEntriesByName(_name, _type) {
    return [];
  }
  getEntriesByType(type) {
    return [];
  }
};
__name(PerformanceObserverEntryList, "PerformanceObserverEntryList");
var Performance = class {
  __unenv__ = true;
  timeOrigin = _timeOrigin;
  eventCounts = /* @__PURE__ */ new Map();
  _entries = [];
  _resourceTimingBufferSize = 0;
  navigation = void 0;
  timing = void 0;
  timerify(_fn, _options) {
    throw createNotImplementedError("Performance.timerify");
  }
  get nodeTiming() {
    return nodeTiming;
  }
  eventLoopUtilization() {
    return {};
  }
  markResourceTiming() {
    return new PerformanceResourceTiming("");
  }
  onresourcetimingbufferfull = null;
  now() {
    if (this.timeOrigin === _timeOrigin) {
      return _performanceNow();
    }
    return Date.now() - this.timeOrigin;
  }
  clearMarks(markName) {
    this._entries = markName ? this._entries.filter((e) => e.name !== markName) : this._entries.filter((e) => e.entryType !== "mark");
  }
  clearMeasures(measureName) {
    this._entries = measureName ? this._entries.filter((e) => e.name !== measureName) : this._entries.filter((e) => e.entryType !== "measure");
  }
  clearResourceTimings() {
    this._entries = this._entries.filter((e) => e.entryType !== "resource" || e.entryType !== "navigation");
  }
  getEntries() {
    return this._entries;
  }
  getEntriesByName(name, type) {
    return this._entries.filter((e) => e.name === name && (!type || e.entryType === type));
  }
  getEntriesByType(type) {
    return this._entries.filter((e) => e.entryType === type);
  }
  mark(name, options) {
    const entry = new PerformanceMark(name, options);
    this._entries.push(entry);
    return entry;
  }
  measure(measureName, startOrMeasureOptions, endMark) {
    let start;
    let end;
    if (typeof startOrMeasureOptions === "string") {
      start = this.getEntriesByName(startOrMeasureOptions, "mark")[0]?.startTime;
      end = this.getEntriesByName(endMark, "mark")[0]?.startTime;
    } else {
      start = Number.parseFloat(startOrMeasureOptions?.start) || this.now();
      end = Number.parseFloat(startOrMeasureOptions?.end) || this.now();
    }
    const entry = new PerformanceMeasure(measureName, {
      startTime: start,
      detail: {
        start,
        end
      }
    });
    this._entries.push(entry);
    return entry;
  }
  setResourceTimingBufferSize(maxSize) {
    this._resourceTimingBufferSize = maxSize;
  }
  addEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.addEventListener");
  }
  removeEventListener(type, listener, options) {
    throw createNotImplementedError("Performance.removeEventListener");
  }
  dispatchEvent(event) {
    throw createNotImplementedError("Performance.dispatchEvent");
  }
  toJSON() {
    return this;
  }
};
__name(Performance, "Performance");
var PerformanceObserver = class {
  __unenv__ = true;
  _callback = null;
  constructor(callback) {
    this._callback = callback;
  }
  takeRecords() {
    return [];
  }
  disconnect() {
    throw createNotImplementedError("PerformanceObserver.disconnect");
  }
  observe(options) {
    throw createNotImplementedError("PerformanceObserver.observe");
  }
  bind(fn) {
    return fn;
  }
  runInAsyncScope(fn, thisArg, ...args) {
    return fn.call(thisArg, ...args);
  }
  asyncId() {
    return 0;
  }
  triggerAsyncId() {
    return 0;
  }
  emitDestroy() {
    return this;
  }
};
__name(PerformanceObserver, "PerformanceObserver");
__publicField(PerformanceObserver, "supportedEntryTypes", []);
var performance = globalThis.performance && "addEventListener" in globalThis.performance ? globalThis.performance : new Performance();

// node_modules/@cloudflare/unenv-preset/dist/runtime/polyfill/performance.mjs
globalThis.performance = performance;
globalThis.Performance = Performance;
globalThis.PerformanceEntry = PerformanceEntry;
globalThis.PerformanceMark = PerformanceMark;
globalThis.PerformanceMeasure = PerformanceMeasure;
globalThis.PerformanceObserver = PerformanceObserver;
globalThis.PerformanceObserverEntryList = PerformanceObserverEntryList;
globalThis.PerformanceResourceTiming = PerformanceResourceTiming;

// node_modules/unenv/dist/runtime/node/console.mjs
import { Writable } from "node:stream";

// node_modules/unenv/dist/runtime/mock/noop.mjs
var noop_default = Object.assign(() => {
}, { __unenv__: true });

// node_modules/unenv/dist/runtime/node/console.mjs
var _console = globalThis.console;
var _ignoreErrors = true;
var _stderr = new Writable();
var _stdout = new Writable();
var log = _console?.log ?? noop_default;
var info = _console?.info ?? log;
var trace = _console?.trace ?? info;
var debug = _console?.debug ?? log;
var table = _console?.table ?? log;
var error = _console?.error ?? log;
var warn = _console?.warn ?? error;
var createTask = _console?.createTask ?? /* @__PURE__ */ notImplemented("console.createTask");
var clear = _console?.clear ?? noop_default;
var count = _console?.count ?? noop_default;
var countReset = _console?.countReset ?? noop_default;
var dir = _console?.dir ?? noop_default;
var dirxml = _console?.dirxml ?? noop_default;
var group = _console?.group ?? noop_default;
var groupEnd = _console?.groupEnd ?? noop_default;
var groupCollapsed = _console?.groupCollapsed ?? noop_default;
var profile = _console?.profile ?? noop_default;
var profileEnd = _console?.profileEnd ?? noop_default;
var time = _console?.time ?? noop_default;
var timeEnd = _console?.timeEnd ?? noop_default;
var timeLog = _console?.timeLog ?? noop_default;
var timeStamp = _console?.timeStamp ?? noop_default;
var Console = _console?.Console ?? /* @__PURE__ */ notImplementedClass("console.Console");
var _times = /* @__PURE__ */ new Map();
var _stdoutErrorHandler = noop_default;
var _stderrErrorHandler = noop_default;

// node_modules/@cloudflare/unenv-preset/dist/runtime/node/console.mjs
var workerdConsole = globalThis["console"];
var {
  assert,
  clear: clear2,
  // @ts-expect-error undocumented public API
  context,
  count: count2,
  countReset: countReset2,
  // @ts-expect-error undocumented public API
  createTask: createTask2,
  debug: debug2,
  dir: dir2,
  dirxml: dirxml2,
  error: error2,
  group: group2,
  groupCollapsed: groupCollapsed2,
  groupEnd: groupEnd2,
  info: info2,
  log: log2,
  profile: profile2,
  profileEnd: profileEnd2,
  table: table2,
  time: time2,
  timeEnd: timeEnd2,
  timeLog: timeLog2,
  timeStamp: timeStamp2,
  trace: trace2,
  warn: warn2
} = workerdConsole;
Object.assign(workerdConsole, {
  Console,
  _ignoreErrors,
  _stderr,
  _stderrErrorHandler,
  _stdout,
  _stdoutErrorHandler,
  _times
});
var console_default = workerdConsole;

// node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-console
globalThis.console = console_default;

// node_modules/unenv/dist/runtime/node/internal/process/hrtime.mjs
var hrtime = /* @__PURE__ */ Object.assign(/* @__PURE__ */ __name(function hrtime2(startTime) {
  const now = Date.now();
  const seconds = Math.trunc(now / 1e3);
  const nanos = now % 1e3 * 1e6;
  if (startTime) {
    let diffSeconds = seconds - startTime[0];
    let diffNanos = nanos - startTime[0];
    if (diffNanos < 0) {
      diffSeconds = diffSeconds - 1;
      diffNanos = 1e9 + diffNanos;
    }
    return [diffSeconds, diffNanos];
  }
  return [seconds, nanos];
}, "hrtime"), { bigint: /* @__PURE__ */ __name(function bigint() {
  return BigInt(Date.now() * 1e6);
}, "bigint") });

// node_modules/unenv/dist/runtime/node/internal/process/process.mjs
import { EventEmitter } from "node:events";

// node_modules/unenv/dist/runtime/node/internal/tty/read-stream.mjs
import { Socket } from "node:net";
var ReadStream = class extends Socket {
  fd;
  constructor(fd) {
    super();
    this.fd = fd;
  }
  isRaw = false;
  setRawMode(mode) {
    this.isRaw = mode;
    return this;
  }
  isTTY = false;
};
__name(ReadStream, "ReadStream");

// node_modules/unenv/dist/runtime/node/internal/tty/write-stream.mjs
import { Socket as Socket2 } from "node:net";
var WriteStream = class extends Socket2 {
  fd;
  constructor(fd) {
    super();
    this.fd = fd;
  }
  clearLine(dir3, callback) {
    callback && callback();
    return false;
  }
  clearScreenDown(callback) {
    callback && callback();
    return false;
  }
  cursorTo(x, y, callback) {
    callback && typeof callback === "function" && callback();
    return false;
  }
  moveCursor(dx, dy, callback) {
    callback && callback();
    return false;
  }
  getColorDepth(env2) {
    return 1;
  }
  hasColors(count3, env2) {
    return false;
  }
  getWindowSize() {
    return [this.columns, this.rows];
  }
  columns = 80;
  rows = 24;
  isTTY = false;
};
__name(WriteStream, "WriteStream");

// node_modules/unenv/dist/runtime/node/internal/process/process.mjs
var Process = class extends EventEmitter {
  env;
  hrtime;
  nextTick;
  constructor(impl) {
    super();
    this.env = impl.env;
    this.hrtime = impl.hrtime;
    this.nextTick = impl.nextTick;
    for (const prop of [...Object.getOwnPropertyNames(Process.prototype), ...Object.getOwnPropertyNames(EventEmitter.prototype)]) {
      const value = this[prop];
      if (typeof value === "function") {
        this[prop] = value.bind(this);
      }
    }
  }
  emitWarning(warning, type, code) {
    console.warn(`${code ? `[${code}] ` : ""}${type ? `${type}: ` : ""}${warning}`);
  }
  emit(...args) {
    return super.emit(...args);
  }
  listeners(eventName) {
    return super.listeners(eventName);
  }
  #stdin;
  #stdout;
  #stderr;
  get stdin() {
    return this.#stdin ??= new ReadStream(0);
  }
  get stdout() {
    return this.#stdout ??= new WriteStream(1);
  }
  get stderr() {
    return this.#stderr ??= new WriteStream(2);
  }
  #cwd = "/";
  chdir(cwd2) {
    this.#cwd = cwd2;
  }
  cwd() {
    return this.#cwd;
  }
  arch = "";
  platform = "";
  argv = [];
  argv0 = "";
  execArgv = [];
  execPath = "";
  title = "";
  pid = 200;
  ppid = 100;
  get version() {
    return "";
  }
  get versions() {
    return {};
  }
  get allowedNodeEnvironmentFlags() {
    return /* @__PURE__ */ new Set();
  }
  get sourceMapsEnabled() {
    return false;
  }
  get debugPort() {
    return 0;
  }
  get throwDeprecation() {
    return false;
  }
  get traceDeprecation() {
    return false;
  }
  get features() {
    return {};
  }
  get release() {
    return {};
  }
  get connected() {
    return false;
  }
  get config() {
    return {};
  }
  get moduleLoadList() {
    return [];
  }
  constrainedMemory() {
    return 0;
  }
  availableMemory() {
    return 0;
  }
  uptime() {
    return 0;
  }
  resourceUsage() {
    return {};
  }
  ref() {
  }
  unref() {
  }
  umask() {
    throw createNotImplementedError("process.umask");
  }
  getBuiltinModule() {
    return void 0;
  }
  getActiveResourcesInfo() {
    throw createNotImplementedError("process.getActiveResourcesInfo");
  }
  exit() {
    throw createNotImplementedError("process.exit");
  }
  reallyExit() {
    throw createNotImplementedError("process.reallyExit");
  }
  kill() {
    throw createNotImplementedError("process.kill");
  }
  abort() {
    throw createNotImplementedError("process.abort");
  }
  dlopen() {
    throw createNotImplementedError("process.dlopen");
  }
  setSourceMapsEnabled() {
    throw createNotImplementedError("process.setSourceMapsEnabled");
  }
  loadEnvFile() {
    throw createNotImplementedError("process.loadEnvFile");
  }
  disconnect() {
    throw createNotImplementedError("process.disconnect");
  }
  cpuUsage() {
    throw createNotImplementedError("process.cpuUsage");
  }
  setUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.setUncaughtExceptionCaptureCallback");
  }
  hasUncaughtExceptionCaptureCallback() {
    throw createNotImplementedError("process.hasUncaughtExceptionCaptureCallback");
  }
  initgroups() {
    throw createNotImplementedError("process.initgroups");
  }
  openStdin() {
    throw createNotImplementedError("process.openStdin");
  }
  assert() {
    throw createNotImplementedError("process.assert");
  }
  binding() {
    throw createNotImplementedError("process.binding");
  }
  permission = { has: /* @__PURE__ */ notImplemented("process.permission.has") };
  report = {
    directory: "",
    filename: "",
    signal: "SIGUSR2",
    compact: false,
    reportOnFatalError: false,
    reportOnSignal: false,
    reportOnUncaughtException: false,
    getReport: /* @__PURE__ */ notImplemented("process.report.getReport"),
    writeReport: /* @__PURE__ */ notImplemented("process.report.writeReport")
  };
  finalization = {
    register: /* @__PURE__ */ notImplemented("process.finalization.register"),
    unregister: /* @__PURE__ */ notImplemented("process.finalization.unregister"),
    registerBeforeExit: /* @__PURE__ */ notImplemented("process.finalization.registerBeforeExit")
  };
  memoryUsage = Object.assign(() => ({
    arrayBuffers: 0,
    rss: 0,
    external: 0,
    heapTotal: 0,
    heapUsed: 0
  }), { rss: () => 0 });
  mainModule = void 0;
  domain = void 0;
  send = void 0;
  exitCode = void 0;
  channel = void 0;
  getegid = void 0;
  geteuid = void 0;
  getgid = void 0;
  getgroups = void 0;
  getuid = void 0;
  setegid = void 0;
  seteuid = void 0;
  setgid = void 0;
  setgroups = void 0;
  setuid = void 0;
  _events = void 0;
  _eventsCount = void 0;
  _exiting = void 0;
  _maxListeners = void 0;
  _debugEnd = void 0;
  _debugProcess = void 0;
  _fatalException = void 0;
  _getActiveHandles = void 0;
  _getActiveRequests = void 0;
  _kill = void 0;
  _preload_modules = void 0;
  _rawDebug = void 0;
  _startProfilerIdleNotifier = void 0;
  _stopProfilerIdleNotifier = void 0;
  _tickCallback = void 0;
  _disconnect = void 0;
  _handleQueue = void 0;
  _pendingMessage = void 0;
  _channel = void 0;
  _send = void 0;
  _linkedBinding = void 0;
};
__name(Process, "Process");

// node_modules/@cloudflare/unenv-preset/dist/runtime/node/process.mjs
var globalProcess = globalThis["process"];
var getBuiltinModule = globalProcess.getBuiltinModule;
var { exit, platform, nextTick } = getBuiltinModule(
  "node:process"
);
var unenvProcess = new Process({
  env: globalProcess.env,
  hrtime,
  nextTick
});
var {
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  hasUncaughtExceptionCaptureCallback,
  setUncaughtExceptionCaptureCallback,
  loadEnvFile,
  sourceMapsEnabled,
  arch,
  argv,
  argv0,
  chdir,
  config,
  connected,
  constrainedMemory,
  availableMemory,
  cpuUsage,
  cwd,
  debugPort,
  dlopen,
  disconnect,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  finalization,
  features,
  getActiveResourcesInfo,
  getMaxListeners,
  hrtime: hrtime3,
  kill,
  listeners,
  listenerCount,
  memoryUsage,
  on,
  off,
  once,
  pid,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  setMaxListeners,
  setSourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  title,
  throwDeprecation,
  traceDeprecation,
  umask,
  uptime,
  version,
  versions,
  domain,
  initgroups,
  moduleLoadList,
  reallyExit,
  openStdin,
  assert: assert2,
  binding,
  send,
  exitCode,
  channel,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getuid,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setuid,
  permission,
  mainModule,
  _events,
  _eventsCount,
  _exiting,
  _maxListeners,
  _debugEnd,
  _debugProcess,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _kill,
  _preload_modules,
  _rawDebug,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  _disconnect,
  _handleQueue,
  _pendingMessage,
  _channel,
  _send,
  _linkedBinding
} = unenvProcess;
var _process = {
  abort,
  addListener,
  allowedNodeEnvironmentFlags,
  hasUncaughtExceptionCaptureCallback,
  setUncaughtExceptionCaptureCallback,
  loadEnvFile,
  sourceMapsEnabled,
  arch,
  argv,
  argv0,
  chdir,
  config,
  connected,
  constrainedMemory,
  availableMemory,
  cpuUsage,
  cwd,
  debugPort,
  dlopen,
  disconnect,
  emit,
  emitWarning,
  env,
  eventNames,
  execArgv,
  execPath,
  exit,
  finalization,
  features,
  getBuiltinModule,
  getActiveResourcesInfo,
  getMaxListeners,
  hrtime: hrtime3,
  kill,
  listeners,
  listenerCount,
  memoryUsage,
  nextTick,
  on,
  off,
  once,
  pid,
  platform,
  ppid,
  prependListener,
  prependOnceListener,
  rawListeners,
  release,
  removeAllListeners,
  removeListener,
  report,
  resourceUsage,
  setMaxListeners,
  setSourceMapsEnabled,
  stderr,
  stdin,
  stdout,
  title,
  throwDeprecation,
  traceDeprecation,
  umask,
  uptime,
  version,
  versions,
  // @ts-expect-error old API
  domain,
  initgroups,
  moduleLoadList,
  reallyExit,
  openStdin,
  assert: assert2,
  binding,
  send,
  exitCode,
  channel,
  getegid,
  geteuid,
  getgid,
  getgroups,
  getuid,
  setegid,
  seteuid,
  setgid,
  setgroups,
  setuid,
  permission,
  mainModule,
  _events,
  _eventsCount,
  _exiting,
  _maxListeners,
  _debugEnd,
  _debugProcess,
  _fatalException,
  _getActiveHandles,
  _getActiveRequests,
  _kill,
  _preload_modules,
  _rawDebug,
  _startProfilerIdleNotifier,
  _stopProfilerIdleNotifier,
  _tickCallback,
  _disconnect,
  _handleQueue,
  _pendingMessage,
  _channel,
  _send,
  _linkedBinding
};
var process_default = _process;

// node_modules/wrangler/_virtual_unenv_global_polyfill-@cloudflare-unenv-preset-node-process
globalThis.process = process_default;

// src/index.ts
var CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
var CONTENT_TYPES = {
  ".exe": "application/vnd.microsoft.portable-executable",
  ".dmg": "application/x-apple-diskimage",
  ".deb": "application/vnd.debian.binary-package",
  ".sig": "text/plain",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".icns": "image/icns"
};
function getContentType(filename) {
  for (const [ext, type] of Object.entries(CONTENT_TYPES)) {
    if (filename.endsWith(ext))
      return type;
  }
  return "application/octet-stream";
}
__name(getContentType, "getContentType");
var src_default = {
  async fetch(request, env2, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    console.log(
      JSON.stringify({
        message: "incoming request",
        method: request.method,
        path
      })
    );
    try {
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: CORS_HEADERS
        });
      }
      if (request.method !== "GET") {
        return new Response("Method not allowed", {
          status: 405,
          headers: CORS_HEADERS
        });
      }
      const updateMatch = path.match(/^\/update\/([^/]+)\/([^/]+)$/);
      if (updateMatch) {
        return handleUpdateCheck(env2, updateMatch[1], updateMatch[2]);
      }
      const releasesMatch = path.match(/^\/releases\/(.+)$/);
      if (releasesMatch) {
        return handleReleaseDownload(env2, releasesMatch[1]);
      }
      const iconMatch = path.match(/^\/icon\/([^/]+)$/);
      if (iconMatch) {
        return handleIconRequest(env2, iconMatch[1]);
      }
      if (path === "/") {
        return handleLandingPage();
      }
      if (path === "/latest.json") {
        return handleManifestDirect(env2);
      }
      return new Response("Not found", {
        status: 404,
        headers: CORS_HEADERS
      });
    } catch (error3) {
      const message = error3 instanceof Error ? error3.message : "Unknown error";
      console.error(
        JSON.stringify({
          message: "unhandled error",
          error: message,
          path
        })
      );
      return new Response(
        JSON.stringify({ error: "Internal server error" }),
        {
          status: 500,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json"
          }
        }
      );
    }
  }
};
async function handleUpdateCheck(env2, target, currentVersion) {
  const manifestObj = await env2.R2.get("latest.json");
  if (!manifestObj) {
    return new Response("Manifest not found", {
      status: 404,
      headers: CORS_HEADERS
    });
  }
  const manifest = await manifestObj.json();
  if (manifest.version === currentVersion) {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const platformEntry = manifest.platforms[target];
  if (!platformEntry) {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const response = {
    version: manifest.version,
    notes: manifest.notes,
    pub_date: manifest.pub_date,
    url: platformEntry.url,
    signature: platformEntry.signature
  };
  return new Response(JSON.stringify(response), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json"
    }
  });
}
__name(handleUpdateCheck, "handleUpdateCheck");
async function handleReleaseDownload(env2, filename) {
  const object = await env2.R2.get(filename);
  if (!object) {
    return new Response("File not found", {
      status: 404,
      headers: CORS_HEADERS
    });
  }
  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", getContentType(filename));
  headers.set("Content-Disposition", `attachment; filename="${filename}"`);
  headers.set("Cache-Control", "public, max-age=3600");
  return new Response(object.body, { headers });
}
__name(handleReleaseDownload, "handleReleaseDownload");
async function handleManifestDirect(env2) {
  const manifestObj = await env2.R2.get("latest.json");
  if (!manifestObj) {
    return new Response("Manifest not found", {
      status: 404,
      headers: CORS_HEADERS
    });
  }
  return new Response(manifestObj.body, {
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-cache"
    }
  });
}
__name(handleManifestDirect, "handleManifestDirect");
var ICON_MAP = {
  "32": "icons/32x32.png",
  "64": "icons/64x64.png",
  "128": "icons/128x128.png",
  "256": "icons/128x128@2x.png",
  "310": "icons/310x310.png",
  ico: "icons/icon.ico"
};
async function handleIconRequest(env2, size) {
  const key = ICON_MAP[size];
  if (!key) {
    return new Response(
      "Icon size not found. Available: 32, 64, 128, 256, 310, ico",
      {
        status: 404,
        headers: CORS_HEADERS
      }
    );
  }
  const object = await env2.R2.get(key);
  if (!object) {
    return new Response("Icon not found", {
      status: 404,
      headers: CORS_HEADERS
    });
  }
  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", getContentType(key));
  headers.set("Cache-Control", "public, max-age=86400");
  return new Response(object.body, { headers });
}
__name(handleIconRequest, "handleIconRequest");
function handleLandingPage() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/x-icon" href="/icon/ico">
<link rel="icon" type="image/png" sizes="32x32" href="/icon/32">
<link rel="icon" type="image/png" sizes="128x128" href="/icon/128">
<link rel="apple-touch-icon" sizes="128x128" href="/icon/128">
<title>Server Atlas \u2014 Download</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{
  --bg:#070710;
  --surface:rgba(255,255,255,.035);
  --surface-hover:rgba(255,255,255,.06);
  --border:rgba(255,255,255,.07);
  --border-hover:rgba(255,255,255,.12);
  --text:#ececf4;
  --muted:#7e7e96;
  --muted-light:#a0a0b8;
  --accent:#6366f1;
  --accent-2:#8b5cf6;
  --accent-3:#a855f7;
  --accent-glow:rgba(99,102,241,.35);
  --radius:16px;
  --radius-sm:10px;
}
html{scroll-behavior:smooth}
body{
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  background:var(--bg);color:var(--text);min-height:100vh;
  overflow-x:hidden;position:relative;
  -webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;
}
.grid-bg{position:fixed;inset:0;background-image:linear-gradient(rgba(255,255,255,.018) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.018) 1px,transparent 1px);background-size:48px 48px;pointer-events:none;z-index:0}
.glow-1{position:fixed;top:-30%;left:-15%;width:70%;height:70%;background:radial-gradient(circle,rgba(99,102,241,.13) 0%,transparent 55%);pointer-events:none;animation:float1 18s ease-in-out infinite;z-index:0}
.glow-2{position:fixed;bottom:-30%;right:-15%;width:70%;height:70%;background:radial-gradient(circle,rgba(168,85,247,.10) 0%,transparent 55%);pointer-events:none;animation:float2 22s ease-in-out infinite;z-index:0}
.glow-3{position:fixed;top:40%;left:50%;width:50%;height:50%;background:radial-gradient(circle,rgba(139,92,246,.06) 0%,transparent 50%);pointer-events:none;animation:float3 16s ease-in-out infinite;z-index:0}
@keyframes float1{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(40px,30px) scale(1.05)}}
@keyframes float2{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-40px,-30px) scale(1.05)}}
@keyframes float3{0%,100%{transform:translate(-50%,0) scale(1)}50%{transform:translate(-50%,-30px) scale(1.1)}}
.container{max-width:680px;margin:0 auto;padding:0 24px;display:flex;flex-direction:column;align-items:center;min-height:100vh;position:relative;z-index:1}
.hero{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:100px 0 48px}
.logo-wrap{position:relative;margin-bottom:32px}
.logo{width:88px;height:88px;border-radius:22px;display:block;box-shadow:0 0 0 1px rgba(255,255,255,.06),0 8px 32px var(--accent-glow);transition:transform .35s cubic-bezier(.34,1.56,.64,1)}
.logo-wrap::before{content:'';position:absolute;inset:-12px;border-radius:28px;background:radial-gradient(circle,var(--accent-glow) 0%,transparent 70%);opacity:.6;animation:pulse 4s ease-in-out infinite;z-index:-1}
@keyframes pulse{0%,100%{opacity:.4;transform:scale(1)}50%{opacity:.7;transform:scale(1.08)}}
.logo:hover{transform:scale(1.06) rotate(-2deg)}
.hero h1{font-size:2.75rem;font-weight:800;letter-spacing:-.03em;margin-bottom:10px;background:linear-gradient(135deg,#fff 0%,#b0b0d0 60%,#9090b8 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
.hero .tagline{font-size:1.05rem;color:var(--muted-light);margin-bottom:40px;font-weight:400;letter-spacing:.01em}
.download-btn{
  display:inline-flex;align-items:center;gap:10px;
  padding:15px 36px;font-size:1.05rem;font-weight:600;
  color:#fff;background:linear-gradient(135deg,var(--accent) 0%,var(--accent-2) 50%,var(--accent-3) 100%);
  background-size:200% 200%;border:none;border-radius:var(--radius-sm);
  cursor:pointer;text-decoration:none;transition:all .3s ease;
  box-shadow:0 4px 20px var(--accent-glow);
  animation:gradientShift 6s ease infinite;
}
@keyframes gradientShift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}
.download-btn:hover{transform:translateY(-2px);box-shadow:0 8px 36px var(--accent-glow)}
.download-btn:active{transform:translateY(0)}
.download-btn svg{width:20px;height:20px;flex-shrink:0}
.version-badge{margin-top:18px;display:inline-flex;align-items:center;gap:8px;padding:5px 14px;background:var(--surface);border:1px solid var(--border);border-radius:20px;font-size:.82rem;color:var(--muted-light)}
.version-badge .dot{width:6px;height:6px;border-radius:50%;background:#4ade80;box-shadow:0 0 8px rgba(74,222,128,.5)}
.version-badge .version{color:var(--text);font-weight:600}
.section{width:100%;padding:28px 0}
.section h2{font-size:.95rem;font-weight:600;color:var(--muted-light);margin-bottom:14px;text-align:center;letter-spacing:.02em;text-transform:uppercase;font-size:.78rem}
.notes-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:22px 24px;width:100%;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);transition:border-color .2s ease}
.notes-card:hover{border-color:var(--border-hover)}
.notes-card .notes{color:var(--muted-light);font-size:.92rem;line-height:1.65;white-space:pre-wrap}
.notes-card .pub-date{color:var(--muted);font-size:.78rem;margin-top:14px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;gap:6px}
.notes-card .pub-date svg{width:13px;height:13px;opacity:.5}
.all-downloads{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
.alt-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 22px;font-size:.88rem;font-weight:500;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);cursor:pointer;text-decoration:none;transition:all .2s ease;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.alt-btn:hover{background:var(--surface-hover);border-color:var(--border-hover);transform:translateY(-1px)}
.alt-btn svg{width:16px;height:16px;flex-shrink:0;opacity:.6;transition:opacity .2s}
.alt-btn:hover svg{opacity:.9}
.error-msg{color:var(--muted);font-size:.95rem;padding:24px;text-align:center;max-width:400px}
.hidden{display:none}
footer{padding:28px 0 36px;font-size:.78rem;color:var(--muted);text-align:center;width:100%}
footer a{color:var(--muted-light);text-decoration:none;transition:color .2s}
footer a:hover{color:var(--text)}
.spinner{width:22px;height:22px;border:2.5px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite;margin-bottom:12px}
@keyframes spin{to{transform:rotate(360deg)}}
.loading-wrap{display:flex;flex-direction:column;align-items:center;padding:8px 0}
.loading-wrap .loading-text{color:var(--muted);font-size:.9rem}
@media(max-width:520px){
  .hero h1{font-size:2.1rem}
  .hero .tagline{font-size:.95rem}
  .container{padding:0 18px}
  .logo{width:72px;height:72px}
}
</style>
</head>
<body>
<div class="grid-bg"></div>
<div class="glow-1"></div>
<div class="glow-2"></div>
<div class="glow-3"></div>
<div class="container">
<div class="hero">
<div class="logo-wrap"><img src="/releases/logo.png" alt="Server Atlas" class="logo"></div>
<h1>Server Atlas</h1>
<p class="tagline">Cross-platform SSH &amp; terminal client</p>
<a id="primary-download" class="download-btn hidden" href="#">
<span id="primary-icon"></span>
<span id="primary-label">Download</span>
</a>
<div id="loading" class="loading-wrap">
<div class="spinner"></div>
<span class="loading-text">Loading latest release\u2026</span>
</div>
<div id="version-badge" class="version-badge hidden">
<span class="dot"></span>
<span><span class="version" id="version-text"></span> \xB7 <span id="version-date"></span></span>
</div>
</div>
<div id="notes-section" class="section hidden">
<h2>Release Notes</h2>
<div class="notes-card">
<div id="notes-text" class="notes"></div>
<div id="pub-date" class="pub-date"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><span id="pub-date-text"></span></div>
</div>
</div>
<div id="all-downloads-section" class="section hidden">
<h2>All Downloads</h2>
<div id="all-downloads" class="all-downloads"></div>
</div>
<footer>Server Atlas</footer>
</div>
<script>
const PLATFORM_INFO = {
  'windows-x86_64': {
    name: 'Windows',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5L10.5 4.5V11.5H3V5.5M11.5 4.4L21 3V11.5H11.5V4.4M3 12.5H10.5V19.5L3 18.5V12.5M11.5 12.5H21V21L11.5 19.6V12.5Z"/></svg>'
  },
  'darwin-aarch64': {
    name: 'macOS (Apple Silicon)',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.7 19.5c-.8 1.2-1.8 2.4-3.2 2.4-1.4 0-1.8-.9-3.4-.9-1.6 0-2.1.9-3.4.9-1.4 0-2.5-1.1-3.3-2.3C3.5 16.5 2.8 11 5.2 8.1c1.2-1.4 3-2.2 4.8-2.2c1.4 0 2.3.9 3.4.9c1.1 0 2-.9 3.4-.9c1.3 0 2.7.7 3.7 1.9c-3.2 1.8-2.7 6.4.2 7.7c-.3.8-.5 1.2-.9 1.9M14.5 4.3c.7-.9 1.3-2.1 1.1-3.3c-1.1.1-2.3.8-3.1 1.7c-.7.8-1.3 2-1.1 3.1c1.2.1 2.4-.6 3.1-1.5Z"/></svg>'
  },
  'darwin-x86_64': {
    name: 'macOS (Intel)',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.7 19.5c-.8 1.2-1.8 2.4-3.2 2.4-1.4 0-1.8-.9-3.4-.9-1.6 0-2.1.9-3.4.9-1.4 0-2.5-1.1-3.3-2.3C3.5 16.5 2.8 11 5.2 8.1c1.2-1.4 3-2.2 4.8-2.2c1.4 0 2.3.9 3.4.9c1.1 0 2-.9 3.4-.9c1.3 0 2.7.7 3.7 1.9c-3.2 1.8-2.7 6.4.2 7.7c-.3.8-.5 1.2-.9 1.9M14.5 4.3c.7-.9 1.3-2.1 1.1-3.3c-1.1.1-2.3.8-3.1 1.7c-.7.8-1.3 2-1.1 3.1c1.2.1 2.4-.6 3.1-1.5Z"/></svg>'
  }
};

function detectPlatform() {
  const ua = navigator.userAgent;
  if (ua.includes('Win')) return 'windows-x86_64';
  if (ua.includes('Mac')) return 'darwin-aarch64';
  return null;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

async function init() {
  try {
    const res = await fetch('/latest.json');
    if (!res.ok) throw new Error('Failed to fetch manifest');
    const manifest = await res.json();
    const platforms = Object.keys(manifest.platforms || {});

    document.getElementById('loading').classList.add('hidden');

    const detected = detectPlatform();
    const primary = detected && manifest.platforms[detected] ? detected : platforms[0];

    if (primary && manifest.platforms[primary]) {
      const info = PLATFORM_INFO[primary] || { name: primary, icon: '' };
      const entry = manifest.platforms[primary];
      const btn = document.getElementById('primary-download');
      btn.href = entry.url;
      btn.classList.remove('hidden');
      document.getElementById('primary-icon').innerHTML = info.icon;
      document.getElementById('primary-label').textContent = 'Download for ' + info.name;
    }

    document.getElementById('version-text').textContent = 'v' + manifest.version;
    document.getElementById('version-date').textContent = formatDate(manifest.pub_date);
    document.getElementById('version-badge').classList.remove('hidden');

    if (manifest.notes) {
      document.getElementById('notes-text').textContent = manifest.notes;
      document.getElementById('pub-date-text').textContent = 'Released ' + formatDate(manifest.pub_date);
      document.getElementById('notes-section').classList.remove('hidden');
    }

    if (platforms.length > 1 || (platforms.length === 1 && detected !== platforms[0])) {
      const container = document.getElementById('all-downloads');
      platforms.forEach(function(key) {
        const info = PLATFORM_INFO[key] || { name: key, icon: '' };
        const entry = manifest.platforms[key];
        const a = document.createElement('a');
        a.className = 'alt-btn';
        a.href = entry.url;
        a.innerHTML = info.icon + '<span>' + info.name + '</span>';
        container.appendChild(a);
      });
      document.getElementById('all-downloads-section').classList.remove('hidden');
    }
  } catch (err) {
    const loading = document.getElementById('loading');
    if (loading) loading.remove();
    const existing = document.querySelector('.error-msg');
    if (existing) existing.remove();
    const hero = document.querySelector('.hero');
    const msg = document.createElement('div');
    msg.className = 'error-msg';
    msg.textContent = 'Downloads temporarily unavailable. Please try again later.';
    hero.appendChild(msg);
  }
}

init();
<\/script>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache"
    }
  });
}
__name(handleLandingPage, "handleLandingPage");
export {
  src_default as default
};
//# sourceMappingURL=index.js.map
