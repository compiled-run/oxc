//! The read-only `ESTree` vocabulary every pass shares: a missing or mistyped field fails closed
//! as `Unsupported` instead of panicking.

use tsui_tape_schema::{FlatTape, RecordIndex, ValueRef};

use crate::TsuiParseError;

pub(super) fn unwrap_parenthesized_expression(
    tape: &FlatTape,
    mut expression: RecordIndex,
) -> Result<RecordIndex, TsuiParseError> {
    let mut remaining = tape.object_count();
    while has_type(tape, expression, r#""ParenthesizedExpression""#) {
        if remaining == 0 {
            return Err(TsuiParseError::Unsupported("cyclic parenthesized dynamic expression"));
        }
        expression = object_field(tape, expression, "expression")?;
        remaining -= 1;
    }
    Ok(expression)
}

pub(super) fn is_jsx_child_type(tape: &FlatTape, object: RecordIndex) -> bool {
    object_type(tape, object).is_some_and(|kind| {
        matches!(
            kind,
            r#""JSXElement""#
                | r#""JSXCodeBlock""#
                | r#""JSXStyleElement""#
                | r#""JSXFragment""#
                | r#""JSXIfExpression""#
                | r#""JSXForExpression""#
                | r#""JSXSwitchExpression""#
                | r#""JSXTryExpression""#
        )
    })
}

pub(super) fn index_of_overlay(index: u32) -> Result<usize, TsuiParseError> {
    usize::try_from(index)
        .map_err(|_| TsuiParseError::Unsupported("overlay index exceeds host usize"))
}

pub(super) fn exact_one_value(
    tape: &FlatTape,
    list: RecordIndex,
) -> Result<ValueRef, TsuiParseError> {
    let mut values = tape.values(list);
    let value = values
        .next()
        .ok_or(TsuiParseError::Unsupported("scaffold list has an unexpected length"))?;
    if values.next().is_some() {
        return Err(TsuiParseError::Unsupported("scaffold list has an unexpected length"));
    }
    Ok(value)
}

pub(super) fn exact_two_values(
    tape: &FlatTape,
    list: RecordIndex,
) -> Result<(ValueRef, ValueRef), TsuiParseError> {
    let mut values = tape.values(list);
    let first = values
        .next()
        .ok_or(TsuiParseError::Unsupported("scaffold list has an unexpected length"))?;
    let second = values
        .next()
        .ok_or(TsuiParseError::Unsupported("scaffold list has an unexpected length"))?;
    if values.next().is_some() {
        return Err(TsuiParseError::Unsupported("scaffold list has an unexpected length"));
    }
    Ok((first, second))
}

pub(super) fn field_value(
    tape: &FlatTape,
    object: RecordIndex,
    name: &str,
) -> Result<ValueRef, TsuiParseError> {
    tape.field_index(object, name)
        .and_then(|field| tape.field_value(field))
        .ok_or(TsuiParseError::Unsupported("missing required ESTree field"))
}

pub(super) fn scalar_field<'a>(
    tape: &'a FlatTape,
    object: RecordIndex,
    name: &str,
) -> Result<&'a str, TsuiParseError> {
    tape.scalar(field_value(tape, object, name)?)
        .ok_or(TsuiParseError::Unsupported("required ESTree field is not scalar"))
}

pub(super) fn scalar_u32(
    tape: &FlatTape,
    object: RecordIndex,
    name: &str,
) -> Result<u32, TsuiParseError> {
    tape.scalar_u32(field_value(tape, object, name)?)
        .ok_or(TsuiParseError::Unsupported("required ESTree field is not u32"))
}

pub(super) fn object_field(
    tape: &FlatTape,
    object: RecordIndex,
    name: &str,
) -> Result<RecordIndex, TsuiParseError> {
    field_value(tape, object, name)?
        .as_object()
        .ok_or(TsuiParseError::Unsupported("required ESTree field is not an object"))
}

pub(super) fn list_field(
    tape: &FlatTape,
    object: RecordIndex,
    name: &str,
) -> Result<RecordIndex, TsuiParseError> {
    field_value(tape, object, name)?
        .as_list()
        .ok_or(TsuiParseError::Unsupported("required ESTree field is not a list"))
}

pub(super) fn object_type(tape: &FlatTape, object: RecordIndex) -> Option<&str> {
    tape.field_index(object, "type")
        .and_then(|field| tape.field_value(field))
        .and_then(|value| tape.scalar(value))
}

pub(super) fn has_type(tape: &FlatTape, object: RecordIndex, expected: &str) -> bool {
    object_type(tape, object) == Some(expected)
}

pub(super) fn require_type(
    tape: &FlatTape,
    object: RecordIndex,
    expected: &'static str,
) -> Result<(), TsuiParseError> {
    if has_type(tape, object, expected) {
        Ok(())
    } else {
        Err(TsuiParseError::Unsupported("unexpected ESTree node type"))
    }
}

pub(super) fn index_of(index: RecordIndex) -> Result<usize, TsuiParseError> {
    let raw = index.get().ok_or(TsuiParseError::Unsupported("missing tape index"))?;
    usize::try_from(raw).map_err(|_| TsuiParseError::Unsupported("tape index exceeds host usize"))
}
