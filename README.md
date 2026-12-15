# pinglee

리그 오브 레전드용 Windows 오버레이와 전적 창입니다. 게임 안에서는 적 소환사 주문·궁극기 쿨타임을, 게임 밖에서는 내 전적과 같은 게임 플레이어 정보를 보여 줍니다.

## 기능

**게임 오버레이**
- 적 챔피언의 D/F 소환사 주문과 궁극기 남은 시간을 미니맵 옆에 표시합니다.
- 채팅의 사용 알림(`챔피언 님이 점멸 사용` 등)을 Windows 내장 OCR로 읽어 타이머를 자동으로 시작합니다. 한국어·간체·번체를 지원합니다.
- 아이콘을 직접 눌러 시작할 수도 있습니다. Shift+클릭은 초기화, 초상화 클릭은 우주적 통찰력 켜기/끄기입니다.
- 아이템·룬(우주적 통찰력)·레벨에 따른 쿨타임 감소를 계산합니다.
- 아군 궁극기 쿨타임 표시, 증강 정보 등 추가 오버레이가 있습니다.
- 녹화·방송 프로그램에서 오버레이를 숨길 수 있습니다(설정에서 켜기/끄기).
- 게임 안에서 연필 버튼으로 위치와 크기를 바꿀 수 있습니다.

**전적 창**
- 진행 중인 게임: 양 팀 플레이어의 랭크, 최근 전적, 라인을 카드로 보여 줍니다.
- 전적: 내 프로필, 개인/자유 랭크, LP 기록 그래프, 날짜별 경기 카드, 챔피언 풀.
- 한국어·영어·중국어, 다크·라이트 테마, 트레이 메뉴(다시 시작, 업데이트 확인, 종료).

기능 위치와 동작 범위는 [데스크톱 문서](desktop/README.md)에 자세히 있습니다.

## 개인 정보와 통신

- 게임 정보는 PC 안의 Riot 로컬 API(`127.0.0.1:2999`, 롤 클라이언트 LCU)에서 읽습니다.
- 바깥 연결: 전적·랭크(Riot·Tencent 서버), 증강 통계(OP.GG), 로그인(Discord), 설정 동기화, 업데이트 확인(GitHub). DeepLoL 연동은 기본으로 꺼져 있습니다.
- 화면 캡처와 채팅 내용은 저장하거나 보내지 않습니다.

## 설치

[Releases](https://github.com/pingulee/pingulee-overlay/releases)에서 설치 파일(`pinglee-setup-*.exe`)을 받아 실행합니다. 채팅 자동 인식을 쓰려면 처음 한 번 `distribution/unified/Install_OCR.cmd`로 Windows OCR 언어를 설치하세요.

## 개발과 빌드 (Windows, Node.js)

```powershell
cd desktop
npm install
npm run dev
npm run typecheck
npm test
npm run dist
```

설치 파일은 `desktop/dist/`에 생깁니다.

## 폴더 구성

| 위치 | 내용 |
| --- | --- |
| `desktop/` | 앱 본체(Electron, Vue, TypeScript)와 시험 |
| `desktop/native/` | 화면 읽기·글자 인식용 네이티브 애드온 |
| `server/settings-api/` | 설정 동기화 서버 |
| `distribution/unified/` | Windows OCR 언어 설치 |
| `tools/` | 게임 데이터 포트(2999) 문제 해결 |
| `third_party/` | 가져온 코드의 라이선스 |

## 출처

- 챔피언·아이템·스펠 아이콘과 데이터: Riot Games Data Dragon. pinglee는 Riot Games가 보증하거나 후원하지 않습니다.
- 일부 아이콘: [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons)(MIT), [League Akari](https://github.com/Hanxven/LeagueAkari)(라이선스는 `third_party/`).
