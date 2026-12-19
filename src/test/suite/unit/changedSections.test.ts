import * as assert from 'assert';
import { changedSections } from '../../../changedSections';

suite('Changed sections', () => {
    test('preserves duplicate headings, preamble and the first edit per section', () => {
        const patch = '@@ -1 +1,5 @@\n+intro\n+A\n+body\n context\n+A';
        const headings = [1, 4].map(lineIndex => ({ lineIndex, rawContent: 'A' }));
        assert.deepStrictEqual(changedSections(patch, headings).map(item => item.line), [0, 1, 4]);
        assert.deepStrictEqual(changedSections('@@ -1 +0,0 @@\n-old', headings), []);
    });
});
