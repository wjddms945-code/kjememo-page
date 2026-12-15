# analyze-memo (AI 업무 정리)

업무메모 → 업무 목록 분석을 서버에서 수행하는 Edge Function입니다. **AI API Key는 Supabase 비밀값에만 저장**하며 프론트엔드/저장소에는 넣지 않습니다.
전송 범위: 해당 메모 원문 + 프로젝트 이름 목록 + 오늘 날짜. 그 외 업무 데이터는 전송하지 않습니다.

## 설정 (사용자 승인 후 진행 — Anthropic API 사용 요금이 발생합니다)
```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref <기존 프로젝트 ref>
npx.cmd supabase secrets set ANTHROPIC_API_KEY=<키>        # 선택: ANTHROPIC_MODEL=claude-haiku-5-5
npx.cmd supabase functions deploy analyze-memo               # verify_jwt 기본값 유지(로그인 사용자만 호출)
```
배포 전에는 앱이 "AI 업무 정리를 사용하려면 연결 설정이 필요해요."를 표시하고 수동 등록 경로만 제공합니다.
