/**
 * GitHub API 모듈
 * Private repo 커밋 내역을 수집합니다.
 */

const GITHUB_API = 'https://api.github.com';

// 추적할 레포지토리 목록
const REPOS = [
  { owner: 'jmsolution350-MR', repo: 'MomNote', label: 'MomNote' },
  { owner: 'jmsolution350-MR', repo: 'momnote-v2', label: 'momnote-v2' },
  { owner: 'jmsolution350-MR', repo: 'ultraSound-release-temp', label: 'ultraSound' },
];

function getHeaders(token) {
  return {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'devlog-worker',
  };
}

/**
 * 특정 날짜의 커밋 내역을 가져옵니다 (KST 기준 하루)
 */
async function fetchCommitsForDate(token, owner, repo, dateStr) {
  // dateStr = "2026-04-02" (KST 기준)
  // KST 00:00 ~ 23:59:59 를 UTC로 변환 (KST = UTC+9)
  const since = `${dateStr}T00:00:00+09:00`;
  const until = `${dateStr}T23:59:59+09:00`;

  const url = `${GITHUB_API}/repos/${owner}/${repo}/commits?since=${since}&until=${until}&per_page=100`;

  const response = await fetch(url, { headers: getHeaders(token) });

  if (response.status === 409) {
    // Empty repository
    return [];
  }

  if (!response.ok) {
    const error = await response.text();
    console.error(`GitHub API error for ${owner}/${repo}: ${response.status} - ${error}`);
    return [];
  }

  const commits = await response.json();

  return commits.map(c => ({
    sha: c.sha.substring(0, 7),
    message: c.commit.message.split('\n')[0], // 첫 줄만
    fullMessage: c.commit.message,
    author: c.commit.author.name,
    date: c.commit.author.date,
    url: c.html_url,
  }));
}

/**
 * 모든 추적 대상 repo에서 특정 날짜의 커밋을 수집
 */
export async function fetchAllCommits(token, dateStr) {
  const results = [];

  // 병렬로 모든 repo 조회
  const promises = REPOS.map(async ({ owner, repo, label }) => {
    const commits = await fetchCommitsForDate(token, owner, repo, dateStr);
    return { label, owner, repo, commits };
  });

  const repoResults = await Promise.all(promises);

  for (const result of repoResults) {
    if (result.commits.length > 0) {
      results.push(result);
    }
  }

  return results;
}

/**
 * 특정 기간의 커밋을 수집 (주간/월간 통계용)
 */
export async function fetchCommitsRange(token, startDate, endDate) {
  const results = [];

  const promises = REPOS.map(async ({ owner, repo, label }) => {
    const since = `${startDate}T00:00:00+09:00`;
    const until = `${endDate}T23:59:59+09:00`;

    const url = `${GITHUB_API}/repos/${owner}/${repo}/commits?since=${since}&until=${until}&per_page=100`;
    const response = await fetch(url, { headers: getHeaders(token) });

    if (!response.ok) return { label, owner, repo, commits: [] };

    const commits = await response.json();
    return {
      label, owner, repo,
      commits: commits.map(c => ({
        sha: c.sha.substring(0, 7),
        message: c.commit.message.split('\n')[0],
        author: c.commit.author.name,
        date: c.commit.author.date,
      })),
    };
  });

  const repoResults = await Promise.all(promises);

  for (const result of repoResults) {
    if (result.commits.length > 0) {
      results.push(result);
    }
  }

  return results;
}

export { REPOS };
