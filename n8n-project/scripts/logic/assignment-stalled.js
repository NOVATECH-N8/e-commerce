const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hasLabel(labelsStr, target) {
  if (!labelsStr) return false;
  return String(labelsStr)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .includes(target.toLowerCase());
}

function toVnYmd(dateStr) {
  if (!dateStr) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())) {
    return String(dateStr).trim();
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

function parseYmdUtc(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(String(ymd))) return null;
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function countBusinessDays(fromDateStr, toYmd) {
  const fromYmd = toVnYmd(fromDateStr);
  const startUtc = parseYmdUtc(fromYmd);
  const endUtc = parseYmdUtc(toYmd);
  if (startUtc === null || endUtc === null || endUtc <= startUtc) return 0;

  let count = 0;
  for (let t = startUtc + MS_PER_DAY; t <= endUtc; t += MS_PER_DAY) {
    const day = new Date(t).getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

function analyzeAssignments(issues, todayYmd, jiraBaseUrl = 'https://quanlyduan01.atlassian.net') {
  const baseUrl = String(jiraBaseUrl).replace(/\/$/, '');
  const missingAssignee = [];
  const missingDueDate = [];
  const missingPriority = [];
  const workloadByMember = {};

  for (const issue of issues || []) {
    if (!issue || !issue.Issue_Key) continue;
    if (String(issue.Status_Category || '').toLowerCase() === 'done') continue;

    const isTeam = hasLabel(issue.Labels, 'team');
    const hasAssignee = Boolean(issue.Assignee_ID && String(issue.Assignee_ID).trim());

    if (!hasAssignee && !isTeam) missingAssignee.push(issue);
    if (!issue.Due_Date || !String(issue.Due_Date).trim()) missingDueDate.push(issue);
    if (!issue.Priority || !String(issue.Priority).trim()) missingPriority.push(issue);

    if (hasAssignee) {
      const name = issue.Assignee_Name || issue.Assignee_ID;
      workloadByMember[name] = (workloadByMember[name] || 0) + 1;
    }
  }

  const renderIssueList = (list) =>
    list.length > 0
      ? `<ul>${list
          .map(
            (i) =>
              `<li><a href="${baseUrl}/browse/${encodeURIComponent(i.Issue_Key)}" target="_blank"><b>${escapeHtml(i.Issue_Key)}</b></a> — ${escapeHtml(i.Summary)} (${escapeHtml(i.Status)})</li>`
          )
          .join('')}</ul>`
      : '<p style="color:#2e7d32;">Không có Issue nào thiếu trường này.</p>';

  const workloadRows = Object.entries(workloadByMember)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([name, count]) =>
        `<tr><td style="padding:8px;border:1px solid #ddd;">${escapeHtml(name)}</td><td style="padding:8px;border:1px solid #ddd;text-align:center;"><b>${count}</b></td></tr>`
    )
    .join('');

  const htmlBody = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
    <h3>Báo cáo Kiểm soát Phân công Công việc — ${escapeHtml(todayYmd)}</h3>
    <h4>1. Issue chưa có Assignee (không có label team): ${missingAssignee.length}</h4>
    ${renderIssueList(missingAssignee)}
    <h4>2. Issue thiếu Due Date: ${missingDueDate.length}</h4>
    ${renderIssueList(missingDueDate)}
    <h4>3. Issue thiếu Priority: ${missingPriority.length}</h4>
    ${renderIssueList(missingPriority)}
    <h4>4. Khối lượng công việc chưa Done theo thành viên</h4>
    <table style="border-collapse:collapse;width:100%;max-width:420px;">
      <tr style="background:#f4f6fa;"><th style="padding:8px;border:1px solid #ddd;text-align:left;">Thành viên</th><th style="padding:8px;border:1px solid #ddd;">Số Issue đang mở</th></tr>
      ${workloadRows || '<tr><td colspan="2" style="padding:8px;border:1px solid #ddd;">Chưa có dữ liệu</td></tr>'}
    </table>
    <p style="margin-top:14px;font-size:12px;color:#666;">Báo cáo chỉ cung cấp thông tin hỗ trợ Trưởng nhóm ra quyết định, không tự động đổi Assignee.</p>
  </div>`;

  return {
    missingAssignee,
    missingDueDate,
    missingPriority,
    workloadByMember,
    subject: `[Jira SCRUM] Kiểm soát phân công (${missingAssignee.length} chưa giao, ${missingDueDate.length} thiếu hạn) — ${todayYmd}`,
    htmlBody
  };
}

function evaluateStalledIssues(issues, teamMembers, sentKeysSet, todayYmd, jiraBaseUrl = 'https://quanlyduan01.atlassian.net') {
  const baseUrl = String(jiraBaseUrl).replace(/\/$/, '');
  const activeLeads = (teamMembers || []).filter(
    (m) =>
      m &&
      m.Email &&
      String(m.Role || '').toLowerCase() === 'lead' &&
      (m.Active === true || String(m.Active).toLowerCase() === 'true')
  );
  if (activeLeads.length === 0) return [];

  const sentKeys = sentKeysSet instanceof Set ? sentKeysSet : new Set(sentKeysSet || []);
  const results = [];

  for (const lead of activeLeads) {
    const email = String(lead.Email).trim();
    const items = [];
    const logEntries = [];

    for (const issue of issues || []) {
      if (!issue || !issue.Issue_Key) continue;
      if (String(issue.Status_Category || '').toLowerCase() === 'done') continue;

      const isBlocked =
        String(issue.Status || '').toLowerCase().includes('blocked') || hasLabel(issue.Labels, 'blocked');
      const dueYmd = issue.Due_Date ? String(issue.Due_Date).slice(0, 10) : '';
      const isOverdue = Boolean(dueYmd && dueYmd < todayYmd);
      const businessDays = countBusinessDays(issue.Updated_At, todayYmd);

      let type = null;
      let badge = '';
      let color = '#1565c0';

      if (isBlocked || isOverdue) {
        type = 'STALLED_HIGH';
        badge = isBlocked && isOverdue ? 'Cảnh báo cao (Blocked + Quá hạn)' : isBlocked ? 'Cảnh báo cao (Blocked)' : 'Cảnh báo cao (Quá hạn)';
        color = '#d70018';
      } else if (businessDays > 4) {
        type = 'STALLED_WARN';
        badge = `Cảnh báo (${businessDays} ngày làm việc không cập nhật)`;
        color = '#e65100';
      } else if (businessDays > 2) {
        type = 'STALLED_WATCH';
        badge = `Theo dõi (${businessDays} ngày làm việc không cập nhật)`;
        color = '#1565c0';
      }

      if (!type) continue;

      const key = `${issue.Issue_Key}|${type}|${todayYmd}|${email}`;
      if (sentKeys.has(key)) continue;
      sentKeys.add(key);

      items.push({
        issueKey: issue.Issue_Key,
        summary: issue.Summary || '',
        assignee: issue.Assignee_Name || 'Chưa phân công',
        status: issue.Status || '',
        businessDays,
        type,
        badge,
        color
      });
      logEntries.push({
        Notification_Key: key,
        Issue_Key: issue.Issue_Key,
        Notification_Type: type,
        Recipient: email
      });
    }

    if (items.length > 0) {
      const rows = items
        .map(
          (i) => `<tr>
          <td style="padding:8px;border:1px solid #ddd;"><a href="${baseUrl}/browse/${encodeURIComponent(i.issueKey)}" target="_blank"><b>${escapeHtml(i.issueKey)}</b></a></td>
          <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.summary)}</td>
          <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.assignee)}</td>
          <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.status)}</td>
          <td style="padding:8px;border:1px solid #ddd;color:${i.color};font-weight:600;">${escapeHtml(i.badge)}</td>
        </tr>`
        )
        .join('\n');

      results.push({
        recipientEmail: email,
        recipientName: lead.Member_Name || email,
        subject: `[Jira SCRUM] Cảnh báo công việc đình trệ (${items.length} Issue) — ${todayYmd}`,
        htmlBody: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
          <h3>Cảnh báo Công việc có Nguy cơ Đình trệ — ${escapeHtml(todayYmd)}</h3>
          <p>Ngưỡng áp dụng: >2 ngày làm việc (Theo dõi), >4 ngày làm việc (Cảnh báo), Blocked/Quá hạn (Cảnh báo cao) — đã loại trừ Thứ 7 & Chủ nhật.</p>
          <table style="border-collapse:collapse;width:100%;max-width:780px;">
            <thead><tr style="background:#f4f6fa;text-align:left;"><th style="padding:8px;border:1px solid #ddd;">Issue</th><th style="padding:8px;border:1px solid #ddd;">Công việc</th><th style="padding:8px;border:1px solid #ddd;">Assignee</th><th style="padding:8px;border:1px solid #ddd;">Trạng thái</th><th style="padding:8px;border:1px solid #ddd;">Mức cảnh báo</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`,
        items,
        logEntries
      });
    }
  }

  return results;
}

module.exports = {
  countBusinessDays,
  analyzeAssignments,
  evaluateStalledIssues
};

