#[expect(
    dead_code,
    reason = "the shared test-support module is compiled into every integration binary and each one uses a different part of it"
)]
mod support;

use support::assert_failed;
use tsui_parser_engine::{TsuiParseRequest, parse_tsui};

#[test]
fn unsupported_tsui_syntax_returns_no_partial_program() {
    for source in [
        "function View() @{ @switch(x) { @default: { return x } } }",
        "function View() @{ @try { return 1 } @catch {} }",
        "function View() @{ const value = ; <main /> }",
        "function View() @{ <main />; const after = 1; }",
    ] {
        assert_failed(source);
    }
    assert!(
        parse_tsui(&TsuiParseRequest { source: "function Viéw() @{ <main /> }" }).is_err(),
        "the retained ASCII guard must remain operational"
    );
}

#[test]
fn an_expression_control_takes_no_subscript() {
    // old report 149: the reference parser reads no member access, call, tagged template, or
    // non-null `!` after a control-flow expression, where OXC would read one as a subscript of
    // the control's wrapper.
    for control in ["@if(ok){one}", "@for(const x of xs){one}", "@try{one}@catch{two}"] {
        for tail in [".length", "()", "[0]", "?.x", "`t`", "!", "\n.length", "\n(1)"] {
            assert_failed(&format!("const value={control}{tail};"));
        }
        for tail in [" != 1", "\n!one", " ? .5 : 1", "\n;(1)", ""] {
            assert_complete(&format!("const value={control}{tail};"));
        }
    }
    assert_complete("const value=(@if(ok){one}).length;");
}

fn assert_complete(source: &str) {
    let result = parse_tsui(&TsuiParseRequest { source }).unwrap_or_else(|error| {
        panic!("{source}: {error}");
    });
    assert_eq!(result.status, tsui_tape_schema::ParseCompleteness::Complete, "{source}");
}

#[test]
fn affine_authored_comments_are_byte_validated_and_accepted() {
    for source in [
        "/* module */ function View() @{ /* render */ <main /> }",
        "function View() @{ @if(ok){/* yes */<b/>}@else{/* no */<i/>} }",
        "function View() @{ // render\n <main /> }",
    ] {
        assert!(
            parse_tsui(&TsuiParseRequest { source }).is_ok(),
            "authored comment should survive the affine parser lane: {source}"
        );
    }
}

#[test]
fn a_component_declaration_and_a_renders_clause_say_to_write_a_function() {
    for (source, word) in [
        ("component App() { return <a />; }", "component"),
        ("export component App() { return <a />; }", "component"),
        ("export default component App({ a }: Props) @{ <a /> }", "component"),
        ("function View() @{ <a /> }\ncomponent App() @{ <a /> }", "component"),
        ("function App() renders Row @{ <a /> }", "renders"),
        ("function App() renders Row { return <a />; }", "renders"),
    ] {
        assert_failed(source);
        let result = parse_tsui(&TsuiParseRequest { source }).unwrap();
        let [error] = result.errors.records() else {
            panic!("{source}: one error, got {}", result.errors.records().len());
        };
        let message = result.errors.string(error.message).unwrap();
        assert!(message.contains(&format!("`{word}`")), "{source}: {message}");
        assert!(message.contains("Write a function"), "{source}: {message}");
        let start = result.errors.labels(error.labels).unwrap()[0].span.start;
        assert_eq!(start as usize, source.find(word).unwrap(), "{source}");
    }
    for source in [
        "const component = 1; component;",
        "component as Type;",
        "function component() @{ <a /> }",
        "const renders = component(1);",
    ] {
        assert_complete(source);
    }
}
