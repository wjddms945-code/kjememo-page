import { getSupabaseClient } from '@/lib/supabase';
import { normalizeSuggestions, type Suggestion } from '@/lib/work-model';

export const AI_FUNCTION_NAME = 'analyze-memo';
export const AI_PRIVACY_NOTE = 'AI 업무 정리를 실행하면 해당 메모 원문과 등록된 프로젝트 이름 목록이 외부 AI(Anthropic)로 전송됩니다. 다른 메모나 업무 데이터는 전송되지 않아요.';

export type AnalysisResult =
  | { ok: true; suggestions: Suggestion[] }
  | { ok: false; reason: 'not_configured' | 'auth' | 'network' | 'bad_response' | 'error'; message: string };

/** 인증된 Supabase Edge Function을 통해서만 AI를 호출한다. API Key는 서버(Edge Function)에만 존재한다. */
export async function requestAnalysis(text: string, projectNames: string[], today: string): Promise<AnalysisResult> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, reason: 'not_configured', message: 'AI 업무 정리를 사용하려면 연결 설정이 필요해요.' };
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) return { ok: false, reason: 'auth', message: '로그인이 필요해요. 동기화에서 Google 로그인 후 다시 시도해주세요.' };
  try {
    const { data, error } = await client.functions.invoke(AI_FUNCTION_NAME, { body: { text, projects: projectNames, today } });
    if (error) {
      const response = (error as { context?: Response }).context;
      const status = response && typeof response.status === 'number' ? response.status : 0;
      if (status === 404) return { ok: false, reason: 'not_configured', message: 'AI 업무 정리를 사용하려면 연결 설정이 필요해요.' };
      if (status === 401 || status === 403) return { ok: false, reason: 'auth', message: '로그인이 만료됐어요. 다시 로그인한 뒤 시도해주세요.' };
      let code = '';
      try { code = ((await response?.clone().json()) as { error?: string })?.error ?? ''; } catch { /* ignore */ }
      if (code === 'ai_not_configured') return { ok: false, reason: 'not_configured', message: 'AI 업무 정리를 사용하려면 연결 설정이 필요해요.' };
      if (!response) return { ok: false, reason: 'network', message: '네트워크 연결을 확인하고 다시 시도해주세요.' };
      return { ok: false, reason: 'error', message: '업무 분석에 실패했어요. 원본 메모는 저장되어 있습니다.' };
    }
    const suggestions = normalizeSuggestions(data);
    if (!data || typeof data !== 'object') return { ok: false, reason: 'bad_response', message: '업무 분석에 실패했어요. 원본 메모는 저장되어 있습니다.' };
    return { ok: true, suggestions };
  } catch {
    return { ok: false, reason: 'network', message: '네트워크 연결을 확인하고 다시 시도해주세요.' };
  }
}

/** AI 미연동 시 사용하는 수동 경로: ChatGPT에 붙여넣을 프롬프트. */
export const buildManualPrompt = (text: string, projectNames: string[], today: string) => `아래 업무메모에서 "실제로 수행해야 하는 업무"를 뽑아 JSON으로만 답해주세요. (설명 문장 없이 JSON만)

규칙:
- 업무명은 간결한 명사형 (예: "수업자료 함께보기 수정 요청사항 반영")
- 한 메모에 여러 업무가 있으면 각각 분리. 단순 참고사항은 제외
- project는 아래 [등록된 프로젝트] 중 하나의 이름만 사용. 맞는 것이 없으면 null (새 프로젝트를 만들지 마세요)
- status는 "미착수" | "진행중" | "회신대기" | "검수필요" | "완료" 중 하나
  · 이미 끝낸 일은 "완료", 다른 사람에게 요청하고 답을 기다리면 "회신대기", 결과물을 확인해야 하면 "검수필요"
  · 요청을 전달한 것과 그 결과를 확인하는 일은 별개의 업무이며, 결과 확인은 완료로 하지 마세요
- owner(담당자), collaborators(협업자), dueDate(마감일), nextCheckDate(다음 확인일, YYYY-MM-DD)는 메모에 근거가 있을 때만 채우고 없으면 생략
- 오늘 날짜: ${today}
- 원문에 없는 업무·일정·담당자·완료 여부를 만들지 마세요. 판단이 어려우면 needsReview를 true로

[등록된 프로젝트]
${projectNames.length ? projectNames.map((n) => `- ${n}`).join('\n') : '- (없음)'}

출력 형식:
{"tasks":[{"title":"","project":null,"status":"미착수","owner":"","collaborators":"","dueDate":"","nextCheckDate":"","needsReview":false,"evidence":"근거가 된 원문 일부"}]}

[업무메모]
${text}`;

export function parseManualResult(text: string): Suggestion[] | null {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const candidates = [trimmed];
  const obj = trimmed.match(/\{[\s\S]*\}/); if (obj) candidates.push(obj[0]);
  const arr = trimmed.match(/\[[\s\S]*\]/); if (arr) candidates.push(arr[0]);
  for (const candidate of candidates) {
    try { const parsed = JSON.parse(candidate) as unknown; const list = normalizeSuggestions(parsed); if (list.length) return list; } catch { /* try next */ }
  }
  return null;
}
