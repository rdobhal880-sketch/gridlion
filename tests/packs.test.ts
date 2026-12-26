import { describe, expect, it } from 'vitest';
import { PACKS, PACK_SIZE } from '../src/lib/packs';
import { answerPack, nextPackQuestion, packQuestions, revealPack } from '../src/server/packs';
import { catalogueContext } from '../src/server/catalogue';

describe('themed packs', () => {
  it.each(PACKS.map((p) => [p.id, p] as const))('%s has ten different, answerable questions', (id, pack) => {
    const qs = packQuestions(pack);
    expect(new Set(qs).size).toBe(PACK_SIZE);
    const texts = qs.map((_, n) => nextPackQuestion({ pack: id, n }).text);
    expect(new Set(texts).size).toBe(PACK_SIZE);
    for (const i of qs) expect(catalogueContext(pack.from, i).prompt.pool.size).toBeGreaterThan(2);
  });

  it('checks answers on the server and refuses questions outside the pack', () => {
    const pack = PACKS[0];
    const q = nextPackQuestion({ pack: pack.id, n: 0 });
    expect(JSON.stringify(q)).not.toMatch(/gem|pool/);
    const ctx = catalogueContext(pack.from, packQuestions(pack)[0]);
    const name = ctx.db.get(ctx.prompt.kind, ctx.gemId!)!.name;
    const o = answerPack({ qid: q.qid, input: name });
    expect(o).toMatchObject({ status: 'ok', tier: 'grandslam' });
    expect(revealPack({ qid: q.qid }).gem.name).toBe(name);
    expect(() => revealPack({ qid: q.qid.replace(/\.\d+\./, '.1.') })).toThrow(/Bad question/);
    expect(() => nextPackQuestion({ pack: pack.id, n: PACK_SIZE })).toThrow();
    expect(() => nextPackQuestion({ pack: 'nope', n: 0 })).toThrow(/No pack/);
  });
});
