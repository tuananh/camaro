"use strict";

const FN = { transform: 0, toJson: 1, prettyPrint: 2 };

const CTRL = {
	REQUEST_ID: 0,
	XML_LEN: 1,
	FN: 2,
};

const textEncoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

function sabEnabled() {
	if (typeof SharedArrayBuffer === "undefined") return false;
	const raw = process.env.CAMARO_SAB_IPC;
	if (raw === "0" || raw === "false" || raw === "off") return false;
	return true;
}

function defaultXmlSabBytes() {
	const n = Number(process.env.CAMARO_SAB_XML_BYTES || 0);
	return n > 0 ? n : 512 * 1024;
}

function fitsSabXmlPayload(xml) {
	const max = defaultXmlSabBytes();
	if (typeof xml === "string") return xml.length * 3 <= max;
	if (typeof Buffer !== "undefined" && Buffer.isBuffer(xml)) return xml.length <= max;
	if (xml instanceof ArrayBuffer) return xml.byteLength <= max;
	if (ArrayBuffer.isView(xml)) return xml.byteLength <= max;
	return false;
}

function createSabChannel() {
	return {
		control: new Int32Array(new SharedArrayBuffer(12)),
		xml: new Uint8Array(new SharedArrayBuffer(defaultXmlSabBytes())),
	};
}

function fnCode(fn) {
	if (fn === "transform") return FN.transform;
	if (fn === "toJson") return FN.toJson;
	if (fn === "prettyPrint") return FN.prettyPrint;
	return -1;
}

function writeBytesToSab(channel, bytes) {
	if (bytes.byteLength > channel.xml.byteLength) {
		throw new RangeError(
			`XML payload (${bytes.byteLength} bytes) exceeds CAMARO_SAB_XML_BYTES (${channel.xml.byteLength})`,
		);
	}
	channel.xml.set(bytes);
	Atomics.store(channel.control, CTRL.XML_LEN, bytes.byteLength);
}

function writeStringXmlToSab(channel, xml) {
	if (!textEncoder) {
		return writeBytesToSab(channel, new Uint8Array(Buffer.from(xml, "utf8")));
	}
	const worstCase = xml.length * 3;
	if (worstCase > channel.xml.byteLength) {
		throw new RangeError(
			`XML payload (> ${worstCase} bytes) exceeds CAMARO_SAB_XML_BYTES (${channel.xml.byteLength})`,
		);
	}
	const { written } = textEncoder.encodeInto(xml, channel.xml);
	Atomics.store(channel.control, CTRL.XML_LEN, written);
}

function stripXmlFromTask(task) {
	const args = task.args.slice();
	args[0] = null;
	return { fn: task.fn, args, recycleXml: false };
}

module.exports = {
	FN,
	CTRL,
	sabEnabled,
	createSabChannel,
	fnCode,
	writeBytesToSab,
	writeStringXmlToSab,
	fitsSabXmlPayload,
	stripXmlFromTask,
};
