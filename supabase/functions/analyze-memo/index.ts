// Supabase Edge Function: 업무메모 → 업무 목록 분석 (Anthropic API 호출은 서버에서만 수행)
// 배포/설정: supabase/functions/analyze-memo/README.md 참고. verify_jwt 기본값(true)을 유지해 로그인한 사용자만 호출할 수 있다.
// 이 파일은 Deno 런타임용이며 앱 번들에 포함되지 않는다.
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Response | Promise<Response>): void };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const STATUSES = ['미착수', '진행중', '회신대기', '검수필요', '완료'];
const TOOL = {
  name: 'register_tasks',
  description: '업무메모에서 추출한 실제 수행 업무 목록을 등록한다.',
  input_schema: {
    type: 'object',
    properties: {
      tasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: '간결한 명사형 업무명' },
            project: { type: ['string', 'null'], description: '등록된 프로젝트 이름 중 하나. 맞는 것이 없으면 null' },
            status: { type: 'string', enum: STATUSES },
            owner: { type: 'string' }, collaborators: { type: 'string' },
            dueDate: { type: 'string', description: 'YYYY-MM-DD, 원문에 근거가 있을 때만' },
            nextCheckDate: { type: 'string', description: 'YYYY-MM-DD, 원문에 근거가 있을 때만' },
            needsReview: { type: 'boolean' }, evidence: { type: 'string', description: '근거가 된 원문 일부' },
          },
          required: ['title', 'status'],
        },
      },
    },
    required: ['tasks'],
  },
};

const system = (today: string, projects: string[]) => `당신은 한국어 업무메모를 분석해 "실제로 수행해야 하는 업무"를 추출하는 도우미입니다.
- 줄바꿈·마침표가 아니라 문맥과 실제 행동 기준으로 업무를 나누고, 업무명은 간결한 명사형으로 씁니다.
- 단순 참고사항·잡담은 업무로 만들지 않습니다.
- 이미 끝낸 일은 "완료", 다른 사람에게 요청하고 답을 기다리면 "회신대기", 결과물·수정사항을 확인해야 하면 "검수필요", 아직 시작 전이면 "미착수", 하는 중이면 "진행중".
- 개발팀 등에 요청을 전달한 것은 수행한 일이지만, 그 결과를 확인하는 후속 업무는 완료로 표시하지 않습니다.
- project는 아래 등록된 프로젝트 이름 중에서만 고르고, 맞는 것이 없으면 null. 새 프로젝트를 만들지 않습니다.
- 담당자·협업자·마감일·확인일은 원문에 근거가 있을 때만 채웁니다. 원문에 없는 업무·일정·담당자·완료 여부를 만들지 않습니다. 불확실하면 needsReview=true.
- 오늘 날짜: ${today}
등록된 프로젝트:
${projects.length ? projects.map((p) => `- ${p}`).join('\n') : '- (없음)'}`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ error: 'ai_not_configured' }, 503);

  let body: { text?: unknown; projects?: unknown; today?: unknown };
  try { body = (await req.json()) as typeof body; } catch { return json({ error: 'bad_request' }, 400); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 20000) return json({ error: 'bad_text' }, 400);
  const projects = Array.isArray(body.projects) ? body.projects.filter((p): p is string => typeof p === 'string').slice(0, 100).map((p) => p.slice(0, 80)) : [];
  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);

  const upstream = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5',
      max_tokens: 2000,
      system: system(today, projects),
      tools: [TOOL],
      tool_choice: { type: 'tool', name: TOOL.name },
      messages: [{ role: 'user', content: `[업무메모]\n${text}` }],
    }),
  });
  if (!upstream.ok) return json({ error: 'upstream_error', status: upstream.status }, 502);
  const result = (await upstream.json()) as { content?: { type: string; input?: { tasks?: unknown[] } }[] };
  const block = (result.content ?? []).find((b) => b.type === 'tool_use');
  if (!block?.input) return json({ error: 'bad_response' }, 502);
  return json({ tasks: block.input.tasks ?? [] });
});
