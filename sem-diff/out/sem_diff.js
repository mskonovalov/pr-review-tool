"use components";
const $cm$RESOURCE_TABLE_FLAG = 1 << 30;
function $cm$checkedEntryValue(context, table, handle, scope) {
	let value = table[handle * 2 + 1];
	if (value === void 0 || scope & 1073741824) {
		let owner = table._resourcePeers?.find((peer) => peer[handle * 2 + 1] !== void 0 && !(peer[handle * 2] & 1073741824));
		if (owner) throw new context.RuntimeError(`handle index ${handle} used with the wrong type, expected ${table._resourceKind} but found a different ${owner._resourceKind}`);
		throw new context.RuntimeError(`unknown handle index ${handle >>> 0}`);
	}
	return value;
}
function $cm$tableRep(context, table, handle) {
	return $cm$checkedEntryValue(context, table, handle, table[handle * 2]) >>> 0;
}
function $cm$promiseWithResolvers() {
	if (Promise.withResolvers) return Promise.withResolvers();
	let resolve;
	let reject;
	return {
		promise: new Promise((res, rej) => {
			resolve = res;
			reject = rej;
		}),
		resolve,
		reject
	};
}
function $cm$isPromiseLike(value) {
	return value !== null && (typeof value == "object" || typeof value == "function") && typeof value.then == "function";
}
function $cm$registerSlot(componentIdx) {
	return componentIdx === -1 ? "host" : componentIdx;
}
function $cm$validate(args) {
	if (!args) throw TypeError("args missing");
	if (args.taskID === void 0) throw TypeError("missing task ID");
	if (args.threadID === void 0) throw TypeError("missing thread ID");
	if (args.componentIdx === void 0) throw TypeError("missing component idx");
}
function $cm$readTaskRegister(registers, componentIdx) {
	return (componentIdx == null ? registers.current : registers[$cm$registerSlot(componentIdx)]) ?? void 0;
}
const $cm$setCurrentTaskMeta = (registers, args) => {
	$cm$validate(args);
	let { taskID, threadID, componentIdx } = args;
	return registers.current = registers[$cm$registerSlot(componentIdx)] = {
		taskID,
		threadID,
		componentIdx
	};
};
function $cm$withCurrentTaskMeta(registers, args) {
	$cm$validate(args);
	if (!args.fn) throw TypeError("missing fn");
	let { taskID, threadID, componentIdx, fn } = args;
	let previous = registers[$cm$registerSlot(componentIdx)] ?? null;
	let previousCurrent = registers.current ?? null;
	try {
		registers.current = registers[$cm$registerSlot(componentIdx)] = {
			taskID,
			threadID,
			componentIdx
		};
		return fn();
	} catch (error) {
		throw error;
	} finally {
		registers[$cm$registerSlot(componentIdx)] = previous;
		registers.current = previousCurrent;
	}
}
function $cm$withCurrentTaskMetaAsync(registers, args) {
	$cm$validate(args);
	if (!args.fn) throw TypeError("missing fn");
	let { taskID, threadID, componentIdx, fn } = args;
	let previous = registers[$cm$registerSlot(componentIdx)] ?? null;
	let previousCurrent = registers.current ?? null;
	let result;
	try {
		registers.current = registers[$cm$registerSlot(componentIdx)] = {
			taskID,
			threadID,
			componentIdx
		};
		result = fn();
	} catch (error) {
		registers[$cm$registerSlot(componentIdx)] = previous;
		registers.current = previousCurrent;
		throw error;
	}
	if (!$cm$isPromiseLike(result)) {
		registers[$cm$registerSlot(componentIdx)] = previous;
		registers.current = previousCurrent;
		return result;
	}
	return (async () => {
		try {
			return await result;
		} catch (error) {
			throw error;
		} finally {
			registers[$cm$registerSlot(componentIdx)]?.threadID === threadID && registers[$cm$registerSlot(componentIdx)]?.taskID === taskID && (registers[$cm$registerSlot(componentIdx)] = null);
			registers.current?.threadID === threadID && registers.current?.taskID === taskID && (registers.current = null);
		}
	})();
}
const $cm$clearCurrentTaskMeta = async (registers, args) => {
	$cm$validate(args);
	let { taskID, threadID, componentIdx } = args;
	let meta = registers[$cm$registerSlot(componentIdx)];
	if (!meta) throw Error(`missing current thread meta for component idx [${componentIdx}]`);
	if (meta.threadID !== threadID) throw Error(`thread ID [${meta.threadID}] != requested ID [${threadID}]`);
	if (meta.taskID !== taskID) throw Error(`task ID [${meta.taskID}] != requested ID [${taskID}]`);
	if (meta.componentIdx !== componentIdx) throw Error(`component idx [${meta.componentIdx}] != requested idx [${componentIdx}]`);
	registers[$cm$registerSlot(componentIdx)] = null;
	registers.current?.threadID === threadID && registers.current?.taskID === taskID && (registers.current = null);
};
function $cm$withConstructorStatics(constructor, statics) {
	Object.defineProperties(constructor, statics);
	return constructor;
}
function $cm$onNextMacrotask(callback) {
	if (typeof MessageChannel == "function") {
		let channel = new MessageChannel();
		let cancelled = !1;
		channel.port1.onmessage = () => {
			channel.port1.close();
			cancelled || callback();
		};
		channel.port2.postMessage(null);
		return () => {
			cancelled = !0;
			channel.port1.close();
		};
	}
	let handle = setTimeout(callback, 0);
	return () => clearTimeout(handle);
}
const $cm$reportTrap = (context, err) => {
	let { storeTrap, RuntimeError } = context;
	if (storeTrap.onTrap === null || storeTrap.stopped) return;
	if (!(err instanceof RuntimeError) || storeTrap.trapsReported.has(err)) return;
	storeTrap.trapsReported.add(err);
	let trap = $cm$normalizeCoreTrap(context.normalization, err);
	try {
		storeTrap.onTrap(trap);
	} catch (e) {
		queueMicrotask(() => {
			throw e;
		});
	}
};
function $cm$isIdle(context) {
	if (context.storeTrap.error !== null) return !0;
	for (let [componentIdx, metas] of context.tasks) if (componentIdx !== -1 && metas.length > 0) return !1;
	return !0;
}
const $cm$checkIdle = (context) => {
	context.checkCalls?.();
	let { idleWaiters } = context.storeAsyncState;
	if (idleWaiters.size === 0 || !$cm$isIdle(context)) return;
	let waiters = [...idleWaiters];
	idleWaiters.clear();
	for (let resolve of waiters) resolve();
};
const $cm$whenIdle = (context) => {
	if ($cm$isIdle(context)) return Promise.resolve();
	return new Promise((resolve) => {
		context.storeAsyncState.idleWaiters.add(resolve);
	});
};
const $cm$stopInstance = (context) => {
	let { storeTrap, storeAsyncState, asyncState, symbolDispose } = context;
	if (storeTrap.stopped) return;
	storeTrap.stopped = !0;
	let err = new context.RuntimeError("component instance has been stopped");
	storeTrap.error ??= err;
	clearTimeout(storeAsyncState.deadlockCheck);
	storeAsyncState.deadlockCheck = null;
	for (let state of asyncState.values()) state.markTrapped(err);
	for (let reject of storeTrap.stopWaiters) reject(err);
	storeTrap.stopWaiters.clear();
	let pending = [...context.tasks.values()].flat().map((meta) => meta.task);
	for (let task of pending) task.stop(err);
	for (let state of asyncState.values()) state.stop();
	let errors = [];
	for (let channels of context.channels) for (let i = 2, data = channels.data(); i < data.length; i += 2) {
		let channel = data[i];
		if (channel === void 0 || channel === context.RepTable.FREE) continue;
		try {
			channel.onInstanceStop?.();
		} catch (e) {
			errors.push(e);
		}
	}
	let resources = new Set();
	for (let { handles, captures } of storeTrap.resourceTables) for (let i = 2; i < handles.length; i += 2) {
		if ((handles[i] & $cm$tableFlag) !== 0 || !(handles[i + 1] >= $cm$tableOwn)) continue;
		let resource = captures.get(handles[i + 1] - $cm$tableOwn);
		resource !== void 0 && resources.add(resource);
	}
	for (let { captures } of storeTrap.resourceTables) captures.clear();
	storeTrap.resourceTables.length = 0;
	for (let resource of resources) {
		if (storeTrap.disposed.has(resource)) continue;
		try {
			resource[symbolDispose]?.();
		} catch (error) {
			errors.push(error);
		}
	}
	if (errors.length) throw AggregateError(errors, "failed to dispose stopped instance resources");
};
const $cm$initializeStoreTrap = (onTrap = null) => ({
	error: null,
	stopped: !1,
	resourceTables: [],
	stopWaiters: new Set(),
	disposed: new WeakSet(),
	onTrap,
	trapsReported: new WeakSet()
});
const $cm$initializeCoreTrapMessages = (messages) => new Map(Object.entries(messages));
function $cm$normalizeCoreTrap(context, err) {
	let { RuntimeError, messages: trapMessages } = context;
	if (!(err instanceof RuntimeError)) return err;
	let message = trapMessages.get(err.message);
	message !== void 0 && (err.message = message);
	return err;
}
function $cm$describeTask(task) {
	return {
		taskID: task.id(),
		componentIdx: task.componentIdx(),
		state: task.taskState(),
		rootTaskID: task.getRootTask().id()
	};
}
function $cm$attachDeadlockDetail(err, pendingHostOperations, suspendedTasks, exitedTasks, unresolvedRoots) {
	err.deadlockDetail = {
		pendingHostOperations,
		suspendedTasks: [...suspendedTasks].map($cm$describeTask),
		exitedTasks: [...exitedTasks].map($cm$describeTask),
		unresolvedRootTaskIDs: [...unresolvedRoots].map((root) => root.id())
	};
}
function $cm$checkForDeadlock(context) {
	let { storeAsyncState, storeTrap, asyncState } = context;
	if (storeAsyncState.deadlockCheck !== null || storeTrap.error !== null) return;
	storeAsyncState.deadlockCheck = setTimeout(() => {
		storeAsyncState.deadlockCheck = null;
		if (storeTrap.error !== null) return;
		if ($cm$currentSyncCall(storeAsyncState) !== void 0) {
			$cm$checkSyncCallBlocked(context);
			return;
		}
		if (storeAsyncState.pendingHostOperations > 0) return;
		for (let state of asyncState.values()) if (state.hasPendingSchedulerWork()) {
			state.runTickLoop();
			return;
		}
		$cm$trapBlockedStore(context, void 0);
	}, 0);
}
function $cm$currentSyncCall(storeAsyncState) {
	let call = storeAsyncState.syncCalls.at(-1);
	if (call === void 0 || call.task.isResolvedState() || call.task.isRejected()) return;
	return call;
}
function $cm$checkSyncCallBlocked(context) {
	let { storeAsyncState, storeTrap, asyncState } = context;
	if (storeTrap.error !== null || storeTrap.stopped) return !1;
	let call = $cm$currentSyncCall(storeAsyncState);
	if (call === void 0) return !1;
	let hostOperations = storeAsyncState.hostOperationsByComponent;
	if (hostOperations?.has(call.componentIdx) || hostOperations?.has(-1)) return !1;
	for (let state of asyncState.values()) {
		if (state.componentIdx() === call.componentIdx && state.hasSyncCallCandidate()) return !1;
		if (state.hasRunningStackWithin(call)) return !1;
	}
	$cm$trapBlockedStore(context, call);
	return !0;
}
function $cm$trapBlockedStore(context, syncCall) {
	let { RuntimeError, storeAsyncState, storeTrap, asyncState } = context;
	let suspendedTasks = new Set();
	for (let state of asyncState.values()) for (let meta of state.suspendedTaskMetas()) suspendedTasks.add(meta.task);
	let unresolvedRoots = new Set();
	for (let task of suspendedTasks) {
		let root = task.getRootTask();
		root.isResolvedState() || unresolvedRoots.add(root);
	}
	let exitedTasks = new Set();
	for (let state of asyncState.values()) for (let task of state.unresolvedExitedTasks()) {
		exitedTasks.add(task);
		unresolvedRoots.add(task.getRootTask());
	}
	syncCall !== void 0 && unresolvedRoots.add(syncCall.task.getRootTask());
	if (unresolvedRoots.size === 0) return;
	let err = new RuntimeError(syncCall === void 0 ? "wasm trap: deadlock detected: event loop cannot make further progress" : "cannot block a synchronous task before returning");
	$cm$attachDeadlockDetail(err, storeAsyncState.pendingHostOperations, suspendedTasks, exitedTasks, unresolvedRoots);
	storeTrap.error = err;
	for (let root of unresolvedRoots) {
		root.setErrored(err);
		root.reject(err);
	}
	for (let task of [...suspendedTasks, ...exitedTasks]) if (!task.isResolvedState() && unresolvedRoots.has(task.getRootTask())) {
		task.setErrored(err);
		task.reject(err);
	}
	for (let state of asyncState.values()) state.markTrapped(err);
	for (let state of asyncState.values()) {
		state.abandonLockWaiters();
		state.abandonEntrySlotWaiters();
	}
	for (let state of asyncState.values()) state.runTickLoop();
}
function $cm$isWithinSyncCall(task, call) {
	let current = task;
	for (;;) {
		if (current === call.task || current.componentIdx() === call.componentIdx) return !0;
		let subtask = current.getParentSubtask();
		if (!subtask || subtask.isAsync) return !1;
		current = subtask.getParentTask();
	}
}
function $cm$trackHostOperation(context, operation, componentIdx) {
	let { storeAsyncState, asyncState, symbolDispose, storeTrap } = context;
	if (storeTrap.stopped) throw storeTrap.error;
	let result = operation();
	if (!$cm$isPromiseLike(result)) {
		if (storeTrap.stopped) throw storeTrap.error;
		return result;
	}
	return $cm$trackHostPromise(context, result, storeTrap, storeAsyncState, asyncState, symbolDispose, componentIdx);
}
function $cm$trackHostPromise(context, result, storeTrap, storeAsyncState, asyncState, symbolDispose, componentIdx) {
	storeAsyncState.pendingHostOperations++;
	let owner = componentIdx ?? -1;
	let byComponent = storeAsyncState.hostOperationsByComponent ??= new Map();
	byComponent.set(owner, (byComponent.get(owner) ?? 0) + 1);
	let rejectStopped;
	let stopped = new Promise((_, reject) => {
		rejectStopped = reject;
	});
	storeTrap.stopWaiters.add(rejectStopped);
	storeTrap.stopped && rejectStopped(storeTrap.error);
	let tracked = Promise.race([result, stopped]).finally(() => {
		storeTrap.stopWaiters.delete(rejectStopped);
		storeAsyncState.pendingHostOperations--;
		let remaining = (byComponent.get(owner) ?? 0) - 1;
		remaining > 0 ? byComponent.set(owner, remaining) : byComponent.delete(owner);
		if (storeAsyncState.pendingHostOperations < 0) throw Error("negative pending host operation count");
		if (!storeAsyncState.hostWakeupScheduled) {
			storeAsyncState.hostWakeupScheduled = !0;
			queueMicrotask(() => {
				storeAsyncState.hostWakeupScheduled = !1;
				if (storeTrap.stopped) return;
				for (let state of asyncState.values()) state.runTickLoop();
				$cm$checkForDeadlock(context);
			});
		}
	});
	for (let sym of [Symbol.asyncDispose, symbolDispose]) typeof sym == "symbol" && typeof result[sym] == "function" && (tracked[sym] = () => result[sym]());
	return tracked;
}
function $cm$checkMayLeave(context, componentIdx) {
	let { RuntimeError, instanceFlags } = context;
	if (instanceFlags.get(componentIdx)?.value !== 1) throw new RuntimeError("cannot leave component instance");
}
function $cm$recordTrap(context, componentIdx, err, convertsRangeErrors = !1) {
	let { RuntimeError, registers: currentTaskMeta } = context;
	convertsRangeErrors && err instanceof RangeError && (err = new RuntimeError("out of bounds memory access"));
	if (err instanceof RuntimeError) {
		let idx = componentIdx ?? currentTaskMeta.current?.componentIdx;
		idx != null && $cm$getOrCreateAsyncState(context.lookup, idx).markTrapped(err);
	}
	return err;
}
function $cm$getOrCreateAsyncState(context, componentIdx) {
	let { asyncState, ComponentAsyncState } = context;
	let state = asyncState.get(componentIdx);
	if (state === void 0 && !asyncState.has(componentIdx)) {
		state = new ComponentAsyncState({ componentIdx });
		asyncState.set(componentIdx, state);
	}
	return state;
}
const $cm$TICK_DONE = "done";
const $cm$TICK_RESUMED = "resumed";
const $cm$TICK_IDLE = "idle";
function $cm$afterDelay(callback, ms) {
	let handle = setTimeout(callback, ms);
	return () => clearTimeout(handle);
}
function $cm$defineComponentAsyncState() {
	return class ComponentAsyncState {
		#$16;
		static EVENT_HANDLER_EVENTS = ["backpressure-change"];
		static TickResult = {
			DONE: $cm$TICK_DONE,
			RESUMED: $cm$TICK_RESUMED,
			IDLE: $cm$TICK_IDLE
		};
		#$15;
		#$b = !1;
		#$8d;
		#$4f = null;
		#$50 = [];
		#$56 = 0;
		#$21 = null;
		#$24 = [];
		#$23 = null;
		#$4e = !1;
		#$62 = 0;
		#$8b = new Map();
		#$96 = new Set();
		#$26 = null;
		#$95 = !1;
		#$94 = null;
		#$3 = 0;
		#$4 = 0n;
		#$31 = [];
		#$54 = 0n;
		#$92 = null;
		#$57;
		#$51 = !0;
		handles;
		subtasks;
		threads;
		constructor(context, args) {
			this.#$16 = context;
			this.#$15 = args.componentIdx;
			this.handles = new this.#$16.RepTable({
				target: `component [${this.#$15}] handles (waitable objects)`,
				space: $cm$getHandleIndexSpace(this.#$16.indexSpaces, this.#$15)
			});
			this.subtasks = new this.#$16.RepTable({ target: `component [${this.#$15}] subtasks` });
			this.threads = new this.#$16.RepTable({ target: `component [${this.#$15}] threads` });
		}
		componentIdx() {
			return this.#$15;
		}
		get mayLeave() {
			let flags = this.#$16.instanceFlags.get(this.#$15);
			return flags === void 0 ? this.#$51 : flags.value === 1;
		}
		set mayLeave(value) {
			if (typeof value != "boolean") throw TypeError("mayLeave must be a boolean");
			this.#$51 = value;
			let flags = this.#$16.instanceFlags.get(this.#$15);
			flags !== void 0 && (flags.value = +!!value);
		}
		errored() {
			return this.#$26 !== null;
		}
		setErrored(err) {
			if (this.#$26) return;
			err ||= Object.assign(Error("error elswehere (see other component instance error)"), { componentIdx: this.#$15 });
			this.#$26 = err;
		}
		markTrapped(err) {
			if (!(err instanceof this.#$16.RuntimeError)) return !1;
			let trap = $cm$normalizeCoreTrap(this.#$16.normalization, err);
			this.#$95 = !0;
			this.#$94 === null && (this.#$94 = trap);
			this.#$16.storeTrap.error === null && (this.#$16.storeTrap.error = trap);
			this.#$16.reportTrap?.(trap);
			this.#$16.checkIdle?.();
			return !0;
		}
		isTrapped() {
			return this.#$95;
		}
		throwIfInterrupted() {
			if (this.#$16.storeTrap.stopped) throw this.#$16.storeTrap.error;
			if (this.#$95) throw this.#$94 ?? new this.#$16.RuntimeError(this.#$16.cannotEnter);
		}
		throwIfTrapped() {
			if (this.#$16.storeTrap.stopped) throw this.#$16.storeTrap.error;
			if (this.#$95) throw new this.#$16.RuntimeError(this.#$16.cannotEnter);
		}
		callingSyncImport(val) {
			if (val === void 0) return this.#$b;
			if (typeof val != "boolean") throw TypeError("invalid setting for async import");
			let prev = this.#$b;
			this.#$b = val;
			prev === !0 && this.#$b === !1 && this.#notifySyncImportEnd();
		}
		#notifySyncImportEnd() {
			let existing = this.#$8d;
			this.#$8d = void 0;
			existing?.resolve();
		}
		async waitForSyncImportCallEnd() {
			await (this.#$8d ??= $cm$promiseWithResolvers()).promise;
		}
		setBackpressure(v) {
			this.#$3 = v;
			for (let handler of this.#$31.filter((handler) => handler.event === "backpressure-change")) handler.fn(v);
			return this.#$3;
		}
		getBackpressure() {
			return this.#$3;
		}
		incrementBackpressure() {
			let current = this.#$3;
			if (current < 0 || current > 2 ** 16) throw Error(`invalid current backpressure value [${current}]`);
			let newValue = this.getBackpressure() + 1;
			if (newValue >= 2 ** 16) throw new this.#$16.RuntimeError("backpressure counter overflow");
			return this.setBackpressure(newValue);
		}
		decrementBackpressure() {
			let current = this.#$3;
			if (current < 0 || current > 2 ** 16) throw Error(`invalid current backpressure value [${current}]`);
			let newValue = current - 1;
			if (newValue < 0) throw new this.#$16.RuntimeError("backpressure counter underflow");
			return this.setBackpressure(newValue);
		}
		hasBackpressure() {
			return this.#$3 > 0;
		}
		waitForBackpressure() {
			if (!this.hasBackpressure()) return Promise.resolve(null);
			this.addBackpressureWaiter();
			return new Promise((resolve) => {
				let pending = !0;
				let handlerID = this.registerHandler({
					event: "backpressure-change",
					fn: (bp) => {
						if (bp !== 0 || !pending) return;
						pending = !1;
						this.removeHandler({
							event: "backpressure-change",
							handlerID
						});
						this.removeBackpressureWaiter();
						resolve(null);
					}
				});
			});
		}
		registerHandler(args) {
			let { event, fn } = args;
			if (!event) throw Error("missing handler event");
			if (!fn) throw Error("missing handler fn");
			if (!ComponentAsyncState.EVENT_HANDLER_EVENTS.includes(event)) throw Error(`unrecognized event handler [${event}]`);
			let handlerID = this.#$54++;
			this.#$31.push({
				id: handlerID,
				fn,
				event
			});
			return handlerID;
		}
		removeHandler(args) {
			let { event, handlerID } = args;
			this.#$31 = this.#$31.filter((handler) => handler.event !== event || handler.id !== handlerID);
		}
		getBackpressureWaiters() {
			return this.#$4;
		}
		addBackpressureWaiter() {
			this.#$4++;
		}
		removeBackpressureWaiter() {
			this.#$4--;
			if (this.#$4 < 0) throw Error("unexepctedly negative number of backpressure waiters");
		}
		isExclusivelyLocked() {
			return this.#$4f !== null;
		}
		exclusivelyLockedBy(taskID) {
			return this.#$4f === taskID;
		}
		exclusiveLock(taskID) {
			if (taskID == null) throw Error("exclusive lock requires the acquiring task id");
			if (this.#$4f !== null) throw Error(`component [${this.#$15}] exclusive lock held by task [${this.#$4f}], requested by [${taskID}]`);
			this.#$4f = taskID;
		}
		acquireExclusiveLock(taskID) {
			if (taskID == null) throw Error("exclusive lock requires the acquiring task id");
			if (this.#$4f === null) {
				this.#$4f = taskID;
				return;
			}
			if (this.#$4f === taskID) throw Error(`task [${taskID}] already holds the lock for component [${this.#$15}]`);
			return new Promise((resolve) => {
				this.#$50.push({
					taskID,
					resolve
				});
			});
		}
		numWaitingToEnter() {
			return this.#$56;
		}
		addWaitingToEnter() {
			this.#$56++;
		}
		removeWaitingToEnter() {
			if (this.#$56 === 0) throw Error("unexpectedly negative number of tasks waiting to enter");
			this.#$56--;
		}
		hasEnteringTask() {
			return this.#$21 !== null;
		}
		entrySlotBusy(taskID) {
			if (this.#$21 !== null) return !0;
			if (this.#$23 !== null) return this.#$23 !== taskID;
			return this.#$24.length > 0;
		}
		waitForEntrySlot(taskID) {
			return new Promise((resolve) => {
				this.#$24.push({
					taskID,
					resolve
				});
			});
		}
		passEntrySlot(taskID) {
			if (this.#$23 !== taskID) return !1;
			this.#$23 = null;
			this.#handOffEntrySlot();
			return !0;
		}
		#handOffEntrySlot() {
			if (this.#$21 !== null || this.#$23 !== null) return;
			let next = this.#$24.shift();
			if (!next) {
				this.#$8b.size > 0 && this.runTickLoop();
				return;
			}
			this.#$23 = next.taskID;
			next.resolve();
		}
		abandonEntrySlotWaiters() {
			this.#$23 = null;
			for (let waiter of this.#$24.splice(0)) waiter.resolve();
		}
		beginEntry(taskID) {
			if (this.#$21 !== null) throw Error(`task [${taskID}] cannot enter component [${this.#$15}] while task [${this.#$21}] is entering`);
			this.#$23 === taskID && (this.#$23 = null);
			this.#$21 = taskID;
		}
		endEntry(taskID) {
			if (this.#$21 !== taskID) return !1;
			this.#$21 = null;
			this.#handOffEntrySlot();
			return !0;
		}
		abandonLockWaiters() {
			let waiters = this.#$50.splice(0);
			for (let waiter of waiters) waiter.resolve();
		}
		cancelExclusiveLockWaiter(taskID) {
			let idx = this.#$50.findIndex((waiter) => waiter.taskID === taskID);
			if (idx === -1) return !1;
			let [waiter] = this.#$50.splice(idx, 1);
			waiter.resolve();
			return !0;
		}
		exclusiveRelease(taskID) {
			if (this.#$4f !== taskID) return !1;
			this.#$4f = null;
			let handlers = this.#$57;
			if (handlers?.callbacks.length) {
				for (; handlers.next < handlers.callbacks.length;) {
					let index = handlers.next++;
					let fn = handlers.callbacks[index];
					handlers.callbacks[index] = void 0;
					try {
						fn();
					} catch (err) {
						throw err;
					}
				}
				handlers.callbacks.length = 0;
				handlers.next = 0;
			}
			this.#scheduleLockHandoff();
			return !0;
		}
		#scheduleLockHandoff() {
			if (this.#$4e || this.#$50.length === 0) return;
			this.#$4e = !0;
			queueMicrotask(() => {
				this.#$4e = !1;
				if (this.#$4f !== null) return;
				let next = this.#$50.shift();
				if (!next) return;
				this.#$4f = next.taskID;
				next.resolve();
			});
		}
		onNextExclusiveRelease(fn) {
			(this.#$57 ??= {
				callbacks: [],
				next: 0
			}).callbacks.push(fn);
		}
		async waitForExclusiveRelease() {
			for (; this.isExclusivelyLocked();) await new Promise((resolve) => this.onNextExclusiveRelease(resolve));
		}
		#getSuspendedTaskMeta(taskID) {
			let metas = [...this.#$8b.values()].filter((meta) => meta.thread.taskID() === taskID);
			return metas.find((meta) => meta.cancellable && this.suspendedThreadReady(meta.thread)) ?? metas[0];
		}
		suspendTask(args) {
			let { task, ...opts } = args;
			task.endInitialInvocationOnBlock();
			return this.suspendThread({
				thread: task.defaultThread(),
				...opts
			});
		}
		resumeTaskByID(taskID) {
			let meta = this.#getSuspendedTaskMeta(taskID);
			return meta ? this.resumeThread(meta.thread) : !1;
		}
		suspendedTaskReady(taskID) {
			let meta = this.#getSuspendedTaskMeta(taskID);
			return meta ? this.suspendedThreadReady(meta.thread) : !1;
		}
		suspendedTaskCancellable(taskID) {
			return !!this.#getSuspendedTaskMeta(taskID)?.cancellable;
		}
		isTaskSuspended(taskID) {
			return !!this.#getSuspendedTaskMeta(taskID);
		}
		*suspendedTaskMetas() {
			for (let meta of this.#$8b.values()) yield {
				...meta,
				task: meta.thread.task()
			};
		}
		noteUnresolvedExit(task) {
			this.#$96.add(task);
			$cm$checkForDeadlock(this.#$16.deadlock);
		}
		*unresolvedExitedTasks() {
			for (let task of this.#$96) {
				let root = task.getRootTask();
				root.isResolvedState() || root.isRejected() ? this.#$96.delete(task) : yield task;
			}
		}
		#removeSuspendedThreadMeta(thread) {
			let meta = this.#$8b.get(thread);
			this.#$8b.delete(thread);
			return meta;
		}
		suspendThread(args) {
			let { thread, readyFn, cancellable, onResume, suspended = !1, switching = !1 } = args;
			if (thread.componentIdx() !== this.#$15) throw Error("assert: thread component idx should match async state");
			if (this.#$8b.has(thread)) throw Error(`thread [${thread.id()}] already suspended`);
			let promise;
			let resume;
			if (onResume) resume = () => onResume(!thread.isCancelled() && !thread.isRejected() && !this.isTrapped());
			else {
				let resolvers = $cm$promiseWithResolvers();
				promise = resolvers.promise;
				resume = () => resolvers.resolve(!thread.isCancelled() && !thread.isRejected() && !this.isTrapped());
			}
			if (this.#$16.storeTrap.stopped) {
				this.markTrapped(this.#$16.storeTrap.error);
				resume();
				return promise;
			}
			this.#$8b.set(thread, {
				thread,
				cancellable,
				readyFn,
				resume,
				suspended
			});
			thread.notifyProgress();
			this.runTickLoop();
			$cm$checkForDeadlock(this.#$16.deadlock);
			switching || this.checkSyncCallBlocked();
			return promise;
		}
		resumeThread(thread) {
			let meta = this.#removeSuspendedThreadMeta(thread);
			if (!meta) return !1;
			meta.resume();
			return !0;
		}
		markThreadReady(thread) {
			let meta = this.#$8b.get(thread);
			if (!meta || !meta.suspended) return !1;
			meta.suspended = !1;
			meta.readyFn = () => !0;
			this.runTickLoop();
			return !0;
		}
		isThreadSuspended(thread) {
			return this.#$8b.get(thread)?.suspended ?? !1;
		}
		isThreadReady(thread) {
			let meta = this.#$8b.get(thread);
			return !!meta && !meta.suspended && this.suspendedThreadReady(thread);
		}
		suspendedThreadReady(thread) {
			let meta = this.#$8b.get(thread);
			if (!meta) return !1;
			if (!meta.readyFn) throw Error(`suspended thread [${thread.id()}] is missing a readiness function`);
			if (this.isTrapped() || meta.thread.isRejected()) return !0;
			if (!meta.readyFn()) return !1;
			if (!meta.thread.isImplicit()) return !0;
			let task = meta.thread.task();
			return !task.needsExclusiveLock() || !this.isExclusivelyLocked() || this.exclusivelyLockedBy(task.id());
		}
		addPendingTaskStart() {
			this.#$62++;
		}
		removePendingTaskStart() {
			this.#$62--;
		}
		hasPendingSchedulerWork() {
			if (this.#$62 > 0) return !0;
			if (this.#$4e) return !0;
			if (this.#$8b.size === 0 || this.#heldBySyncCall()) return !1;
			for (let meta of this.#$8b.values()) if (this.suspendedThreadReady(meta.thread)) return !0;
			return !1;
		}
		hasSyncCallCandidate() {
			for (let thread of this.#$8b.keys()) {
				if (!thread.hasIndex()) continue;
				if (this.suspendedThreadReady(thread)) return !0;
			}
			return !1;
		}
		hasRunningStackWithin(call) {
			if (this.#$62 > 0 || this.#$4e) return !0;
			let data = this.threads.data();
			for (let i = 2; i < data.length; i += 2) {
				let thread = data[i];
				if (typeof thread != "object" || !thread) continue;
				if (this.#$8b.has(thread) || !$cm$isWithinSyncCall(thread.task(), call)) continue;
				let callee = thread.awaitedCallee();
				if (callee !== null && !this.#calleeLetsCallerRun(callee)) continue;
				return !0;
			}
			return !1;
		}
		#calleeLetsCallerRun(callee) {
			if (callee.isResolvedState() || callee.isRejected()) return !0;
			if (callee.hasEntered()) return !1;
			for (let state of this.#$16.deadlock.asyncState.values()) if (state.componentIdx() === callee.componentIdx()) return !state.isTaskSuspended(callee.id());
			return !0;
		}
		checkSyncCallBlocked() {
			return $cm$checkSyncCallBlocked(this.#$16.deadlock);
		}
		beginSyncCall(task) {
			this.#$16.deadlock.storeAsyncState.syncCalls.push({
				componentIdx: this.#$15,
				task
			});
		}
		endSyncCall(task) {
			let storeAsyncState = this.#$16.deadlock.storeAsyncState;
			let syncCalls = storeAsyncState.syncCalls;
			if (syncCalls.length === 1 && syncCalls[0].task === task) syncCalls.pop();
			else {
				let idx = syncCalls.findIndex((call) => call.task === task);
				if (idx === -1) return;
				syncCalls.splice(idx, 1);
			}
			let top = syncCalls.at(-1);
			let held = storeAsyncState.heldResumptions;
			for (let i = 0; i < held.length;) {
				let { task: heldTask, resume } = held[i];
				if (top !== void 0 && !$cm$isWithinSyncCall(heldTask, top)) {
					i++;
					continue;
				}
				held.splice(i, 1);
				resume();
			}
			for (let state of this.#$16.deadlock.asyncState.values()) state.hasPendingSchedulerWork() && state.runTickLoop();
		}
		resumeWhenNotHeld(task, resume) {
			let storeAsyncState = this.#$16.deadlock.storeAsyncState;
			let call = storeAsyncState.syncCalls.at(-1);
			if (call === void 0 || task == null || $cm$isWithinSyncCall(task, call)) {
				resume();
				return;
			}
			storeAsyncState.heldResumptions.push({
				task,
				resume
			});
		}
		#heldBySyncCall() {
			let top = this.#$16.deadlock.storeAsyncState.syncCalls.at(-1);
			return top !== void 0 && top.componentIdx !== this.#$15;
		}
		stop() {
			this.#$92?.();
			this.#$92 = null;
			this.abandonLockWaiters();
			this.abandonEntrySlotWaiters();
			let held = this.#$16.deadlock.storeAsyncState.heldResumptions;
			for (let i = 0; i < held.length;) {
				if (held[i].task.componentIdx() !== this.#$15) {
					i++;
					continue;
				}
				let [{ resume }] = held.splice(i, 1);
				resume();
			}
			for (let thread of [...this.#$8b.keys()]) this.resumeThread(thread);
		}
		runTickLoop() {
			if (this.#$16.storeTrap.stopped || this.#$92 !== null) return;
			let run = () => {
				if (this.#$16.storeTrap.stopped) {
					this.#$92 = null;
					return;
				}
				let result = this.tick();
				if (this.#$16.storeTrap.stopped || result === $cm$TICK_DONE) {
					this.#$92 = null;
					return;
				}
				result === $cm$TICK_IDLE && $cm$checkForDeadlock(this.#$16.deadlock);
				this.#$92 = result === $cm$TICK_RESUMED ? $cm$onNextMacrotask(run) : $cm$afterDelay(run, 10);
			};
			this.#$92 = $cm$onNextMacrotask(run);
		}
		tick() {
			let held = this.#heldBySyncCall();
			for (let [thread, meta] of this.#$8b) {
				if (!meta || !meta.readyFn) throw Error(`missing/invalid thread meta despite thread [${thread.id()}] being present`);
				if (this.isTrapped() || meta.thread.isRejected()) {
					this.resumeThread(thread);
					return $cm$TICK_RESUMED;
				}
				if (held || !this.suspendedThreadReady(thread)) continue;
				this.resumeThread(thread);
				return $cm$TICK_RESUMED;
			}
			return this.#$8b.size > 0 ? $cm$TICK_IDLE : $cm$TICK_DONE;
		}
		createWaitable(args) {
			let Waitable = this.#$16.Waitable;
			if (!Waitable) throw TypeError("this component state does not support waitables");
			return new Waitable({ target: args?.target });
		}
	};
}
let $cm$sharedComponentAsyncState;
function $cm$initializeComponentAsyncStateClass(context) {
	let ComponentAsyncState = $cm$sharedComponentAsyncState ??= $cm$defineComponentAsyncState();
	class ContextComponentAsyncState extends ComponentAsyncState {
		constructor(options) {
			super(context, options);
		}
	}
	return $cm$withConstructorStatics(ContextComponentAsyncState, {
		EVENT_HANDLER_EVENTS: {
			value: [...ComponentAsyncState.EVENT_HANDLER_EVENTS],
			enumerable: !0
		},
		TickResult: {
			value: { ...ComponentAsyncState.TickResult },
			enumerable: !0
		}
	});
}
const $cm$postReturnTrap = (context, componentIdx, error) => {
	let trap;
	if (error instanceof context.RuntimeError) trap = error;
	else {
		let message = /call stack|stack overflow|too much recursion/i.test(error?.message ?? "") ? context.stackOverflow : context.uncaughtException;
		trap = new context.RuntimeError(message, { cause: error });
	}
	$cm$getOrCreateAsyncState(context.lookup, componentIdx).markTrapped(trap);
	return trap;
};
function $cm$getCurrentTask(_context, componentIdx, taskID) {
	if (componentIdx == null) throw Error("missing component idx");
	let taskMetas = _context.tasks.get(componentIdx);
	if (taskMetas === void 0 || taskMetas.length === 0) return;
	let last = taskMetas[taskMetas.length - 1];
	if (taskID) return last.task.id() === taskID ? last : taskMetas.find((meta) => meta.task.id() === taskID);
	let current = _context.registers[$cm$registerSlot(componentIdx)];
	if (current && current.taskID !== void 0) {
		let currentMeta = last.task.id() === current.taskID ? last : taskMetas.find((meta) => meta.task.id() === current.taskID);
		if (currentMeta) return currentMeta;
	}
	let taskMeta = taskMetas[taskMetas.length - 1];
	if (!taskMeta || !taskMeta.task) return;
	return taskMeta;
}
function $cm$createNewCurrentImplicitThread(_context, args) {
	let { componentIdx, isAsync, isManualAsync, preserveFutureResult, entryFnName, callbackFnName, getCallbackFn, stringEncoding, errHandling, getCalleeParamsFn, resultPtr, callingWasmExport, indexOnEntry } = args;
	if (componentIdx == null) throw Error("missing/invalid component instance index while starting task");
	let taskMetas = _context.tasks.get(componentIdx);
	let callbackFn = getCallbackFn ? getCallbackFn() : null;
	let newTask = new _context.AsyncTask({
		componentIdx,
		isAsync,
		isManualAsync,
		preserveFutureResult,
		entryFnName,
		callbackFn,
		callbackFnName,
		stringEncoding,
		getCalleeParamsFn,
		resultPtr,
		errHandling,
		callingWasmExport
	});
	let thread = newTask.addThread(new _context.AsyncThread({
		componentIdx,
		task: newTask
	}), { indexOnEntry });
	let newTaskID = newTask.id();
	let newTaskMeta = {
		id: newTaskID,
		componentIdx,
		task: newTask
	};
	_context.taskIds.push(newTaskID);
	_context.componentIdxs.push(componentIdx);
	if (taskMetas) taskMetas.push(newTaskMeta);
	else {
		taskMetas = [newTaskMeta];
		_context.tasks.set(componentIdx, [newTaskMeta]);
	}
	return {
		task: newTask,
		taskID: newTaskID,
		thread,
		threadID: thread.id()
	};
}
function $cm$clearCurrentThread(_context, componentIdx, taskID, options = {}) {
	if (componentIdx == null) throw Error("missing/invalid component instance index while ending current task");
	let tasks = _context.tasks.get(componentIdx);
	if (!tasks || !Array.isArray(tasks)) throw Error("missing/invalid tasks for component instance while ending task");
	if (tasks.length == 0) throw Error(`no current tasks for component instance [${componentIdx}] while ending task`);
	let lastIdx = tasks.length - 1;
	let taskIdx = taskID === void 0 || tasks[lastIdx].id === taskID ? lastIdx : tasks.findIndex((meta) => meta.id === taskID);
	if (taskIdx === -1) return;
	let taskMeta = tasks[taskIdx];
	if (!options.preserveTask) {
		taskIdx === lastIdx ? tasks.pop() : tasks.splice(taskIdx, 1);
		_context.checkIdle?.();
	}
	let { taskIds, componentIdxs } = _context;
	if (taskIds.length > 0 && taskIds[taskIds.length - 1] === taskMeta.id) {
		taskIds.pop();
		componentIdxs.pop();
	} else {
		let globalTaskIdx = taskIds.lastIndexOf(taskMeta.id);
		if (globalTaskIdx !== -1) {
			taskIds.splice(globalTaskIdx, 1);
			componentIdxs.splice(globalTaskIdx, 1);
		}
	}
	return taskMeta.task;
}
const $cm$RESOURCE_TABLE_OWN = 2 ** 32;
const $cm$MAX_HANDLE_INDEX = 2 ** 28 - 1;
const $cm$tableFlag = $cm$RESOURCE_TABLE_FLAG;
const $cm$tableOwn = $cm$RESOURCE_TABLE_OWN;
const $cm$getHandleIndexSpace = (spaces, key) => {
	let space = spaces.get(key);
	if (space === void 0) {
		space = {
			next: 1,
			free: [],
			alloc() {
				if (this.free.length > 0) return this.free.pop();
				if (this.next > $cm$MAX_HANDLE_INDEX) throw new WebAssembly.RuntimeError("handle table full");
				return this.next++;
			},
			release(index) {
				this.free.push(index);
			}
		};
		spaces.set(key, space);
	}
	return space;
};
const $cm$tableCreateOwn = (spaces, table, rep, trackRep = !0) => {
	rep >>>= 0;
	trackRep && table._createdReps.add(rep);
	let handle = $cm$getHandleIndexSpace(spaces, table._componentIdx ?? table).alloc();
	table[handle * 2] = 0;
	table[handle * 2 + 1] = rep + $cm$RESOURCE_TABLE_OWN;
	return handle;
};
const $cm$tableRemove = (context, table, handle, requireOwn = !1) => {
	let scope = table[handle * 2];
	let value = $cm$checkedEntryValue(context, table, handle, scope);
	let own = value >= $cm$RESOURCE_TABLE_OWN;
	let rep = own ? value - $cm$RESOURCE_TABLE_OWN : value;
	if (requireOwn && !own) throw new context.RuntimeError("cannot lift a borrow handle as own");
	if (own && scope !== 0) throw new context.RuntimeError("cannot remove owned resource while borrowed");
	let borrowTask = own ? void 0 : context.scopeTasks.get(scope);
	table[handle * 2] = $cm$RESOURCE_TABLE_FLAG;
	table[handle * 2 + 1] = 0;
	$cm$getHandleIndexSpace(context.indexSpaces, table._componentIdx ?? table).release(handle);
	borrowTask?.removeBorrowedHandle();
	return {
		rep,
		scope,
		own
	};
};
const $cm$isInt8 = (value) => typeof value == "number" && value === value << 24 >> 24;
const $cm$isUint8 = (value) => typeof value == "number" && value === (value & 255);
const $cm$isInt16 = (value) => typeof value == "number" && value === value << 16 >> 16;
const $cm$isUint16 = (value) => typeof value == "number" && value === (value & 65535);
const $cm$isInt32 = (value) => typeof value == "number" && value === (value | 0);
const $cm$isUint32 = (value) => typeof value == "number" && value === value >>> 0;
const $cm$isInt64 = (value) => typeof value == "bigint" && value === BigInt.asIntN(64, value);
const $cm$isUint64 = (value) => typeof value == "bigint" && value === BigInt.asUintN(64, value);
function $cm$invalidNumericPrimitive(type, value) {
	throw TypeError(`invalid ${type} value [${value}]`);
}
const $cm$toUint32 = (context, value) => {
	context.strict && !$cm$isUint32(value) && $cm$invalidNumericPrimitive("u32", value);
	return value >>> 0;
};
const $cm$toUint64 = (context, value) => {
	let converted = BigInt(value);
	context.strict && !$cm$isUint64(converted) && $cm$invalidNumericPrimitive("u64", converted);
	return BigInt.asUintN(64, converted);
};
const $cm$isValidNumericPrimitive = (type, value) => {
	switch (type) {
		case "bool": return value === 0 || value === 1;
		case "s8": return $cm$isInt8(value);
		case "u8": return $cm$isUint8(value);
		case "s16": return $cm$isInt16(value);
		case "u16": return $cm$isUint16(value);
		case "s32": return $cm$isInt32(value);
		case "u32": return $cm$isUint32(value);
		case "s64": return $cm$isInt64(value);
		case "u64": return $cm$isUint64(value);
		case "f32":
		case "f64": return typeof value == "number";
		default: return !1;
	}
};
const $cm$requireValidNumericPrimitive = (type, value) => {
	$cm$isValidNumericPrimitive(type, value) || $cm$invalidNumericPrimitive(type, value);
	return !0;
};
const $cm$emptyFunc = () => {};
const $cm$dataView = (context, memory) => context.view.buffer === memory.buffer ? context.view : context.view = new DataView(memory.buffer);
const $cm$nonAscii = /[^\x00-\x7f]/;
function $cm$requireString(value) {
	if (typeof value != "string") throw TypeError("expected a string, received [" + typeof value + "]");
	return value;
}
function $cm$utf8Size(s) {
	if (s.length >= 256 && !$cm$nonAscii.test(s)) return s.length;
	let len = 0;
	for (let i = 0; i < s.length; i++) {
		let ch = s.charCodeAt(i);
		if (ch < 128) len += 1;
		else if (ch < 2048) len += 2;
		else if (ch >= 55296 && ch <= 56319 && i + 1 < s.length && (s.charCodeAt(i + 1) & 64512) == 56320) {
			len += 4;
			i++;
		} else len += 3;
	}
	return len;
}
function $cm$writeUtf8(encoder, s, ptr, len, memory, shortAscii = !1) {
	let out = new Uint8Array(memory.buffer, ptr, len);
	if (shortAscii && len <= 32 && len === s.length) {
		for (let i = 0; i < len; i++) out[i] = s.charCodeAt(i);
		return {
			ptr,
			len
		};
	}
	let { read, written } = encoder.encodeInto(s, out);
	(read !== s.length || written !== len) && $cm$finishUtf8(s, read, out, written);
	return {
		ptr,
		len
	};
}
function $cm$finishUtf8(s, read, out, written) {
	let failure = "failed to encode whole string";
	if (read >>> 0 !== read || read > s.length || written >>> 0 !== written || written > out.length) throw Error(failure);
	if (read > 0 && (s.charCodeAt(read - 1) & 64512) == 55296 && (s.charCodeAt(read) & 64512) == 56320) throw Error(failure);
	for (let i = read; i < s.length; i++) {
		let scalar = s.charCodeAt(i);
		let size = 3;
		if (scalar < 128) size = 1;
		else if (scalar < 2048) size = 2;
		else if ((scalar & 63488) == 55296) {
			let next = s.charCodeAt(i + 1);
			if (scalar < 56320 && (next & 64512) == 56320) {
				scalar = 65536 + (scalar - 55296 << 10) + (next - 56320);
				size = 4;
				i++;
			} else scalar = 65533;
		}
		if (written + size > out.length) throw Error(failure);
		if (size === 1) {
			out[written++] = scalar;
			continue;
		}
		if (size === 2) out[written++] = 192 | scalar >> 6;
		else if (size === 3) out[written++] = 224 | scalar >> 12;
		else {
			out[written++] = 240 | scalar >> 18;
			out[written++] = 128 | scalar >> 12 & 63;
		}
		size > 2 && (out[written++] = 128 | scalar >> 6 & 63);
		out[written++] = 128 | scalar & 63;
	}
	if (written !== out.length) throw Error(failure);
}
const $cm$utf8Encode = (encoder, value, realloc, memory, shortAscii = !1) => {
	let s = $cm$requireString(value);
	if (s.length === 0) return {
		ptr: 1,
		len: 0
	};
	let len = $cm$utf8Size(s);
	return $cm$writeUtf8(encoder, s, realloc(0, 0, 1, len), len, memory, shortAscii);
};
const $cm$MAX_LENGTH = 2 ** 28 - 1;
function $cm$defineRepTable() {
	return class RepTable {
		#$16;
		#$87;
		#$18 = [0, null];
		#$7f = 0;
		target;
		#$82 = null;
		constructor(context, store, args) {
			this.#$16 = context;
			this.#$87 = store;
			this.target = args?.target;
			this.#$82 = args?.space ?? null;
		}
		data() {
			return this.#$18;
		}
		#slot(rep) {
			if (!Number.isInteger(rep) || rep <= 0 || rep > $cm$MAX_LENGTH) return -1;
			let idx = rep * 2;
			return idx < this.#$18.length ? idx : -1;
		}
		insert(val) {
			if (this.#$82 !== null) {
				let rep = this.#$82.alloc();
				this.#$18[rep * 2] = val;
				this.#$18[rep * 2 + 1] = null;
				this.#$7f += 1;
				return rep;
			}
			let freeIdx = this.#$18[0];
			if (freeIdx === 0) {
				let rep = this.#$18.length >> 1;
				if (rep > $cm$MAX_LENGTH) throw new this.#$16.RuntimeError("handle table full");
				this.#$18.push(val);
				this.#$18.push(null);
				this.#$7f += 1;
				return rep;
			}
			let placementIdx = freeIdx * 2;
			SAFETY: if (this.#$18[placementIdx] !== this.#$87.free) throw Error("corrupt rep table freelist: head does not point at a freed slot");
			this.#$18[0] = this.#$18[placementIdx + 1];
			this.#$18[placementIdx] = val;
			this.#$18[placementIdx + 1] = null;
			this.#$7f += 1;
			return freeIdx;
		}
		get(rep) {
			if (rep === 0) throw new this.#$16.RuntimeError("invalid resource rep during get, (cannot be 0)");
			let baseIdx = this.#slot(rep);
			if (baseIdx < 0) return;
			let val = this.#$18[baseIdx];
			if (val === this.#$87.free) return;
			return val;
		}
		contains(rep) {
			if (rep === 0) throw new this.#$16.RuntimeError("invalid resource rep during contains, (cannot be 0)");
			let baseIdx = this.#slot(rep);
			if (baseIdx < 0) return !1;
			let val = this.#$18[baseIdx];
			return val !== this.#$87.free && !!val;
		}
		remove(rep) {
			if (rep === 0) throw new this.#$16.RuntimeError("invalid resource rep during remove, (cannot be 0)");
			let baseIdx = this.#slot(rep);
			if (baseIdx < 0) throw new this.#$16.RuntimeError(`unknown handle index ${rep >>> 0}`);
			if (this.#$82 !== null) {
				let val = this.#$18[baseIdx];
				if (val === void 0 || val === this.#$87.free) throw new this.#$16.RuntimeError(`unknown handle index ${rep >>> 0}`);
				this.#$18[baseIdx] = this.#$87.free;
				this.#$18[baseIdx + 1] = null;
				--this.#$7f;
				this.#$82.release(rep);
				return val;
			}
			let val = this.#$18[baseIdx];
			if (val === this.#$87.free) throw new this.#$16.RuntimeError(`double removal of rep [${rep >>> 0}] (already freed)`);
			this.#$18[baseIdx] = this.#$87.free;
			this.#$18[baseIdx + 1] = this.#$18[0];
			this.#$18[0] = rep;
			--this.#$7f;
			return val;
		}
		size() {
			return this.#$7f;
		}
		clear() {
			if (this.#$82) for (let rep = 1; rep < this.#$18.length / 2; rep++) this.#$18[rep * 2 + 1] === null && this.#$18[rep * 2] !== this.#$87.free && this.#$82.release(rep);
			this.#$7f = 0;
			this.#$18 = [0, null];
		}
	};
}
let $cm$sharedRepTable;
function $cm$initializeRepTableClass(context) {
	let RepTable = $cm$sharedRepTable ??= $cm$defineRepTable();
	let store = { free: Symbol("RepTable.free") };
	class ContextRepTable extends RepTable {
		constructor(options) {
			super(context, store, options);
		}
	}
	return $cm$withConstructorStatics(ContextRepTable, { FREE: {
		value: store.free,
		enumerable: !0
	} });
}
const $cm$initializeAsyncDeterminism = (mode) => mode;
const $cm$initializeRuntimeErrorConstructor = (platform) => platform.RuntimeError;
const $cm$initializeFileCompileCache = (nodejsCompat) => ({
	node: !!(nodejsCompat && globalThis.process?.versions?.node),
	fs: void 0
});
const $cm$coinFlip = () => Math.random() > .5;
const $cm$base64Compile = (context, encoded) => {
	let bytes = typeof Uint8Array.fromBase64 == "function" ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded), (byte) => byte.charCodeAt(0));
	return context.WebAssembly.compile(bytes);
};
const $cm$fetchCompile = async (context, url) => {
	if (url.protocol === "file:" && context.nodejsCompat && context.fileCache.node) {
		let moduleUrl = new URL("node:fs/promises");
		context.fileCache.fs ??= await import(moduleUrl.href);
		return context.WebAssembly.compile(await context.fileCache.fs.readFile(url));
	}
	return fetch(url).then(context.WebAssembly.compileStreaming);
};
const $cm$instantiateCore = (platform, module, imports) => platform.instantiate(module, imports);
const $cm$getErrorPayload = (hasOwnProperty, error) => {
	if (error && hasOwnProperty.call(error, "payload")) return error.payload;
	if (error instanceof Error) throw error;
	return error;
};
const $cm$throwUninitialized = () => {
	throw TypeError("Wasm uninitialized use `await $init` first");
};
function $cm$resolveThread(context, meta) {
	if (!meta || meta.componentIdx === -1 || !meta.threadID) return;
	let { threads } = $cm$getOrCreateAsyncState(context.lookup, meta.componentIdx);
	let thread = threads.get(meta.threadID);
	return thread && thread.taskID() === meta.taskID ? thread : void 0;
}
function $cm$loadSlots(globals, next) {
	let previous = globals.storage;
	if (previous === next) return;
	for (let slot = 0; slot < 2; slot++) {
		previous !== void 0 && (previous[slot] = globals.slots[slot].value);
		next !== void 0 && (globals.slots[slot].value = next[slot]);
	}
	globals.storage = next;
	globals.loaded.value = next === void 0 ? 0 : 1;
}
function $cm$syncInstance(context, globals) {
	let { registers } = context;
	if (registers.freshContextSlots !== void 0) {
		$cm$loadSlots(globals, void 0);
		return;
	}
	let own = $cm$resolveThread(context, registers[globals.componentIdx]);
	globals.followsExecutingTask = own === void 0;
	let thread = own ?? $cm$resolveThread(context, registers.current);
	$cm$loadSlots(globals, thread?.componentIdx() === globals.componentIdx ? thread.storage : void 0);
}
function $cm$syncContextSlots(registers) {
	let state = registers.contextSlots;
	if (state === void 0) return;
	for (let globals of state.components) $cm$syncInstance(state.context, globals);
}
function $cm$guardCannotLeave(context, componentIdx, fn, freshContextSlots = !1) {
	let { registers } = context;
	return (...args) => {
		let state = $cm$getOrCreateAsyncState(context.lookup, componentIdx);
		let previousMayLeave = state.mayLeave;
		state.mayLeave = !1;
		if (freshContextSlots) {
			let slots = [0, 0];
			registers.freshContextSlots = slots;
			let globals = registers.contextSlots?.components.find((other) => other.componentIdx === componentIdx);
			globals !== void 0 && $cm$loadSlots(globals, slots);
		}
		try {
			return fn(...args);
		} finally {
			freshContextSlots && (registers.freshContextSlots = void 0);
			state.mayLeave = previousMayLeave;
		}
	};
}
const $cm$NONE$1 = [];
const $cm$TASK_INITIAL = "initial";
const $cm$TASK_CANCEL_PENDING = "cancel-pending";
const $cm$TASK_CANCEL_DELIVERED = "cancel-delivered";
const $cm$TASK_RESOLVED = "resolved";
function $cm$defineAsyncTask() {
	return class AsyncTask {
		#$16;
		#$87;
		static State = {
			INITIAL: $cm$TASK_INITIAL,
			CANCELLED: "cancelled",
			CANCEL_PENDING: $cm$TASK_CANCEL_PENDING,
			CANCEL_DELIVERED: $cm$TASK_CANCEL_DELIVERED,
			RESOLVED: $cm$TASK_RESOLVED
		};
		static BlockResult = {
			CANCELLED: "block.cancelled",
			NOT_CANCELLED: "block.not-cancelled"
		};
		#id;
		#$15;
		#$85;
		#$44;
		#$46;
		#$c = !0;
		#$4d = !1;
		#$65;
		#$22;
		#$59 = null;
		#$66 = null;
		#$11;
		#$72;
		#$6c;
		#$13 = !1;
		#$14;
		#$12 = !1;
		#$6d = !1;
		#$27;
		#$73;
		#$53 = null;
		#$52 = null;
		#$4c = void 0;
		#$8 = null;
		#$9 = null;
		#$63 = null;
		#$2d = null;
		#$a = null;
		#$36 = !1;
		#$2a = !1;
		#$8c = !1;
		#$7c = null;
		#$7d = null;
		#$5b = null;
		#$25;
		#$7b = null;
		#$78;
		#$75 = 0;
		#$76 = null;
		#$77 = !1;
		#$8a = null;
		#$29;
		#$91;
		#$20 = !1;
		#$28 = !1;
		#$26 = null;
		get storage() {
			return this.defaultThread().storage;
		}
		cancelled = !1;
		cancelRequested = !1;
		alwaysTaskReturn = !1;
		returnCalls = 0;
		tmpRetI64HighBits = 0;
		constructor(context, store, opts) {
			this.#$16 = context;
			this.#$87 = store;
			this.#id = ++store.id;
			this.#$78 = ++this.#$16.scopeCounter.value;
			store.scopeTasks?.set(this.#$78, this);
			if (opts?.componentIdx === void 0) throw TypeError("missing component id during task creation");
			this.#$15 = opts.componentIdx;
			this.#$85 = $cm$TASK_INITIAL;
			this.#$44 = opts.isAsync ?? !1;
			this.#$46 = opts.isManualAsync ?? !1;
			this.#$65 = opts.preserveFutureResult ?? !1;
			this.#$22 = opts.entryFnName;
			this.#$c = opts.callingWasmExport !== !1;
			if (this.#$44 || this.#$46) {
				this.#ensureCompletionPromise();
				(this.#$59 ??= []).push((results) => {
					if (this.#$5b !== null) return;
					this.#$14 = results;
					this.#$12 = !0;
				});
			}
			opts.callbackFn && (this.#$8 = opts.callbackFn);
			opts.callbackFnName && (this.#$9 = opts.callbackFnName);
			opts.getCalleeParamsFn && (this.#$2d = opts.getCalleeParamsFn);
			opts.parentSubtask && (this.#$5b = opts.parentSubtask);
			opts.errHandling && (this.#$25 = opts.errHandling);
			opts.stringEncoding && (this.#$7d = opts.stringEncoding);
		}
		taskState() {
			return this.#$85;
		}
		id() {
			return this.#id;
		}
		componentIdx() {
			return this.#$15;
		}
		entryFnName() {
			return this.#$22;
		}
		resourceScopeId() {
			return this.#$78;
		}
		addBorrowedHandle() {
			if (this.#$77) throw Error("cannot add a borrow to an exited resource scope");
			this.#$75++;
		}
		removeBorrowedHandle() {
			if (this.#$75 === 0) throw Error("resource borrow count underflow");
			this.#$75--;
		}
		addResourceLender(table, handle) {
			if (this.#$77) throw Error("cannot add a lender to an exited resource scope");
			(this.#$76 ??= []).push({
				table,
				handle
			});
		}
		validateResourceBorrowScope() {
			if (this.#$77) return;
			if (this.#$16.storeTrap.stopped) {
				this.#$76 = null;
				this.#$77 = !0;
				this.#$87.scopeTasks?.delete(this.#$78);
				return;
			}
			if (this.#$75 !== 0) throw new this.#$16.RuntimeError("borrow handles still remain at the end of the call");
			for (let { table, handle } of this.#$76 ?? $cm$NONE$1) {
				let idx = handle * 2;
				let lendCount = table[idx];
				if (!Number.isInteger(lendCount) || lendCount <= 0 || lendCount >= 2 ** 30) throw Error("invalid resource lender state at scope exit");
				table[idx] = lendCount - 1;
			}
			this.#$76 = null;
			this.#$77 = !0;
			this.#$87.scopeTasks?.delete(this.#$78);
		}
		#ensureCompletionPromise() {
			if (this.#$11 === void 0) {
				let { promise, resolve, reject } = $cm$promiseWithResolvers();
				this.#$11 = promise;
				this.#$72 = resolve;
				this.#$6c = reject;
				promise.then($cm$emptyFunc, $cm$emptyFunc);
			}
			return this.#$11;
		}
		#settleCompletionPromise() {
			if (this.#$13 || !this.#$12) return;
			this.#$13 = !0;
			this.#ensureCompletionPromise();
			let resolve = this.#$72;
			let reject = this.#$6c;
			this.#$26 === null ? this.#$6d ? reject(this.#$14) : this.#$65 && this.#$16.FutureValue && this.#$14 instanceof this.#$16.FutureValue ? this.#$14.resolveAsValue(resolve) : resolve(this.#$14) : reject(this.#$26);
		}
		completionPromise() {
			return this.#ensureCompletionPromise();
		}
		settleCompletion() {
			this.#settleCompletionPromise();
		}
		exitPromise() {
			if (this.#$27 === void 0) {
				if (this.#$28) this.#$27 = Promise.resolve();
				else {
					let { promise, resolve } = $cm$promiseWithResolvers();
					this.#$27 = promise;
					this.#$73 = resolve;
				}
			}
			return this.#$27;
		}
		waitForProgress() {
			let { promise, resolve } = $cm$promiseWithResolvers();
			(this.#$66 ??= []).push(resolve);
			return promise;
		}
		notifyProgress() {
			let waiters = this.#$66;
			if (waiters === null) return;
			this.#$66 = null;
			for (let resolve of waiters) resolve();
		}
		isAsync() {
			return this.#$44;
		}
		isManualAsync() {
			return this.#$46;
		}
		isSync() {
			return !this.isAsync();
		}
		getErrHandling() {
			return this.#$25;
		}
		hasCallback() {
			return this.#$8 !== null;
		}
		getReturnMemoryIdx() {
			return this.#$53;
		}
		setReturnMemoryIdx(idx) {
			if (idx === null) return;
			this.#$53 = idx;
		}
		getReturnMemory() {
			return this.#$52;
		}
		getReturnStringEncoding() {
			return this.#$7d;
		}
		getLiftMemory() {
			return this.#$4c;
		}
		setLiftMemory(m) {
			this.#$4c = m;
		}
		setReturnMemory(m) {
			if (m === null) return;
			this.#$52 = m;
		}
		setReturnLowerFns(fns) {
			this.#$7b = fns;
		}
		getReturnLowerFns() {
			return this.#$7b;
		}
		setCalleeIsAsync(value) {
			if (typeof value != "boolean") throw TypeError("callee async state must be a boolean");
			this.#$a = value;
		}
		setParentSubtask(subtask) {
			if (!subtask || !this.#$16.AsyncSubtask || !(subtask instanceof this.#$16.AsyncSubtask)) return;
			if (this.#$5b) throw Error("parent subtask can only be set once");
			this.#$5b = subtask;
		}
		getParentSubtask() {
			return this.#$5b;
		}
		getRootTask() {
			let currentSubtask = this.getParentSubtask();
			let task = this;
			for (; currentSubtask;) {
				task = currentSubtask.getParentTask();
				currentSubtask = task.getParentSubtask();
			}
			return task;
		}
		setPostReturnFn(f) {
			if (!f) return;
			if (this.#$63) throw Error("postReturn fn can only be set once");
			this.#$63 = f;
		}
		setCallbackFn(f, name) {
			if (!f) return;
			if (this.#$8) throw Error("callback fn can only be set once");
			this.#$8 = f;
			this.#$9 = name;
		}
		getCallbackFnName() {
			if (!this.#$9) return;
			return this.#$9;
		}
		runCallbackFn(...args) {
			if (!this.#$8) throw Error("no callback function has been set for task");
			if (this.#$8._jcoMaySuspend === !1) return $cm$withCurrentTaskMeta(this.#$16.registers, {
				taskID: this.#id,
				threadID: this.defaultThread().id(),
				componentIdx: this.#$15,
				fn: () => this.#$8.apply(null, args)
			});
			return $cm$withCurrentTaskMetaAsync(this.#$16.registers, {
				taskID: this.#id,
				threadID: this.defaultThread().id(),
				componentIdx: this.#$15,
				fn: () => this.#$8.apply(null, args)
			});
		}
		getCalleeParams() {
			if (!this.#$2d) throw Error("missing/invalid getCalleeParamsFn");
			return this.#$2d();
		}
		mayBlock() {
			return this.isAsync() || this.isManualAsync() || this.isResolvedState() || this.#$2a;
		}
		setFuncTypeIsAsync(v) {
			this.#$2a = v;
		}
		beginSyncCall() {
			if (this.#$8c || this.#$2a || this.#$15 === -1 || this.isResolvedState()) return;
			this.#$8c = !0;
			$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15).beginSyncCall(this);
		}
		#beginGuestSyncCall() {
			this.#$c && this.beginSyncCall();
		}
		#endSyncCall() {
			if (!this.#$8c) return;
			this.#$8c = !1;
			$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15).endSyncCall(this);
		}
		setReturnResultTypeIdx(v) {
			this.#$7c = v;
		}
		returnResultTypeIdx() {
			return this.#$7c;
		}
		mayEnter(task) {
			let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			if (cstate.hasBackpressure()) return !1;
			if (!cstate.callingSyncImport()) return !1;
			if (!Reflect.get(cstate, "callingSyncExport") || task.isAsync) return !1;
			return !0;
		}
		enterSync() {
			if (this.needsExclusiveLock()) {
				let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
				cstate.isExclusivelyLocked() ? this.#$4d = !0 : cstate.exclusiveLock(this.#id);
			}
			this.#indexImplicitThread();
			this.#beginGuestSyncCall();
			return !0;
		}
		tryEnter() {
			if (this.#$20) throw Error(`task with ID [${this.#id}] should not be entered twice`);
			if (this.deliverPendingCancel({ cancellable: !0 })) {
				this.cancel();
				return !1;
			}
			let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			if (!this.#isAsyncEntry()) {
				this.#$20 = !0;
				this.#indexImplicitThread();
				this.#beginGuestSyncCall();
				return !0;
			}
			if (cstate.numWaitingToEnter() > 0 || !this.#mayEnter(cstate)) return null;
			this.needsExclusiveLock() && cstate.exclusiveLock(this.#id);
			if (this.deliverPendingCancel({ cancellable: !0 })) {
				cstate.exclusiveRelease(this.#id);
				this.cancel();
				return !1;
			}
			this.#$20 = !0;
			this.#indexImplicitThread();
			this.#beginGuestSyncCall();
			return !0;
		}
		async enter(opts) {
			if (opts?.isHost) return this.enterHost();
			if (this.#$20) throw Error(`task with ID [${this.#id}] should not be entered twice`);
			if (this.deliverPendingCancel({ cancellable: !0 })) {
				this.cancel();
				return !1;
			}
			let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			if (!this.#isAsyncEntry()) {
				this.#$20 = !0;
				this.#indexImplicitThread();
				this.#beginGuestSyncCall();
				return this.#$20;
			}
			let entered = !1;
			try {
				entered = await this.#enterImplicitThread(cstate);
				return entered;
			} finally {
				entered || this.endInitialInvocation();
			}
		}
		endInitialInvocation() {
			if (!this.#$36) return;
			this.#$36 = !1;
			$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15).endEntry(this.#id);
		}
		endFirstSlice() {
			this.endInitialInvocation();
		}
		endInitialInvocationOnBlock() {
			let task = this;
			for (;;) {
				task.endInitialInvocation();
				let subtask = task.getParentSubtask();
				if (!subtask || subtask.isAsync) return;
				task = subtask.getParentTask();
			}
		}
		#isAsyncEntry() {
			return this.#$15 !== -1 && this.#$c && this.#$2a;
		}
		#mayEnter(cstate) {
			if (cstate.entrySlotBusy(this.#id) || cstate.hasBackpressure()) return !1;
			return !this.needsExclusiveLock() || !cstate.isExclusivelyLocked();
		}
		async #enterImplicitThread(cstate) {
			cstate.numWaitingToEnter() === 0 && cstate.entrySlotBusy(this.#id) && await cstate.waitForEntrySlot(this.#id);
			try {
				return await this.#enterImplicitThreadAfterSlotWait(cstate);
			} finally {
				cstate.passEntrySlot(this.#id);
			}
		}
		async #enterImplicitThreadAfterSlotWait(cstate) {
			if (this.isResolvedState() || this.isCancelled()) return !1;
			let keepGoing = !0;
			if (cstate.numWaitingToEnter() > 0 || !this.#mayEnter(cstate)) {
				cstate.passEntrySlot(this.#id);
				cstate.addWaitingToEnter();
				try {
					do
						keepGoing = await this.waitUntil({
							readyFn: () => this.#mayEnter(cstate),
							cancellable: !0
						});
					while (keepGoing && !this.isResolvedState() && !this.isCancelled() && !this.#mayEnter(cstate));
				} finally {
					cstate.removeWaitingToEnter();
				}
				if (this.isResolvedState() || this.isCancelled()) return !1;
				if (!keepGoing && this.#$85 === $cm$TASK_CANCEL_DELIVERED) {
					this.cancel();
					return !1;
				}
			}
			try {
				cstate.throwIfInterrupted();
			} catch (err) {
				this.setErrored(err);
				return !1;
			}
			if (!keepGoing) return !1;
			if (this.deliverPendingCancel({ cancellable: !0 })) {
				this.cancel();
				return !1;
			}
			this.needsExclusiveLock() && cstate.exclusiveLock(this.#id);
			cstate.beginEntry(this.#id);
			this.#$36 = !0;
			this.#$20 = !0;
			this.#indexImplicitThread();
			this.#beginGuestSyncCall();
			return this.#$20;
		}
		isRunningState() {
			return this.#$85 !== $cm$TASK_RESOLVED;
		}
		isResolvedState() {
			return this.#$85 === $cm$TASK_RESOLVED;
		}
		isResolved() {
			return this.#$85 === $cm$TASK_RESOLVED;
		}
		isExited() {
			return this.#$28;
		}
		hasEntered() {
			return this.#$20;
		}
		async waitUntil(opts) {
			let { readyFn, cancellable } = opts;
			return await this.suspendUntil({
				readyFn,
				cancellable
			});
		}
		async yieldUntil(opts) {
			let { readyFn, cancellable } = opts;
			return {
				code: await this.immediateSuspend({
					readyFn,
					cancellable
				}) ? this.#$16.events.NONE : this.#$16.events.TASK_CANCELLED,
				payload0: 0,
				payload1: 0
			};
		}
		async suspendUntil(opts) {
			let { cancellable, readyFn } = opts;
			if (this.deliverPendingCancel({ cancellable })) return !1;
			return await this.immediateSuspendUntil({
				readyFn,
				cancellable
			});
		}
		suspendUntilCallback(opts, onResume) {
			let { cancellable, readyFn } = opts;
			if (this.deliverPendingCancel({ cancellable })) {
				onResume(!1);
				return;
			}
			$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15).suspendTask({
				task: this,
				cancellable: !!cancellable,
				readyFn: () => {
					if (cancellable && this.#$85 === $cm$TASK_CANCEL_PENDING) return !0;
					return readyFn();
				},
				onResume: (keepGoing) => {
					keepGoing && this.deliverPendingCancel({ cancellable }) && (keepGoing = !1);
					onResume(keepGoing);
				}
			});
		}
		async immediateSuspendUntil(opts) {
			let { cancellable, readyFn } = opts;
			if (readyFn() && this.#$16.determinism === "random" && $cm$coinFlip()) return !0;
			return await this.immediateSuspend({
				cancellable,
				readyFn
			});
		}
		async immediateSuspend(opts) {
			let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			let thread = this.#$20 ? cstate.threads.get($cm$readTaskRegister(this.#$16.registers, this.#$15).threadID) : this.defaultThread();
			if (!thread || thread.task() !== this) throw Error("invalid current thread for wait");
			return thread.suspend({
				...opts,
				releaseLock: !1
			});
		}
		deliverPendingCancel(opts) {
			let { cancellable } = opts;
			if (cancellable && this.#$85 === $cm$TASK_CANCEL_PENDING) {
				this.#$85 = $cm$TASK_CANCEL_DELIVERED;
				return !0;
			}
			return !1;
		}
		isCancelled() {
			return this.cancelled;
		}
		cancellationRequested() {
			return this.cancelRequested;
		}
		requestCancellation() {
			if (this.isResolvedState() || this.cancelRequested) return;
			this.cancelRequested = !0;
			if (this.#$85 === $cm$TASK_INITIAL) {
				this.#$85 = $cm$TASK_CANCEL_PENDING;
				if (!this.#$20) {
					this.deliverPendingCancel({ cancellable: !0 });
					this.cancel();
					let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
					cstate.resumeTaskByID(this.#id);
					cstate.cancelExclusiveLockWaiter(this.#id);
					this.exit({ skipExclusiveLockCheck: !0 });
					return;
				}
			}
			$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15).runTickLoop();
		}
		cancel(args) {
			if (this.taskState() !== $cm$TASK_CANCEL_DELIVERED) throw new this.#$16.RuntimeError("`task.cancel` called by task which has not been cancelled");
			this.validateResourceBorrowScope();
			this.cancelled = !0;
			this.onResolve(args?.error ?? null);
			this.#$85 = $cm$TASK_RESOLVED;
			this.#endSyncCall();
			this.#$20 || this.notifyProgress();
		}
		onResolve(taskValue) {
			let handlers = this.#$59 ?? $cm$NONE$1;
			this.#$59 = null;
			for (let f of handlers) try {
				f(taskValue);
			} catch (err) {
				throw err;
			}
			if (this.#$6d) {
				this.#$5b?.reject(taskValue);
				return;
			}
			let parentSubtaskPending = this.#$5b && !this.#$5b.isResolved();
			let taskReturned = !this.isCancelled();
			if (parentSubtaskPending && taskReturned) {
				let meta = this.#$5b.getCallMetadata();
				if (meta.returnFn && !meta.returnFnCalled) {
					let callerTask = this.#$5b.getParentTask();
					meta.returnFnResult = $cm$withCurrentTaskMeta(this.#$16.registers, {
						taskID: callerTask.id(),
						threadID: meta.callerThreadID,
						componentIdx: callerTask.componentIdx(),
						fn: () => meta.returnFn.apply(null, [taskValue, meta.resultPtr])
					});
					meta.returnFnCalled = !0;
				}
			}
			if (this.#$63 && taskReturned) try {
				$cm$withCurrentTaskMeta(this.#$16.registers, {
					taskID: this.#id,
					threadID: this.defaultThread().id(),
					componentIdx: this.#$15,
					fn: () => this.#$63(taskValue)
				});
			} catch (err) {
				err = $cm$postReturnTrap(this.#$16.postReturn, this.#$15, err);
				this.reject(err);
				throw err;
			}
			parentSubtaskPending && this.#$5b.onResolve(taskValue);
		}
		registerOnResolveHandler(f) {
			(this.#$59 ??= []).push(f);
		}
		isRejected() {
			return this.#$6d;
		}
		isErrored() {
			return this.#$26;
		}
		setErrored(err) {
			this.#$26 === null && (this.#$26 = err);
		}
		stop(err) {
			this.reject(err);
			this.#$12 = !0;
			this.#settleCompletionPromise();
		}
		reject(taskErr) {
			this.setErrored(taskErr);
			if (this.#$6d) return;
			if (this.isResolvedState()) {
				this.#$6d = !0;
				this.#$26 = taskErr;
				let parentTask = this.#$5b?.getParentTask();
				parentTask && parentTask.reject(taskErr);
				return;
			}
			this.#$6d = !0;
			this.cancelRequested = !0;
			this.#$85 = $cm$TASK_CANCEL_PENDING;
			this.deliverPendingCancel({ cancellable: !0 });
			this.cancel({ error: taskErr });
			this.#$28 && this.#$29 === void 0 && this.#settleCompletionPromise();
		}
		resolve(results) {
			if (this.#$85 === $cm$TASK_RESOLVED) {
				if (this.#$26 !== null) throw this.#$26;
				throw new this.#$16.RuntimeError("task has already resolved");
			}
			this.validateResourceBorrowScope();
			this.#$85 = $cm$TASK_RESOLVED;
			this.#endSyncCall();
			switch (results.length) {
				case 0:
					this.onResolve(void 0);
					break;
				case 1:
					this.onResolve(results[0]);
					break;
				default: throw Error("unexpected number of results");
			}
		}
		exit(args) {
			this.endInitialInvocation();
			this.#endSyncCall();
			if (this.#$28) throw Error("task has already exited");
			this.validateResourceBorrowScope();
			let state = this.#$15 === -1 ? null : $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			if (!state && this.#$15 !== -1) throw Error("missing async state for component [" + this.#$15 + "]");
			if (state && !args?.skipExclusiveLockCheck && !this.#$4d && this.needsExclusiveLock() && !state.exclusivelyLockedBy(this.#id)) throw Error(`task [${this.#id}] exit: component [${this.#$15}] should have been exclusively locked by it`);
			state && state.exclusiveRelease(this.#id);
			this.notifyProgress();
			try {
				this.#$5b === null && (this.#$44 || this.#$46) && this.#settleCompletionPromise();
				this.#$73?.();
			} catch (err) {
				console.error("error during task exit handler", err);
				throw err;
			}
			this.#$28 = !0;
			this.removeThread(this.defaultThread());
			this.#$29 !== void 0 && $cm$clearCurrentThread(this.#$16.clearing, this.#$15, this.#id, { preserveTask: !0 });
		}
		needsExclusiveLock() {
			if (this.#$15 === -1) return !1;
			if (!this.#$c) return !1;
			if (!this.#$2a) return !1;
			return !this.#liftIsAsync() || this.hasCallback();
		}
		#liftIsAsync() {
			return this.#$a ?? this.#$44;
		}
		createSubtask(args) {
			let { componentIdx, childTask, callMetadata, fnName, isAsync, isManualAsync } = args;
			if (!$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15)) throw Error(`invalid/missing async state for component idx [${componentIdx}]`);
			let { AsyncSubtask, Waitable } = this.#$16;
			if (!AsyncSubtask || !Waitable) throw TypeError("this task context does not support subtasks");
			let waitable = new Waitable({
				componentIdx: this.#$15,
				target: `subtask (internal ID [${this.#id}])`
			});
			let newSubtask = new AsyncSubtask({
				componentIdx,
				childTask,
				parentTask: this,
				callMetadata,
				isAsync,
				isManualAsync,
				fnName,
				waitable
			});
			(this.#$8a ??= []).push(newSubtask);
			newSubtask.setTarget(`subtask (internal ID [${newSubtask.id()}], waitable [${waitable.idx()}], component [${componentIdx}])`);
			return newSubtask;
		}
		getLatestSubtask() {
			return this.#$8a?.at(-1);
		}
		getSubtaskByWaitableRep(rep) {
			if (rep === void 0) throw TypeError("missing rep");
			return this.#$8a?.find((s) => s.waitableRep() === rep);
		}
		currentSubtask() {
			if (this.#$8a === null || this.#$8a.length === 0) return;
			return this.#$8a?.at(-1);
		}
		removeSubtask(subtask) {
			let subtasks = this.#$8a;
			if (subtasks === null || subtasks.length === 0) throw Error("cannot end current subtask: no current subtask");
			subtasks[subtasks.length - 1] === subtask ? subtasks.pop() : this.#$8a = subtasks.filter((t) => t !== subtask);
			return subtask;
		}
		cancellationPending() {
			return this.#$85 === $cm$TASK_CANCEL_PENDING;
		}
		enterHost() {
			if (this.#$20) throw Error(`task with ID [${this.#id}] should not be entered twice`);
			if (this.deliverPendingCancel({ cancellable: !0 })) {
				this.cancel();
				return !1;
			}
			$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			this.#$20 = !0;
			let parentTask = this.#$5b?.getParentTask();
			(parentTask?.taskState() === $cm$TASK_CANCEL_DELIVERED || parentTask && !parentTask.hasCallback()) && parentTask.notifyProgress();
			return this.#$20;
		}
		defaultThread() {
			return this.#$29;
		}
		removeThread(thread) {
			this.settleCompletion();
			let cstate = this.#$15 === -1 ? null : $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			cstate && thread.hasIndex() && cstate.threads.remove(thread.id());
			if (this.#$91) {
				this.#$91[this.#$91.length - 1] === thread ? this.#$91.pop() : this.#$91 = this.#$91.filter((t) => t !== thread);
				this.#$29 = this.#$91[0];
			} else this.#$29 === thread && (this.#$29 = void 0);
			$cm$syncContextSlots(this.#$16.registers);
			cstate && this.#$29 === void 0 && !this.isResolvedState() && !this.isRejected() && cstate.noteUnresolvedExit(this);
			cstate?.checkSyncCallBlocked();
			this.#$28 && this.#$29 === void 0 && $cm$clearCurrentThread(this.#$16.clearing, this.#$15, this.#id);
		}
		addThread(thread, opts) {
			this.#$15 === -1 && thread.setId(++this.#$87.hostThreadID);
			this.#$91 ? this.#$91.push(thread) : this.#$29 && (this.#$91 = [this.#$29, thread]);
			this.#$29 ??= thread;
			this.#$15 !== -1 && !opts?.indexOnEntry && this.#insertThread(thread);
			return thread;
		}
		#insertThread(thread) {
			let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			thread.setId(cstate.threads.insert(thread));
			$cm$syncContextSlots(this.#$16.registers);
		}
		#indexImplicitThread() {
			let thread = this.defaultThread();
			if (this.#$15 === -1 || !thread || thread.hasIndex()) return;
			this.#insertThread(thread);
		}
		calleeIsAsync() {
			return this.#$a === !0;
		}
	};
}
let $cm$sharedAsyncTask;
function $cm$initializeAsyncTaskClass(context) {
	let AsyncTask = $cm$sharedAsyncTask ??= $cm$defineAsyncTask();
	let store = {
		id: 0n,
		hostThreadID: 0,
		scopeTasks: context.canCreateBorrowHandles === !1 ? void 0 : context.scopeTasks
	};
	class ContextAsyncTask extends AsyncTask {
		constructor(options) {
			super(context, store, options);
		}
	}
	return $cm$withConstructorStatics(ContextAsyncTask, {
		_ID: {
			get: () => store.id,
			set: (id) => {
				store.id = id;
			},
			enumerable: !0
		},
		State: {
			value: { ...AsyncTask.State },
			enumerable: !0
		},
		BlockResult: {
			value: { ...AsyncTask.BlockResult },
			enumerable: !0
		}
	});
}
function $cm$callWithSyncTask(task, importFn, params) {
	task.enterSync();
	try {
		let result = importFn(...params);
		task.resolve([result]);
		return result;
	} catch (error) {
		task.reject(error);
		throw error;
	} finally {
		task.exit();
	}
}
function $cm$lowerSyncImport(context, componentIdx, importFn, ...params) {
	$cm$checkMayLeave(context.mayLeave, componentIdx);
	let { task, taskID, threadID } = $cm$createNewCurrentImplicitThread(context.creation, {
		componentIdx,
		isAsync: !1,
		callingWasmExport: !1
	});
	return $cm$withCurrentTaskMeta(context.registers, {
		componentIdx,
		taskID,
		threadID,
		fn: () => $cm$callWithSyncTask(task, importFn, params)
	});
}
const $cm$THREAD_NOT_STARTED = "not-started";
const $cm$THREAD_RUNNING = "running";
const $cm$THREAD_COMPLETED = "completed";
function $cm$defineAsyncThread() {
	return class AsyncThread {
		#$16;
		static State = {
			NOT_STARTED: $cm$THREAD_NOT_STARTED,
			RUNNING: $cm$THREAD_RUNNING,
			COMPLETED: $cm$THREAD_COMPLETED
		};
		#id = null;
		#$15;
		#$8f;
		#$85;
		#$84 = null;
		#$43;
		#$2 = null;
		storage = [0, 0];
		constructor(context, opts) {
			this.#$16 = context;
			if (opts?.componentIdx === void 0) throw TypeError("missing component id during thread creation");
			this.#$15 = opts.componentIdx;
			if (!opts?.task) throw TypeError("missing task during thread creation");
			this.#$8f = opts.task;
			if (opts.startFn) {
				this.#$84 = opts.startFn;
				this.#$85 = $cm$THREAD_NOT_STARTED;
			} else this.#$85 = $cm$THREAD_RUNNING;
			this.#$43 = !opts.startFn;
		}
		isImplicit() {
			return this.#$43;
		}
		id() {
			return this.#id;
		}
		awaitedCallee() {
			return this.#$2;
		}
		setAwaitedCallee(task) {
			this.#$2 = task;
		}
		hasIndex() {
			return this.#id !== null;
		}
		setId(id) {
			if (this.#id !== null) throw Error("thread id can only be assigned once");
			this.#id = id;
		}
		componentIdx() {
			return this.#$15;
		}
		task() {
			return this.#$8f;
		}
		taskID() {
			return this.#$8f.id();
		}
		state() {
			return this.#$85;
		}
		isCancelled() {
			return this.#$8f.isCancelled();
		}
		isRejected() {
			return this.#$8f.isRejected();
		}
		notifyProgress() {
			return this.#$8f.notifyProgress();
		}
		entryFnName() {
			return this.#$8f.entryFnName();
		}
		getParentSubtask() {
			return this.#$8f.getParentSubtask();
		}
		async suspend(opts) {
			let cstate = $cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15);
			let task = this.#$8f;
			task.endInitialInvocationOnBlock();
			task.settleCompletion();
			let { cancellable, readyFn, releaseLock = !1 } = opts;
			if (task.deliverPendingCancel({ cancellable })) return !1;
			let reacquireLock = releaseLock && task.needsExclusiveLock() && cstate.exclusivelyLockedBy(task.id());
			reacquireLock && cstate.exclusiveRelease(task.id());
			try {
				let keepGoing = await cstate.suspendThread({
					...opts,
					cancellable: !!cancellable,
					thread: this,
					readyFn: () => cancellable && task.cancellationPending() || readyFn()
				});
				cstate.throwIfInterrupted();
				if (keepGoing && task.deliverPendingCancel({ cancellable })) return !1;
				return !!keepGoing;
			} finally {
				reacquireLock && !cstate.exclusivelyLockedBy(task.id()) && await cstate.acquireExclusiveLock(task.id());
			}
		}
		start() {
			if (this.#$85 !== $cm$THREAD_NOT_STARTED) throw Error(`cannot start thread [${this.#id}] in state [${this.#$85}]`);
			this.#$85 = $cm$THREAD_RUNNING;
			let startFn = this.#$84;
			this.#$84 = null;
			$cm$withCurrentTaskMetaAsync(this.#$16.registers, {
				threadID: this.#id,
				taskID: this.#$8f.id(),
				componentIdx: this.#$15,
				fn: async () => {
					$cm$getOrCreateAsyncState(this.#$16.lookup, this.#$15).throwIfInterrupted();
					return startFn();
				}
			}).then(() => {
				this.#$85 = $cm$THREAD_COMPLETED;
				this.#$8f.removeThread(this);
			}).catch((err) => {
				err = $cm$recordTrap(this.#$16.traps, this.#$15, err);
				this.#$85 = $cm$THREAD_COMPLETED;
				this.#$8f.setErrored(err);
				this.#$8f.reject(err);
				this.#$8f.removeThread(this);
			});
		}
	};
}
let $cm$sharedAsyncThread;
function $cm$initializeAsyncThreadClass(context) {
	let AsyncThread = $cm$sharedAsyncThread ??= $cm$defineAsyncThread();
	class ContextAsyncThread extends AsyncThread {
		constructor(options) {
			super(context, options);
		}
	}
	return $cm$withConstructorStatics(ContextAsyncThread, { State: {
		value: { ...AsyncThread.State },
		enumerable: !0
	} });
}
const $cm$decodeUtf8 = (RuntimeError, decoder, input, shortAscii = !1) => {
	ascii: if (shortAscii && input instanceof Uint8Array && input.length > 0 && input.length <= 32) {
		let length = input.length;
		if (length === 2) {
			let a = input[0], b = input[1];
			if ((a | b) >= 128) break ascii;
			return String.fromCharCode(a, b);
		}
		let text = "";
		let i = 0;
		for (; i + 4 <= length; i += 4) {
			let a = input[i], b = input[i + 1], c = input[i + 2], d = input[i + 3];
			if ((a | b | c | d) >= 128) break ascii;
			text += String.fromCharCode(a, b, c, d);
		}
		for (; i < length; i++) {
			let byte = input[i];
			if (byte >= 128) break ascii;
			text += String.fromCharCode(byte);
		}
		return text;
	}
	try {
		return decoder.decode(input);
	} catch (error) {
		if (!(error instanceof TypeError)) throw error;
		let bytes;
		try {
			bytes = ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
		} catch {
			throw error;
		}
		for (let i = 0; i < bytes.length; i++) {
			let lead = bytes[i];
			if (lead < 128) continue;
			let count = lead >= 194 && lead <= 223 ? 1 : lead >= 224 && lead <= 239 ? 2 : lead >= 240 && lead <= 244 ? 3 : -1;
			if (count < 0) throw new RuntimeError("invalid utf-8");
			for (let j = 1; j <= count; j++) {
				if (i + j >= bytes.length) throw new RuntimeError("incomplete utf-8 byte sequence");
				let byte = bytes[i + j];
				if (byte < 128 || byte > 191 || j === 1 && (lead === 224 && byte < 160 || lead === 237 && byte > 159 || lead === 240 && byte < 144 || lead === 244 && byte > 143)) throw new RuntimeError("invalid utf-8");
			}
			i += count;
		}
		throw error;
	}
};
function $cm$guardSyncRealloc(flags, realloc) {
	return (oldPtr, oldSize, alignment, newSize) => {
		let previous = flags.value;
		flags.value = 0;
		try {
			return realloc(oldPtr, oldSize, alignment, newSize) >>> 0;
		} finally {
			flags.value = previous;
		}
	};
}
var $cm$IndexedResourceCaptures = class {
	slots = [];
	#$32;
	#$70;
	constructor(handles) {
		this.#$32 = handles;
	}
	get handles() {
		return this.#$32;
	}
	get captures() {
		return this.byRep();
	}
	byRep() {
		let reps = this.#$70 ??= new Map();
		if (this.slots) {
			for (let handle = 1; handle < this.slots.length; handle++) {
				let value = this.slots[handle];
				value !== void 0 && reps.set(this.#$32[handle * 2 + 1] - $cm$tableOwn, value);
			}
			this.slots = void 0;
		}
		return reps;
	}
	get(rep) {
		return this.byRep().get(rep);
	}
	set(rep, value) {
		this.byRep().set(rep, value);
	}
	delete(rep) {
		this.byRep().delete(rep);
	}
};
const $cm$MAX_STAGING_BYTES = 262144;
function $cm$encodeSyncUtf8(context, value, realloc, memory) {
	if (typeof value != "string" || value.length < 256 || value.length > $cm$MAX_STAGING_BYTES || context.busy) return $cm$utf8Encode(context.encoder, value, realloc, memory, !0);
	context.busy = !0;
	try {
		let needed = Math.min($cm$MAX_STAGING_BYTES, value.length * 3 + 4);
		let bytes = context.bytes;
		if (!bytes || bytes.length < needed) {
			let capacity = Math.min($cm$MAX_STAGING_BYTES, Math.max(needed, 2 * (bytes?.length ?? 0)));
			context.bytes = bytes = new Uint8Array(capacity);
		}
		let { read, written } = context.encoder.encodeInto(value, bytes);
		if (read !== value.length || !Number.isInteger(written) || written < value.length || written > bytes.length) return $cm$utf8Encode(context.encoder, value, realloc, memory, !0);
		let ptr = realloc(0, 0, 1, written);
		new Uint8Array(memory.buffer, ptr, written).set(bytes.subarray(0, written));
		return {
			ptr,
			len: written
		};
	} finally {
		context.busy = !1;
	}
}
const createNewCurrentImplicitThread = $cm$createNewCurrentImplicitThread;
const getCurrentTask = $cm$getCurrentTask;
const guardCannotLeave = $cm$guardCannotLeave;
const _jcoInitializeAsyncTaskClass = $cm$initializeAsyncTaskClass;
const _jcoInitializeAsyncThreadClass = $cm$initializeAsyncThreadClass;
const _checkIdle = $cm$checkIdle;
const getOrCreateAsyncState = $cm$getOrCreateAsyncState;
const _jcoInitializeComponentAsyncStateClass = $cm$initializeComponentAsyncStateClass;
const _jcoInitializeCoreTrapMessages = $cm$initializeCoreTrapMessages;
const _jcoInitializeStoreTrap = $cm$initializeStoreTrap;
const _postReturnTrap = $cm$postReturnTrap;
const _recordTrap = $cm$recordTrap;
const _reportTrap = $cm$reportTrap;
const _stopInstance = $cm$stopInstance;
const _trackHostOperation = $cm$trackHostOperation;
const _whenIdle = $cm$whenIdle;
const _requireValidNumericPrimitive = $cm$requireValidNumericPrimitive;
const toUint32 = $cm$toUint32;
const toUint64 = $cm$toUint64;
const base64Compile = $cm$base64Compile;
const _clearCurrentTask = $cm$clearCurrentTaskMeta;
const fetchCompile = $cm$fetchCompile;
const getErrorPayload = $cm$getErrorPayload;
const _jcoInitializeAsyncDeterminism = $cm$initializeAsyncDeterminism;
const _jcoInitializeFileCompileCache = $cm$initializeFileCompileCache;
const _jcoInitializeRepTableClass = $cm$initializeRepTableClass;
const _jcoInitializeRuntimeErrorConstructor = $cm$initializeRuntimeErrorConstructor;
const instantiateCore = $cm$instantiateCore;
const _setGlobalCurrentThreadMeta = $cm$setCurrentTaskMeta;
const throwUninitialized = $cm$throwUninitialized;
const _withGlobalCurrentThreadMeta = $cm$withCurrentTaskMeta;
const dataView = $cm$dataView;
const rscTableCreateOwn = $cm$tableCreateOwn;
const T_FLAG = $cm$tableFlag;
const rscTableRemove = $cm$tableRemove;
const _utf8AllocateAndEncode = $cm$utf8Encode;
const _jcoIndexedResourceCaptures = $cm$IndexedResourceCaptures;
const _decodeUtf8 = $cm$decodeUtf8;
const _encodeSyncUtf8 = $cm$encodeSyncUtf8;
const _guardSyncRealloc = $cm$guardSyncRealloc;
const _lowerSyncImport = $cm$lowerSyncImport;
const rscTableRep = $cm$tableRep;
import { environment, exit as exit$1, stderr, stdin, stdout, terminalInput, terminalOutput, terminalStderr, terminalStdin, terminalStdout } from "@bytecodealliance/preview2-shim/cli";
import { monotonicClock, wallClock } from "@bytecodealliance/preview2-shim/clocks";
import { preopens, types } from "@bytecodealliance/preview2-shim/filesystem";
import { error, poll as poll$1, streams } from "@bytecodealliance/preview2-shim/io";
import { insecureSeed as insecureSeed$1 } from "@bytecodealliance/preview2-shim/random";
const { getEnvironment } = environment;
if (getEnvironment === void 0) {
	let err = Error("unexpectedly undefined local import 'getEnvironment', was 'getEnvironment' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { exit, exitWithCode } = exit$1;
if (exit === void 0) {
	let err = Error("unexpectedly undefined local import 'exit', was 'exit' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
if (exitWithCode === void 0) {
	let err = Error("unexpectedly undefined local import 'exitWithCode', was 'exitWithCode' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getStderr } = stderr;
if (getStderr === void 0) {
	let err = Error("unexpectedly undefined local import 'getStderr', was 'getStderr' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getStdin } = stdin;
if (getStdin === void 0) {
	let err = Error("unexpectedly undefined local import 'getStdin', was 'getStdin' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getStdout } = stdout;
if (getStdout === void 0) {
	let err = Error("unexpectedly undefined local import 'getStdout', was 'getStdout' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { TerminalInput } = terminalInput;
if (TerminalInput === void 0) {
	let err = Error("unexpectedly undefined local import 'TerminalInput', was 'TerminalInput' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { TerminalOutput } = terminalOutput;
if (TerminalOutput === void 0) {
	let err = Error("unexpectedly undefined local import 'TerminalOutput', was 'TerminalOutput' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getTerminalStderr } = terminalStderr;
if (getTerminalStderr === void 0) {
	let err = Error("unexpectedly undefined local import 'getTerminalStderr', was 'getTerminalStderr' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getTerminalStdin } = terminalStdin;
if (getTerminalStdin === void 0) {
	let err = Error("unexpectedly undefined local import 'getTerminalStdin', was 'getTerminalStdin' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getTerminalStdout } = terminalStdout;
if (getTerminalStdout === void 0) {
	let err = Error("unexpectedly undefined local import 'getTerminalStdout', was 'getTerminalStdout' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { now, subscribeDuration } = monotonicClock;
if (now === void 0) {
	let err = Error("unexpectedly undefined local import 'now', was 'now' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
if (subscribeDuration === void 0) {
	let err = Error("unexpectedly undefined local import 'subscribeDuration', was 'subscribeDuration' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { now: now$1 } = wallClock;
if (now$1 === void 0) {
	let err = Error("unexpectedly undefined local import 'now$1', was 'now' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { getDirectories } = preopens;
if (getDirectories === void 0) {
	let err = Error("unexpectedly undefined local import 'getDirectories', was 'getDirectories' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { Descriptor } = types;
if (Descriptor === void 0) {
	let err = Error("unexpectedly undefined local import 'Descriptor', was 'Descriptor' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { Error: Error$1 } = error;
if (Error$1 === void 0) {
	let err = Error("unexpectedly undefined local import 'Error$1', was 'Error' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { Pollable, poll } = poll$1;
if (Pollable === void 0) {
	let err = Error("unexpectedly undefined local import 'Pollable', was 'Pollable' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
if (poll === void 0) {
	let err = Error("unexpectedly undefined local import 'poll', was 'poll' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { InputStream, OutputStream } = streams;
if (InputStream === void 0) {
	let err = Error("unexpectedly undefined local import 'InputStream', was 'InputStream' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
if (OutputStream === void 0) {
	let err = Error("unexpectedly undefined local import 'OutputStream', was 'OutputStream' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const { insecureSeed } = insecureSeed$1;
if (insecureSeed === void 0) {
	let err = Error("unexpectedly undefined local import 'insecureSeed', was 'insecureSeed' available at instantiation?");
	console.error("ERROR:", err.toString());
	throw err;
}
const _jcoDataViewCacheContext = { view: new DataView(new ArrayBuffer(0)) };
const _jcoStrictNumericContext = { strict: !1 };
const TEXT_DECODER_UTF8 = new TextDecoder("utf-8", {
	fatal: !0,
	ignoreBOM: !0
});
const TEXT_ENCODER_UTF8 = new TextEncoder();
const _jcoSyncUtf8Context = {
	encoder: TEXT_ENCODER_UTF8,
	bytes: void 0,
	busy: !1
};
const HANDLE_INDEX_SPACES = new Map();
const _jcoResourceTableGetContext = { RuntimeError: WebAssembly.RuntimeError };
const RESOURCE_SCOPE_TASKS = new Map();
const _jcoResourceRemoveContext = {
	RuntimeError: WebAssembly.RuntimeError,
	indexSpaces: HANDLE_INDEX_SPACES,
	scopeTasks: RESOURCE_SCOPE_TASKS
};
const ASYNC_STATE = new Map();
const RepTable = _jcoInitializeRepTableClass(_jcoResourceTableGetContext);
const INSTANCE_FLAGS = new Map();
const STORE_TRAP = _jcoInitializeStoreTrap();
const CORE_TRAP_MESSAGES = _jcoInitializeCoreTrapMessages({
	unreachable: "wasm trap: wasm `unreachable` instruction executed",
	"memory access out of bounds": "wasm trap: out of bounds memory access",
	"divide by zero": "wasm trap: integer divide by zero",
	"remainder by zero": "wasm trap: integer divide by zero",
	"divide result unrepresentable": "wasm trap: integer overflow",
	"float unrepresentable in integer range": "wasm trap: invalid conversion to integer",
	"table index is out of bounds": "wasm trap: undefined element: out of bounds table access",
	"function signature mismatch": "wasm trap: indirect call type mismatch",
	"call stack exhausted": "wasm trap: call stack exhausted"
});
const _jcoComponentNormalizeTrapContext = {
	RuntimeError: WebAssembly.RuntimeError,
	messages: CORE_TRAP_MESSAGES
};
const STORE_ASYNC_STATE = {
	deadlockCheck: null,
	pendingHostOperations: 0,
	hostOperationsByComponent: null,
	hostWakeupScheduled: !1,
	idleWaiters: new Set(),
	syncCalls: [],
	heldResumptions: []
};
const _jcoComponentDeadlockContext = {
	RuntimeError: WebAssembly.RuntimeError,
	storeTrap: STORE_TRAP,
	storeAsyncState: STORE_ASYNC_STATE,
	asyncState: ASYNC_STATE
};
const _jcoComponentStateLookupContext = {
	asyncState: ASYNC_STATE,
	ComponentAsyncState: _jcoInitializeComponentAsyncStateClass({
		RuntimeError: WebAssembly.RuntimeError,
		RepTable,
		indexSpaces: HANDLE_INDEX_SPACES,
		instanceFlags: INSTANCE_FLAGS,
		storeTrap: STORE_TRAP,
		normalization: _jcoComponentNormalizeTrapContext,
		cannotEnter: "wasm trap: cannot enter component instance",
		deadlock: _jcoComponentDeadlockContext,
		reportTrap: (err) => _reportTrap(_jcoComponentReportTrapContext, err),
		checkIdle: () => _checkIdle(_jcoComponentIdleContext)
	})
};
const CURRENT_TASK_META = {};
const _jcoThreadLookupContext = {
	lookup: _jcoComponentStateLookupContext,
	registers: CURRENT_TASK_META
};
const ASYNC_TASKS_BY_COMPONENT_IDX = new Map();
const _jcoTaskLookupContext = {
	tasks: ASYNC_TASKS_BY_COMPONENT_IDX,
	registers: CURRENT_TASK_META
};
const _jcoComponentPostReturnTrapContext = {
	RuntimeError: WebAssembly.RuntimeError,
	lookup: _jcoComponentStateLookupContext,
	stackOverflow: "wasm trap: call stack exhausted",
	uncaughtException: "wasm trap: uncaught exception propagated out of component"
};
const _jcoComponentRecordTrapContext = {
	RuntimeError: WebAssembly.RuntimeError,
	registers: CURRENT_TASK_META,
	lookup: _jcoComponentStateLookupContext
};
const WebAssemblyRuntimeError = _jcoInitializeRuntimeErrorConstructor(WebAssembly);
const ASYNC_EVENT_CODE = {
	NONE: 0,
	SUBTASK: 1,
	STREAM_READ: 2,
	STREAM_WRITE: 3,
	FUTURE_READ: 4,
	FUTURE_WRITE: 5,
	TASK_CANCELLED: 6
};
const ASYNC_DETERMINISM = _jcoInitializeAsyncDeterminism("random");
const _jcoResourceScopeCounterContext = { value: 0 };
const ASYNC_CURRENT_TASK_IDS = [];
const ASYNC_CURRENT_COMPONENT_IDXS = [];
const _jcoTaskCreateContext = {
	AsyncTask: _jcoInitializeAsyncTaskClass({
		RuntimeError: WebAssemblyRuntimeError,
		postReturn: _jcoComponentPostReturnTrapContext,
		traps: _jcoComponentRecordTrapContext,
		lookup: _jcoComponentStateLookupContext,
		events: ASYNC_EVENT_CODE,
		determinism: ASYNC_DETERMINISM,
		scopeCounter: _jcoResourceScopeCounterContext,
		scopeTasks: RESOURCE_SCOPE_TASKS,
		canCreateBorrowHandles: !1,
		storeTrap: STORE_TRAP,
		clearing: {
			tasks: ASYNC_TASKS_BY_COMPONENT_IDX,
			taskIds: ASYNC_CURRENT_TASK_IDS,
			componentIdxs: ASYNC_CURRENT_COMPONENT_IDXS,
			checkIdle: () => _checkIdle(_jcoComponentIdleContext)
		},
		registers: CURRENT_TASK_META
	}),
	AsyncThread: _jcoInitializeAsyncThreadClass({
		lookup: _jcoComponentStateLookupContext,
		registers: CURRENT_TASK_META,
		traps: _jcoComponentRecordTrapContext
	}),
	tasks: ASYNC_TASKS_BY_COMPONENT_IDX,
	taskIds: ASYNC_CURRENT_TASK_IDS,
	componentIdxs: ASYNC_CURRENT_COMPONENT_IDXS
};
const _jcoTaskCompatImportContext = {
	tasks: ASYNC_TASKS_BY_COMPONENT_IDX,
	registers: CURRENT_TASK_META,
	lookup: _jcoComponentStateLookupContext,
	creation: _jcoTaskCreateContext,
	mayLeave: {
		RuntimeError: WebAssembly.RuntimeError,
		instanceFlags: INSTANCE_FLAGS
	},
	events: ASYNC_EVENT_CODE
};
const symbolDispose = Symbol.dispose || Symbol.for("dispose");
const _jcoComponentStopContext = {
	RuntimeError: WebAssembly.RuntimeError,
	storeTrap: STORE_TRAP,
	storeAsyncState: STORE_ASYNC_STATE,
	asyncState: ASYNC_STATE,
	tasks: ASYNC_TASKS_BY_COMPONENT_IDX,
	symbolDispose,
	RepTable,
	channels: []
};
const _jcoComponentIdleContext = {
	storeTrap: STORE_TRAP,
	storeAsyncState: STORE_ASYNC_STATE,
	tasks: ASYNC_TASKS_BY_COMPONENT_IDX
};
const _jcoComponentReportTrapContext = {
	RuntimeError: WebAssembly.RuntimeError,
	storeTrap: STORE_TRAP,
	normalization: _jcoComponentNormalizeTrapContext
};
const _jcoComponentHostOperationContext = {
	RuntimeError: WebAssembly.RuntimeError,
	storeTrap: STORE_TRAP,
	storeAsyncState: STORE_ASYNC_STATE,
	asyncState: ASYNC_STATE,
	symbolDispose
};
const _jcoBase64CompileContext = {
	WebAssembly,
	nodejsCompat: !1
};
const _jcoFileCompileCache = _jcoInitializeFileCompileCache(!1);
const _jcoFetchCompileContext = {
	WebAssembly,
	nodejsCompat: !1,
	fileCache: _jcoFileCompileCache
};
const symbolCabiDispose = Symbol.for("cabiDispose");
const symbolRscHandle = Symbol("handle");
const symbolRscRep = Symbol.for("cabiRep");
const hasOwnProperty = Object.prototype.hasOwnProperty;
const instanceFlags0 = { value: 1 };
INSTANCE_FLAGS.set(0, instanceFlags0);
const syncImportTasks0 = [];
ASYNC_TASKS_BY_COMPONENT_IDX.set(0, syncImportTasks0);
let exports0;
const _trampoline7 = function(arg0) {
	let variant0;
	switch (arg0) {
		case 0:
			variant0 = {
				tag: "ok",
				val: void 0
			};
			break;
		case 1:
			variant0 = {
				tag: "err",
				val: void 0
			};
			break;
		default: throw TypeError("invalid variant discriminant for expected");
	}
	try {
		_trackHostOperation(_jcoComponentHostOperationContext, () => exit(variant0));
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
};
const _trampoline8 = function(arg0) {
	try {
		_trackHostOperation(_jcoComponentHostOperationContext, () => exitWithCode(arg0 & 255));
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
};
const handleTable0 = [T_FLAG, 0];
handleTable0._componentIdx = 0;
handleTable0._resourceKind = "host-defined resource";
const captureTable0 = new _jcoIndexedResourceCaptures(handleTable0);
let captureCnt0 = 0;
STORE_TRAP.resourceTables.push(captureTable0);
const _trampoline9 = function(arg0) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable0, handle1);
	var rsc0 = captureTable0.slots ? captureTable0.slots[handle1] : captureTable0.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Pollable.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	try {
		try {
			_trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.block());
		} catch (err) {
			getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
			getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
			throw err;
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
};
const handleTable2 = [T_FLAG, 0];
handleTable2._componentIdx = 0;
handleTable2._resourceKind = "host-defined resource";
handleTable2._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
handleTable2._resourcePeers.push(handleTable2);
const captureTable2 = new _jcoIndexedResourceCaptures(handleTable2);
let captureCnt2 = 0;
STORE_TRAP.resourceTables.push(captureTable2);
const _trampoline10 = function(arg0) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable2, handle1);
	var rsc0 = captureTable2.slots ? captureTable2.slots[handle1] : captureTable2.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(InputStream.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			ret = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.subscribe());
		} catch (err) {
			getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
			getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
			throw err;
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	if (!(ret instanceof Pollable)) throw TypeError("Resource error: Not a valid \"Pollable\" resource.");
	var handle3 = ret[symbolRscHandle];
	if (!handle3) {
		let explicitRep = ret[symbolRscRep] ?? null;
		let rep = (explicitRep === null ? ++captureCnt0 : explicitRep) >>> 0;
		explicitRep === null && rep !== 0 && ret || captureTable0.byRep();
		let slots = captureTable0.slots;
		slots || captureTable0.set(rep, ret);
		handle3 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable0, rep, !1);
		slots && (slots[handle3] = ret);
	}
	return handle3;
};
const handleTable3 = [T_FLAG, 0];
handleTable3._componentIdx = 0;
handleTable3._resourceKind = "host-defined resource";
handleTable3._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
handleTable3._resourcePeers.push(handleTable3);
const captureTable3 = new _jcoIndexedResourceCaptures(handleTable3);
let captureCnt3 = 0;
STORE_TRAP.resourceTables.push(captureTable3);
const _trampoline11 = function(arg0) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable3, handle1);
	var rsc0 = captureTable3.slots ? captureTable3.slots[handle1] : captureTable3.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(OutputStream.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			ret = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.subscribe());
		} catch (err) {
			getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
			getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
			throw err;
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	if (!(ret instanceof Pollable)) throw TypeError("Resource error: Not a valid \"Pollable\" resource.");
	var handle3 = ret[symbolRscHandle];
	if (!handle3) {
		let explicitRep = ret[symbolRscRep] ?? null;
		let rep = (explicitRep === null ? ++captureCnt0 : explicitRep) >>> 0;
		explicitRep === null && rep !== 0 && ret || captureTable0.byRep();
		let slots = captureTable0.slots;
		slots || captureTable0.set(rep, ret);
		handle3 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable0, rep, !1);
		slots && (slots[handle3] = ret);
	}
	return handle3;
};
const _trampoline12 = function() {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getStdin());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	if (!(ret instanceof InputStream)) throw TypeError("Resource error: Not a valid \"InputStream\" resource.");
	var handle0 = ret[symbolRscHandle];
	if (!handle0) {
		let explicitRep = ret[symbolRscRep] ?? null;
		let rep = (explicitRep === null ? ++captureCnt2 : explicitRep) >>> 0;
		explicitRep === null && rep !== 0 && ret || captureTable2.byRep();
		let slots = captureTable2.slots;
		slots || captureTable2.set(rep, ret);
		handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable2, rep, !1);
		slots && (slots[handle0] = ret);
	}
	return handle0;
};
const _trampoline13 = function() {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getStdout());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	if (!(ret instanceof OutputStream)) throw TypeError("Resource error: Not a valid \"OutputStream\" resource.");
	var handle0 = ret[symbolRscHandle];
	if (!handle0) {
		let explicitRep = ret[symbolRscRep] ?? null;
		let rep = (explicitRep === null ? ++captureCnt3 : explicitRep) >>> 0;
		explicitRep === null && rep !== 0 && ret || captureTable3.byRep();
		let slots = captureTable3.slots;
		slots || captureTable3.set(rep, ret);
		handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable3, rep, !1);
		slots && (slots[handle0] = ret);
	}
	return handle0;
};
const _trampoline14 = function() {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getStderr());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	if (!(ret instanceof OutputStream)) throw TypeError("Resource error: Not a valid \"OutputStream\" resource.");
	var handle0 = ret[symbolRscHandle];
	if (!handle0) {
		let explicitRep = ret[symbolRscRep] ?? null;
		let rep = (explicitRep === null ? ++captureCnt3 : explicitRep) >>> 0;
		explicitRep === null && rep !== 0 && ret || captureTable3.byRep();
		let slots = captureTable3.slots;
		slots || captureTable3.set(rep, ret);
		handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable3, rep, !1);
		slots && (slots[handle0] = ret);
	}
	return handle0;
};
const _trampoline15 = function() {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => now());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	return toUint64(_jcoStrictNumericContext, ret);
};
const _trampoline16 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => subscribeDuration(BigInt.asUintN(64, BigInt(arg0))));
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	if (!(ret instanceof Pollable)) throw TypeError("Resource error: Not a valid \"Pollable\" resource.");
	var handle0 = ret[symbolRscHandle];
	if (!handle0) {
		let explicitRep = ret[symbolRscRep] ?? null;
		let rep = (explicitRep === null ? ++captureCnt0 : explicitRep) >>> 0;
		explicitRep === null && rep !== 0 && ret || captureTable0.byRep();
		let slots = captureTable0.slots;
		slots || captureTable0.set(rep, ret);
		handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable0, rep, !1);
		slots && (slots[handle0] = ret);
	}
	return handle0;
};
let exports1;
let memory0;
let realloc0;
const _trampoline17 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => insecureSeed());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var [tuple0_0, tuple0_1] = ret;
	dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg0 >>> 0) + 0, toUint64(_jcoStrictNumericContext, tuple0_0), !0);
	dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg0 >>> 0) + 8, toUint64(_jcoStrictNumericContext, tuple0_1), !0);
};
const _trampoline18 = function(arg0, arg1, arg2) {
	var len3 = arg1;
	var base3 = arg0 >>> 0 >>> 0;
	if (base3 < 0 || len3 < 0 || len3 > 67108863 || base3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - base3) / 4)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
	if (base3 % 4 != 0) throw TypeError(`list pointer [${base3}] is not aligned to 4`);
	var result3 = [];
	for (let i = 0; i < len3; i++) {
		let base = base3 + i * 4;
		var handle1 = dataView(_jcoDataViewCacheContext, memory0).getInt32(base + 0, !0);
		var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable0, handle1);
		var rsc0 = captureTable0.slots ? captureTable0.slots[handle1] : captureTable0.get(rep2);
		if (!rsc0) {
			rsc0 = Object.create(Pollable.prototype);
			Object.defineProperty(rsc0, symbolRscHandle, {
				writable: !0,
				value: handle1
			});
			Object.defineProperty(rsc0, symbolRscRep, {
				writable: !0,
				value: rep2
			});
			var _jcoBorrowWrappers;
			(_jcoBorrowWrappers ??= []).push(rsc0);
		}
		result3.push(rsc0);
	}
	let ret;
	try {
		try {
			ret = _trackHostOperation(_jcoComponentHostOperationContext, () => poll(result3));
		} catch (err) {
			getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
			getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
			throw err;
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var val4 = ret;
	var len4 = val4.length;
	var ptr4 = realloc0(0, 0, 4, len4 * 4);
	ptr4 >>>= 0;
	if (ptr4 % 4 != 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
	{
		let remaining = memory0.buffer.byteLength - ptr4;
		if (remaining < 0 || len4 > Math.floor(remaining / 4)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
	}
	let valData4;
	let valLenBytes4 = len4 * 4;
	if (Array.isArray(val4)) {
		let offset = 0;
		let dv4 = new DataView(memory0.buffer);
		for (let v of val4) {
			_requireValidNumericPrimitive("u32", v);
			dv4.setUint32(ptr4 + offset, v, !0);
			offset += 4;
		}
	} else {
		valData4 = new Uint8Array(val4.buffer || val4, val4.byteOffset, valLenBytes4);
		new Uint8Array(memory0.buffer, ptr4, valLenBytes4).set(valData4);
	}
	dataView(_jcoDataViewCacheContext, memory0).setUint32((arg2 >>> 0) + 4, len4, !0);
	dataView(_jcoDataViewCacheContext, memory0).setUint32((arg2 >>> 0) + 0, ptr4, !0);
};
const handleTable1 = [T_FLAG, 0];
handleTable1._componentIdx = 0;
handleTable1._resourceKind = "host-defined resource";
handleTable1._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
handleTable1._resourcePeers.push(handleTable1);
const captureTable1 = new _jcoIndexedResourceCaptures(handleTable1);
let captureCnt1 = 0;
STORE_TRAP.resourceTables.push(captureTable1);
const _trampoline19 = function(arg0, arg1, arg2) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable2, handle1);
	var rsc0 = captureTable2.slots ? captureTable2.slots[handle1] : captureTable2.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(InputStream.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.read(BigInt.asUintN(64, BigInt(arg1))));
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant7 = ret;
	switch (variant7.tag) {
		case "ok": {
			let e = variant7.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 0, 0, !0);
			var val4 = e;
			var len4 = Array.isArray(val4) ? val4.length : val4.byteLength;
			var ptr4 = realloc0(0, 0, 1, len4 * 1);
			ptr4 >>>= 0;
			{
				let remaining = memory0.buffer.byteLength - ptr4;
				if (remaining < 0 || len4 > remaining) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
			}
			let valData4;
			let valLenBytes4 = len4 * 1;
			if (Array.isArray(val4)) {
				let offset = 0;
				let dv4 = new DataView(memory0.buffer);
				for (let v of val4) {
					_requireValidNumericPrimitive("u8", v);
					dv4.setUint8(ptr4 + offset, v, !0);
					offset += 1;
				}
			} else {
				valData4 = new Uint8Array(val4.buffer || val4, val4.byteOffset, valLenBytes4);
				new Uint8Array(memory0.buffer, ptr4, valLenBytes4).set(valData4);
			}
			dataView(_jcoDataViewCacheContext, memory0).setUint32((arg2 >>> 0) + 8, len4, !0);
			dataView(_jcoDataViewCacheContext, memory0).setUint32((arg2 >>> 0) + 4, ptr4, !0);
			break;
		}
		case "err": {
			let e = variant7.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 0, 1, !0);
			var variant6 = e;
			switch (variant6.tag) {
				case "last-operation-failed": {
					let e = variant6.val;
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 4, 0, !0);
					if (!(e instanceof Error$1)) throw TypeError("Resource error: Not a valid \"Error\" resource.");
					var handle5 = e[symbolRscHandle];
					if (!handle5) {
						let explicitRep = e[symbolRscRep] ?? null;
						let rep = (explicitRep === null ? ++captureCnt1 : explicitRep) >>> 0;
						explicitRep === null && rep !== 0 && e || captureTable1.byRep();
						let slots = captureTable1.slots;
						slots || captureTable1.set(rep, e);
						handle5 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep, !1);
						slots && (slots[handle5] = e);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg2 >>> 0) + 8, handle5, !0);
					break;
				}
				case "closed":
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 4, 1, !0);
					break;
				default: throw TypeError(`invalid variant tag value \`${JSON.stringify(variant6.tag)}\` (received \`${variant6}\`) specified for \`StreamError\``);
			}
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline20 = function(arg0, arg1) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable3, handle1);
	var rsc0 = captureTable3.slots ? captureTable3.slots[handle1] : captureTable3.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(OutputStream.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.checkWrite());
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 0, !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 8, toUint64(_jcoStrictNumericContext, e), !0);
			break;
		}
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 1, !0);
			var variant5 = e;
			switch (variant5.tag) {
				case "last-operation-failed": {
					let e = variant5.val;
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, 0, !0);
					if (!(e instanceof Error$1)) throw TypeError("Resource error: Not a valid \"Error\" resource.");
					var handle4 = e[symbolRscHandle];
					if (!handle4) {
						let explicitRep = e[symbolRscRep] ?? null;
						let rep = (explicitRep === null ? ++captureCnt1 : explicitRep) >>> 0;
						explicitRep === null && rep !== 0 && e || captureTable1.byRep();
						let slots = captureTable1.slots;
						slots || captureTable1.set(rep, e);
						handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep, !1);
						slots && (slots[handle4] = e);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 12, handle4, !0);
					break;
				}
				case "closed":
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, 1, !0);
					break;
				default: throw TypeError(`invalid variant tag value \`${JSON.stringify(variant5.tag)}\` (received \`${variant5}\`) specified for \`StreamError\``);
			}
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline21 = function(arg0, arg1, arg2, arg3) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable3, handle1);
	var rsc0 = captureTable3.slots ? captureTable3.slots[handle1] : captureTable3.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(OutputStream.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	var ptr3 = arg1 >>> 0 >>> 0;
	var len3 = arg2;
	if (ptr3 < 0 || len3 < 0 || len3 > 268435455 || ptr3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - ptr3) / 1)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
	if (ptr3 % 1 != 0) throw TypeError(`list pointer [${ptr3}] is not aligned to 1`);
	var result3 = new Uint8Array(memory0.buffer, ptr3, len3).slice();
	let ret;
	try {
		try {
			let hostRet4 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.write(result3));
			ret = typeof hostRet4 == "object" && hostRet4 && (hostRet4.tag === "ok" || hostRet4.tag === "err") ? hostRet4 : {
				tag: "ok",
				val: hostRet4
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant7 = ret;
	switch (variant7.tag) {
		case "ok":
			variant7.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 0, 0, !0);
			break;
		case "err": {
			let e = variant7.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 0, 1, !0);
			var variant6 = e;
			switch (variant6.tag) {
				case "last-operation-failed": {
					let e = variant6.val;
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 4, 0, !0);
					if (!(e instanceof Error$1)) throw TypeError("Resource error: Not a valid \"Error\" resource.");
					var handle5 = e[symbolRscHandle];
					if (!handle5) {
						let explicitRep = e[symbolRscRep] ?? null;
						let rep = (explicitRep === null ? ++captureCnt1 : explicitRep) >>> 0;
						explicitRep === null && rep !== 0 && e || captureTable1.byRep();
						let slots = captureTable1.slots;
						slots || captureTable1.set(rep, e);
						handle5 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep, !1);
						slots && (slots[handle5] = e);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg3 >>> 0) + 8, handle5, !0);
					break;
				}
				case "closed":
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 4, 1, !0);
					break;
				default: throw TypeError(`invalid variant tag value \`${JSON.stringify(variant6.tag)}\` (received \`${variant6}\`) specified for \`StreamError\``);
			}
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline22 = function(arg0, arg1) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable3, handle1);
	var rsc0 = captureTable3.slots ? captureTable3.slots[handle1] : captureTable3.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(OutputStream.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.blockingFlush());
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok":
			variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 0, !0);
			break;
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 1, !0);
			var variant5 = e;
			switch (variant5.tag) {
				case "last-operation-failed": {
					let e = variant5.val;
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 4, 0, !0);
					if (!(e instanceof Error$1)) throw TypeError("Resource error: Not a valid \"Error\" resource.");
					var handle4 = e[symbolRscHandle];
					if (!handle4) {
						let explicitRep = e[symbolRscRep] ?? null;
						let rep = (explicitRep === null ? ++captureCnt1 : explicitRep) >>> 0;
						explicitRep === null && rep !== 0 && e || captureTable1.byRep();
						let slots = captureTable1.slots;
						slots || captureTable1.set(rep, e);
						handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable1, rep, !1);
						slots && (slots[handle4] = e);
					}
					dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 8, handle4, !0);
					break;
				}
				case "closed":
					dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 4, 1, !0);
					break;
				default: throw TypeError(`invalid variant tag value \`${JSON.stringify(variant5.tag)}\` (received \`${variant5}\`) specified for \`StreamError\``);
			}
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const handleTable6 = [T_FLAG, 0];
handleTable6._componentIdx = 0;
handleTable6._resourceKind = "host-defined resource";
handleTable6._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
handleTable6._resourcePeers.push(handleTable6);
const captureTable6 = new _jcoIndexedResourceCaptures(handleTable6);
let captureCnt6 = 0;
STORE_TRAP.resourceTables.push(captureTable6);
const _trampoline23 = function(arg0, arg1, arg2) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.readViaStream(BigInt.asUintN(64, BigInt(arg1))));
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 0, 0, !0);
			if (!(e instanceof InputStream)) throw TypeError("Resource error: Not a valid \"InputStream\" resource.");
			var handle4 = e[symbolRscHandle];
			if (!handle4) {
				let explicitRep = e[symbolRscRep] ?? null;
				let rep = (explicitRep === null ? ++captureCnt2 : explicitRep) >>> 0;
				explicitRep === null && rep !== 0 && e || captureTable2.byRep();
				let slots = captureTable2.slots;
				slots || captureTable2.set(rep, e);
				handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable2, rep, !1);
				slots && (slots[handle4] = e);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt32((arg2 >>> 0) + 4, handle4, !0);
			break;
		}
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 0, 1, !0);
			var val5 = e;
			let enum5;
			switch (val5) {
				case "access":
					enum5 = 0;
					break;
				case "would-block":
					enum5 = 1;
					break;
				case "already":
					enum5 = 2;
					break;
				case "bad-descriptor":
					enum5 = 3;
					break;
				case "busy":
					enum5 = 4;
					break;
				case "deadlock":
					enum5 = 5;
					break;
				case "quota":
					enum5 = 6;
					break;
				case "exist":
					enum5 = 7;
					break;
				case "file-too-large":
					enum5 = 8;
					break;
				case "illegal-byte-sequence":
					enum5 = 9;
					break;
				case "in-progress":
					enum5 = 10;
					break;
				case "interrupted":
					enum5 = 11;
					break;
				case "invalid":
					enum5 = 12;
					break;
				case "io":
					enum5 = 13;
					break;
				case "is-directory":
					enum5 = 14;
					break;
				case "loop":
					enum5 = 15;
					break;
				case "too-many-links":
					enum5 = 16;
					break;
				case "message-size":
					enum5 = 17;
					break;
				case "name-too-long":
					enum5 = 18;
					break;
				case "no-device":
					enum5 = 19;
					break;
				case "no-entry":
					enum5 = 20;
					break;
				case "no-lock":
					enum5 = 21;
					break;
				case "insufficient-memory":
					enum5 = 22;
					break;
				case "insufficient-space":
					enum5 = 23;
					break;
				case "not-directory":
					enum5 = 24;
					break;
				case "not-empty":
					enum5 = 25;
					break;
				case "not-recoverable":
					enum5 = 26;
					break;
				case "unsupported":
					enum5 = 27;
					break;
				case "no-tty":
					enum5 = 28;
					break;
				case "no-such-device":
					enum5 = 29;
					break;
				case "overflow":
					enum5 = 30;
					break;
				case "not-permitted":
					enum5 = 31;
					break;
				case "pipe":
					enum5 = 32;
					break;
				case "read-only":
					enum5 = 33;
					break;
				case "invalid-seek":
					enum5 = 34;
					break;
				case "text-file-busy":
					enum5 = 35;
					break;
				case "cross-device":
					enum5 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val5}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 4, enum5, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline24 = function(arg0, arg1, arg2) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.writeViaStream(BigInt.asUintN(64, BigInt(arg1))));
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 0, 0, !0);
			if (!(e instanceof OutputStream)) throw TypeError("Resource error: Not a valid \"OutputStream\" resource.");
			var handle4 = e[symbolRscHandle];
			if (!handle4) {
				let explicitRep = e[symbolRscRep] ?? null;
				let rep = (explicitRep === null ? ++captureCnt3 : explicitRep) >>> 0;
				explicitRep === null && rep !== 0 && e || captureTable3.byRep();
				let slots = captureTable3.slots;
				slots || captureTable3.set(rep, e);
				handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable3, rep, !1);
				slots && (slots[handle4] = e);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt32((arg2 >>> 0) + 4, handle4, !0);
			break;
		}
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 0, 1, !0);
			var val5 = e;
			let enum5;
			switch (val5) {
				case "access":
					enum5 = 0;
					break;
				case "would-block":
					enum5 = 1;
					break;
				case "already":
					enum5 = 2;
					break;
				case "bad-descriptor":
					enum5 = 3;
					break;
				case "busy":
					enum5 = 4;
					break;
				case "deadlock":
					enum5 = 5;
					break;
				case "quota":
					enum5 = 6;
					break;
				case "exist":
					enum5 = 7;
					break;
				case "file-too-large":
					enum5 = 8;
					break;
				case "illegal-byte-sequence":
					enum5 = 9;
					break;
				case "in-progress":
					enum5 = 10;
					break;
				case "interrupted":
					enum5 = 11;
					break;
				case "invalid":
					enum5 = 12;
					break;
				case "io":
					enum5 = 13;
					break;
				case "is-directory":
					enum5 = 14;
					break;
				case "loop":
					enum5 = 15;
					break;
				case "too-many-links":
					enum5 = 16;
					break;
				case "message-size":
					enum5 = 17;
					break;
				case "name-too-long":
					enum5 = 18;
					break;
				case "no-device":
					enum5 = 19;
					break;
				case "no-entry":
					enum5 = 20;
					break;
				case "no-lock":
					enum5 = 21;
					break;
				case "insufficient-memory":
					enum5 = 22;
					break;
				case "insufficient-space":
					enum5 = 23;
					break;
				case "not-directory":
					enum5 = 24;
					break;
				case "not-empty":
					enum5 = 25;
					break;
				case "not-recoverable":
					enum5 = 26;
					break;
				case "unsupported":
					enum5 = 27;
					break;
				case "no-tty":
					enum5 = 28;
					break;
				case "no-such-device":
					enum5 = 29;
					break;
				case "overflow":
					enum5 = 30;
					break;
				case "not-permitted":
					enum5 = 31;
					break;
				case "pipe":
					enum5 = 32;
					break;
				case "read-only":
					enum5 = 33;
					break;
				case "invalid-seek":
					enum5 = 34;
					break;
				case "text-file-busy":
					enum5 = 35;
					break;
				case "cross-device":
					enum5 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val5}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg2 >>> 0) + 4, enum5, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline25 = function(arg0, arg1) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.appendViaStream());
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 0, !0);
			if (!(e instanceof OutputStream)) throw TypeError("Resource error: Not a valid \"OutputStream\" resource.");
			var handle4 = e[symbolRscHandle];
			if (!handle4) {
				let explicitRep = e[symbolRscRep] ?? null;
				let rep = (explicitRep === null ? ++captureCnt3 : explicitRep) >>> 0;
				explicitRep === null && rep !== 0 && e || captureTable3.byRep();
				let slots = captureTable3.slots;
				slots || captureTable3.set(rep, e);
				handle4 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable3, rep, !1);
				slots && (slots[handle4] = e);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 4, handle4, !0);
			break;
		}
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 1, !0);
			var val5 = e;
			let enum5;
			switch (val5) {
				case "access":
					enum5 = 0;
					break;
				case "would-block":
					enum5 = 1;
					break;
				case "already":
					enum5 = 2;
					break;
				case "bad-descriptor":
					enum5 = 3;
					break;
				case "busy":
					enum5 = 4;
					break;
				case "deadlock":
					enum5 = 5;
					break;
				case "quota":
					enum5 = 6;
					break;
				case "exist":
					enum5 = 7;
					break;
				case "file-too-large":
					enum5 = 8;
					break;
				case "illegal-byte-sequence":
					enum5 = 9;
					break;
				case "in-progress":
					enum5 = 10;
					break;
				case "interrupted":
					enum5 = 11;
					break;
				case "invalid":
					enum5 = 12;
					break;
				case "io":
					enum5 = 13;
					break;
				case "is-directory":
					enum5 = 14;
					break;
				case "loop":
					enum5 = 15;
					break;
				case "too-many-links":
					enum5 = 16;
					break;
				case "message-size":
					enum5 = 17;
					break;
				case "name-too-long":
					enum5 = 18;
					break;
				case "no-device":
					enum5 = 19;
					break;
				case "no-entry":
					enum5 = 20;
					break;
				case "no-lock":
					enum5 = 21;
					break;
				case "insufficient-memory":
					enum5 = 22;
					break;
				case "insufficient-space":
					enum5 = 23;
					break;
				case "not-directory":
					enum5 = 24;
					break;
				case "not-empty":
					enum5 = 25;
					break;
				case "not-recoverable":
					enum5 = 26;
					break;
				case "unsupported":
					enum5 = 27;
					break;
				case "no-tty":
					enum5 = 28;
					break;
				case "no-such-device":
					enum5 = 29;
					break;
				case "overflow":
					enum5 = 30;
					break;
				case "not-permitted":
					enum5 = 31;
					break;
				case "pipe":
					enum5 = 32;
					break;
				case "read-only":
					enum5 = 33;
					break;
				case "invalid-seek":
					enum5 = 34;
					break;
				case "text-file-busy":
					enum5 = 35;
					break;
				case "cross-device":
					enum5 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val5}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 4, enum5, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline26 = function(arg0, arg1) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.getFlags());
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 0, !0);
			let flags4 = 0;
			if (typeof e == "object" && e) flags4 = !!e.read | 0 | !!e.write << 1 | !!e.fileIntegritySync << 2 | !!e.dataIntegritySync << 3 | !!e.requestedWriteSync << 4 | !!e.mutateDirectory << 5;
			else if (e != null) throw TypeError("only an object, undefined or null can be converted to flags");
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 1, flags4, !0);
			break;
		}
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 1, !0);
			var val5 = e;
			let enum5;
			switch (val5) {
				case "access":
					enum5 = 0;
					break;
				case "would-block":
					enum5 = 1;
					break;
				case "already":
					enum5 = 2;
					break;
				case "bad-descriptor":
					enum5 = 3;
					break;
				case "busy":
					enum5 = 4;
					break;
				case "deadlock":
					enum5 = 5;
					break;
				case "quota":
					enum5 = 6;
					break;
				case "exist":
					enum5 = 7;
					break;
				case "file-too-large":
					enum5 = 8;
					break;
				case "illegal-byte-sequence":
					enum5 = 9;
					break;
				case "in-progress":
					enum5 = 10;
					break;
				case "interrupted":
					enum5 = 11;
					break;
				case "invalid":
					enum5 = 12;
					break;
				case "io":
					enum5 = 13;
					break;
				case "is-directory":
					enum5 = 14;
					break;
				case "loop":
					enum5 = 15;
					break;
				case "too-many-links":
					enum5 = 16;
					break;
				case "message-size":
					enum5 = 17;
					break;
				case "name-too-long":
					enum5 = 18;
					break;
				case "no-device":
					enum5 = 19;
					break;
				case "no-entry":
					enum5 = 20;
					break;
				case "no-lock":
					enum5 = 21;
					break;
				case "insufficient-memory":
					enum5 = 22;
					break;
				case "insufficient-space":
					enum5 = 23;
					break;
				case "not-directory":
					enum5 = 24;
					break;
				case "not-empty":
					enum5 = 25;
					break;
				case "not-recoverable":
					enum5 = 26;
					break;
				case "unsupported":
					enum5 = 27;
					break;
				case "no-tty":
					enum5 = 28;
					break;
				case "no-such-device":
					enum5 = 29;
					break;
				case "overflow":
					enum5 = 30;
					break;
				case "not-permitted":
					enum5 = 31;
					break;
				case "pipe":
					enum5 = 32;
					break;
				case "read-only":
					enum5 = 33;
					break;
				case "invalid-seek":
					enum5 = 34;
					break;
				case "text-file-busy":
					enum5 = 35;
					break;
				case "cross-device":
					enum5 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val5}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 1, enum5, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline27 = function(arg0, arg1, arg2, arg3) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	var ptr3 = arg1 >>> 0 >>> 0;
	var len3 = arg2 >>> 0;
	var buffer3 = memory0.buffer;
	if (ptr3 + len3 * 1 > buffer3.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
	var result3 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer3, ptr3, len3), !0);
	let ret;
	try {
		try {
			let hostRet4 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.createDirectoryAt(result3));
			ret = typeof hostRet4 == "object" && hostRet4 && (hostRet4.tag === "ok" || hostRet4.tag === "err") ? hostRet4 : {
				tag: "ok",
				val: hostRet4
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok":
			variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 0, 0, !0);
			break;
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 0, 1, !0);
			var val5 = e;
			let enum5;
			switch (val5) {
				case "access":
					enum5 = 0;
					break;
				case "would-block":
					enum5 = 1;
					break;
				case "already":
					enum5 = 2;
					break;
				case "bad-descriptor":
					enum5 = 3;
					break;
				case "busy":
					enum5 = 4;
					break;
				case "deadlock":
					enum5 = 5;
					break;
				case "quota":
					enum5 = 6;
					break;
				case "exist":
					enum5 = 7;
					break;
				case "file-too-large":
					enum5 = 8;
					break;
				case "illegal-byte-sequence":
					enum5 = 9;
					break;
				case "in-progress":
					enum5 = 10;
					break;
				case "interrupted":
					enum5 = 11;
					break;
				case "invalid":
					enum5 = 12;
					break;
				case "io":
					enum5 = 13;
					break;
				case "is-directory":
					enum5 = 14;
					break;
				case "loop":
					enum5 = 15;
					break;
				case "too-many-links":
					enum5 = 16;
					break;
				case "message-size":
					enum5 = 17;
					break;
				case "name-too-long":
					enum5 = 18;
					break;
				case "no-device":
					enum5 = 19;
					break;
				case "no-entry":
					enum5 = 20;
					break;
				case "no-lock":
					enum5 = 21;
					break;
				case "insufficient-memory":
					enum5 = 22;
					break;
				case "insufficient-space":
					enum5 = 23;
					break;
				case "not-directory":
					enum5 = 24;
					break;
				case "not-empty":
					enum5 = 25;
					break;
				case "not-recoverable":
					enum5 = 26;
					break;
				case "unsupported":
					enum5 = 27;
					break;
				case "no-tty":
					enum5 = 28;
					break;
				case "no-such-device":
					enum5 = 29;
					break;
				case "overflow":
					enum5 = 30;
					break;
				case "not-permitted":
					enum5 = 31;
					break;
				case "pipe":
					enum5 = 32;
					break;
				case "read-only":
					enum5 = 33;
					break;
				case "invalid-seek":
					enum5 = 34;
					break;
				case "text-file-busy":
					enum5 = 35;
					break;
				case "cross-device":
					enum5 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val5}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg3 >>> 0) + 1, enum5, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline28 = function(arg0, arg1) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.stat());
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant13 = ret;
	switch (variant13.tag) {
		case "ok": {
			let e = variant13.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 0, !0);
			var { type: v4_0, linkCount: v4_1, size: v4_2, dataAccessTimestamp: v4_3, dataModificationTimestamp: v4_4, statusChangeTimestamp: v4_5 } = e;
			var val5 = v4_0;
			let enum5;
			switch (val5) {
				case "unknown":
					enum5 = 0;
					break;
				case "block-device":
					enum5 = 1;
					break;
				case "character-device":
					enum5 = 2;
					break;
				case "directory":
					enum5 = 3;
					break;
				case "fifo":
					enum5 = 4;
					break;
				case "symbolic-link":
					enum5 = 5;
					break;
				case "regular-file":
					enum5 = 6;
					break;
				case "socket":
					enum5 = 7;
					break;
				default:
					v4_0 instanceof Error && console.error(v4_0);
					throw TypeError(`"${val5}" is not one of the cases of descriptor-type`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, enum5, !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 16, toUint64(_jcoStrictNumericContext, v4_1), !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 24, toUint64(_jcoStrictNumericContext, v4_2), !0);
			var variant7 = v4_3;
			if (variant7 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 32, 0, !0);
			else {
				let e = variant7;
				dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 32, 1, !0);
				var { seconds: v6_0, nanoseconds: v6_1 } = e;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 40, toUint64(_jcoStrictNumericContext, v6_0), !0);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 48, toUint32(_jcoStrictNumericContext, v6_1), !0);
			}
			var variant9 = v4_4;
			if (variant9 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 56, 0, !0);
			else {
				let e = variant9;
				dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 56, 1, !0);
				var { seconds: v8_0, nanoseconds: v8_1 } = e;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 64, toUint64(_jcoStrictNumericContext, v8_0), !0);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 72, toUint32(_jcoStrictNumericContext, v8_1), !0);
			}
			var variant11 = v4_5;
			if (variant11 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 80, 0, !0);
			else {
				let e = variant11;
				dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 80, 1, !0);
				var { seconds: v10_0, nanoseconds: v10_1 } = e;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 88, toUint64(_jcoStrictNumericContext, v10_0), !0);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg1 >>> 0) + 96, toUint32(_jcoStrictNumericContext, v10_1), !0);
			}
			break;
		}
		case "err": {
			let e = variant13.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 1, !0);
			var val12 = e;
			let enum12;
			switch (val12) {
				case "access":
					enum12 = 0;
					break;
				case "would-block":
					enum12 = 1;
					break;
				case "already":
					enum12 = 2;
					break;
				case "bad-descriptor":
					enum12 = 3;
					break;
				case "busy":
					enum12 = 4;
					break;
				case "deadlock":
					enum12 = 5;
					break;
				case "quota":
					enum12 = 6;
					break;
				case "exist":
					enum12 = 7;
					break;
				case "file-too-large":
					enum12 = 8;
					break;
				case "illegal-byte-sequence":
					enum12 = 9;
					break;
				case "in-progress":
					enum12 = 10;
					break;
				case "interrupted":
					enum12 = 11;
					break;
				case "invalid":
					enum12 = 12;
					break;
				case "io":
					enum12 = 13;
					break;
				case "is-directory":
					enum12 = 14;
					break;
				case "loop":
					enum12 = 15;
					break;
				case "too-many-links":
					enum12 = 16;
					break;
				case "message-size":
					enum12 = 17;
					break;
				case "name-too-long":
					enum12 = 18;
					break;
				case "no-device":
					enum12 = 19;
					break;
				case "no-entry":
					enum12 = 20;
					break;
				case "no-lock":
					enum12 = 21;
					break;
				case "insufficient-memory":
					enum12 = 22;
					break;
				case "insufficient-space":
					enum12 = 23;
					break;
				case "not-directory":
					enum12 = 24;
					break;
				case "not-empty":
					enum12 = 25;
					break;
				case "not-recoverable":
					enum12 = 26;
					break;
				case "unsupported":
					enum12 = 27;
					break;
				case "no-tty":
					enum12 = 28;
					break;
				case "no-such-device":
					enum12 = 29;
					break;
				case "overflow":
					enum12 = 30;
					break;
				case "not-permitted":
					enum12 = 31;
					break;
				case "pipe":
					enum12 = 32;
					break;
				case "read-only":
					enum12 = 33;
					break;
				case "invalid-seek":
					enum12 = 34;
					break;
				case "text-file-busy":
					enum12 = 35;
					break;
				case "cross-device":
					enum12 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val12}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, enum12, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline29 = function(arg0, arg1, arg2, arg3, arg4) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	var flags3 = { symlinkFollow: !!(arg1 & 1) };
	var ptr4 = arg2 >>> 0 >>> 0;
	var len4 = arg3 >>> 0;
	var buffer4 = memory0.buffer;
	if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
	var result4 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4), !0);
	let ret;
	try {
		try {
			let hostRet5 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.statAt(flags3, result4));
			ret = typeof hostRet5 == "object" && hostRet5 && (hostRet5.tag === "ok" || hostRet5.tag === "err") ? hostRet5 : {
				tag: "ok",
				val: hostRet5
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant15 = ret;
	switch (variant15.tag) {
		case "ok": {
			let e = variant15.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 0, 0, !0);
			var { type: v6_0, linkCount: v6_1, size: v6_2, dataAccessTimestamp: v6_3, dataModificationTimestamp: v6_4, statusChangeTimestamp: v6_5 } = e;
			var val7 = v6_0;
			let enum7;
			switch (val7) {
				case "unknown":
					enum7 = 0;
					break;
				case "block-device":
					enum7 = 1;
					break;
				case "character-device":
					enum7 = 2;
					break;
				case "directory":
					enum7 = 3;
					break;
				case "fifo":
					enum7 = 4;
					break;
				case "symbolic-link":
					enum7 = 5;
					break;
				case "regular-file":
					enum7 = 6;
					break;
				case "socket":
					enum7 = 7;
					break;
				default:
					v6_0 instanceof Error && console.error(v6_0);
					throw TypeError(`"${val7}" is not one of the cases of descriptor-type`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 8, enum7, !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 16, toUint64(_jcoStrictNumericContext, v6_1), !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 24, toUint64(_jcoStrictNumericContext, v6_2), !0);
			var variant9 = v6_3;
			if (variant9 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 32, 0, !0);
			else {
				let e = variant9;
				dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 32, 1, !0);
				var { seconds: v8_0, nanoseconds: v8_1 } = e;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 40, toUint64(_jcoStrictNumericContext, v8_0), !0);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg4 >>> 0) + 48, toUint32(_jcoStrictNumericContext, v8_1), !0);
			}
			var variant11 = v6_4;
			if (variant11 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 56, 0, !0);
			else {
				let e = variant11;
				dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 56, 1, !0);
				var { seconds: v10_0, nanoseconds: v10_1 } = e;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 64, toUint64(_jcoStrictNumericContext, v10_0), !0);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg4 >>> 0) + 72, toUint32(_jcoStrictNumericContext, v10_1), !0);
			}
			var variant13 = v6_5;
			if (variant13 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 80, 0, !0);
			else {
				let e = variant13;
				dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 80, 1, !0);
				var { seconds: v12_0, nanoseconds: v12_1 } = e;
				dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 88, toUint64(_jcoStrictNumericContext, v12_0), !0);
				dataView(_jcoDataViewCacheContext, memory0).setInt32((arg4 >>> 0) + 96, toUint32(_jcoStrictNumericContext, v12_1), !0);
			}
			break;
		}
		case "err": {
			let e = variant15.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 0, 1, !0);
			var val14 = e;
			let enum14;
			switch (val14) {
				case "access":
					enum14 = 0;
					break;
				case "would-block":
					enum14 = 1;
					break;
				case "already":
					enum14 = 2;
					break;
				case "bad-descriptor":
					enum14 = 3;
					break;
				case "busy":
					enum14 = 4;
					break;
				case "deadlock":
					enum14 = 5;
					break;
				case "quota":
					enum14 = 6;
					break;
				case "exist":
					enum14 = 7;
					break;
				case "file-too-large":
					enum14 = 8;
					break;
				case "illegal-byte-sequence":
					enum14 = 9;
					break;
				case "in-progress":
					enum14 = 10;
					break;
				case "interrupted":
					enum14 = 11;
					break;
				case "invalid":
					enum14 = 12;
					break;
				case "io":
					enum14 = 13;
					break;
				case "is-directory":
					enum14 = 14;
					break;
				case "loop":
					enum14 = 15;
					break;
				case "too-many-links":
					enum14 = 16;
					break;
				case "message-size":
					enum14 = 17;
					break;
				case "name-too-long":
					enum14 = 18;
					break;
				case "no-device":
					enum14 = 19;
					break;
				case "no-entry":
					enum14 = 20;
					break;
				case "no-lock":
					enum14 = 21;
					break;
				case "insufficient-memory":
					enum14 = 22;
					break;
				case "insufficient-space":
					enum14 = 23;
					break;
				case "not-directory":
					enum14 = 24;
					break;
				case "not-empty":
					enum14 = 25;
					break;
				case "not-recoverable":
					enum14 = 26;
					break;
				case "unsupported":
					enum14 = 27;
					break;
				case "no-tty":
					enum14 = 28;
					break;
				case "no-such-device":
					enum14 = 29;
					break;
				case "overflow":
					enum14 = 30;
					break;
				case "not-permitted":
					enum14 = 31;
					break;
				case "pipe":
					enum14 = 32;
					break;
				case "read-only":
					enum14 = 33;
					break;
				case "invalid-seek":
					enum14 = 34;
					break;
				case "text-file-busy":
					enum14 = 35;
					break;
				case "cross-device":
					enum14 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val14}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 8, enum14, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline30 = function(arg0, arg1, arg2, arg3, arg4, arg5, arg6) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	var flags3 = { symlinkFollow: !!(arg1 & 1) };
	var ptr4 = arg2 >>> 0 >>> 0;
	var len4 = arg3 >>> 0;
	var buffer4 = memory0.buffer;
	if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
	var result4 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4), !0);
	var flags5 = {
		create: !!(arg4 & 1),
		directory: !!(arg4 & 2),
		exclusive: !!(arg4 & 4),
		truncate: !!(arg4 & 8)
	};
	var flags6 = {
		read: !!(arg5 & 1),
		write: !!(arg5 & 2),
		fileIntegritySync: !!(arg5 & 4),
		dataIntegritySync: !!(arg5 & 8),
		requestedWriteSync: !!(arg5 & 16),
		mutateDirectory: !!(arg5 & 32)
	};
	let ret;
	try {
		try {
			let hostRet7 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.openAt(flags3, result4, flags5, flags6));
			ret = typeof hostRet7 == "object" && hostRet7 && (hostRet7.tag === "ok" || hostRet7.tag === "err") ? hostRet7 : {
				tag: "ok",
				val: hostRet7
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant10 = ret;
	switch (variant10.tag) {
		case "ok": {
			let e = variant10.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg6 >>> 0) + 0, 0, !0);
			if (!(e instanceof Descriptor)) throw TypeError("Resource error: Not a valid \"Descriptor\" resource.");
			var handle8 = e[symbolRscHandle];
			if (!handle8) {
				let explicitRep = e[symbolRscRep] ?? null;
				let rep = (explicitRep === null ? ++captureCnt6 : explicitRep) >>> 0;
				explicitRep === null && rep !== 0 && e || captureTable6.byRep();
				let slots = captureTable6.slots;
				slots || captureTable6.set(rep, e);
				handle8 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable6, rep, !1);
				slots && (slots[handle8] = e);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt32((arg6 >>> 0) + 4, handle8, !0);
			break;
		}
		case "err": {
			let e = variant10.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg6 >>> 0) + 0, 1, !0);
			var val9 = e;
			let enum9;
			switch (val9) {
				case "access":
					enum9 = 0;
					break;
				case "would-block":
					enum9 = 1;
					break;
				case "already":
					enum9 = 2;
					break;
				case "bad-descriptor":
					enum9 = 3;
					break;
				case "busy":
					enum9 = 4;
					break;
				case "deadlock":
					enum9 = 5;
					break;
				case "quota":
					enum9 = 6;
					break;
				case "exist":
					enum9 = 7;
					break;
				case "file-too-large":
					enum9 = 8;
					break;
				case "illegal-byte-sequence":
					enum9 = 9;
					break;
				case "in-progress":
					enum9 = 10;
					break;
				case "interrupted":
					enum9 = 11;
					break;
				case "invalid":
					enum9 = 12;
					break;
				case "io":
					enum9 = 13;
					break;
				case "is-directory":
					enum9 = 14;
					break;
				case "loop":
					enum9 = 15;
					break;
				case "too-many-links":
					enum9 = 16;
					break;
				case "message-size":
					enum9 = 17;
					break;
				case "name-too-long":
					enum9 = 18;
					break;
				case "no-device":
					enum9 = 19;
					break;
				case "no-entry":
					enum9 = 20;
					break;
				case "no-lock":
					enum9 = 21;
					break;
				case "insufficient-memory":
					enum9 = 22;
					break;
				case "insufficient-space":
					enum9 = 23;
					break;
				case "not-directory":
					enum9 = 24;
					break;
				case "not-empty":
					enum9 = 25;
					break;
				case "not-recoverable":
					enum9 = 26;
					break;
				case "unsupported":
					enum9 = 27;
					break;
				case "no-tty":
					enum9 = 28;
					break;
				case "no-such-device":
					enum9 = 29;
					break;
				case "overflow":
					enum9 = 30;
					break;
				case "not-permitted":
					enum9 = 31;
					break;
				case "pipe":
					enum9 = 32;
					break;
				case "read-only":
					enum9 = 33;
					break;
				case "invalid-seek":
					enum9 = 34;
					break;
				case "text-file-busy":
					enum9 = 35;
					break;
				case "cross-device":
					enum9 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val9}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg6 >>> 0) + 4, enum9, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline31 = function(arg0, arg1) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	let ret;
	try {
		try {
			let hostRet3 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.metadataHash());
			ret = typeof hostRet3 == "object" && hostRet3 && (hostRet3.tag === "ok" || hostRet3.tag === "err") ? hostRet3 : {
				tag: "ok",
				val: hostRet3
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant6 = ret;
	switch (variant6.tag) {
		case "ok": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 0, !0);
			var { lower: v4_0, upper: v4_1 } = e;
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 8, toUint64(_jcoStrictNumericContext, v4_0), !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg1 >>> 0) + 16, toUint64(_jcoStrictNumericContext, v4_1), !0);
			break;
		}
		case "err": {
			let e = variant6.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 0, 1, !0);
			var val5 = e;
			let enum5;
			switch (val5) {
				case "access":
					enum5 = 0;
					break;
				case "would-block":
					enum5 = 1;
					break;
				case "already":
					enum5 = 2;
					break;
				case "bad-descriptor":
					enum5 = 3;
					break;
				case "busy":
					enum5 = 4;
					break;
				case "deadlock":
					enum5 = 5;
					break;
				case "quota":
					enum5 = 6;
					break;
				case "exist":
					enum5 = 7;
					break;
				case "file-too-large":
					enum5 = 8;
					break;
				case "illegal-byte-sequence":
					enum5 = 9;
					break;
				case "in-progress":
					enum5 = 10;
					break;
				case "interrupted":
					enum5 = 11;
					break;
				case "invalid":
					enum5 = 12;
					break;
				case "io":
					enum5 = 13;
					break;
				case "is-directory":
					enum5 = 14;
					break;
				case "loop":
					enum5 = 15;
					break;
				case "too-many-links":
					enum5 = 16;
					break;
				case "message-size":
					enum5 = 17;
					break;
				case "name-too-long":
					enum5 = 18;
					break;
				case "no-device":
					enum5 = 19;
					break;
				case "no-entry":
					enum5 = 20;
					break;
				case "no-lock":
					enum5 = 21;
					break;
				case "insufficient-memory":
					enum5 = 22;
					break;
				case "insufficient-space":
					enum5 = 23;
					break;
				case "not-directory":
					enum5 = 24;
					break;
				case "not-empty":
					enum5 = 25;
					break;
				case "not-recoverable":
					enum5 = 26;
					break;
				case "unsupported":
					enum5 = 27;
					break;
				case "no-tty":
					enum5 = 28;
					break;
				case "no-such-device":
					enum5 = 29;
					break;
				case "overflow":
					enum5 = 30;
					break;
				case "not-permitted":
					enum5 = 31;
					break;
				case "pipe":
					enum5 = 32;
					break;
				case "read-only":
					enum5 = 33;
					break;
				case "invalid-seek":
					enum5 = 34;
					break;
				case "text-file-busy":
					enum5 = 35;
					break;
				case "cross-device":
					enum5 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val5}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg1 >>> 0) + 8, enum5, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline32 = function(arg0, arg1, arg2, arg3, arg4) {
	var handle1 = arg0;
	var rep2 = rscTableRep(_jcoResourceTableGetContext, handleTable6, handle1);
	var rsc0 = captureTable6.slots ? captureTable6.slots[handle1] : captureTable6.get(rep2);
	if (!rsc0) {
		rsc0 = Object.create(Descriptor.prototype);
		Object.defineProperty(rsc0, symbolRscHandle, {
			writable: !0,
			value: handle1
		});
		Object.defineProperty(rsc0, symbolRscRep, {
			writable: !0,
			value: rep2
		});
		var _jcoBorrowWrappers;
		(_jcoBorrowWrappers ??= []).push(rsc0);
	}
	var flags3 = { symlinkFollow: !!(arg1 & 1) };
	var ptr4 = arg2 >>> 0 >>> 0;
	var len4 = arg3 >>> 0;
	var buffer4 = memory0.buffer;
	if (ptr4 + len4 * 1 > buffer4.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
	var result4 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer4, ptr4, len4), !0);
	let ret;
	try {
		try {
			let hostRet5 = _trackHostOperation(_jcoComponentHostOperationContext, () => rsc0.metadataHashAt(flags3, result4));
			ret = typeof hostRet5 == "object" && hostRet5 && (hostRet5.tag === "ok" || hostRet5.tag === "err") ? hostRet5 : {
				tag: "ok",
				val: hostRet5
			};
		} catch (e) {
			if (getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(e)) throw e;
			ret = {
				tag: "err",
				val: getErrorPayload(hasOwnProperty, e)
			};
		}
		(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	} finally {
		if (_jcoBorrowWrappers) for (let rsc of _jcoBorrowWrappers) rsc[symbolRscHandle] = void 0;
	}
	var variant8 = ret;
	switch (variant8.tag) {
		case "ok": {
			let e = variant8.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 0, 0, !0);
			var { lower: v6_0, upper: v6_1 } = e;
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 8, toUint64(_jcoStrictNumericContext, v6_0), !0);
			dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg4 >>> 0) + 16, toUint64(_jcoStrictNumericContext, v6_1), !0);
			break;
		}
		case "err": {
			let e = variant8.val;
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 0, 1, !0);
			var val7 = e;
			let enum7;
			switch (val7) {
				case "access":
					enum7 = 0;
					break;
				case "would-block":
					enum7 = 1;
					break;
				case "already":
					enum7 = 2;
					break;
				case "bad-descriptor":
					enum7 = 3;
					break;
				case "busy":
					enum7 = 4;
					break;
				case "deadlock":
					enum7 = 5;
					break;
				case "quota":
					enum7 = 6;
					break;
				case "exist":
					enum7 = 7;
					break;
				case "file-too-large":
					enum7 = 8;
					break;
				case "illegal-byte-sequence":
					enum7 = 9;
					break;
				case "in-progress":
					enum7 = 10;
					break;
				case "interrupted":
					enum7 = 11;
					break;
				case "invalid":
					enum7 = 12;
					break;
				case "io":
					enum7 = 13;
					break;
				case "is-directory":
					enum7 = 14;
					break;
				case "loop":
					enum7 = 15;
					break;
				case "too-many-links":
					enum7 = 16;
					break;
				case "message-size":
					enum7 = 17;
					break;
				case "name-too-long":
					enum7 = 18;
					break;
				case "no-device":
					enum7 = 19;
					break;
				case "no-entry":
					enum7 = 20;
					break;
				case "no-lock":
					enum7 = 21;
					break;
				case "insufficient-memory":
					enum7 = 22;
					break;
				case "insufficient-space":
					enum7 = 23;
					break;
				case "not-directory":
					enum7 = 24;
					break;
				case "not-empty":
					enum7 = 25;
					break;
				case "not-recoverable":
					enum7 = 26;
					break;
				case "unsupported":
					enum7 = 27;
					break;
				case "no-tty":
					enum7 = 28;
					break;
				case "no-such-device":
					enum7 = 29;
					break;
				case "overflow":
					enum7 = 30;
					break;
				case "not-permitted":
					enum7 = 31;
					break;
				case "pipe":
					enum7 = 32;
					break;
				case "read-only":
					enum7 = 33;
					break;
				case "invalid-seek":
					enum7 = 34;
					break;
				case "text-file-busy":
					enum7 = 35;
					break;
				case "cross-device":
					enum7 = 36;
					break;
				default:
					e instanceof Error && console.error(e);
					throw TypeError(`"${val7}" is not one of the cases of error-code`);
			}
			dataView(_jcoDataViewCacheContext, memory0).setInt8((arg4 >>> 0) + 8, enum7, !0);
			break;
		}
		default: throw TypeError("invalid variant specified for result");
	}
};
const _trampoline33 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getEnvironment());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var vec3 = ret;
	var len3 = vec3.length;
	var result3 = realloc0(0, 0, 4, len3 * 16);
	result3 >>>= 0;
	if (result3 % 4 != 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
	{
		let remaining = memory0.buffer.byteLength - result3;
		if (remaining < 0 || len3 > Math.floor(remaining / 16)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
	}
	if (result3 < 0 || len3 < 0 || len3 > 16777215 || result3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - result3) / 16)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
	for (let i = 0; i < len3; i++) {
		let e = vec3[i];
		let base = result3 + i * 16;
		var [tuple0_0, tuple0_1] = e;
		var encodeRes = _encodeSyncUtf8(_jcoSyncUtf8Context, tuple0_0, realloc0, memory0);
		var ptr1 = encodeRes.ptr;
		var len1 = encodeRes.len;
		dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len1, !0);
		dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr1, !0);
		var encodeRes = _encodeSyncUtf8(_jcoSyncUtf8Context, tuple0_1, realloc0, memory0);
		var ptr2 = encodeRes.ptr;
		var len2 = encodeRes.len;
		dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, len2, !0);
		dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, ptr2, !0);
	}
	dataView(_jcoDataViewCacheContext, memory0).setUint32((arg0 >>> 0) + 4, len3, !0);
	dataView(_jcoDataViewCacheContext, memory0).setUint32((arg0 >>> 0) + 0, result3, !0);
};
const handleTable4 = [T_FLAG, 0];
handleTable4._componentIdx = 0;
handleTable4._resourceKind = "host-defined resource";
handleTable4._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
handleTable4._resourcePeers.push(handleTable4);
const captureTable4 = new _jcoIndexedResourceCaptures(handleTable4);
let captureCnt4 = 0;
STORE_TRAP.resourceTables.push(captureTable4);
const _trampoline34 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getTerminalStdin());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var variant1 = ret;
	if (variant1 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg0 >>> 0) + 0, 0, !0);
	else {
		let e = variant1;
		dataView(_jcoDataViewCacheContext, memory0).setInt8((arg0 >>> 0) + 0, 1, !0);
		if (!(e instanceof TerminalInput)) throw TypeError("Resource error: Not a valid \"TerminalInput\" resource.");
		var handle0 = e[symbolRscHandle];
		if (!handle0) {
			let explicitRep = e[symbolRscRep] ?? null;
			let rep = (explicitRep === null ? ++captureCnt4 : explicitRep) >>> 0;
			explicitRep === null && rep !== 0 && e || captureTable4.byRep();
			let slots = captureTable4.slots;
			slots || captureTable4.set(rep, e);
			handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable4, rep, !1);
			slots && (slots[handle0] = e);
		}
		dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 4, handle0, !0);
	}
};
const handleTable5 = [T_FLAG, 0];
handleTable5._componentIdx = 0;
handleTable5._resourceKind = "host-defined resource";
handleTable5._resourcePeers = handleTable0._resourcePeers ??= [handleTable0];
handleTable5._resourcePeers.push(handleTable5);
const captureTable5 = new _jcoIndexedResourceCaptures(handleTable5);
let captureCnt5 = 0;
STORE_TRAP.resourceTables.push(captureTable5);
const _trampoline35 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getTerminalStdout());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var variant1 = ret;
	if (variant1 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg0 >>> 0) + 0, 0, !0);
	else {
		let e = variant1;
		dataView(_jcoDataViewCacheContext, memory0).setInt8((arg0 >>> 0) + 0, 1, !0);
		if (!(e instanceof TerminalOutput)) throw TypeError("Resource error: Not a valid \"TerminalOutput\" resource.");
		var handle0 = e[symbolRscHandle];
		if (!handle0) {
			let explicitRep = e[symbolRscRep] ?? null;
			let rep = (explicitRep === null ? ++captureCnt5 : explicitRep) >>> 0;
			explicitRep === null && rep !== 0 && e || captureTable5.byRep();
			let slots = captureTable5.slots;
			slots || captureTable5.set(rep, e);
			handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable5, rep, !1);
			slots && (slots[handle0] = e);
		}
		dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 4, handle0, !0);
	}
};
const _trampoline36 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getTerminalStderr());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var variant1 = ret;
	if (variant1 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8((arg0 >>> 0) + 0, 0, !0);
	else {
		let e = variant1;
		dataView(_jcoDataViewCacheContext, memory0).setInt8((arg0 >>> 0) + 0, 1, !0);
		if (!(e instanceof TerminalOutput)) throw TypeError("Resource error: Not a valid \"TerminalOutput\" resource.");
		var handle0 = e[symbolRscHandle];
		if (!handle0) {
			let explicitRep = e[symbolRscRep] ?? null;
			let rep = (explicitRep === null ? ++captureCnt5 : explicitRep) >>> 0;
			explicitRep === null && rep !== 0 && e || captureTable5.byRep();
			let slots = captureTable5.slots;
			slots || captureTable5.set(rep, e);
			handle0 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable5, rep, !1);
			slots && (slots[handle0] = e);
		}
		dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 4, handle0, !0);
	}
};
const _trampoline37 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => now$1());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var { seconds: v0_0, nanoseconds: v0_1 } = ret;
	dataView(_jcoDataViewCacheContext, memory0).setBigInt64((arg0 >>> 0) + 0, toUint64(_jcoStrictNumericContext, v0_0), !0);
	dataView(_jcoDataViewCacheContext, memory0).setInt32((arg0 >>> 0) + 8, toUint32(_jcoStrictNumericContext, v0_1), !0);
};
const _trampoline38 = function(arg0) {
	let ret;
	try {
		ret = _trackHostOperation(_jcoComponentHostOperationContext, () => getDirectories());
	} catch (err) {
		getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
		getCurrentTask(_jcoTaskLookupContext, 0)?.task.reject(err);
		throw err;
	}
	(STORE_TRAP.stopped || STORE_TRAP.error !== null) && getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfInterrupted();
	var vec3 = ret;
	var len3 = vec3.length;
	var result3 = realloc0(0, 0, 4, len3 * 12);
	result3 >>>= 0;
	if (result3 % 4 != 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
	{
		let remaining = memory0.buffer.byteLength - result3;
		if (remaining < 0 || len3 > Math.floor(remaining / 12)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
	}
	if (result3 < 0 || len3 < 0 || len3 > 22369621 || result3 > memory0.buffer.byteLength || len3 > Math.floor((memory0.buffer.byteLength - result3) / 12)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
	for (let i = 0; i < len3; i++) {
		let e = vec3[i];
		let base = result3 + i * 12;
		var [tuple0_0, tuple0_1] = e;
		if (!(tuple0_0 instanceof Descriptor)) throw TypeError("Resource error: Not a valid \"Descriptor\" resource.");
		var handle1 = tuple0_0[symbolRscHandle];
		if (!handle1) {
			let explicitRep = tuple0_0[symbolRscRep] ?? null;
			let rep = (explicitRep === null ? ++captureCnt6 : explicitRep) >>> 0;
			explicitRep === null && rep !== 0 && tuple0_0 || captureTable6.byRep();
			let slots = captureTable6.slots;
			slots || captureTable6.set(rep, tuple0_0);
			handle1 = rscTableCreateOwn(HANDLE_INDEX_SPACES, handleTable6, rep, !1);
			slots && (slots[handle1] = tuple0_0);
		}
		dataView(_jcoDataViewCacheContext, memory0).setInt32(base + 0, handle1, !0);
		var encodeRes = _encodeSyncUtf8(_jcoSyncUtf8Context, tuple0_1, realloc0, memory0);
		var ptr2 = encodeRes.ptr;
		var len2 = encodeRes.len;
		dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 8, len2, !0);
		dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, ptr2, !0);
	}
	dataView(_jcoDataViewCacheContext, memory0).setUint32((arg0 >>> 0) + 4, len3, !0);
	dataView(_jcoDataViewCacheContext, memory0).setUint32((arg0 >>> 0) + 0, result3, !0);
};
let exports2;
let postReturn0;
let exports1Diff;
function diff(arg0) {
	_initialized || throwUninitialized();
	getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).throwIfTrapped();
	let { task } = createNewCurrentImplicitThread(_jcoTaskCreateContext, {
		componentIdx: 0,
		isAsync: !1,
		isManualAsync: !1,
		preserveFutureResult: !1,
		entryFnName: "exports1Diff",
		callbackFnName: null,
		errHandling: "none",
		callingWasmExport: !0,
		stringEncoding: "utf8",
		indexOnEntry: !0
	});
	task.enterSync();
	let threadID = task.defaultThread().id();
	return _withGlobalCurrentThreadMeta(CURRENT_TASK_META, {
		taskID: task.id(),
		threadID,
		componentIdx: task.componentIdx(),
		fn: () => {
			try {
				var vec8 = arg0;
				var len8 = vec8.length;
				var result8 = realloc0(0, 0, 4, len8 * 44);
				result8 >>>= 0;
				if (result8 % 4 != 0) throw new WebAssemblyRuntimeError("realloc return: result not aligned");
				{
					let remaining = memory0.buffer.byteLength - result8;
					if (remaining < 0 || len8 > Math.floor(remaining / 44)) throw new WebAssemblyRuntimeError("realloc return: beyond end of memory");
				}
				if (result8 < 0 || len8 < 0 || len8 > 6100805 || result8 > memory0.buffer.byteLength || len8 > Math.floor((memory0.buffer.byteLength - result8) / 44)) throw new WebAssemblyRuntimeError("wasm trap: out of bounds memory access");
				for (let i = 0; i < len8; i++) {
					let e = vec8[i];
					let base = result8 + i * 44;
					var { path: v0_0, oldPath: v0_1, before: v0_2, after: v0_3 } = e;
					var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, v0_0, realloc0, memory0);
					var ptr1 = encodeRes.ptr;
					var len1 = encodeRes.len;
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 4, len1, !0);
					dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 0, ptr1, !0);
					var variant3 = v0_1;
					if (variant3 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 0, !0);
					else {
						let e = variant3;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 8, 1, !0);
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr2 = encodeRes.ptr;
						var len2 = encodeRes.len;
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 16, len2, !0);
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 12, ptr2, !0);
					}
					var variant5 = v0_2;
					if (variant5 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 20, 0, !0);
					else {
						let e = variant5;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 20, 1, !0);
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr4 = encodeRes.ptr;
						var len4 = encodeRes.len;
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 28, len4, !0);
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 24, ptr4, !0);
					}
					var variant7 = v0_3;
					if (variant7 == null) dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 32, 0, !0);
					else {
						let e = variant7;
						dataView(_jcoDataViewCacheContext, memory0).setInt8(base + 32, 1, !0);
						var encodeRes = _utf8AllocateAndEncode(TEXT_ENCODER_UTF8, e, realloc0, memory0);
						var ptr6 = encodeRes.ptr;
						var len6 = encodeRes.len;
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 40, len6, !0);
						dataView(_jcoDataViewCacheContext, memory0).setUint32(base + 36, ptr6, !0);
					}
				}
				let ret;
				try {
					ret = exports1Diff(result8, len8);
				} catch (err) {
					typeof WebAssembly.Exception == "function" && err instanceof WebAssembly.Exception && (err = new WebAssemblyRuntimeError("wasm trap: uncaught exception propagated out of component", { cause: err }));
					getOrCreateAsyncState(_jcoComponentStateLookupContext, 0).markTrapped(err);
					task.setErrored(err);
					task.reject(err);
					task.exit();
					throw err;
				}
				task.endInitialInvocation();
				var ptr9 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 0, !0) >>> 0;
				var len9 = dataView(_jcoDataViewCacheContext, memory0).getUint32((ret >>> 0) + 4, !0) >>> 0;
				var buffer9 = memory0.buffer;
				if (ptr9 + len9 * 1 > buffer9.byteLength) throw new WebAssemblyRuntimeError("string pointer/length out of bounds of memory");
				var result9 = _decodeUtf8(WebAssemblyRuntimeError, TEXT_DECODER_UTF8, new Uint8Array(buffer9, ptr9, len9));
				task.resolve([result9]);
				let retCopy = result9;
				try {
					postReturn0(ret);
				} catch (err) {
					err = _postReturnTrap(_jcoComponentPostReturnTrapContext, 0, err);
					task.reject(err);
					throw err;
				}
				task.exit();
				return retCopy;
			} catch (err) {
				if (!task.isResolvedState()) {
					task.setErrored(err);
					task.reject(err);
				}
				task.isExited() || task.exit({ skipExclusiveLockCheck: !0 });
				throw err;
			}
		}
	});
}
function trampoline0(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable1, handle);
		if (handleEntry.own) {
			let rsc = captureTable1.slots ? captureTable1.slots[handle] : captureTable1.get(handleEntry.rep);
			if (rsc) {
				captureTable1.slots ? captureTable1.slots[handle] = void 0 : captureTable1.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else Error$1[symbolCabiDispose] && Error$1[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline1(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable0, handle);
		if (handleEntry.own) {
			let rsc = captureTable0.slots ? captureTable0.slots[handle] : captureTable0.get(handleEntry.rep);
			if (rsc) {
				captureTable0.slots ? captureTable0.slots[handle] = void 0 : captureTable0.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else Pollable[symbolCabiDispose] && Pollable[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline2(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable2, handle);
		if (handleEntry.own) {
			let rsc = captureTable2.slots ? captureTable2.slots[handle] : captureTable2.get(handleEntry.rep);
			if (rsc) {
				captureTable2.slots ? captureTable2.slots[handle] = void 0 : captureTable2.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else InputStream[symbolCabiDispose] && InputStream[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline3(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable3, handle);
		if (handleEntry.own) {
			let rsc = captureTable3.slots ? captureTable3.slots[handle] : captureTable3.get(handleEntry.rep);
			if (rsc) {
				captureTable3.slots ? captureTable3.slots[handle] = void 0 : captureTable3.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else OutputStream[symbolCabiDispose] && OutputStream[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline4(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable4, handle);
		if (handleEntry.own) {
			let rsc = captureTable4.slots ? captureTable4.slots[handle] : captureTable4.get(handleEntry.rep);
			if (rsc) {
				captureTable4.slots ? captureTable4.slots[handle] = void 0 : captureTable4.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else TerminalInput[symbolCabiDispose] && TerminalInput[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline5(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable5, handle);
		if (handleEntry.own) {
			let rsc = captureTable5.slots ? captureTable5.slots[handle] : captureTable5.get(handleEntry.rep);
			if (rsc) {
				captureTable5.slots ? captureTable5.slots[handle] = void 0 : captureTable5.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else TerminalOutput[symbolCabiDispose] && TerminalOutput[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline6(handle) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let handleEntry = rscTableRemove(_jcoResourceRemoveContext, handleTable6, handle);
		if (handleEntry.own) {
			let rsc = captureTable6.slots ? captureTable6.slots[handle] : captureTable6.get(handleEntry.rep);
			if (rsc) {
				captureTable6.slots ? captureTable6.slots[handle] = void 0 : captureTable6.delete(handleEntry.rep);
				STORE_TRAP.disposed.add(rsc);
				rsc[symbolDispose] && rsc[symbolDispose]();
			} else Descriptor[symbolCabiDispose] && Descriptor[symbolCabiDispose](handleEntry.rep);
		}
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !0);
	}
}
function trampoline7(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline7(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline7, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline8(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline8(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline8, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline9(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline9(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline9, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline10(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline10(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline10, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline11(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline11(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline11, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline12() {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline12();
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline12);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline13() {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline13();
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline13);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline14() {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline14();
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline14);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline15() {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline15();
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline15);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline16(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline16(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline16, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline17(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline17(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline17, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline18(arg0, arg1, arg2) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline18(arg0, arg1, arg2);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline18, arg0, arg1, arg2);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline19(arg0, arg1, arg2) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline19(arg0, arg1, arg2);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline19, arg0, arg1, arg2);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline20(arg0, arg1) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline20(arg0, arg1);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline20, arg0, arg1);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline21(arg0, arg1, arg2, arg3) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline21(arg0, arg1, arg2, arg3);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline21, arg0, arg1, arg2, arg3);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline22(arg0, arg1) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline22(arg0, arg1);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline22, arg0, arg1);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline23(arg0, arg1, arg2) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline23(arg0, arg1, arg2);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline23, arg0, arg1, arg2);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline24(arg0, arg1, arg2) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline24(arg0, arg1, arg2);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline24, arg0, arg1, arg2);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline25(arg0, arg1) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline25(arg0, arg1);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline25, arg0, arg1);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline26(arg0, arg1) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline26(arg0, arg1);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline26, arg0, arg1);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline27(arg0, arg1, arg2, arg3) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline27(arg0, arg1, arg2, arg3);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline27, arg0, arg1, arg2, arg3);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline28(arg0, arg1) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline28(arg0, arg1);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline28, arg0, arg1);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline29(arg0, arg1, arg2, arg3, arg4) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline29(arg0, arg1, arg2, arg3, arg4);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline29, arg0, arg1, arg2, arg3, arg4);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline30(arg0, arg1, arg2, arg3, arg4, arg5, arg6) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline30(arg0, arg1, arg2, arg3, arg4, arg5, arg6);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline30, arg0, arg1, arg2, arg3, arg4, arg5, arg6);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline31(arg0, arg1) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline31(arg0, arg1);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline31, arg0, arg1);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline32(arg0, arg1, arg2, arg3, arg4) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline32(arg0, arg1, arg2, arg3, arg4);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline32, arg0, arg1, arg2, arg3, arg4);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline33(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline33(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline33, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline34(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline34(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline34, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline35(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline35(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline35, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline36(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline36(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline36, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline37(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline37(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline37, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
function trampoline38(arg0) {
	try {
		if (instanceFlags0.value !== 1) throw new WebAssemblyRuntimeError("cannot leave component instance");
		let owner = CURRENT_TASK_META.current;
		if (owner?.componentIdx === 0 && syncImportTasks0[syncImportTasks0.length - 1]?.id === owner.taskID) return _trampoline38(arg0);
		return _lowerSyncImport(_jcoTaskCompatImportContext, 0, _trampoline38, arg0);
	} catch (err) {
		throw _recordTrap(_jcoComponentRecordTrapContext, 0, err, !1);
	}
}
let _initialized = !1;
export const $init = (() => {
	let gen = (function* _initGenerator() {
		let module0 = fetchCompile(_jcoFetchCompileContext, new URL("./sem_diff.core.wasm", import.meta.url));
		Promise.resolve(module0).catch(() => {});
		let module1 = base64Compile(_jcoBase64CompileContext, "AGFzbQEAAAABLwdgAX8AYAN/f38AYAN/fn8AYAJ/fwBgBH9/f38AYAV/f39/fwBgB39/f39/f38AAxcWAAECAwQDAgIDAwQDBQYDBQAAAAAAAAQFAXABFhYHcBcBMAAAATEAAQEyAAIBMwADATQABAE1AAUBNgAGATcABwE4AAgBOQAJAjEwAAoCMTEACwIxMgAMAjEzAA0CMTQADgIxNQAPAjE2ABACMTcAEQIxOAASAjE5ABMCMjAAFAIyMQAVCCRpbXBvcnRzAQAKoQIWCQAgAEEAEQAACw0AIAAgASACQQERAQALDQAgACABIAJBAhECAAsLACAAIAFBAxEDAAsPACAAIAEgAiADQQQRBAALCwAgACABQQURAwALDQAgACABIAJBBhECAAsNACAAIAEgAkEHEQIACwsAIAAgAUEIEQMACwsAIAAgAUEJEQMACw8AIAAgASACIANBChEEAAsLACAAIAFBCxEDAAsRACAAIAEgAiADIARBDBEFAAsVACAAIAEgAiADIAQgBSAGQQ0RBgALCwAgACABQQ4RAwALEQAgACABIAIgAyAEQQ8RBQALCQAgAEEQEQAACwkAIABBEREAAAsJACAAQRIRAAALCQAgAEETEQAACwkAIABBFBEAAAsJACAAQRURAAALAC8JcHJvZHVjZXJzAQxwcm9jZXNzZWQtYnkBDXdpdC1jb21wb25lbnQHMC4yNTcuMQ");
		Promise.resolve(module1).catch(() => {});
		let module2 = base64Compile(_jcoBase64CompileContext, "AGFzbQEAAAABMghgAX8AYAN/f38AYAN/fn8AYAJ/fwBgBH9/f38AYAV/f39/fwBgB39/f39/f38AYAAAAqUCGAZhY3R1YWwBMAAABmFjdHVhbAExAAEGYWN0dWFsATIAAgZhY3R1YWwBMwADBmFjdHVhbAE0AAQGYWN0dWFsATUAAwZhY3R1YWwBNgACBmFjdHVhbAE3AAIGYWN0dWFsATgAAwZhY3R1YWwBOQADBmFjdHVhbAIxMAAEBmFjdHVhbAIxMQADBmFjdHVhbAIxMgAFBmFjdHVhbAIxMwAGBmFjdHVhbAIxNAADBmFjdHVhbAIxNQAFBmFjdHVhbAIxNgAABmFjdHVhbAIxNwAABmFjdHVhbAIxOAAABmFjdHVhbAIxOQAABmFjdHVhbAIyMAAABmFjdHVhbAIyMQAABG1haW4LX2luaXRpYWxpemUABwRzaGltCCRpbXBvcnRzAXABFhYIARYJHAEAQQALFgABAgMEBQYHCAkKCwwNDg8QERITFBUALwlwcm9kdWNlcnMBDHByb2Nlc3NlZC1ieQENd2l0LWNvbXBvbmVudAcwLjI1Ny4x");
		Promise.resolve(module2).catch(() => {});
		let _initTask0;
		let _initTaskID0;
		let _initThreadID0;
		try {
			{
				let { task, taskID, threadID } = createNewCurrentImplicitThread(_jcoTaskCreateContext, {
					componentIdx: 0,
					isAsync: !1,
					callingWasmExport: !0,
					entryFnName: "<initialize>"
				});
				_initTask0 = task;
				_initTaskID0 = taskID;
				_initThreadID0 = threadID;
				_setGlobalCurrentThreadMeta(CURRENT_TASK_META, {
					componentIdx: 0,
					taskID,
					threadID
				});
			}
			({exports: exports0} = yield instantiateCore(WebAssembly, yield module1));
			({exports: exports1} = yield instantiateCore(WebAssembly, yield module0, {
				__proto__: null,
				"wasi:cli/environment@0.2.12": {
					__proto__: null,
					"get-environment": exports0[16]
				},
				"wasi:cli/exit@0.2.12": {
					__proto__: null,
					exit: trampoline7,
					"exit-with-code": trampoline8
				},
				"wasi:cli/stderr@0.2.12": {
					__proto__: null,
					"get-stderr": trampoline14
				},
				"wasi:cli/stdin@0.2.12": {
					__proto__: null,
					"get-stdin": trampoline12
				},
				"wasi:cli/stdout@0.2.12": {
					__proto__: null,
					"get-stdout": trampoline13
				},
				"wasi:cli/terminal-input@0.2.12": {
					__proto__: null,
					"[resource-drop]terminal-input": trampoline4
				},
				"wasi:cli/terminal-output@0.2.12": {
					__proto__: null,
					"[resource-drop]terminal-output": trampoline5
				},
				"wasi:cli/terminal-stderr@0.2.12": {
					__proto__: null,
					"get-terminal-stderr": exports0[19]
				},
				"wasi:cli/terminal-stdin@0.2.12": {
					__proto__: null,
					"get-terminal-stdin": exports0[17]
				},
				"wasi:cli/terminal-stdout@0.2.12": {
					__proto__: null,
					"get-terminal-stdout": exports0[18]
				},
				"wasi:clocks/monotonic-clock@0.2.12": {
					__proto__: null,
					now: trampoline15,
					"subscribe-duration": trampoline16
				},
				"wasi:clocks/wall-clock@0.2.12": {
					__proto__: null,
					now: exports0[20]
				},
				"wasi:filesystem/preopens@0.2.12": {
					__proto__: null,
					"get-directories": exports0[21]
				},
				"wasi:filesystem/types@0.2.12": {
					__proto__: null,
					"[method]descriptor.append-via-stream": exports0[8],
					"[method]descriptor.create-directory-at": exports0[10],
					"[method]descriptor.get-flags": exports0[9],
					"[method]descriptor.metadata-hash": exports0[14],
					"[method]descriptor.metadata-hash-at": exports0[15],
					"[method]descriptor.open-at": exports0[13],
					"[method]descriptor.read-via-stream": exports0[6],
					"[method]descriptor.stat": exports0[11],
					"[method]descriptor.stat-at": exports0[12],
					"[method]descriptor.write-via-stream": exports0[7],
					"[resource-drop]descriptor": trampoline6
				},
				"wasi:io/error@0.2.12": {
					__proto__: null,
					"[resource-drop]error": trampoline0
				},
				"wasi:io/poll@0.2.12": {
					__proto__: null,
					"[method]pollable.block": trampoline9,
					"[resource-drop]pollable": trampoline1,
					poll: exports0[1]
				},
				"wasi:io/streams@0.2.12": {
					__proto__: null,
					"[method]input-stream.read": exports0[2],
					"[method]input-stream.subscribe": trampoline10,
					"[method]output-stream.blocking-flush": exports0[5],
					"[method]output-stream.check-write": exports0[3],
					"[method]output-stream.subscribe": trampoline11,
					"[method]output-stream.write": exports0[4],
					"[resource-drop]input-stream": trampoline2,
					"[resource-drop]output-stream": trampoline3
				},
				"wasi:random/insecure-seed@0.2.12": {
					__proto__: null,
					"insecure-seed": exports0[0]
				}
			}));
			memory0 = exports1.memory;
			realloc0 = _guardSyncRealloc(instanceFlags0, (oldPtr, oldSize, align, newSize) => exports1.cabi_realloc(oldPtr, oldSize, align, newSize));
			({exports: exports2} = yield instantiateCore(WebAssembly, yield module2, (_setGlobalCurrentThreadMeta(CURRENT_TASK_META, {
				componentIdx: 0,
				taskID: _initTaskID0,
				threadID: _initThreadID0
			}), {
				__proto__: null,
				actual: {
					__proto__: null,
					0: trampoline17,
					1: trampoline18,
					10: trampoline27,
					11: trampoline28,
					12: trampoline29,
					13: trampoline30,
					14: trampoline31,
					15: trampoline32,
					16: trampoline33,
					17: trampoline34,
					18: trampoline35,
					19: trampoline36,
					2: trampoline19,
					20: trampoline37,
					21: trampoline38,
					3: trampoline20,
					4: trampoline21,
					5: trampoline22,
					6: trampoline23,
					7: trampoline24,
					8: trampoline25,
					9: trampoline26
				},
				main: {
					__proto__: null,
					_initialize: exports1._initialize
				},
				shim: {
					__proto__: null,
					$imports: exports0.$imports
				}
			})));
			postReturn0 = guardCannotLeave(_jcoThreadLookupContext, 0, exports1.cabi_post_diff, !1);
		} finally {
			_clearCurrentTask(CURRENT_TASK_META, {
				componentIdx: 0,
				taskID: _initTaskID0,
				threadID: _initThreadID0
			});
			if (_initTask0) {
				_initTask0.resolve([]);
				_initTask0.exit({ skipExclusiveLockCheck: !0 });
			}
		}
		_initialized = !0;
		exports1Diff = exports1.diff;
	})();
	let promise, resolve, reject;
	function normalizeInstantiationError(e) {
		if (typeof WebAssembly < "u" && typeof WebAssembly.SuspendError == "function" && e instanceof WebAssembly.SuspendError) return new WebAssembly.RuntimeError("cannot block a synchronous task before returning");
		return e;
	}
	function runNext(value) {
		try {
			let done;
			do
				({value, done} = gen.next(value));
			while (!(value instanceof Promise) && !done);
			if (done) return resolve ? resolve(value) : value;
			promise ||= new Promise((_resolve, _reject) => (resolve = _resolve, reject = _reject));
			value.then(runNext, (e) => reject(normalizeInstantiationError(e)));
		} catch (e) {
			e = normalizeInstantiationError(e);
			if (reject) reject(e);
			else throw e;
		}
	}
	let maybeSyncReturn = runNext(null);
	return promise || maybeSyncReturn;
})();
export { diff };
export const _util = {
	stop: _stopInstance.bind(void 0, _jcoComponentStopContext),
	whenIdle: _whenIdle.bind(void 0, _jcoComponentIdleContext)
};
