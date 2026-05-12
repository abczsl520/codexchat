let selectedRunId = null;
let refreshTimer = null;
let healthTimer = null;

async function loadJson(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(path + ' failed: ' + response.status);
  return response.json();
}

function render(id, value) {
  document.getElementById(id).textContent = JSON.stringify(value, null, 2);
}

function text(value) {
  return String(value ?? '');
}

function stateClass(state) {
  return 'state-' + text(state).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
}

function renderServiceHealth(health) {
  const strip = document.getElementById('service-health');
  strip.replaceChildren();
  const items = [
    ['service', health.ok ? 'OK' : 'BAD', health.ok ? 'good' : 'bad'],
    ['pid', health.service?.pid, 'neutral'],
    ['uptime', `${health.service?.uptimeSeconds ?? 0}s`, 'neutral'],
    ['discord', health.discord?.enabled ? 'enabled' : 'disabled', health.discord?.enabled ? 'good' : 'bad'],
    ['fallback', health.discord?.textFallback?.enabled ? `${health.discord.textFallback.pollIntervalMs}ms` : 'off', health.discord?.textFallback?.enabled ? 'good' : 'neutral'],
  ];
  for (const [label, value, tone] of items) {
    const badge = document.createElement('span');
    badge.className = `pill ${tone}`;
    badge.textContent = `${label}: ${value}`;
    strip.appendChild(badge);
  }
  render('health-json', health);
}

async function refreshServiceHealth() {
  const health = await loadJson('/api/service/health');
  renderServiceHealth(health);
}

async function selectRun(run) {
  selectedRunId = run.id;
  const events = await loadJson(`/api/runs/${encodeURIComponent(run.id)}/events?limit=100`);
  render('events', { selectedRun: run, events });
}

function renderRuns(payload) {
  const target = document.getElementById('runs');
  const runs = payload.runs ?? [];
  if (runs.length === 0) {
    target.textContent = 'No runs yet.';
    return;
  }
  target.replaceChildren(...runs.map((run) => {
    const item = document.createElement('div');
    item.className = 'list-item' + (run.id === selectedRunId ? ' selected' : '');
    item.innerHTML = `
      <div class="row"><strong>${text(run.id)}</strong><span class="badge ${stateClass(run.state)}">${text(run.state)}</span></div>
      <p>${text(run.instruction)}</p>
      ${run.guildId && run.threadId ? `<a class="thread-link" href="https://discord.com/channels/${text(run.guildId)}/${text(run.threadId)}" target="_blank" rel="noreferrer">Open Discord thread</a>` : ''}
      <small>${text(run.updatedAt)}</small>
    `;
    item.addEventListener('click', () => {
      selectRun(run).catch((error) => render('events', { ok: false, error: error.message }));
    });
    return item;
  }));
}

function renderApprovals(payload) {
  const target = document.getElementById('approvals');
  const approvals = payload.approvals ?? [];
  if (approvals.length === 0) {
    target.textContent = 'No approvals yet.';
    return;
  }
  target.replaceChildren(...approvals.map((approval) => {
    const item = document.createElement('div');
    item.className = 'list-item compact';
    const pending = approval.state === 'NOTIFIED' || approval.state === 'REQUESTED';
    item.innerHTML = `
      <div class="row"><strong>${text(approval.id)}</strong><span class="badge ${stateClass(approval.state)}">${text(approval.state)}</span></div>
      <p>${text(approval.reason)}</p>
      <small>${text(approval.runId)} · ${text(approval.updatedAt)}</small>
      <div class="actions"></div>
    `;
    const actions = item.querySelector('.actions');
    if (pending && actions) {
      actions.appendChild(decisionButton(approval.id, 'approve'));
      actions.appendChild(decisionButton(approval.id, 'deny'));
    }
    return item;
  }));
}

function decisionButton(approvalId, decision) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = decision;
  button.addEventListener('click', async () => {
    const result = await loadJson(`/api/approvals/${encodeURIComponent(approvalId)}/${decision}`, { method: 'POST' });
    render('status', result);
    await refreshRunsAuditApprovals();
  });
  return button;
}

function renderAudit(payload) {
  const target = document.getElementById('audit');
  const audit = payload.audit ?? [];
  if (audit.length === 0) {
    target.textContent = 'No audit entries yet.';
    return;
  }
  target.replaceChildren(...audit.map((entry) => {
    const item = document.createElement('div');
    item.className = 'list-item compact';
    item.innerHTML = `
      <div class="row"><strong>${text(entry.action)}</strong><span class="mono">#${text(entry.id)}</span></div>
      <p>${text(entry.target)}</p>
      <small>${text(entry.ts)}</small>
    `;
    item.title = JSON.stringify(entry.payload, null, 2);
    return item;
  }));
}

async function refreshRunsAuditApprovals() {
  const [runs, audit, approvals] = await Promise.all([
    loadJson('/api/runs?limit=20'),
    loadJson('/api/audit?limit=20'),
    loadJson('/api/approvals?limit=20'),
  ]);
  renderRuns(runs);
  renderAudit(audit);
  renderApprovals(approvals);
  if (selectedRunId) {
    const selected = (runs.runs ?? []).find((run) => run.id === selectedRunId);
    if (selected) await selectRun(selected);
  }
}

function scheduleAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  if (healthTimer) clearInterval(healthTimer);
  refreshTimer = setInterval(() => {
    refreshRunsAuditApprovals().catch((error) => render('status', { ok: false, error: error.message }));
  }, 5000);
  healthTimer = setInterval(() => {
    refreshServiceHealth().catch((error) => render('health-json', { ok: false, error: error.message }));
  }, 5000);
}

async function runServiceSmoke() {
  const result = await loadJson('/api/tasks/smoke', { method: 'POST' });
  render('status', result);
  selectedRunId = result.runId;
  await refreshRunsAuditApprovals();
  await refreshServiceHealth();
}

async function main() {
  const [status, doctor, config, policy] = await Promise.all([
    loadJson('/api/status'),
    loadJson('/api/doctor'),
    loadJson('/api/config/safe'),
    loadJson('/api/policy/demo'),
  ]);
  render('status', status);
  render('doctor', doctor);
  render('config', config);
  render('policy', policy);
  document.getElementById('run-smoke').addEventListener('click', () => {
    runServiceSmoke().catch((error) => render('status', { ok: false, error: error.message }));
  });
  await refreshServiceHealth();
  await refreshRunsAuditApprovals();
  scheduleAutoRefresh();
}

main().catch((error) => {
  render('status', { ok: false, error: error.message });
});
