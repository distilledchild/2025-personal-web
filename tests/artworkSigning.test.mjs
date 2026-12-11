import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { getSignedFilesForPrefix } from '../server/utils/gcsHelper.js';

test('isolates artwork signing failures and limits concurrent signers across galleries', async t => {
    t.mock.method(console, 'warn', () => {});
    let active = 0;
    let peak = 0;
    const storage = {
        bucket: () => ({
            getFiles: async ({ prefix }) => [Array.from({ length: 12 }, (_, index) => ({
                name: `${prefix}${index}.jpg`,
                getSignedUrl: async () => {
                    peak = Math.max(peak, ++active);
                    try {
                        await delay(1);
                        if (index === 3) throw new Error('Signing failed');
                        return [`signed-${prefix}${index}`];
                    } finally {
                        active--;
                    }
                }
            }))]
        })
    };

    const galleries = await Promise.all([
        getSignedFilesForPrefix(storage, 'bucket', 'art/one/'),
        getSignedFilesForPrefix(storage, 'bucket', 'art/two/')
    ]);
    assert.equal(peak, 8);
    for (const [index, prefix] of ['art/one/', 'art/two/'].entries()) {
        const entries = galleries[index];
        assert.equal(entries.length, 12);
        assert.deepEqual(entries[3], { id: `${prefix}3.jpg`, url: null, expiresAt: null });
        assert.equal(entries.filter(entry => entry.url).length, 11);
        assert.equal(entries[4].url, `signed-${prefix}4`);
    }
});

test('shares pending and cached signatures and refreshes before expiration', async t => {
    let now = 1_000_000;
    t.mock.method(Date, 'now', () => now);
    let calls = 0;
    const file = {
        name: 'art/gallery/painting.jpg',
        getSignedUrl: async () => {
            await delay(1);
            return [`signed-${++calls}`];
        }
    };
    const storage = { bucket: () => ({ getFiles: async () => [[file]] }) };
    const sign = (refresh = false) => getSignedFilesForPrefix(storage, 'bucket', 'art/gallery/', undefined, 60, { refresh });
    const [first, concurrent] = await Promise.all([sign(), sign()]);
    assert.deepEqual(first, concurrent);
    assert.deepEqual(await sign(true), first);
    assert.equal(calls, 1);

    now += 11_000;
    const [renewed, sameRenewal] = await Promise.all([sign(true), sign(true)]);
    assert.deepEqual(renewed, sameRenewal);
    assert.notEqual(renewed[0].url, first[0].url);
    assert.equal(renewed[0].id, first[0].id);
    assert.equal(calls, 2);

    now = renewed[0].expiresAt - 4 * 60_000;
    const nearExpiry = await sign();
    assert.equal(calls, 3);
    assert.ok(nearExpiry[0].expiresAt > renewed[0].expiresAt);
});
