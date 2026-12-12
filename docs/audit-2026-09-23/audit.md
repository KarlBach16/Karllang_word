# KarlLang 전체 코드 감사 — 2026-09-23

## 결론

기능 확장보다 **동기화 데이터 보호 → 폴란드어 훈련 복구 → 입력·네이티브 상태 회귀 테스트**가 우선이다. 학습 엔진을 다시 만들 필요는 없다. 데이터 ID 보존, 기능별 파일 분리, JavaScript를 기준으로 하는 네이티브 셸 경계는 유지할 가치가 있다.

이번 감사는 HEAD `f2aa40a` 기준 저장소 전반 정적 검토와 실제 JS 함수를 사용한 격리 재현이다. 실제 서버의 데이터 손상이나 사용자 사고가 발생했다고 확인한 것은 아니다. 구현 수정·배포·실제 계정 로그인·서버 쓰기는 하지 않았다. 새로 만든 파일은 이 감사 폴더뿐이다.

## 작업일지로 복원한 흐름

- 4월 말: 하단 탭, 출석, 세션 완료 화면, Analytics 정리.
- 5월 초: Word Drop, 공유 카드, 알림, 업데이트 시 학습 기록 보존, 단어 데이터 62,330개 정합성 보강.
- 5월 중순: 단어 세트 유지 정책. 이후 6월 9일 목표 단어 수를 캐시 키에 추가했다. 현재 코드에서는 언어/CEFR/카테고리/목표 수 변경도 새 세트를 만들 수 있다.
- 6월 8~13일: Supabase, Apple/Google OAuth, 첫 동기화 선택, 자동 업로드, 네이티브 로그인 복귀. 작업일지에는 양 플랫폼 실기기 로그인·동기화 성공이 기록돼 있다.
- 7월 28일~8월 4일: 홈/설정/단어 허브/훈련 설정/학습 준비·완료 화면을 네이티브로 전환. 문제 풀이·Cram·복습·Word Drop은 WebView 유지.
- 8월 4일: 독일어 B2 명사 817개 대문자 수정. 마지막 작업일지에는 빌드 성공과 일부 실기기 검수 잔여가 기록돼 있다.

이전 성공 기록을 이번 감사의 실기기 검증으로 계산하지 않았다.

## 검사 범위와 결과

| 영역 | 확인한 범위 | 결과/제약 |
|---|---|---|
| 구조·제품 | README, devlog, PRD, 셸 아키텍처·패리티 문서 | PRD의 계정/서버 없음 설명이 현재 구현과 불일치 |
| 학습 | 큐·캐시·SRS·판정·힌트·복습·Cram·Word Drop | 폴란드어 필터와 Unicode 판정 문제 확인 |
| 저장·계정 | migration, 설정, auth, sync 전체 모듈, SQL/RLS | 덮어쓰기·계정 경계·백업 실패 보호가 최우선 |
| UI·네이티브 | JS payload/actions, iOS/Android 라우팅과 화면 구성 | READY 오류 전달 누락 등 확인; 시각 검증은 별도 필요 |
| 부가기능 | 출석·통계·공유·TTS·알림·플러그인 구현/설정 | 날짜 기준 불일치; 기기 권한/음성/키보드 미검증 |
| 데이터 | 13개 언어, 52개 파일, 62,330개 | 필수 ID/lemma/lang/CEFR, 10개 필수 meanings, 언어별 ID 중복 검사 오류 0 |
| 문법 | www 및 scripts의 JS 120개 | 모두 `node --check` 통과 |
| 독일어 | `npm run validate:data:de` | 통과 |
| iOS 메타데이터 | Info.plist, project.pbxproj | `plutil -lint` 통과; 빌드 성공을 의미하지 않음 |
| 네이티브 웹 복사본 | www와 iOS/Android public 바이트 비교 | .DS_Store 제외 차이 0 |
| 테스트 | `npm test` | placeholder라 exit 1; 제품 회귀 테스트 없음 |
| 격리 재현 | `node docs/audit-2026-09-23/reproduce.cjs` | 아래 핵심 문제 재현, 결과는 evidence.txt |

브라우저 도구에서 Chrome과 in-app browser 모두 사용 불가였다. 따라서 브라우저 E2E, iOS/Android 새 빌드, 실기기 화면 검수, 실제 OAuth/운영 RLS 검증은 이번에 수행하지 않았다. 모든 번역의 자연스러움·CEFR 적정성을 62,330개 전수 언어학 검수한 것도 아니다.

## 우선순위별 발견 사항

P1은 기록 보존 또는 기능 전체 차단 문제로 다음 배포 전에 수정할 항목이다. P2는 정상적인 사용 조건에서 발생하는 기능/신뢰성 문제다. P3는 품질·유지보수 개선이다.

### A01 · P1 · ‘동기화 확인’이 비교 전에 서버 기록을 덮어쓴다

- 근거: `www/js/sync/remote-diff.js:251`의 `runManualRemoteSyncCheck()`는 먼저 `flushAutoSyncPush()`를 호출한다. `auto-sync.js:34`는 서버의 `first_migration_completed`만 확인하고, `remote-push.js:125` 이후는 버전 비교 없이 로컬 snapshot을 upsert한다.
- 재현: 같은 계정에서 서버의 특정 값이 9, 오래된 기기의 값이 2일 때 확인 버튼 흐름이 `push → compare` 순서로 실행되어 서버 값이 2가 된다. 재현에서는 네트워크 대신 서버 저장을 모사했다.
- 영향: 다른 기기에서 쌓은 동일 단어의 진도·누적 통계·북마크가 되돌아갈 수 있다. 수동 확인만 고쳐도 자동 push에는 여전히 같은 위험이 남는다. 충돌 선택 패널이 떠 있어도 자동 업로드를 차단하는 상태가 없다.
- 수정 기준: 확인은 먼저 읽고 비교한다. 현재 계정·기기가 마지막으로 수용한 서버 revision과 다른 경우 자동 push를 막는다. revision 검사와 쓰기를 원자적으로 처리해야 두 기기 경쟁도 막을 수 있다. 로컬 변경과 서버 변경을 구분하지 못한 채 모든 차이를 자동 업로드하면 안 된다.
- 추가: ‘이 기기 기록 사용’도 upsert만 하므로 서버에만 있는 row는 남는다. 전체 교체/병합/백업 중 의미를 명확히 정의하고 UI와 동작을 일치시켜야 한다. 즉시 DELETE를 추가하는 방식으로 해결하지 말 것.

### A02 · P1 · 백업이 재귀적으로 커지고 저장 실패 후에도 원본을 삭제한다

- 근거: `www/js/sync/local-apply.js:5`는 `karllang*` 전부를 수집해 이전 `karllang_sync_backup_*`까지 포함한다. `:18`은 백업 저장 성공을 확인하지 않는다. `www/js/core/storage.js:11`의 `safeSet()`은 실패를 삼킨다. `local-apply.js:47`은 기존 SRS 전체 삭제 후 새 값을 쓴다.
- 재현: 아주 작은 원본에서도 7회 백업 크기가 89 → 223 → 523 → 1,219 → 2,899 → 7,123 → 18,163자로 증가한다. 저장소 쓰기를 실패시키면 백업 키를 반환하지만 실제 백업은 없고, 기존 SRS도 삭제된다.
- 영향: 반복적인 클라우드 가져오기가 저장 공간 고갈을 촉진한다. quota 실패 때 일부 통계/설정만 변경되거나 SRS가 사라지는 부분 적용이 가능하다. 성공 메시지도 잘못 표시될 수 있다.
- 수정 기준: 백업 키 제외, 보관 수·용량 제한, write/read-back 검증, 실패 시 원본 불변, 단계적 적용과 복구 경로. 장기적으로 transactional 저장소를 고려하되 기존 localStorage 데이터 migration을 포함한다.

### A03 · P1 · 계정별 로컬 기록 소유권과 비동기 작업 경계가 없다

- 근거: `www/script.js`의 학습 저장 키는 계정과 무관하다. `www/js/features/auth.js:315`는 로그아웃 시 로컬 기록을 유지한다. `auto-sync.js:34`는 현재 기기가 해당 계정 데이터를 수용했는지 검사하지 않는다. `first-sync.js:117`은 계정의 첫 migration이 끝났으면 초기 패널을 숨긴다.
- 재현 절차: A 계정으로 학습 → 로그아웃 → 이미 다른 기기에서 초기 동기화를 마친 B 계정으로 로그인 → 설정 변경 또는 학습 → 자동 push. A의 남은 로컬 기록이 B의 user_id로 snapshot에 들어갈 수 있다. 코드 경로로 확인했으며 실제 계정으로 실행하지 않았다.
- 영향: 계정 간 데이터 혼합. 게스트 데이터를 계정으로 이전하려는 의도와 이전 계정 데이터를 다른 계정으로 보내는 행위를 구분하지 못한다.
- 수정 기준: local owner/guest 상태 및 계정별 수용 revision 관리, 게스트 이전 명시 선택, owner 불일치 자동 push 금지. sign-out/user 변경 시 진행 중 pull/push의 늦은 결과도 무효화한다. 전역 Promise를 null로 바꾸는 것만으로 네트워크 요청은 취소되지 않는다. 로그아웃 때 무조건 기록을 삭제하는 해결책은 금지한다.

### A04 · P1 · 폴란드어 Cram과 Word Drop이 전체 차단된다

- 근거: `www/js/features/training-start.js:242`의 `belongsToCurrentStudyLang()`은 독일어 외에는 `meanings[studyLang]`를 요구한다. `worddrop.js:122`도 같은 함수를 사용한다. 폴란드어 데이터는 원어가 `lemma`에 있고 `meanings.pl`이 없다.
- 재현: 실제 62,330개에 필터를 적용했을 때 폴란드어 2,919개 중 통과 0. 다른 12개 언어는 현재 데이터에서 통과했다.
- 영향: 폴란드어 북마크가 있어도 Cram 대상이 없고 Word Drop 풀도 비게 된다.
- 수정 기준: 현재 원어 데이터의 `word.lang`과 `lemma` 기준으로 판정한다. 같은 legacy 조건을 다른 파일에서 재사용하는지 확인한다. ID나 meanings를 억지로 변경하지 않는다.

### A05 · P2 · Copy/Cram의 Unicode 정규화가 두 판정 단계에서 다르다

- 근거: `www/js/features/answer-autosubmit.js:40`은 NFC 정규화 후 일치 여부를 확인하지만, `www/js/study/answer-flow.js:636` 이후 Copy 및 `www/js/features/cram.js:196`은 원문 문자열을 비교한다.
- 재현: 정답 `café`, 입력 `cafe` + 결합 악센트 U+0301. 자동 판정 진입은 true지만 최종 판정은 QUESTION에 남고 ‘철자를 다시 확인하세요.’가 나온다. 자동 판정 후처리가 입력까지 지운다.
- 수정 기준: mode별 대소문자/관사 규칙을 유지하면서 Unicode 정규화만 공통화한다. NFC/NFD, 한글 IME, 일본어 조합 완료, 일반 오답을 회귀 테스트한다. 실패한 제출에서 입력을 지우지 않는다.

### A06 · P2 · 네이티브 학습 준비 화면에서 ‘학습할 단어 없음’ 안내가 사라진다

- 근거: `www/js/study/answer-flow.js:602`는 빈 큐일 때 `DOM.feedback`만 바꾼다. `www/js/app/native-study.js:92` payload에는 feedback이 없다. iOS `NativeStudyViewController.swift:256`과 Android `NativeStudyView.java:56`도 안내를 그리지 않는다. READY에서는 네이티브 화면이 WebView를 덮거나 숨긴다.
- 재현 절차: 단어가 없는 CEFR/카테고리 조합 또는 모두 due 이전인 풀에서 새 단어 세트 후 시작. 웹에는 안내가 생겨도 네이티브에는 시작 버튼 무반응처럼 보일 수 있다. payload 누락은 확인, 실기기 재현은 미실시.
- 수정 기준: READY 상태 메시지·tone·필요한 action 상태를 payload에 넣고 양 플랫폼이 렌더링하도록 한다. 빈 큐에서 시작 버튼을 재시도 가능한 상태로 유지한다.

### A07 · P2 · 동기화 실패 시 버튼과 상태가 복구되지 않는다

- 근거: `www/js/sync/first-sync.js:169,181`에서 버튼을 disable한 뒤 `try/catch/finally` 없이 await한다. 오류 처리와 재시도 UI가 없다. `remote-diff.js:251`은 내부 비교 실패로 null이 반환되면 ‘확인 중’ 상태가 남을 수 있다.
- 재현 절차: 업로드/다운로드 첫 요청을 reject하거나 중간 batch를 실패시킨다. 동기화 버튼이 비활성화된 채 남고 완료/실패 의미가 불분명하다.
- 수정 기준: 명시적 idle/running/conflict/error/success 상태, 실패 메시지와 retry, 모든 종료 경로의 버튼 복구. 부분 서버 업로드를 ‘완료’로 표시하지 않는다. 다운로드 적용과 자동 push를 상호 배제한다.

### A08 · P2 · ‘오늘 요약’과 출석의 날짜 경계가 다르다

- 근거: `www/js/features/stats-summary.js:3`의 `nowDay()`는 UTC 일수다. `getDailySummary():207`도 이를 쓰지만 출석과 공유 카드 날짜는 로컬 날짜를 쓴다.
- 재현: 한국 시간 2026-09-22 23:50과 09-23 00:10은 서로 다른 출석일인데 `nowDay()`는 둘 다 20718이다. 한국에서는 오늘 요약이 자정이 아닌 오전 9시에 초기화된다.
- 수정 기준: 사용자에게 보이는 일일 요약은 로컬 날짜 정책으로 통일한다. 이미 정수 일수로 저장된 SRS 필드를 임의로 밀리초/로컬 날짜로 바꾸지 말고 별도 migration 여부를 결정한다. UTC+9, 음수 offset, DST 경계 테스트 포함.

### A09 · P2 · last_studied_at에 미래 due와 서로 다른 시간 단위가 섞인다

- 근거: `www/js/sync/local-mappers.js:74`는 `lastReviewed`, `nextDue`(UTC 일수)와 `lastWrongAt`, `lastHardAt`(epoch 밀리초)의 최댓값을 마지막 학습 시각으로 쓴다.
- 재현: lastReviewed=20000, nextDue=20015이면 마지막 학습 값이 20015가 된다. 같은 단어에 오답 timestamp가 생기면 1728000000000으로 단위까지 변한다.
- 영향: 서버의 최근 학습 메타데이터가 정확한 시각이 아니다. 향후 이 값을 최신 데이터 선택 기준으로 사용하면 잘못된 비교를 만든다.
- 수정 기준: last_studied_at의 단위와 의미를 정의하고 실제 학습 이벤트에서 기록한다. nextDue를 제외한다. 과거 혼합 값에 대한 명시적 migration 또는 보수적 정규화를 구현한다.

### A10 · P2 · Supabase SDK가 원격의 변경 가능한 CDN 스크립트다

- 근거: `www/index.html:738`이 `@supabase/supabase-js@2`를 동기 로딩한다. SDK는 package-lock에 고정된 앱 dependency가 아니다. core bootstrap은 SDK가 없으면 로컬 전용으로 내려가지만, 스크립트 요청 지연 중에는 후속 앱 초기화도 기다린다.
- 영향: CDN 가용성·네트워크 상태에 계정 기능 및 시작 시간이 의존한다. 같은 앱 버전이어도 SDK 코드가 달라져 재현성이 떨어진다. 오프라인 학습 fallback과 계정 기능 가용성은 구분해야 한다.
- 수정 기준: 검증한 exact version을 lockfile로 고정하고 앱에 포함한다. 학습은 네트워크 없이 부팅되고 계정 기능만 명확히 오프라인 상태를 표시하도록 테스트한다. 라이브러리 변경은 별도 커밋으로 격리한다.

### A11 · P2 · 영어 외 모든 완료 요약에 한국어 단위가 붙는다

- 근거: `www/js/features/session-end.js:54`가 `CURRENT_LANG === 'en' ? '' : '개'`를 사용한다. 네이티브 완료 화면도 이 DOM 텍스트를 가져가므로 그대로 노출된다.
- 영향: 독일어·프랑스어·일본어 등 8개 비한국어/비영어 UI에서 `5개` 같은 표시가 나온다.
- 수정 기준: 번역키/locale별 숫자 표시를 사용한다. 같은 파일의 한국어 fallback이나 훈련 시작 하드코딩 문구도 점검하되 전면 번역 재작성은 하지 않는다.

### A12 · P3 · 훈련 경고 tone 판별이 CSSOM의 RGB 표기를 처리하지 않는다

- 근거: `www/js/app/native-training.js:7`은 style.color에 `e11d48`/`d32f2f` 문자열이 있는지 검사한다. RGB 직렬화 값 `rgb(225, 29, 72)`는 `default`가 된다. 격리 재현으로 해당 입력의 결과 확인.
- 수정 기준: 색상 문자열을 역해석하지 말고 명시적인 warning/success 상태를 전달한다. warning 메시지·tone 계약 테스트를 추가한다.

## 추가 확인 및 개선 후보 — 확정 버그와 구분

- **동기화 경쟁·재시도:** push 중 추가 변경을 기존 Promise로 합친 뒤 다시 보내는 dirty revision/outbox가 없다. 긴 요청 중 변경, 오프라인 재접속, 앱 background 직전 변경을 테스트할 것. 모든 변화마다 전체 snapshot 전송하는 비용도 측정한다.
- **페이지네이션:** remote-pull은 updated_at 하나로 offset 정렬한다. 같은 timestamp 다수와 읽는 중 변경에서 누락/중복 가능성을 검사하고, 안정적인 복합 정렬과 snapshot 일관성을 설계한다.
- **일일 요약 복원 범위:** DAILY_SUMMARY는 sync snapshot에 포함되지 않는다. 클라우드 복구 후 누적 통계와 오늘 요약이 다른 것은 현재 구현상 예상된다. 로컬 전용으로 둘지 제품 정책을 정한다.
- **계정 UX:** OAuth 브라우저 취소/실패 후 버튼 복구, cold-start callback, 정확한 scheme/host/path 검증과 PKCE 사용 여부를 점검한다. 현재 `startsWith`만으로 callback URL을 거른다. 이 감사에서 공격 성공을 검증하지 않았다.
- **운영 보안:** repo SQL에는 6개 테이블 모두 own-user RLS가 있다. 실제 서버 적용 상태는 확인하지 못했다. 두 테스트 계정 사이 select/insert/update 거부를 staging에서 검증한다. publishable key와 Firebase 앱 설정은 그 자체를 비밀키 유출로 판정하지 않는다. 계정 삭제·개인정보 안내 동선은 제품/배포 검토에 포함한다.
- **네이티브 비용/접근성:** 매 업데이트에서 여러 화면을 전체 rebuild한다. 스크롤/포커스 유지, VoiceOver/TalkBack, 큰 글꼴, 긴 번역, 회전/키보드 전환을 실기기에서 검수한다. 현재 성능 저하 수치를 측정한 것은 아니다.
- **초기 로딩:** index.html이 52개 단어 파일 약 31.3 MB(29.8 MiB)를 전부 동기 로딩한다. 저사양 기기의 cold start와 메모리를 측정한 뒤 언어별 lazy loading을 결정한다. 실제 실행 시간을 재지 않고 느리다고 단정하지 않는다.
- **공유/알림/TTS:** Android API 24~28 이미지 저장 권한·실패 처리, 사진 저장 거부, OS 알림 거부·시간 변경·재부팅, 음성 미설치, 공유 취소, 모달 복귀. remote 설정 적용 뒤 알림 schedule이 실제 설정과 일치하는지도 확인한다.
- **SRS 제품 정책:** 같은 캐시 세트를 반복할 때 due 이전에도 다시 평가 가능하고 hard 평가가 기존 높은 level을 낮추지 않는다. 학습 의도 확인 없이 알고리즘을 바꾸지 않는다.
- **문서/버전:** PRD는 서버·로그인·동기화를 non-goal로 적고 있으며 단어 캐시 정책도 후속 변경과 다르다. JS/package는 1.0.0, 네이티브는 1.4.0이다. 지원 문의/릴리즈 표기의 기준을 정리한다.

## 권장 작업 순서

1. A01~A03 데이터 보호를 테스트와 함께 수정한다. 서버 revision 변경은 migration·복구 절차까지 리뷰한다.
2. A04를 독립적인 작은 수정으로 처리한다. 단어 데이터 재생성은 필요 없다.
3. A05/A06/A07/A11/A12 입력·UI 회귀를 수정한다.
4. A08/A09 날짜 의미와 기존 기록 migration을 수정한다. A10 SDK를 별도 작업으로 고정한다.
5. 네이티브 빌드 및 실기기 매트릭스를 수행하고 최신 PRD/devlog를 작성한다.

실행 지시는 같은 폴더의 `claude-handoff.md`를 사용한다.
