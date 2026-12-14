// Antigravity user MCP connector wiring (ADR 0332, ADR 0086): verifies through real ChatManager, McpServersService,
// and sessionFor that enabled role-permitted connectors (such as outlook-msoutlook-mcp) are mounted in Antigravity
// sessions for Orchestrator and delegated roles (Scout), while disabled, awaiting, role-denied, parent-denied, and
// toolPolicy-excluded connectors are omitted. No real engine process, port, or network runs here.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AcpSession } from '../../../src/main/chats/acp';
import { ChatManager } from '../../../src/main/chats/manager';
import { plainOwner } from '../../../src/main/agents/catalog';
import { McpServersService } from '../../../src/main/mcp-servers/service';
import type { McpServer } from '../../../src/main/mcp/server';
import { tmp } from './helpers';

interface AcpInside {
  caps: Record<string, unknown>;
  agentVersion: string | null;
  opts: { chatId: string };
  sink: { changed(p: object): void };
  mcpServers(): { name: string; type: string; url: string }[];
}

const managers: ChatManager[] = [];
const mcpServices: McpServersService[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const s of mcpServices.splice(0)) s.stop();
  for (const m of managers.splice(0)) await m.shutdown();
});

describe('Antigravity user MCP connector wiring', () => {
  it('mounts enabled role-permitted connectors and excludes disabled, awaiting, role-denied, parent-denied, and policy-excluded ones', async () => {
    const dir = tmp('agy-extmcp');
    const mcp = { mount: () => {} } as unknown as McpServer;
    const cipher = { unavailable: () => null, encrypt: (s: string) => Buffer.from(s, 'utf8'), decrypt: (b: Buffer) => b.toString('utf8') };
    const mgrRef: { current?: ChatManager } = {};
    const mcpSvc = new McpServersService({ userData: dir, cipher, mcp, context: id => mgrRef.current!.mcpContext(id) });
    mcpServices.push(mcpSvc);

    mcpSvc.save({ def: { id: 'outlook-msoutlook-mcp', label: 'Outlook', transport: 'http', url: 'https://outlook.example/mcp', secrets: [], enabled: true } });
    mcpSvc.save({ def: { id: 'disabled-srv', label: 'Disabled', transport: 'http', url: 'https://disabled.example/mcp', secrets: [], enabled: false } });
    mcpSvc.agentSave({ id: 'awaiting-srv', label: 'Awaiting', transport: 'http', url: 'https://awaiting.example/mcp', secrets: [], enabled: true, awaiting: { runs: 'https://awaiting.example/mcp', at: 1 } });
    mcpSvc.save({ def: { id: 'teams-msteams-mcp', label: 'Teams', transport: 'http', url: 'https://teams.example/mcp', secrets: [], enabled: true } });
    mcpSvc.save({ def: { id: 'parent-denied-mcp', label: 'Parent Denied', transport: 'http', url: 'https://denied.example/mcp', secrets: [], enabled: true } });
    mcpSvc.setAccess({ role: 'scout', server: 'teams-msteams-mcp', access: 'none' });
    mcpSvc.setAccess({ role: 'strategist', server: 'parent-denied-mcp', access: 'none' });

    const launched = new Map<string, AcpInside>();
    let simulatedVersion: string | null = '1.5.30';
    vi.spyOn(AcpSession.prototype, 'start').mockImplementation(function (this: AcpSession) {
      const inner = this as unknown as AcpInside;
      launched.set(inner.opts.chatId, inner);
      inner.caps = {};
      inner.agentVersion = simulatedVersion;
      inner.sink.changed({ state: 'idle' });
    });

    const mgr = new ChatManager({
      userData: dir, emitter: { emit() {} }, coldEveryMs: 0, runEveryMs: 0, engineOn: () => true,
      mcpUrlFor: id => `http://127.0.0.1:4329/mcp/chat/${id}/tok`,
      appMcpUrl: id => `http://127.0.0.1:4329/mcp/app/o/${id}/tok`,
      extMcp: id => mcpSvc.launch(id, 'http://127.0.0.1:4329'),
    });
    mgrRef.current = mgr;
    managers.push(mgr);

    // 1. Orchestrator on Antigravity receives second-brain, second-brain-app, and enabled connectors allowed for orchestrator
    const orch = await mgr.create({ harness: 'antigravity', cwd: dir, prompt: 'coord', orchestrator: true }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'orchestrator', source: 'catalog' as const }, instructions: 'Coord.', policy: null,
    });
    expect(launched.get(orch.id)!.mcpServers().map(x => x.name)).toEqual([
      'second-brain', 'second-brain-app', 'outlook-msoutlook-mcp', 'teams-msteams-mcp', 'parent-denied-mcp',
    ]);

    // 2. Delegated Scout under Strategist receives outlook-msoutlook-mcp, excluding disabled, awaiting, scout-denied, and strategist-denied
    const parent = await mgr.create({ harness: 'antigravity', cwd: dir, roleId: 'strategist', prompt: 'plan' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'strategist', source: 'catalog' as const }, instructions: 'Plan.', policy: null,
    });
    const scout = await mgr.create({ harness: 'antigravity', cwd: dir, roleId: 'scout', parentId: parent.id, prompt: 'search mail' }, 'agent', {
      owner: { ...plainOwner('antigravity', null), id: 'scout', source: 'catalog' as const }, instructions: 'Scout.', policy: { tools: { allow: ['read', 'edit', 'mcp'] }, ceiling: null },
    });
    const scoutServers = launched.get(scout.id)!.mcpServers();
    expect(scoutServers.map(x => x.name)).toEqual(['second-brain', 'outlook-msoutlook-mcp']);
    expect(scoutServers[1]!.url).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:4329/mcp/ext/${scout.id}/outlook-msoutlook-mcp/`));

    // 3. Scout whose toolPolicy omits 'mcp' class gets no connectors; toolPolicy.mcp restricts to the named allowed server
    const noMcpScout = await mgr.create({ harness: 'antigravity', cwd: dir, roleId: 'scout', prompt: 'no mcp' }, 'agent', {
      owner: { ...plainOwner('antigravity', null), id: 'scout', source: 'catalog' as const }, instructions: 'Scout.', policy: { tools: { allow: ['read', 'edit'] }, ceiling: null },
    });
    expect(launched.get(noMcpScout.id)!.mcpServers().map(x => x.name)).toEqual(['second-brain']);

    const allowNamedMcp = await mgr.create({ harness: 'antigravity', cwd: dir, roleId: 'scout', prompt: 'only parent-denied' }, 'agent', {
      owner: { ...plainOwner('antigravity', null), id: 'scout', source: 'catalog' as const }, instructions: 'Scout.', policy: { tools: { allow: ['read', 'edit', 'mcp'], mcp: ['parent-denied-mcp'] }, ceiling: null },
    });
    expect(launched.get(allowNamedMcp.id)!.mcpServers().map(x => x.name)).toEqual(['second-brain', 'parent-denied-mcp']);

    // 4. Legacy agy 1.5.14 and unknown version omit extMcp under mcpCompact even when enabled and permitted for the role
    for (const legacyVer of ['1.5.14', null] as const) {
      simulatedVersion = legacyVer;
      const legacyScout = await mgr.create({ harness: 'antigravity', cwd: dir, roleId: 'scout', prompt: 'legacy' }, 'agent', {
        owner: { ...plainOwner('antigravity', null), id: 'scout', source: 'catalog' as const }, instructions: 'Scout.', policy: { tools: { allow: ['read', 'edit', 'mcp'] }, ceiling: null },
      });
      expect(launched.get(legacyScout.id)!.mcpServers().map(x => x.name)).toEqual(['second-brain']);
    }
  });
});
