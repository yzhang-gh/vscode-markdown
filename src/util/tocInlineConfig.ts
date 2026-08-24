'use strict';

/**
 * Per-document TOC options, read from a `<!-- vscode-markdown-toc-config -->` comment block.
 *
 * This is the configuration syntax of the "Markdown TOC" (`joffreykern.markdown-toc`) extension,
 * supported for compatibility, so that documents written for it keep working.
 *
 * Example:
 *
 * ```markdown
 * <!-- vscode-markdown-toc-config
 *     numbering=true
 *     autoSave=true
 *     /vscode-markdown-toc-config -->
 * ```
 *
 * Every property is optional. An absent property means "no override, use the workspace setting".
 */
export interface ITocInlineConfig {
    /**
     * `true` to add section numbers to headings (and thus the TOC) when creating or updating the TOC.
     */
    numbering?: boolean;

    /**
     * `true` to save the document after creating or updating the TOC via a command.
     */
    autoSave?: boolean;

    /**
     * `true` to insert `<a name='...'></a>` anchors into headings.
     */
    anchor?: boolean;

    /**
     * The start of the heading level range to include in the TOC (like the first part of `toc.levels`).
     */
    minLevel?: number;

    /**
     * The end of the heading level range to include in the TOC (like the second part of `toc.levels`).
     */
    maxLevel?: number;
}

/**
 * Reads the per-document TOC config block from the text of a document.
 * @param docText The full text of the document.
 * @returns The options found. Empty object if there is no config block.
 */
export function parseTocInlineConfig(docText: string): ITocInlineConfig {
    const config: ITocInlineConfig = {};
    let readingConfig = false;

    for (const line of docText.split(/\r?\n/g)) {
        const lineText = line.trim();

        if (lineText.startsWith('/vscode-markdown-toc-config -->')) {
            break;
        }

        if (lineText.startsWith('<!-- vscode-markdown-toc-config')) {
            readingConfig = true;
            continue;
        }

        if (readingConfig) {
            if (lineText.startsWith('numbering=')) {
                config.numbering = toBoolean(lineText, 'numbering=');
            } else if (lineText.startsWith('autoSave=')) {
                config.autoSave = toBoolean(lineText, 'autoSave=');
            } else if (lineText.startsWith('anchor=')) {
                config.anchor = toBoolean(lineText, 'anchor=');
            } else if (lineText.startsWith('minLevel=')) {
                const level = toLevel(lineText, 'minLevel=');
                if (level !== undefined) {
                    config.minLevel = level;
                }
            } else if (lineText.startsWith('maxLevel=')) {
                const level = toLevel(lineText, 'maxLevel=');
                if (level !== undefined) {
                    config.maxLevel = level;
                }
            }
        }
    }

    return config;
}

function toBoolean(lineText: string, key: string): boolean {
    const value = lineText.substring(key.length).trim().toLowerCase();
    return value.startsWith('y') || value.startsWith('true');
}

function toLevel(lineText: string, key: string): number | undefined {
    const value = Number.parseInt(lineText.substring(key.length).trim(), 10);
    return Number.isInteger(value) && value >= 1 && value <= 6 ? value : undefined;
}
