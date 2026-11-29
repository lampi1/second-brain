// The map's data logic (lib/map.ts); the chart math left with the Costi page (ADR 0379).
import { describe, expect, it } from 'vitest';
import { byLayer, centerId, defaultKinds, fileName, findNode, groupIndex, mix, nodeSize, pickView, relFile, weakPoints } from '../../../src/renderer/brain/lib/map';
import type { MapData } from '../../../src/renderer/brain/types';

const map: MapData = {
  generated: '', root: 'C:/brains/demo', warnings: [], problems: ['un file non esiste'],
  layers: [{ id: 'persone', label: 'Persone', hint: '' }, { id: 'tool', label: 'Tool', hint: '' }],
  nodes: [{ id: 'p', layer: 'persone', kind: 'persona', label: 'Alex', degree: 6 }, { id: 'q', layer: 'persone', kind: 'persona', label: 'Colleghi', degree: 1 }, { id: 't:mem', layer: 'tool', kind: 'tool', label: 'mem.mjs', degree: 3, file: 'C:/brains/demo/ops/tools/mem.mjs' }],
  edges: [{ from: 'p', to: 't:mem', kind: 'flusso', label: 'scrive' }], flows: [{ id: 'f', title: 'F', steps: [] }],
  weak: [{ kind: 'mai usati', text: 'x', ids: ['t:mem'] }],
  simple: { nodes: [{ id: 'p', layer: 'persone', kind: 'persona', label: 'Alex', degree: 6 }, { id: 'g', layer: 'tool', kind: 'gruppo', label: 'Tool (1)', members: [{ id: 't:mem', label: 'mem.mjs' }] }], edges: [], flows: [] },
};
describe('map', () => {
  it('essential view = the brain simple graph (flows fall back to the full ones); full view otherwise', () => {
    const e = pickView(map, true);
    expect([e.essential, e.nodes.length, e.total, e.flows.length]).toEqual([true, 2, 3, 1]);
    expect(pickView(map, false).nodes.length).toBe(3);
    expect(pickView({ ...map, simple: null }, true).essential).toBe(false);
  });
  it('the center is the most connected person; sizes follow the view', () => {
    expect(centerId(map.nodes)).toBe('p');
    expect(nodeSize(map.nodes[0]!, true, 'p')).toBe(60);
    expect(nodeSize(map.simple!.nodes[1]!, true, 'p')).toBe(31);
  });
  it('weak points include the problems to verify; groups index their members', () => {
    expect(weakPoints(map).map(w => w.kind)).toEqual(['mai usati', 'da verificare']);
    expect(groupIndex(map.simple!.nodes).get('t:mem')).toBe('g');
  });
  it('speaking names: the file shows small (relative, else the technical name), the search finds both', () => {
    const lease = { id: 'tool:lease', layer: 'tool', kind: 'tool', label: 'Coda dei test', name: 'lease.mjs', file: 'C:\\brains\\demo\\ops\\tools\\lease.mjs' };
    expect(fileName(lease, 'C:/brains/demo')).toBe('ops/tools/lease.mjs');
    expect(fileName({ label: 'Stato di tutto', name: '/stato', file: 'D:/profile/.claude/skills/stato/SKILL.md' }, 'C:/brains/demo')).toBe('/stato');
    expect(fileName({ label: 'mem.mjs', file: 'C:/brains/demo/mem.mjs' }, 'C:/brains/demo')).toBeNull(); // says nothing more than the label
    expect(fileName({ label: 'Skill (4)' }, 'C:/brains/demo')).toBeNull(); // a group has no file
    expect(fileName({ label: 'Fix', name: 'fix', short: 'Fix' }, '')).toBeNull();
    const nodes = [...map.nodes, lease];
    expect(findNode(nodes, 'lease.mjs')?.id).toBe('tool:lease');
    expect(findNode(nodes, 'coda dei')?.id).toBe('tool:lease');
    expect(findNode(nodes, 'Coda dei test')?.id).toBe('tool:lease');
  });
  it('relFile only for files inside the brain; findNode exact then partial', () => {
    expect(relFile('C:\\brains\\demo\\ops\\tools\\mem.mjs', 'C:/brains/demo')).toBe('ops/tools/mem.mjs');
    expect(relFile('D:/altrove/settings.json', 'C:/brains/demo')).toBeNull();
    expect(findNode(map.nodes, 'MEM')?.id).toBe('t:mem');
    expect(findNode(map.nodes, '')).toBeNull();
  });
  it('mix, default arrow kinds, nodes by layer for the 2D list', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('rgb(128,128,128)');
    expect(defaultKinds(true).esterno).toBe(false);
    expect(defaultKinds(false).esterno).toBe(true);
    expect(byLayer(pickView(map, false)).map(l => [l.id, l.nodes.map(n => n.id)])).toEqual([['persone', ['p', 'q']], ['tool', ['t:mem']]]);
  });
});
