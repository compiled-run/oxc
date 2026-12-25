//! Declarations TSUI does not have, named where a parse failed on one.
//!
//! These are looked for only after a parse has failed, next to the reported position, so a file
//! that parses never pays for them and an unrelated error keeps its own message.

use crate::ProjectionError;

const COMPONENT: &str =
    "TSUI has no `component` declarations. Write a function: `function Name(props) @{ ... }`.";
const RENDERS: &str = "TSUI has no `renders`. Write a function with a return type: `function Name(props): Type @{ ... }`.";

/// The `component` or `renders` a failure at `offset` stopped on, on the same line.
///
/// `offset` is a UTF-8 byte index into `source`.
#[must_use]
pub fn removed_syntax(source: &str, offset: u32) -> Option<ProjectionError> {
    let at = usize::try_from(offset).ok()?;
    let before = source.get(..at)?;
    let line_start = before.rfind(['\n', '\r']).map_or(0, |index| index + 1);
    let line = source[line_start..].split(['\n', '\r']).next()?;
    // The statement may end on this line and fail on a later word, so only the words up to the
    // failure count. A missing semicolon is reported at the end of the word before it, so the
    // word right after the failure counts too.
    let (word, message) = declaration(line, "component", starts_statement)
        .map(|index| (index, COMPONENT))
        .or_else(|| declaration(line, "renders", ends_signature).map(|index| (index, RENDERS)))?;
    if source.get(at..line_start + word).is_some_and(|between| !between.trim().is_empty()) {
        return None;
    }
    let offset = u32::try_from(line_start + word).ok()?;
    Some(ProjectionError::RemovedSyntax { offset, message })
}

/// `error` itself, or the removed syntax it stopped on.
#[must_use]
pub fn name_removed_syntax(source: &str, error: ProjectionError) -> ProjectionError {
    error.byte_offset().and_then(|offset| removed_syntax(source, offset)).unwrap_or(error)
}

fn declaration(line: &str, word: &str, follows: fn(&str) -> bool) -> Option<usize> {
    line.match_indices(word)
        .find(|(index, _)| {
            follows(line[..*index].trim_end()) && names_one(&line[index + word.len()..])
        })
        .map(|(index, _)| index)
}

fn starts_statement(before: &str) -> bool {
    before.is_empty()
        || before.ends_with(['{', '}', ';'])
        || before.split_ascii_whitespace().next_back() == Some("export")
        || before.split_ascii_whitespace().next_back() == Some("default")
}

fn ends_signature(before: &str) -> bool {
    before.ends_with(')')
}

/// Whether a name follows, after a space. `component as Type` and the like are expressions.
fn names_one(after: &str) -> bool {
    let name = after.trim_start_matches([' ', '\t']);
    if name.len() == after.len() {
        return false;
    }
    let is_part = |character: char| character.is_alphanumeric() || matches!(character, '_' | '$');
    let name = name.split(|character| !is_part(character)).next().unwrap_or("");
    !name.is_empty()
        && !name.starts_with(|character: char| character.is_ascii_digit())
        && !matches!(name, "as" | "satisfies" | "in" | "instanceof")
}

#[cfg(test)]
mod tests {
    use super::{COMPONENT, RENDERS, removed_syntax};
    use crate::ProjectionError;

    fn at(source: &str, needle: &str) -> Option<ProjectionError> {
        let offset = source.find(needle).expect("the fixture holds the needle");
        removed_syntax(source, u32::try_from(offset).expect("a small fixture"))
    }

    #[test]
    fn a_component_declaration_is_named_at_its_word() {
        for source in [
            "component App() { <a /> }",
            "export component App() { <a /> }",
            "export default component App<T>(props: T) @{ <a /> }",
            "const a = 1; component App() {}",
            "function f() { component App() {} }",
            "const é = 1;\n\tcomponent App() {}",
        ] {
            let offset = u32::try_from(source.find("component").unwrap()).unwrap();
            assert_eq!(
                at(source, "App"),
                Some(ProjectionError::RemovedSyntax { offset, message: COMPONENT }),
                "{source}"
            );
        }
    }

    #[test]
    fn a_renders_clause_is_named_at_its_word() {
        let source = "function App() renders Row @{ <a /> }";
        assert_eq!(
            at(source, "renders"),
            Some(ProjectionError::RemovedSyntax { offset: 15, message: RENDERS })
        );
        // Where the parser reports the semicolon it misses: right after the parameters.
        assert_eq!(at(source, " renders"), at(source, "renders"));
    }

    #[test]
    fn an_unrelated_failure_keeps_its_own_message() {
        for (source, needle) in [
            ("component as Type; const = 1;", "= 1"),
            ("component(1); const = 1;", "= 1"),
            ("component.name App;", "App"),
            ("const component App", "App"),
            ("const a = <p>a component here</p> = 1", "= 1"),
            ("component App() {}\nconst = 1;", "= 1"),
            ("const = 1; component App() {}", "= 1"),
            ("renders Row", "Row"),
            ("function App( = 1) renders Row", "= 1"),
        ] {
            assert_eq!(at(source, needle), None, "{source}");
        }
        assert_eq!(removed_syntax("component App", 99), None);
        assert_eq!(removed_syntax("é", 1), None);
    }
}
