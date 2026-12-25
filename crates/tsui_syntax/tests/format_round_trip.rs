//! The checked lift has to survive canonical Oxfmt's line breaking, not just its own
//! projection text.
//!
//! Every test in this crate before this file lifted `projection.source()` verbatim: the
//! projection exactly as it was built, on one line, with no formatter in between. The
//! formatter is the whole point of the projection, and it reflows. A call whose arguments
//! do not fit the print width gets broken across lines, and a broken call gets a trailing
//! comma after its last argument. That is ordinary, correct Oxfmt output, and the lift has
//! to read it.
//!
//! `reflow_broken_calls` below reproduces that one transformation on the scaffold calls the
//! lift parses by hand, which is what a deep or wide `@for` header really receives. The
//! end-to-end proof against the real formatter lives in `tsui_format`, which owns it; these
//! tests keep this crate's own contract honest without giving it a formatter dependency.

use tsui_syntax::{lift_formatted, project_for_format, scan};

/// Inserts the trailing comma canonical Oxfmt writes when it breaks the `@for` header's
/// inner `index` and `key` helper calls across lines.
///
/// Scaffold end markers are spelled `/*_<prefix>_<kind><ordinal>E__*/`, and the inner
/// helper call closes on the first `)` after one. Only `I` (index) and `K` (key) name an
/// inner call; `R` (the right-hand expression) and `N` (a wrapper body) sit inside calls
/// that continue past their marker, so they are left alone.
fn reflow_broken_calls(projected: &str) -> String {
    const MARKER_END: &str = "E__*/";

    let bytes = projected.as_bytes();
    let mut output = String::with_capacity(projected.len() + 64);
    let mut copied = 0usize;
    let mut search = 0usize;
    while let Some(offset) = projected[search..].find(MARKER_END) {
        let kind_at = search + offset;
        let marker_end = kind_at + MARKER_END.len();
        search = marker_end;

        let mut ordinal_start = kind_at;
        while ordinal_start > 0 && bytes[ordinal_start - 1].is_ascii_digit() {
            ordinal_start -= 1;
        }
        if ordinal_start == kind_at {
            continue;
        }
        if !matches!(bytes.get(ordinal_start - 1), Some(b'I' | b'K')) {
            continue;
        }

        let Some(close) = projected[marker_end..].find(')') else { continue };
        let close = marker_end + close;
        output.push_str(&projected[copied..close]);
        output.push_str(",\n          ");
        copied = close;
    }
    output.push_str(&projected[copied..]);
    output
}

fn assert_lifts_the_same_broken_or_not(source: &str, controls: usize) {
    let projection = project_for_format(source, &scan(source).unwrap()).unwrap();
    let straight = lift_formatted(projection.source(), source, &projection).unwrap();

    let broken = reflow_broken_calls(projection.source());
    assert_ne!(broken, projection.source(), "the reflow did not change anything to test");

    let lifted = lift_formatted(&broken, source, &projection)
        .unwrap_or_else(|error| panic!("broken-call lift failed: {error}\n{broken}"));

    assert!(!lifted.contains("_t"), "a scaffold identifier survived the lift: {lifted}");
    assert_eq!(scan(&lifted).unwrap().control_count(), controls);
    assert_eq!(
        lifted.split_ascii_whitespace().collect::<Vec<_>>(),
        straight.split_ascii_whitespace().collect::<Vec<_>>(),
        "breaking the scaffold calls changed the lifted program"
    );
}

#[test]
fn keyed_header_lifts_when_its_key_helper_call_is_broken() {
    assert_lifts_the_same_broken_or_not(
        "function View() @{<ul>@for(const row of rows;key row.id){<li>{row.label}</li>}</ul>}",
        1,
    );
}

#[test]
fn indexed_header_lifts_when_its_index_helper_call_is_broken() {
    assert_lifts_the_same_broken_or_not(
        "function View() @{<ul>@for(const row of rows;index position){<li>{position}</li>}</ul>}",
        1,
    );
}

#[test]
fn annotated_header_lifts_when_both_helper_calls_are_broken() {
    assert_lifts_the_same_broken_or_not(
        concat!(
            "function View() @{<ul>@for(const row of rows;index position;key row.id)",
            "{<li>{position}{row.label}</li>}@empty{<i/>}</ul>}"
        ),
        1,
    );
}

#[test]
fn header_inside_a_try_arm_lifts_when_its_helper_calls_are_broken() {
    // The shape that reached this defect from real code: a keyed `@for` two element
    // levels inside a `@try` arm. The nesting is what pushes the header past the print
    // width, so the formatter breaks the inner calls that the lift then has to read.
    assert_lifts_the_same_broken_or_not(
        concat!(
            "function View() @{<div>@try{<Frame><ul>",
            "@for(const row of rows;key row.id){<li>{row.label}</li>}",
            "</ul></Frame>}@pending{<p>loading</p>}@catch{<p>failed</p>}</div>}"
        ),
        2,
    );
}

#[test]
fn nested_headers_lift_when_every_helper_call_is_broken() {
    assert_lifts_the_same_broken_or_not(
        concat!(
            "function View() @{<main>",
            "@for(const row of rows;index outer;key row.id){<section>",
            "@for(const item of row.items;index inner;key item.id){<p>{inner}</p>}",
            "@empty{<i/>}</section>}@empty{<b/>}</main>}"
        ),
        2,
    );
}

#[test]
fn breaking_a_scaffold_call_does_not_make_the_lift_accept_a_changed_scaffold() {
    // Tolerating the formatter's trailing comma must not weaken the check that makes
    // oxfmt fail safe. A scaffold whose identity really did change still has to be
    // rejected, broken across lines or not.
    let source = "function View() @{<ul>@for(const row of rows;key row.id){<li/>}</ul>}";
    let projection = project_for_format(source, &scan(source).unwrap()).unwrap();
    let broken = reflow_broken_calls(projection.source());

    for tampered in [
        broken.replacen("_KH0_", "_KH9_", 1),
        broken.replacen("_HE0_", "_HE9_", 1),
        broken.replacen("_H0_(", "_H9_(", 1),
    ] {
        assert!(
            lift_formatted(&tampered, source, &projection).is_err(),
            "a changed scaffold lifted anyway: {tampered}"
        );
    }
}

/// The four trailing controls, each written after a sibling statement on its own line, with and
/// without the sibling's authored semicolon. Issue #8 defect 2: the semicolon-less sibling left the
/// control in expression context, which gave it the wrapper-call scaffold, which made the sibling's
/// semicolon load-bearing scaffold structure — so Oxfmt's `semi` normalisation refused the lift.
const TRAILING_CONTROL_BODIES: [&str; 4] = [
    "@if (d) {\n    <main>a</main>\n  }",
    "@for (const x of d) {\n    <main>a</main>\n  }",
    "@switch (d) {\n    @case (1): {\n      <main>a</main>\n    }\n  }",
    "@try {\n    <main>a</main>\n  } @catch (e) {\n    <b>{e}</b>\n  }",
];

fn trailing_control_source(body: &str, semicolon: bool) -> String {
    let semicolon = if semicolon { ";" } else { "" };
    format!("function D() @{{\n  const d = get(){semicolon}\n  {body}\n}}\n")
}

/// Rewrites the sibling statement's semicolon inside the already-built projection exactly the way
/// Oxfmt's `semi` option does, leaving every scaffold and marker byte alone.
fn flip_sibling_semicolon(projected: &str) -> String {
    if projected.contains("get();") {
        projected.replacen("get();", "get()", 1)
    } else {
        projected.replacen("get()", "get();", 1)
    }
}

#[test]
fn a_trailing_control_lifts_when_oxfmt_flips_its_sibling_semicolon() {
    for body in TRAILING_CONTROL_BODIES {
        for authored_semicolon in [false, true] {
            let source = trailing_control_source(body, authored_semicolon);
            let overlay = scan(&source).unwrap_or_else(|error| panic!("scan `{source}`: {error}"));
            let controls = overlay.control_count();
            let projection = project_for_format(&source, &overlay)
                .unwrap_or_else(|error| panic!("project `{source}`: {error}"));

            let flipped = flip_sibling_semicolon(projection.source());
            assert_ne!(
                flipped,
                projection.source(),
                "the semicolon flip did not change anything to test in `{source}`"
            );

            let lifted = lift_formatted(&flipped, &source, &projection).unwrap_or_else(|error| {
                panic!("flipped-semicolon lift failed for `{source}`: {error}\n{flipped}")
            });
            assert!(!lifted.contains("_t"), "a scaffold identifier survived the lift: {lifted}");
            let relifted =
                scan(&lifted).unwrap_or_else(|error| panic!("rescan `{lifted}`: {error}"));
            assert_eq!(relifted.control_count(), controls, "control count changed: {lifted}");
        }
    }
}

#[test]
fn a_trailing_control_takes_no_wrapper_scaffold_whichever_way_its_sibling_ends() {
    // The scaffold is what coupled the control to its sibling's semicolon. A control that leads its
    // line is a statement, so the projection must spell it as one — with a plain marker comment and
    // no generator wrapper — exactly as it does after an authored `;`.
    for body in TRAILING_CONTROL_BODIES {
        let with = trailing_control_source(body, true);
        let without = trailing_control_source(body, false);
        let projected_with =
            project_for_format(&with, &scan(&with).unwrap()).unwrap().source().to_owned();
        let projected_without =
            project_for_format(&without, &scan(&without).unwrap()).unwrap().source().to_owned();

        assert_eq!(
            projected_with.replacen("get();", "get()", 1),
            projected_without,
            "dropping the sibling semicolon changed the projected structure of `{body}`"
        );
    }
}

/// A markup close — `/>`, `</>`, or `</name>` — ends a complete element, so a line-leading
/// control after one opens a statement exactly as it does after a `;`. Reading the `>` as
/// operand-demanding held the control in expression context, where the wrapper scaffold made the
/// element's own bytes load-bearing: Oxfmt wrapping the element in `(...)` or writing a `;`
/// changed the byte before the control and the lift's rescan rejected its own output.
const MARKUP_CLOSE_BODIES: [(&str, &str); 3] = [
    ("const d = <a x=\"1\" />", "const d = (\n      <a x=\"1\" />\n    )"),
    ("const d = <a>x</a>", "const d = (\n      <a>x</a>\n    )"),
    ("<a x=\"1\" />", "<a x=\"1\" />;"),
];

fn markup_close_source(before: &str) -> String {
    format!("function D() @{{\n  {before}\n  @if (d) {{\n    <main>a</main>\n  }}\n}}\n")
}

#[test]
fn a_line_leading_control_after_a_markup_close_is_a_statement() {
    // Whichever way the element ends, the control leads its line after a complete expression, so
    // the projection spells it as a statement — the plain marker comment, no generator wrapper.
    for (before, _) in MARKUP_CLOSE_BODIES {
        let source = markup_close_source(before);
        let projection = project_for_format(&source, &scan(&source).unwrap())
            .unwrap_or_else(|error| panic!("project `{source}`: {error}"));
        assert!(
            !projection.source().contains("_W"),
            "markup close left the control in expression context: {}",
            projection.source()
        );
    }
}

#[test]
fn a_control_after_a_markup_close_lifts_when_oxfmt_rewrites_the_element() {
    // `flip_sibling_semicolon`'s sibling: the element in front of the control, rewritten the way
    // canonical Oxfmt writes it — wrapped in parens once it breaks, or `;`-terminated — leaves the
    // control's statement context unchanged, so the lift has to accept its own output.
    for (before, after) in MARKUP_CLOSE_BODIES {
        let source = markup_close_source(before);
        let overlay = scan(&source).unwrap_or_else(|error| panic!("scan `{source}`: {error}"));
        let controls = overlay.control_count();
        let projection = project_for_format(&source, &overlay)
            .unwrap_or_else(|error| panic!("project `{source}`: {error}"));

        let rewritten = projection.source().replacen(before, after, 1);
        assert_ne!(
            rewritten,
            projection.source(),
            "the element rewrite did not change anything to test in `{source}`"
        );

        let lifted = lift_formatted(&rewritten, &source, &projection).unwrap_or_else(|error| {
            panic!("rewritten-element lift failed for `{source}`: {error}\n{rewritten}")
        });
        assert!(!lifted.contains("_t"), "a scaffold identifier survived the lift: {lifted}");
        let relifted = scan(&lifted).unwrap_or_else(|error| panic!("rescan `{lifted}`: {error}"));
        assert_eq!(relifted.control_count(), controls, "control count changed: {lifted}");
    }
}

#[test]
fn a_control_that_really_continues_an_expression_keeps_its_wrapper_scaffold() {
    // The line-leading rule is a deny-list, so the tokens that demand an operand must still hold
    // the control in expression context. Each of these would otherwise be reclassified by the
    // newline alone.
    for source in [
        "function D() @{\n  const d = get()\n  const e =\n    @if (d) {\n      <main>a</main>\n    }\n  <b>{e}</b>\n}\n",
        "function D() @{\n  const d = get()\n  const e = [\n    @if (d) {\n      <main>a</main>\n    }\n  ]\n  <b>{e}</b>\n}\n",
        "function D() @{\n  const d = get()\n  const e = () =>\n    @if (d) {\n      <main>a</main>\n    }\n  <b>{e()}</b>\n}\n",
        "function D() @{\n  const d = get()\n  const e = d ?\n    @if (d) {\n      <main>a</main>\n    } : null\n  <b>{e}</b>\n}\n",
        // A comparison whose left operand ends in `/` or `</name` without being markup: a regex,
        // a block comment, and a regex whose body ends in `</g`.
        "function D() @{\n  const d = get()\n  const e = /re/ >\n    @if (d) {\n      <main>a</main>\n    }\n  <b>{e}</b>\n}\n",
        "function D() @{\n  const d = get()\n  const e = d /* n */ >\n    @if (d) {\n      <main>a</main>\n    }\n  <b>{e}</b>\n}\n",
        "function D() @{\n  const d = get()\n  const e = /a</g >\n    @if (d) {\n      <main>a</main>\n    }\n  <b>{e}</b>\n}\n",
    ] {
        let overlay = scan(source).unwrap_or_else(|error| panic!("scan `{source}`: {error}"));
        let projection = project_for_format(source, &overlay)
            .unwrap_or_else(|error| panic!("project `{source}`: {error}"));
        assert!(
            projection.source().contains("_W0_("),
            "the expression-position control lost its wrapper scaffold: {}",
            projection.source()
        );
        let lifted = lift_formatted(projection.source(), source, &projection)
            .unwrap_or_else(|error| panic!("lift `{source}`: {error}"));
        assert!(!lifted.contains("_t"), "a scaffold identifier survived the lift: {lifted}");
        assert_eq!(
            scan(&lifted).unwrap().control_count(),
            overlay.control_count(),
            "control count changed: {lifted}"
        );
    }
}

fn lift_verbatim(source: &str) -> String {
    let overlay = scan(source).unwrap_or_else(|error| panic!("scan `{source}`: {error}"));
    let projection = project_for_format(source, &overlay)
        .unwrap_or_else(|error| panic!("project `{source}`: {error}"));
    lift_formatted(projection.source(), source, &projection)
        .unwrap_or_else(|error| panic!("lift `{source}`: {error}\n{}", projection.source()))
}

/// Oxfmt ends an element that stands on its own with `;`, as the statement it is in the TSX copy.
/// Each source here holds that `;` in one place an element can stand, and the lift drops it.
#[test]
fn no_place_an_element_can_stand_keeps_its_semicolon() {
    for (place, source) in [
        ("a component body", "function A() @{\n  <p>x</p>;\n}\n"),
        ("after a statement", "function A() @{\n  const a = 1;\n  <p>{a}</p>;\n}\n"),
        ("a self-closing element", "function A() @{\n  <B />;\n}\n"),
        ("a member element", "function A() @{\n  <B.C />;\n}\n"),
        ("a fragment", "function A() @{\n  <>x</>;\n}\n"),
        ("a dynamic tag", "function A() @{\n  <{Tag}>x</{Tag}>;\n}\n"),
        ("a self-closing dynamic tag", "function A() @{\n  <{Tag} />;\n}\n"),
        ("an element with type arguments", "function A() @{\n  <List<string> />;\n}\n"),
        ("a style element", "function A() @{\n  <p />;\n  <style>.a{color:red}</style>;\n}\n"),
        ("an @if", "function A() @{\n  @if (a) {\n    <b />;\n  }\n}\n"),
        ("an @else", "function A() @{\n  @if (a) {\n    <b />;\n  } @else {\n    <i />;\n  }\n}\n"),
        (
            "an @else if",
            "function A() @{\n  @if (a) {\n    <b />;\n  } @else if (c) {\n    <i />;\n  }\n}\n",
        ),
        ("a @for", "function A() @{\n  @for (const a of b; key a.id) {\n    <i>{a}</i>;\n  }\n}\n"),
        (
            "an @empty",
            "function A() @{\n  @for (const a of b) {\n    <i />;\n  } @empty {\n    <b />;\n  }\n}\n",
        ),
        (
            "a @case and a @default",
            "function A() @{\n  @switch (a) {\n    @case 1: {\n      <i />;\n    }\n    @default: {\n      <b />;\n    }\n  }\n}\n",
        ),
        (
            "a @try, a @pending and a @catch",
            "function A() @{\n  @try {\n    <i />;\n  } @pending {\n    <b />;\n  } @catch (e) {\n    <u>{e}</u>;\n  }\n}\n",
        ),
        (
            "a control inside an element",
            "function A() @{\n  <ul>\n    @for (const a of b) {\n      <li>{a}</li>;\n    }\n  </ul>;\n}\n",
        ),
        ("a control used as a value", "const a = @if (b) {\n  <i />;\n} @else {\n  <b />;\n};\n"),
        ("a code block used as a value", "const a = @{\n  const b = 1;\n  <i>{b}</i>;\n};\n"),
        (
            "a callback child",
            "function A() @{\n  <B>\n    {() => {\n      <i />;\n    }}\n  </B>;\n}\n",
        ),
        (
            "a render attribute",
            "function A() @{\n  <B\n    c={() => {\n      <i />;\n    }}\n  />;\n}\n",
        ),
        ("a plain function", "function a() {\n  <p />;\n  return null;\n}\n"),
        ("an if without braces", "function A() {\n  if (a)\n    <p />;\n  return null;\n}\n"),
        ("the top level", "<p>x</p>;\n"),
        ("before a comment on its line", "function A() @{\n  <p />; // c\n}\n"),
        ("before a comment on the next line", "function A() @{\n  <p />;\n  /* c */\n}\n"),
        ("before a control", "function a() {\n  <p />;\n  @if (b) {\n    <i />;\n  }\n}\n"),
        ("before an object or a block", "function a() {\n  <p />;\n  {\n    b();\n  }\n}\n"),
        ("on one line", "function A() @{ <p />; }\n"),
        ("a CRLF file", "function A() @{\r\n  <p />;\r\n  <style>.a{}</style>;\r\n}\r\n"),
        ("a CR file", "function A() @{\r  <p />;\r  <style>.a{}</style>;\r}\r"),
    ] {
        // Every `>` these sources put a `;` behind ends an element that stands on its own.
        let expected = source.replace(">;", ">");
        assert_ne!(expected, source, "{place} holds no semicolon to drop");
        // Without Oxfmt in between, the header of a `@catch` keeps a second space.
        let lift = |source: &str| lift_verbatim(source).replace("@catch  (", "@catch (");
        let lifted = lift(source);
        assert_eq!(lifted, expected, "{place}");
        // What the author would now write comes back as it is.
        assert_eq!(lift(&lifted), lifted, "{place}, a second time");
    }
}

#[test]
fn a_semicolon_that_is_not_an_elements_own_stays() {
    for (why, source) in [
        ("a variable", "const a = <p />;\n"),
        ("a variable on its own line", "const a =\n  <p />;\n"),
        ("a return", "function A() {\n  return <p />;\n}\n"),
        ("an arrow function", "const a = () => <p />;\n"),
        ("a condition", "const a = b ? <i /> : <p />;\n"),
        ("an export", "export default <p />;\n"),
        ("a class field", "class A {\n  b = <p />;\n}\n"),
        ("an assignment", "function A() {\n  a = <p />;\n}\n"),
        ("text", "function A() @{\n  <p>\n    <b />;\n    a &gt;; b\n  </p>\n}\n"),
        ("a string", "function A() @{\n  const a = \"<p />;\";\n  <p />\n}\n"),
        ("a template", "function A() @{\n  const a = `\n<p />;\n`;\n  <p />\n}\n"),
        ("a comment", "function A() @{\n  // <p />;\n  /*\n  <p />;\n  */\n  <p />\n}\n"),
        ("a call on the next line", "function a() {\n  <p />;\n  (b as C).d();\n}\n"),
        ("an array on the next line", "function a() {\n  <p />;\n  [b].forEach(c);\n}\n"),
        ("a template on the next line", "function a() {\n  <p />;\n  `b`.trim();\n}\n"),
        ("a regex on the next line", "function a() {\n  <p />;\n  /b/.test(c);\n}\n"),
        ("a sign on the next line", "function a() {\n  <p />;\n  ++b;\n}\n"),
        ("a call after a comment", "function a() {\n  <p />;\n  // c\n  (b as C).d();\n}\n"),
        ("a statement on the same line", "function a() {\n  <p />; b();\n}\n"),
        ("code told to stay as it is", "function A() @{\n  // oxfmt-ignore\n  <p  />;\n}\n"),
    ] {
        assert_eq!(lift_verbatim(source), source, "{why}");
    }
}
