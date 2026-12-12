# 작업 1·2 후속 리뷰 — 2026-09-23

## 판정

작업 2(폴란드어)는 분리 커밋할 수 있다. 작업 1은 아래 R1/R2를 고친 뒤 완료 판정하는 것을 권한다. 운영 migration 적용과 작업 3 확대 전에 동기화의 저장 실패 경계를 마무리한다. 이번 리뷰에서는 앱 코드·기존 테스트를 수정하거나 커밋/배포하지 않았다.

직접 `npm test`를 다시 실행해 34/34 통과를 확인했고 `git diff --check`도 통과했다. 실제 앱 코드와 실제 SQL을 검증하는 테스트 구성, revision 기반 commit, 폴란드어 계약 검사는 좋은 개선이다. 다만 통과한 34개에 아래 실패 조건은 포함되지 않았다.

## R1 — P1: 클라우드 적용과 소유 계정/baseline 저장을 같은 journal에 넣어야 한다

근거: `www/js/sync/first-sync.js:294`에서 `applyRemoteLocalPreview()`를 먼저 실행하고 `:296`에서 `acceptSyncBaseline()`을 별도로 실행한다. `www/js/sync/local-apply.js:244`에서는 그 전에 journal을 삭제한다.

실제 함수에 `karllang_sync_state_v1` 쓰기 실패만 주입한 결과:

- A 소유 로컬 데이터를 가진 상태에서 B의 클라우드 다운로드 선택.
- A의 SRS는 로컬에서 사라지고 B의 SRS가 들어옴.
- baseline 저장 실패로 owner는 A, acceptedRevision도 A의 이전 값 그대로 남음.
- journal은 이미 없어 자동 복구 대상도 아님. 화면에는 일반 동기화 실패만 표시.
- A로 돌아가면 `canAutoPushForUser('A') === true`. 기존 baseline과 다른 B의 row를 A로 보내는 경로가 다시 열린다.

`review-task12-repro.cjs`의 R1에서 저장 상태와 자동 push 허용까지 재현했다. 실제 서버 쓰기는 하지 않았다.

요청: cloud 데이터와 owner/revision/baseHashes를 하나의 복구 단위로 묶고 모두 검증 저장한 뒤 journal을 제거한다. baseline 실패 시 기존 owner와 기존 데이터까지 함께 복원한다. UI 갱신도 저장 commit 이후 실행한다. 단계별 종료/실패 테스트를 추가한다.

완료 조건: B 다운로드 도중 baseline write 실패 또는 앱 종료 후, A 데이터+A owner로 복구되거나 B 데이터+B owner로 완전히 commit된 상태만 가능해야 한다. B 데이터+A owner 상태에서 어떤 계정으로도 자동 업로드하지 않아야 한다.

## R2 — P1: rollback 자체가 실패했을 때 앱의 쓰기/동기화를 막아야 한다

근거: `www/js/core/storage.js:107`은 `recoverInterruptedSyncApply()`의 결과를 무시한다. 복구 함수는 실패 시 journal을 남기지만 `canAutoPushForUser()`는 journal/복구 실패를 확인하지 않는다. apply 오류 메시지도 `error.restored`와 무관하게 원본을 보존했다고 말한다.

재현: 원본 누적 학습 5, 미완료 적용 값 99, journal 존재 상태에서 원본 복원 쓰기를 실패시킨 뒤 `loadSettings()` 실행. 복구 실패 후에도 값 99, journal 존재, 자동 push 가능 상태가 함께 남는다.

영향: 부분 복구 데이터가 정상 학습 기록으로 소비되거나 업로드될 수 있다. 이후 학습을 허용하면 다음 시작의 rollback이 그 뒤 새 학습까지 되돌릴 수도 있다. journal이 남은 상태에서 새 다운로드가 시작되면 원래 journal을 덮는 문제도 방지해야 한다.

요청: no-journal/recovered/recovery-failed를 구분하고, 미복구 상태에서는 학습 기록 변경·새 apply·업로드를 차단한다. 복구본과 journal을 보존하고 재시도/내보내기 등 복구 동선을 제공한다. rollback 실패를 성공 또는 원본 보존으로 안내하지 않는다. 정상 학습을 장기간 막지 않도록, 가능하다면 복구 데이터를 별도 안전 영역에 확보하는 전략도 검토한다.

완료 조건: rollback 실패 → 재시작 → 다시 실패 → 저장소 쓰기 회복 → 재시도 성공 시나리오에서 데이터가 섞이거나 서버에 전송되지 않아야 한다.

## R3 — P2: 서버 commit 후 로컬 checkpoint 저장 실패를 처리해야 한다

근거: `www/js/sync/remote-push.js:197`은 `saveSyncState(state)`의 false를 무시하고 다음 batch 및 성공 반환을 계속한다.

서버 commit은 이미 되돌릴 수 없지만, 기기는 acceptedRevision과 fingerprints를 잃는다. 재시작 후 stale revision 충돌이나 전체 재선택을 요구하게 된다. 이것을 정상적인 checkpoint 저장 성공으로 보고하면 안 된다.

요청: 저장 실패를 명시적으로 처리하고 자동 전송을 안전하게 멈춘다. 서버에는 성공했지만 기기 checkpoint는 실패했다는 상태를 구분하고, 재조회로 재조정한다. commit 성공 직후 checkpoint 쓰기 실패 회귀 테스트를 추가한다. 이 항목은 이번 리뷰에서 정적 코드 확인이며 별도 fault-injection 실행은 하지 않았다.

## R4 — 보고/테스트 의미 수정: 수동 재시도는 전체를 다시 전송한다

`first-sync.js:257`은 클릭할 때마다 baseHashes를 비운다. `tests/sync.test.cjs:451`도 수동 재시도에서 3개 batch 전체 재전송을 기대한다. ‘남은 행만 재전송’은 현재 자동 push 재시도에만 해당한다. 테스트 제목과 작업 보고/devlog의 포괄적인 설명을 고쳐야 한다.

수동 재시도를 이어 보내게 하려면 같은 업로드 작업인지 식별하고 그 작업의 checkpoint를 재사용한다. 새 충돌에서 사용자가 다시 ‘이 기기 우선’을 선택한 경우와 단순 네트워크 재시도를 구분한다. 기존 테스트의 기대값을 바꿔놓는 것만으로 완료하지 말 것.

## migration 003 리뷰 범위

- 새 클라이언트 RPC는 sync_meta 행 잠금 후 revision 검사 및 batch upsert를 수행한다.
- 호출 계정 비교, security invoker/RLS, anon/public 실행 권한 차단, rollback 파일이 포함돼 있다.
- 실제 다중 세션 잠금·deadlock·운영 권한 구성은 PGlite 결과만으로 보장하지 않는다. staging 검증이 여전히 필요하다.
- 구버전 direct upsert는 revision을 올려 새 앱이 감지하게 하지만, 구버전 자체의 무조건 덮어쓰기를 막지는 않는다. 구버전과 신버전 혼용 기간 전체가 충돌 보호된다고 설명하면 안 된다.
- migration 적용 검토 때문에 다른 로컬 작업까지 멈출 필요는 없지만, 이번에는 R1/R2가 있으므로 동기화 보완을 먼저 권한다.

## Claude에 전달할 후속 지시

작업 3은 잠시 보류하고 `docs/audit-2026-09-23/review-task12.md`의 R1~R4를 처리해줘. R1/R2 재현은 `node docs/audit-2026-09-23/review-task12-repro.cjs`로 확인할 수 있어. 이 스크립트는 버그 존재를 assert하는 리뷰 증거이므로 정상 제품 테스트로 등록하지 말고, 정상 불변식을 검사하는 회귀 테스트를 별도로 추가해줘. 실제 운영 DB나 계정은 사용하지 마.

특히 cloud 데이터+owner+baseline의 원자적 로컬 commit, rollback 실패 시 복구 잠금, 서버 commit 후 checkpoint 실패 상태를 완성해줘. 수동 재시도와 자동 재시도의 구현/테스트/보고도 일치시켜줘. 작업 2는 관련 필터와 테스트만 분리할 수 있고, 작업 1은 이 보완 후 별도로 정리해줘. 커밋에는 감사 자료를 무심코 전부 포함하지 말고 변경 범위를 확인해줘. 운영 migration과 배포는 아직 실행하지 마.
