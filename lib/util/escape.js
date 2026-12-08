'use strict';

// See http://www.robvanderwoude.com/escapechars.php
// Note that % is not included because escaping it with ^ doesn't prevent %VAR% expansion if
// a variable named `VAR^` exists, see `escapePercent()` below
const metaCharsRegExp = /([()\][!^"`<>&|;, *?])/g;

// cmd.exe treats CR and LF as command separators and there's no way to escape them
// Allowing them would enable command injection, so we reject them instead
const lineBreakRegExp = /[\r\n]/;

function assertNoLineBreaks(arg) {
    if (lineBreakRegExp.test(arg)) {
        throw new TypeError('The command and its arguments cannot contain line breaks when executed through cmd.exe');
    }
}

// %VAR% is expanded even inside double quotes or when escaped with ^, so we replace % with %%cd:~,%
// The latter is an empty substring of the %cd% dynamic variable, which interrupts the expansion
// This must be done after escaping meta chars, as the replacement must not be escaped itself
function escapePercent(arg) {
    return arg.replace(/%/g, '%%cd:~,%');
}

// Quotes an argument so that it's parsed back by programs following the Microsoft C runtime rules
function quoteArgument(arg, escapedQuote) {
    // Algorithm below is based on https://qntm.org/cmd
    // It's slightly altered to disable JS backtracking to avoid hanging on specially crafted input
    // Please see https://github.com/moxystudio/node-cross-spawn/pull/160 for more information

    // Sequence of backslashes followed by a double quote:
    // double up all the backslashes and escape the double quote
    arg = arg.replace(/(?=(\\+?)?)\1"/g, `$1$1${escapedQuote}`);

    // Sequence of backslashes followed by the end of the string
    // (which will become a double quote later):
    // double up all the backslashes
    arg = arg.replace(/(?=(\\+?)?)\1$/, '$1$1');

    // All other backslashes occur literally

    // Quote the whole thing:
    return `"${arg}"`;
}

function escapeCommand(arg) {
    assertNoLineBreaks(arg);

    // Escape meta chars and neutralize %VAR% expansion
    arg = escapePercent(arg.replace(metaCharsRegExp, '^$1'));

    return arg;
}

function escapeArgument(arg) {
    // Convert to string
    arg = `${arg}`;

    assertNoLineBreaks(arg);

    // Quote the whole thing, escaping double quotes with a backslash
    arg = quoteArgument(arg, '\\"');

    // Escape meta chars and neutralize %VAR% expansion
    arg = escapePercent(arg.replace(metaCharsRegExp, '^$1'));

    return arg;
}

// Batch files (.bat and .cmd) usually proxy their arguments with %* or read them with "%~1",
// which makes cmd.exe parse them a second time, after ^ escapes have already been consumed
// Instead of escaping meta chars with ^, we rely on double quotes, which keep meta chars literal in both parses
// This is the same approach taken by Rust after BatBadBut (CVE-2024-24576)

function escapeBatchCommand(arg) {
    assertNoLineBreaks(arg);

    // Command names can't contain double quotes, so we just need to quote it
    return `"${escapePercent(arg)}"`;
}

function escapeBatchArgument(arg) {
    // Convert to string
    arg = `${arg}`;

    assertNoLineBreaks(arg);

    // Quote the whole thing, escaping double quotes by doubling them, which keeps cmd.exe's quoting balanced
    return escapePercent(quoteArgument(arg, '""'));
}

module.exports.command = escapeCommand;
module.exports.argument = escapeArgument;
module.exports.batchCommand = escapeBatchCommand;
module.exports.batchArgument = escapeBatchArgument;
