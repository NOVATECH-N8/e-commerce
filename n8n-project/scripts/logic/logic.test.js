const test = require('node:test');
const assert = require('node:assert/strict');

const { buildIncrementalJql, normalizeJiraIssue } = require('./jira-sync');
const { evaluateReminders } = require('./deadline-reminder');
const { normalizeErrorPayload } = require('./error-monitor');
const { summarizeSprintProgress } = require('./sprint-tracking');
const { countBusinessDays, analyzeAssignments, evaluateStalledIssues } = require('./assignment-stalled');
const { extractIssueKey, buildJiraPrComments } = require('./github-jira');
const { buildWeeklyProjectReport, aggregateWorklogs } = require('./report-worklog');
const { evaluateSheetAssignmentsAndReviews } = require('./sheet-assignment-review');

test('buildIncrementalJql returns full project JQL when no last sync exists', () => {
  const jql = buildIncrementalJql('SCRUM', '', 10);
  assert.equal(jql, 'project = SCRUM ORDER BY updated ASC');
});

test('buildIncrementalJql subtracts overlap minutes and formats in Asia/Ho_Chi_Minh (+07:00)', () => {
  // 2026-12-10T01:05:00.000Z is 2026-12-10 08:05 +07:00; minus 10m => 07:55
  const jql = buildIncrementalJql('SCRUM', '2026-12-10T01:05:00.000Z', 10);
  assert.equal(jql, 'project = SCRUM AND updated >= "2026-12-10 07:55" ORDER BY updated ASC');
});

test('normalizeJiraIssue normalizes valid Jira Cloud issue including labels and active sprint', () => {
  const raw = {
    key: 'SCRUM-49',
    fields: {
      summary: 'Tìm kiếm sản phẩm',
      issuetype: { name: 'Story' },
      status: { name: 'In Progress', statusCategory: { name: 'In Progress' } },
      assignee: { accountId: '712020:abc', displayName: 'Hiếu' },
      labels: ['team', 'frontend'],
      priority: { name: 'High' },
      duedate: '2026-12-12',
      customfield_10020: [
        { id: 1, name: 'Sprint 1', state: 'closed' },
        { id: 2, name: 'Sprint 2', state: 'active' }
      ],
      parent: { key: 'SCRUM-10' },
      created: '2026-12-01T02:00:00.000+0000',
      updated: '2026-12-09T09:30:00.000+0000'
    }
  };

  const result = normalizeJiraIssue(raw, '2026-12-10T08:00:00+07:00');
  assert.deepEqual(result, {
    Issue_Key: 'SCRUM-49',
    Summary: 'Tìm kiếm sản phẩm',
    Issue_Type: 'Story',
    Status: 'In Progress',
    Status_Category: 'In Progress',
    Assignee_ID: '712020:abc',
    Assignee_Name: 'Hiếu',
    Labels: 'team,frontend',
    Priority: 'High',
    Due_Date: '2026-12-12',
    Sprint_ID: '2',
    Sprint_Name: 'Sprint 2',
    Parent_Key: 'SCRUM-10',
    Created_At: '2026-12-01T02:00:00.000+0000',
    Updated_At: '2026-12-09T09:30:00.000+0000',
    Synced_At: '2026-12-10T08:00:00+07:00'
  });
});

test('normalizeJiraIssue returns null when required Issue_Key or Summary is missing', () => {
  assert.equal(normalizeJiraIssue({ key: '', fields: { summary: 'No key' } }, '2026-12-10T08:00:00+07:00'), null);
  assert.equal(normalizeJiraIssue({ key: 'SCRUM-1', fields: { summary: '   ' } }, '2026-12-10T08:00:00+07:00'), null);
});

test('evaluateReminders routes team label to all members, personal tasks grouped into 1 digest, unassigned to lead, ignores Done and duplicates', () => {
  const teamMembers = [
    { Assignee_ID: 'lead-1', Member_Name: 'Trưởng Nhóm', Email: 'lead@example.com', Role: 'Lead', Active: true },
    { Assignee_ID: 'dev-1', Member_Name: 'Dev A', Email: 'deva@example.com', Role: 'Member', Active: true },
    { Assignee_ID: 'dev-2', Member_Name: 'Dev B', Email: 'devb@example.com', Role: 'Member', Active: false }
  ];

  const issues = [
    // Team task (due tomorrow -> DUE_1D) => both active members (lead + deva)
    {
      Issue_Key: 'SCRUM-1',
      Summary: 'Họp review Sprint',
      Status: 'To Do',
      Status_Category: 'To Do',
      Assignee_ID: '',
      Assignee_Name: '',
      Labels: 'Planning, Team',
      Due_Date: '2026-12-11'
    },
    // Personal task 1 for dev-1 (overdue -> OVERDUE)
    {
      Issue_Key: 'SCRUM-2',
      Summary: 'API giỏ hàng',
      Status: 'In Progress',
      Status_Category: 'In Progress',
      Assignee_ID: 'dev-1',
      Assignee_Name: 'Dev A',
      Labels: 'backend',
      Due_Date: '2026-12-09'
    },
    // Personal task 2 for dev-1 (due in 3 days -> DUE_3D)
    {
      Issue_Key: 'SCRUM-3',
      Summary: 'Unit test checkout',
      Status: 'To Do',
      Status_Category: 'To Do',
      Assignee_ID: 'dev-1',
      Assignee_Name: 'Dev A',
      Labels: '',
      Due_Date: '2026-12-13'
    },
    // Unassigned & no team label => UNASSIGNED -> Lead only
    {
      Issue_Key: 'SCRUM-4',
      Summary: 'Task quên giao',
      Status: 'To Do',
      Status_Category: 'To Do',
      Assignee_ID: '',
      Assignee_Name: '',
      Labels: 'bug',
      Due_Date: '2026-12-20'
    },
    // Done issue => must be ignored even if overdue
    {
      Issue_Key: 'SCRUM-5',
      Summary: 'Đã xong',
      Status: 'Done',
      Status_Category: 'Done',
      Assignee_ID: 'dev-1',
      Assignee_Name: 'Dev A',
      Labels: '',
      Due_Date: '2026-12-01'
    },
    // Duplicate already sent today => must be ignored
    {
      Issue_Key: 'SCRUM-6',
      Summary: 'Đã nhắc hôm nay',
      Status: 'In Progress',
      Status_Category: 'In Progress',
      Assignee_ID: 'dev-1',
      Assignee_Name: 'Dev A',
      Labels: '',
      Due_Date: '2026-12-09'
    }
  ];

  const sentKeys = new Set(['SCRUM-6|OVERDUE|2026-12-10|deva@example.com']);
  const digests = evaluateReminders(issues, teamMembers, sentKeys, '2026-12-10', 'https://quanlyduan01.atlassian.net');

  // Expect 2 emails total: 1 for lead@example.com, 1 for deva@example.com (devb is inactive)
  assert.equal(digests.length, 2);

  const devADigest = digests.find((d) => d.recipientEmail === 'deva@example.com');
  assert.ok(devADigest, 'Dev A should receive a single grouped digest email');
  assert.equal(devADigest.items.length, 3); // SCRUM-1 (team), SCRUM-2 (overdue), SCRUM-3 (due_3d)
  assert.match(devADigest.htmlBody, /SCRUM-1/);
  assert.match(devADigest.htmlBody, /SCRUM-2/);
  assert.match(devADigest.htmlBody, /SCRUM-3/);
  assert.doesNotMatch(devADigest.htmlBody, /SCRUM-5/);
  assert.doesNotMatch(devADigest.htmlBody, /SCRUM-6/);
  assert.match(devADigest.htmlBody, /https:\/\/quanlyduan01\.atlassian\.net\/browse\/SCRUM-2/);

  const leadDigest = digests.find((d) => d.recipientEmail === 'lead@example.com');
  assert.ok(leadDigest, 'Lead should receive a single grouped digest email');
  assert.equal(leadDigest.items.length, 2); // SCRUM-1 (team), SCRUM-4 (unassigned)
  assert.ok(leadDigest.items.some((i) => i.issueKey === 'SCRUM-4' && i.notificationType === 'UNASSIGNED'));
});

test('normalizeErrorPayload extracts workflow error metadata and local execution URL', () => {
  const payload = {
    workflow: { id: 'wf-123', name: 'WF01 - Jira Issue Synchronization' },
    execution: {
      id: '987',
      lastNodeExecuted: 'HTTP Request - Jira Search',
      error: { message: '401 Unauthorized' }
    }
  };

  const normalized = normalizeErrorPayload(payload, '2026-12-10T08:00:12+07:00', 'http://localhost:5678');
  assert.deepEqual(normalized, {
    Workflow_Name: 'WF01 - Jira Issue Synchronization',
    Execution_ID: '987',
    Node_Name: 'HTTP Request - Jira Search',
    Error_Message: '401 Unauthorized',
    Created_At: '2026-12-10T08:00:12+07:00',
    Resolved_Status: 'OPEN',
    Execution_URL: 'http://localhost:5678/workflow/wf-123/executions/987'
  });
});

test('summarizeSprintProgress deduplicates issues, computes metrics, blocked, overdue, and completion rate', () => {
  const sprint = {
    id: 5,
    name: 'SCRUM Sprint 2',
    startDate: '2026-12-01T00:00:00.000Z',
    endDate: '2026-12-14T00:00:00.000Z'
  };

  const issues = [
    { key: 'SCRUM-1', fields: { summary: 'Done task', status: { name: 'Done', statusCategory: { name: 'Done' } }, labels: [], duedate: '2026-12-05' } },
    { key: 'SCRUM-1', fields: { summary: 'Duplicate key ignored', status: { name: 'Done', statusCategory: { name: 'Done' } }, labels: [], duedate: '2026-12-05' } },
    { key: 'SCRUM-2', fields: { summary: 'Doing overdue', status: { name: 'In Progress', statusCategory: { name: 'In Progress' } }, labels: [], duedate: '2026-12-09' } },
    { key: 'SCRUM-3', fields: { summary: 'Blocked task', status: { name: 'In Progress', statusCategory: { name: 'In Progress' } }, labels: ['blocked'], duedate: '2026-12-12' } },
    { key: 'SCRUM-4', fields: { summary: 'Todo task', status: { name: 'To Do', statusCategory: { name: 'To Do' } }, labels: [], duedate: '2026-12-13' } }
  ];

  const report = summarizeSprintProgress(sprint, issues, '2026-12-10', 'https://quanlyduan01.atlassian.net');
  assert.equal(report.metrics.total, 4);
  assert.equal(report.metrics.done, 1);
  assert.equal(report.metrics.inProgress, 2);
  assert.equal(report.metrics.toDo, 1);
  assert.equal(report.metrics.blocked, 1);
  assert.equal(report.metrics.overdue, 1);
  assert.equal(report.metrics.completionRate, 25);
  assert.match(report.subject, /SCRUM Sprint 2/);
  assert.match(report.htmlBody, /25%/);
  assert.match(report.htmlBody, /SCRUM-2/);
  assert.match(report.htmlBody, /SCRUM-3/);
});

test('countBusinessDays skips Saturday and Sunday accurately', () => {
  // Friday 2026-12-04 to Monday 2026-12-07 => 1 business day (skips Sat/Sun)
  assert.equal(countBusinessDays('2026-12-04T09:00:00+07:00', '2026-12-07'), 1);
  // Monday 2026-12-07 to Thursday 2026-12-10 => 3 business days
  assert.equal(countBusinessDays('2026-12-07T09:00:00+07:00', '2026-12-10'), 3);
  // Wednesday 2026-12-02 to Thursday 2026-12-10 => 6 business days
  assert.equal(countBusinessDays('2026-12-02T09:00:00+07:00', '2026-12-10'), 6);
});

test('analyzeAssignments detects missing fields and summarizes workload without auto-reassigning', () => {
  const issues = [
    { Issue_Key: 'SCRUM-10', Summary: 'Thiếu tất cả', Status: 'To Do', Status_Category: 'To Do', Assignee_ID: '', Assignee_Name: '', Labels: '', Due_Date: '', Priority: '' },
    { Issue_Key: 'SCRUM-11', Summary: 'Task nhóm', Status: 'To Do', Status_Category: 'To Do', Assignee_ID: '', Assignee_Name: '', Labels: 'team', Due_Date: '2026-12-15', Priority: 'High' },
    { Issue_Key: 'SCRUM-12', Summary: 'Dev A làm', Status: 'In Progress', Status_Category: 'In Progress', Assignee_ID: 'dev-1', Assignee_Name: 'Dev A', Labels: '', Due_Date: '2026-12-15', Priority: 'Medium' },
    { Issue_Key: 'SCRUM-13', Summary: 'Done bỏ qua', Status: 'Done', Status_Category: 'Done', Assignee_ID: '', Assignee_Name: '', Labels: '', Due_Date: '', Priority: '' }
  ];

  const report = analyzeAssignments(issues, '2026-12-10', 'https://quanlyduan01.atlassian.net');
  assert.equal(report.missingAssignee.length, 1); // SCRUM-10 only (SCRUM-11 has team label, SCRUM-13 is Done)
  assert.equal(report.missingDueDate.length, 1);
  assert.equal(report.missingPriority.length, 1);
  assert.equal(report.workloadByMember['Dev A'], 1);
});

test('evaluateStalledIssues classifies >2d watch, >4d warn, blocked/overdue high and deduplicates', () => {
  const members = [
    { Assignee_ID: 'lead-1', Member_Name: 'Lead', Email: 'lead@example.com', Role: 'Lead', Active: true }
  ];
  const issues = [
    { Issue_Key: 'SCRUM-20', Summary: 'Stalled 3 bd', Status: 'In Progress', Status_Category: 'In Progress', Labels: '', Due_Date: '2026-12-20', Updated_At: '2026-12-07T08:00:00+07:00' },
    { Issue_Key: 'SCRUM-21', Summary: 'Stalled 6 bd', Status: 'In Progress', Status_Category: 'In Progress', Labels: '', Due_Date: '2026-12-20', Updated_At: '2026-12-02T08:00:00+07:00' },
    { Issue_Key: 'SCRUM-22', Summary: 'Blocked task', Status: 'In Progress', Status_Category: 'In Progress', Labels: 'blocked', Due_Date: '2026-12-20', Updated_At: '2026-12-10T08:00:00+07:00' },
    { Issue_Key: 'SCRUM-23', Summary: 'Fresh task', Status: 'In Progress', Status_Category: 'In Progress', Labels: '', Due_Date: '2026-12-20', Updated_At: '2026-12-09T08:00:00+07:00' }
  ];

  const sentKeys = new Set(['SCRUM-20|STALLED_WATCH|2026-12-10|lead@example.com']);
  const alerts = evaluateStalledIssues(issues, members, sentKeys, '2026-12-10', 'https://quanlyduan01.atlassian.net');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].items.length, 2); // SCRUM-21 (WARN) & SCRUM-22 (HIGH); SCRUM-20 deduped, SCRUM-23 fresh
  assert.ok(alerts[0].items.some((i) => i.issueKey === 'SCRUM-21' && i.type === 'STALLED_WARN'));
  assert.ok(alerts[0].items.some((i) => i.issueKey === 'SCRUM-22' && i.type === 'STALLED_HIGH'));
});

test('extractIssueKey extracts SCRUM issue key from branch or PR title', () => {
  assert.equal(extractIssueKey('SCRUM-49-US-10-Tìm-kiếm-sản-phẩm', 'Some title', 'SCRUM'), 'SCRUM-49');
  assert.equal(extractIssueKey('feature/search', 'Fix [scrum-12] login bug', 'SCRUM'), 'SCRUM-12');
  assert.equal(extractIssueKey('main', 'Update README', 'SCRUM'), null);
});

test('buildJiraPrComments builds ADF comment for existing Jira issues and prevents duplicate comments', () => {
  const prs = [
    {
      number: 15,
      state: 'open',
      merged_at: null,
      title: 'Implement product search',
      html_url: 'https://github.com/hieutk1503/e-commerce/pull/15',
      head: { ref: 'SCRUM-49-US-10-search' },
      user: { login: 'hieutk1503' }
    },
    {
      number: 14,
      state: 'closed',
      merged_at: '2026-12-09T10:00:00Z',
      title: 'Merge checkout',
      html_url: 'https://github.com/hieutk1503/e-commerce/pull/14',
      head: { ref: 'feature/SCRUM-49-checkout' },
      user: { login: 'hieutk1503' }
    },
    {
      number: 13,
      state: 'open',
      merged_at: null,
      title: 'Unknown issue',
      html_url: 'https://github.com/hieutk1503/e-commerce/pull/13',
      head: { ref: 'feature/SCRUM-999-missing' },
      user: { login: 'hieutk1503' }
    }
  ];

  const existingKeys = new Set(['SCRUM-49']);
  const sentKeys = new Set(['GH_PR#14|MERGED|SCRUM-49']);

  const actions = buildJiraPrComments(prs, existingKeys, sentKeys, 'SCRUM');
  assert.equal(actions.length, 1); // PR#15 only (PR#14 already commented, PR#13 issue doesn't exist)
  assert.equal(actions[0].issueKey, 'SCRUM-49');
  assert.equal(actions[0].eventState, 'OPENED');
  assert.equal(actions[0].notificationKey, 'GH_PR#15|OPENED|SCRUM-49');
  assert.equal(actions[0].commentBody.body.type, 'doc');
});

test('buildWeeklyProjectReport computes overall and per-member stats', () => {
  const issues = [
    { Issue_Key: 'SCRUM-1', Summary: 'A', Status: 'Done', Status_Category: 'Done', Assignee_Name: 'Hiếu', Due_Date: '2026-12-08', Sprint_Name: 'Sprint 2' },
    { Issue_Key: 'SCRUM-2', Summary: 'B', Status: 'In Progress', Status_Category: 'In Progress', Assignee_Name: 'Hiếu', Due_Date: '2026-12-09', Sprint_Name: 'Sprint 2' },
    { Issue_Key: 'SCRUM-3', Summary: 'C', Status: 'To Do', Status_Category: 'To Do', Assignee_Name: 'An', Due_Date: '2026-12-15', Sprint_Name: 'Sprint 2' }
  ];

  const report = buildWeeklyProjectReport(issues, '2026-12-10', 'https://quanlyduan01.atlassian.net');
  assert.equal(report.metrics.total, 3);
  assert.equal(report.metrics.done, 1);
  assert.equal(report.metrics.inProgress, 1);
  assert.equal(report.metrics.toDo, 1);
  assert.equal(report.metrics.overdue, 1);
  assert.equal(report.byMember['Hiếu'].total, 2);
  assert.equal(report.byMember['Hiếu'].done, 1);
  assert.match(report.htmlBody, /SCRUM-2/);
});

test('aggregateWorklogs deduplicates by Worklog_ID and converts seconds to hours accurately', () => {
  const issuesWithWorklog = [
    {
      key: 'SCRUM-49',
      fields: {
        summary: 'Tìm kiếm sản phẩm',
        worklog: {
          worklogs: [
            { id: '1001', author: { displayName: 'Hiếu' }, timeSpentSeconds: 5400, started: '2026-12-09T09:00:00.000+0700' },
            { id: '1001', author: { displayName: 'Hiếu' }, timeSpentSeconds: 5400, started: '2026-12-09T09:00:00.000+0700' },
            { id: '1002', author: { displayName: 'An' }, timeSpentSeconds: 3600, started: '2026-12-10T10:00:00.000+0700' }
          ]
        }
      }
    }
  ];

  const summary = aggregateWorklogs(issuesWithWorklog, '2026-12-10', 'https://quanlyduan01.atlassian.net');
  assert.equal(summary.totalHours, 2.5); // 1.5h + 1.0h (duplicate 1001 ignored)
  assert.equal(summary.byMember['Hiếu'], 1.5);
  assert.equal(summary.byMember['An'], 1);
  assert.equal(summary.byIssue['SCRUM-49'].hours, 2.5);
});

test('evaluateSheetAssignmentsAndReviews forward-fills merged US, notifies Owner on open tasks, notifies Reviewer on Done with empty Note Review, ignores already-reviewed and duplicates', () => {
  const members = [
    { Assignee_ID: '1', Member_Name: 'Nguyễn Minh Hiếu', Email: 'hieu@example.com', Role: 'Lead', Active: true },
    { Assignee_ID: '2', Member_Name: 'Phạm Văn Quang', Email: 'quang@example.com', Role: 'Member', Active: true },
    { Assignee_ID: '3', Member_Name: 'Bùi Tiến Đạt', Email: 'dat@example.com', Role: 'Member', Active: true }
  ];

  const sheetRows = [
    // Sprint 1 already Done AND Note Review filled -> must be IGNORED
    {
      _tabName: 'SPRINT BACKLOG 1',
      row_number: 4,
      'Product Backlog Item': 'US-01: Đăng ký tài khoản',
      'Sprint Task': 'API đăng ký',
      Owner: 'Nguyễn Minh Hiếu',
      Status: 'Done',
      'Jira Key': 'SCRUM-13',
      'Giờ': 5,
      Reviewer: 'Phạm Văn Quang',
      'Note Review': 'API tạo tài khoản xử lý đúng nghiệp vụ'
    },
    // Sprint 2 open task 1 for Quang (merged PBI row 1) -> TASK_ASSIGNED to Quang
    {
      _tabName: 'SPRINT BACKLOG 2',
      row_number: 4,
      'Product Backlog Item': 'US-10: Tìm kiếm sản phẩm',
      'Sprint Task': 'Thiết kế UI tìm kiếm',
      Owner: 'Phạm Văn Quang',
      Status: 'To Do',
      'Jira Key': 'SCRUM-49',
      'Giờ': 3,
      Reviewer: 'Bùi Tiến Đạt',
      'Note Review': ''
    },
    // Sprint 2 open task 2 for Quang (empty PBI due to merge -> inherits US-10!) -> grouped into same email for Quang
    {
      _tabName: 'SPRINT BACKLOG 2',
      row_number: 5,
      'Product Backlog Item': '',
      'Sprint Task': 'Tích hợp API tìm kiếm',
      Owner: 'Phạm Văn Quang',
      Status: 'In Progress',
      'Jira Key': '-',
      'Giờ': 4,
      Reviewer: 'Nguyễn Minh Hiếu',
      'Note Review': ''
    },
    // Sprint 2 Done task with EMPTY Note Review -> REVIEW_REQUEST to Reviewer (Bùi Tiến Đạt)
    {
      _tabName: 'SPRINT BACKLOG 2',
      row_number: 6,
      'Product Backlog Item': '',
      'Sprint Task': 'API tìm kiếm MySQL',
      Owner: 'Nguyễn Minh Hiếu',
      Status: 'Done',
      'Jira Key': 'SCRUM-50',
      'Giờ': 5,
      Reviewer: 'Bùi Tiến Đạt',
      'Note Review': ''
    }
  ];

  const sentKeys = new Set();
  const emails = evaluateSheetAssignmentsAndReviews(sheetRows, members, sentKeys, '2026-12-10', 'https://quanlyduan01.atlassian.net');

  assert.equal(emails.length, 2); // 1 for Quang (2 assigned tasks), 1 for Dat (1 review request)

  const quangMail = emails.find((e) => e.recipientEmail === 'quang@example.com');
  assert.ok(quangMail);
  assert.equal(quangMail.assignedItems.length, 2);
  assert.equal(quangMail.reviewItems.length, 0);
  // Forward-filled merged PBI verified
  assert.equal(quangMail.assignedItems[1].pbi, 'US-10: Tìm kiếm sản phẩm');
  assert.match(quangMail.htmlBody, /SCRUM-49/);

  const datMail = emails.find((e) => e.recipientEmail === 'dat@example.com');
  assert.ok(datMail);
  assert.equal(datMail.assignedItems.length, 0);
  assert.equal(datMail.reviewItems.length, 1);
  assert.equal(datMail.reviewItems[0].jiraKey, 'SCRUM-50');
  assert.match(datMail.htmlBody, /Nguyễn Minh Hiếu/);

  // Re-running with populated sentKeys -> 0 duplicate emails
  const secondRun = evaluateSheetAssignmentsAndReviews(sheetRows, members, sentKeys, '2026-12-10', 'https://quanlyduan01.atlassian.net');
  assert.equal(secondRun.length, 0);
});

