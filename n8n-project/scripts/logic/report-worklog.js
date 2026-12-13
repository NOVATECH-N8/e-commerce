function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWeeklyProjectReport(issues, todayYmd, jiraBaseUrl = 'https://quanlyduan01.atlassian.net') {
  const baseUrl = String(jiraBaseUrl).replace(/\/$/, '');
  let total = 0;
  let done = 0;
  let inProgress = 0;
  let toDo = 0;
  let overdue = 0;
  const byMember = {};
  const overdueIssues = [];

  for (const issue of issues || []) {
    if (!issue || !issue.Issue_Key) continue;
    total += 1;

    const cat = String(issue.Status_Category || '').toLowerCase();
    const member = issue.Assignee_Name || 'Chưa phân công';
    if (!byMember[member]) {
      byMember[member] = { total: 0, done: 0, inProgress: 0, toDo: 0, overdue: 0 };
    }
    byMember[member].total += 1;

    if (cat === 'done') {
      done += 1;
      byMember[member].done += 1;
    } else {
      if (cat === 'in progress') {
        inProgress += 1;
        byMember[member].inProgress += 1;
      } else {
        toDo += 1;
        byMember[member].toDo += 1;
      }
      const dueYmd = issue.Due_Date ? String(issue.Due_Date).slice(0, 10) : '';
      if (dueYmd && dueYmd < todayYmd) {
        overdue += 1;
        byMember[member].overdue += 1;
        overdueIssues.push(issue);
      }
    }
  }

  const completionRate = total > 0 ? Math.round((done / total) * 1000) / 10 : 0;

  const memberRows = Object.entries(byMember)
    .sort((a, b) => b[1].total - a[1].total)
    .map(
      ([name, s]) =>
        `<tr><td style="padding:8px;border:1px solid #ddd;">${escapeHtml(name)}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;">${s.total}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;color:#2e7d32;"><b>${s.done}</b></td><td style="padding:8px;border:1px solid #ddd;text-align:center;">${s.inProgress}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;">${s.toDo}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;color:#d70018;">${s.overdue}</td></tr>`
    )
    .join('\n');

  const overdueRows =
    overdueIssues.length > 0
      ? overdueIssues
          .slice(0, 20)
          .map(
            (i) =>
              `<li><a href="${baseUrl}/browse/${encodeURIComponent(i.Issue_Key)}" target="_blank"><b>${escapeHtml(i.Issue_Key)}</b></a> — ${escapeHtml(i.Summary)} (${escapeHtml(i.Assignee_Name || 'Chưa giao')}, hạn ${escapeHtml(i.Due_Date)})</li>`
          )
          .join('')
      : '<li style="color:#2e7d32;">Không có Issue quá hạn.</li>';

  const htmlBody = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
    <h3>Báo cáo Tổng hợp Dự án Jira SCRUM — Tuần kết thúc ${escapeHtml(todayYmd)}</h3>
    <p><b>Tổng tiến độ: ${completionRate}%</b> (${done}/${total} Issues hoàn thành)</p>
    <table style="border-collapse:collapse;width:100%;max-width:540px;margin-bottom:16px;">
      <tr style="background:#f4f6fa;"><th style="padding:8px;border:1px solid #ddd;">Tổng</th><th style="padding:8px;border:1px solid #ddd;">Done</th><th style="padding:8px;border:1px solid #ddd;">In Progress</th><th style="padding:8px;border:1px solid #ddd;">To Do</th><th style="padding:8px;border:1px solid #ddd;">Quá hạn</th></tr>
      <tr style="text-align:center;"><td style="padding:8px;border:1px solid #ddd;"><b>${total}</b></td><td style="padding:8px;border:1px solid #ddd;color:#2e7d32;"><b>${done}</b></td><td style="padding:8px;border:1px solid #ddd;">${inProgress}</td><td style="padding:8px;border:1px solid #ddd;">${toDo}</td><td style="padding:8px;border:1px solid #ddd;color:#d70018;"><b>${overdue}</b></td></tr>
    </table>
    <h4>Công việc theo từng thành viên</h4>
    <table style="border-collapse:collapse;width:100%;max-width:680px;margin-bottom:16px;">
      <tr style="background:#f4f6fa;"><th style="padding:8px;border:1px solid #ddd;text-align:left;">Thành viên</th><th style="padding:8px;border:1px solid #ddd;">Tổng</th><th style="padding:8px;border:1px solid #ddd;">Done</th><th style="padding:8px;border:1px solid #ddd;">In Progress</th><th style="padding:8px;border:1px solid #ddd;">To Do</th><th style="padding:8px;border:1px solid #ddd;">Quá hạn</th></tr>
      ${memberRows}
    </table>
    <h4>Vấn đề cần chú ý (Quá hạn)</h4>
    <ul>${overdueRows}</ul>
    <p style="margin-top:14px;">
      <a href="${baseUrl}/jira/software/projects/SCRUM/boards/1" target="_blank">Mở Jira Board</a> |
      <a href="https://docs.google.com/spreadsheets/d/1zuW8drO8P3YxrlUX7UO4D8zky-wjWgFYIdccRc8Hxxw/edit" target="_blank">Mở Google Sheet Kế hoạch</a>
    </p>
  </div>`;

  return {
    metrics: { total, done, inProgress, toDo, overdue, completionRate },
    byMember,
    subject: `[Jira SCRUM] Báo cáo Tổng hợp Dự án (${completionRate}%) — ${todayYmd}`,
    htmlBody
  };
}

function aggregateWorklogs(issuesWithWorklog, todayYmd, jiraBaseUrl = 'https://quanlyduan01.atlassian.net') {
  const baseUrl = String(jiraBaseUrl).replace(/\/$/, '');
  const seenWorklogIds = new Set();
  const byMemberSec = {};
  const byIssueSec = {};
  let totalSec = 0;

  for (const issue of issuesWithWorklog || []) {
    const key = issue?.key;
    if (!key) continue;
    const summary = issue.fields?.summary || '';
    const logs = issue.fields?.worklog?.worklogs || [];

    for (const wl of logs) {
      const id = wl?.id != null ? String(wl.id) : '';
      if (!id || seenWorklogIds.has(id)) continue;
      seenWorklogIds.add(id);

      const sec = Number(wl.timeSpentSeconds || 0);
      if (sec <= 0) continue;

      const member = wl.author?.displayName || 'Unknown';
      totalSec += sec;
      byMemberSec[member] = (byMemberSec[member] || 0) + sec;
      if (!byIssueSec[key]) byIssueSec[key] = { summary, seconds: 0 };
      byIssueSec[key].seconds += sec;
    }
  }

  const toHours = (s) => Math.round((s / 3600) * 100) / 100;
  const totalHours = toHours(totalSec);
  const byMember = {};
  for (const [m, s] of Object.entries(byMemberSec)) byMember[m] = toHours(s);
  const byIssue = {};
  for (const [k, v] of Object.entries(byIssueSec)) byIssue[k] = { summary: v.summary, hours: toHours(v.seconds) };

  const memberRows = Object.entries(byMember)
    .sort((a, b) => b[1] - a[1])
    .map(([m, h]) => `<tr><td style="padding:8px;border:1px solid #ddd;">${escapeHtml(m)}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;"><b>${h} giờ</b></td></tr>`)
    .join('\n');

  const issueRows = Object.entries(byIssue)
    .sort((a, b) => b[1].hours - a[1].hours)
    .map(([k, v]) => `<tr><td style="padding:8px;border:1px solid #ddd;"><a href="${baseUrl}/browse/${encodeURIComponent(k)}" target="_blank"><b>${escapeHtml(k)}</b></a></td><td style="padding:8px;border:1px solid #ddd;">${escapeHtml(v.summary)}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;"><b>${v.hours} giờ</b></td></tr>`)
    .join('\n');

  const htmlBody = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
    <h3>Tổng hợp Thời gian Làm việc (Jira Worklog 7 ngày gần nhất) — ${escapeHtml(todayYmd)}</h3>
    <p><b>Tổng thời lượng ghi nhận: ${totalHours} giờ</b> (${seenWorklogIds.size} lượt Worklog)</p>
    <h4>Theo thành viên</h4>
    <table style="border-collapse:collapse;width:100%;max-width:420px;margin-bottom:16px;">
      <tr style="background:#f4f6fa;"><th style="padding:8px;border:1px solid #ddd;text-align:left;">Thành viên</th><th style="padding:8px;border:1px solid #ddd;">Thời lượng</th></tr>
      ${memberRows || '<tr><td colspan="2" style="padding:8px;border:1px solid #ddd;">Chưa có Worklog nào trong 7 ngày qua.</td></tr>'}
    </table>
    <h4>Theo Issue</h4>
    <table style="border-collapse:collapse;width:100%;max-width:680px;">
      <tr style="background:#f4f6fa;"><th style="padding:8px;border:1px solid #ddd;text-align:left;">Issue</th><th style="padding:8px;border:1px solid #ddd;text-align:left;">Công việc</th><th style="padding:8px;border:1px solid #ddd;">Thời lượng</th></tr>
      ${issueRows || '<tr><td colspan="3" style="padding:8px;border:1px solid #ddd;">Chưa có Worklog nào trong 7 ngày qua.</td></tr>'}
    </table>
  </div>`;

  return {
    totalHours,
    byMember,
    byIssue,
    subject: `[Jira SCRUM] Tổng hợp Worklog Tuần (${totalHours} giờ) — ${todayYmd}`,
    htmlBody
  };
}

module.exports = {
  buildWeeklyProjectReport,
  aggregateWorklogs
};

