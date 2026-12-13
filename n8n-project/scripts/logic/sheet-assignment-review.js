function normalizeName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidJiraKey(val) {
  const s = String(val || '').trim();
  return Boolean(s && s !== '-' && /^[A-Z][A-Z0-9]+-\d+$/i.test(s));
}

function buildEmailHtml(recipientName, assignedItems, reviewItems, todayYmd, jiraBaseUrl) {
  const baseUrl = String(jiraBaseUrl || 'https://quanlyduan01.atlassian.net').replace(/\/$/, '');
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/1zuW8drO8P3YxrlUX7UO4D8zky-wjWgFYIdccRc8Hxxw/edit';

  const renderKeyCell = (jiraKey) =>
    isValidJiraKey(jiraKey)
      ? `<a href="${baseUrl}/browse/${encodeURIComponent(jiraKey)}" target="_blank"><b>${escapeHtml(jiraKey)}</b></a>`
      : '-';

  let sections = '';

  if (assignedItems.length > 0) {
    const rows = assignedItems
      .map(
        (i) => `<tr>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.tabName)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${renderKeyCell(i.jiraKey)}</td>
        <td style="padding:8px;border:1px solid #ddd;"><b>${escapeHtml(i.pbi)}</b><br/>${escapeHtml(i.task)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.status)}</td>
        <td style="padding:8px;border:1px solid #ddd;text-align:center;">${escapeHtml(i.hours || '-')}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.reviewer || '-')}</td>
      </tr>`
      )
      .join('\n');

    sections += `<h4 style="color:#1565c0;margin-bottom:6px;">1. Task mới được phân công cho bạn (${assignedItems.length})</h4>
    <table style="border-collapse:collapse;width:100%;max-width:820px;margin-bottom:16px;">
      <thead><tr style="background:#f4f6fa;text-align:left;"><th style="padding:8px;border:1px solid #ddd;">Sprint</th><th style="padding:8px;border:1px solid #ddd;">Jira</th><th style="padding:8px;border:1px solid #ddd;">Công việc</th><th style="padding:8px;border:1px solid #ddd;">Trạng thái</th><th style="padding:8px;border:1px solid #ddd;">Giờ</th><th style="padding:8px;border:1px solid #ddd;">Người Review</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  if (reviewItems.length > 0) {
    const rows = reviewItems
      .map(
        (i) => `<tr>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.tabName)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${renderKeyCell(i.jiraKey)}</td>
        <td style="padding:8px;border:1px solid #ddd;"><b>${escapeHtml(i.pbi)}</b><br/>${escapeHtml(i.task)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escapeHtml(i.owner)}</td>
        <td style="padding:8px;border:1px solid #ddd;color:#2e7d32;font-weight:600;">${escapeHtml(i.status)}</td>
      </tr>`
      )
      .join('\n');

    sections += `<h4 style="color:#e65100;margin-bottom:6px;">2. Task đã hoàn thành — mời bạn vào Review (${reviewItems.length})</h4>
    <table style="border-collapse:collapse;width:100%;max-width:820px;margin-bottom:16px;">
      <thead><tr style="background:#f4f6fa;text-align:left;"><th style="padding:8px;border:1px solid #ddd;">Sprint</th><th style="padding:8px;border:1px solid #ddd;">Jira</th><th style="padding:8px;border:1px solid #ddd;">Công việc</th><th style="padding:8px;border:1px solid #ddd;">Người làm (Owner)</th><th style="padding:8px;border:1px solid #ddd;">Trạng thái</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;">
    <p>Chào <b>${escapeHtml(recipientName)}</b>,</p>
    <p>Hệ thống tự động cập nhật từ bảng phân công <b>N8_Plan</b> ngày <b>${escapeHtml(todayYmd)}</b>:</p>
    ${sections}
    <p style="margin-top:12px;">
      <a href="${sheetUrl}" target="_blank">Mở Google Sheet N8_Plan để cập nhật / ghi Note Review</a>
    </p>
  </div>`;
}

function evaluateSheetAssignmentsAndReviews(sheetRows, teamMembers, sentKeysSet, todayYmd, jiraBaseUrl) {
  const activeMembers = (teamMembers || []).filter(
    (m) => m && m.Email && (m.Active === true || String(m.Active).toLowerCase() === 'true')
  );
  const memberByName = new Map();
  for (const m of activeMembers) {
    if (m.Member_Name) memberByName.set(normalizeName(m.Member_Name), m);
  }

  const sentKeys = sentKeysSet instanceof Set ? sentKeysSet : new Set(sentKeysSet || []);
  const buckets = new Map(); // email -> { recipientEmail, recipientName, assignedItems, reviewItems, logEntries }

  function getBucket(member) {
    const email = String(member.Email).trim();
    if (!buckets.has(email)) {
      buckets.set(email, {
        recipientEmail: email,
        recipientName: member.Member_Name || email,
        assignedItems: [],
        reviewItems: [],
        logEntries: []
      });
    }
    return buckets.get(email);
  }

  // Forward-fill merged Product Backlog Item per tab
  const lastPbiByTab = new Map();

  for (let idx = 0; idx < (sheetRows || []).length; idx += 1) {
    const row = sheetRows[idx];
    if (!row) continue;

    const tabName = String(row._tabName || 'SPRINT BACKLOG').trim();
    const rawPbi = String(row['Product Backlog Item'] || '').trim();
    if (rawPbi) lastPbiByTab.set(tabName, rawPbi);
    const pbi = rawPbi || lastPbiByTab.get(tabName) || '';

    const task = String(row['Sprint Task'] || '').trim();
    if (!task) continue;

    const ownerName = String(row.Owner || '').trim();
    const reviewerName = String(row.Reviewer || '').trim();
    const status = String(row.Status || '').trim();
    const statusLower = status.toLowerCase();
    const jiraKey = String(row['Jira Key'] || '').trim();
    const hours = row['Giờ'] != null ? String(row['Giờ']).trim() : '';
    const noteReview = String(row['Note Review'] || '').trim();
    const rowId = isValidJiraKey(jiraKey) ? jiraKey.toUpperCase() : `ROW${row.row_number || idx + 4}`;

    const isDone = statusLower === 'done' || statusLower === 'hoàn thành';
    const isInReview = statusLower.includes('review');

    // Rule 1: Notify Owner for open tasks (not Done) — once per task
    if (ownerName && !isDone) {
      const ownerMember = memberByName.get(normalizeName(ownerName));
      if (ownerMember) {
        const email = String(ownerMember.Email).trim();
        const key = `SHEET_ASSIGN|${tabName}|${rowId}|${email}`;
        if (!sentKeys.has(key)) {
          sentKeys.add(key);
          const b = getBucket(ownerMember);
          b.assignedItems.push({ tabName, pbi, task, jiraKey, status: status || 'To Do', hours, reviewer: reviewerName });
          b.logEntries.push({
            Notification_Key: key,
            Issue_Key: isValidJiraKey(jiraKey) ? jiraKey.toUpperCase() : `${tabName}:${rowId}`,
            Notification_Type: 'SHEET_TASK_ASSIGNED',
            Recipient: email
          });
        }
      }
    }

    // Rule 2: Notify Reviewer when Done or In Review AND Note Review is still empty — once per task
    if (reviewerName && (isDone || isInReview) && !noteReview) {
      const reviewerMember = memberByName.get(normalizeName(reviewerName));
      if (reviewerMember) {
        const email = String(reviewerMember.Email).trim();
        const key = `SHEET_REVIEW|${tabName}|${rowId}|${email}`;
        if (!sentKeys.has(key)) {
          sentKeys.add(key);
          const b = getBucket(reviewerMember);
          b.reviewItems.push({ tabName, pbi, task, jiraKey, status, owner: ownerName || '-' });
          b.logEntries.push({
            Notification_Key: key,
            Issue_Key: isValidJiraKey(jiraKey) ? jiraKey.toUpperCase() : `${tabName}:${rowId}`,
            Notification_Type: 'SHEET_REVIEW_REQUEST',
            Recipient: email
          });
        }
      }
    }
  }

  return Array.from(buckets.values()).map((b) => {
    const parts = [];
    if (b.assignedItems.length > 0) parts.push(`${b.assignedItems.length} task mới`);
    if (b.reviewItems.length > 0) parts.push(`${b.reviewItems.length} task chờ review`);
    return {
      recipientEmail: b.recipientEmail,
      recipientName: b.recipientName,
      subject: `[N8_Plan] Thông báo công việc (${parts.join(', ')}) — ${todayYmd}`,
      htmlBody: buildEmailHtml(b.recipientName, b.assignedItems, b.reviewItems, todayYmd, jiraBaseUrl),
      assignedItems: b.assignedItems,
      reviewItems: b.reviewItems,
      logEntries: b.logEntries
    };
  });
}

module.exports = {
  evaluateSheetAssignmentsAndReviews
};

