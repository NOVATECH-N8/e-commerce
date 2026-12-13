function normalizeErrorPayload(errorInput, createdAtIso, n8nBaseUrl = 'http://localhost:5678') {
  const input = errorInput || {};
  const workflowId = input.workflow?.id ? String(input.workflow.id) : '';
  const workflowName = input.workflow?.name || 'Unknown Workflow';
  const executionId = input.execution?.id ? String(input.execution.id) : '';
  const nodeName = input.execution?.lastNodeExecuted || input.execution?.error?.node?.name || 'Unknown Node';
  const errorMessage =
    input.execution?.error?.message ||
    input.execution?.error?.description ||
    'Unknown error';

  const base = String(n8nBaseUrl || 'http://localhost:5678').replace(/\/$/, '');
  const executionUrl = workflowId && executionId ? `${base}/workflow/${workflowId}/executions/${executionId}` : base;

  return {
    Workflow_Name: workflowName,
    Execution_ID: executionId,
    Node_Name: nodeName,
    Error_Message: String(errorMessage),
    Created_At: createdAtIso || new Date().toISOString(),
    Resolved_Status: 'OPEN',
    Execution_URL: executionUrl
  };
}

module.exports = {
  normalizeErrorPayload
};

