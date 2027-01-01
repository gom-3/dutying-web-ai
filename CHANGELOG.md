# CHANGELOG

Repository-level release notes for `dutying-web`.

This repository uses one shared version across all workspaces, so release notes are maintained only in this root file. Package-level changelogs are intentionally disabled.

Entries are generated from pending `.changeset/*.md` files when `pnpm run changeset:version` or `pnpm run release:version` is executed.

## 1.3.77 - 2027-01-01

- `@dutying/app` (patch): 조건을 많이 적은 근무표 부탁을 서버가 읽는 동안 화면이 먼저 끊지 않고 기다립니다.

## 1.3.76 - 2026-12-31

- `@dutying/app` (patch): 근무표를 다시 채우기 전에 고정할 근무를 항상 확인합니다. 고정·신청 근무만 남은 표에서 AI 채우기를 누르면 새로 채우기로 이어지고, 월 휴무 목표는 설정 화면·근무표·자동채우기가 서버 값 하나를 함께 씁니다.

## 1.3.75 - 2026-12-24

- `@dutying/app` (patch): 조절과 자동완성에서 사용 가능한 확정표를 자동으로 참고하고 고정 해제 답변을 최신 질문에 연결합니다. 취소한 검증 결과를 무시하고 용량이 큰 사진은 압축해 업로드합니다.

## 1.3.74 - 2026-12-16

- `@dutying/app` (patch): 빈칸 채우기 범위와 확인 대화를 보존하고, 날짜별 후보 수와 고정 배정의 자격 충돌을 검토 화면에 표시합니다. 인원 예외를 승인한 기록은 근무표를 다시 열거나 최종 확인할 때 이어집니다.

## 1.3.73 - 2026-12-14

- `@dutying/app` (patch): 지난달 확정표 선택 시 최근 3개월의 반복 요일 근무가 선호로 반영될 수 있음을 7개 언어로 안내합니다. 고정 근무와 필수 조건은 유지됩니다.

## 1.3.72 - 2026-12-12

- `@dutying/app` (patch): 자동완성에서 지난달 확정표를 선택하고, 초안을 적용하기 전에 조정할 조건을 확인할 수 있습니다.

## 1.3.71 - 2026-12-07

- `@dutying/app` (patch): Clarify trial capacity and pricing, simplify editor usage displays, and keep AI loading failures separate from plan upgrade prompts.
- `@dutying/app` (patch): Show independent monthly Free generation and chat adjustment allowances while preserving shared Plus usage and existing result recovery.
- `@dutying/app` (patch): 근무표 조건을 확인하는 질문에 채팅 안에서 답할 수 있습니다. AI 요청을 다시 시도할 때 이전 결과와 사유를 확인할 수 있습니다. 병동 설정을 이어서 진행할 때 기존 근무유형 약어를 보존합니다.
- `@dutying/app` (patch): Keep ward hospital connection requests hidden until the connection rollout is explicitly enabled.

## 1.3.70 - 2026-12-06

- `@dutying/app` (patch): Move ward usage and billing into My Page, remove billing notices from the schedule editor, and place AI quick replies below the assistant question. Add a subtle right-panel shadow while preserving the existing scheduling steps and payment return routes.

## 1.3.69 - 2026-12-06

- `@dutying/app` (patch): Publish the reviewed Plus trial signup layout: distinguish the staff capacity input, align monthly usage and pricing, place paid-conversion guidance with the price, and keep the terms action quiet.

## 1.3.68 - 2026-12-05

- `@dutying/app` (patch): Remove plan and AI allowance badges from the sidebar while preserving the existing billing navigation.

## 1.3.67 - 2026-12-04

- `@dutying/app` (patch): Show Free AI fill as a monthly allowance and respect administrator-managed chat AI adjustment access. Preserve automatic generation, generation clarification and recovery while preventing new adjustment requests, stale request execution and automatic adjustment replay when chat access is disabled.
- `@dutying/app` (patch): Add a card-backed three-month Plus trial with no initial charge, a separate paid-conversion consent in the final month, cancellation and safe card callback recovery. Existing paid subscriptions keep their checkout flow.
- `@dutying/app` (patch): Connect Free AI limits to verified Plus trial signup, preserve the current schedule across card registration, and translate trial and conversion guidance in all supported web languages.

Limit new web billing and commercial AI restrictions to the Korean interface while preserving legacy free access in other languages and existing contract management.

- `@dutying/app` (patch): Keep a translated subscription-management entry for ward owners using a non-Korean interface while preserving the free flow and hiding new paid signup.
- `@dutying/app` (patch): 근무유형 설정에서 다른 근무유형이 보유한 약어를 검사하고, 중복이 발생하면 편집한 약어 칸으로 이동해 바로 수정할 수 있습니다.

## 1.3.66 - 2026-12-03

- `@dutying/app` (patch): 근무표 만들기와 설정의 제약조건 목록에 카테고리별 필터와 개수, 그룹 접기를 추가했습니다. 새로 추가하거나 중복 확인 중인 조건은 해당 위치를 바로 보여줍니다.
- `@dutying/app` (patch): Plus 결제 완료 화면에서 현재 구독 상태를 확인해 해지 예정이면 이용 종료일과 다음 자동결제 없음을 표시합니다. 결제 당시 내역은 유지하고, 현재 상태를 조회 중이거나 확인할 수 없을 때는 다음 결제일을 추정해 표시하지 않습니다.
- `@dutying/app` (patch): Plus 결제 완료·해지·결제 확인·동의 팝업과 약관·환불정책 본문을 웹의 7개 언어로 제공합니다. 결제금액은 원화로 유지하고 날짜·숫자는 선택한 언어에 맞춰 표시하며 한국시간 기준 이용기간과 기존 결제·동의 동작을 유지합니다.

## 1.3.65 - 2026-12-03

- `@dutying/app` (patch): 좁은 화면에서 근무유형 저장 버튼이 병동 채팅과 겹치지 않도록 배치합니다. 필수 인원 조건이나 동의·검토가 남은 AI 결과는 완료 대신 확인이 필요한 상태로 안내합니다.

## 1.3.64 - 2026-12-03

- `@dutying/api` (patch), `@dutying/app` (patch): 인원 제약조건에서 여러 근무유형을 직접 선택하고 그룹별 합계 인원을 설정할 수 있습니다. 같은 이름의 근무는 약어와 교대제로 구분할 수 있습니다.
- `@dutying/app` (patch): 잠금화면 가이드의 자동화 추가 순서를 하단 검색 영역을 위로 올린 다음 자동화를 선택하도록 수정했습니다.

## 1.3.63 - 2026-12-02

- `@dutying/app` (patch): 병동 설정에서 불러오는 근무표 사진과 엑셀의 원본을 저장하고, 브라우저에서 읽은 엑셀 근무표도 원본과 함께 보관합니다.

## 1.3.62 - 2026-11-30

- `@dutying/app` (patch): 근무 약자를 3자까지 입력하고 같은 첫 글자의 후보를 선택할 수 있습니다. 사진을 선택한 순서로 간호사를 유지하고, 일본어 팀 이름·연차 화면과 시간대별 인원 조건의 번역 및 입력을 개선했습니다.

## 1.3.61 - 2026-11-30

- `@dutying/app` (patch): 병동 설정에서 같은 달 근무표 사진을 함께 불러오고, 실패한 사진만 다시 시도하거나 잘못 읽힌 기호를 한 번에 수정할 수 있습니다.

## 1.3.60 - 2026-11-29

- `@dutying/app` (patch): 모바일 웹에서 가입 후 병동 기본 정보를 초안으로 저장하고 PC에서 이어서 설정할 수 있습니다. 첫 저장 성공과 실패를 GA4에서 확인할 수 있습니다.

## 1.3.59 - 2026-11-27

- `@dutying/app` (patch): 직접 입력한 근무표 요청을 대화에 유지하고, 검증이 필요한 조정안과 자동채우기 실패의 원인을 구별합니다. 임시 저장 복구와 팀 선호 조건 표시를 보완합니다.

## 1.3.58 - 2026-11-24

- `@dutying/app` (patch): 잠금화면 가이드를 보라색 3D 달력·할 일 아이콘과 휴대폰 미리보기 중심으로 재구성합니다. 두 설정 항목의 시각적 위계를 통일하고 모바일·다크모드를 다듬으며, 안내를 완료한 뒤 이어서 설정이 남는 문제를 수정합니다.
- `@dutying/app` (patch): 잠금화면 가이드를 실제 아이폰 캡처와 세로형 샘플로 정리합니다. 기본 설정을 앱 종료·매일 자동화의 10화면으로 줄이고 알림 방식은 보조 안내로 유지합니다. 앱 아이콘, 캡처 확대, 다크모드와 사진 선택 도움말을 지원합니다.
- `@dutying/app` (patch): Plus 결제 안내의 중복을 제거하고 약관·환불·결제 상세를 접근 가능한 팝업으로 표시합니다. 기존 환불 산식을 유지하면서 결제·해지·환급 안내와 카드 등록 단계의 문구를 명확히 합니다.

첫 결제 확인 버튼을 ‘결제 완료하기’로 정리하고 정상 단계의 긴 안내·복구 링크를 제거합니다. 금액은 본문에 유지하며, 이용기간은 날짜로 표시하고 결제 상태에 맞는 복구 동작만 제공합니다.

필수 동의를 체크박스와 펼침 버튼이 있는 한 줄로 묶습니다. 펼치면 정기결제 이용약관·환불정책을 팝업으로 열 수 있으며, 펼침과 동의 상태는 독립적으로 동작합니다. 펼침 버튼에 마우스를 올리면 배경 없이 화살표 색만 바뀝니다.

카드 등록 오류는 연한 빨간색 배경과 오류 아이콘으로 구분해 안내합니다. 사용자가 카드 등록을 취소한 경우에는 중립 색상으로 표시합니다.

- `@dutying/app` (patch): Plus 결제와 구독 적용이 완료되면 단계 표시 대신 완료 안내, 결제 내역, 구독 관리 버튼을 표시합니다. 서버가 적용 완료를 확인한 주문에만 완료 화면을 제공하며, 상세 내역이 누락되어도 확인된 결제 결과를 유지합니다. 좁은 화면과 글자 확대에 맞춰 내역을 재배치하고 완료 안내로 키보드 초점을 이동합니다.
- `@dutying/app` (patch): 근무표 생성이 막힐 때 인력 부족 조건과 가능한 조치를 표시하고, 해석 시간 초과나 월 전체 채우기 선택 이후에도 대화를 이어갈 수 있게 합니다.

## 1.3.57 - 2026-11-22

- `@dutying/app` (patch): 근무표 조절에서 추가 정보가 필요한 경우 후속 답변을 계속 입력할 수 있도록 수정합니다. 로그인 화면에서는 이전 근무표로 연결되는 링크를 제거합니다.
- `@dutying/app` (patch): 요금제·결제 직접 접속과 카드 인증·결제 결과 복귀 주소가 404가 되지 않도록 정적 경로와 앱 셸 연결을 추가합니다.

## 1.3.56 - 2026-11-21

- `@dutying/app` (patch): 근무표 편집기에서 저장한 스냅샷을 모두 표시합니다. 빈 칸만 채우는 요청에 지정한 근무를 보존하고, 생성 재시도에는 이전에 해석한 적용 범위를 유지합니다.

## 1.3.55 - 2026-11-21

- `@dutying/app` (patch): Keep onboarding validation aligned with request serialization when legacy inactive shift codes are duplicated.

## 1.3.54 - 2026-11-21

- `@dutying/app` (patch): Repair saved overlong onboarding shift defaults, validate retained inactive shifts, and show localized field-specific ward creation errors without duplicate notifications.

## 1.3.53 - 2026-11-21

- `@dutying/app` (patch): 이미 반영한 이전 설정 제안에 근무표 변경으로 반영할 수 없다는 안내가 남지 않도록 수정합니다.
- `@dutying/app` (patch): 간호사 앱 소개에 잠금화면 근무표 안내를 추가하고, 근무표와 할 일 버튼 설정에서 자동 갱신까지 이어지는 가이드를 제공합니다.
- `@dutying/app` (patch): 온보딩과 로그인에서 7개 언어의 이름 검증·기본 근무명·오류 안내를 정리하고, 그룹 번호와 근무표·근무유형 편집 내용이 가져오기 및 초안 복원 뒤에도 일관되게 유지되도록 수정합니다.
- `@dutying/app` (patch): 최고 관리자가 병동 나가기에서 권한 인계가 필요하다는 응답을 받으면 해당 병동의 이용 종료 요청 화면을 바로 엽니다.

## 1.3.52 - 2026-11-16

- `@dutying/app` (patch): Display monthly days-off targets in the selected language across worker confirmation, schedule menus and tooltips.

## 1.3.51 - 2026-11-16

- `@dutying/api` (patch), `@dutying/app` (patch), `@dutying/domain` (patch): Support international contact numbers with a country selector, preserve multilingual names in web setup and profiles, localize roster groups, and simplify AI condition priority editing.

## 1.3.50 - 2026-11-15

- `@dutying/app` (patch): 간호사 가능근무·휴무 안내와 근무조건 경고를 개선하고 요금제 사용량 화면을 정리했습니다. 기존 신청 API와 저장된 근무 가능 값은 유지합니다.

## 1.3.49 - 2026-11-14

- `@dutying/app` (patch): 병원별 로고를 기존 병원 아이콘으로 복구하고, 온보딩 뒤로 이동 시 근무표·근무유형 입력 유지와 검토 안내, 병동 탈퇴 후 프로필 흐름 및 이름 구분자 처리, QA 아이디 로그인 개선을 운영에 함께 반영합니다.

## 1.3.48 - 2026-11-14

- `@dutying/app` (patch): 근무표 조절 요청이 아직 반영되지 않았을 때 이유와 다음 행동을 확인할 수 있도록 한국어 안내를 개선합니다.
- `@dutying/api` (patch), `@dutying/app` (patch): Simplify ward subscription and payment management, and combine AI filling and revisions into a shared monthly allowance of 30 uses for Plus.

## 1.3.47 - 2026-11-11

- `@dutying/app` (patch): 랜딩 페이지의 근무표 미리보기에서 모든 언어의 날짜와 메모가 잘리지 않도록 수정했습니다.
- `@dutying/api` (patch), `@dutying/app` (patch): 근무표 대화에서 이전의 보류 요청과 현재 실행을 구분하고, 야간 인원 충돌과 서버 실패 원인을 정확히 안내합니다.
- `@dutying/app` (patch): 근무표 편집 화면에 바로 진입할 때 같은 근무표를 중복 조회하지 않도록 초기 조회 결과를 한 번 전달합니다. 재진입과 데이터 변경 후에는 새로 조회합니다.

## 1.3.46 - 2026-11-10

- `@dutying/app` (patch): 한국어 외 랜딩에서 국내 전용 정보를 분리하고 대만 번체와 AI 자동채우기 채팅 번역을 지원합니다.

## 1.3.45 - 2026-11-09

- `@dutying/app` (patch): 랜딩 이용 현황의 숫자를 강조하고 병원 목록과 좌우 폭을 맞춥니다.

## 1.3.44 - 2026-11-09

- `@dutying/app` (patch): 랜딩의 병원·병동 도입 문의를 로그인 없이 제출하고 기존 어드민에서 받을 수 있게 합니다.

## 1.3.43 - 2026-11-09

- `@dutying/app` (patch): 랜딩의 병원·병동 도입 문의를 기존 듀팅 앱 고객문의로 접수하고, 앱 계정 로그인 후 입력을 이어갈 수 있게 합니다.

## 1.3.42 - 2026-11-08

- `@dutying/app` (patch): 자동완성의 준비·확인과 오래된 초안 복구를 개선하고 병동 온보딩에서 근무표 이미지 입력을 지원합니다.

## 1.3.41 - 2026-11-08

- `@dutying/app` (patch): Route first direct home visits from China, Thailand, and Vietnam to the corresponding language page while preserving saved preferences and search behavior.

## 1.3.40 - 2026-11-08

- `@dutying/app` (patch): 홈에 직접 접속하면 국가와 저장된 언어에 맞는 랜딩을 보여줍니다. 메뉴에서 선택한 언어는 이후 방문에도 유지합니다.

## 1.3.39 - 2026-11-08

- `@dutying/app` (patch): 근무표의 목표 OFF 스위치와 병동의 휴무일 계산 설정을 동기화하고, 저장된 설정이 없는 병동은 기본으로 켭니다.

## 1.3.38 - 2026-11-08

- `@dutying/app` (patch): 자동채우기 대화에서 진행 상태, 요청 복구, 변경 내역을 보기 쉽게 다듬고 병동 추가 안내를 간결하게 정리했습니다.

## 1.3.37 - 2026-11-07

- `@dutying/api` (patch), `@dutying/app` (patch): 근무형태의 저장된 순서와 순서 변경을 유지하고 근무표에서 설정으로 바로 이동할 수 있게 합니다. 작성 중에는 실제 위반만 표시하며, 확정 전에는 최신 근무표의 부족·빈칸과 전체 검증 결과를 확인합니다.

## 1.3.36 - 2026-11-06

- `@dutying/app` (patch): 후속 요청과 실패한 대화 메시지의 복구를 개선하고, 기존 앱 계정의 가입 전환 중복 집계를 방지하며 회사 소유 측정 자산을 연결합니다.

## 1.3.35 - 2026-11-05

- `@dutying/app` (patch): 간호사 근무 선호를 해석한 뒤 대상·기간·강도를 불필요하게 반복 질문하지 않고, 조건 카드에 간호사 이름을 표시합니다.

## 1.3.34 - 2026-11-05

- `@dutying/api` (patch), `@dutying/app` (patch): 근무표 요청별 검증 결과와 변경 수를 표시하고, 후보 표를 원본과 비교한 뒤 명시적으로 적용할 수 있도록 개선합니다. 실패 안내는 확인된 원인에 따라 구분합니다.

## 1.3.33 - 2026-11-04

- `@dutying/app` (patch): 자동채우기 완료 후 다음 동작과 충돌 복구 흐름을 개선하고, AI 도메인의 네이버 소유 확인 파일을 제공합니다.

## 1.3.32 - 2026-11-03

- `@dutying/app` (patch): 개인 소셜 계정으로 기존 근무표를 미리 확인한 뒤 가져오는 페이지와 파일 가져오기를 추가하고, 직접 접속과 로그인 복귀 경로를 보완합니다.

## 1.3.31 - 2026-11-03

- `@dutying/app` (patch), `@dutying/docs` (patch): 자동채우기 충돌 조건은 명시적으로 동의한 경우에만 이번 표에 허용하고, 검색 메타데이터와 공개 이용 가이드를 개선합니다.
- `@dutying/app` (patch): 자동채우기 중 조절 입력 안내를 숨기고 진행 상태를 간결하게 표시해요. 조절 예시는 접어 볼 수 있는 도움말로 정리하고 배정·횟수·연속 근무·휴무·인원·동료 조합 예시를 추가했어요.

## 1.3.30 - 2026-11-02

- `@dutying/app` (patch): 카카오톡 친구·모임 초대 미리보기의 이미지·제목·설명을 링크 언어에 맞춰 6개 언어로 제공합니다.

## 1.3.29 - 2026-11-02

- `@dutying/app` (patch): 친구·모임 초대 웹페이지에 URL 언어를 우선 적용하고 6개 언어의 안내와 홈 링크를 제공합니다.

## 1.3.28 - 2026-11-01

- `@dutying/app` (patch): 현재 표에 적용된 자동완성 결과에서 불필요한 '표 직접 수정하기' 버튼을 숨깁니다.
- `@dutying/app` (patch): 자동채우기와 근무표 수정 안내를 익숙한 용어와 같은 말투로 정리하고, 요청 확인·다시 계산·목록 불러오기 버튼을 구분합니다.
- `@dutying/app` (patch): 저장된 오류 기록에서도 원래 요청을 다시 확인할 수 있도록 복구 버튼을 제공합니다. 미해결 오류 아래에 근무표 확정 버튼만 나타나던 흐름을 수정합니다.
- `@dutying/app` (patch): 근무표 히스토리를 불러와도 대화 기록을 유지하고 저장된 결과를 다시 적용할 수 있습니다. 준비 중 만료된 요청은 원문을 보존한 채 재확인하도록 안내합니다.

## 1.3.27 - 2026-10-29

- `@dutying/app` (patch): 근무 만들기에서 오른쪽 AI 대화창을 열어도 근무 배지가 캘린더 폭에 맞춰 줄어들어 제약조건 위반 테두리를 가리지 않도록 수정합니다.
- `@dutying/app` (patch): Plus 구독 시작 버튼과 금액 확인·이메일 인증·카드 등록 절차를 명확히 하고, 가입 전 불필요한 관리 항목을 정리합니다.
- `@dutying/app` (patch): 병원·개인 관리공간과 병동 생성·연결 동선을 통합하고 병원 최고 관리자의 소속 병동 접근을 지원합니다. 기존 계약 가격을 유지하면서 토스 정기결제와 인증 갱신 후 복귀 처리를 보완합니다.
- `@dutying/app` (patch): 자동채우기 조건 충돌의 상세와 해결 선택지를 대화 안에 표시하고, 조건 확인 후 다시 채우기와 요청 수정으로 이어집니다. 실패 상태에서는 대화의 근무표 확정 버튼을 숨깁니다.

수정 요청 입력 중에도 자동채우기 준비로 전환할 수 있으며, 미전송 문장을 유지합니다.

- `@dutying/app` (patch): AI 대화의 첫 안내와 다시 채우기 안내에도 메시지 시각이 표시되도록 보완합니다.
- `@dutying/app` (patch): AI 대화의 메시지 발송 날짜·시각을 표시하고, 기능 변경 전의 브라우저 대화 기록을 초기화합니다.
- `@dutying/app` (patch): 새 형식의 자동채우기 검토 결과에서도 조건 확인 후 다시 채우기로 이어지고, 적용하지 않은 결과를 수정 완료로 표시하지 않도록 보완합니다.
- `@dutying/app` (patch): 카드 등록·변경 전 이메일 재인증을 제거하고 로그인·결제 권한·약관 동의와 첫 결제 확인은 유지합니다. 회원가입과 최고 관리자 인계 등 다른 인증은 기존 절차를 유지합니다.
- `@dutying/app` (patch): 휴무일 계산 예시 바로 위에서 월을 넘겨 다음 달과 이후 달의 예상 휴무일을 확인할 수 있도록 개선합니다. 월 이동은 저장된 휴무 정책을 변경하지 않습니다.
- `@dutying/app` (patch): 연차 차감 설정과 간호사 휴무 자동 배정, 휴무 목표 및 신청 인원 제한 화면을 개선합니다. 근무표 배지와 긴 간호사 이름의 가독성을 높이고 기존 API와 저장 형식은 유지합니다.

## 1.3.26 - 2026-10-27

- `@dutying/app` (patch): 자동채우기 실패 후 고정 근무를 다시 확인하고 재실행할 수 있도록 대화를 이어줍니다. 입력한 근무 전체 고정과 근무 조건 확인을 구분해 안내합니다.
- `@dutying/app` (patch): 자동채우기 준비와 실패 대화를 같은 근무표에 다시 들어왔을 때 이어서 볼 수 있도록 개선했습니다. 고정·신청근무·AI 변경 범위를 보여주고, 표에서 고정을 편집한 뒤 확인 단계로 돌아올 수 있습니다. 조건 설정으로 이동하거나 대화를 닫아도 고정 선택을 유지하며, 모바일과 키보드 조작을 개선했습니다.
- `@dutying/app` (patch): 같은 근무표의 AI 사이드바를 다시 열거나 새로고침해도 대화 내용과 작성 중인 요청, 수정 대상, 읽던 위치를 유지합니다. 복원 시 시작 안내를 반복하지 않으며, 과거 오류는 대화에 남기고 진행 상태는 현재 처리 결과에 맞춰 갱신합니다.
- `@dutying/app` (patch): 개인별 월 OFF·연차 목표를 공통 제약조건 편집기로 통합했습니다. 적용 월과 목표를 같은 화면에서 수정하고, 검증된 충돌의 우선순위 후보는 명시적으로 동의한 뒤 적용합니다. 설정 저장·취소 후 같은 대화와 초안을 유지합니다.

## 1.3.25 - 2026-10-26

- `@dutying/app` (patch): 고정 배정과 연속 근무 제한에 따른 인원 부족 근거를 보여주고 관련 근무표 칸으로 이동합니다.

## 1.3.24 - 2026-10-26

- `@dutying/app` (patch): 개인별 OFF·연차 목표와 요청이 충돌할 때 대상과 목표·가능 일수를 함께 안내합니다.

## 1.3.23 - 2026-10-26

- `@dutying/app` (patch): 근무자 확인의 가능 근무에서 OFF·연차·기타휴무를 제외해 개인별 휴무 정책과 구분합니다.

## 1.3.22 - 2026-10-25

- `@dutying/app` (patch): 연차 유형이 없을 때 입력할 수 없는 이유와 다음 설정 위치를 안내합니다.

## 1.3.21 - 2026-10-24

- `@dutying/app` (patch), `@dutying/domain` (patch): 가능 근무에서 휴무 유형을 분리하고 개인별 월 OFF 목표와 연차 배정 일수를 관리합니다. 기존 근무표와 휴무 설정은 보존합니다.

## 1.3.20 - 2026-10-24

- `@dutying/app` (patch): 자동완성·조절 실패 안내를 문장별 목록으로 표시해 원인과 다음 행동을 읽기 쉽게 개선했습니다.

## 1.3.19 - 2026-10-24

- `@dutying/app` (patch): 조건 편집 중 서로 맞지 않는 월 최소·최대 근무 횟수를 함께 안내하고 해당 조건으로 이동할 수 있도록 개선했습니다.

## 1.3.18 - 2026-10-24

- `@dutying/app` (patch): 여러 근무 조건 충돌의 대상과 근거를 함께 표시하고 검증된 수정안을 선택할 수 있도록 안내합니다.

## 1.3.17 - 2026-10-23

- `@dutying/api` (patch), `@dutying/app` (patch): 월 휴무와 근무 인원 상한의 충돌을 구체적인 횟수로 설명하고 검증된 수정 제안과 다음 선택을 안내합니다.

## 1.3.16 - 2026-10-23

- `@dutying/app` (patch), `@dutying/domain` (patch): 전화번호를 입력하지 않은 병동 연동 신청도 대기 목록에서 확인하고 팀에 추가할 수 있도록 수정했어요.

## 1.3.15 - 2026-10-23

- `@dutying/api` (patch), `@dutying/app` (patch): 자동채우기·조절에서 인원 조건이 충돌하면 날짜·근무·인원수를 안내하고 요청 변경 또는 설정 수정으로 이어집니다. 일본어 안내의 줄바꿈과 반복 설명도 개선합니다.

## 1.3.14 - 2026-10-23

- `@dutying/app` (patch): 자동채우기 채팅 시트에 일본어 안내, 요청 예시, 조건 검토, 결과 비교 및 피드백 문구를 추가합니다.

## 1.3.13 - 2026-10-23

- `@dutying/app` (patch): 자동완성·조절의 충돌 제안에서 요청 변경 후 다른 선택, 적용 진행 표시, 실패 재시도와 만료 안내를 개선합니다.
- `@dutying/app` (patch): AI가 만든 결과의 검사 실패를 사용자 조건 충돌과 구분해 안내하고, 조건 수정 대신 다시 시도할 수 있도록 합니다.

## 1.3.12 - 2026-10-23

- `@dutying/app` (patch): 자동완성 결과 적용 후 만족도와 선택 의견을 보낼 수 있습니다.
- `@dutying/app` (patch): 요청 확인 화면에서 현재 근무표 전체·저장된 그룹·지정 간호사의 실제 적용 대상을 인원과 이름으로 표시합니다.

## 1.3.11 - 2026-10-23

- `@dutying/api` (patch), `@dutying/app` (patch): 자동완성과 조절에서 이해한 요청과 충돌 이유를 설명하고, 설정 수정·검증된 제안 적용·요청 변경 중 진행 방법을 선택합니다.

## 1.3.10 - 2026-10-22

- `@dutying/api` (patch), `@dutying/app` (patch): 자동채우기 실패 이유와 수정할 조건을 안내하고, 충돌하는 조건을 확인한 뒤 이번 결과에만 예외 적용 여부를 선택할 수 있습니다.

## 1.3.9 - 2026-10-21

- `@dutying/api` (patch), `@dutying/app` (patch): 휴무 계산 월 이동과 일반 근무자 고정 휴무 요청을 지원하고, 필수 규칙을 위반한 AI 근무표가 적용되지 않도록 차단합니다.

## 1.3.8 - 2026-10-20

- `@dutying/app` (patch): 기존 근무표를 수정하는 자동채우기에서도 계산 중 로딩 모달을 표시합니다. 오른쪽 대화창을 유지하고 성공·실패 결과가 도착하면 모달을 닫습니다.

## 1.3.7 - 2026-10-20

- `@dutying/app` (patch): 자연어 조절 조건의 필수·권장 선택을 복구하고, 카탈로그 규칙과 연속 근무일을 정확히 표시합니다. 저장하지 않은 조건 변경이나 설명이 없는 규칙은 실행을 막습니다.
- `@dutying/app` (patch): 공개 Plus 요금 응답의 금액·통화 검증과 요금제 준비 상태 안내를 운영 버전에 반영합니다.

## 1.3.6 - 2026-10-19

- `@dutying/app` (patch): 자동채우기 대화와 진행·결과 화면을 정리하고, 제약조건 편집과 결과 의견 작성을 모달로 제공합니다. 이전 결과의 미리보기와 변경 비교, 조건 삭제 및 실행 준비 이후 계획 갱신을 안전하게 연결합니다.

## 1.3.5 - 2026-10-18

- `@dutying/app` (patch): Show independent plan restriction states and distinguish unrestricted AI use from exhausted allowance.

## 1.3.4 - 2026-10-18

- `@dutying/app` (patch): Separate billing access from existing ward plan limits while preserving older-server behavior.

## 1.3.3 - 2026-10-18

- `@dutying/api` (patch), `@dutying/app` (patch): 휴무가 허용되지 않은 간호사의 이름과 구성원 설정 확인 방법을 안내하고, 작성 중인 표를 유지한 채 설정을 새 탭에서 열 수 있습니다.
- `@dutying/app` (patch): 새 결과 의견을 작성할 때 이전 신고 접수 안내를 지워 아직 보내지 않은 의견과 구분하고, 과거 계산 완료를 현재 표 반영과 구분합니다.
- `@dutying/app` (patch): 근무자 이름의 입력 오류를 저장 전에 안내하고, 기본정보 저장이 거절되면 가능근무 변경도 보내지 않도록 수정했습니다. 기존 이름을 그대로 둔 정보 편집은 계속 사용할 수 있습니다.
- `@dutying/app` (patch): 날짜·요일별 개인 배정 제한을 인원수 설정과 분리하고, 저장된 조건도 직원·적용일·근무만 선택하는 문장으로 표시합니다.
- `@dutying/api` (patch), `@dutying/app` (patch): 자동완성·조절 결과의 화면 표시와 표 적용을 운영 기록에 연결합니다.
- `@dutying/app` (patch): 결과 의견 전송 실패 후 새로고침하더라도 같은 탭에서 24시간 안에 같은 내용을 다시 입력하면 세션에 보관한 신고 키를 복구해, 지원하는 서버에서 중복 접수를 방지합니다.
- `@dutying/app` (patch): 자동채우기·조절 결과마다 변경 범위와 의견 대상을 안내하고, 의견 입력과 전송 후 키보드 초점을 보존합니다.

## 1.3.2 - 2026-10-18

- `@dutying/api` (patch), `@dutying/app` (patch): 자동완성·조절 결과의 화면 표시와 표 적용을 운영 기록에 연결합니다.

## 1.3.1 - 2026-10-18

- `@dutying/api` (patch), `@dutying/app` (patch): 휴무가 허용되지 않은 간호사의 이름과 구성원 설정 확인 방법을 안내하고, 작성 중인 표를 유지한 채 설정을 새 탭에서 열 수 있습니다.

## 1.3.0 - 2026-10-17

- `@dutying/app` (patch): AI 근무표 진입 버튼을 통합하고 사이드바 글자·대비와 해석 대기 상태를 개선합니다.
- `@dutying/app` (patch): 근무 유형 설정에서 전각 시간과 일본어 약자를 지원하고, 일본어 변환 중 글자 잘림을 방지합니다. 이미 저장된 전각·반각 약자는 다른 항목을 수정할 때 그대로 유지합니다.
- `@dutying/app` (patch): 경고·확인 모달의 작은 경고 아이콘을 번들에 포함해 추가 이미지 요청을 없애고, 내용 해시가 포함된 정적 자산에 장기 브라우저 캐시를 적용합니다.
- `@dutying/app` (patch): 개인별 월간 근무 횟수와 날짜·요일별 근무 제외를 설정할 수 있고, 새 횟수 조건은 필수로 적용합니다.
- `@dutying/app` (patch): 기존 근무유형 응답 형식을 지원해 신청근무 접수 화면 진입 오류를 수정합니다.
- `@dutying/app` (patch): 신청근무 접수설정 모달의 좌우 여백과 저장 버튼 정렬을 맞췄습니다.
- `@dutying/api` (minor), `@dutying/app` (minor): 신청근무 접수에 근무팀·그룹별 하루 신청 인원 제한 설정을 추가합니다. 기존 접수 기간 설정을 유지하며, OFF를 기본 근무유형으로 표시하고 다른 근무유형도 추가할 수 있습니다.

## 1.2.5 - 2026-10-15

- `@dutying/app` (patch): 개인별 월간 근무 횟수와 날짜·요일별 근무 제외를 설정할 수 있고, 새 횟수 조건은 필수로 적용합니다.

## 1.2.4 - 2026-10-15

- `@dutying/app` (patch), `@dutying/domain` (patch): 확정한 전달 근무를 다음 달에 자동 연결하고 읽기 전용으로 보호합니다. 재확정 시 최신 전달 근무를 반영하면서 작성 중인 이번 달 근무와 고정값을 유지하며, 구 API 응답과 기존 저장 데이터의 호환성을 유지합니다.

## 1.2.3 - 2026-10-15

- `@dutying/app` (patch): 경고·확인 모달의 작은 경고 아이콘을 번들에 포함해 추가 이미지 요청을 없애고, 내용 해시가 포함된 정적 자산에 장기 브라우저 캐시를 적용합니다.

## 1.2.2 - 2026-10-14

- `@dutying/app` (patch): 모든 교대제의 온보딩에 연차 근무유형을 필수로 설정합니다. 기존 임시 저장·업로드 자료에 연차를 안전하게 보충하고, 마지막 연차의 삭제·비활성화·분류 변경을 방지합니다.

## 1.2.1 - 2026-10-04

- `@dutying/app` (patch): 한국 서비스 지역에서만 병원명 자동완성을 표시하고, 해외에서는 병원명을 직접 입력하도록 변경합니다.

## 1.2.0 - 2026-09-22

- `@dutying/app` (minor): 랜딩 페이지를 사전 렌더링하고 다국어 모바일 이미지와 미리보기를 개선합니다. 근무표 생성·조정 흐름, 병동 설정, 프로필 및 간호사 관리 화면을 업데이트합니다.
- `@dutying/api` (patch), `@dutying/app` (patch): 온보딩 제약 후보의 확인 상태와 원본 강도 권고를 서버에 전달해, 확인 전 안전 규칙이 HARD로 저장되지 않도록 개선합니다.

## 1.1.0 - 2026-09-12

- `@dutying/config` (minor), `@dutying/docs` (minor): 공용 설정 패키지와 docs 워크스페이스를 초기 분리합니다.
- `@dutying/app` (minor): 근무표 확인 및 편집을 위한 duty 페이지를 추가하고 관련 편집 흐름을 개선합니다.
- `@dutying/app` (patch): 문의하기가 웹에서 선택한 6개 언어를 채널톡에 전달하고 페이지 안에서 상담창을 열도록 개선합니다.
- `@dutying/app` (patch): 근무가 없는 칸에 남아 있던 고정 표시를 떼어 냅니다. 옛 버전을 불러온 뒤 자동완성이 그 달 전체를 실패하던 문제를 고칩니다.
- `@dutying/app` (patch): 자동완성 조절 칩을 dev·로컬에서 기본으로 켭니다. 운영 API 뒤에서는 그대로 감춰집니다.
- `@dutying/app` (patch): Apply the website language before opening Channel Talk for returning visitors.
- `@dutying/app` (minor): 센트리 추적 추가

## 1.0.2 - 2026-08-27

- `@dutying/app` (patch), `@dutying/landing` (patch): Localize AI web landing and login assets, and add legal pages for the landing site.
