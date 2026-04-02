/**
 * Notion API 모듈 - 개발 업무일지 저장/조회
 */

const NOTION_API_URL = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

function getHeaders(apiKey) {
  return {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'Notion-Version': NOTION_VERSION,
  };
}

/**
 * 일일 업무일지 페이지를 Notion에 생성
 */
export async function createDailyLog(env, summary, blocks) {
  const { date, totalCommits, projects, topCategories } = summary;

  // 프로젝트 목록
  const projectNames = projects.map(p => p.label);

  // 카테고리 목록
  const categoryNames = topCategories.map(c => c.label);

  // 제목 생성
  const title = totalCommits > 0
    ? `${date} | ${totalCommits}건 | ${projectNames.join(', ')}`
    : `${date} | 활동 없음`;

  // 페이지 생성 (속성 + 블록 내용)
  const response = await fetch(`${NOTION_API_URL}/pages`, {
    method: 'POST',
    headers: getHeaders(env.NOTION_API_KEY),
    body: JSON.stringify({
      parent: { database_id: env.NOTION_DEVLOG_DB_ID },
      properties: {
        '날짜': {
          date: { start: date },
        },
        '커밋수': {
          number: totalCommits,
        },
        '프로젝트': {
          multi_select: projectNames.map(name => ({ name })),
        },
        '카테고리': {
          multi_select: categoryNames.map(name => ({ name })),
        },
      },
      // 기본 제목 속성 (Name/이름)
      icon: { type: 'emoji', emoji: totalCommits > 0 ? '📝' : '😴' },
      children: blocks,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Notion API error: ${response.status} - ${error}`);
  }

  return response.json();
}

/**
 * 해당 날짜의 일지가 이미 존재하는지 확인
 */
export async function findExistingLog(env, dateStr) {
  const response = await fetch(`${NOTION_API_URL}/databases/${env.NOTION_DEVLOG_DB_ID}/query`, {
    method: 'POST',
    headers: getHeaders(env.NOTION_API_KEY),
    body: JSON.stringify({
      filter: {
        property: '날짜',
        date: { equals: dateStr },
      },
      page_size: 1,
    }),
  });

  if (!response.ok) return null;

  const result = await response.json();
  return result.results.length > 0 ? result.results[0] : null;
}

/**
 * 기존 페이지 업데이트 (속성만 - 블록은 append)
 */
export async function updateDailyLog(env, pageId, summary, blocks) {
  const { totalCommits, projects, topCategories } = summary;

  // 속성 업데이트
  await fetch(`${NOTION_API_URL}/pages/${pageId}`, {
    method: 'PATCH',
    headers: getHeaders(env.NOTION_API_KEY),
    body: JSON.stringify({
      properties: {
        '커밋수': { number: totalCommits },
        '프로젝트': { multi_select: projects.map(p => ({ name: p.label })) },
        '카테고리': { multi_select: topCategories.map(c => ({ name: c.label })) },
      },
      icon: { type: 'emoji', emoji: totalCommits > 0 ? '📝' : '😴' },
    }),
  });

  // 기존 블록 삭제 후 새 블록 추가
  // 먼저 기존 자식 블록 조회
  const childrenRes = await fetch(`${NOTION_API_URL}/blocks/${pageId}/children?page_size=100`, {
    headers: getHeaders(env.NOTION_API_KEY),
  });

  if (childrenRes.ok) {
    const children = await childrenRes.json();
    // 기존 블록 삭제
    for (const block of children.results) {
      await fetch(`${NOTION_API_URL}/blocks/${block.id}`, {
        method: 'DELETE',
        headers: getHeaders(env.NOTION_API_KEY),
      });
    }
  }

  // 새 블록 추가
  if (blocks.length > 0) {
    await fetch(`${NOTION_API_URL}/blocks/${pageId}/children`, {
      method: 'PATCH',
      headers: getHeaders(env.NOTION_API_KEY),
      body: JSON.stringify({ children: blocks }),
    });
  }
}

/**
 * 일일 업무일지 저장 (생성 또는 업데이트)
 */
export async function saveDailyLog(env, summary, blocks) {
  const existing = await findExistingLog(env, summary.date);

  if (existing) {
    await updateDailyLog(env, existing.id, summary, blocks);
    return { action: 'updated', pageId: existing.id };
  } else {
    const page = await createDailyLog(env, summary, blocks);
    return { action: 'created', pageId: page.id };
  }
}
