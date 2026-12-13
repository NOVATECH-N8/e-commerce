const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseYmdUtc(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(String(ymd))) return null;
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function hasTeamLabel(labelsStr) {
  if (!labelsStr) return false;
  return String(labelsStr)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .includes('team');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function classifyDueType(dueDate, todayUtc) {
  const dueUtc = parseYmdUtc(dueDate);
  if (dueUtc === null) return null;
  const diffDays = Math.round((dueUtc - todayUtc) / MS_PER_DAY);
  if (diffDays < 0) return { type: 'OVERDUE', label: `Quá hạn ${Math.abs(diffDays)} ngày`, color: '#d70018' };
  if (diffDays <= 1) return { type: 'DUE_1D', label: diffDays === 0 ? 'Hạn hôm nay' : 'Còn 1 ngày', color: '#e65100' };
  if (diffDays <= 3) return { type: 'DUE_3D', label: `Còn ${diffDays} ngày`, color: '#1565c0' };
  return null;
}

function buildHtmlDigest(recipientName, todayYmd, items, jiraBaseUrl) {
  const baseUrl = String(jiraBaseUrl || 'https://quanlyduan01.atlassian.net').replace(/\/$/, '');
  const rows = items
    .map((item) => {
      const link = `${baseUrl}/browse/${encodeURIComponent(item.issueKey)}`;
      const scopeTag = item.scope === 'TEAM' ? ' [Cả nhóm]' : '';
      return `<tr>
        <td style="padding:8px;border:1px solid #ddd;"><a href="${link}" target="_blank"><b>${escapeHtml(item.issueKey)}</b></a></td>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(item.summary)}${scopeTag}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(item.status)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(item.dueDate || 'Chưa có')}</td>
        <td style="padding:8px;border:1px solid #ddd;color:${item.color};font-weight:600;">${escapeHtml(item.badge)}</td>
      </tr>`;
    })
    .join('\n');

  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
    <p>Chào <b>${escapeHtml(recipientName)}</b>,</p>
    <p>Dưới đây là danh sách công việc Jira cần chú ý ngày <b>${escapeHtml(todayYmd)}</b>:</p>
    <table style="border-collapse:collapse;width:100%;max-width:760px;">
      <thead>
        <tr style="background:#f4f6fa;text-align:left;">
          <th style="padding:8px;border:1px solid #ddd;">Issue</th>
          <th style="padding:8px;border:1px solid #ddd;">Công việc</th>
          <th style="padding:8px;border:1px solid #ddd;">Trạng thái</th>
          <th style="padding:8px;border:1px solid #ddd;">Hạn</th>
          <th style="padding:8px;border:1px solid #ddd;">Cảnh báo</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="margin-top:16px;font-size:12px;color:#666;">Email tự động gửi từ hệ thống n8n Local + Jira (Project SCRUM).</p>
  </div>`;
}

function evaluateReminders(issues, teamMembers, sentKeysSet, todayYmd, jiraBaseUrl) {
  const todayUtc = parseYmdUtc(todayYmd);
  if (todayUtc === null) throw new Error(`Invalid todayYmd: ${todayYmd}`);

  const activeMembers = (teamMembers || []).filter(
    (m) => m && m.Email && (m.Active === true || String(m.Active).toLowerCase() === 'true')
  );
  const memberByAssigneeId = new Map(activeMembers.map((m) => [String(m.Assignee_ID), m]));
  const leads = activeMembers.filter((m) => String(m.Role).toLowerCase() === 'lead');
  const sentKeys = sentKeysSet instanceof Set ? sentKeysSet : new Set(sentKeysSet || []);

  const buckets = new Map(); // recipientEmail -> { recipientEmail, recipientName, items: [], logEntries: [] }

  function enqueue(member, issue, notificationType, badge, color, scope) {
    const email = String(member.Email).trim();
    const notificationKey = `${issue.Issue_Key}|${notificationType}|${todayYmd}|${email}`;
    if (sentKeys.has(notificationKey)) return;
    sentKeys.add(notificationKey);

    if (!buckets.has(email)) {
      buckets.set(email, {
        recipientEmail: email,
        recipientName: member.Member_Name || email,
        items: [],
        logEntries: []
      });
    }
    const bucket = buckets.get(email);
    bucket.items.push({
      issueKey: issue.Issue_Key,
      summary: issue.Summary,
      status: issue.Status || '',
      dueDate: issue.Due_Date || '',
      notificationType,
      badge,
      color,
      scope
    });
    bucket.logEntries.push({
      Notification_Key: notificationKey,
      Issue_Key: issue.Issue_Key,
      Notification_Type: notificationType,
      Recipient: email
    });
  }

  for (const issue of issues || []) {
    if (!issue || !issue.Issue_Key) continue;
    if (String(issue.Status_Category || '').toLowerCase() === 'done') continue;

    const isTeamTask = hasTeamLabel(issue.Labels);
    const hasAssignee = Boolean(issue.Assignee_ID && String(issue.Assignee_ID).trim());

    if (!isTeamTask && !hasAssignee) {
      for (const lead of leads) {
        enqueue(lead, issue, 'UNASSIGNED', 'Chưa phân công', '#6a1b9a', 'LEAD');
      }
      continue;
    }

    const dueInfo = classifyDueType(issue.Due_Date, todayUtc);
    if (!dueInfo) continue;

    if (isTeamTask) {
      for (const member of activeMembers) {
        enqueue(member, issue, dueInfo.type, dueInfo.label, dueInfo.color, 'TEAM');
      }
    } else {
      const target = memberByAssigneeId.get(String(issue.Assignee_ID));
      if (target) {
        enqueue(target, issue, dueInfo.type, dueInfo.label, dueInfo.color, 'PERSONAL');
      } else {
        for (const lead of leads) {
          enqueue(lead, issue, dueInfo.type, `${dueInfo.label} (Chưa có email Assignee)`, dueInfo.color, 'LEAD');
        }
      }
    }
  }

  return Array.from(buckets.values()).map((b) => ({
    recipientEmail: b.recipientEmail,
    recipientName: b.recipientName,
    subject: `[Jira SCRUM] Nhắc hạn công việc (${b.items.length} mục) — ${todayYmd}`,
    htmlBody: buildHtmlDigest(b.recipientName, todayYmd, b.items, jiraBaseUrl),
    items: b.items,
    logEntries: b.logEntries
  }));
}

module.exports = {
  evaluateReminders,
  classifyDueType,
  hasTeamLabel
};

