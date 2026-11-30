wit_bindgen::generate!({ path: "wit", world: "sem-diff" });

use std::sync::OnceLock;

use sem_core::git::types::{FileChange as SemFileChange, FileStatus};
use sem_core::parser::differ::compute_semantic_diff;
use sem_core::parser::plugins::code::language_config_for_content;
use sem_core::parser::plugins::create_default_registry;
use sem_core::parser::registry::ParserRegistry;
use tree_sitter::{Parser, Tree};

struct Component;

export!(Component);

fn registry() -> &'static ParserRegistry {
    static REGISTRY: OnceLock<ParserRegistry> = OnceLock::new();
    REGISTRY.get_or_init(create_default_registry)
}

fn status(file: &FileChange) -> FileStatus {
    match (&file.before, &file.after, &file.old_path) {
        (None, _, _) => FileStatus::Added,
        (_, None, _) => FileStatus::Deleted,
        (_, _, Some(_)) => FileStatus::Renamed,
        _ => FileStatus::Modified,
    }
}

const CODE: u8 = 0;
const COMMENT: u8 = 1;
const IMPORT: u8 = 2;

fn syntax_kind(node_kind: &str) -> Option<u8> {
    match node_kind {
        "comment" => Some(COMMENT),
        "import_statement"
        | "import_from_statement"
        | "future_import_statement"
        | "import_declaration" => Some(IMPORT),
        _ => None,
    }
}

fn parse(path: &str, content: &str) -> Option<Tree> {
    let language = (language_config_for_content(content, path)?.get_language)()?;
    let mut parser = Parser::new();
    parser.set_language(&language).ok()?;
    parser.parse(content, None)
}

fn byte_kinds(tree: &Tree, length: usize) -> Vec<u8> {
    let mut kinds = vec![CODE; length];
    let mut cursor = tree.walk();
    loop {
        let node = cursor.node();
        let kind = syntax_kind(node.kind());
        if let Some(kind) = kind {
            kinds[node.byte_range()].fill(kind);
        }
        if kind.is_none() && cursor.goto_first_child() {
            continue;
        }
        while !cursor.goto_next_sibling() {
            if !cursor.goto_parent() {
                return kinds;
            }
        }
    }
}

fn line_kind(line: &[u8], kinds: &[u8]) -> char {
    let written: Vec<u8> = line
        .iter()
        .zip(kinds)
        .filter(|(byte, _)| !byte.is_ascii_whitespace())
        .map(|(_, kind)| *kind)
        .collect();
    if written.is_empty() {
        ' '
    } else if written.iter().all(|kind| *kind == COMMENT) {
        'c'
    } else if written.iter().all(|kind| *kind != CODE) {
        'i'
    } else {
        'x'
    }
}

impl Guest for Component {
    fn diff(files: Vec<FileChange>) -> String {
        let changes: Vec<SemFileChange> = files
            .into_iter()
            .map(|file| SemFileChange {
                status: status(&file),
                file_path: file.path,
                old_file_path: file.old_path,
                before_content: file.before,
                after_content: file.after,
            })
            .collect();
        let result = compute_semantic_diff(&changes, registry(), None, None);
        serde_json::to_string(&result).expect("a diff result serialises to JSON")
    }

    fn line_kinds(path: String, content: String) -> String {
        let Some(tree) = parse(&path, &content) else {
            return String::new();
        };
        let kinds = byte_kinds(&tree, content.len());
        let mut start = 0;
        content
            .split('\n')
            .map(|line| {
                let end = start + line.len();
                let kind = line_kind(&content.as_bytes()[start..end], &kinds[start..end]);
                start = end + 1;
                kind
            })
            .collect()
    }
}
