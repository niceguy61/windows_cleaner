# Building GhostBuster on macOS

This branch (`mac`) is the cross-platform variant. The Windows-only features are
`#[cfg]`-gated so the app compiles and runs on macOS. `main` remains the Windows build.

## Requirements

- macOS 10.15+ (tested target: Intel / `x86_64-apple-darwin`; Apple Silicon also works)
- **Xcode Command Line Tools** — `xcode-select --install`
- **Rust** (stable) — https://rustup.rs
- **Node.js 22+**

## Build

```bash
git clone -b mac https://github.com/niceguy61/windows_cleaner.git
cd windows_cleaner
npm install
npm run tauri build
# → src-tauri/target/release/bundle/dmg/GhostBuster_*.dmg
#   (+ bundle/macos/GhostBuster.app)
```

The DMG is built for your host architecture automatically. To build both:

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm run tauri build -- --target universal-apple-darwin
```

## Notes / limitations on macOS

- **Un-signed DMG**: Gatekeeper will warn. Open with right-click → Open, or:
  `xattr -dr com.apple.quarantine /Applications/GhostBuster.app`
  For distribution, sign & notarize with an Apple Developer ID (Tauri `bundle.macOS`).
- **No registry** on macOS → registry-based "orphan app data" detection is disabled
  (icons/shortcuts/temp/large-file scans still work).
- **Windows Defender (MpCmdRun)** and **WSL** features are skipped.
- **GPU/VRAM** uses `nvidia-smi` (N/A on Mac) → shown as "N/A".
- **Docker** works if Docker Desktop for Mac is running.
- Dev-cache paths are Windows-oriented (macOS cache dirs may show 0/partial).
- AI (LLM) settings work the same (Settings → AI: Base URL / Key / Model).

## Windows-only modules (gated)

`scanner::inventory` (winreg), `defender` (MpCmdRun), `docker::wsl`, and all
`cmd /C` shells (`shell::shell` → `sh -c` on macOS).
