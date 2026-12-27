# Server-owned scheduling conversation state

Companion design: `gom-3/dutying-server-ai/docs/designs/adjust-improvement-2026-10-12/03-conversation-state.md`.

The sidebar opts into the new protocol only when conversation detail includes `conversationState`. Missing/null capability preserves the existing legacy request concatenation and REPLACE API. The new server gate defaults OFF.

State-capable requests send the new utterance alone plus `expectedStateVersion`, schedule `expectedRevision`, edit mode, and explicit `targetConditionIds`. Default mode answers the server's single pending question; adding a separate condition while a question is pending is a distinct choice. UPDATE/REMOVE operate on checked condition IDs. RESET is explicit. Editing a ready plan opens condition selection instead of replacing every stored condition. Current condition text remains visible; checkboxes select conditions for editing, not a partial execution plan.

A condition is a server-generated UUID for one utterance and may contain several normalized intents. IDs remain stable across UPDATE and are removed only by explicit REMOVE/RESET. The 02 selection feature must use this grouping or define finer intent selection separately.

The backend reserves a state version before model work. On failure the sidebar retains typed input and refreshes detail so retry uses the new version. It also rejects a state version changed during preparation/sync. Owner/team/month, expiry, source-version checks and execution authority remain server-side.

Deployment order: FastAPI `/conversation-preview` → Spring (V64 additive migration; `DUTYING_SCHEDULE_CONVERSATION_STATE_ENABLED=false`) → web → explicitly enable state gate. Gate OFF restores legacy behavior. Existing confirm/execute APIs continue to use stored planHash/sourceVersion and never trust condition selection as execution authorization.

### 실행 후 빈칸 채우기 답변

최신 미적용 실행이 편집 범위를 묻는 경우, 웹은 답변 원문과 해당 실행 ID를 함께 전송한다. 서버가 보관한 질문·조건·원본 버전을 대조한다. 웹에서 재구성한 질문을 새 조건으로 해석하지 않는다. 질문에 답하는 동작과 이번 후보에 한정해 설정 예외를 승인하는 동작은 분리한다. 이전 실행의 질문, 편집된 원본, 후속 대화가 있는 경우에는 기존 답변을 자동으로 재사용하지 않는다.

### 조절 실패 후 재요청 (#1253)

`もう一度やってください`처럼 조건 없이 재시도를 요청하면, 웹은 원문과 확인 필요 플래그를 전송하고 서버가 직전 실패의 요청을 복원한다. 실패 카드의 재계산 버튼은 유효한 동일 입력을 재실행할 수 있고, 재확인이 필요한 경우 같은 복원 경로를 사용한다.

조절 조건과 방향성·정성 목표를 확인 카드에 표시한다. 생성 범위, 조절 조건, 표시할 목표가 모두 비어 있는 계획은 입력 안내만 표시하고 확인·실행하지 않는다. 새로 복원된 계획은 계획 유효기간까지 확인할 수 있고, 사용자가 확인한 뒤 서버가 실행 제한 시간을 새로 부여한다.

### 월간 인력 기준 예외로 근무표 확정

서버가 적용한 실행에 `staffingExceptionApproved`가 있으면, 웹은 실행 ID를 계정·병동·팀·월의 초안과 함께 보관한다. 저장한 표를 불러올 때는 스냅샷의 `staffingExceptionOperationId`와 전달 근무를 복원한다. 다음 최종 검증에서 서버가 동일한 근무표와 월간 예외를 확인하면, 승인된 위반만 표시를 붙여 확인 화면에 보여 준다. 사용자는 이 화면에서 근무표를 확정한다.

검증, 확정용 스냅샷 저장, 스냅샷 게시에는 동일한 `staffingExceptionOperationId`를 보낸다. 승인 증거가 달라졌거나 빈칸 또는 승인 범위 밖의 필수 위반이 남아 있으면 확정이 차단된다. 병동의 인력 기준은 유지된다.
