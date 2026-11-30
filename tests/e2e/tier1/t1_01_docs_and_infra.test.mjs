import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function readProjectFile(relPath) {
  const fullPath = path.join(ROOT, relPath);
  assert.ok(fs.existsSync(fullPath), `Required file missing: ${relPath}`);
  const content = fs.readFileSync(fullPath, 'utf8');
  assert.ok(content.trim().length > 100, `Required file is unexpectedly short/empty: ${relPath}`);
  return content;
}

describe('Tier 1 — F1–F4: Architecture Blueprint, Alternatives, Docker/n8n Infra & Governance/ID Docs', () => {
  it('T1-F1: docs/ARCHITECTURE_BLUEPRINT.md covers 3-PoV analysis and verified M365 free/seeded bottlenecks', () => {
    const blueprint = readProjectFile('docs/ARCHITECTURE_BLUEPRINT.md');

    // 3-PoV coverage
    assert.match(blueprint, /instructional\s+design/i, 'Blueprint must cover Instructional Designer PoV');
    assert.match(blueprint, /hris/i, 'Blueprint must cover HRIS PoV');
    assert.match(blueprint, /engineer/i, 'Blueprint must cover Engineering PoV');

    // Verified M365 free/seeded bottlenecks
    assert.match(blueprint, /6[,.]?000/i, 'Blueprint must document 6,000 PPR/24h Power Automate limit');
    assert.match(blueprint, /5[,.]?000/i, 'Blueprint must document 5,000-row SharePoint list threshold');
    assert.match(blueprint, /premium/i, 'Blueprint must document Word Online / Premium connector barrier');
    assert.match(blueprint, /dataverse/i, 'Blueprint must document Dataverse for Teams limits/deprecation');
    assert.match(blueprint, /outlook|smtp|mail/i, 'Blueprint must document Outlook / Mail connector rate caps');
  });

  it('T1-F2: docs/ARCHITECTURE_BLUEPRINT.md compares Options A–E with Option C primary ($0/mo) and solo-AI runbook', () => {
    const blueprint = readProjectFile('docs/ARCHITECTURE_BLUEPRINT.md');

    assert.match(blueprint, /option\s*a/i, 'Blueprint must document Option A (M365 Seeded / SPFx)');
    assert.match(blueprint, /option\s*b/i, 'Blueprint must document Option B (Azure Hybrid)');
    assert.match(blueprint, /option\s*c/i, 'Blueprint must document Option C (Self-Hosted On-Prem VM)');
    assert.match(blueprint, /option\s*d/i, 'Blueprint must document Option D (External Serverless)');
    assert.match(blueprint, /option\s*e/i, 'Blueprint must document Option E (Google Workspace)');
    assert.match(blueprint, /\$0|0\/mo|zero/i, 'Blueprint must address $0/mo budget constraint');
    assert.match(blueprint, /migration/i, 'Blueprint must include migration guidance');
    assert.match(blueprint, /maintenance|runbook/i, 'Blueprint must include solo-AI maintenance runbook');
  });

  it('T1-F3: infra/docker-compose.yml, infra/Dockerfile, infra/.env.example, and 4 n8n workflow JSONs are valid', () => {
    // 1. docker-compose.yml
    const composeRaw = readProjectFile('infra/docker-compose.yml');
    const compose = YAML.parse(composeRaw);
    assert.ok(compose && typeof compose === 'object', 'docker-compose.yml must parse to a YAML object');
    assert.ok(compose.services && typeof compose.services === 'object', 'docker-compose.yml must define services');

    const serviceNames = Object.keys(compose.services);
    assert.ok(serviceNames.includes('app'), `docker-compose.yml must define "app" service (found: ${serviceNames.join(', ')})`);
    assert.ok(serviceNames.includes('postgres'), 'docker-compose.yml must define "postgres" service');
    assert.ok(serviceNames.includes('n8n'), 'docker-compose.yml must define "n8n" service');
    assert.ok(
      serviceNames.some((s) => /mailpit|smtp|mail/i.test(s)),
      'docker-compose.yml must define a mailpit/SMTP service'
    );

    const pgImage = String(compose.services.postgres.image || '');
    assert.match(pgImage, /postgres:16/i, `postgres service should use postgres:16 image, got: ${pgImage}`);

    const appPorts = JSON.stringify(compose.services.app.ports || []);
    assert.match(appPorts, /3000/, 'app service must expose port 3000');

    // 2. Dockerfile
    const dockerfile = readProjectFile('infra/Dockerfile');
    const fromMatches = dockerfile.match(/^FROM\s+/gim) || [];
    assert.ok(fromMatches.length >= 2, `infra/Dockerfile must be multi-stage (>=2 FROM directives), found ${fromMatches.length}`);

    // 3. .env.example
    const envExample = readProjectFile('infra/.env.example');
    assert.match(envExample, /DATABASE_URL|DB_CLIENT/i, '.env.example must define DB variables');
    assert.match(envExample, /JWT_SECRET/i, '.env.example must define JWT_SECRET');
    assert.match(envExample, /SMTP/i, '.env.example must define SMTP variables');
    assert.match(envExample, /N8N/i, '.env.example must define n8n webhook/API key variables');

    // 4. All 4 n8n workflow JSON files
    const expectedWorkflows = [
      'infra/n8n/01_ratt_daily_digest.json',
      'infra/n8n/02_l3_supervisor_h60.json',
      'infra/n8n/03_retraining_21d.json',
      'infra/n8n/04_cert_and_bond_alerts.json',
    ];

    for (const wfPath of expectedWorkflows) {
      const wfRaw = readProjectFile(wfPath);
      const wf = JSON.parse(wfRaw);
      assert.ok(typeof wf.name === 'string' && wf.name.trim().length > 0, `${wfPath} must have a non-empty name`);
      assert.ok(Array.isArray(wf.nodes) && wf.nodes.length >= 2, `${wfPath} must contain a nodes array with >=2 nodes`);
      assert.ok(wf.connections && typeof wf.connections === 'object', `${wfPath} must contain a connections object`);

      const wfText = JSON.stringify(wf);
      assert.match(wfText, /\/api\/webhooks\/n8n\/digests|n8n\/digests/i, `${wfPath} must call /api/webhooks/n8n/digests`);
    }
  });

  it('T1-F4: docs/HRIS_GOVERNANCE_UUPDP.md and docs/INSTRUCTIONAL_DESIGN_SPEC.md cover required governance & pedagogy', () => {
    const hrisDoc = readProjectFile('docs/HRIS_GOVERNANCE_UUPDP.md');
    assert.match(hrisDoc, /27\/2022|UU\s*PDP/i, 'HRIS doc must cover UU PDP (Law 27/2022)');
    assert.match(hrisDoc, /33\/2026|PP\s*33/i, 'HRIS doc must cover PP 33/2026');
    assert.match(hrisDoc, /jml|joiner|mover|leaver/i, 'HRIS doc must cover JML employee lifecycle sync');
    assert.match(hrisDoc, /non-repudiation|approval_logs|hash/i, 'HRIS doc must cover approval non-repudiation');
    assert.match(hrisDoc, /delegat/i, 'HRIS doc must cover time-bound delegation');

    const idDoc = readProjectFile('docs/INSTRUCTIONAL_DESIGN_SPEC.md');
    assert.match(idDoc, /check-?in/i, 'ID spec must cover Split Start Check-In');
    assert.match(idDoc, /exit\s*qr/i, 'ID spec must cover Split Exit QR');
    assert.match(idDoc, /kirkpatrick|l1.*l2.*l3/is, 'ID spec must cover Kirkpatrick L1-L3');
    assert.match(idDoc, /tei/i, 'ID spec must cover TEI formulas');
    assert.match(idDoc, /remedial/i, 'ID spec must cover Remedial policy');
  });
});
