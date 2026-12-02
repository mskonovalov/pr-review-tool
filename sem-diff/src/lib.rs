wit_bindgen::generate!({ path: "wit", world: "sem-diff" });

use std::sync::OnceLock;

use sem_core::git::types::{FileChange as SemFileChange, FileStatus};
use sem_core::parser::differ::compute_semantic_diff;
use sem_core::parser::plugins::create_default_registry;
use sem_core::parser::registry::ParserRegistry;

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
}
