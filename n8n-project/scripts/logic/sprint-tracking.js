function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function summarizeSprintProgress(sprint, issues, todayYmd, jiraBaseUrl = 'https://quanlyduan01.atlassian.net') {
  const baseUrl = String(jiraBaseUrl).replace(/\/$/, '');
  const seenKeys = new Set();
  const uniqueIssues = [];

  for (const raw of issues || []) {
    const key = raw?.key ? String(raw.key).trim() : '';
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueIssues.push(raw);
  }

  let toDo = 0;
  let inProgress = 0;
  let done = 0;
  let blocked = 0;
  let overdue = 0;
  const attentionList = [];

  for (const raw of uniqueIssues) {
    const f = raw.fields || {};
    const statusName = f.status?.name || '';
    const cat = String(f.status?.statusCategory?.name || '').toLowerCase();
    const labels = Array.isArray(f.labels) ? f.labels.map((l) => String(l).trim().toLowerCase()) : [];
    const dueDate = f.duedate ? String(f.duedate).slice(0, 10) : '';

    if (cat === 'done') {
      done += 1;
      continue;
    }

    if (cat === 'in progress') inProgress += 1;
    else toDo += 1;

    const isBlocked = statusName.toLowerCase().includes('blocked') || labels.includes('blocked');
    const isOverdue = Boolean(dueDate && dueDate < todayYmd);

    if (isBlocked) blocked += 1;
    if (isOverdue) overdue += 1;

    if (isBlocked || isOverdue) {
      const reasons = [];
      if (isBlocked) reasons.push('Blocked');
      if (isOverdue) reasons.push(`Quá hạn (${dueDate})`);
      attentionList.push({
        key: raw.key,
        summary: f.summary || '',
        assignee: f.assignee?.displayName || 'Chưa phân công',
        status: statusName,
        reason: reasons.join(', ')
      });
    }
  }

  const total = uniqueIssues.length;
  const completionRate = total > 0 ? Math.round((done / total) * 1000) / 10 : 0;
  const sprintName = sprint?.name || 'Active Sprint';
  const startDate = sprint?.startDate ? String(sprint.startDate).slice(0, 10) : 'N/A';
  const endDate = sprint?.endDate ? String(sprint.endDate).slice(0, 10) : 'N/A';

  const attentionRows =
    attentionList.length > 0
      ? attentionList
          .map(
            (i) => `<tr>
            <td style="padding:8px;border:1px solid #ddd;"><a href="${baseUrl}/browse/${encodeURIComponent(i.key)}" target="_blank"><b>${escapeHtml(i.key)}</b></a></td>
            <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.summary)}</td>
            <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.assignee)}</td>
            <td style="padding:8px;border:1px solid #ddd;color:#d70018;font-weight:600;">${escapeHtml(i.reason)}</td>
          </tr>`
          )
          .join('\n')
      : `<tr><td colspan="4" style="padding:8px;border:1px solid #ddd;color:#2e7d32;">Không có Issue quá hạn hoặc Blocked trong Sprint này.</td></tr>`;

  const htmlBody = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
    <h3 style="margin-bottom:4px;">Báo cáo Tiến độ Sprint: ${escapeHtml(sprintName)}</h3>
    <p style="margin-top:0;color:#555;">Thời gian Sprint: <b>${escapeHtml(startDate)}</b> → <b>${escapeHtml(endDate)}</b> | Cập nhật ngày: <b>${escapeHtml(todayYmd)}</b></p>
    <p><b>Tỷ lệ hoàn thành: ${completionRate}%</b> (${done}/${total} Issues)</p>
    <div style="background:#eee;border-radius:6px;height:14px;width:100%;max-width:520px;overflow:hidden;margin-bottom:14px;">
      <div style="background:#2e7d32;height:14px;width:${Math.min(100, completionRate)}%;"></div>
    </div>
    <table style="border-collapse:collapse;width:100%;max-width:520px;margin-bottom:16px;">
      <tr style="background:#f4f6fa;"><th style="padding:8px;border:1px solid #ddd;">Tổng</th><th style="padding:8px;border:1px solid #ddd;">To Do</th><th style="padding:8px;border:1px solid #ddd;">In Progress</th><th style="padding:8px;border:1px solid #ddd;">Done</th><th style="padding:8px;border:1px solid #ddd;">Blocked</th><th style="padding:8px;border:1px solid #ddd;">Quá hạn</th></tr>
      <tr style="text-align:center;"><td style="padding:8px;border:1px solid #ddd;"><b>${total}</b></td><td style="padding:8px;border:1px solid #ddd;">${toDo}</td><td style="padding:8px;border:1px solid #ddd;">${inProgress}</td><td style="padding:8px;border:1px solid #ddd;color:#2e7d32;"><b>${done}</b></td><td style="padding:8px;border:1px solid #ddd;color:#d70018;">${blocked}</td><td style="padding:8px;border:1px solid #ddd;color:#d70018;">${overdue}</td></tr>
    </table>
    <h4 style="margin-bottom:6px;">Issue cần chú ý (Quá hạn / Blocked)</h4>
    <table style="border-collapse:collapse;width:100%;max-width:760px;">
      <thead><tr style="background:#f4f6fa;text-align:left;"><th style="padding:8px;border:1px solid #ddd;">Issue</th><th style="padding:8px;border:1px solid #ddd;">Công việc</th><th style="padding:8px;border:1px solid #ddd;">Assignee</th><th style="padding:8px;border:1px solid #ddd;">Cảnh báo</th></tr></thead>
      <tbody>${attentionRows}</tbody>
    </table>
    <p style="margin-top:14px;"><a href="${baseUrl}/jira/software/projects/SCRUM/boards/1" target="_blank">Mở Jira Scrum Board</a></p>
  </div>`;

  return {
    sprintName,
    metrics: { total, toDo, inProgress, done, blocked, overdue, completionRate },
    subject: `[Jira SCRUM] Tiến độ ${sprintName}: ${completionRate}% (${done}/${total}) — ${todayYmd}`,
    htmlBody
  };
}

module.exports = {
  summarizeSprintProgress
};

