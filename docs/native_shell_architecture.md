# KarlLang Native Shell Architecture

Last updated: 2026-12-13

## 1. Current Decision

KarlLang remains a local-first HTML/CSS/JavaScript application hosted by Capacitor. Native iOS and Android code owns the system-facing shell and selected high-level screens, while the existing WebView continues to own learning interactions that are already mature or sensitive to keyboard behavior.

This is a hybrid native shell, not a full Swift/Kotlin rewrite.

The architecture has two goals:

- give the app platform-native navigation, safe-area handling, controls, motion, and touch feedback;
- retain one tested JavaScript learning engine instead of duplicating product behavior per platform.

## 2. Core Invariant: JavaScript Is Authoritative

JavaScript remains the single source of truth for:

- current route and study phase;
- word selection, SRS, scoring, and session state;
- localStorage and Supabase synchronization;
- authentication state;
- translations and display text;
- settings, statistics, bookmarks, and mistakes;
- all product actions and validation rules.

Native views receive a semantic snapshot of that state and render it. A native control sends an action back to the existing JavaScript/DOM path. Native views must not independently mutate learning data, storage, authentication, or routing state.

`showView()` and the existing study/training functions remain authoritative. Native code is a presentation and input layer around them.

## 3. Current Screen Ownership

| Area | iOS | Android |
| --- | --- | --- |
| Status bar, safe area, header, bottom tabs | Native | Native |
| Home content | Native | Native |
| Settings content | Native | Native |
| Words hub | Native | Native |
| Difficult words, bookmarks, search result cards | WebView | WebView |
| Training setup | Native | Native |
| Study READY screen | Native | Native |
| Study question, answer, Copy, and Typing | WebView | WebView |
| Study FINISHED screen | Native | Native |
| Cram and post-session review | WebView | WebView |
| Word Drop | WebView | WebView |
| Share image and word-detail overlays | WebView | WebView |

The existing word-card subpages intentionally remain in the WebView. Native list/search code must not replace them without a separately approved redesign and parity review.

Android training setup and the Study READY/FINISHED screens now use the same payload and action contract as iOS. Interactive study questions, Cram, review, and Word Drop remain WebView-owned on both platforms.

For the Korean interface with German study, `home.course` and `study.course` carry optional cards from `www/js/course/panels.js`. The home view prepends these cards to attendance and CEFR progress. Study renders the course selector and uses its existing free study controls when the course card list is empty. Both screens send `course_guided`, `course_free`, `course_start` and `course_growth` through the study action bridge. Native code never calculates progress or writes the learning history.

## 4. Presentation Contract

The web layer reports one presentation state with every native update:

| State | Meaning |
| --- | --- |
| `hidden` | Intro, onboarding, or a state where app chrome must not appear |
| `standard` | Regular tab screen; eligible native content may be shown |
| `focused` | Keyboard-focused learning state |
| `session` | Active study session with reduced chrome |
| `immersive` | Active Word Drop state |
| `overlay` | Web share/detail overlay is active; native content must yield |

The WebView determines this state from the current route, session classes, keyboard visibility, Word Drop state, and active overlays. Native code must not infer a competing presentation state.

## 5. Web-to-Native Payload

`www/js/app/native-chrome.js` builds the canonical payload:

```js
NativeChrome.update({
  view,
  title,
  activeTab,
  presentation,
  tabLabels,
  settings,
  home,
  words,
  training,
  study
});
```

Payload rules:

1. Text is already translated by JavaScript.
2. Semantic state accompanies text where behavior or color depends on it.
3. Examples include `disabled`, `loading`, `selected`, `bookmarked`, `hard`, `normal`, `easy`, and validation/status state.
4. Native views must not recreate business rules from display text.
5. A payload addition must remain backward-compatible while one platform does not consume it.

iOS and Android consume all listed screen payloads. Platform views may render them differently, but their semantic fields and JavaScript behavior are shared.

## 6. Native-to-Web Actions

Native navigation is sent to the web app through `karllang:nativeNavigate` and routed through the existing navigation functions.

Screen controls also delegate to existing web actions:

- settings actions invoke the established settings/auth/sync paths;
- word actions invoke the established word hub and search paths;
- training controls update the existing inputs and dispatch their normal events;
- study controls invoke the existing start, new-set, restart, review, and share actions.

An action may temporarily show native loading or disabled presentation, but completion and resulting state must come back from JavaScript in the next payload.

## 7. iOS Implementation

Key ownership:

- `MainViewController.swift`: WebView host, native header/tab shell, presentation switching, and native content coordination.
- `NativeChromePlugin.swift`: receives payload updates and emits bridge actions.
- `NativeHomeViewController.swift`: Home.
- `NativeSettingsViewController.swift`: Settings, account, and sync.
- `NativeWordsViewController.swift`: Words hub only in the approved route.
- `NativeTrainingViewController.swift`: Training setup.
- `NativeStudyViewController.swift`: Study READY and FINISHED states.
- `KarlNativeDesign.swift`: shared iOS colors, radii, spacing, insets, and action-button configurations.

UIKit and SF Symbols provide the platform texture. KarlLang's green/blue hierarchy, action order, state colors, and approved card structure remain product-owned design decisions.

When a WebView-owned study state or overlay is active, the native content controller yields so duplicate content cannot appear.

## 8. Android Implementation

Key ownership:

- `MainActivity`: WebView host, native header/bottom navigation, presentation switching, and native content coordination.
- `NativeChromePlugin.kt`: receives current supported payloads and sends native navigation/actions.
- `NativeHomeView.java`: Home.
- `NativeSettingsView.java`: Settings, account, and sync.
- `NativeWordsView.java`: Words hub for the current standard `words` route.
- `NativeTrainingView.java`: Training setup.
- `NativeStudyView.java`: Study READY and FINISHED states.
- `KarlNativeDesign.java`: shared Android colors, radii, spacing, insets, and action-button values.

Interactive study questions, Copy, Typing, Cram, review, and Word Drop remain WebView-owned. Android native screens use `KarlNativeDesign.java`; iOS constants are not copied ad hoc into individual Android views.

## 9. Design and Parity Rules

1. Native conversion must preserve every existing label, warning, action, display condition, and semantic color unless a separate redesign is approved.
2. Native texture does not authorize changing information hierarchy or button order.
3. Shared platform values belong in the platform design-token layer; screen-specific semantic values may remain explicit.
4. Payloads carry meaning, not only rendered strings.
5. WebView learning controls must not receive broad shell typography or geometry overrides.
6. Copy input and ghost text are protected. Shell styling may not alter their font metrics, line height, padding, height, or alignment.
7. Native screens must support long translations without clipping or unintended card resizing.
8. Overlay precedence is WebView first: native content hides or yields while share/detail overlays are active.

## 10. Browser and PWA Behavior

The web app adds `native-shell-enabled` only after a native bridge reports readiness. Until then, and in browser/PWA builds:

- the existing HTML header and bottom navigation remain visible;
- WebView/native-only content suppression is not applied;
- all routes and learning features continue to work without `NativeChrome`.

Native payload generation must therefore be additive and must not become a browser runtime dependency.

## 11. Safe Workflow for Converting a Screen

1. Audit the existing WebView screen: text, conditions, colors, actions, loading, disabled states, and multilingual layout.
2. Add a semantic payload generated from existing JavaScript state.
3. Add native rendering without changing the source behavior.
4. Route every native interaction back to the existing web action.
5. Make native content visible only for the exact approved route and presentation state.
6. Verify overlays, keyboard transitions, navigation escape paths, and return state.
7. Compare against the parity audit before moving to another screen.
8. Test on real iOS and Android devices before release.

## 12. Non-Goals and Release Gates

Non-goals:

- rewriting the learning engine in Swift or Kotlin;
- maintaining independent native route or learning state;
- changing server, schema, auth, or sync behavior during visual conversion;
- enabling unused native screen code without parity review;
- making PWA depend on native plugins.

Release gates:

- no missing existing action or conditional state;
- no regression in Copy/Typing input alignment;
- correct keyboard and native-tab behavior;
- correct overlay precedence;
- multilingual text fit;
- real-device verification on both platforms.

---

# KarlLang 네이티브 셸 아키텍처

최종 수정일: 2026년 8월 4일

## 1. 현재 결정

KarlLang은 Capacitor 안에서 기존 HTML/CSS/JavaScript 앱을 계속 사용한다. iOS와 Android 네이티브 코드는 OS와 맞닿는 셸 및 일부 상위 화면을 담당하고, 이미 완성도가 높거나 키보드 동작에 민감한 학습 화면은 WebView가 담당한다.

이는 Swift/Kotlin 전체 재작성 방식이 아닌 하이브리드 네이티브 셸 구조다.

목표는 두 가지다.

- 내비게이션, safe area, 컨트롤, 움직임, 터치 피드백에 각 OS의 질감을 적용한다.
- 검증된 JavaScript 학습 엔진을 플랫폼별로 중복 구현하지 않는다.

## 2. 핵심 원칙: JavaScript가 기준 상태다

다음 항목의 유일한 기준은 JavaScript다.

- 현재 화면과 학습 단계
- 단어 선택, SRS, 점수, 세션 상태
- localStorage와 Supabase 동기화
- 로그인 상태
- 번역 및 화면 문구
- 설정, 통계, 북마크, 오답
- 모든 제품 동작과 검증 규칙

네이티브 화면은 이 상태의 의미 있는 snapshot을 받아 그린다. 네이티브 컨트롤을 누르면 기존 JavaScript/DOM 동작으로 다시 전달한다. 네이티브 화면이 학습 데이터, 저장소, 인증, 화면 이동 상태를 독자적으로 변경하면 안 된다.

`showView()`와 기존 학습·훈련 함수가 계속 기준이다. 네이티브 코드는 그 위에 놓인 표현 및 입력 계층이다.

## 3. 현재 화면 소유 구조

| 영역 | iOS | Android |
| --- | --- | --- |
| 상태바, safe area, 상단 제목, 하단 탭 | 네이티브 | 네이티브 |
| 홈 콘텐츠 | 네이티브 | 네이티브 |
| 설정 콘텐츠 | 네이티브 | 네이티브 |
| 단어 메인 | 네이티브 | 네이티브 |
| 어려운 단어·북마크·검색 결과 카드 | WebView | WebView |
| 훈련소 설정 | 네이티브 | 네이티브 |
| 학습 READY 화면 | 네이티브 | 네이티브 |
| 학습 질문·정답·따라쓰기·타이핑 | WebView | WebView |
| 학습 FINISHED 화면 | 네이티브 | 네이티브 |
| 크램·세션 후 복습 | WebView | WebView |
| Word Drop | WebView | WebView |
| 공유 이미지·단어 상세 오버레이 | WebView | WebView |

기존 단어 카드 하위 화면은 의도적으로 WebView에 유지한다. 별도의 디자인 승인과 대조 검수 없이 남아 있는 네이티브 목록·검색 코드를 활성화하면 안 된다.

한국어 UI와 독일어 학습 조합에서 홈과 학습은 각각 `home.course`, `study.course`로 선택 탭과 카드 목록을 받는다. 홈은 출석과 CEFR 앞에 과정 카드를 추가한다. 학습 준비 화면은 과정 카드가 비어 있을 때 기존 자유 학습 설정을 표시한다. 두 화면은 기존 학습 브리지로 `course_guided`, `course_free`, `course_start`, `course_growth` 동작을 전달한다. 과정 편성, 채점, 저장은 JavaScript에서 처리한다.

Android 훈련소 설정과 학습 READY/FINISHED 화면도 iOS와 같은 payload 및 action 계약을 사용한다. 학습 문제, 크램, 복습, Word Drop은 두 플랫폼 모두 계속 WebView가 담당한다.

## 4. 화면 표시 상태 계약

웹은 네이티브 업데이트마다 하나의 `presentation` 상태를 전달한다.

| 상태 | 의미 |
| --- | --- |
| `hidden` | 인트로·온보딩처럼 앱 셸이 나오면 안 되는 상태 |
| `standard` | 일반 탭 화면, 조건이 맞으면 네이티브 본문 표시 |
| `focused` | 키보드 중심 학습 상태 |
| `session` | 셸을 줄여야 하는 진행 중 학습 세션 |
| `immersive` | 진행 중인 Word Drop |
| `overlay` | 웹 공유·상세 모달 활성, 네이티브 본문이 비켜야 하는 상태 |

WebView가 현재 route, 세션 class, 키보드 표시 여부, Word Drop 상태, 오버레이 활성 여부를 이용해 이 값을 정한다. 네이티브 코드가 별도의 표시 상태를 추론하면 안 된다.

## 5. 웹에서 네이티브로 전달하는 payload

`www/js/app/native-chrome.js`가 다음 기준 payload를 만든다.

```js
NativeChrome.update({
  view,
  title,
  activeTab,
  presentation,
  tabLabels,
  settings,
  home,
  words,
  training,
  study
});
```

규칙:

1. 문구는 JavaScript에서 이미 번역된 상태로 전달한다.
2. 동작이나 색상이 상태에 따라 달라지면 문구와 함께 의미 상태를 전달한다.
3. 예: `disabled`, `loading`, `selected`, `bookmarked`, `hard`, `normal`, `easy`, 검증 및 상태 정보.
4. 네이티브 화면이 표시 문구를 보고 제품 규칙을 역추론하면 안 된다.
5. 한 플랫폼이 아직 사용하지 않는 payload를 추가할 때도 이전 동작을 깨면 안 된다.

iOS와 Android 모두 위 화면 payload를 사용한다. 플랫폼별 화면 표현은 달라도 의미 필드와 JavaScript 동작은 공유한다.

## 6. 네이티브에서 웹으로 전달하는 동작

네이티브 탭 이동은 `karllang:nativeNavigate`로 웹에 전달하고 기존 화면 이동 함수를 거친다.

화면 내부 컨트롤도 기존 웹 동작으로 위임한다.

- 설정 동작은 기존 설정·인증·동기화 경로를 호출한다.
- 단어 동작은 기존 단어 메인 및 검색 경로를 호출한다.
- 훈련 컨트롤은 기존 input 값을 갱신하고 원래 이벤트를 발생시킨다.
- 학습 컨트롤은 기존 시작, 새 단어 세트, 다시 시작, 복습, 공유 동작을 호출한다.

동작을 시작한 동안 네이티브에서 로딩이나 비활성 표시를 잠시 할 수는 있지만, 완료 여부와 다음 상태는 JavaScript가 보낸 다음 payload로 확정해야 한다.

## 7. iOS 구현

주요 파일과 역할:

- `MainViewController.swift`: WebView 호스트, 네이티브 상단/하단 셸, 표시 상태 및 네이티브 본문 조정.
- `NativeChromePlugin.swift`: payload 수신 및 브리지 동작 전달.
- `NativeHomeViewController.swift`: 홈.
- `NativeSettingsViewController.swift`: 설정, 계정, 동기화.
- `NativeWordsViewController.swift`: 승인된 단어 메인 route.
- `NativeTrainingViewController.swift`: 훈련소 설정.
- `NativeStudyViewController.swift`: 학습 READY 및 FINISHED 상태.
- `KarlNativeDesign.swift`: 공통 iOS 색상, 모서리, 간격, inset, 액션 버튼 configuration.

UIKit과 SF Symbols로 OS 질감을 만들되 KarlLang의 녹색·파란색 위계, 버튼 순서, 상태 색상, 승인된 카드 구조는 유지한다.

WebView가 담당하는 학습 상태나 오버레이가 활성화되면 네이티브 본문은 숨거나 비켜서 중복 콘텐츠가 나오지 않게 한다.

## 8. Android 구현

주요 파일과 역할:

- `MainActivity`: WebView 호스트, 네이티브 상단/하단 내비게이션, 표시 상태 및 네이티브 본문 조정.
- `NativeChromePlugin.kt`: 현재 지원 payload 수신 및 네이티브 이동·동작 전달.
- `NativeHomeView.java`: 홈.
- `NativeSettingsView.java`: 설정, 계정, 동기화.
- `NativeWordsView.java`: 현재 `words` 표준 route의 단어 메인.
- `NativeTrainingView.java`: 훈련소 설정.
- `NativeStudyView.java`: 학습 READY 및 FINISHED 상태.
- `KarlNativeDesign.java`: Android 공통 색상, 모서리, 간격, inset, 액션 버튼 값.

학습 문제, 따라쓰기, 타이핑, 크램, 복습, Word Drop은 계속 WebView가 담당한다. Android 네이티브 화면은 `KarlNativeDesign.java`를 사용하며 iOS 값을 각 화면에 임의로 복사하지 않는다.

## 9. 디자인 및 대조 규칙

1. 별도 개편 승인이 없으면 기존 라벨, 경고, 동작, 표시 조건, 의미 색상을 모두 유지한다.
2. 네이티브 질감 적용은 정보 위계나 버튼 순서를 바꿀 권한이 아니다.
3. 플랫폼 공통값은 플랫폼 디자인 토큰 파일에 두고, 화면 의미가 다른 값은 명확한 별도 값으로 유지한다.
4. payload는 글자뿐 아니라 의미 상태를 전달한다.
5. WebView 학습 컨트롤에 광범위한 셸 글꼴·크기 덮어쓰기를 적용하지 않는다.
6. 따라쓰기 입력창과 고스트는 보호 컴포넌트다. 셸 스타일이 폰트 메트릭, 줄 높이, 패딩, 높이, 위치를 바꾸면 안 된다.
7. 긴 다국어 문구가 잘리거나 카드 크기를 의도치 않게 바꾸면 안 된다.
8. 오버레이 우선순위는 WebView가 먼저다. 공유·상세 모달 활성 중에는 네이티브 본문이 숨거나 비켜야 한다.

## 10. 브라우저 및 PWA 동작

네이티브 브리지가 준비됐다고 응답한 뒤에만 웹 앱이 `native-shell-enabled`를 추가한다. 그 전과 브라우저/PWA에서는 다음을 유지한다.

- 기존 HTML 상단 제목과 하단 내비게이션 표시
- 네이티브 전용 본문 숨김 규칙 미적용
- `NativeChrome` 없이도 모든 화면과 학습 기능 정상 동작

따라서 네이티브 payload 생성은 기존 웹 동작에 추가되는 기능이어야 하며 브라우저 실행의 필수 조건이 되면 안 된다.

## 11. 화면을 안전하게 네이티브로 전환하는 순서

1. 기존 WebView 화면의 문구, 표시 조건, 색상, 동작, 로딩, 비활성 상태, 다국어 배치를 먼저 기록한다.
2. 기존 JavaScript 상태로 의미 있는 payload를 만든다.
3. 원본 동작을 바꾸지 않고 네이티브 화면을 그린다.
4. 모든 네이티브 입력을 기존 웹 동작으로 되돌려 보낸다.
5. 승인된 정확한 route 및 presentation에서만 네이티브 본문을 표시한다.
6. 오버레이, 키보드 전환, 다른 탭으로 나가는 경로, 화면 복귀 상태를 확인한다.
7. 다음 화면으로 가기 전에 대조 감사 문서와 비교한다.
8. 출시 전 iOS와 Android 실기기에서 검수한다.

## 12. 비목표 및 출시 조건

비목표:

- 학습 엔진을 Swift/Kotlin으로 재작성
- 플랫폼별로 별도 route 또는 학습 상태 유지
- 시각 전환 중 서버, 스키마, 인증, 동기화 동작 변경
- 대조 검수 없이 남아 있는 네이티브 화면 코드 활성화
- PWA가 네이티브 플러그인에 의존하는 구조

출시 조건:

- 기존 동작 및 조건부 상태 누락 없음
- 따라쓰기·타이핑 입력 정렬 회귀 없음
- 키보드와 네이티브 하단 탭 전환 정상
- 오버레이 우선순위 정상
- 다국어 문구가 모든 컨테이너 안에 표시됨
- 두 플랫폼 실기기 검수 완료
