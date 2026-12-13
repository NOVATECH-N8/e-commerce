function extractIssueKey(branchName, prTitle, projectKey = 'SCRUM') {
  const keyPrefix = String(projectKey || 'SCRUM').replace(/[^A-Za-z0-9]/g, '');
  const regex = new RegExp(`\\b(${keyPrefix}-\\d+)\\b`, 'i');
  for (const source of [branchName, prTitle]) {
    if (!source) continue;
    const match = String(source).match(regex);
    if (match) return match[1].toUpperCase();
  }
  return null;
}

function buildAdfPrComment(pr, eventState) {
  const statusLabel = eventState === 'MERGED' ? 'Đã Merge Pull Request' : 'Đã mở Pull Request';
  const branch = pr.head?.ref || '';
  const author = pr.user?.login || 'unknown';
  const prUrl = pr.html_url || '';

  return {
    body: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: `[GitHub] ${statusLabel} #${pr.number}: `, marks: [{ type: 'strong' }] },
            { type: 'text', text: pr.title || '' }
          ]
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: `Nhánh: ${branch} | Tác giả: ${author} | Liên kết: ` },
            {
              type: 'text',
              text: prUrl,
              marks: [{ type: 'link', attrs: { href: prUrl } }]
            }
          ]
        }
      ]
    }
  };
}

function buildJiraPrComments(pullRequests, existingIssueKeysSet, sentKeysSet, projectKey = 'SCRUM') {
  const existingKeys = existingIssueKeysSet instanceof Set ? existingIssueKeysSet : new Set(existingIssueKeysSet || []);
  const sentKeys = sentKeysSet instanceof Set ? sentKeysSet : new Set(sentKeysSet || []);
  const actions = [];

  for (const pr of pullRequests || []) {
    if (!pr || !pr.number) continue;
    const issueKey = extractIssueKey(pr.head?.ref, pr.title, projectKey);
    if (!issueKey || !existingKeys.has(issueKey)) continue;

    const eventState = pr.merged_at ? 'MERGED' : pr.state === 'open' ? 'OPENED' : null;
    if (!eventState) continue;

    const notificationKey = `GH_PR#${pr.number}|${eventState}|${issueKey}`;
    if (sentKeys.has(notificationKey)) continue;
    sentKeys.add(notificationKey);

    actions.push({
      issueKey,
      prNumber: pr.number,
      eventState,
      notificationKey,
      prUrl: pr.html_url || '',
      commentBody: buildAdfPrComment(pr, eventState)
    });
  }

  return actions;
}

module.exports = {
  extractIssueKey,
  buildJiraPrComments
};

