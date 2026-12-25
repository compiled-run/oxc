//! The public entry points. Each one is only a fixed arrangement of options over the shared
//! route, so no caller policy leaks into the pipeline itself.

#[cfg(feature = "stage4-observer")]
use crate::Stage4WorkCounters;
use crate::{
    TsuiParseError, TsuiParseOptions, TsuiParseRequest, TsuiParseResult, TsuiUtf16ParseRequest,
    pipeline::parse_tsui_utf8_source, utf16_result::NoopUtf16WorkObserver,
    utf16_route::parse_tsui_utf16_with_options_and_observer,
};

/// Parses the implemented canonical TSUI grammar through one pinned public-OXC arena parse.
///
/// Unsupported syntax fails closed. Broader authored constructs are added as independently
/// verified reconstruction slices without changing the ordinary JS/TS/TSX OXC route.
///
/// # Errors
///
/// Malformed, unsupported, or OXC-rejected authored grammar is returned as a structured
/// [`ParseCompleteness::Failed`](tsui_tape_schema::ParseCompleteness::Failed) result with null `program` and `module` records. One
/// grammar error is recoverable: a `@{ … }` body or control-flow clause with more than one
/// output node keeps its reconstructed `Program` and is returned as
/// [`ParseCompleteness::Recovered`](tsui_tape_schema::ParseCompleteness::Recovered), never
/// `COMPLETE`, with a grammar diagnostic on every later output. Returns
/// [`TsuiParseError`] only for operational failures such as unsupported coordinate domains,
/// capacity exhaustion, or an internal projection/reconstruction invariant.
pub fn parse_tsui(request: &TsuiParseRequest<'_>) -> Result<TsuiParseResult, TsuiParseError> {
    parse_tsui_with_options(request, TsuiParseOptions::default())
}

/// Parses canonical TSUI with the bounded options needed by the eventual OXC-compatible binding.
///
/// # Errors
///
/// With default options, malformed, unsupported, or OXC-rejected authored grammar is returned as
/// a structured [`ParseCompleteness::Failed`](tsui_tape_schema::ParseCompleteness::Failed) result
/// with null `program` and `module` records. Editor recovery may instead retain a usable OXC
/// partial tree and mark it
/// [`ParseCompleteness::Recovered`](tsui_tape_schema::ParseCompleteness::Recovered). Under every
/// recovery option, a body with more than one output node is the same recoverable grammar
/// error: the reconstructed `Program` is kept, the result is `Recovered` rather than
/// `COMPLETE`, and each later output carries a grammar diagnostic. Requested
/// semantic diagnostics are likewise returned as structured result data. Returns an error only
/// for operational failures such as unsupported coordinate domains, capacity exhaustion, or an
/// internal projection/reconstruction invariant.
pub fn parse_tsui_with_options(
    request: &TsuiParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<TsuiParseResult, TsuiParseError> {
    let source = request.source;
    if !source.is_ascii() {
        return Err(TsuiParseError::Unsupported("non-ASCII source"));
    }

    let mut observer = NoopUtf16WorkObserver;
    parse_tsui_utf8_source(source, options, false, false, true, &mut observer)
}

/// Parses ASCII TSUI for a consumer that serializes only the reachable Program tree.
#[doc(hidden)]
pub fn parse_tsui_with_options_for_transfer(
    request: &TsuiParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<TsuiParseResult, TsuiParseError> {
    if !request.source.is_ascii() {
        return Err(TsuiParseError::Unsupported("non-ASCII source"));
    }
    let mut observer = NoopUtf16WorkObserver;
    parse_tsui_utf8_source(request.source, options, true, false, true, &mut observer)
}

/// Parses ASCII TSUI for the private Program-and-diagnostics compatibility transport.
#[doc(hidden)]
pub fn parse_tsui_with_options_for_compat_transfer(
    request: &TsuiParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<TsuiParseResult, TsuiParseError> {
    if !request.source.is_ascii() {
        return Err(TsuiParseError::Unsupported("non-ASCII source"));
    }
    let mut observer = NoopUtf16WorkObserver;
    parse_tsui_utf8_source(request.source, options, true, false, false, &mut observer)
}

/// Parses ASCII canonical TSUI while returning real route-owned Stage 4 work totals.
#[cfg(feature = "stage4-observer")]
#[doc(hidden)]
pub fn parse_tsui_with_options_observed(
    request: &TsuiParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<(TsuiParseResult, Stage4WorkCounters), TsuiParseError> {
    if !request.source.is_ascii() {
        return Err(TsuiParseError::Unsupported("non-ASCII source"));
    }
    let mut work = Stage4WorkCounters::default();
    let result = parse_tsui_utf8_source(request.source, options, false, false, true, &mut work)?;
    Ok((result, work))
}

/// Parses ASCII TSUI for reachable-tree transfer while returning Stage 4 work totals.
#[cfg(feature = "stage4-observer")]
#[doc(hidden)]
pub fn parse_tsui_with_options_for_transfer_observed(
    request: &TsuiParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<(TsuiParseResult, Stage4WorkCounters), TsuiParseError> {
    if !request.source.is_ascii() {
        return Err(TsuiParseError::Unsupported("non-ASCII source"));
    }
    let mut work = Stage4WorkCounters::default();
    let result = parse_tsui_utf8_source(request.source, options, true, false, true, &mut work)?;
    Ok((result, work))
}

/// Parses ASCII TSUI for the private compatibility transport while returning Stage 4 totals.
#[cfg(feature = "stage4-observer")]
#[doc(hidden)]
pub fn parse_tsui_with_options_for_compat_transfer_observed(
    request: &TsuiParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<(TsuiParseResult, Stage4WorkCounters), TsuiParseError> {
    if !request.source.is_ascii() {
        return Err(TsuiParseError::Unsupported("non-ASCII source"));
    }
    let mut work = Stage4WorkCounters::default();
    let result = parse_tsui_utf8_source(request.source, options, true, false, false, &mut work)?;
    Ok((result, work))
}

/// Parses exact JavaScript UTF-16 source units through the same single public-OXC parse.
///
/// # Errors
///
/// Returns an operational error only when the lossless bridge or existing canonical parser
/// invariants fail. Authored syntax failures remain structured failed parse results.
pub fn parse_tsui_utf16(
    request: &TsuiUtf16ParseRequest<'_>,
) -> Result<TsuiParseResult, TsuiParseError> {
    parse_tsui_utf16_with_options(request, TsuiParseOptions::default())
}

/// Parses exact JavaScript UTF-16 source units with canonical parser options.
///
/// # Errors
///
/// Returns an operational error only when the lossless bridge or existing canonical parser
/// invariants fail. Authored syntax failures remain structured failed parse results.
pub fn parse_tsui_utf16_with_options(
    request: &TsuiUtf16ParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<TsuiParseResult, TsuiParseError> {
    let mut observer = NoopUtf16WorkObserver;
    parse_tsui_utf16_with_options_and_observer(request, options, false, true, &mut observer)
}

/// Parses exact UTF-16 TSUI for the private Program-and-diagnostics compatibility transport.
#[doc(hidden)]
pub fn parse_tsui_utf16_with_options_for_compat_transfer(
    request: &TsuiUtf16ParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<TsuiParseResult, TsuiParseError> {
    let mut observer = NoopUtf16WorkObserver;
    parse_tsui_utf16_with_options_and_observer(request, options, true, false, &mut observer)
}

/// Parses exact JavaScript UTF-16 while returning real route-owned Stage 4 work totals.
///
/// This entry point exists only in the nonshipping observer build. The production parser uses the
/// monomorphized no-op observer and exposes no observation API.
#[cfg(feature = "stage4-observer")]
#[doc(hidden)]
pub fn parse_tsui_utf16_with_options_observed(
    request: &TsuiUtf16ParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<(TsuiParseResult, Stage4WorkCounters), TsuiParseError> {
    let mut work = Stage4WorkCounters::default();
    let result =
        parse_tsui_utf16_with_options_and_observer(request, options, false, true, &mut work)?;
    Ok((result, work))
}

/// Parses exact UTF-16 TSUI for the compatibility transport while returning Stage 4 totals.
#[cfg(feature = "stage4-observer")]
#[doc(hidden)]
pub fn parse_tsui_utf16_with_options_for_compat_transfer_observed(
    request: &TsuiUtf16ParseRequest<'_>,
    options: TsuiParseOptions<'_>,
) -> Result<(TsuiParseResult, Stage4WorkCounters), TsuiParseError> {
    let mut work = Stage4WorkCounters::default();
    let result =
        parse_tsui_utf16_with_options_and_observer(request, options, true, false, &mut work)?;
    Ok((result, work))
}
