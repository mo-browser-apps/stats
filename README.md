# MōStats

A compact system monitor for your Mac. See CPU, memory, network and disk at a glance, and find any process in a
searchable list.

https://github.com/user-attachments/assets/5c2ef538-3f27-4711-8f60-ac12e7706483

## Features

- Live CPU, memory, network, disk, uptime and CPU temperature.
- A searchable process list that groups each app with its helpers and macOS's own processes under System.
- Process details: command line, executable path, start time, user, threads and CPU and memory totals.
- Reveal a process in Finder, quit it or force quit it.
- Built with [MōBrowser](https://teamdev.com/mobrowser/), React and TypeScript, with a small native module for metrics
  and processes.

## Download

Download MōStats for Apple silicon Macs from [teamdev.com/mo-apps/mostats](https://teamdev.com/mo-apps/mostats/).

## Development

Requirements:

- macOS 14 or later on Apple silicon.
- [Node.js](https://nodejs.org/en/download/) 24.14.1 or later.
- Xcode Command Line Tools, for the native module: `xcode-select --install`.

```bash
npm install
npm run gen        # generate IPC code; run again after changing a .proto file
npm run dev        # run the app
npm test
npm run lint
npm run typecheck
npm run build      # production build
npm run verify     # all of the above checks, then a build
```

## Releases

Drover builds, signs and publishes releases with [release.yml](.github/workflows/release.yml).
It also sets `app.updateServerUrl`, so builds from source don't check for updates.

## Project Layout

- `src/main/`: app lifecycle, window, menu bar icon, metrics and process services.
- `src/renderer/`: the React UI: overview, process list and details.
- `src/native/`: C++ and Objective-C++ probes for memory, network, temperature and processes.
- `tests/unit/`: unit tests.

## License

MIT. See [LICENSE](LICENSE).
