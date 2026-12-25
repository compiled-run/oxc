//! The `;` Oxfmt prints before and after markup, and why the lift removes both.
//!
//! Oxfmt formats the legal-TSX copy, where an element that stands on its own is an expression
//! statement. It therefore ends it with `;`, or, under `semi: false`, prints a `;` in front of it,
//! because `const x = f()` followed by `<div>` on the next line is a comparison in JavaScript.
//! TSUI has neither need: an element is what a block renders, nobody writes a `;` after one, and a
//! committed markup opening that leads its line begins a statement, which is the rule
//! `scan_region` applies through `line_leading_markup_starts_a_statement`.
//!
//! Both passes are deliberately narrow, and start from the elements the scan of the lifted text
//! recorded at statement position. A `;` that is JSX text, sits inside a string, template or
//! comment, or ends a statement an element is only part of, such as `const a = <b />;`, is never a
//! candidate.
//!
//! The `;` in front goes when it is the first non-blank byte on its line, which is the only shape
//! Oxfmt prints, and the line-leading rule admits the opening without it.
//!
//! The `;` behind goes unless what follows would then be read as part of the element's statement:
//! anything on the same line, or a next line that starts with `(`, `[`, a template literal, `+`,
//! `-` or `/`. It also stays on an element the author told the formatter to ignore.
//!
//! The lift's structural fingerprint check runs on the result as before.

use crate::{
    diagnostics::ProjectionError,
    model::{ByteSpan, Overlay},
    parser_scanner::{Scanner, admits_line_leading_markup},
};

/// Removes the semicolons described above and returns the text with the overlay of its final
/// form, so the caller's fingerprint check sees exactly what the caller returns.
pub(super) fn lift_markup_semicolons(lifted: String) -> Result<(String, Overlay), ProjectionError> {
    let (overlay, elements) = Scanner::new_for_parser(&lifted).finish_with_markup_statements()?;
    let mut semicolons = Vec::new();
    for element in elements {
        semicolons.extend(guard_before(&lifted, element));
        semicolons.extend(terminator_after(&lifted, element));
    }
    if semicolons.is_empty() {
        return Ok((lifted, overlay));
    }
    // The elements arrive in source order of their openings, but one can end inside another, and
    // the removal below slices forward: an out-of-order offset would be a panic.
    semicolons.sort_unstable();
    semicolons.dedup();
    let mut output = String::with_capacity(lifted.len());
    let mut copied = 0usize;
    for semicolon in semicolons {
        output.push_str(&lifted[copied..semicolon]);
        copied = semicolon + 1;
    }
    output.push_str(&lifted[copied..]);
    let rescanned = Scanner::new_for_parser(&output).finish()?;
    Ok((output, rescanned))
}

fn is_line_terminator(character: char) -> bool {
    // Every line terminator recognized by the scanner, including preserved LS/PS.
    matches!(character, '\n' | '\r' | '\u{2028}' | '\u{2029}')
}

fn line_start(text: &str, index: usize) -> usize {
    text[..index]
        .char_indices()
        .rfind(|(_, character)| is_line_terminator(*character))
        .map_or(0, |(at, character)| at + character.len_utf8())
}

/// The ASI guard that leads the line of `element`.
fn guard_before(lifted: &str, element: ByteSpan) -> Option<usize> {
    let opening = element.start as usize;
    let semicolon = opening.checked_sub(1)?;
    let bytes = lifted.as_bytes();
    if bytes[semicolon] != b';' {
        return None;
    }
    let line_start = line_start(lifted, semicolon);
    if !bytes[line_start..semicolon].iter().all(u8::is_ascii_whitespace) {
        return None;
    }
    // The line as it would read without the guard, behind a terminator so the opening leads
    // its line the way the rule requires. Nothing before that terminator matters to the rule:
    // a line-leading markup opening never continues the line above it.
    let candidate = format!("\n{}{}", &lifted[line_start..semicolon], &lifted[opening..]);
    admits_line_leading_markup(&candidate, 1 + semicolon - line_start).then_some(semicolon)
}

/// The `;` that ends the statement `element` is.
fn terminator_after(lifted: &str, element: ByteSpan) -> Option<usize> {
    let semicolon = element.end as usize;
    if lifted.as_bytes().get(semicolon) != Some(&b';') || is_ignored(lifted, element.start as usize)
    {
        return None;
    }
    let (next, leads_its_line) = next_token(lifted, semicolon + 1);
    match lifted[next..].chars().next() {
        None | Some('}') => Some(semicolon),
        _ if !leads_its_line => None,
        Some('(' | '[' | '`' | '+' | '-' | '/') => None,
        Some('<') => {
            let line = &lifted[line_start(lifted, next)..];
            let candidate = format!("\n{line}");
            let at = 1 + line.len() - lifted[next..].len();
            admits_line_leading_markup(&candidate, at).then_some(semicolon)
        }
        Some(_) => Some(semicolon),
    }
}

/// Where the first token at or after `index` starts, and whether a line break comes before it.
fn next_token(text: &str, mut index: usize) -> (usize, bool) {
    let mut leads_its_line = false;
    loop {
        let rest = &text[index..];
        let trimmed = rest.trim_start_matches(|character: char| {
            leads_its_line |= is_line_terminator(character);
            character.is_whitespace()
        });
        index += rest.len() - trimmed.len();
        let comment = if trimmed.starts_with("//") {
            trimmed.find(is_line_terminator).unwrap_or(trimmed.len())
        } else if trimmed.starts_with("/*") {
            trimmed.find("*/").map_or(trimmed.len(), |end| end + 2)
        } else {
            return (index, leads_its_line);
        };
        leads_its_line |= trimmed[..comment].contains(is_line_terminator);
        index += comment;
    }
}

/// Whether the comment right above the element tells the formatter to leave it as written.
fn is_ignored(lifted: &str, opening: usize) -> bool {
    let before = lifted[..opening].trim_end();
    let comment = &before[line_start(before, before.len())..];
    comment.contains("oxfmt-ignore") || comment.contains("prettier-ignore")
}
