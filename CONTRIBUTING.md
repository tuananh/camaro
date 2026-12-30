# Contributing to camaro

* [Issues](#issues)
* [Pull Requests](#pull-requests)
* [Setup development environment](#setup-development-environment)
* [Code style](#code-style)
* [Releasing](#releasing)

## Issues

* State version of node/camaro/OS.
* Include a minimal script which can reproduce the issue.

## Pull Requests

* Make sure all tests pass.
* If new feature(s) is included, write test(s) for them as well.
* Check the benchmark script to see if there's any performance regression.

## Setup development environment

Install [Nix](https://nixos.org/download/) with flakes enabled, then enter the
project's pinned development environment:

```sh
nix develop

npm install

# for fetching c++ dependencies using napa
npm run install-deps

# build the WebAssembly module
npm run build

# tests
npm test
```

## Code style

Run `npm run format` before submitting changes and use `npm run format:check`
to verify formatting without modifying files.

C and C++ code uses tabs with a width of four, Allman braces, and left-aligned
pointers. Variables use `snake_case`, functions use `lowerCamelCase`, types use
`UpperCamelCase`, global constants use `kCamelCase`, and macros use
`SCARY_CASE`. Public native symbols have a `camaro_` prefix.

The core implementation is C++98 and does not use the STL, RTTI, or exceptions.
Pugixml is its sole dependency and is built with exceptions disabled. The
Emscripten/Embind adapter is compiled separately with a modern C++ standard and
may use the STL required at the JavaScript boundary.

JavaScript and TypeScript follow the repository Prettier configuration: tabs,
single quotes, semicolons, and a 150-column print width. Existing public
JavaScript and WebAssembly names are compatibility constraints and do not
change to match private naming rules.

The files in `dist/` are generated. Do not edit them directly; run
`npm run build` after native changes and commit both regenerated artifacts.
Before submitting a native change, run a warning-clean build, `npm test`, and
the relevant benchmark.

## Releasing

`camaro` and `camaro-ts` are published by the
[release workflow](.github/workflows/release.yaml) when a tag is pushed. Each
package has its own version and tag:

| Package | Version in | Tag |
| :--- | :--- | :--- |
| `camaro` | `package.json` | `v1.2.3` |
| `camaro-ts` | `ts/package.json`, `ts/package-lock.json` | `camaro-ts-v1.2.3` |

1. If `src/`, `build.sh` or the pugixml version changed, make sure the rebuilt
   `dist/` is committed. The workflow publishes the committed files and does not
   check that they match the source.
2. In `CHANGELOG.md`, rename the `Unreleased` heading to the new version.
3. Set the new version. For `camaro-ts`, run the command in `ts/`:

   ```sh
   npm version 1.2.3 --no-git-tag-version
   ```

4. Commit as `release: 1.2.3`, push to `develop` and wait for CI to pass on every
   platform. The release workflow runs the tests again, but only on Linux with
   the LTS version of Node.js.

   A job that was cancelled because no runner was available is not a test
   failure. Re-run it first. If there is still no runner, you can release once
   all other jobs pass, including at least one on the same platform. Wait for the
   missing jobs if the release changes the worker pool. Never skip a job that
   failed.
5. Tag that commit and push the tag:

   ```sh
   git tag v1.2.3
   git push origin v1.2.3
   ```

   The workflow stops before publishing if the tag does not match the version or
   if a test fails.
6. Check the version on npm, then create a GitHub release from the existing tag.

A version with a hyphen, such as `1.2.3-rc.0`, is published with the `next`
dist-tag, so `npm install` does not pick it up by default. Use one to try out a
major release.

The workflow can also be started by hand from the Actions tab for `camaro`,
`camaro-ts` or both. It then publishes the versions on the selected branch
without checking a tag, so prefer a tag.
