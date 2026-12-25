//! Canonical authored-TSUI reconstruction over allocator-contained OXC tapes.

mod entry;
mod error;
mod grammar_result;
mod lexical;
#[cfg(feature = "stage4-observer")]
mod observer;
mod parse_result;
mod pipeline;
mod projection;
mod reconstruct;
mod recovery;
mod request;
mod results;
mod source_bridge;
mod tape_index;
mod utf16_result;
mod utf16_route;

pub use entry::{
    parse_tsui, parse_tsui_utf16, parse_tsui_utf16_with_options,
    parse_tsui_utf16_with_options_for_compat_transfer, parse_tsui_with_options,
    parse_tsui_with_options_for_compat_transfer, parse_tsui_with_options_for_transfer,
};
#[cfg(feature = "stage4-observer")]
pub use entry::{
    parse_tsui_utf16_with_options_for_compat_transfer_observed,
    parse_tsui_utf16_with_options_observed, parse_tsui_with_options_for_compat_transfer_observed,
    parse_tsui_with_options_for_transfer_observed, parse_tsui_with_options_observed,
};
pub use error::TsuiParseError;
#[cfg(feature = "stage4-observer")]
pub use observer::Stage4WorkCounters;
pub use parse_result::TsuiParseResult;
pub use request::{TsuiParseOptions, TsuiParseRecovery, TsuiParseRequest, TsuiUtf16ParseRequest};
