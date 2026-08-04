# Native Shell Parity Audit

Date: 2026-08-04

## 1. Purpose

This audit compares the native-shell presentation with the existing WebView UI, which remains the behavioral and visual reference for KarlLang.

The goal is not pixel-identical platform rendering. The goal is:

- preserve KarlLang's information hierarchy, colors, action order, and conditional states;
- replace browser-like controls with platform-native controls where intended;
- prevent native reconstruction from silently dropping existing UI meaning;
- keep JavaScript as the single source of truth for learning, storage, auth, and sync.

## 2. Non-Negotiable Parity Rules

1. Native conversion must not remove an existing label, status, warning, action, color meaning, or display condition.
2. Layout changes require explicit approval. Native texture alone is not approval to reorder actions.
3. Existing WebView learning components must not receive typography or geometry overrides unless that component is the explicit target.
4. Copy mode input and ghost text are a protected component. Native-shell CSS may change border color, background, and shadow only.
5. Native payloads must carry semantic state, not text alone. Examples: disabled, loading, warning, hard, normal, easy, bookmarked.
6. PWA behavior and appearance remain unchanged.

## 3. Current Ownership

| Area | Current implementation | Audit state |
| --- | --- | --- |
| Header and bottom tabs | Native iOS and Android | Implemented |
| Home content | Native iOS and Android | Implemented; accepted scale changes |
| Settings content | Native iOS and Android | Auth action state restored on iOS; broader parity review pending |
| Words hub | Native iOS and Android | Implemented |
| Difficult words, bookmarks, search results | WebView on iOS current route | Preserves existing word cards |
| Training setup | Native iOS and Android | Shared payload/actions implemented; visual verification pending |
| Study ready screen | Native iOS and Android | Button state/loading implemented; visual verification pending |
| Study question and answer | WebView with native-shell styling | Implemented; protected regression area |
| Study completion | Native iOS and Android | Parity structure implemented; visual verification pending |
| Cram, post-session review | WebView | Behavior retained; visual/runtime check pending |
| Word Drop | WebView with native-shell styling | First pass complete |
| Share and word detail overlays | WebView overlays | Native content must yield while active |
| Training and study native content on Android | Implemented for setup, READY, and FINISHED | Device visual/runtime verification pending |

## 4. Screen Audit

### Global Shell

Preserved:

- translated title and tab labels;
- intro/start screens without app chrome;
- route changes remain delegated to `showView()`;
- session and keyboard presentation states.

Risks:

- each payload update rebuilds full native content, which can reset scroll position;
- screen ownership can drift again if a native route is enabled without updating the architecture matrix and this audit.

Restored architecture guard:

- shared native colors, radii, screen spacing, insets, and action-button configurations now live in `KarlNativeDesign.swift`;
- screen-specific semantic values remain separate tokens when their existing appearance differs.

### Home

Preserved:

- attendance title, seven days, today state, and attendance state;
- CEFR levels, counts, percentages, and green progress.

Approved differences:

- larger native typography and controls;
- native card radius and row separators.

No blocking omission found.

### Settings

Preserved:

- UI/study language selection;
- guest and signed-in account states;
- Apple, Google, and sign-out actions;
- sync visibility, status, upload, and download actions;
- sound, haptics, reminder, reminder time, and feedback.

Restored on iOS:

- Apple/Google/sign-out disabled states are carried to native buttons;
- the native action that initiated authentication or sign-out shows a native activity indicator while the existing web action is pending.

Still at risk:

- sync state is carried, but its native row structure must continue matching the approved account/sync card layout.

### Words

Preserved:

- difficult words, bookmarks, and search hub actions;
- existing WebView word-card design on subpages.

Risks:

- `NativeWordsViewController` contains native list/search rendering that is not currently shown by the route condition;
- if enabled later, it changes the approved word-card structure and uses hardcoded English `Cancel`;
- bookmark/speaker color semantics would need explicit payload values before enabling it.

Decision: keep subpage word cards in WebView until a separate approved redesign.

### Training Setup

Preserved:

- three source switches;
- mode and word-count selection;
- start action.

Restored:

- training mode description (`trainingModeHint`);
- validation/status message (`trainingSummary`);
- start-button enabled/disabled state.

Implementation note: the native payload now carries the existing WebView text and semantic state. The incorrect `startTrainingBtn` DOM reference was also corrected to `trainingStartBtn`, and Word Drop explicitly restores the enabled state.

### Study Ready

Preserved:

- prompt and start action;
- mode, goal, category, CEFR, and new-word-set action.

Restored:

- start-button enabled and explicit loading state are included in the payload;
- changes to the source button state trigger a native payload refresh.

Still to verify:

- native rows should not silently truncate long translated values.

### Study Question and Answer

Preserved:

- question, meaning, reading/romanization, progress, level badge;
- typing hint, confirm/answer flow, rating actions;
- information, bookmark, and speech actions;
- correct/wrong card feedback.

Protected component:

- Copy input/ghost alignment originally worked with content-based input height and a centered ghost overlay.
- The native-shell 52px mirrored-box override broke the metrics and has been removed.
- Future native-shell changes must not override its font size, line height, padding, height, or ghost position.

### Study Completion

Restored:

- subtle blue summary border;
- subtle red difficult-word border;
- hard/normal/easy value colors;
- full-width restart action;
- half-width difficult-word practice and share actions below it.

Restored:

- difficult words preserve the original bullet-list presentation, including the subdued overflow row;
- both half-width actions use one stable height with two-line wrapping and bounded font scaling for long translations.

Still to verify:

- restart, practice, share modal open/close, and return state.

### Word Drop, Review, and Overlays

Preserved:

- Word Drop loop and responsive keyboard arena;
- post-session review behavior;
- share-card generation and word-detail logic.

Still to verify:

- native header/tab visibility during keyboard transitions;
- navigation escape path when the keyboard is dismissed;
- native content hides while share/detail overlays are active and returns afterward.

## 5. Priority Before More Conversion

1. Verify the restored training mode hint, validation/status text, and button disabled state on device.
2. Verify auth and study-start disabled/loading state on device.
3. Verify study-completion list markers, multilingual button fit, and action return state on device.
4. Keep new native screens on `KarlNativeDesign.swift` and verify the token-only refactor visually.
5. Keep `native_shell_architecture.md` current whenever screen ownership or the bridge contract changes.
6. Verify Android training setup and Study READY/FINISHED against the same parity checklist on device.

---

# 네이티브 셸 기존 화면 대조 감사

작성일: 2026-08-04

## 1. 목적

기존 WebView UI를 KarlLang의 동작 및 디자인 기준본으로 삼아 네이티브 셸 화면과 대조한다.

목표는 플랫폼 간 픽셀 복제가 아니다.

- KarlLang의 정보 위계, 색상 의미, 버튼 순서, 조건부 상태를 유지한다.
- 의도한 영역만 브라우저형 컨트롤에서 OS 네이티브 컨트롤로 바꾼다.
- 네이티브로 다시 그리는 과정에서 기존 UI 의미가 빠지는 일을 방지한다.
- 학습, 저장, 인증, 동기화의 기준 상태는 JavaScript 한 곳에 유지한다.

## 2. 반드시 지킬 대조 원칙

1. 기존 라벨, 상태, 경고, 동작, 의미 색상, 표시 조건을 임의로 제거하지 않는다.
2. 버튼 순서나 배치 변경은 별도 승인을 받는다. 네이티브 질감 적용은 재배치 승인이 아니다.
3. 기존 WebView 학습 컴포넌트는 명시적인 작업 대상이 아닌 한 글꼴과 구조를 덮어쓰지 않는다.
4. 따라쓰기 입력창과 고스트는 보호 컴포넌트로 지정한다. 셸 CSS는 테두리 색, 배경, 그림자만 변경할 수 있다.
5. 네이티브 payload는 글자만 전달하지 않고 상태 의미도 전달한다. 예: 비활성, 로딩, 경고, 어려움, 보통, 쉬움, 북마크.
6. PWA의 동작과 디자인은 그대로 유지한다.

## 3. 현재 화면 소유 구조

| 영역 | 현재 구현 | 상태 |
| --- | --- | --- |
| 상단 제목과 하단 탭 | iOS/Android 네이티브 | 구현 완료 |
| 홈 콘텐츠 | iOS/Android 네이티브 | 구현 완료, 커진 크기 승인됨 |
| 설정 콘텐츠 | iOS/Android 네이티브 | iOS 인증 동작 상태 복원, 전체 대조 필요 |
| 단어 메인 | iOS/Android 네이티브 | 구현 완료 |
| 어려운 단어·북마크·검색 결과 | 현재 iOS 경로에서는 WebView | 기존 단어 카드 유지 |
| 훈련소 설정 | iOS/Android 네이티브 | 공통 payload/action 구현, 화면 검수 필요 |
| 학습 시작 | iOS/Android 네이티브 | 버튼 상태 및 로딩 구현, 화면 검수 필요 |
| 학습 질문·정답 | 네이티브 셸 CSS가 적용된 WebView | 구현 완료, 회귀 보호 필요 |
| 학습 완료 | iOS/Android 네이티브 | 대조 구조 구현, 화면 검수 필요 |
| 크램·세션 후 복습 | WebView | 동작 유지, 화면 검수 필요 |
| Word Drop | 네이티브 셸 CSS가 적용된 WebView | 1차 완료 |
| 공유·단어 상세 모달 | WebView 오버레이 | 표시 중 네이티브 콘텐츠가 비켜야 함 |
| Android 훈련·학습 네이티브 콘텐츠 | 설정·READY·FINISHED 구현 | 실기기 화면 및 동작 검수 필요 |

## 4. 화면별 대조 결과

### 공통 셸

유지된 항목:

- 번역된 상단 제목과 하단 탭 이름
- 인트로와 최초 시작 화면에서 셸 숨김
- 기존 `showView()`를 통한 화면 이동
- 학습 및 키보드 상태별 셸 표시 전환

위험 요소:

- payload 갱신 때 화면 전체를 다시 만들어 스크롤 위치가 초기화될 수 있다.
- 아키텍처 표와 이 감사 문서를 갱신하지 않고 네이티브 route를 활성화하면 화면 소유 구조가 다시 어긋날 수 있다.

복원된 구조 보호:

- 공통 네이티브 색상, 모서리, 화면 간격, 여백, 액션 버튼 configuration을 `KarlNativeDesign.swift`로 모았다.
- 기존 화면에서 의미상 다른 값은 별도 토큰으로 유지해 외형을 임의로 바꾸지 않는다.

### 홈

유지된 항목:

- 출석 제목, 7일, 오늘 상태, 출석 여부
- CEFR 레벨, 개수, 퍼센트, 녹색 진척도

승인된 변경:

- 더 큰 네이티브 글자와 컨트롤
- 네이티브 카드 모서리 및 행 구분선

현재 차단할 만한 누락은 없다.

### 설정

유지된 항목:

- UI 언어와 학습 언어
- 게스트 및 로그인 상태
- Apple, Google, 로그아웃
- 동기화 표시 조건, 상태, 업로드, 다운로드
- 사운드, 진동, 학습 알림, 알림 시간, 피드백

복원된 항목:

- Apple, Google, 로그아웃 버튼의 비활성 상태를 네이티브 버튼에 전달한다.
- 인증 또는 로그아웃을 시작한 버튼 하나에만 네이티브 진행 표시를 보여준다.

남은 위험:

- 동기화 상태는 전달되지만 사용자가 승인한 계정/동기화 카드 배치를 계속 유지해야 한다.

### 단어

유지된 항목:

- 어려운 단어, 북마크, 검색 진입
- 하위 화면의 기존 WebView 단어 카드

위험 요소:

- `NativeWordsViewController` 안에 현재 경로에서는 표시되지 않는 네이티브 목록·검색 코드가 남아 있다.
- 이를 활성화하면 승인된 단어 카드 구조가 바뀌고 `Cancel`도 영어로 고정되어 있다.
- 북마크와 발음 버튼의 색상 의미도 추가 전달이 필요하다.

결정: 단어 카드 별도 개편을 승인하기 전까지 하위 화면은 WebView로 유지한다.

### 훈련소 설정

유지된 항목:

- 훈련 대상 3개 토글
- 훈련 모드와 단어 수
- 훈련 시작

복원된 항목:

- 훈련 모드 설명 `trainingModeHint`
- 검증 및 상태 문구 `trainingSummary`
- 훈련 시작 버튼 비활성 상태

구현 메모: 기존 WebView 문구와 상태 의미를 네이티브 payload로 전달한다. 잘못 참조하던 `startTrainingBtn`도 실제 이름인 `trainingStartBtn`으로 바로잡았고, Word Drop 전환 시에는 시작 버튼을 명시적으로 다시 활성화한다.

### 학습 시작

유지된 항목:

- 시작 문구와 시작 버튼
- 모드, 목표, 카테고리, CEFR, 새 단어 세트

복원된 항목:

- 시작 버튼의 비활성 상태와 명시적인 로딩 상태를 payload에 포함한다.
- 원본 버튼 상태가 바뀌면 네이티브 payload도 다시 갱신한다.

추가 확인:

- 다국어에서 긴 선택값이 잘리지 않는지 확인해야 한다.

### 학습 질문과 정답

유지된 항목:

- 질문, 뜻, 읽기 및 로마니제이션, 진행도, 상태 배지
- 타이핑 힌트, 확인 및 정답 흐름, 난이도 선택
- 정보, 북마크, 발음 버튼
- 정답 및 오답 카드 피드백

보호 컴포넌트:

- 따라쓰기 입력창과 고스트는 원래 콘텐츠 높이 기반 입력창과 중앙 고스트 방식에서 정상 작동했다.
- 네이티브 셸의 52px 복제 박스가 정렬을 깨뜨렸고 현재 제거됐다.
- 이후 셸 작업에서는 폰트 크기, 줄 높이, 패딩, 높이, 고스트 위치를 덮어쓰지 않는다.

### 학습 완료

복원된 항목:

- 요약 카드의 옅은 파란색 테두리
- 어려운 단어 카드의 옅은 붉은색 테두리
- 어려움·보통·쉬움 값 색상
- 전체 너비 다시 시작 버튼
- 그 아래 반반 너비 어려운 단어 연습 및 공유 버튼

복원된 항목:

- 어려운 단어 목록의 기존 불릿과 흐린 추가 항목 표현
- 긴 번역을 위한 반반 버튼의 동일 높이, 최대 2줄, 제한된 글자 축소

추가 확인:

- 다시 시작, 복습, 공유 모달 열기·닫기 및 복귀 상태

### Word Drop·복습·오버레이

유지된 항목:

- Word Drop 게임 루프와 키보드 대응 아레나
- 세션 후 복습 동작
- 공유 이미지 생성과 단어 상세 로직

추가 확인:

- 키보드 전환 중 네이티브 제목 및 탭 표시
- 키보드를 내렸을 때 이동 가능한 탈출 경로
- 공유 및 상세 모달이 열릴 때 네이티브 콘텐츠가 숨고 닫은 뒤 복귀하는지 확인

## 5. 다음 화면 추가 전 우선순위

1. 복원한 훈련 모드 설명, 경고/상태 문구, 버튼 비활성 상태를 실기기에서 검수한다.
2. 인증 버튼과 학습 시작 버튼의 로딩/비활성 상태를 실기기에서 검수한다.
3. 완료 화면의 불릿, 다국어 버튼 표시, 버튼 실행 후 복귀 상태를 실기기에서 검수한다.
4. 이후 네이티브 화면도 `KarlNativeDesign.swift`를 사용하고 토큰 전환 후 외형을 검수한다.
5. 화면 소유권이나 브리지 계약이 바뀔 때마다 `native_shell_architecture.md`를 함께 갱신한다.
6. Android 훈련소 설정과 학습 READY/FINISHED를 같은 대조표로 실기기 검수한다.
