# Fuzzing

Deterministic differential fuzzers compare the native implementation with
`camaro-ts` (build it first with `cd ts && npm run build`). Each script accepts
`startSeed` and `iterations` arguments and exits on the first mismatch or WASM
crash.

```sh
node fuzz/index.js
npm run fuzz

node fuzz/xpath.js 1 1000
node fuzz/json.js 1 500
node fuzz/template.js 1 500
node fuzz/xml-features.js 1 500
node fuzz/unicode-xml.js 1 500
node fuzz/pool.js 1 40 16
node fuzz/bytes.js 1 1000
```

`pool.js` also takes a batch size and benefits from `CAMARO_POOL_SIZE=4`.
`bytes.js` checks that malformed XML and invalid UTF-8 never trap the WASM
runtime. `xpath.js` exercises axes, predicates, operators and the custom string
functions.
