/**
 * 개발 업무일지 자동화 - Cloudflare Worker
 *
 * - Cron: 매일 밤 9시(KST)에 자동 실행
 * - HTTP: /run 으로 수동 실행 가능
 * - 텔레그램 알림 (선택사항)
 */
import { fetchAllCommits, fetchCommitsRange } from './github.js';
import { generateDailySummary, formatTelegramMessage, generateNotionBlocks } from './summarizer.js';
import { saveDailyLog } from './notion.js';

/**
 * KST 기준 오늘 날짜
 */
function getKSTDate(offsetDays = 0) {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  return kst.toISOString().split('T')[0];
}

/**
 * 텔레그램 메시지 전송
 */
async function sendTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;

  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text,
      parse_mode: 'HTML',
    }),
  });
}

/**
 * 일일 업무일지 생성 메인 로직
 */
async function generateDailyDevlog(env, dateStr) {
  // 1. GitHub에서 커밋 수집
  const repoResults = await fetchAllCommits(env.GITHUB_TOKEN, dateStr);

  // 2. 요약 생성
  const summary = generateDailySummary(repoResults, dateStr);

  // 3. Notion 블록 생성
  const blocks = generateNotionBlocks(summary);

  // 4. Notion에 저장
  const result = await saveDailyLog(env, summary, blocks);

  // 5. 텔레그램 알림
  const telegramMsg = formatTelegramMessage(summary);
  const statusMsg = result.action === 'created' ? '\n\n✅ Notion에 새 일지 생성됨' : '\n\n✅ Notion 일지 업데이트됨';
  await sendTelegram(env, telegramMsg + statusMsg);

  return { summary, result };
}

export default {
  // HTTP 요청 핸들러 (수동 실행용)
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('Devlog Worker OK', { status: 200 });
    }

    // 수동 실행: /run 또는 /run?date=2026-04-01
    if (url.pathname === '/run') {
      try {
        const dateStr = url.searchParams.get('date') || getKSTDate();
        const { summary, result } = await generateDailyDevlog(env, dateStr);

        return new Response(JSON.stringify({
          success: true,
          date: dateStr,
          totalCommits: summary.totalCommits,
          projects: summary.projects.map(p => `${p.label}(${p.commitCount})`),
          action: result.action,
        }, null, 2), {
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        console.error('Error:', err);
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    // 기간 실행: /run-range?start=2026-03-01&end=2026-03-31
    // 과거 데이터를 한번에 채울 때 사용
    if (url.pathname === '/run-range') {
      try {
        const start = url.searchParams.get('start');
        const end = url.searchParams.get('end');
        if (!start || !end) {
          return new Response('start, end 파라미터 필요 (예: /run-range?start=2026-03-01&end=2026-03-31)', { status: 400 });
        }

        const results = [];
        const startDate = new Date(start);
        const endDate = new Date(end);

        for (let d = startDate; d <= endDate; d.setDate(d.getDate() + 1)) {
          const dateStr = d.toISOString().split('T')[0];
          try {
            const { summary, result } = await generateDailyDevlog(env, dateStr);
            results.push({ date: dateStr, commits: summary.totalCommits, action: result.action });
          } catch (err) {
            results.push({ date: dateStr, error: err.message });
          }
        }

        return new Response(JSON.stringify({ success: true, results }, null, 2), {
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response('Not Found. Use /run or /run?date=2026-04-01', { status: 404 });
  },

  // Cron 트리거 핸들러 (매일 자동 실행)
  async scheduled(event, env, ctx) {
    const dateStr = getKSTDate();
    console.log(`Cron triggered for date: ${dateStr}`);

    try {
      const { summary } = await generateDailyDevlog(env, dateStr);
      console.log(`Daily devlog generated: ${summary.totalCommits} commits`);
    } catch (err) {
      console.error('Cron error:', err);
      // 에러 시 텔레그램 알림
      await sendTelegram(env, `❌ 개발일지 자동 생성 실패\n\n${err.message}`);
    }
  },
};
