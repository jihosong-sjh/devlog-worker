/**
 * 커밋 요약 생성기
 * 수집된 커밋을 프로젝트별/카테고리별로 정리합니다.
 */

// 커밋 메시지에서 카테고리 추출
const COMMIT_TYPES = {
  'feat': '기능 추가',
  'fix': '버그 수정',
  'docs': '문서',
  'style': '스타일',
  'refactor': '리팩터링',
  'test': '테스트',
  'chore': '설정/기타',
  'perf': '성능 개선',
  'ci': 'CI/CD',
  'build': '빌드',
  'hotfix': '긴급 수정',
};

function categorizeCommit(message) {
  const lower = message.toLowerCase();

  // Conventional Commits 패턴: feat: xxx, fix(scope): xxx
  const match = lower.match(/^(\w+)(\(.+?\))?[!]?:\s/);
  if (match && COMMIT_TYPES[match[1]]) {
    return match[1];
  }

  // 한국어 패턴 감지
  if (lower.includes('추가') || lower.includes('구현') || lower.includes('생성')) return 'feat';
  if (lower.includes('수정') || lower.includes('fix') || lower.includes('버그')) return 'fix';
  if (lower.includes('문서') || lower.includes('doc') || lower.includes('readme')) return 'docs';
  if (lower.includes('리팩') || lower.includes('refactor') || lower.includes('정리')) return 'refactor';
  if (lower.includes('테스트') || lower.includes('test')) return 'test';
  if (lower.includes('성능') || lower.includes('최적화') || lower.includes('perf')) return 'perf';
  if (lower.includes('설정') || lower.includes('config') || lower.includes('배포')) return 'chore';

  return 'chore';
}

/**
 * 수집된 커밋 데이터를 일일 요약으로 변환
 */
export function generateDailySummary(repoResults, dateStr) {
  let totalCommits = 0;
  const projects = [];
  const allCategories = {};

  for (const { label, commits } of repoResults) {
    totalCommits += commits.length;

    const categorized = {};
    for (const commit of commits) {
      const type = categorizeCommit(commit.message);
      if (!categorized[type]) categorized[type] = [];
      categorized[type].push(commit);

      allCategories[type] = (allCategories[type] || 0) + 1;
    }

    projects.push({
      label,
      commitCount: commits.length,
      commits,
      categorized,
    });
  }

  // 가장 활발한 카테고리 정렬
  const topCategories = Object.entries(allCategories)
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({ type, label: COMMIT_TYPES[type] || type, count }));

  return {
    date: dateStr,
    totalCommits,
    projects,
    topCategories,
    hasActivity: totalCommits > 0,
  };
}

/**
 * 요약을 텔레그램 메시지 형식으로 변환
 */
export function formatTelegramMessage(summary) {
  if (!summary.hasActivity) {
    return `📅 <b>${summary.date} 개발일지</b>\n\n😴 오늘은 커밋 내역이 없습니다.`;
  }

  const lines = [
    `📅 <b>${summary.date} 개발일지</b>`,
    ``,
    `📊 총 <b>${summary.totalCommits}건</b> 커밋`,
    ``,
  ];

  // 카테고리 요약
  if (summary.topCategories.length > 0) {
    const cats = summary.topCategories.map(c => `${c.label}(${c.count})`).join(' / ');
    lines.push(`🏷️ ${cats}`);
    lines.push('');
  }

  // 프로젝트별 상세
  for (const project of summary.projects) {
    lines.push(`<b>📦 ${project.label}</b> (${project.commitCount}건)`);

    for (const commit of project.commits) {
      const msg = commit.message.length > 60
        ? commit.message.substring(0, 57) + '...'
        : commit.message;
      lines.push(`  • <code>${commit.sha}</code> ${msg}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * 요약을 Notion 페이지 블록으로 변환
 */
export function generateNotionBlocks(summary) {
  const blocks = [];

  if (!summary.hasActivity) {
    blocks.push({
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [{ type: 'text', text: { content: '오늘은 커밋 내역이 없습니다.' } }],
      },
    });
    return blocks;
  }

  // 카테고리 요약
  blocks.push({
    object: 'block',
    type: 'callout',
    callout: {
      icon: { type: 'emoji', emoji: '📊' },
      rich_text: [{
        type: 'text',
        text: {
          content: `총 ${summary.totalCommits}건 커밋 | ${summary.topCategories.map(c => `${c.label}(${c.count})`).join(', ')}`,
        },
      }],
    },
  });

  // 프로젝트별 상세
  for (const project of summary.projects) {
    // 프로젝트 제목
    blocks.push({
      object: 'block',
      type: 'heading_2',
      heading_2: {
        rich_text: [{ type: 'text', text: { content: `${project.label} (${project.commitCount}건)` } }],
      },
    });

    // 카테고리별 커밋 목록
    for (const [type, commits] of Object.entries(project.categorized)) {
      const typeLabel = COMMIT_TYPES[type] || type;

      blocks.push({
        object: 'block',
        type: 'heading_3',
        heading_3: {
          rich_text: [{ type: 'text', text: { content: typeLabel } }],
        },
      });

      for (const commit of commits) {
        blocks.push({
          object: 'block',
          type: 'bulleted_list_item',
          bulleted_list_item: {
            rich_text: [
              {
                type: 'text',
                text: { content: `${commit.sha} `, link: commit.url ? { url: commit.url } : null },
                annotations: { code: true },
              },
              {
                type: 'text',
                text: { content: commit.message },
              },
            ],
          },
        });
      }
    }

    // 구분선
    blocks.push({ object: 'block', type: 'divider', divider: {} });
  }

  return blocks;
}
