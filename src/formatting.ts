'use strict';

import { commands, env, ExtensionContext, Position, Range, Selection, SnippetString, TextDocument, TextEditor, window, workspace, WorkspaceEdit } from 'vscode';
import { fixMarker } from './listEditing';

export function activate(context: ExtensionContext) {
    context.subscriptions.push(
        commands.registerCommand('markdown.extension.editing.toggleBold', () => toggleEmphasis(EmphasisType.BOLD)),
        commands.registerCommand('markdown.extension.editing.toggleItalic', () => toggleEmphasis(EmphasisType.ITALIC)),
        commands.registerCommand('markdown.extension.editing.toggleCodeSpan', toggleCodeSpan),
        commands.registerCommand('markdown.extension.editing.toggleStrikethrough', toggleStrikethrough),
        commands.registerCommand('markdown.extension.editing.toggleMath', () => toggleMath(transTable)),
        commands.registerCommand('markdown.extension.editing.toggleMathReverse', () => toggleMath(reverseTransTable)),
        commands.registerCommand('markdown.extension.editing.toggleHeadingUp', toggleHeadingUp),
        commands.registerCommand('markdown.extension.editing.toggleHeadingDown', toggleHeadingDown),
        commands.registerCommand('markdown.extension.editing.toggleList', toggleList),
        commands.registerCommand('markdown.extension.editing.toggleCodeBlock', toggleCodeBlock),
        commands.registerCommand('markdown.extension.editing.paste', paste),
        commands.registerCommand('markdown.extension.editing._wrapBy', args => styleByWrapping(args['before'], args['after']))
    );
}

/**
 * Here we store Regexp to check if the text is the single link.
 */
const singleLinkRegex: RegExp = createLinkRegex();

// Return Promise because need to chain operations in unit tests

enum EmphasisType {
    ITALIC,
    BOLD
}

function toggleEmphasis(type: EmphasisType) {
    let indicator = workspace.getConfiguration('markdown.extension.' + EmphasisType[type].toLowerCase()).get<string>('indicator')!;
    return styleByWrapping(indicator);
}

function toggleCodeSpan() {
    return styleByWrapping('`');
}

function toggleCodeBlock() {
    const editor = window.activeTextEditor!;
    return editor.insertSnippet(new SnippetString('```$0\n$TM_SELECTED_TEXT\n```'));
}

function toggleStrikethrough() {
    return styleByWrapping('~~');
}

async function toggleHeadingUp() {
    const editor = window.activeTextEditor!;
    let lineIndex = editor.selection.active.line;
    let lineText = editor.document.lineAt(lineIndex).text;

    return await editor.edit((editBuilder) => {
        if (!lineText.startsWith('#')) { // Not a heading
            editBuilder.insert(new Position(lineIndex, 0), '# ');
        }
        else if (!lineText.startsWith('######')) { // Already a heading (but not level 6)
            editBuilder.insert(new Position(lineIndex, 0), '#');
        }
    });
}

function toggleHeadingDown() {
    const editor = window.activeTextEditor!;
    let lineIndex = editor.selection.active.line;
    let lineText = editor.document.lineAt(lineIndex).text;

    editor.edit((editBuilder) => {
        if (lineText.startsWith('# ')) { // Heading level 1
            editBuilder.delete(new Range(new Position(lineIndex, 0), new Position(lineIndex, 2)));
        }
        else if (lineText.startsWith('#')) { // Heading (but not level 1)
            editBuilder.delete(new Range(new Position(lineIndex, 0), new Position(lineIndex, 1)));
        }
    });
}

enum MathBlockState {
    // State 1: not in any others states
    NONE,
    // State 2: $|$
    INLINE,
    // State 3: $$ | $$
    SINGLE_DISPLAYED,
    // State 4:
    // $$
    // |
    // $$
    MULTI_DISPLAYED
}

function getMathState(editor: TextEditor, cursor: Position): MathBlockState {
    if (getContext(editor, cursor, '$', '$') === '$|$') {
        return MathBlockState.INLINE;
    } else if (getContext(editor, cursor, '$$ ', ' $$') === '$$ | $$') {
        return MathBlockState.SINGLE_DISPLAYED;
    } else if (
        editor.document.lineAt(cursor.line).text === ''
        && cursor.line > 0
        && editor.document.lineAt(cursor.line - 1).text.endsWith('$$')
        && cursor.line < editor.document.lineCount - 1
        && editor.document.lineAt(cursor.line + 1).text.startsWith('$$')
    ) {
        return MathBlockState.MULTI_DISPLAYED
    } else {
        return MathBlockState.NONE;
    }
}

/**
 * Modify the document, change from `oldMathBlockState` to `newMathBlockState`.
 * @param editor
 * @param cursor
 * @param oldMathBlockState
 * @param newMathBlockState
 */
function setMathState(editor: TextEditor, cursor: Position, oldMathBlockState: MathBlockState, newMathBlockState: MathBlockState) {
    // Step 1: Delete old math block.
    editor.edit(editBuilder => {
        let rangeToBeDeleted: Range
        switch (oldMathBlockState) {
            case MathBlockState.NONE:
                rangeToBeDeleted = new Range(cursor, cursor);
                break;
            case MathBlockState.INLINE:
                rangeToBeDeleted = new Range(new Position(cursor.line, cursor.character - 1), new Position(cursor.line, cursor.character + 1));
                break;
            case MathBlockState.SINGLE_DISPLAYED:
                rangeToBeDeleted = new Range(new Position(cursor.line, cursor.character - 3), new Position(cursor.line, cursor.character + 3));
                break;
            case MathBlockState.MULTI_DISPLAYED:
                const startCharIndex = editor.document.lineAt(cursor.line - 1).text.length - 2;
                rangeToBeDeleted = new Range(new Position(cursor.line - 1, startCharIndex), new Position(cursor.line + 1, 2));
                break;
        }
        editBuilder.delete(rangeToBeDeleted)
    }).then(() => {
        // Step 2: Insert new math block.
        editor.edit(editBuilder => {
            let newCursor = editor.selection.active;
            let stringToBeInserted: string
            switch (newMathBlockState) {
                case MathBlockState.NONE:
                    stringToBeInserted = ''
                    break;
                case MathBlockState.INLINE:
                    stringToBeInserted = '$$'
                    break;
                case MathBlockState.SINGLE_DISPLAYED:
                    stringToBeInserted = '$$  $$'
                    break;
                case MathBlockState.MULTI_DISPLAYED:
                    stringToBeInserted = '$$\n\n$$'
                    break;
            }
            editBuilder.insert(newCursor, stringToBeInserted);
        }).then(() => {
            // Step 3: Move cursor to the middle.
            let newCursor = editor.selection.active;
            let newPosition: Position;
            switch (newMathBlockState) {
                case MathBlockState.NONE:
                    newPosition = newCursor
                    break;
                case MathBlockState.INLINE:
                    newPosition = newCursor.with(newCursor.line, newCursor.character - 1)
                    break;
                case MathBlockState.SINGLE_DISPLAYED:
                    newPosition = newCursor.with(newCursor.line, newCursor.character - 3)
                    break;
                case MathBlockState.MULTI_DISPLAYED:
                    newPosition = newCursor.with(newCursor.line - 1, 0)
                    break;
            }
            editor.selection = new Selection(newPosition, newPosition);
        })
    });
}

const transTable = [
    MathBlockState.NONE,
    MathBlockState.INLINE,
    MathBlockState.MULTI_DISPLAYED,
    MathBlockState.SINGLE_DISPLAYED
];
const reverseTransTable = new Array<MathBlockState>(...transTable).reverse();

function toggleMath(transTable: MathBlockState[]) {
    const editor = window.activeTextEditor!;
    if (!editor.selection.isEmpty) return;
    let cursor = editor.selection.active;

    let oldMathBlockState = getMathState(editor, cursor)
    let currentStateIndex = transTable.indexOf(oldMathBlockState);
    setMathState(editor, cursor, oldMathBlockState, transTable[(currentStateIndex + 1) % transTable.length])
}

function toggleList() {
    const editor = window.activeTextEditor!;
    const doc = editor.document;
    let batchEdit = new WorkspaceEdit();

    for (const selection of editor.selections) {
        if (selection.isEmpty) {
            toggleListSingleLine(doc, selection.active.line, batchEdit);
        } else {
            for (let i = selection.start.line; i <= selection.end.line; i++) {
                toggleListSingleLine(doc, i, batchEdit);
            }
        }
    }

    return workspace.applyEdit(batchEdit).then(() => fixMarker(editor));
}

function toggleListSingleLine(doc: TextDocument, line: number, wsEdit: WorkspaceEdit) {
    const lineText = doc.lineAt(line).text;
    const indentation = lineText.trim().length === 0 ? lineText.length : lineText.indexOf(lineText.trim());
    const lineTextContent = lineText.slice(indentation);
    const currentMarker = getCurrentListStart(lineTextContent);
    const nextMarker = getNextListStart(currentMarker);

    // 1. delete current list marker
    wsEdit.delete(doc.uri, new Range(line, indentation, line, getMarkerEndCharacter(currentMarker, lineText)));

    // 2. insert next list marker
    if (nextMarker !== ListMarker.EMPTY)
        wsEdit.insert(doc.uri, new Position(line, indentation), nextMarker);
}

/**
 * List candidate markers enum
 */
enum ListMarker {
    EMPTY = "",
    DASH = "- ",
    STAR = "* ",
    PLUS = "+ ",
    NUM = "1. ",
    NUM_CLOSING_PARETHESES = "1) "
}

function getListMarker(listMarker: string): ListMarker {
    if ("- " === listMarker) {
        return ListMarker.DASH;
    } else if  ("* " === listMarker) {
        return ListMarker.STAR;
    }  else if  ("+ " === listMarker) {
        return ListMarker.PLUS;
    }  else if  ("1. " === listMarker) {
        return ListMarker.NUM;
    } else if ("1) " === listMarker) {
        return ListMarker.NUM_CLOSING_PARETHESES;
    } else {
        return ListMarker.EMPTY;
    }
}

const listMarkerSimpleListStart = [ListMarker.DASH, ListMarker.STAR, ListMarker.PLUS]
const listMarkerDefaultMarkerArray = [ListMarker.DASH, ListMarker.STAR, ListMarker.PLUS, ListMarker.NUM, ListMarker.NUM_CLOSING_PARETHESES]
const listMarkerNumRegex = /^\d+\. /;
const listMarkerNumClosingParethesesRegex = /^\d+\) /;
    
function getMarkerEndCharacter(currentMarker: ListMarker, lineText: string): number {
    const indentation = lineText.trim().length === 0 ? lineText.length : lineText.indexOf(lineText.trim());
    const lineTextContent = lineText.slice(indentation);
    
    let endCharacter = indentation;
    if (listMarkerSimpleListStart.includes(currentMarker)) {
        // `- `, `* `, `+ `
        endCharacter += 2;
    } else if (listMarkerNumRegex.test(lineTextContent)) {
        // number
        const lenOfDigits = /^(\d+)\./.exec(lineText.trim())![1].length;
        endCharacter += lenOfDigits + 2;
    } else if (listMarkerNumClosingParethesesRegex.test(lineTextContent)) {
        // number with )
        const lenOfDigits = /^(\d+)\)/.exec(lineText.trim())![1].length;
        endCharacter += lenOfDigits + 2;
    }
    return endCharacter;
}

/**
 * get list start marker
 */
function getCurrentListStart(lineTextContent: string): ListMarker {
    if (lineTextContent.startsWith(ListMarker.DASH)) {
        return ListMarker.DASH;
    } else if (lineTextContent.startsWith(ListMarker.STAR)) {
        return ListMarker.STAR;
    } else if (lineTextContent.startsWith(ListMarker.PLUS)) {
        return ListMarker.PLUS;
    } else if (listMarkerNumRegex.test(lineTextContent)) {
        return ListMarker.NUM;
    } else if (listMarkerNumClosingParethesesRegex.test(lineTextContent)) {
        return ListMarker.NUM_CLOSING_PARETHESES;
    } else {
        return ListMarker.EMPTY;
    }
}

/**
 * get next candidate marker from configArray
 */
function getNextListStart(current: ListMarker): ListMarker {
    const configArray = getCandidateMarkers();
    let next = configArray[0];
    const index = configArray.indexOf(current);
    if (index >= 0 && index < configArray.length - 1)
        next = configArray[index + 1];
    return next;
}

/**
 * get candidate markers array from configuration 
 */
function getCandidateMarkers(): ListMarker[] {
    // read configArray from configuration and append space
    let configArray = workspace.getConfiguration('markdown.extension.list.toggle').get<string[]>('candidate-markers');
    if (!(configArray instanceof Array))
        return listMarkerDefaultMarkerArray;
    
    // append a space after trim, markers must end with a space and remove unknown markers
    let listMarkerArray = configArray.map((e) => getListMarker(e + " ")).filter((e) => listMarkerDefaultMarkerArray.includes(e));
    // push empty in the configArray for init status without list marker
    listMarkerArray.push(ListMarker.EMPTY);

    return listMarkerArray;
}

async function paste() {
    const editor = window.activeTextEditor!;
    const selection = editor.selection;
    if (selection.isSingleLine && !isSingleLink(editor.document.getText(selection))) {
        const text = await env.clipboard.readText();
        const textTrimmed = text.trim();
        if (isSingleLink(textTrimmed)) {
            return commands.executeCommand("editor.action.insertSnippet", { "snippet": `[$TM_SELECTED_TEXT$0](${textTrimmed})` });
        }
    }
    return commands.executeCommand("editor.action.clipboardPasteAction");
}

/**
 * Creates Regexp to check if the text is a link (further detailes in the isSingleLink() documentation).
 *
 * @return Regexp
 */
function createLinkRegex(): RegExp {
    // unicode letters range(must not be a raw string)
    const ul = '\\u00a1-\\uffff';
    // IP patterns
    const ipv4_re = '(?:25[0-5]|2[0-4]\\d|[0-1]?\\d?\\d)(?:\\.(?:25[0-5]|2[0-4]\\d|[0-1]?\\d?\\d)){3}';
    const ipv6_re = '\\[[0-9a-f:\\.]+\\]';  // simple regex (in django it is validated additionally)


    // Host patterns
    const hostname_re = '[a-z' + ul + '0-9](?:[a-z' + ul + '0-9-]{0,61}[a-z' + ul + '0-9])?';
    // Max length for domain name labels is 63 characters per RFC 1034 sec. 3.1
    const domain_re = '(?:\\.(?!-)[a-z' + ul + '0-9-]{1,63}(?<!-))*';

    const tld_re = ''
        + '\\.'                               // dot
        + '(?!-)'                             // can't start with a dash
        + '(?:[a-z' + ul + '-]{2,63}'         // domain label
        + '|xn--[a-z0-9]{1,59})'              // or punycode label
        + '(?<!-)'                            // can't end with a dash
        + '\\.?'                              // may have a trailing dot
        ;

    const host_re = '(' + hostname_re + domain_re + tld_re + '|localhost)';
    const pattern = ''
        + '^(?:[a-z0-9\\.\\-\\+]*)://'  // scheme is not validated (in django it is validated additionally)
        + '(?:[^\\s:@/]+(?::[^\\s:@/]*)?@)?'  // user: pass authentication
        + '(?:' + ipv4_re + '|' + ipv6_re + '|' + host_re + ')'
        + '(?::\\d{2,5})?'  // port
        + '(?:[/?#][^\\s]*)?'  // resource path
        + '$' // end of string
        ;

    return new RegExp(pattern, 'i');
}

/**
 * Checks if the string is a link. The list of link examples you can see in the tests file
 * `test/linksRecognition.test.ts`. This code ported from django's
 * [URLValidator](https://github.com/django/django/blob/2.2b1/django/core/validators.py#L74) with some simplifyings.
 *
 * @param text string to check
 *
 * @return boolean
 */
export function isSingleLink(text: string): boolean {
    return singleLinkRegex.test(text);
}

/** Matches the leading list marker and optional task-list checkbox of a line. */
const listItemPrefixRegex = /^(\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/;

/** Matches a thematic break, which shares its leading characters with list markers. */
const thematicBreakRegex = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;

/**
 * Returns the content range of every list-item line touched by the selection,
 * excluding the list marker (and task-list checkbox), or undefined when the
 * selection is not a list-item selection.
 *
 * Blank lines inside the selection are ignored. Anything else (a paragraph,
 * heading, blockquote, thematic break, ...) makes the whole selection fall back
 * to the default behavior.
 */
function getListItemContentRanges(document: TextDocument, selection: Selection): Range[] | undefined {
    const ranges: Range[] = [];

    for (let line = selection.start.line; line <= selection.end.line; line++) {
        const lineText = document.lineAt(line).text;
        if (lineText.trim() === '') {
            continue;
        }
        if (thematicBreakRegex.test(lineText)) {
            return undefined;
        }

        const match = listItemPrefixRegex.exec(lineText);
        if (match === null) {
            return undefined;
        }

        const contentStart = match[0].length;
        const contentEnd = lineText.trimEnd().length;
        const startCharacter = line === selection.start.line
            ? Math.max(selection.start.character, contentStart)
            : contentStart;
        const endCharacter = line === selection.end.line
            ? Math.min(selection.end.character, contentEnd)
            : contentEnd;
        if (startCharacter < endCharacter) {
            ranges.push(new Range(line, startCharacter, line, endCharacter));
        }
    }

    return ranges.length > 0 ? ranges : undefined;
}

/**
 * Toggles `startPtn`/`endPtn` around the content of each selected list item,
 * instead of around the whole selection.
 *
 * Wrapping a selection that spans several list items puts one marker before the
 * first list marker and the other after the last item (`**- one\n- two**`).
 * Emphasis cannot cross the block boundary between list items, so that Markdown
 * is invalid. Wrapping each item's content keeps the markers inside one block.
 *
 * @returns true when the selection was handled, false to use the default behavior.
 */
function wrapListItemContent(editor: TextEditor, wsEdit: WorkspaceEdit, shifts: [Position, number][], newSelections: Selection[], i: number, selection: Selection, shift: number, startPtn: string, endPtn: string): boolean {
    const ranges = getListItemContentRanges(editor.document, selection);
    if (ranges === undefined) {
        return false;
    }

    let lastDelta = 0;
    for (const range of ranges) {
        const text = editor.document.getText(range);
        const wrapped = isWrapped(text, startPtn, endPtn);
        lastDelta = wrapped
            ? -(startPtn.length + endPtn.length)
            : startPtn.length + endPtn.length;
        wsEdit.replace(editor.document.uri, range, wrapped
            ? text.slice(startPtn.length, text.length - endPtn.length)
            : startPtn + text + endPtn);
        shifts.push([range.end, lastDelta]);
    }

    // The start is unaffected (the first marker goes at or after it). The end
    // only moves when the last edited line is also the last selected line.
    const lastRange = ranges[ranges.length - 1];
    const endDelta = lastRange.end.line === selection.end.line ? lastDelta : 0;
    newSelections[i] = new Selection(
        selection.start.with({ character: selection.start.character + shift }),
        selection.end.with({ character: selection.end.character + shift + endDelta })
    );

    return true;
}

// Read PR #1052 before touching this please!
function styleByWrapping(startPattern: string, endPattern = startPattern) {
    const editor = window.activeTextEditor!;
    let selections = editor.selections;

    let batchEdit = new WorkspaceEdit();
    let shifts: [Position, number][] = [];
    let newSelections: Selection[] = selections.slice();

    for (const [i, selection] of selections.entries()) {

        let cursorPos = selection.active;
        const shift = shifts.map(([pos, s]) => (selection.start.line == pos.line && selection.start.character >= pos.character) ? s : 0)
            .reduce((a, b) => a + b, 0);

        if (selection.isEmpty) {
            const context = getContext(editor, cursorPos, startPattern, endPattern);

            // No selected text
            if (
                startPattern === endPattern &&
                ["**", "*", "__", "_"].includes(startPattern) &&
                context === `${startPattern}text|${endPattern}`
            ) {
                // `**text|**` to `**text**|`
                let newCursorPos = cursorPos.with({ character: cursorPos.character + shift + endPattern.length });
                newSelections[i] = new Selection(newCursorPos, newCursorPos);
                continue;
            } else if (context === `${startPattern}|${endPattern}`) {
                // `**|**` to `|`
                let start = cursorPos.with({ character: cursorPos.character - startPattern.length });
                let end = cursorPos.with({ character: cursorPos.character + endPattern.length });
                wrapRange(editor, batchEdit, shifts, newSelections, i, shift, cursorPos, new Range(start, end), false, startPattern, endPattern);
            } else {
                // Select word under cursor
                let wordRange = editor.document.getWordRangeAtPosition(cursorPos);
                if (wordRange == undefined) {
                    wordRange = selection;
                }
                // One special case: toggle strikethrough in task list
                const currentTextLine = editor.document.lineAt(cursorPos.line);
                if (startPattern === '~~' && /^\s*[\*\+\-] (\[[ x]\] )? */g.test(currentTextLine.text)) {
                    wordRange = currentTextLine.range.with(new Position(cursorPos.line, currentTextLine.text.match(/^\s*[\*\+\-] (\[[ x]\] )? */g)![0].length));
                }
                wrapRange(editor, batchEdit, shifts, newSelections, i, shift, cursorPos, wordRange, false, startPattern, endPattern);
            }
        } else {
            // Text selected
            if (!wrapListItemContent(editor, batchEdit, shifts, newSelections, i, selection, shift, startPattern, endPattern)) {
                wrapRange(editor, batchEdit, shifts, newSelections, i, shift, cursorPos, selection, true, startPattern, endPattern);
            }
        }
    }

    return workspace.applyEdit(batchEdit).then(() => {
        editor.selections = newSelections;
    });
}

/**
 * Add or remove `startPattern`/`endPattern` according to the context
 * @param editor
 * @param options The undo/redo behavior
 * @param cursor cursor position
 * @param range range to be replaced
 * @param isSelected is this range selected
 * @param startPtn
 * @param endPtn
 */
function wrapRange(editor: TextEditor, wsEdit: WorkspaceEdit, shifts: [Position, number][], newSelections: Selection[], i: number, shift: number, cursor: Position, range: Range, isSelected: boolean, startPtn: string, endPtn: string) {
    let text = editor.document.getText(range);
    const prevSelection = newSelections[i];
    const ptnLength = (startPtn + endPtn).length;

    let newCursorPos = cursor.with({ character: cursor.character + shift });
    let newSelection: Selection;
    if (isWrapped(text, startPtn, endPtn)) {
        // remove start/end patterns from range
        wsEdit.replace(editor.document.uri, range, text.substr(startPtn.length, text.length - ptnLength));

        shifts.push([range.end, -ptnLength]);

        // Fix cursor position
        if (!isSelected) {
            if (!range.isEmpty) { // means quick styling
                if (cursor.character == range.end.character) {
                    newCursorPos = cursor.with({ character: cursor.character + shift - ptnLength });
                } else {
                    newCursorPos = cursor.with({ character: cursor.character + shift - startPtn.length });
                }
            } else { // means `**|**` -> `|`
                newCursorPos = cursor.with({ character: cursor.character + shift + startPtn.length });
            }
            newSelection = new Selection(newCursorPos, newCursorPos);
        } else {
            newSelection = new Selection(
                prevSelection.start.with({ character: prevSelection.start.character + shift }),
                prevSelection.end.with({ character: prevSelection.end.character + shift - ptnLength })
            );
        }
    } else {
        // add start/end patterns around range
        wsEdit.replace(editor.document.uri, range, startPtn + text + endPtn);

        shifts.push([range.end, ptnLength]);

        // Fix cursor position
        if (!isSelected) {
            if (!range.isEmpty) { // means quick styling
                if (cursor.character == range.end.character) {
                    newCursorPos = cursor.with({ character: cursor.character + shift + ptnLength });
                } else {
                    newCursorPos = cursor.with({ character: cursor.character + shift + startPtn.length });
                }
            } else { // means `|` -> `**|**`
                newCursorPos = cursor.with({ character: cursor.character + shift + startPtn.length });
            }
            newSelection = new Selection(newCursorPos, newCursorPos);
        } else {
            newSelection = new Selection(
                prevSelection.start.with({ character: prevSelection.start.character + shift }),
                prevSelection.end.with({ character: prevSelection.end.character + shift + ptnLength })
            );
        }
    }

    newSelections[i] = newSelection;
}

function isWrapped(text: string, startPattern: string, endPattern: string): boolean {
    return text.startsWith(startPattern) && text.endsWith(endPattern);
}

function getContext(editor: TextEditor, cursorPos: Position, startPattern: string, endPattern: string): string {
    let startPositionCharacter = cursorPos.character - startPattern.length;
    let endPositionCharacter = cursorPos.character + endPattern.length;

    if (startPositionCharacter < 0) {
        startPositionCharacter = 0;
    }

    let leftText = editor.document.getText(new Range(cursorPos.line, startPositionCharacter, cursorPos.line, cursorPos.character));
    let rightText = editor.document.getText(new Range(cursorPos.line, cursorPos.character, cursorPos.line, endPositionCharacter));

    if (rightText == endPattern) {
        if (leftText == startPattern) {
            return `${startPattern}|${endPattern}`;
        } else {
            return `${startPattern}text|${endPattern}`;
        }
    }
    return '|';
}