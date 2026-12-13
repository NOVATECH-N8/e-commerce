const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatJqlDateTimeVN(dateObj) {
  const vn = new Date(dateObj.getTime() + VIETNAM_OFFSET_MS);
  return `${vn.getUTCFullYear()}-${pad2(vn.getUTCMonth() + 1)}-${pad2(vn.getUTCDate())} ${pad2(vn.getUTCHours())}:${pad2(vn.getUTCMinutes())}`;
}

function buildIncrementalJql(projectKey, lastSyncIso, overlapMinutes = 10) {
  const key = (projectKey || 'SCRUM').trim();
  if (!lastSyncIso || !String(lastSyncIso).trim()) {
    return `project = ${key} ORDER BY updated ASC`;
  }
  const parsed = new Date(lastSyncIso);
  if (Number.isNaN(parsed.getTime())) {
    return `project = ${key} ORDER BY updated ASC`;
  }
  const adjusted = new Date(parsed.getTime() - overlapMinutes * 60 * 1000);
  const formatted = formatJqlDateTimeVN(adjusted);
  return `project = ${key} AND updated >= "${formatted}" ORDER BY updated ASC`;
}

function pickSprint(sprintField) {
  if (!Array.isArray(sprintField) || sprintField.length === 0) {
    return { id: '', name: '' };
  }
  const active = sprintField.find((s) => s && String(s.state).toLowerCase() === 'active');
  const chosen = active || sprintField[sprintField.length - 1];
  return {
    id: chosen && chosen.id != null ? String(chosen.id) : '',
    name: chosen && chosen.name ? String(chosen.name) : ''
  };
}

function normalizeJiraIssue(rawIssue, syncedAtIso) {
  if (!rawIssue || !rawIssue.key || !String(rawIssue.key).trim()) {
    return null;
  }
  const fields = rawIssue.fields || {};
  const summary = fields.summary ? String(fields.summary).trim() : '';
  if (!summary) {
    return null;
  }

  const sprint = pickSprint(fields.customfield_10020 || fields.sprint);
  const labels = Array.isArray(fields.labels)
    ? fields.labels.map((l) => String(l).trim()).filter(Boolean).join(',')
    : '';

  return {
    Issue_Key: String(rawIssue.key).trim(),
    Summary: summary,
    Issue_Type: fields.issuetype?.name || '',
    Status: fields.status?.name || '',
    Status_Category: fields.status?.statusCategory?.name || '',
    Assignee_ID: fields.assignee?.accountId || '',
    Assignee_Name: fields.assignee?.displayName || '',
    Labels: labels,
    Priority: fields.priority?.name || '',
    Due_Date: fields.duedate || '',
    Sprint_ID: sprint.id,
    Sprint_Name: sprint.name,
    Parent_Key: fields.parent?.key || '',
    Created_At: fields.created || '',
    Updated_At: fields.updated || '',
    Synced_At: syncedAtIso || new Date().toISOString()
  };
}

module.exports = {
  buildIncrementalJql,
  normalizeJiraIssue
};

