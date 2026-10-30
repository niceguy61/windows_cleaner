<p align="center">
  <img src="docs/banner.png" width="920" alt="GhostBuster" />
</p>

<h1 align="center">GhostBuster</h1>

<p align="center">
  지운 뒤에도 <b>망령처럼</b> 남은 잔여 파일·폴더를 찾아 <b>퇴치</b>하고,<br/>
  개발 캐시 · Docker · 의존성 취약점(CVE)까지 한 번에 정리하는 Windows 도구
</p>

<p align="center">
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" />
  <img alt="Rust" src="https://img.shields.io/badge/Rust-1.99-000?logo=rust" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" />
  <img alt="Windows" src="https://img.shields.io/badge/Windows-10%2F11-0078D6?logo=windows" />
  <img alt="License" src="https://img.shields.io/badge/hackathon-Kiro-ff2d55" />
</p>

---

## 스크린샷

| 실시간 대시보드 | 고스트 스캔 |
|---|---|
| ![대시보드](docs/screenshots/02-dashboard.png) | ![스캔](docs/screenshots/01-scan.png) |

| 취약점 검사 (CVE) | 개발 정리 |
|---|---|
| ![CVE](docs/screenshots/03-cve.png) | ![개발 정리](docs/screenshots/04-dev.png) |

| 격리함 | 설정 |
|---|---|
| ![격리함](docs/screenshots/05-quarantine.png) | ![설정](docs/screenshots/06-settings.png) |

---

## 컨셉

Windows 사용자 프로필에는 앱을 지운 뒤에도 찌꺼기가 쌓인다. GhostBuster는 프로필/드라이브를
스캔해 **"고스트"**를 찾아내고, **왜 고스트인지 근거를 설명한 뒤**, 사용자가 확인하면
**되돌릴 수 있게(격리)** 안전하게 퇴치한다. 여기에 개발자 환경 정리까지 더했다.

> 원칙: **발견·퇴치는 유쾌하게, 삭제는 정직하고 되돌릴 수 있게.**

## 주요 기능

### 👻 고스트 탐지 · 안전 삭제
- **고아 앱 데이터** — 레지스트리 설치 목록과 대조해 제거된 앱의 잔여 AppData 폴더 탐지
- **깨진 바로가기** — 대상이 사라진 `.lnk` (바탕화면·시작메뉴·최근 문서)
- **대용량 파일 전수 검색** — 프로필/선택 드라이브에서 모델·미디어·아카이브 탐지
- **방치된 임시 파일**, **Windows.old**
- 위험도·신뢰도·**원인 한 줄 설명**, 검색(`*.gguf`, `ext:onnx`, 와일드카드)
- **트리맵** 보기(대용량 파일을 면적으로 시각화) + 삭제 전 **대상 미리보기·위험경고**
- 삭제는 기본이 **격리(이동)** → 언제든 복구. 시스템 경로 하드 블록 + 감사 로그

### 🛡 CVE 취약점 검증 (OSV.dev)
- 디스크의 의존성 파일(`package-lock.json`, `requirements.txt`, `poetry.lock`, `go.mod`,
  `Cargo.lock`, `pom.xml`, `packages.config`)에서 이름+버전 수집 → **OSV.dev 배치 조회**
- 각 취약점의 **수정 버전(fixed)** 을 OSV 데이터에서 직접 추출 → "→ x.y.z 이상으로 업데이트"
- **언어별 배지 필터** (Node.js / Go / Python / Rust / Java / .NET)
- **원인 추적** — `package-lock.json`의 역방향 그래프로 **최상단 직접 의존성까지 재귀 추적**,
  npm registry에서 **수정 포함 최소 버전 / latest** 계산
- **원버튼 패치** — npm은 `package.json`을 수정(직접→버전업, 전이→`overrides` 고정) 후
  `npm install` → 재설치해도 유지. Go/Python/Rust는 공식 커맨드(`go get -u`, `pip-audit --fix`,
  `cargo update`) + "무엇이 바뀌었는지" 리포트

### 🛠 개발 정리
- **언어 캐시** — npm/yarn/pnpm/pip/go/Cargo/Gradle/NuGet/Maven 크기 산출 + 공식 명령으로 정리.
  정리 전 **대상 미리보기(명령·용량)** + **민감경고**(재다운로드 필요 캐시)
- **Docker** — 미설치→건너뜀 / 꺼짐→"Docker 시작" / 실행중→`system df` + 미사용 이미지·정지
  컨테이너·빌드 캐시 정리 + **Docker Scout 취약점 검사**
- **WSL** 배포판 상태, 설치된 개발 도구 감지 (언어 아이콘)

### 📊 대시보드
- 실시간 **CPU / GPU / RAM / VRAM** (nvidia-smi), 디스크별 잔여량
- **정리 가능 용량**(개발 캐시 + Docker) 합산
- **정리 이력** (SQLite) — 고스트 퇴치·캐시 정리·취약점 패치·Docker 정리 자동 기록

### 🤖 AI 해설 · 🌐 한/영
- 각 고스트가 무엇/왜 남았는지/지워도 되는지 자연어 설명
- **설정 → AI(LLM)에서 Base URL·API Key·모델을 직접 입력** (OpenAI 호환 엔드포인트면 무엇이든 — NVIDIA/OpenAI/로컬 등)
- NVIDIA 키 발급 가이드 내장 (`build.nvidia.com`)
- 전체 UI 한국어/영어 전환

## 기술 스택

- **프론트엔드**: React 19 · TypeScript · Vite · Tailwind CSS v4 · Framer Motion · lucide-react
- **백엔드 (Rust / Tauri 2)**: `sysinfo`(CPU/RAM/디스크) · `nvidia-smi`(GPU/VRAM) ·
  `walkdir`+`rayon` · `winreg` · `lnk` · `reqwest`(NVIDIA/OSV/npm registry) · `rusqlite`(이력)

## 설치

**[Releases](../../releases)** 에서 MSI를 받아 설치:

```
GhostBuster_0.1.2_x64_ko-KR.msi
```

## 빌드

```powershell
# 요구사항: Node 22+, Rust(stable-msvc), MSVC 빌드툴, WebView2
npm install
npm run tauri dev      # 개발 실행
npm run tauri build    # MSI 패키징 (target/release/bundle/msi)
```

### AI 해설 (선택) — `.env`

```ini
NVIDIA_API_KEY=nvapi-...
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
NVIDIA_MODEL=z-ai/glm-5.3-flash
NVIDIA_TIMEOUT=120
NVIDIA_TEMPERATURE=0.3
NVIDIA_MAXTOKEN=2560
```

## 구조

```
src/                      # React UI
  components/             # DashboardPanel, ScanStage, GhostCard, CvePanel, DevPanel,
                          # SettingsPanel, QuarantinePanel, ConfirmDialog, ResultStage,
                          # ThreatsDialog, LangIcon, GhostMark
  lib/api.ts  lib/search.ts
  i18n.tsx                # 한/영
src-tauri/src/
  scanner/                # inventory, large_files, orphans
  deps.rs osv.rs origin.rs autofix.rs   # 의존성 스캔 → 취약점 → 부모 추적 → 패치
  dev_env.rs docker.rs metrics.rs history.rs
  safety.rs settings.rs system.rs defender.rs ai.rs commands.rs
docs/screenshots/         # README 스크린샷
```

## 로드맵
- AI 해설 일괄 요약 · 예약 스캔 · 실배포용 코드서명(OV/EV)

<p align="center"><sub>Kiro Hackathon · 👻 GhostBuster</sub></p>
