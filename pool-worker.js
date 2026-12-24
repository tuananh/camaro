"use strict";

const { parentPort, workerData } = require("worker_threads");
const workerFn = require("./worker");
const { parseCamaroJson } = require("./json-parse");
const { CTRL } = require("./sab-ipc");

const sabChannel = workerData && workerData.sab ? workerData.sab : null;

parentPort.on("message", async ({ id, task, sab: useSab }) => {
	try {
		if (useSab && sabChannel) {
			const xmlLen = Atomics.load(sabChannel.control, CTRL.XML_LEN);
			const localTask = {
				fn: task.fn,
				args: [sabChannel.xml.subarray(0, xmlLen), ...task.args.slice(1)],
			};

			const raw = await workerFn(localTask);
			// The result must travel by message: Atomics.waitAsync on the parent
			// occasionally misses its notification, which leaves the task pending.
			// JSON strings are cheaply cloned by V8. Avoiding the explicit
			// UTF-8 encode into SAB and decode on the parent removes two
			// copies from the latency-sensitive single-request path.
			parentPort.postMessage({ id, raw: true, result: raw });
			return;
		}

		const xmlBuf = task.args[0];
		const transfer = [];
		const recycleXml =
			task.recycleXml &&
			xmlBuf instanceof Uint8Array &&
			xmlBuf.buffer &&
			xmlBuf.buffer.byteLength > 0;
		if (recycleXml) transfer.push(xmlBuf.buffer);
		parentPort.postMessage(
			{
				id,
				result: parseCamaroJson(await workerFn(task)),
				xmlBuf: recycleXml ? xmlBuf : undefined,
			},
			transfer,
		);
	} catch (err) {
		parentPort.postMessage({
			id,
			error: err && err.message ? err.message : String(err),
		});
	}
});
