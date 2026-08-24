import * as assert from 'assert';
import { parseTocInlineConfig } from "../../../util/tocInlineConfig";

suite("TOC inline config.", () => {
    test("No config block", () => {
        assert.deepStrictEqual(parseTocInlineConfig([
            '# Section 1',
            '',
            'Some text.',
        ].join('\n')), {});
    });

    test("numbering key", () => {
        assert.deepStrictEqual(parseTocInlineConfig([
            '# Section 1',
            '',
            '<!-- vscode-markdown-toc-config',
            '\tnumbering=true',
            '\t/vscode-markdown-toc-config -->',
        ].join('\n')), { numbering: true });

        assert.deepStrictEqual(parseTocInlineConfig([
            '<!-- vscode-markdown-toc-config',
            '\tnumbering=false',
            '\t/vscode-markdown-toc-config -->',
        ].join('\n')), { numbering: false });
    });

    test("autoSave, anchor, minLevel, maxLevel keys", () => {
        assert.deepStrictEqual(parseTocInlineConfig([
            '<!-- vscode-markdown-toc-config',
            '\tnumbering=true',
            '\tautoSave=true',
            '\tanchor=true',
            '\tminLevel=2',
            '\tmaxLevel=4',
            '\t/vscode-markdown-toc-config -->',
        ].join('\n')), {
            numbering: true,
            autoSave: true,
            anchor: true,
            minLevel: 2,
            maxLevel: 4,
        });
    });

    test("Lenient values", () => {
        assert.deepStrictEqual(parseTocInlineConfig([
            '<!-- vscode-markdown-toc-config',
            '\tnumbering=y',
            '\tautoSave=TRUE',
            '\tanchor=no',
            '\t/vscode-markdown-toc-config -->',
        ].join('\n')), {
            numbering: true,
            autoSave: true,
            anchor: false,
        });
    });

    test("Invalid level values are ignored", () => {
        assert.deepStrictEqual(parseTocInlineConfig([
            '<!-- vscode-markdown-toc-config',
            '\tminLevel=0',
            '\tmaxLevel=seven',
            '\t/vscode-markdown-toc-config -->',
        ].join('\n')), {});
    });

    test("Reading stops at the end marker", () => {
        assert.deepStrictEqual(parseTocInlineConfig([
            '<!-- vscode-markdown-toc-config',
            '\tnumbering=true',
            '\t/vscode-markdown-toc-config -->',
            'autoSave=true',
        ].join('\n')), { numbering: true });
    });
});
